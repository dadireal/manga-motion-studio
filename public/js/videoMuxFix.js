/**
 * Zero-dependency MP4 (ISO-BMFF / fMP4) & WebM (EBML) duration injector.
 * Fixes MediaRecorder's well-known missing-duration bug where players (Windows Media Player,
 * QuickTime, VLC, TikTok/IG) show "Live ((•))" and disable the seek/timer scrub bar.
 */

function readU32(bytes, off) {
  return (
    ((bytes[off] << 24) >>> 0) +
    (bytes[off + 1] << 16) +
    (bytes[off + 2] << 8) +
    bytes[off + 3]
  );
}

function writeU32(bytes, off, val) {
  const v = Math.max(0, Math.min(0xffffffff, Math.round(val))) >>> 0;
  bytes[off] = (v >>> 24) & 0xff;
  bytes[off + 1] = (v >>> 16) & 0xff;
  bytes[off + 2] = (v >>> 8) & 0xff;
  bytes[off + 3] = v & 0xff;
}

function writeU64(bytes, off, val) {
  const safe = Math.max(0, Math.round(val));
  const hi = Math.floor(safe / 0x100000000);
  const lo = safe >>> 0;
  writeU32(bytes, off, hi);
  writeU32(bytes, off + 4, lo);
}

function boxType(bytes, off) {
  return String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
}

function findBoxes(bytes, start, end) {
  const list = [];
  let off = start;
  while (off + 8 <= end) {
    let size = readU32(bytes, off);
    const type = boxType(bytes, off);
    let headerLen = 8;
    if (size === 1 && off + 16 <= end) {
      const hi = readU32(bytes, off + 8);
      const lo = readU32(bytes, off + 12);
      size = hi * 0x100000000 + lo;
      headerLen = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < headerLen || off + size > end) break;
    list.push({ type, start: off, headerLen, end: off + size, size });
    off += size;
  }
  return list;
}

/**
 * Patches MP4 / fMP4 movie, track, media & mvex/mehd durations in-place (or inserts mehd into mvex).
 */
export function patchMp4Duration(buffer, durationMs) {
  if (!buffer || buffer.byteLength < 32 || !Number.isFinite(durationMs) || durationMs <= 0) {
    return buffer;
  }
  const orig = new Uint8Array(buffer);
  const bytes = new Uint8Array(orig.length);
  bytes.set(orig);

  const topBoxes = findBoxes(bytes, 0, bytes.length);
  const moov = topBoxes.find((b) => b.type === 'moov');
  if (!moov) return buffer;

  const moovKids = findBoxes(bytes, moov.start + moov.headerLen, moov.end);
  let movieTimescale = 1000;

  // 1. Patch mvhd (Movie Header Box)
  const mvhd = moovKids.find((b) => b.type === 'mvhd');
  if (mvhd && mvhd.size >= 32) {
    const p = mvhd.start + mvhd.headerLen;
    const version = bytes[p];
    if (version === 0 && p + 20 <= mvhd.end) {
      movieTimescale = readU32(bytes, p + 12) || 1000;
      const durUnits = Math.round((durationMs / 1000) * movieTimescale);
      writeU32(bytes, p + 16, durUnits);
    } else if (version === 1 && p + 32 <= mvhd.end) {
      movieTimescale = readU32(bytes, p + 20) || 1000;
      const durUnits = Math.round((durationMs / 1000) * movieTimescale);
      writeU64(bytes, p + 24, durUnits);
    }
  }

  const movieDurUnits = Math.round((durationMs / 1000) * movieTimescale);

  // 2. Patch every trak -> tkhd & mdia -> mdhd
  for (const trak of moovKids.filter((b) => b.type === 'trak')) {
    const trakKids = findBoxes(bytes, trak.start + trak.headerLen, trak.end);
    const tkhd = trakKids.find((b) => b.type === 'tkhd');
    if (tkhd) {
      const p = tkhd.start + tkhd.headerLen;
      const version = bytes[p];
      if (version === 0 && p + 24 <= tkhd.end) {
        writeU32(bytes, p + 20, movieDurUnits);
      } else if (version === 1 && p + 36 <= tkhd.end) {
        writeU64(bytes, p + 28, movieDurUnits);
      }
    }
    const mdia = trakKids.find((b) => b.type === 'mdia');
    if (mdia) {
      const mdiaKids = findBoxes(bytes, mdia.start + mdia.headerLen, mdia.end);
      const mdhd = mdiaKids.find((b) => b.type === 'mdhd');
      if (mdhd) {
        const p = mdhd.start + mdhd.headerLen;
        const version = bytes[p];
        if (version === 0 && p + 20 <= mdhd.end) {
          const mediaTs = readU32(bytes, p + 12) || movieTimescale;
          writeU32(bytes, p + 16, Math.round((durationMs / 1000) * mediaTs));
        } else if (version === 1 && p + 32 <= mdhd.end) {
          const mediaTs = readU32(bytes, p + 20) || movieTimescale;
          writeU64(bytes, p + 24, Math.round((durationMs / 1000) * mediaTs));
        }
      }
    }
  }

  // 3. Patch or insert mvex -> mehd (Movie Extends Header Box) for fragmented MP4 players
  const mvex = moovKids.find((b) => b.type === 'mvex');
  if (mvex) {
    const mvexKids = findBoxes(bytes, mvex.start + mvex.headerLen, mvex.end);
    const mehd = mvexKids.find((b) => b.type === 'mehd');
    if (mehd) {
      const p = mehd.start + mehd.headerLen;
      const version = bytes[p];
      if (version === 0 && p + 8 <= mehd.end) {
        writeU32(bytes, p + 4, movieDurUnits);
      } else if (version === 1 && p + 12 <= mehd.end) {
        writeU64(bytes, p + 4, movieDurUnits);
      }
      return bytes.buffer;
    }

    // Only insert mehd when moov uses standard 32-bit size header and there are no stco offsets needing shift
    const hasStcoOffsetRisk = topBoxes.some((b) => b.type === 'mdat' && b.start < moov.start);
    if (moov.headerLen === 8 && mvex.headerLen === 8 && !hasStcoOffsetRisk) {
      const mehdBox = new Uint8Array(16);
      writeU32(mehdBox, 0, 16);
      mehdBox[4] = 0x6d; // 'm'
      mehdBox[5] = 0x65; // 'e'
      mehdBox[6] = 0x68; // 'h'
      mehdBox[7] = 0x64; // 'd'
      // version = 0, flags = 0 (bytes 8..11 already 0)
      writeU32(mehdBox, 12, movieDurUnits);

      const insertAt = mvex.start + mvex.headerLen;
      const out = new Uint8Array(bytes.length + 16);
      out.set(bytes.subarray(0, insertAt), 0);
      out.set(mehdBox, insertAt);
      out.set(bytes.subarray(insertAt), insertAt + 16);

      // Update parent box sizes (moov and mvex)
      writeU32(out, moov.start, moov.size + 16);
      writeU32(out, mvex.start, mvex.size + 16);
      return out.buffer;
    }
  }

  return bytes.buffer;
}

// ---- EBML / WebM Duration Injector ----

function readVint(bytes, pos, keepMarker = false) {
  if (pos >= bytes.length) return null;
  const first = bytes[pos];
  if (first === 0) return null;
  let len = 1;
  let mask = 0x80;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len += 1;
  }
  if (len > 8 || pos + len > bytes.length) return null;
  let val = keepMarker ? first : first & (mask - 1);
  let allOnes = !keepMarker && (first & (mask - 1)) === (mask - 1);
  for (let i = 1; i < len; i++) {
    const b = bytes[pos + i];
    if (b !== 0xff) allOnes = false;
    val = val * 256 + b;
  }
  return { val, len, unknown: allOnes };
}

function encodeVintSize(size, byteLen) {
  const out = new Uint8Array(byteLen);
  let v = size;
  for (let i = byteLen - 1; i >= 0; i--) {
    out[i] = v & 0xff;
    v = Math.floor(v / 256);
  }
  out[0] |= 1 << (8 - byteLen);
  return out;
}

/**
 * Patches or inserts the EBML Duration (0x4489, float64) inside Segment -> Info (0x1549A966).
 */
export function patchWebmDuration(buffer, durationMs) {
  if (!buffer || buffer.byteLength < 24 || !Number.isFinite(durationMs) || durationMs <= 0) {
    return buffer;
  }
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  // Walk top-level EBML elements to find Segment (0x18538067)
  let segStart = -1;
  let segEnd = bytes.length;
  let segSizeOff = -1;
  let segSizeLen = 0;
  let segDataSize = 0;
  let segUnknown = true;
  while (pos < bytes.length) {
    const id = readVint(bytes, pos, true);
    if (!id) break;
    const sz = readVint(bytes, pos + id.len, false);
    if (!sz) break;
    const dataStart = pos + id.len + sz.len;
    const dataEnd = sz.unknown ? bytes.length : Math.min(bytes.length, dataStart + sz.val);
    if (id.val === 0x18538067) {
      segStart = dataStart;
      segEnd = dataEnd;
      segSizeOff = pos + id.len;
      segSizeLen = sz.len;
      segDataSize = sz.val;
      segUnknown = sz.unknown;
      break;
    }
    pos = dataEnd;
  }
  if (segStart < 0) return buffer;

  // Find Info (0x1549A966) inside Segment
  let infoSizeOff = -1;
  let infoSizeLen = 0;
  let infoDataStart = -1;
  let infoDataEnd = -1;
  let infoUnknown = false;
  pos = segStart;
  while (pos < segEnd) {
    const id = readVint(bytes, pos, true);
    if (!id) break;
    const sz = readVint(bytes, pos + id.len, false);
    if (!sz) break;
    const dataStart = pos + id.len + sz.len;
    const dataEnd = sz.unknown ? segEnd : Math.min(segEnd, dataStart + sz.val);
    if (id.val === 0x1549a966) {
      infoSizeOff = pos + id.len;
      infoSizeLen = sz.len;
      infoDataStart = dataStart;
      infoDataEnd = dataEnd;
      infoUnknown = sz.unknown;
      break;
    }
    pos = dataEnd;
  }
  if (infoDataStart < 0 || infoUnknown) return buffer;

  // Scan Info children for TimecodeScale (0x2AD7B1) and existing Duration (0x4489)
  let timecodeScale = 1000000; // default 1ms in nanoseconds
  let existingDurDataOff = -1;
  let existingDurLen = 0;
  pos = infoDataStart;
  while (pos < infoDataEnd) {
    const id = readVint(bytes, pos, true);
    if (!id) break;
    const sz = readVint(bytes, pos + id.len, false);
    if (!sz || sz.unknown) break;
    const dStart = pos + id.len + sz.len;
    const dEnd = Math.min(infoDataEnd, dStart + sz.val);
    if (id.val === 0x2ad7b1 && sz.val >= 1 && sz.val <= 8) {
      let ts = 0;
      for (let i = dStart; i < dEnd; i++) ts = ts * 256 + bytes[i];
      if (ts > 0) timecodeScale = ts;
    } else if (id.val === 0x4489 && (sz.val === 4 || sz.val === 8)) {
      existingDurDataOff = dStart;
      existingDurLen = sz.val;
    }
    pos = dEnd;
  }

  const durationInTicks = (durationMs * 1000000) / timecodeScale;

  // Case A: Duration element already exists -> overwrite in-place
  if (existingDurDataOff >= 0) {
    const out = new Uint8Array(bytes.length);
    out.set(bytes);
    const dv = new DataView(out.buffer);
    if (existingDurLen === 8) dv.setFloat64(existingDurDataOff, durationInTicks, false);
    else dv.setFloat32(existingDurDataOff, durationInTicks, false);
    return out.buffer;
  }

  // Case B: Insert 11-byte Duration element [0x44, 0x89, 0x88, float64] at end of Info
  const durEl = new Uint8Array(11);
  durEl[0] = 0x44;
  durEl[1] = 0x89;
  durEl[2] = 0x88; // VINT size = 8
  new DataView(durEl.buffer).setFloat64(3, durationInTicks, false);

  const newInfoDataSize = (infoDataEnd - infoDataStart) + 11;
  const maxForLen = Math.pow(2, 7 * infoSizeLen) - 2;
  if (newInfoDataSize > maxForLen) return buffer;
  if (!segUnknown && segDataSize + 11 > Math.pow(2, 7 * segSizeLen) - 2) return buffer;

  const out = new Uint8Array(bytes.length + 11);
  out.set(bytes.subarray(0, infoDataEnd), 0);
  out.set(durEl, infoDataEnd);
  out.set(bytes.subarray(infoDataEnd), infoDataEnd + 11);
  out.set(encodeVintSize(newInfoDataSize, infoSizeLen), infoSizeOff);
  if (!segUnknown && segSizeOff >= 0) {
    out.set(encodeVintSize(segDataSize + 11, segSizeLen), segSizeOff);
  }
  return out.buffer;
}

/**
 * High-level helper: returns a seekable Blob with exact duration metadata injected.
 */
export async function fixRecordedVideoDuration(blob, durationMs) {
  try {
    if (!blob || !Number.isFinite(durationMs) || durationMs < 200) return blob;
    const type = String(blob.type || '').toLowerCase();
    const buf = await blob.arrayBuffer();
    let fixedBuf = buf;
    if (type.includes('mp4')) {
      fixedBuf = patchMp4Duration(buf, durationMs);
    } else if (type.includes('webm')) {
      fixedBuf = patchWebmDuration(buf, durationMs);
    }
    return new Blob([fixedBuf], { type: blob.type || 'video/mp4' });
  } catch {
    return blob;
  }
}
