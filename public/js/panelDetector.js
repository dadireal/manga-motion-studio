/**
 * Manga Panel Detector v3 (Scene-First, Whole-Character Framing, Zero-Hallucination)
 * - Border-verified gutter detection (never slices through white clothes, bright skies, or speech bubbles)
 * - Orphan-bubble & fragment re-merger (keeps dialogue + speaker face/body/clothes in ONE complete frame)
 * - Whole-body webtoon/manhwa scene slicer (up to 2.15x full-body camera glide instead of chopping poses)
 * - Three framing modes: 'scene' (Full Scene, default) | 'panel' (Detailed Panel) | 'page' (Full-Page Cinema)
 */

export const AMBIENCE_META = {
  silence: { label: 'صمت تام', icon: '', color: '#64748b' },
  indoor_quiet: { label: 'هدوء داخلي', icon: '', color: '#94a3b8' },
  tv_studio: { label: 'بث تلفزيوني هادئ', icon: '', color: '#38bdf8' },
  stadium_distant: { label: 'همهمة ملعب بعيدة', icon: '', color: '#22c55e' },
  stadium_loud: { label: 'أجواء ملعب مشتعلة', icon: '', color: '#f97316' },
  snow_wind: { label: 'نسيم ثلج شتوي', icon: '', color: '#7dd3fc' },
  outdoor_breeze: { label: 'نسيم خارجي لطيف', icon: '', color: '#fbbf24' },
  rain: { label: 'مطر خفيف', icon: '', color: '#60a5fa' },
};

export const SFX_META = {
  none: 'بدون مؤثر (قراءة هادئة)',
  crowdRoar: 'هتاف مدرجات (Crowd Roar)',
  applause: 'تصفيق (Applause)',
  ballKick: 'ركلة كرة قدم (Ball Kick)',
  turfSprint: 'ركض على العشب (Sprint)',
  snowSteps: 'خطوات على الثلج (Snow Steps)',
  pencilWrite: 'كتابة بقلم رصاص (Pencil)',
  whistle: 'صافرة حكم (Whistle)',
  breathBlow: 'نفخة هادئة / بخار (Breath)',
  doorKnock: 'طرق باب خشبي (Door Knock)',
  doorPound: 'طرق قوي ومستعجل (Door Pound)',
  doorOpen: 'فتح باب خشبي (Door Open)',
  twitchFocus: 'انتباه / توتر مفاجئ (Focus)',
  heartThump: 'نبض خافت (Heartbeat)',
  dramaticReveal: 'وقفة درامية ثقيلة (Reveal)',
  subtleSwell: 'تمهيد جوي ناعم (Subtle Swell)',
};

export const ATMOSPHERE_META = {
  none: 'بدون مؤثر بصري',
  snow: 'تساقط ثلج 3D',
  sunflare: 'أشعة شمس ذهبية',
  floodlights: 'أضواء ملعب',
  steam: 'بخار كوب ساخن',
  speedLines: 'خطوط حركة سريعة',
  tensionFocus: 'تركيز وتعتيم درامي',
};

export const CAMERA_META = {
  steady: 'ثابت وهادئ للقراءة',
  zoomIn: 'تقريب ناعم',
  zoomOut: 'توسيع تدريجي',
  panLeft: 'تمرير لليسار (يمين←يسار)',
  panRight: 'تمرير لليمين',
  tiltDown: 'نزول ناعم للأسفل',
  tiltUp: 'صعود ناعم للأعلى',
  dramaticReveal: 'كشف سينمائي شامل',
};

function findGutterBands(profile, minGap, threshold, edgeMargin) {
  const len = profile.length;
  const bands = [];
  let inGap = false;
  let start = 0;

  for (let i = edgeMargin; i < len - edgeMargin; i++) {
    if (profile[i] <= threshold) {
      if (!inGap) {
        inGap = true;
        start = i;
      }
    } else if (inGap) {
      inGap = false;
      if (i - start >= minGap) {
        bands.push({ start, end: i, size: i - start });
      }
    }
  }
  if (inGap && len - edgeMargin - start >= minGap) {
    bands.push({ start, end: len - edgeMargin, size: len - edgeMargin - start });
  }
  return bands;
}

function findBridgedHorizontalGutters(content, w, box, minGap, edgeMarginY) {
  // Detects real manga gutters even when Japanese SFX calligraphy crosses 15-35% of the gutter
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  const score = new Float32Array(bh);

  for (let y = 0; y < bh; y++) {
    const row = (box.y0 + y) * w;
    let emptyCount = 0;
    let maxWhiteRun = 0;
    let curRun = 0;
    for (let x = box.x0; x < box.x1; x++) {
      if (content[row + x] === 0) {
        emptyCount++;
        curRun++;
        if (curRun > maxWhiteRun) maxWhiteRun = curRun;
      } else {
        curRun = 0;
      }
    }
    const emptyRatio = emptyCount / bw;
    const runRatio = maxWhiteRun / bw;
    // If >= 68% empty AND contains a clean contiguous white gutter span >= 42% width
    score[y] = emptyRatio >= 0.68 && runRatio >= 0.42 ? 0.0 : 1.0;
  }

  return findGutterBands(score, Math.max(3, minGap), 0.1, edgeMarginY);
}

function buildBandsToSegments(bands, totalStart, totalEnd, minSegmentSize) {
  const segs = [];
  let cursor = totalStart;
  for (const b of bands) {
    const absStart = totalStart + b.start;
    const absEnd = totalStart + b.end;
    if (absStart - cursor >= minSegmentSize) {
      segs.push([cursor, absStart]);
    }
    cursor = absEnd;
  }
  if (totalEnd - cursor >= minSegmentSize) {
    segs.push([cursor, totalEnd]);
  }
  return segs;
}

function detectBubblesInPanels(img, panels, readingOrder = 'rtl') {
  try {
    const natW = img.naturalWidth || img.width || 800;
    const natH = img.naturalHeight || img.height || 1200;
    // Ultra-tall webtoon/manhwa strips would distort if downscaled to 420px max height; skip heavy full-strip flood fill
    if (natH / Math.max(1, natW) > 2.2) {
      for (const p of panels) {
        p.bubbles = [];
        p.vision = {
          dirConcentration: 0,
          strongEdgeDensity: 0.08,
          darkInkRatio: 0.2,
          topSkyRatio: 0.1,
          bubbleCount: 0,
          area: Number((p.rect.w * p.rect.h).toFixed(3)),
          aspect: Number(((p.rect.w * natW) / Math.max(1, p.rect.h * natH)).toFixed(2)),
        };
      }
      return;
    }
    const scale = Math.min(1, 420 / Math.max(natW, natH));
    const w = Math.max(64, Math.round(natW * scale));
    const h = Math.max(64, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    const lum = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      lum[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    }

    const visited = new Uint8Array(w * h);
    const stack = new Int32Array(w * h);

    for (const panel of panels) {
      const rx0 = Math.max(1, Math.floor(panel.rect.x * w));
      const ry0 = Math.max(1, Math.floor(panel.rect.y * h));
      const rx1 = Math.min(w - 2, Math.ceil((panel.rect.x + panel.rect.w) * w));
      const ry1 = Math.min(h - 2, Math.ceil((panel.rect.y + panel.rect.h) * h));
      const pw = Math.max(1, rx1 - rx0);
      const ph = Math.max(1, ry1 - ry0);
      const panelArea = pw * ph;

      // Clear visited within panel bounds
      for (let y = ry0; y <= ry1; y++) {
        visited.fill(0, y * w + rx0, y * w + rx1 + 1);
      }

      const found = [];
      for (let y = ry0 + 2; y < ry1 - 2; y += 2) {
        for (let x = rx0 + 2; x < rx1 - 2; x += 2) {
          const idx = y * w + x;
          if (visited[idx] || lum[idx] < 236) continue;

          // Iterative flood-fill over contiguous bright bubble white space
          let sp = 0;
          stack[sp++] = idx;
          visited[idx] = 1;
          let count = 0;
          let minX = x, maxX = x, minY = y, maxY = y;
          let touchesEdge = false;

          while (sp > 0) {
            const cur = stack[--sp];
            const cx = cur % w;
            const cy = (cur - cx) / w;
            count++;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;
            if (cx <= rx0 + 1 || cx >= rx1 - 1 || cy <= ry0 + 1 || cy >= ry1 - 1) {
              touchesEdge = true;
            }
            const neighbors = [cur - 1, cur + 1, cur - w, cur + w];
            for (const n of neighbors) {
              if (n < 0 || n >= w * h || visited[n]) continue;
              const nx = n % w;
              const ny = (n - nx) / w;
              if (nx < rx0 || nx > rx1 || ny < ry0 || ny > ry1) continue;
              if (lum[n] >= 234) {
                visited[n] = 1;
                stack[sp++] = n;
              }
            }
          }

          const bw = maxX - minX + 1;
          const bh = maxY - minY + 1;
          const bboxArea = bw * bh;
          const relArea = bboxArea / panelArea;
          if (touchesEdge && relArea > 0.34) continue; // Ignore giant sky/background
          if (relArea < 0.018 || relArea > 0.36 || bw < 14 || bh < 14) continue;

          // Verify dark Arabic text strokes live inside this bright bubble bounding box
          let inkInside = 0;
          let interiorPixels = 0;
          for (let iy = minY + 2; iy < maxY - 2; iy++) {
            const row = iy * w;
            for (let ix = minX + 2; ix < maxX - 2; ix++) {
              interiorPixels++;
              if (lum[row + ix] < 130) inkInside++;
            }
          }
          const inkRatio = inkInside / Math.max(1, interiorPixels);
          if (inkRatio >= 0.025 && inkRatio <= 0.42) {
            const padX = Math.max(3, Math.round(bw * 0.08));
            const padY = Math.max(3, Math.round(bh * 0.08));
            found.push({
              x: Math.max(0, (minX - padX) / w),
              y: Math.max(0, (minY - padY) / h),
              w: Math.min(1, (bw + padX * 2) / w),
              h: Math.min(1, (bh + padY * 2) / h),
            });
          }
        }
      }

      // Sort bubbles in authentic reading order (RTL: right-to-left, top-to-bottom)
      found.sort((a, b) => {
        const yOverlap = Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.65;
        if (yOverlap) return readingOrder === 'rtl' ? b.x - a.x : a.x - b.x;
        return a.y - b.y;
      });
      panel.bubbles = found.slice(0, 6);

      // === Zero-API Visual Feature Extraction (strictly OUTSIDE speech bubbles!) ===
      const isInsideBubble = (nx, ny) => {
        for (const b of panel.bubbles) {
          if (nx >= b.x && nx <= b.x + b.w && ny >= b.y && ny <= b.y + b.h) return true;
        }
        return false;
      };

      const orientBins = new Int32Array(8);
      let strongEdges = 0;
      let artPixels = 0;
      let darkArtPixels = 0;
      let topSkyPixels = 0;
      let topArtPixels = 0;
      let snowDotCandidates = 0;
      const topCutY = ry0 + Math.floor(ph * 0.3);

      for (let y = ry0 + 1; y < ry1 - 1; y++) {
        const row = y * w;
        const ny = y / h;
        for (let x = rx0 + 1; x < rx1 - 1; x++) {
          if (isInsideBubble(x / w, ny)) continue;
          const idx = row + x;
          const l = lum[idx];
          artPixels++;
          if (l < 48) darkArtPixels++;
          if (y < topCutY) {
            topArtPixels++;
            if (l > 224) topSkyPixels++;
          }

          const gx = lum[idx + 1] - lum[idx - 1];
          const gy = lum[idx + w] - lum[idx - w];
          const mag = Math.abs(gx) + Math.abs(gy);
          if (mag > 88) {
            strongEdges++;
            let ang = Math.atan2(gy, gx);
            if (ang < 0) ang += Math.PI;
            const bin = Math.min(7, Math.floor((ang / Math.PI) * 8));
            orientBins[bin]++;
          }
        }
      }

      const sortedBins = Array.from(orientBins).sort((a, b) => b - a);
      const dirConcentration = strongEdges > 30 ? (sortedBins[0] + sortedBins[1]) / strongEdges : 0;
      const strongEdgeDensity = strongEdges / Math.max(1, artPixels);
      const darkInkRatio = darkArtPixels / Math.max(1, artPixels);
      const topSkyRatio = topSkyPixels / Math.max(1, topArtPixels);

      panel.vision = {
        dirConcentration: Number(dirConcentration.toFixed(3)),
        strongEdgeDensity: Number(strongEdgeDensity.toFixed(3)),
        darkInkRatio: Number(darkInkRatio.toFixed(3)),
        topSkyRatio: Number(topSkyRatio.toFixed(3)),
        bubbleCount: panel.bubbles.length,
        area: Number((panel.rect.w * panel.rect.h).toFixed(3)),
        aspect: Number(((panel.rect.w * natW) / Math.max(1, panel.rect.h * natH)).toFixed(2)),
      };
    }
  } catch {
    for (const p of panels) {
      p.bubbles = [];
      p.vision = null;
    }
  }
}

/**
 * Zero-API Smart Vision Chapter Director (Visual Choreography + Mobile Haptics Only!)
 * Runs automatically on ANY chapter without a curated/AI Story Script.
 * Guarantees:
 * - ZERO guessed stock SFX (no random booms, fake whistles, or room hiss!).
 * - Pure visual pacing & subtle camera motion + tactile mobile Haptic pulses on big impacts.
 * - Real scene Foley only plays on chapters explicitly directed by a curated script or Vision AI.
 */
export function applySmartVisionDirectorToChapter(pages) {
  let panelsSinceLastImpact = 4;

  for (const page of pages) {
    if (page.isCreditPage || !page.panels?.length) continue;
    // Never overwrite pages already directed by a curated Story Script or Vision AI
    if (page.panels.some((p) => p.directed)) continue;

    for (const panel of page.panels) {
      const v = panel.vision || {};
      const isSplash = (v.area || 0) > 0.68 || page.panels.length === 1;
      const isStrongAction = (v.strongEdgeDensity || 0) > 0.145 && (v.dirConcentration || 0) > 0.48;
      const isDarkCloseUp = (v.darkInkRatio || 0) > 0.48 && (v.bubbleCount || 0) <= 1;

      panel.ambience = 'silence';
      panel.sfx = 'none';
      panel.atmosphere = 'none';
      panel.entrance = 'popOut';
      panel.shake = false;
      panel.haptic = 'none';
      panel.eventLabel = '';
      panel.smartVision = true;

      if (isSplash) {
        panel.entrance = 'slam';
        panel.cameraMove = 'dramaticReveal';
        panel.haptic = 'impact';
        panel.eventLabel = 'لقطة درامية شاملة';
        panelsSinceLastImpact = 0;
      } else if (isStrongAction && panelsSinceLastImpact >= 4) {
        panel.entrance = 'slam';
        panel.atmosphere = 'speedLines';
        panel.haptic = 'impact';
        panel.eventLabel = 'مشهد حركة سريعة';
        panelsSinceLastImpact = 0;
      } else if (isDarkCloseUp && panelsSinceLastImpact >= 5) {
        panel.entrance = 'snapFocus';
        panel.atmosphere = 'tensionFocus';
        panel.haptic = 'tension';
        panel.eventLabel = 'لحظة تركيز';
        panelsSinceLastImpact = 0;
      } else {
        panelsSinceLastImpact++;
      }
    }
  }
}

export function detectPanelsForImage(img, options = {}) {
  const {
    readingOrder = 'rtl',
    pageIndex = 0,
    scriptPage = null,
    serverLikelyCredit = false,
    sceneFraming = 'scene', // 'scene' (Whole-Scene default) | 'panel' (Detailed) | 'page' (Full-Page Cinema)
  } = options;
  const framing = sceneFraming === 'panel' ? 'panel' : sceneFraming === 'page' ? 'page' : 'scene';

  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 1200;

  // If a curated or AI-saved Story Script defines exact panels for this page, apply it directly!
  if (scriptPage && Array.isArray(scriptPage.panels) && scriptPage.panels.length > 0 && scriptPage.panels[0].rect) {
    const panels = scriptPage.panels.map((sp, panelIdx) => {
      const r = sp.rect;
      return {
        id: `p${pageIndex}_panel${panelIdx}`,
        pageIndex,
        panelIndex: panelIdx,
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
        focal: { x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 },
        eventLabel: sp.eventLabel || '',
        ambience: sp.ambience || 'silence',
        sfx: sp.sfx || 'none',
        atmosphere: sp.atmosphere || 'none',
        entrance: sp.entrance || 'popOut',
        shake: Boolean(sp.shake),
        cameraMove: sp.cameraMove || 'steady',
        duration: Number(sp.readingSeconds || sp.duration || 4.0),
        caption: sp.caption || '',
        sfxText: sp.sfxText || '',
        bubbles: [],
        directed: true,
      };
    });

    detectBubblesInPanels(img, panels, readingOrder);

  // Refine human reading time using actual detected speech-bubble count & bubble area (never rush dialogue!)
  for (const panel of panels) {
    if (panel.directed) continue;
    const bubbleCount = panel.bubbles?.length || 0;
    if (bubbleCount > 0) {
      const bubbleAreaSum = panel.bubbles.reduce((s, b) => s + b.w * b.h, 0);
      const bubbleTime = 3.2 + bubbleCount * 1.35 + Math.min(3.5, bubbleAreaSum * 16);
      panel.duration = Number(Math.min(11.5, Math.max(panel.duration, bubbleTime)).toFixed(1));
    }
  }

    return {
      pageIndex,
      width: natW,
      height: natH,
      isCreditPage: Boolean(scriptPage.isCreditPage),
      pageSummary: scriptPage.pageSummary || '',
      panels,
    };
  }

  // Downscale for fast pixel analysis (for tall manhwa/webtoon strips, keep width clean & stay inside 4096px mobile canvas limit!)
  const pageAspect = natH / Math.max(1, natW);
  const isWebtoonStrip = pageAspect > 1.85;
  const maxDim = 440;
  let w;
  let h;
  if (isWebtoonStrip) {
    w = Math.min(140, Math.max(72, natW));
    h = Math.min(4096, Math.max(160, Math.round(natH * (w / natW))));
  } else {
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    w = Math.max(64, Math.round(natW * scale));
    h = Math.max(64, Math.round(natH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const lum = new Uint8Array(w * h);
  let colorfulPixels = 0;
  let flatUiPixels = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    lum[p] = (r * 77 + g * 150 + b * 29) >> 8;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (sat > 30) colorfulPixels++;
  }

  const colorRatio = colorfulPixels / Math.max(1, w * h);

  // Sample outer border to detect white vs dark gutter page
  let darkBorder = 0;
  let lightBorder = 0;
  for (let x = 0; x < w; x++) {
    if (lum[x] > 215) lightBorder++;
    else if (lum[x] < 40) darkBorder++;
    if (lum[(h - 1) * w + x] > 215) lightBorder++;
    else if (lum[(h - 1) * w + x] < 40) darkBorder++;
  }
  for (let y = 0; y < h; y++) {
    if (lum[y * w] > 215) lightBorder++;
    else if (lum[y * w] < 40) darkBorder++;
    if (lum[y * w + (w - 1)] > 215) lightBorder++;
    else if (lum[y * w + (w - 1)] < 40) darkBorder++;
  }
  const isDarkGutterPage = darkBorder > lightBorder * 1.45;

  const content = new Uint8Array(w * h);
  let darkPagePixels = 0;
  let brightPagePixels = 0;
  for (let i = 0; i < lum.length; i++) {
    if (lum[i] < 45) darkPagePixels++;
    else if (lum[i] > 180) brightPagePixels++;
    content[i] = isDarkGutterPage ? (lum[i] > 20 ? 1 : 0) : (lum[i] < 236 ? 1 : 0);
  }
  const darkPageRatio = darkPagePixels / Math.max(1, w * h);
  const brightPageRatio = brightPagePixels / Math.max(1, w * h);
  // Full-bleed dark illustration / portrait splash (single-page manga only — NEVER bypass vertical webtoon strip slicing!)
  const isDarkFullBleedArt = !isWebtoonStrip && isDarkGutterPage && (darkPageRatio > 0.56 || brightPageRatio < 0.24);

  const grad = new Uint8Array(w * h);
  let strongArtEdges = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const gx = Math.abs(lum[row + x + 1] - lum[row + x - 1]);
      const gy = Math.abs(lum[row + w + x] - lum[row - w + x]);
      const mag = Math.min(255, (gx + gy) >> 1);
      grad[row + x] = mag;
      if (mag > 42) strongArtEdges++;
      if (mag < 4 && lum[row + x] > 40 && lum[row + x] < 225) flatUiPixels++;
    }
  }
  const flatUiRatio = flatUiPixels / Math.max(1, w * h);
  const strongArtEdgeRatio = strongArtEdges / Math.max(1, w * h);

  // Detect ONLY truly flat recruitment/credit cards — NEVER skip real colored manga covers, splash pages, or tall webtoon strips!
  const isCreditPage = Boolean(
    scriptPage?.isCreditPage ||
    (!isWebtoonStrip && serverLikelyCredit) ||
    (!isWebtoonStrip && pageIndex <= 2 && colorRatio > 0.20 && flatUiRatio > 0.58 && strongArtEdgeRatio < 0.045)
  );

  const trimBox = (x0, y0, x1, y1) => {
    let top = y0;
    let bot = y1;
    let left = x0;
    let right = x1;
    const rw = Math.max(1, x1 - x0);
    const rh = Math.max(1, y1 - y0);

    while (top < bot - 6) {
      let c = 0;
      const row = top * w;
      for (let x = left; x < right; x++) c += content[row + x];
      if (c / rw > 0.022) break;
      top++;
    }
    while (bot > top + 6) {
      let c = 0;
      const row = (bot - 1) * w;
      for (let x = left; x < right; x++) c += content[row + x];
      if (c / rw > 0.022) break;
      bot--;
    }
    while (left < right - 6) {
      let c = 0;
      for (let y = top; y < bot; y++) c += content[y * w + left];
      if (c / rh > 0.022) break;
      left++;
    }
    while (right > left + 6) {
      let c = 0;
      for (let y = top; y < bot; y++) c += content[y * w + (right - 1)];
      if (c / rh > 0.022) break;
      right--;
    }
    return { x0: left, y0: top, x1: right, y1: bot };
  };

  const isSceneMode = framing === 'scene';
  const minPanelW = Math.max(26, Math.round(w * (isSceneMode ? 0.25 : 0.18)));
  const minPanelH = Math.max(24, Math.round(h * (isSceneMode ? 0.16 : 0.11)));
  const minGapH = Math.max(3, Math.round(h * (isSceneMode ? 0.011 : 0.009)));
  const minGapW = Math.max(3, Math.round(w * (isSceneMode ? 0.012 : 0.010)));

  // Verify a candidate gutter band is a TRUE panel gutter (either ultra-clean empty span OR flanked by a panel ink border)
  const hasHorizontalBorderEvidence = (box, band) => {
    const bw = Math.max(1, box.x1 - box.x0);
    const yAbove = Math.max(box.y0, box.y0 + band.start - 3);
    const yBelow = Math.min(box.y1 - 1, box.y0 + band.end + 2);
    const checkRow = (y) => {
      let maxRun = 0;
      let cur = 0;
      const row = y * w;
      for (let x = box.x0; x < box.x1; x++) {
        if (content[row + x]) {
          cur++;
          if (cur > maxRun) maxRun = cur;
        } else {
          cur = 0;
        }
      }
      return maxRun / bw;
    };
    return Math.max(checkRow(yAbove), checkRow(yBelow)) >= 0.36;
  };

  const hasVerticalBorderEvidence = (box, band) => {
    const bh = Math.max(1, box.y1 - box.y0);
    const xLeft = Math.max(box.x0, box.x0 + band.start - 3);
    const xRight = Math.min(box.x1 - 1, box.x0 + band.end + 2);
    const checkCol = (x) => {
      let maxRun = 0;
      let cur = 0;
      for (let y = box.y0; y < box.y1; y++) {
        if (content[y * w + x]) {
          cur++;
          if (cur > maxRun) maxRun = cur;
        } else {
          cur = 0;
        }
      }
      return maxRun / bh;
    };
    return Math.max(checkCol(xLeft), checkCol(xRight)) >= 0.36;
  };

  // Pre-detect enclosed speech bubbles on the FULL page BEFORE splitting, so NO cut can ever slice a sentence in half!
  const pageSpeechBubbles = [];
  if (!isWebtoonStrip && !isCreditPage && !isDarkFullBleedArt) {
    const bVis = new Uint8Array(w * h);
    const bStack = new Int32Array(w * h);
    for (let y = 3; y < h - 3; y += 2) {
      for (let x = 3; x < w - 3; x += 2) {
        const startIdx = y * w + x;
        if (bVis[startIdx] || lum[startIdx] < 232) continue;
        let sp = 0;
        bStack[sp++] = startIdx;
        bVis[startIdx] = 1;
        let minX = x, maxX = x, minY = y, maxY = y;
        let touchesPageEdge = false;
        while (sp > 0) {
          const cur = bStack[--sp];
          const cx = cur % w;
          const cy = (cur - cx) / w;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          if (cx <= 2 || cx >= w - 3 || cy <= 2 || cy >= h - 3) touchesPageEdge = true;
          const nbs = [cur - 1, cur + 1, cur - w, cur + w];
          for (const n of nbs) {
            if (n < 0 || n >= w * h || bVis[n]) continue;
            if (lum[n] >= 230) {
              bVis[n] = 1;
              bStack[sp++] = n;
            }
          }
        }
        const bw0 = maxX - minX + 1;
        const bh0 = maxY - minY + 1;
        if (touchesPageEdge) continue;
        if (bw0 < Math.max(12, w * 0.04) || bh0 < Math.max(14, h * 0.04)) continue;
        if (bw0 > w * 0.55 || bh0 > h * 0.45) continue;
        // Verify dark text strokes live inside this bright bubble
        let ink = 0;
        let totalIn = 0;
        for (let iy = minY + 2; iy < maxY - 2; iy++) {
          const rOff = iy * w;
          for (let ix = minX + 2; ix < maxX - 2; ix++) {
            totalIn++;
            if (lum[rOff + ix] < 135) ink++;
          }
        }
        const inkR = ink / Math.max(1, totalIn);
        if (inkR >= 0.022 && inkR <= 0.48) {
          pageSpeechBubbles.push({
            x0: Math.max(0, minX - 2),
            y0: Math.max(0, minY - 2),
            x1: Math.min(w, maxX + 3),
            y1: Math.min(h, maxY + 3),
          });
        }
      }
    }
  }

  const countStraddlingHorizontalBubbles = (box, band) => {
    if (!pageSpeechBubbles.length) return 0;
    const yCut = box.y0 + Math.round((band.start + band.end) * 0.5);
    let hits = 0;
    for (const bub of pageSpeechBubbles) {
      if (bub.x1 <= box.x0 + 4 || bub.x0 >= box.x1 - 4) continue;
      const above = yCut - bub.y0;
      const below = bub.y1 - yCut;
      if (above >= 6 && below >= 6) hits++;
    }
    return hits;
  };

  const countStraddlingVerticalBubbles = (box, band) => {
    if (!pageSpeechBubbles.length) return 0;
    const xCut = box.x0 + Math.round((band.start + band.end) * 0.5);
    let hits = 0;
    for (const bub of pageSpeechBubbles) {
      if (bub.y1 <= box.y0 + 4 || bub.y0 >= box.y1 - 4) continue;
      const left = xCut - bub.x0;
      const right = bub.x1 - xCut;
      if (left >= 6 && right >= 6) hits++;
    }
    return hits;
  };

  const expandBoxesForStraddlingBubbles = (boxes) => {
    if (!pageSpeechBubbles.length || !boxes.length) return boxes;
    return boxes.map((b) => {
      let { x0, y0, x1, y1 } = b;
      for (const bub of pageSpeechBubbles) {
        const ix0 = Math.max(x0, bub.x0);
        const iy0 = Math.max(y0, bub.y0);
        const ix1 = Math.min(x1, bub.x1);
        const iy1 = Math.min(y1, bub.y1);
        if (ix1 <= ix0 || iy1 <= iy0) continue;
        const interArea = (ix1 - ix0) * (iy1 - iy0);
        const bubArea = Math.max(1, (bub.x1 - bub.x0) * (bub.y1 - bub.y0));
        // If >= 24% of a speech bubble sits inside this panel, expand panel rect to enclose 100% of the bubble!
        if (interArea / bubArea >= 0.24) {
          x0 = Math.min(x0, bub.x0);
          y0 = Math.min(y0, bub.y0);
          x1 = Math.max(x1, bub.x1);
          y1 = Math.max(y1, bub.y1);
        }
      }
      return { x0, y0, x1, y1 };
    });
  };

  const leaves = [];

  const splitRegion = (rx0, ry0, rx1, ry1, depth) => {
    const box = trimBox(rx0, ry0, rx1, ry1);
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    if (bw < minPanelW || bh < minPanelH) return;

    const maxDepth = isSceneMode ? 3 : 4;
    if (depth >= maxDepth || (bw < w * (isSceneMode ? 0.46 : 0.34) && bh < h * (isSceneMode ? 0.34 : 0.24))) {
      leaves.push(box);
      return;
    }

    const rowProj = new Float32Array(bh);
    for (let y = 0; y < bh; y++) {
      const row = (box.y0 + y) * w;
      let sum = 0;
      for (let x = box.x0; x < box.x1; x++) sum += content[row + x];
      rowProj[y] = sum / bw;
    }

    const colProj = new Float32Array(bw);
    for (let x = 0; x < bw; x++) {
      let sum = 0;
      const col = box.x0 + x;
      for (let y = box.y0; y < box.y1; y++) sum += content[y * w + col];
      colProj[x] = sum / bh;
    }

    const edgeMarginY = Math.max(8, Math.round(bh * 0.09));
    const edgeMarginX = Math.max(8, Math.round(bw * 0.10));

    // Strict clean gutters first — NEVER cut through bright clothing, sky, or speech bubbles!
    const hStrictThresh = isDarkGutterPage ? 0.004 : (isSceneMode ? 0.012 : 0.020);
    const vStrictThresh = isDarkGutterPage ? 0.004 : (isSceneMode ? 0.010 : 0.018);
    let hBands = findGutterBands(rowProj, minGapH, hStrictThresh, edgeMarginY)
      .filter((b) => countStraddlingHorizontalBubbles(box, b) === 0);
    if (!hBands.length && !isDarkGutterPage && bh > h * 0.36) {
      const softH = findGutterBands(rowProj, minGapH + 1, isSceneMode ? 0.024 : 0.040, edgeMarginY);
      hBands = softH.filter((b) => hasHorizontalBorderEvidence(box, b) && countStraddlingHorizontalBubbles(box, b) === 0);
    }
    // Bridged-gutter fallback ONLY on light-gutter manga when flanked by real borders AND NOT slicing any speech bubbles!
    if (!hBands.length && !isDarkGutterPage && bh > h * 0.48 && depth <= 1) {
      const bridged = findBridgedHorizontalGutters(content, w, box, minGapH + 2, edgeMarginY);
      hBands = bridged.filter((b) => hasHorizontalBorderEvidence(box, b) && countStraddlingHorizontalBubbles(box, b) === 0);
    }

    let vBands = findGutterBands(colProj, minGapW, vStrictThresh, edgeMarginX)
      .filter((b) => countStraddlingVerticalBubbles(box, b) === 0);
    if (!vBands.length && !isDarkGutterPage && bw > w * 0.48) {
      const softV = findGutterBands(colProj, minGapW + 1, isSceneMode ? 0.020 : 0.034, edgeMarginX);
      vBands = softV.filter((b) => hasVerticalBorderEvidence(box, b) && countStraddlingVerticalBubbles(box, b) === 0);
    }

    const hSegs = buildBandsToSegments(hBands, box.y0, box.y1, minPanelH);
    const vSegs = buildBandsToSegments(vBands, box.x0, box.x1, minPanelW);

    if (hSegs.length >= 2) {
      for (const [sy0, sy1] of hSegs) {
        splitRegion(box.x0, sy0, box.x1, sy1, depth + 1);
      }
      return;
    }

    if (vSegs.length >= 2) {
      // In Whole-Scene mode, avoid splitting a row into cramped vertical slivers (keeps speaker + dialogue together!)
      if (isSceneMode) {
        const hasCrampedSlice = vSegs.some(([sx0, sx1]) => (sx1 - sx0) < w * 0.33 || bh / Math.max(1, sx1 - sx0) > 2.15);
        if (hasCrampedSlice && bw <= w * 0.96 && bh <= h * 0.44) {
          leaves.push(box);
          return;
        }
      }
      const ordered = readingOrder === 'rtl' ? [...vSegs].reverse() : vSegs;
      for (const [sx0, sx1] of ordered) {
        splitRegion(sx0, box.y0, sx1, box.y1, depth + 1);
      }
      return;
    }

    leaves.push(box);
  };

  // Helper: evaluate if a box is a text-only / orphan speech bubble or skinny fragment with almost no character art
  const measureBoxArt = (b) => {
    const bw = Math.max(1, b.x1 - b.x0);
    const bh = Math.max(1, b.y1 - b.y0);
    let darkArt = 0;
    let bright = 0;
    let strongEdge = 0;
    let total = 0;
    for (let y = b.y0; y < b.y1; y++) {
      const row = y * w;
      for (let x = b.x0; x < b.x1; x++) {
        const l = lum[row + x];
        const g = grad[row + x];
        if (l < 95) darkArt++;
        if (l > 224) bright++;
        if (g > 36) strongEdge++;
        total++;
      }
    }
    const n = Math.max(1, total);
    const brightRatio = bright / n;
    const darkRatio = darkArt / n;
    const edgeRatio = strongEdge / n;
    const relArea = (bw * bh) / Math.max(1, w * h);
    const isTextOrBubbleOnly = brightRatio > 0.78 && darkRatio < 0.085 && edgeRatio < 0.14;
    const isTinySliver = isWebtoonStrip
      ? bh < Math.round((natW / Math.max(1, natH)) * h * 0.42)
      : (relArea < (isSceneMode ? 0.085 : 0.045) || bw < w * (isSceneMode ? 0.28 : 0.19) || bh < h * (isSceneMode ? 0.17 : 0.11));
    return { bw, bh, brightRatio, darkRatio, edgeRatio, relArea, isOrphan: isTextOrBubbleOnly || isTinySliver };
  };

  // Merge orphan speech bubbles & fragmented slivers back into their speaker's panel so character + dialogue stay WHOLE!
  const mergeOrphanAndSmallFragments = (boxes) => {
    if (boxes.length <= 1) return boxes;
    const list = boxes.map((b) => ({ ...b }));
    const unionBox = (a, b) => ({
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1),
    });

    let changed = true;
    let guard = 0;
    while (changed && list.length > 1 && guard++ < 16) {
      changed = false;
      for (let i = 0; i < list.length; i++) {
        const m = measureBoxArt(list[i]);
        if (!m.isOrphan) continue;
        // Find best adjacent neighbor (prefer same-row horizontal neighbor on manga, vertical neighbor on webtoon)
        let bestIdx = -1;
        let bestScore = Infinity;
        const a = list[i];
        const acx = (a.x0 + a.x1) * 0.5;
        const acy = (a.y0 + a.y1) * 0.5;

        for (let j = 0; j < list.length; j++) {
          if (i === j) continue;
          const b = list[j];
          const gapX = Math.max(0, Math.max(a.x0 - b.x1, b.x0 - a.x1));
          const gapY = Math.max(0, Math.max(a.y0 - b.y1, b.y0 - a.y1));
          const yOverlap = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
          const xOverlap = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
          const merged = unionBox(a, b);
          // Don't merge into an absurdly huge box unless necessary
          if (!isWebtoonStrip && (merged.x1 - merged.x0) * (merged.y1 - merged.y0) > w * h * 0.72 && list.length > 2) {
            continue;
          }
          if (isWebtoonStrip) {
            // Only merge with immediate vertical neighbor (prev or next) and never chain-merge into an overly tall strip
            if (Math.abs(j - i) !== 1) continue;
            const pxPerW = Math.max(16, (natW / Math.max(1, natH)) * h);
            const maxMergedH = pxPerW * (isSceneMode ? 1.65 : 1.25);
            if (gapY > pxPerW * 0.45 || (merged.y1 - merged.y0) > maxMergedH) continue;
            const score = gapY;
            if (score < bestScore) {
              bestScore = score;
              bestIdx = j;
            }
          } else {
            const sameRowBonus = yOverlap > Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.35 ? 0.5 : 1.0;
            const sameColBonus = xOverlap > Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.35 ? 0.75 : 1.0;
            const bcx = (b.x0 + b.x1) * 0.5;
            const bcy = (b.y0 + b.y1) * 0.5;
            const dist = (gapX * 2 + gapY * 2 + Math.hypot(acx - bcx, acy - bcy) * 0.25) * sameRowBonus * sameColBonus;
            if (dist < bestScore) {
              bestScore = dist;
              bestIdx = j;
            }
          }
        }

        if (bestIdx >= 0) {
          const merged = unionBox(list[i], list[bestIdx]);
          const keepIdx = Math.min(i, bestIdx);
          const dropIdx = Math.max(i, bestIdx);
          list[keepIdx] = merged;
          list.splice(dropIdx, 1);
          changed = true;
          break;
        }
      }
    }
    return list;
  };

  // Smart Webtoon / Colored Manhwa Long-Strip Slicer (preserves FULL character body + dialogue together!)
  const sliceWebtoonStrip = () => {
    const pxPerRealWidth = Math.max(16, (natW / Math.max(1, natH)) * h);
    if (framing === 'page') {
      // Full-Page Cinema Sweep: large 2.4x full-scene glides with generous overlap
      const maxSweepH = Math.max(24, Math.round(pxPerRealWidth * 2.4));
      if (h <= maxSweepH) return [{ x0: 0, y0: 0, x1: w, y1: h }];
      const count = Math.max(2, Math.ceil(h / (pxPerRealWidth * 2.1)));
      const overlap = Math.round(pxPerRealWidth * 0.16);
      const span = (h + overlap * (count - 1)) / count;
      const sweeps = [];
      for (let k = 0; k < count; k++) {
        const by0 = Math.max(0, Math.round(k * (span - overlap)));
        const by1 = Math.min(h, k === count - 1 ? h : Math.round(by0 + span));
        sweeps.push({ x0: 0, y0: by0, x1: w, y1: by1 });
      }
      return sweeps;
    }

    const sampleStepX = Math.max(1, Math.floor(w / 56));
    const marginX = Math.max(2, Math.floor(w * 0.04));
    const isSolidRow = new Uint8Array(h);
    const rowEnergy = new Float32Array(h);

    for (let y = 0; y < h; y++) {
      const rowOff = y * w * 4;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let cnt = 0;
      for (let x = marginX; x < w - marginX; x += sampleStepX) {
        const idx = rowOff + x * 4;
        sumR += data[idx];
        sumG += data[idx + 1];
        sumB += data[idx + 2];
        cnt++;
      }
      const mR = sumR / Math.max(1, cnt);
      const mG = sumG / Math.max(1, cnt);
      const mB = sumB / Math.max(1, cnt);
      let dev = 0;
      for (let x = marginX; x < w - marginX; x += sampleStepX) {
        const idx = rowOff + x * 4;
        dev += Math.abs(data[idx] - mR) + Math.abs(data[idx + 1] - mG) + Math.abs(data[idx + 2] - mB);
      }
      const meanDev = dev / Math.max(1, cnt * 3);
      rowEnergy[y] = meanDev;
      isSolidRow[y] = meanDev < 9.5 ? 1 : 0;
    }

    // Require a TRUE inter-panel gap (6.5% width in scene mode) so floating speech bubbles stay intact
    const minGutterRows = Math.max(3, Math.round(pxPerRealWidth * (isSceneMode ? 0.065 : 0.038)));
    const bands = [];
    let inBand = false;
    let bStart = 0;
    for (let y = 0; y < h; y++) {
      if (isSolidRow[y]) {
        if (!inBand) {
          inBand = true;
          bStart = y;
        }
      } else if (inBand) {
        inBand = false;
        if (y - bStart >= minGutterRows) {
          bands.push([bStart, y]);
        }
      }
    }
    if (inBand && h - bStart >= minGutterRows) {
      bands.push([bStart, h]);
    }

    // Preserve standalone floating Arabic speech bubbles / caption boxes on black/white webtoon voids
    const minSegH = Math.max(8, Math.round(pxPerRealWidth * (isSceneMode ? 0.18 : 0.14)));
    const rawSegs = [];
    let cur = 0;
    for (const [g0, g1] of bands) {
      if (g0 - cur >= minSegH) rawSegs.push([cur, g0]);
      cur = g1;
    }
    if (h - cur >= minSegH) rawSegs.push([cur, h]);
    if (!rawSegs.length) rawSegs.push([0, h]);

    // Merge close floating speech bubbles into their speaker's panel (capped at maxMergedH so panels never chain-merge!)
    const mergedRaw = mergeOrphanAndSmallFragments(rawSegs.map(([sy0, sy1]) => ({ x0: 0, y0: sy0, x1: w, y1: sy1 })));

    // Keep beats crisp and readable on BOTH desktop 16:9 interactive mode and mobile 9:16!
    const maxBeatH = Math.max(minSegH + 6, Math.round(pxPerRealWidth * (isSceneMode ? 1.65 : 1.22)));
    const idealBeatH = Math.max(minSegH + 4, Math.round(pxPerRealWidth * (isSceneMode ? 1.28 : 0.96)));
    const overlap = Math.round(pxPerRealWidth * 0.14);
    const searchWin = Math.max(4, Math.round(pxPerRealWidth * 0.16));
    const out = [];
    for (const seg of mergedRaw) {
      const segH = seg.y1 - seg.y0;
      if (segH <= maxBeatH) {
        out.push(seg);
      } else {
        const count = Math.max(2, Math.ceil(segH / idealBeatH));
        const step = segH / count;
        const cuts = [seg.y0];
        for (let k = 1; k < count; k++) {
          const targetY = Math.round(seg.y0 + k * step);
          const lo = Math.max(cuts[cuts.length - 1] + minSegH, targetY - searchWin);
          const hi = Math.min(seg.y1 - minSegH, targetY + searchWin);
          if (lo > hi) break;
          let bestY = Math.min(hi, Math.max(lo, targetY));
          let bestE = Infinity;
          for (let y = lo; y <= hi; y++) {
            const e = rowEnergy[y] + Math.abs(y - targetY) * 0.15;
            if (e < bestE) {
              bestE = e;
              bestY = y;
            }
          }
          cuts.push(bestY);
        }
        cuts.push(seg.y1);
        for (let k = 0; k < cuts.length - 1; k++) {
          const by0 = Math.max(seg.y0, cuts[k] - (k > 0 ? Math.round(overlap * 0.5) : 0));
          const by1 = Math.min(seg.y1, cuts[k + 1] + (k < cuts.length - 2 ? Math.round(overlap * 0.5) : 0));
          if (by1 - by0 >= Math.max(8, Math.round(minSegH * 0.65))) {
            out.push({ x0: 0, y0: by0, x1: w, y1: by1 });
          }
        }
      }
    }
    return out;
  };

  if (isWebtoonStrip) {
    leaves.push(...sliceWebtoonStrip());
  } else if (isCreditPage || isDarkFullBleedArt || framing === 'page') {
    leaves.push({ x0: 0, y0: 0, x1: w, y1: h });
  } else {
    splitRegion(0, 0, w, h, 0);
  }

  const minWebtoonBoxH = Math.max(6, Math.round((natW / Math.max(1, natH)) * h * 0.12));
  let finalBoxes = isWebtoonStrip
    ? leaves.filter((b) => (b.y1 - b.y0) >= minWebtoonBoxH)
    : expandBoxesForStraddlingBubbles(
        mergeOrphanAndSmallFragments(leaves.filter((b) => ((b.x1 - b.x0) * (b.y1 - b.y0)) / (w * h) >= 0.025))
      );

  if (finalBoxes.length === 0) {
    finalBoxes = [{ x0: 0, y0: 0, x1: w, y1: h }];
  } else if (finalBoxes.length === 1 && natW > natH * 1.15 && !isCreditPage && framing !== 'page') {
    const b = finalBoxes[0];
    const midX = (b.x0 + b.x1) >> 1;
    finalBoxes =
      readingOrder === 'rtl'
        ? [
            { x0: midX, y0: b.y0, x1: b.x1, y1: b.y1 },
            { x0: b.x0, y0: b.y0, x1: midX, y1: b.y1 },
            b,
          ]
        : [
            { x0: b.x0, y0: b.y0, x1: midX, y1: b.y1 },
            { x0: midX, y0: b.y0, x1: b.x1, y1: b.y1 },
            b,
          ];
  }

  const maxPanelsPerImage = isWebtoonStrip ? 120 : (isSceneMode ? 6 : 8);
  if (finalBoxes.length > maxPanelsPerImage) {
    if (isWebtoonStrip) {
      finalBoxes = finalBoxes.slice(0, maxPanelsPerImage);
    } else {
      finalBoxes = finalBoxes
        .map((b, idx) => ({ b, idx, area: (b.x1 - b.x0) * (b.y1 - b.y0) }))
        .sort((a, b) => b.area - a.area)
        .slice(0, maxPanelsPerImage)
        .sort((a, b) => a.idx - b.idx)
        .map((item) => item.b);
    }
  }

  // Zero-hallucination clean neutral defaults — generous padding so overhanging hair/weapons/bubbles NEVER clip!
  const panels = finalBoxes.map((b, panelIdx) => {
    const padX = Math.round(w * (isWebtoonStrip ? 0 : isSceneMode ? 0.020 : 0.012));
    const padY = Math.round(h * (isWebtoonStrip ? 0 : isSceneMode ? 0.016 : 0.010));
    const x0 = Math.max(0, b.x0 - padX);
    const y0 = Math.max(0, b.y0 - padY);
    const x1 = Math.min(w, b.x1 + padX);
    const y1 = Math.min(h, b.y1 + padY);

    let brightCount = 0;
    let bubbleInkCount = 0;
    let textLikeEdges = 0;
    let total = 0;
    let fxSum = 0;
    let fySum = 0;
    let weightSum = 0;

    for (let y = y0; y < y1; y++) {
      const row = y * w;
      for (let x = x0; x < x1; x++) {
        const l = lum[row + x];
        const g = grad[row + x];
        if (l > 228) {
          brightCount++;
          if (g > 28) bubbleInkCount++;
        } else if (l > 105 && g > 32) {
          textLikeEdges++;
        }
        const weight = g + (l < 85 ? 18 : 2);
        fxSum += x * weight;
        fySum += y * weight;
        weightSum += weight;
        total++;
      }
    }

    total = Math.max(1, total);
    const brightRatio = brightCount / total;
    const bubbleInkRatio = bubbleInkCount / total;
    const textHint = textLikeEdges / total;

    const nx = x0 / w;
    const ny = y0 / h;
    const nw = Math.max(0.05, (x1 - x0) / w);
    const nh = Math.max(0.05, (y1 - y0) / h);
    const area = nw * nh;
    const realAspect = (nw * natW) / Math.max(1, nh * natH);
    const isSplash = !isWebtoonStrip && (area > 0.72 || finalBoxes.length === 1);

    // Gentle, natural camera choreography — never chaotic!
    let cameraMove = 'steady';
    if (isSplash) {
      cameraMove = 'dramaticReveal';
    } else if (realAspect > 1.75) {
      cameraMove = readingOrder === 'rtl' ? 'panLeft' : 'panRight';
    } else if (realAspect < 0.58) {
      cameraMove = 'tiltDown';
    } else {
      cameraMove = panelIdx % 2 === 0 ? 'zoomIn' : 'steady';
    }

    // Human-paced Arabic reading duration (3.5s silent art -> 5.5s-10.5s dialogue panels!)
    // Works accurately on BOTH B&W manga AND dark-background colored manhwa strips!
    const hasWhiteBubble = brightRatio >= 0.045 && (bubbleInkRatio >= 0.008 || textHint >= 0.035);
    const visualBase = isSplash ? 5.2 : isWebtoonStrip ? 3.8 : 3.6 + Math.min(1.6, area * 2.6);
    const dialogueExtra = hasWhiteBubble
      ? Math.min(5.2, 1.35 + brightRatio * 6.5 + bubbleInkRatio * 34 + textHint * 10)
      : (textHint > 0.06 ? Math.min(1.8, textHint * 12) : 0);
    const duration = Number(Math.min(10.5, Math.max(3.5, visualBase + dialogueExtra)).toFixed(1));

    const aiOverride = scriptPage?.panels?.[panelIdx] || null;

    return {
      id: `p${pageIndex}_panel${panelIdx}`,
      pageIndex,
      panelIndex: panelIdx,
      rect: { x: nx, y: ny, w: nw, h: nh },
      focal: {
        x: Math.min(nx + nw * 0.85, Math.max(nx + nw * 0.15, weightSum > 0 ? fxSum / weightSum / w : nx + nw * 0.5)),
        y: Math.min(ny + nh * 0.85, Math.max(ny + nh * 0.15, weightSum > 0 ? fySum / weightSum / h : ny + nh * 0.5)),
      },
      eventLabel: aiOverride?.eventLabel || (isSplash ? 'لقطة صفحة كاملة' : ''),
      ambience: aiOverride?.ambience || 'silence',
      sfx: aiOverride?.sfx || (isSplash && !isCreditPage ? 'subtleSwell' : 'none'),
      atmosphere: aiOverride?.atmosphere || 'none',
      entrance: aiOverride?.entrance || (isSplash ? 'dramaticReveal' : 'popOut'),
      shake: Boolean(aiOverride?.shake),
      cameraMove: aiOverride?.cameraMove || cameraMove,
      duration: Number(aiOverride?.readingSeconds || aiOverride?.duration || duration),
      caption: aiOverride?.caption || '',
      sfxText: aiOverride?.sfxText || '',
      bubbles: [],
      directed: Boolean(aiOverride),
    };
  });

  detectBubblesInPanels(img, panels, readingOrder);

  // Refine human reading time using actual detected speech-bubble count & bubble area (never rush dialogue!)
  for (const panel of panels) {
    if (panel.directed) continue;
    const bubbleCount = panel.bubbles?.length || 0;
    if (bubbleCount > 0) {
      const bubbleAreaSum = panel.bubbles.reduce((s, b) => s + b.w * b.h, 0);
      const bubbleTime = 3.2 + bubbleCount * 1.35 + Math.min(3.5, bubbleAreaSum * 16);
      panel.duration = Number(Math.min(11.5, Math.max(panel.duration, bubbleTime)).toFixed(1));
    }
  }

  return {
    pageIndex,
    width: natW,
    height: natH,
    isCreditPage,
    pageSummary: scriptPage?.pageSummary || '',
    panels,
  };
}
