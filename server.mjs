import http from 'node:http';
import fs from 'node:fs/promises';
import { statSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import os from 'node:os';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  list3asqCatalog,
  get3asqChapters,
  listFareeqxCatalog,
  getFareeqxChapters,
  listAzoraCatalog,
  getAzoraChapters,
  listOnmaCatalog,
  getOnmaChapters,
  listMangatimeCatalog,
  getMangatimeChapters,
  parseMangatimeChapterUrl,
  getMangatimeChapterPages,
  getVerifiedCompleteCatalog,
  recommendVerifiedCatalog,
  getSeriesMetadata,
  listAllSourcesCatalog,
  getMergedChapters,
  mergeChaptersAcrossAllSources,
  findChapterAlternatives,
  checkLibraryChapterUpdates,
} from './sources.mjs';
import {
  getStorageMode,
  validateUsername,
  normalizeUsername,
  hashPassword,
  verifyPassword,
  createSessionToken,
  parseCookies,
  buildSessionCookieHeader,
  buildOauthStateCookieHeader,
  verifyOauthStateValue,
  getSessionPayload,
  defaultUserData,
  sanitizeUserData,
  getUser,
  saveUser,
  revokeUserSessions,
  updateUserDataOnly,
  findOrCreateGoogleUser,
  linkGoogleToLocalUser,
  unlinkGoogleFromLocalUser,
  isAdminUser,
  toPublicProfile,
  getSeriesRatingSummary,
  setSeriesRating,
  listComments,
  addComment,
  deleteOwnComment,
  getChapterLikeStatus,
  toggleChapterLike,
  getWeeklyVoteSummary,
  castWeeklyVote,
  getSiteConfig,
  updateSiteConfig,
  getAdminOverviewStats,
  listAdminUsers,
  setUserMuted,
  listAdminComments,
  adminDeleteComment,
  resetWeeklyVotes,
  adminDeleteUser,
  recordPresencePing,
  getLivePresenceStats,
  createContentReport,
  listAdminReports,
  updateReportStatus,
  deleteReport,
  recordAdminAudit,
  listAdminAuditLog,
  exportAdminBackup,
} from './store.mjs';

const gzipAsync = promisify(zlib.gzip);

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
// Opt-in for local deployments behind a known reverse proxy (e.g. cloudflared tunnel).
const TRUST_PROXY = /^(1|true|yes)$/i.test(String(process.env.TRUST_PROXY || '').trim());
// Optional canonical public origin (e.g. https://manga-motion-studio-ten.vercel.app). When set, it is the
// single source of truth for same-origin checks and OAuth redirect_uri (never read from request headers).
const APP_ORIGIN = (() => {
  const raw = String(process.env.APP_ORIGIN || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad_protocol');
    return parsed.origin.toLowerCase();
  } catch {
    console.warn('[Config] APP_ORIGIN غير صالح — تم تجاهله واستخدام ترويسة Host');
    return '';
  }
})();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PUBLIC_AUDIO_DIR = path.join(PUBLIC_DIR, 'audio');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_SCRIPTS_DIR = path.join(DATA_DIR, 'scripts');
const CACHE_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'mangamotion-cache') : path.join(__dirname, '.cache');
const IMG_CACHE_DIR = path.join(CACHE_DIR, 'images');
const CHAPTER_CACHE_DIR = path.join(CACHE_DIR, 'chapters');
const SCRIPT_CACHE_DIR = path.join(CACHE_DIR, 'scripts');
const AUDIO_CACHE_DIR = path.join(CACHE_DIR, 'audio');
const SERIES_CACHE_DIR = path.join(CACHE_DIR, 'series');

// Stable per-deployment build id used for zero-touch client auto-update checks.
// Vercel exposes deployment-specific values; local dev derives it from file stats.
const BUILD_ID = (() => {
  const envId = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || '').trim();
  if (envId) return envId.slice(0, 64);
  const signature = ['public/js/app.js', 'public/sw.js', 'public/css/style.css', 'public/index.html', 'server.mjs', 'sources.mjs']
    .map((rel) => {
      try {
        const st = statSync(path.join(__dirname, rel));
        return `${st.size}:${Math.round(st.mtimeMs)}`;
      } catch {
        return '0';
      }
    })
    .join('|');
  return 'local-' + crypto.createHash('sha1').update(signature).digest('hex').slice(0, 12);
})();

// Optional server-side .env loader (so site owner can optionally set GEMINI_API_KEY once; friends never need keys!)
async function loadDotEnv() {
  try {
    const raw = await fs.readFile(path.join(__dirname, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    }
  } catch {
    // No .env file — 100% fine, runs completely offline/zero-API!
  }
}
await loadDotEnv();

const PORT = Number(process.env.PORT) || 3737;
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '0.0.0.0');

// Production caching & hygiene limits
const IMG_LRU_MAX_ENTRIES = 40;
const IMG_LRU_MAX_BYTES = 25 * 1024 * 1024; // ~25 MB in-memory hot image cache
const IMG_DISK_CACHE_MAX_BYTES = 350 * 1024 * 1024; // 350 MB disk cap for .cache/images/

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

await Promise.all([
  fs.mkdir(IMG_CACHE_DIR, { recursive: true }).catch(() => {}),
  fs.mkdir(CHAPTER_CACHE_DIR, { recursive: true }).catch(() => {}),
  fs.mkdir(SCRIPT_CACHE_DIR, { recursive: true }).catch(() => {}),
  fs.mkdir(AUDIO_CACHE_DIR, { recursive: true }).catch(() => {}),
  fs.mkdir(SERIES_CACHE_DIR, { recursive: true }).catch(() => {}),
  IS_VERCEL ? Promise.resolve() : fs.mkdir(DATA_SCRIPTS_DIR, { recursive: true }).catch(() => {}),
]);

// === IN-MEMORY IMAGE LRU CACHE (max 40 buffers, ~25MB cap) ===
const imgLru = new Map(); // hash -> { buf, contentType, etag, size }
let imgLruBytes = 0;

function imgLruGet(key) {
  const entry = imgLru.get(key);
  if (!entry) return null;
  imgLru.delete(key);
  imgLru.set(key, entry);
  return entry;
}

function imgLruSet(key, entry) {
  if (!entry || !entry.buf || entry.size > IMG_LRU_MAX_BYTES) return;
  if (imgLru.has(key)) {
    imgLruBytes -= imgLru.get(key).size;
    imgLru.delete(key);
  }
  while (
    imgLru.size >= IMG_LRU_MAX_ENTRIES ||
    (imgLruBytes + entry.size > IMG_LRU_MAX_BYTES && imgLru.size > 0)
  ) {
    const oldestKey = imgLru.keys().next().value;
    const oldest = imgLru.get(oldestKey);
    imgLruBytes -= oldest.size;
    imgLru.delete(oldestKey);
  }
  imgLru.set(key, entry);
  imgLruBytes += entry.size;
}

// === STARTUP DISK CACHE HYGIENE CAP (350 MB for .cache/images/) ===
async function pruneImageDiskCache(maxBytes = IMG_DISK_CACHE_MAX_BYTES) {
  try {
    const names = await fs.readdir(IMG_CACHE_DIR);
    if (!names.length) return;

    const entries = [];
    let totalBytes = 0;
    for (const name of names) {
      const full = path.join(IMG_CACHE_DIR, name);
      try {
        const st = await fs.stat(full);
        if (!st.isFile()) continue;
        totalBytes += st.size;
        entries.push({ name, full, size: st.size, mtimeMs: st.mtimeMs });
      } catch {
        // File vanished during scan
      }
    }

    if (totalBytes <= maxBytes) return;

    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const targetBytes = Math.floor(maxBytes * 0.9);
    const byName = new Map(entries.map((e) => [e.name, e]));
    const deleted = new Set();
    let evictedFiles = 0;
    let freedBytes = 0;

    for (const item of entries) {
      if (totalBytes <= targetBytes) break;
      if (deleted.has(item.name)) continue;

      const base = item.name.replace(/\.(bin|json)$/i, '');
      const companions = [item.name];
      if (item.name.endsWith('.bin')) companions.push(`${base}.json`);
      else if (item.name.endsWith('.json')) companions.push(`${base}.bin`);

      for (const fname of companions) {
        if (deleted.has(fname)) continue;
        const entry = byName.get(fname);
        if (!entry) continue;
        try {
          await fs.unlink(entry.full);
          deleted.add(fname);
          totalBytes -= entry.size;
          freedBytes += entry.size;
          evictedFiles++;
        } catch {
          // Ignore unlink race
        }
      }
    }

    if (evictedFiles > 0) {
      console.log(
        `[Cache Hygiene] Evicted ${evictedFiles} old image cache file(s), freed ${(freedBytes / (1024 * 1024)).toFixed(1)} MB`
      );
    }
  } catch (err) {
    console.warn('[Cache Hygiene] Skipping cleanup:', err?.message || err);
  }
}

void pruneImageDiskCache();

// === HTTP COMPRESSION (GZIP) & ETAG HELPERS ===
function acceptsGzip(req) {
  const ae = String(req?.headers?.['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(ae)) return false;
  if (/\bgzip\s*;\s*q\s*=\s*0(?:\.0+)?\b/i.test(ae)) return false;
  return true;
}

function isCompressibleType(contentType = '') {
  return /^(?:text\/|application\/(?:json|javascript|xml)|image\/svg\+xml)/i.test(contentType);
}

function makeStatEtag(stat, weak = false) {
  const tag = `"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
  return weak ? `W/${tag}` : tag;
}

function makeBufferEtag(buf) {
  return `"${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20)}"`;
}

function isIfNoneMatch(req, etag) {
  const inm = req?.headers?.['if-none-match'];
  if (!inm || !etag) return false;
  if (String(inm).trim() === '*') return true;
  const cleanTarget = etag.replace(/^W\//, '');
  return String(inm)
    .split(',')
    .map((tag) => tag.trim().replace(/^W\//, ''))
    .some((tag) => tag === cleanTarget);
}

async function sendPayload(req, res, statusCode, headers, payload) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
  const outHeaders = { ...headers };
  const contentType = outHeaders['Content-Type'] || outHeaders['content-type'] || '';

  if (isCompressibleType(contentType)) {
    const existingVary = outHeaders.Vary || outHeaders.vary;
    outHeaders.Vary = existingVary
      ? existingVary.includes('Accept-Encoding')
        ? existingVary
        : `${existingVary}, Accept-Encoding`
      : 'Accept-Encoding';

    if (buf.length > 0 && acceptsGzip(req)) {
      const compressed = await gzipAsync(buf, { level: zlib.constants.Z_DEFAULT_COMPRESSION });
      outHeaders['Content-Encoding'] = 'gzip';
      outHeaders['Content-Length'] = compressed.length;
      res.writeHead(statusCode, outHeaders);
      res.end(req.method === 'HEAD' ? undefined : compressed);
      return;
    }
  }

  outHeaders['Content-Length'] = buf.length;
  res.writeHead(statusCode, outHeaders);
  res.end(req.method === 'HEAD' ? undefined : buf);
}

async function sendJson(req, res, statusCode, data, extraHeaders = {}) {
  // Default JSON API responses to private/no-store so authenticated payloads
  // (accounts, library, reading progress) can never be cached by shared proxies.
  // Public catalog/proxy routes explicitly opt in with their own Cache-Control.
  const hasCacheControl = Object.keys(extraHeaders).some((k) => k.toLowerCase() === 'cache-control');
  await sendPayload(
    req,
    res,
    statusCode,
    {
      'Content-Type': 'application/json; charset=utf-8',
      ...(hasCacheControl ? null : { 'Cache-Control': 'private, no-store' }),
      ...extraHeaders,
    },
    JSON.stringify(data)
  );
}

function getLanIpv4Addresses() {
  const addrs = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const info of list) {
      if (info && info.family === 'IPv4' && !info.internal && info.address) {
        addrs.push(info.address);
      }
    }
  }
  return addrs;
}

function hashUrl(urlStr) {
  return crypto.createHash('sha256').update(urlStr.trim()).digest('hex').slice(0, 24);
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 192 && parts[1] === 0 && parts[2] === 0) return true;
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] >= 224) return true; // Multicast & reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || /^fe[c-f]/i.test(lower) || lower.startsWith('ff')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    const err = new Error('رابط غير صالح');
    err.statusCode = 400;
    throw err;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    const err = new Error('يُسمح فقط بروابط http و https');
    err.statusCode = 400;
    throw err;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    const err = new Error('غير مسموح بالوصول إلى عناوين محلية');
    err.statusCode = 400;
    throw err;
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      const err = new Error('عنوان IP غير مسموح');
      err.statusCode = 400;
      throw err;
    }
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records.length || records.some((r) => isPrivateIp(r.address))) {
    const err = new Error('لا يمكن الوصول إلى هذا النطاق');
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

// Hop-by-hop SSRF-safe external fetch: validates EVERY redirect target BEFORE connecting
async function safeFetchExternal(rawUrl, init = {}, maxHops = 4) {
  let currentUrl = rawUrl;
  let initialHost = '';
  for (let hop = 0; hop <= maxHops; hop++) {
    const parsed = await assertSafeExternalUrl(currentUrl);
    if (hop === 0) initialHost = parsed.hostname.toLowerCase();
    const hopHeaders = { ...(init.headers || {}) };
    if (hop > 0 && parsed.hostname.toLowerCase() !== initialHost) {
      delete hopHeaders.Authorization;
      delete hopHeaders.authorization;
      delete hopHeaders.Cookie;
      delete hopHeaders.cookie;
      delete hopHeaders.Referer;
      delete hopHeaders.referer;
    }
    const res = await fetch(parsed.href, { ...init, headers: hopHeaders, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      res.body?.cancel?.().catch(() => {});
      if (!loc || hop >= maxHops) {
        const err = new Error('عدد عمليات إعادة التوجيه غير مسموح');
        err.statusCode = 502;
        throw err;
      }
      currentUrl = new URL(loc, parsed.href).href;
      continue;
    }
    return { res, parsed, finalUrl: parsed.href };
  }
  const err = new Error('تجاوز حد إعادة التوجيه');
  err.statusCode = 502;
  throw err;
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function resolveUrl(src, baseUrl) {
  if (!src) return null;
  const cleaned = decodeHtmlEntities(src).trim();
  if (!cleaned || cleaned.startsWith('data:') || cleaned.startsWith('javascript:')) return null;
  if (cleaned.includes("'") || cleaned.includes('+') || cleaned.includes('${')) return null;
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return null;
  }
}

function isLikelyUiAsset(imgUrl) {
  const lower = imgUrl.toLowerCase();
  const skipPatterns = [
    'favicon',
    'logo',
    'avatar',
    'banner',
    'icon',
    'emoji',
    'spinner',
    'loading',
    'placeholder',
    '/ads/',
    'ad-banner',
    'googlesyndication',
    'doubleclick',
    'gravatar',
    'discord',
    'facebook',
    'twitter',
    'instagram',
    'paypal',
    'patreon',
    '/w128/',
    '/s72-',
    '/s120-',
    '/s320/',
    'w1200-h630',
    'dflazy.jpg',
    'teamx.png',
    'nocover.jpg',
  ];
  return skipPatterns.some((p) => lower.includes(p));
}

function extractImagesFromHtmlChunk(chunk, baseUrl) {
  const results = [];
  const seen = new Set();
  const imgTagRegex = /<img\b[^>]*>/gi;
  let match;
  while ((match = imgTagRegex.exec(chunk)) !== null) {
    const tag = match[0];
    const getAttr = (name) => {
      const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
      return m ? m[1] ?? m[2] ?? m[3] ?? '' : '';
    };

    const rawSrc =
      getAttr('data-src') ||
      getAttr('data-lazy-src') ||
      getAttr('data-original') ||
      getAttr('data-url') ||
      getAttr('src');

    const resolved = resolveUrl(rawSrc, baseUrl);
    if (!resolved || seen.has(resolved) || isLikelyUiAsset(resolved)) continue;

    const origW = Number(getAttr('data-original-width') || getAttr('width') || 0);
    const origH = Number(getAttr('data-original-height') || getAttr('height') || 0);
    if ((origW > 0 && origW < 200) || (origH > 0 && origH < 200)) continue;

    seen.add(resolved);
    results.push({
      url: resolved,
      width: origW || null,
      height: origH || null,
    });
  }
  return results;
}

function extractContainerChunk(html) {
  const bodyIdx = html.search(/<body\b/i);
  const body = bodyIdx >= 0 ? html.slice(bodyIdx) : html;

  const containerPatterns = [
    /<article\b[^>]*\bid=["']reader["'][^>]*>([\s\S]*?)<\/article>/i,
    /<div\b[^>]*\bid=["']readerarea["'][^>]*>([\s\S]*?)<\/div>\s*(?:<div\b[^>]*class=["'][^"']*(?:nav|nextprev|chnav|bottom))/i,
    /<div\b[^>]*class=["'][^"']*\breading-content\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*(?:<div\b[^>]*class=["'][^"']*(?:entry-header|nav|wp-manga|select-pagination)|<\/section>)/i,
    /<(?:article|div)\b[^>]*class=["'][^"']*\bpost-body\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:article|div)>/i,
  ];

  for (const re of containerPatterns) {
    const m = re.exec(body);
    if (m && m[1]) {
      const imgs = extractImagesFromHtmlChunk(m[1], 'https://placeholder.local/');
      if (imgs.length >= 2) {
        return m[1];
      }
    }
  }

  return body
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<(?:header|footer|nav|aside)\b[\s\S]*?<\/(?:header|footer|nav|aside)>/gi, '');
}

function flagDimensionAnomaliesAsCredits(pages) {
  // Identify likely scanlation team credit/recruitment pages at start or end of chapter
  // whose dimensions deviate sharply from the median manga page size.
  const sized = pages.filter((p) => p.width > 0 && p.height > 0);
  if (sized.length < 5) return pages.map((p) => ({ ...p, likelyCredit: false }));

  const sortedW = sized.map((p) => p.width).sort((a, b) => a - b);
  const sortedH = sized.map((p) => p.height).sort((a, b) => a - b);
  const medW = sortedW[Math.floor(sortedW.length / 2)];
  const medH = sortedH[Math.floor(sortedH.length / 2)];

  const isAnomalous = (p) => {
    if (!p.width || !p.height) return false;
    // Double-page spreads are wider (~2x medW) with same height — NEVER flag spreads!
    if (p.width > medW * 1.4 && Math.abs(p.height - medH) / medH < 0.15) return false;
    const wRatio = p.width / medW;
    const hRatio = p.height / medH;
    return wRatio < 0.8 || hRatio < 0.72;
  };

  const result = pages.map((p) => ({ ...p, likelyCredit: false }));

  // Only flag contiguous anomalous pages from the very beginning or very end (max 4 each)
  for (let i = 0; i < Math.min(4, result.length); i++) {
    if (isAnomalous(result[i])) result[i].likelyCredit = true;
    else break;
  }
  for (let i = result.length - 1; i >= Math.max(0, result.length - 3); i--) {
    if (isAnomalous(result[i])) result[i].likelyCredit = true;
    else break;
  }

  return result;
}

function extractChapterMetadata(html, chapterUrl) {
  const ogTitle =
    /<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] ||
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i.exec(html)?.[1];
  const htmlTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const title = decodeHtmlEntities((ogTitle || htmlTitle || 'فصل مانغا').replace(/\s+/g, ' '));

  // Extract generic next/prev chapter links if present in HTML
  const findHrefByPattern = (patterns) => {
    for (const re of patterns) {
      const m = re.exec(html);
      if (m && m[1]) {
        const resolved = resolveUrl(m[1], chapterUrl);
        if (resolved && resolved !== chapterUrl) return resolved;
      }
    }
    return null;
  };

  const nextUrl = findHrefByPattern([
    /<a\b[^>]*class=["'][^"']*(?:ch-next-btn|next_page|next-post)[^"']*["'][^>]*href=["']([^"']+)["']/i,
    /<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*(?:ch-next-btn|next_page|next-post)[^"']*["']/i,
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>[^<]*(?:الفصل التالي|Next Chapter)[^<]*<\/a>/i,
  ]);
  const prevUrl = findHrefByPattern([
    /<a\b[^>]*class=["'][^"']*(?:ch-prev-btn|prev_page|prev-post)[^"']*["'][^>]*href=["']([^"']+)["']/i,
    /<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*(?:ch-prev-btn|prev_page|prev-post)[^"']*["']/i,
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>[^<]*(?:الفصل السابق|Prev(?:ious)? Chapter)[^<]*<\/a>/i,
  ]);

  // Detect Blogger/ZeistManga series label (skip generic labels like Series/Manga/Ongoing)
  const genericLabels = new Set(['series', 'manga', 'manhwa', 'manhua', 'chapter', 'ongoing', 'completed', 'action', 'sports', 'drama', 'romance', 'comedy', 'shounen', 'seinen']);
  const rawLabels = [...html.matchAll(/\/search\/label\/([^"'?#&/]+)/gi)].map((m) =>
    decodeURIComponent(decodeHtmlEntities(m[1])).trim()
  );
  const allLabels = rawLabels.filter((l) => l && !genericLabels.has(l.toLowerCase()));
  const seriesLabel = allLabels[0] || '';

  // Infer manga genre hint from title, URL, and page tags for Zero-API Smart Vision Director
  const genreBlob = `${title} ${chapterUrl} ${rawLabels.join(' ')}`.toLowerCase();
  let seriesGenre = 'action';
  if (/(ao\s*ashi|aoashi|blue\s*lock|haikyu|slam\s*dunk|kuroko|captain\s*tsubasa|ippo|football|soccer|sports|رياض)/i.test(genreBlob)) {
    seriesGenre = 'sports';
  } else if (/(berserk|monster|tokyo\s*ghoul|death\s*note|chainsaw|horror|mystery|thriller|رعب|غموض|نفسي)/i.test(genreBlob)) {
    seriesGenre = 'thriller';
  } else if (/(romance|slice|drama|school|horimiya|رومانسي|شريحة|دراما)/i.test(genreBlob)) {
    seriesGenre = 'drama';
  }

  // Generic <select> chapter picker extraction (Madara / MangaStream / WordPress)
  const htmlChapters = [];
  const selectMatch = /<select\b[^>]*(?:chapter|select-chapter|single-chapter)[^>]*>([\s\S]*?)<\/select>/i.exec(html);
  if (selectMatch) {
    const optRe = /<option\b[^>]*value=["']([^"']+)["'][^>]*>([\s\S]*?)<\/option>/gi;
    let om;
    while ((om = optRe.exec(selectMatch[1])) !== null) {
      const u = resolveUrl(om[1], chapterUrl);
      const t = decodeHtmlEntities(om[2].replace(/<[^>]+>/g, '')).trim();
      const nm = /(\d+(?:\.\d+)?)/.exec(t);
      if (u && t) htmlChapters.push({ url: u, title: t, num: nm ? Number(nm[1]) : htmlChapters.length });
    }
  }

  return { title, nextUrl, prevUrl, seriesLabel, seriesGenre, htmlChapters };
}

async function resolveBloggerNavigation(parsedUrl, seriesLabel, currentTitle, forceRefresh = false) {
  try {
    const slugMatch = /\/\d{4}\/\d{2}\/\d+-([a-z0-9-]+)\.html/i.exec(parsedUrl.pathname);
    const queryTerm = seriesLabel || (slugMatch ? slugMatch[1].replace(/-/g, ' ') : '');
    if (!queryTerm) return null;

    const seriesCacheKey = hashUrl(`${parsedUrl.origin}::${queryTerm.toLowerCase()}`);
    const seriesCachePath = path.join(SERIES_CACHE_DIR, `${seriesCacheKey}.json`);
    let chapters = null;

    if (!forceRefresh) {
      try {
        const stat = await fs.stat(seriesCachePath);
        if (Date.now() - stat.mtimeMs < 6 * 3600 * 1000) {
          const cached = JSON.parse(await fs.readFile(seriesCachePath, 'utf8'));
          if (Array.isArray(cached) && cached.length > 1) chapters = cached;
        }
      } catch {
        // Cache miss
      }
    }

    if (!chapters) {
      const allEntries = [];
      let startIndex = 1;
      for (let page = 0; page < 6; page++) {
        const feedUrl = seriesLabel
          ? `${parsedUrl.origin}/feeds/posts/summary/-/${encodeURIComponent(seriesLabel)}?alt=json&max-results=150&start-index=${startIndex}`
          : `${parsedUrl.origin}/feeds/posts/summary?alt=json&q=${encodeURIComponent(queryTerm)}&max-results=150&start-index=${startIndex}`;

        const res = await fetch(feedUrl, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) break;
        const json = await res.json();
        const entries = json?.feed?.entry || [];
        if (!entries.length) break;
        allEntries.push(...entries);
        startIndex += entries.length;
        // Stop if totalResults reached
        const totalResults = Number(json?.feed?.openSearch$totalResults?.$t || 0);
        if (totalResults > 0 && allEntries.length >= totalResults) break;
      }

      if (!allEntries.length) return null;

      const seenUrls = new Set();
      chapters = allEntries
        .map((e) => {
          const alt = (e.link || []).find((l) => l.rel === 'alternate')?.href;
          const t = (e.title?.$t || '').trim();
          const numMatch = /(?:الفصل\s*|ch(?:apter)?\.?\s*|\/\d{4}\/\d{2}\/)(\d+(?:\.\d+)?)/i.exec(`${t} ${alt || ''}`);
          return { url: alt, title: t, num: numMatch ? Number(numMatch[1]) : null };
        })
        .filter((c) => {
          if (!c.url || c.num === null || seenUrls.has(c.url)) return false;
          seenUrls.add(c.url);
          return true;
        })
        .sort((a, b) => a.num - b.num);

      if (chapters.length > 1) {
        await fs.writeFile(seriesCachePath, JSON.stringify(chapters), 'utf8').catch(() => {});
      }
    }

    const idx = chapters.findIndex(
      (c) => c.url === parsedUrl.href || (c.title && currentTitle && c.title === currentTitle)
    );

    return {
      prevUrl: idx > 0 ? chapters[idx - 1].url : null,
      prevTitle: idx > 0 ? chapters[idx - 1].title : null,
      nextUrl: idx >= 0 && idx < chapters.length - 1 ? chapters[idx + 1].url : null,
      nextTitle: idx >= 0 && idx < chapters.length - 1 ? chapters[idx + 1].title : null,
      chapters,
      currentChapterIdx: idx,
    };
  } catch {
    return null;
  }
}

async function loadSavedScriptForUrl(chapterUrl) {
  const h = hashUrl(chapterUrl);
  // 1. Check user/AI cached script first
  try {
    const raw = await fs.readFile(path.join(SCRIPT_CACHE_DIR, `${h}.json`), 'utf8');
    return JSON.parse(raw);
  } catch {
    // Miss
  }
  // 2. Check bundled curated scripts in data/scripts/
  try {
    const files = await fs.readdir(DATA_SCRIPTS_DIR);
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const raw = await fs.readFile(path.join(DATA_SCRIPTS_DIR, file), 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed.sourceUrl && chapterUrl.includes(parsed.matchContains || parsed.sourceUrl)) {
        return parsed;
      }
      if (parsed.matchContains && chapterUrl.includes(parsed.matchContains)) {
        return parsed;
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

async function saveScriptForUrl(chapterUrl, scriptObj) {
  const h = hashUrl(chapterUrl);
  const payload = {
    ...scriptObj,
    sourceUrl: chapterUrl,
    savedAt: new Date().toISOString(),
  };
  await fs.writeFile(path.join(SCRIPT_CACHE_DIR, `${h}.json`), JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

const MANGADEX_API = 'https://api.mangadex.org';
const MANGADEX_HEADERS = {
  'User-Agent': 'MangaMotionStudio/2.0 (https://mangadex.org)',
  Accept: 'application/json',
};

function pickLocalizedTitle(titleObj, altTitles = []) {
  if (!titleObj || typeof titleObj !== 'object') return 'مانغا';
  const arAlt = (altTitles || []).find((a) => a && a.ar)?.ar;
  const primary = titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || 'مانغا';
  return { primary, arTitle: titleObj.ar || arAlt || '' };
}

const MANGADEX_GENRE_TAGS = {
  action: '391b0423-d847-456f-aff0-8b0cfc03066b',
  adventure: '87cc87cd-a395-47af-b27a-93258283bbc6',
  sports: '69964a64-2f90-4d33-beeb-f3ed2875eb4c',
  fantasy: 'cdc58593-87dd-415e-bbc0-2ec27bf404cc',
  martial: '799c202e-7daa-44eb-9cf7-8a3c0441531e',
  historical: '33771934-028e-4cb3-8744-691e866a923e',
  drama: 'b9af3a63-f058-46de-a9a0-e0c13906197a',
  mystery: 'ee968100-4191-4968-93d3-f82d72be7e46',
  comedy: '4d32cc48-9f00-4cca-9b5a-a839f0764984',
  romance: '423e2eae-a7a2-4a8b-ac03-a8351462d71d',
  psychological: '3b60b75c-a2d7-4860-ab56-05f391bb889c',
  horror: 'cdad7e68-1419-41dd-bdce-27753074a640',
  scifi: '256c8bd9-4904-4360-bf4f-508a76d67183',
  slice: 'e5301a23-ebd9-49dd-a0cb-2add944c7fe9',
};

async function searchMangaDex(query = '', lang = 'ar', { offset = 0, limit = 36, sort = 'popular', tag = '', status = '' } = {}) {
  const safeLang = lang === 'en' ? 'en' : 'ar';
  const safeLimit = Math.min(48, Math.max(12, Number(limit) || 36));
  const safeOffset = Math.min(9900, Math.max(0, Number(offset) || 0));

  const params = new URLSearchParams();
  params.set('limit', String(safeLimit));
  params.set('offset', String(safeOffset));
  params.append('availableTranslatedLanguage[]', safeLang);
  params.append('includes[]', 'cover_art');
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');

  if (tag && MANGADEX_GENRE_TAGS[tag]) {
    params.append('includedTags[]', MANGADEX_GENRE_TAGS[tag]);
  }
  const safeStatus = ['ongoing', 'completed', 'hiatus'].includes(String(status || '').toLowerCase())
    ? String(status).toLowerCase()
    : '';
  if (safeStatus) {
    params.append('status[]', safeStatus);
  }

  if (query && query.trim()) {
    params.set('title', query.trim());
    params.set('order[relevance]', 'desc');
  } else if (sort === 'rating') {
    params.set('order[rating]', 'desc');
  } else if (sort === 'latest') {
    params.set('order[latestUploadedChapter]', 'desc');
  } else if (sort === 'newest') {
    params.set('order[createdAt]', 'desc');
  } else {
    params.set('order[followedCount]', 'desc');
  }

  const res = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
    headers: MANGADEX_HEADERS,
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    const err = new Error(`تعذر الاتصال بـ MangaDex (HTTP ${res.status})`);
    err.statusCode = 502;
    throw err;
  }
  const json = await res.json();
  const items = (json.data || []).map((m) => {
    const attr = m.attributes || {};
    const { primary, arTitle } = pickLocalizedTitle(attr.title, attr.altTitles);
    const coverRel = (m.relationships || []).find((r) => r.type === 'cover_art');
    const coverFile = coverRel?.attributes?.fileName;
    const coverUrl = coverFile
      ? `/api/proxy?url=${encodeURIComponent(`https://uploads.mangadex.org/covers/${m.id}/${coverFile}.256.jpg`)}`
      : '';
    const tags = (attr.tags || [])
      .map((t) => t?.attributes?.name?.en)
      .filter(Boolean)
      .slice(0, 3);
    return {
      id: m.id,
      title: primary,
      arTitle,
      year: attr.year || '',
      status: attr.status || '',
      tags,
      coverUrl,
    };
  });
  const total = json.total || items.length;
  return {
    total,
    offset: safeOffset,
    limit: safeLimit,
    hasMore: items.length > 0 && safeOffset + items.length < Math.min(total, 10000),
    lang: safeLang,
    items,
  };
}

async function getXsanoArabicSeries() {
  const cachePath = path.join(SERIES_CACHE_DIR, 'xsano_series_list_v2.json');
  try {
    const stat = await fs.stat(cachePath);
    if (Date.now() - stat.mtimeMs < 6 * 3600 * 1000) {
      return JSON.parse(await fs.readFile(cachePath, 'utf8'));
    }
  } catch {
    // Cache miss
  }

  const res = await fetch('https://www.xsano-manga.com/feeds/posts/summary/-/Series?alt=json&max-results=40', {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const metaTags = new Set([
    'series', 'manga', 'ongoing', 'completed', 'hiatus', 'project', 'slider', 'update',
  ]);
  const genreTags = new Set([
    'action', 'sports', 'drama', 'fantasy', 'adventure', 'comedy', 'seinen', 'shounen',
    'historical', 'martial arts', 'monsters', 'psychological', 'school life', 'slice of life',
  ]);

  const items = (json?.feed?.entry || [])
    .map((e) => {
      const title = (e.title?.$t || '').trim();
      const cats = (e.category || []).map((c) => (c.term || '').trim()).filter(Boolean);
      const rating = cats.find((c) => /^\d+(?:\.\d+)?$/.test(c)) || '';
      const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');
      const candidates = cats.filter((c) => {
        const low = c.toLowerCase();
        return c.length > 1 && !/^\d+(?:\.\d+)?$/.test(c) && !metaTags.has(low) && !genreTags.has(low);
      });
      const label =
        candidates.find((c) => {
          const nc = c.toLowerCase().replace(/[^a-z0-9]/g, '');
          return nc && (normTitle.includes(nc) || nc.includes(normTitle));
        }) ||
        candidates[0] ||
        title.replace(/\s+/g, '');

      const rawThumb = (e.media$thumbnail?.url || '')
        .replace(/\/s\d+[^/]*\//, '/w320/')
        .replace(/=s\d+[^&?]*$/, '=w320');
      const coverUrl = rawThumb ? `/api/proxy?url=${encodeURIComponent(rawThumb)}` : '';
      const genres = cats.filter((c) => genreTags.has(c.toLowerCase())).slice(0, 2);
      return {
        id: label,
        title,
        arTitle: '',
        year: rating ? `⭐ ${rating}` : '',
        status: cats.some((c) => c.toLowerCase() === 'completed') ? 'completed' : 'ongoing',
        tags: genres,
        coverUrl,
        source: 'xsano',
      };
    })
    .filter((x) => x.title && !/english/i.test(x.title));

  const payload = { total: items.length, items };
  await fs.writeFile(cachePath, JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

async function getXsanoChaptersByLabel(label) {
  if (!label || !label.trim()) {
    return { mangaId: '', lang: 'ar', total: 0, chapters: [] };
  }
  const parsed = new URL('https://www.xsano-manga.com/');
  const nav = await resolveBloggerNavigation(parsed, label.trim(), '', false);
  const chapters = (nav?.chapters || []).map((c) => ({
    id: c.url,
    num: c.num,
    chapter: String(c.num ?? ''),
    title: c.title,
    pages: 0,
    group: 'xsano-manga',
    url: c.url,
  }));
  return { mangaId: label, lang: 'ar', total: chapters.length, chapters };
}

async function getMangaDexChapters(mangaId, lang = 'ar', forceRefresh = false) {
  if (!/^[0-9a-f-]{32,40}$/i.test(mangaId)) {
    const err = new Error('معرّف مانغا غير صالح');
    err.statusCode = 400;
    throw err;
  }
  const safeLang = lang === 'en' ? 'en' : 'ar';
  const cachePath = path.join(SERIES_CACHE_DIR, `md_${mangaId}_${safeLang}.json`);

  if (!forceRefresh) {
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 30 * 60 * 1000) {
        return JSON.parse(await fs.readFile(cachePath, 'utf8'));
      }
    } catch {
      // Cache miss
    }
  }

  const all = [];
  let offset = 0;
  for (let page = 0; page < 2; page++) {
    const params = new URLSearchParams();
    params.set('limit', '500');
    params.set('offset', String(offset));
    params.append('translatedLanguage[]', safeLang);
    params.append('includes[]', 'scanlation_group');
    params.append('contentRating[]', 'safe');
    params.append('contentRating[]', 'suggestive');
    params.set('order[chapter]', 'asc');

    const res = await fetch(`${MANGADEX_API}/manga/${mangaId}/feed?${params.toString()}`, {
      headers: MANGADEX_HEADERS,
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) break;
    const json = await res.json();
    const chunk = json.data || [];
    all.push(...chunk);
    offset += chunk.length;
    if (chunk.length < 500 || offset >= (json.total || 0)) break;
  }

  // Deduplicate same chapter number, skipping external-only links (pages === 0)
  const byNum = new Map();
  for (const ch of all) {
    const attr = ch.attributes || {};
    if (!attr.pages || attr.pages < 1 || attr.externalUrl) continue;
    const chKey = attr.chapter ?? ch.id;
    if (byNum.has(chKey)) continue;
    const groupRel = (ch.relationships || []).find((r) => r.type === 'scanlation_group');
    const numVal = attr.chapter !== null && attr.chapter !== undefined && !Number.isNaN(Number(attr.chapter))
      ? Number(attr.chapter)
      : null;
    const chLabel = attr.chapter ? `الفصل ${attr.chapter}` : 'فصل خاص';
    const fullTitle = attr.title ? `${chLabel} — ${attr.title}` : chLabel;
    byNum.set(chKey, {
      id: ch.id,
      num: numVal,
      chapter: attr.chapter || '',
      title: fullTitle,
      pages: attr.pages,
      group: groupRel?.attributes?.name || '',
      url: `https://mangadex.org/chapter/${ch.id}`,
    });
  }

  const chapters = Array.from(byNum.values()).sort((a, b) => {
    if (a.num !== null && b.num !== null) return a.num - b.num;
    return 0;
  });

  let altLangCount = null;
  if (safeLang === 'ar' && chapters.length < 10) {
    try {
      const enRes = await fetch(
        `${MANGADEX_API}/manga/${mangaId}/feed?translatedLanguage[]=en&limit=1&contentRating[]=safe&contentRating[]=suggestive`,
        { headers: MANGADEX_HEADERS, signal: AbortSignal.timeout(5000) }
      );
      if (enRes.ok) {
        const enJson = await enRes.json();
        if (enJson.total > chapters.length) {
          altLangCount = { lang: 'en', count: enJson.total };
        }
      }
    } catch {}
  }

  const payload = { mangaId, lang: safeLang, total: chapters.length, chapters, altLangCount };
  await fs.writeFile(cachePath, JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

async function extractMangaDexChapter(chapterId) {
  const [metaRes, atHomeRes] = await Promise.all([
    fetch(`${MANGADEX_API}/chapter/${chapterId}?includes[]=manga`, {
      headers: MANGADEX_HEADERS,
      signal: AbortSignal.timeout(9000),
    }),
    fetch(`${MANGADEX_API}/at-home/server/${chapterId}`, {
      headers: MANGADEX_HEADERS,
      signal: AbortSignal.timeout(9000),
    }),
  ]);

  if (!metaRes.ok || !atHomeRes.ok) {
    const err = new Error(`تعذر جلب الفصل من MangaDex (HTTP ${metaRes.status}/${atHomeRes.status})`);
    err.statusCode = 502;
    throw err;
  }

  const metaJson = await metaRes.json();
  const atHomeJson = await atHomeRes.json();
  const attr = metaJson?.data?.attributes || {};
  const mangaRel = (metaJson?.data?.relationships || []).find((r) => r.type === 'manga');
  const mangaId = mangaRel?.id || '';
  const mangaAttr = mangaRel?.attributes || {};
  const { primary: mangaName, arTitle } = pickLocalizedTitle(mangaAttr.title, mangaAttr.altTitles);
  const lang = attr.translatedLanguage === 'en' ? 'en' : 'ar';

  const baseUrl = atHomeJson?.baseUrl;
  const chHash = atHomeJson?.chapter?.hash;
  const files = atHomeJson?.chapter?.data?.length ? atHomeJson.chapter.data : atHomeJson?.chapter?.dataSaver || [];
  const qualityPath = atHomeJson?.chapter?.data?.length ? 'data' : 'data-saver';

  if (!baseUrl || !chHash || !files.length) {
    const err = new Error('هذا الفصل خارجي على MangaDex ولا يحتوي على صور مباشرة');
    err.statusCode = 404;
    throw err;
  }

  const tagsBlob = (mangaAttr.tags || []).map((t) => t?.attributes?.name?.en || '').join(' ').toLowerCase();
  let seriesGenre = 'action';
  if (/(sports|football|soccer|basketball|volleyball)/i.test(tagsBlob)) seriesGenre = 'sports';
  else if (/(horror|mystery|psychological|thriller)/i.test(tagsBlob)) seriesGenre = 'thriller';
  else if (/(slice of life|romance|comedy|drama)/i.test(tagsBlob)) seriesGenre = 'drama';

  let navigation = { prevUrl: null, nextUrl: null, prevTitle: null, nextTitle: null, chapters: [] };
  if (mangaId) {
    try {
      const feed = await getMangaDexChapters(mangaId, lang);
      const list = feed.chapters || [];
      const idx = list.findIndex((c) => c.id === chapterId);
      navigation = {
        prevUrl: idx > 0 ? list[idx - 1].url : null,
        prevTitle: idx > 0 ? list[idx - 1].title : null,
        nextUrl: idx >= 0 && idx < list.length - 1 ? list[idx + 1].url : null,
        nextTitle: idx >= 0 && idx < list.length - 1 ? list[idx + 1].title : null,
        chapters: list,
      };
    } catch {
      // Non-fatal
    }
  }

  const displaySeries = arTitle || mangaName;
  const chNumText = attr.chapter ? `الفصل ${attr.chapter}` : 'فصل';
  const title = `${chNumText} — ${displaySeries}`;
  const sourceUrl = `https://mangadex.org/chapter/${chapterId}`;

  const pages = files.map((file, index) => {
    const rawUrl = `${baseUrl}/${qualityPath}/${chHash}/${file}`;
    return {
      index,
      url: rawUrl,
      proxyUrl: `/api/proxy?url=${encodeURIComponent(rawUrl)}`,
      width: null,
      height: null,
      likelyCredit: false,
    };
  });

  const storyScript = await loadSavedScriptForUrl(sourceUrl);
  const hasServerAi = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);

  return {
    cacheVersion: 2,
    provider: 'mangadex',
    title,
    sourceUrl,
    seriesGenre,
    navigation,
    pageCount: pages.length,
    pages,
    cached: false,
    hasServerAi,
    storyScript,
  };
}

async function extractMangatimeChapter(mt, { skipNav = false } = {}) {
  const MT_BASE = 'https://mangatime.org';
  let data;
  try {
    data = await getMangatimeChapterPages(mt.slug, mt.chapterNumber);
  } catch (err) {
    const out = new Error(err?.message || 'تعذر جلب هذا الفصل من مانجا تايم');
    out.statusCode = /غير متوفر|not found|NOT_FOUND/i.test(`${err?.message || ''} ${err?.code || ''}`) ? 404 : 502;
    throw out;
  }

  const rawPages = Array.isArray(data?.pages) ? data.pages.filter((u) => /^https?:\/\//i.test(String(u))) : [];
  if (!rawPages.length) {
    const err = new Error(
      data?.isUnlocked === false
        ? 'هذا الفصل مقفل على مانجا تايم ويتطلب فتحه من الموقع'
        : 'لم يتم العثور على صور هذا الفصل على مانجا تايم'
    );
    err.statusCode = 404;
    throw err;
  }

  const series = data?.series || {};
  const seriesType = ['manga', 'manhwa', 'manhua', 'webtoon', 'comic'].includes(String(series.type || '').toLowerCase())
    ? String(series.type).toLowerCase()
    : mt.type;
  const seriesSlug = String(series.slug || mt.slug || '').trim();
  const num = data?.number !== undefined && data?.number !== null ? data.number : mt.chapterNumber;
  const seriesTitle = String(series.nameAr || series.nameEn || series.title || seriesSlug || '').trim();
  const title = `الفصل ${num}${seriesTitle ? ` — ${seriesTitle}` : ''}`;
  const sourceUrl = `${MT_BASE}/${seriesType}/${seriesSlug}/chapter/${num}`;
  const dims = Array.isArray(data?.pageDimensions) ? data.pageDimensions : [];

  const pages = rawPages.map((rawUrl, index) => {
    const dim = dims[index] || {};
    return {
      index,
      url: rawUrl,
      proxyUrl: `/api/proxy?url=${encodeURIComponent(rawUrl)}&referer=${encodeURIComponent(`${MT_BASE}/`)}`,
      width: Number(dim.w) || null,
      height: Number(dim.h) || null,
      likelyCredit: false,
    };
  });

  const chapterUrlFor = (ch) => {
    if (ch === null || ch === undefined) return null;
    const n = typeof ch === 'object' ? ch.number : ch;
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return null;
    return `${MT_BASE}/${seriesType}/${seriesSlug}/chapter/${Number(n)}`;
  };

  let navigation = {
    prevUrl: chapterUrlFor(data?.prevChapter),
    nextUrl: chapterUrlFor(data?.nextChapter),
    prevTitle: data?.prevChapter ? `الفصل ${data.prevChapter.number}` : null,
    nextTitle: data?.nextChapter ? `الفصل ${data.nextChapter.number}` : null,
    chapters: [],
  };

  // Attach the full series chapter list (30-min cached) so prev/next & the chapter picker always work
  if (!skipNav) {
    try {
      const siteChapters = await Promise.race([
        getMangatimeChapters(`${MT_BASE}/${seriesType}/${seriesSlug}`, SERIES_CACHE_DIR)
          .then((r) => r?.chapters || [])
          .catch(() => null),
        new Promise((r) => setTimeout(() => r(null), 1800)),
      ]);
      if (Array.isArray(siteChapters) && siteChapters.length) {
        const norm = sourceUrl.replace(/\/+$/, '');
        const idx = siteChapters.findIndex((c) => String(c.url || '').replace(/\/+$/, '') === norm);
        if (idx >= 0) {
          navigation = {
            prevUrl: idx > 0 ? siteChapters[idx - 1].url : navigation.prevUrl,
            prevTitle: idx > 0 ? siteChapters[idx - 1].title : navigation.prevTitle,
            nextUrl: idx < siteChapters.length - 1 ? siteChapters[idx + 1].url : navigation.nextUrl,
            nextTitle: idx < siteChapters.length - 1 ? siteChapters[idx + 1].title : navigation.nextTitle,
            chapters: siteChapters,
          };
        } else {
          navigation.chapters = siteChapters;
        }
      }
    } catch {}
  }

  let seriesGenre = 'action';
  try {
    const g = (Array.isArray(series.genres) ? series.genres : [])
      .map((x) => (typeof x === 'string' ? x : x?.name || ''))
      .join(' ');
    if (/رياضة|sports/i.test(g)) seriesGenre = 'sports';
    else if (/رعب|غموض|إثارة|horror|mystery|thriller/i.test(g)) seriesGenre = 'thriller';
    else if (/دراما|رومانسي|شريحة|كوميديا|drama|romance|comedy/i.test(g)) seriesGenre = 'drama';
  } catch {}

  const storyScript = await loadSavedScriptForUrl(sourceUrl);
  const hasServerAi = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);

  return {
    cacheVersion: 2,
    provider: 'mangatime',
    title,
    sourceUrl,
    seriesGenre,
    navigation,
    pageCount: pages.length,
    pages,
    cached: false,
    hasServerAi,
    storyScript,
  };
}

async function extractChapter(chapterUrl, bypassCache = false, { skipNav = false } = {}) {
  // Official MangaDex chapter URL support (https://mangadex.org/chapter/<uuid>)
  const mdMatch = /^https?:\/\/(?:www\.)?mangadex\.org\/chapter\/([0-9a-f-]{32,40})/i.exec(chapterUrl.trim());
  if (mdMatch) {
    return extractMangaDexChapter(mdMatch[1]);
  }

  // Official MangaTime chapter URL support (https://mangatime.org/<type>/<slug>/chapter/<number>)
  const mtMatch = parseMangatimeChapterUrl(chapterUrl);
  if (mtMatch) {
    return extractMangatimeChapter(mtMatch, { skipNav });
  }

  const parsed = await assertSafeExternalUrl(chapterUrl);
  const hash = hashUrl(parsed.href);
  const cachePath = path.join(CHAPTER_CACHE_DIR, `${hash}.json`);

  let payload = null;
  let cached = false;

  if (!bypassCache) {
    try {
      const data = JSON.parse(await fs.readFile(cachePath, 'utf8'));
      if (data && data.cacheVersion === 2 && Array.isArray(data.pages) && data.pages.length > 0) {
        payload = data;
        cached = true;
      }
    } catch {
      // Cache miss
    }
  }

  if (!payload) {
    const { res } = await safeFetchExternal(
      parsed.href,
      {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(15000),
      },
      4
    );

    if (!res.ok) {
      const cfMitigated = res.headers.get('cf-mitigated');
      const msg =
        res.status === 403 && cfMitigated
          ? 'هذا الموقع محمي بـ Cloudflare ولا يسمح بالجلب التلقائي — جرّب مكتبة 📚 MangaDex المدمجة أو رفع الصور محلياً.'
          : `فشل تحميل صفحة الفصل (HTTP ${res.status})`;
      const err = new Error(msg);
      err.statusCode = 502;
      throw err;
    }

    const html = await res.text();
    let pages = [];

    // Site-specific high-precision extractors for 3asq, Team-X (fareeqx.com), and Azora (azorafly.com)
    if (/(?:^|\.)3asq\.(?:online|org)$/i.test(parsed.hostname)) {
      const a3Imgs = [...html.matchAll(/<img[^>]+class=["'][^"']*wp-manga-chapter-img[^"']*["'][^>]*>/gi)]
        .map((m) => {
          const srcM = /\b(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i.exec(m[0]);
          return srcM ? resolveUrl(srcM[1], parsed.href) : null;
        })
        .filter((u) => u && !isLikelyUiAsset(u));
      if (a3Imgs.length) {
        pages = [...new Set(a3Imgs)].map((url) => ({ url, width: null, height: null }));
      }
    } else if (/(?:^|\.)(?:fareeqx|olympustaff)\.com$/i.test(parsed.hostname)) {
      const fxImgs = [...html.matchAll(/<img[^>]+class=["'][^"']*manga-chapter-img[^"']*["'][^>]*>/gi)]
        .map((m) => {
          const srcM = /\b(?:data-src|src)=["']([^"']+)["']/i.exec(m[0]);
          return srcM ? resolveUrl(srcM[1], parsed.href) : null;
        })
        .filter((u) => u && !isLikelyUiAsset(u));
      if (fxImgs.length) {
        pages = [...new Set(fxImgs)].map((url) => ({ url, width: null, height: null }));
      }
    } else if (/(?:^|\.)onma\.(?:me|top)$/i.test(parsed.hostname)) {
      const allIdx = html.search(/<div[^>]+id=["']all["']/i);
      const chunk = allIdx >= 0 ? html.slice(allIdx, allIdx + 240000) : html;
      const onmaImgs = [...chunk.matchAll(/<img[^>]+class=["'][^"']*img-responsive[^"']*["'][^>]*>/gi)]
        .map((m) => {
          const srcM = /\bdata-src=["']\s*([^"']+?)\s*["']/i.exec(m[0]);
          return srcM ? resolveUrl(srcM[1], parsed.href) : null;
        })
        .filter((u) => u && !isLikelyUiAsset(u));
      if (onmaImgs.length) {
        pages = [...new Set(onmaImgs)].map((url) => ({ url, width: null, height: null }));
      }
    } else if (/(?:^|\.)(?:azorafly|azoranov)\.com$/i.test(parsed.hostname)) {
      const azMetaImgs = [...html.matchAll(/<figure[^>]*>\s*<meta[^>]+itemProp=["']image["'][^>]+content=["']([^"']+)["']/gi)]
        .map((m) => resolveUrl(m[1], parsed.href))
        .filter((u) => u && !isLikelyUiAsset(u));
      if (azMetaImgs.length) {
        pages = [...new Set(azMetaImgs)].map((url) => ({ url, width: null, height: null }));
      }
    }

    if (pages.length < 1) {
      const chunk = extractContainerChunk(html);
      pages = extractImagesFromHtmlChunk(chunk, parsed.href);
    }

    if (pages.length < 2) {
      const tsMatch = /"images"\s*:\s*(\[[^\]]+\])/i.exec(html);
      if (tsMatch) {
        try {
          const arr = JSON.parse(tsMatch[1]);
          const fromJson = arr
            .map((u) => resolveUrl(u, parsed.href))
            .filter((u) => u && !isLikelyUiAsset(u))
            .map((url) => ({ url, width: null, height: null }));
          if (fromJson.length > pages.length) {
            pages = fromJson;
          }
        } catch {
          // Ignore
        }
      }
    }

    if (pages.length === 0) {
      const err = new Error('لم يتم العثور على صور صفحات مانغا في هذا الرابط. يمكنك أيضاً رفع الصور محلياً.');
      err.statusCode = 404;
      throw err;
    }

    const { title, nextUrl, prevUrl, seriesLabel, seriesGenre, htmlChapters } = extractChapterMetadata(html, parsed.href);
    const taggedPages = flagDimensionAnomaliesAsCredits(pages);
    let navigation = {
      prevUrl,
      nextUrl,
      prevTitle: null,
      nextTitle: null,
      chapters: htmlChapters || [],
    };
    if (!skipNav) {
      const bloggerNav = await Promise.race([
        resolveBloggerNavigation(parsed, seriesLabel, title, bypassCache).catch(() => null),
        new Promise((r) => setTimeout(() => r(null), 1800)),
      ]);
      if (bloggerNav) {
        navigation = {
          prevUrl: bloggerNav.prevUrl || navigation.prevUrl,
          prevTitle: bloggerNav.prevTitle,
          nextUrl: bloggerNav.nextUrl || navigation.nextUrl,
          nextTitle: bloggerNav.nextTitle,
          chapters: bloggerNav.chapters?.length ? bloggerNav.chapters : navigation.chapters,
        };
      } else {
        // Fast bounded Prev/Next/Picker lookup (max 1.6s so chapter images ALWAYS return fast!)
        try {
          const onmaM = /^https?:\/\/(?:www\.)?onma\.(?:me|top)(\/manga\/[^/]+)\//i.exec(parsed.href);
          const asqM = /^https?:\/\/(?:www\.)?3asq\.(?:online|org)(\/manga\/[^/]+)\//i.exec(parsed.href);
          const fxM = /^https?:\/\/(?:www\.)?(?:fareeqx|olympustaff)\.com(\/series\/[^/]+)\//i.exec(parsed.href);
          const azM = /^https?:\/\/(?:www\.)?(?:azorafly|azoranov)\.com(\/series\/[^/]+)\//i.exec(parsed.href);

          let navPromise = null;
          if (onmaM) {
            navPromise = getOnmaChapters(`https://onma.me${onmaM[1]}`, SERIES_CACHE_DIR);
          } else if (asqM) {
            navPromise = get3asqChapters(`https://3asq.online${asqM[1]}/`, SERIES_CACHE_DIR, { maxPages: 4 });
          } else if (fxM) {
            navPromise = getFareeqxChapters(`https://fareeqx.com${fxM[1]}`, SERIES_CACHE_DIR, { maxPages: 4 });
          } else if (azM) {
            navPromise = getAzoraChapters(`https://azorafly.com${azM[1]}`, SERIES_CACHE_DIR);
          }

          const navRes = navPromise
            ? await Promise.race([navPromise.catch(() => null), new Promise((r) => setTimeout(() => r(null), 1600))])
            : null;
          const siteChapters = navRes?.chapters || null;

          if (Array.isArray(siteChapters) && siteChapters.length) {
            const normCur = parsed.href.replace(/\/+$/, '');
            const idx = siteChapters.findIndex((c) => c.url.replace(/\/+$/, '') === normCur);
            navigation = {
              prevUrl: idx > 0 ? siteChapters[idx - 1].url : navigation.prevUrl,
              prevTitle: idx > 0 ? siteChapters[idx - 1].title : null,
              nextUrl: idx >= 0 && idx < siteChapters.length - 1 ? siteChapters[idx + 1].url : navigation.nextUrl,
              nextTitle: idx >= 0 && idx < siteChapters.length - 1 ? siteChapters[idx + 1].title : null,
              chapters: siteChapters,
            };
          }
        } catch {}
      }
    }

    payload = {
      cacheVersion: 2,
      title,
      sourceUrl: parsed.href,
      seriesGenre,
      navigation,
      pageCount: taggedPages.length,
      pages: taggedPages.map((p, index) => ({
        index,
        url: p.url,
        proxyUrl: `/api/proxy?url=${encodeURIComponent(p.url)}&referer=${encodeURIComponent(parsed.origin + '/')}`,
        width: p.width,
        height: p.height,
        likelyCredit: Boolean(p.likelyCredit),
      })),
      extractedAt: new Date().toISOString(),
    };

    await fs.writeFile(cachePath, JSON.stringify(payload, null, 2), 'utf8').catch(() => {});
  } else {
    // Re-run credit anomaly tagging for older cached chapters
    const retagged = flagDimensionAnomaliesAsCredits(payload.pages);
    payload.pages = retagged;
  }

  const storyScript = await loadSavedScriptForUrl(parsed.href);
  const hasServerAi = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
  return {
    ...payload,
    cached,
    hasServerAi,
    storyScript,
  };
}

async function handleImageProxy(req, reqUrl, res) {
  const targetUrl = reqUrl.searchParams.get('url');
  const referer = reqUrl.searchParams.get('referer') || '';
  if (!targetUrl) {
    await sendJson(req, res, 400, { error: 'Missing url parameter' });
    return;
  }

  const parsed = await assertSafeExternalUrl(targetUrl);
  const hash = crypto.createHash('sha256').update(parsed.href).digest('hex').slice(0, 32);

  // 1. Hot In-Memory LRU Cache (<5ms multi-user delivery)
  const memHit = imgLruGet(hash);
  if (memHit) {
    if (isIfNoneMatch(req, memHit.etag)) {
      res.writeHead(304, {
        ETag: memHit.etag,
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        'Access-Control-Allow-Origin': '*',
        'X-Cache': 'MEM-HIT',
      });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': memHit.contentType,
      'Content-Length': memHit.size,
      ETag: memHit.etag,
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
      'X-Cache': 'MEM-HIT',
    });
    res.end(req.method === 'HEAD' ? undefined : memHit.buf);
    return;
  }

  const dataPath = path.join(IMG_CACHE_DIR, `${hash}.bin`);
  const metaPath = path.join(IMG_CACHE_DIR, `${hash}.json`);

  // 2. Disk Cache
  try {
    const [buf, metaRaw] = await Promise.all([
      fs.readFile(dataPath),
      fs.readFile(metaPath, 'utf8'),
    ]);
    const meta = JSON.parse(metaRaw);
    const contentType = meta.contentType || 'image/jpeg';
    const etag = meta.etag || makeBufferEtag(buf);
    imgLruSet(hash, { buf, contentType, etag, size: buf.length });

    if (isIfNoneMatch(req, etag)) {
      res.writeHead(304, {
        ETag: etag,
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        'Access-Control-Allow-Origin': '*',
        'X-Cache': 'HIT',
      });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': buf.length,
      ETag: etag,
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Cache': 'HIT',
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
    return;
  } catch {
    // Cache miss
  }

  // 3. Upstream Fetch
  // MangaDex image CDN rejects requests carrying a Referer header (HTTP 403)
  const isMangaDexHost = /(?:^|\.)mangadex\.(?:org|network)$/i.test(parsed.hostname);
  const headers = {
    'User-Agent': isMangaDexHost ? MANGADEX_HEADERS['User-Agent'] : USER_AGENT,
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  };
  if (!isMangaDexHost && referer && /^https?:\/\//i.test(referer)) {
    headers.Referer = referer;
  }

  const { res: upstream } = await safeFetchExternal(parsed.href, { headers, signal: AbortSignal.timeout(15000) }, 4);
  if (!upstream.ok) {
    await sendJson(req, res, upstream.status, { error: `Failed to fetch image (${upstream.status})` });
    return;
  }

  const rawContentType = (upstream.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
  if (!/^image\/(jpeg|jpg|png|webp|gif|avif|bmp)$/i.test(rawContentType)) {
    await sendJson(req, res, 415, { error: 'Target URL did not return a supported raster image' });
    return;
  }
  const contentType = rawContentType;

  const contentLen = Number(upstream.headers.get('content-length') || 0);
  if (contentLen > 16 * 1024 * 1024) {
    await sendJson(req, res, 413, { error: 'Image too large' });
    return;
  }

  const arrayBuf = await upstream.arrayBuffer();
  if (arrayBuf.byteLength > 16 * 1024 * 1024) {
    await sendJson(req, res, 413, { error: 'Image too large' });
    return;
  }
  const buf = Buffer.from(arrayBuf);
  const etag = makeBufferEtag(buf);

  imgLruSet(hash, { buf, contentType, etag, size: buf.length });

  await Promise.all([
    fs.writeFile(dataPath, buf),
    fs.writeFile(metaPath, JSON.stringify({ contentType, url: parsed.href, etag }), 'utf8'),
  ]).catch(() => {});

  if (isIfNoneMatch(req, etag)) {
    res.writeHead(304, {
      ETag: etag,
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
      'X-Cache': 'MISS',
    });
    res.end();
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': buf.length,
    ETag: etag,
    'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Cache': 'MISS',
  });
  res.end(req.method === 'HEAD' ? undefined : buf);
}

function parseJsonObject(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const err = new Error('صيغة JSON غير صالحة');
    err.statusCode = 400;
    throw err;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const err = new Error('يجب أن يكون جسم الطلب كائن JSON صالحاً');
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

async function readJsonBody(req, maxBytes = 14 * 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      if (Array.isArray(req.body)) {
        const err = new Error('يجب أن يكون جسم الطلب كائن JSON صالحاً');
        err.statusCode = 400;
        throw err;
      }
      return req.body;
    }
    const str = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    return str ? parseJsonObject(str) : {};
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('حجم الطلب كبير جداً');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? parseJsonObject(raw) : {};
}

function buildStoryDirectorPrompt({ mangaTitle, panelCount, panelRects, previousSummary, currentEnv }) {
  const rectHints = Array.isArray(panelRects) && panelRects.length
    ? `\nإحداثيات البانلات المكتشفة بالترتيب الياباني (من 0 إلى 1): ${panelRects
        .map((r, i) => `#${i + 1}[x:${r.x.toFixed(2)},y:${r.y.toFixed(2)},w:${r.w.toFixed(2)},h:${r.h.toFixed(2)}]`)
        .join(' | ')}`
    : '';

  return `أنت مصمم صوت ومخرج سينمائي للمانغا (Foley & Immersion Director). مهمتك تحسين تجربة القارئ **دون أي مبالغة أو تشتيت**.
قواعد صارمة جداً:
1. الصمت هو الأصل! في مشاهد الحوار العادية اجعل sfx="none" و atmosphere="none". لا تضع أبداً مؤثرات عشوائية أو متكررة!
2. حافظ على ثبات ambience عبر المشهد الواحد (لا تغيّر ambience في كل بانل، بل فقط عند تغيّر المكان الفعلي!).
3. ضع مؤثراً صوتياً (sfx) فقط عندما يحدث **حدث فيزيائي أو درامي حقيقي مرسوم في البانل** (مثل: طرق باب = doorKnock، ضرب باب بقوة = doorPound، فتح باب = doorOpen، هتاف جمهور = crowdRoar، تصفيق = applause، ركلة كرة = ballKick، ركض على العشب = turfSprint، خطوات على الثلج = snowSteps، كتابة بقلم = pencilWrite، نفخ بخار كوب = breathBlow، جفل/انتباه مفاجئ = twitchFocus، صافرة حكم حقيقية = whistle، كشف درامي ضخم = dramaticReveal، نبض توتر = heartThump).
4. اختر بيئة الصوت الخلفية الهادئة (ambience) بدقة حسب المكان المرسوم فعلاً: silence | indoor_quiet | tv_studio | stadium_distant | stadium_loud | snow_wind | outdoor_breeze | rain.
5. اختر المؤثر البصري (atmosphere) فقط إذا كان موجوداً في الرسم فعلاً: none | snow | sunflare | floodlights | steam | speedLines | tensionFocus.
6. اختر أسلوب الدخول (entrance): popOut (للحوار العادي) | slam (للضربات والأكشن والهتاف القوي فقط) | snapFocus (للتوتر المفاجئ) | doorReveal (لفتح باب يكشف شخصية).
7. قدّر readingSeconds بدقة حسب كمية النص العربي في البانل (2.5 ثانية للبانل الصامت، وحتى 8.5 ثانية للبانل المليء بالحوار).
8. إذا كانت الصفحة مجرد صفحة إعلان/تجنيد لفريق الترجمة وليست من المانغا، اجعل isCreditPage: true.

المانغا: ${mangaTitle || 'مانغا'}
ملخص الصفحة السابقة للاستمرارية: ${previousSummary || 'بداية الفصل'}
البيئة الصوتية السابقة: ${currentEnv || 'silence'}
عدد البانلات المطلوبة في هذه الصفحة: ${panelCount}${rectHints}

أرجع JSON صالح فقط بهذا الشكل:
{
  "isCreditPage": false,
  "pageSummary": "ملخص من جملة قصيرة لأحداث هذه الصفحة بالعربية",
  "panels": [
    {
      "eventLabel": "وصف قصير جداً للحدث الفعلي في البانل (3-5 كلمات بالعربية)",
      "ambience": "silence | indoor_quiet | tv_studio | stadium_distant | stadium_loud | snow_wind | outdoor_breeze | rain",
      "sfx": "none | crowdRoar | applause | ballKick | turfSprint | snowSteps | pencilWrite | whistle | breathBlow | doorKnock | doorPound | doorOpen | twitchFocus | heartThump | dramaticReveal",
      "atmosphere": "none | snow | sunflare | floodlights | steam | speedLines | tensionFocus",
      "entrance": "popOut | slam | snapFocus | doorReveal",
      "sfxText": "",
      "shake": false,
      "cameraMove": "steady | zoomIn | zoomOut | panLeft | panRight | tiltDown | tiltUp | dramaticReveal",
      "readingSeconds": 4.2,
      "caption": ""
    }
  ]
}
يجب أن يكون عدد عناصر panels مساوياً تماماً لـ ${panelCount}.`;
}

async function handleAiDirect(req, res) {
  if (!isSameOriginRequest(req)) {
    await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
    return;
  }
  const { sess: aiSess } = await resolveSessionUser(req);
  const username = aiSess?.u || '';
  if (!username) {
    await sendJson(req, res, 401, { error: 'يرجى تسجيل الدخول لاستخدام ميزة الإخراج الذكي' });
    return;
  }
  if (!checkRateLimit(`ai:${username}`, 10, 60 * 1000)) {
    await sendJson(req, res, 429, { error: 'تجاوزت الحد المسموح لطلبات الذكاء الاصطناعي — انتظر دقيقة' });
    return;
  }

  const body = await readJsonBody(req, 6 * 1024 * 1024);
  const envGemini = process.env.GEMINI_API_KEY || '';
  const envOpenAi = process.env.OPENAI_API_KEY || '';
  const rawProvider = String(body.provider || '').toLowerCase();
  const provider = rawProvider === 'openai' || rawProvider === 'gemini'
    ? rawProvider
    : (body.apiKey ? 'gemini' : envGemini ? 'gemini' : envOpenAi ? 'openai' : 'gemini');
  const clientKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const rawBaseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
  const rawModel = typeof body.model === 'string' ? body.model.trim() : String(process.env.AI_MODEL || '').trim();
  const {
    imageBase64,
    mimeType = 'image/jpeg',
    panelCount = 4,
    panelRects = [],
    mangaTitle = '',
    previousSummary = '',
    currentEnv = 'silence',
  } = body;

  const usingServerKey = !clientKey;
  const apiKey = clientKey || (provider === 'openai' ? envOpenAi : envGemini);
  if (!apiKey) {
    await sendJson(req, res, 400, { error: 'لا يوجد مفتاح AI مهيأ في الخادم أو المتصفح' });
    return;
  }
  if (!imageBase64 || typeof imageBase64 !== 'string' || imageBase64.length > 5 * 1024 * 1024) {
    await sendJson(req, res, 400, { error: 'الصورة مفقودة أو أكبر من الحد المسموح' });
    return;
  }
  const safeMime = /^image\/(jpeg|jpg|png|webp)$/i.test(String(mimeType)) ? String(mimeType) : 'image/jpeg';

  const prompt = buildStoryDirectorPrompt({
    mangaTitle,
    panelCount,
    panelRects,
    previousSummary,
    currentEnv,
  });

  let rawText = '{}';

  if (provider === 'openai') {
    // SECURITY: NEVER send server API keys to a client-supplied baseUrl!
    // Even with a client key, pin allowed hosts to official OpenAI / OpenRouter endpoints.
    const ALLOWED_OPENAI_HOSTS = new Set(['api.openai.com', 'openrouter.ai']);
    let endpointBase = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    if (rawBaseUrl) {
      if (usingServerKey) {
        await sendJson(req, res, 403, { error: 'لا يُسمح بتغيير عنوان الخادم عند استخدام مفتاح المنصة' });
        return;
      }
      let parsedBase;
      try {
        parsedBase = new URL(rawBaseUrl);
      } catch {
        await sendJson(req, res, 400, { error: 'عنوان الخادم غير صالح' });
        return;
      }
      if (parsedBase.protocol !== 'https:' || !ALLOWED_OPENAI_HOSTS.has(parsedBase.hostname.toLowerCase())) {
        await sendJson(req, res, 400, { error: 'يُسمح فقط بنطاق api.openai.com أو openrouter.ai' });
        return;
      }
      await assertSafeExternalUrl(parsedBase.href);
      endpointBase = parsedBase.href.replace(/\/+$/, '');
    }
    const chosenModel = /^[a-zA-Z0-9._:/-]{1,80}$/.test(rawModel) ? rawModel : 'gpt-4o-mini';
    const { res: openaiRes } = await safeFetchExternal(
      `${endpointBase}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: chosenModel,
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${safeMime};base64,${imageBase64}` },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      },
      0 // Zero redirects allowed when sending Bearer credentials
    );

    if (!openaiRes.ok) {
      await sendJson(req, res, 502, { error: `تعذر الاتصال بخدمة OpenAI Vision (HTTP ${openaiRes.status})` });
      return;
    }
    const data = await openaiRes.json();
    rawText = data?.choices?.[0]?.message?.content || '{}';
  } else {
    const chosenModel = /^[a-zA-Z0-9._-]{1,80}$/.test(rawModel) ? rawModel : 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: safeMime,
                  data: imageBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiRes.ok) {
      await sendJson(req, res, 502, { error: `تعذر الاتصال بخدمة Gemini API (HTTP ${geminiRes.status})` });
      return;
    }

    const data = await geminiRes.json();
    rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const jsonMatch = /\{[\s\S]*\}/.exec(rawText);
    parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { panels: [] };
  }

  await sendJson(req, res, 200, parsed);
}

async function serveStatic(req, reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : (reqPath === '/admin' || reqPath === '/admin/' ? '/admin.html' : reqPath);
  const fullPath = path.normalize(path.join(PUBLIC_DIR, cleanPath));
  if (fullPath !== PUBLIC_DIR && !fullPath.startsWith(PUBLIC_DIR + path.sep)) {
    await sendPayload(req, res, 403, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Forbidden');
    return;
  }
  try {
    const stat = await fs.stat(fullPath);
    if (stat.isDirectory()) {
      return serveStatic(req, path.join(cleanPath, 'index.html'), res);
    }
    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const etag = makeStatEtag(stat, true);

    if (isIfNoneMatch(req, etag)) {
      const headers = {
        ETag: etag,
        'Cache-Control': 'no-cache',
      };
      if (isCompressibleType(contentType)) headers.Vary = 'Accept-Encoding';
      res.writeHead(304, headers);
      res.end();
      return;
    }

    const content = await fs.readFile(fullPath);
    await sendPayload(
      req,
      res,
      200,
      {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
        ETag: etag,
      },
      content
    );
  } catch {
    await sendPayload(req, res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Not Found');
  }
}

// Bounded sliding-window rate limiters (evict oldest entry instead of clearing everyone)
const rateBuckets = new Map();
function checkRateLimit(bucketKey, maxReq, windowMs) {
  const now = Date.now();
  const prev = rateBuckets.get(bucketKey) || [];
  const recent = prev.filter((ts) => now - ts < windowMs);
  if (recent.length >= maxReq) {
    rateBuckets.set(bucketKey, recent);
    return false;
  }
  recent.push(now);
  if (rateBuckets.size >= 4000) {
    const firstK = rateBuckets.keys().next().value;
    if (firstK) rateBuckets.delete(firstK);
  }
  rateBuckets.set(bucketKey, recent);
  return true;
}

function getClientIp(req) {
  // On Vercel the platform overwrites X-Forwarded-For at the edge to prevent IP spoofing.
  if (IS_VERCEL) {
    const platformIp =
      String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
      String(req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || '').split(',')[0].trim();
    if (platformIp) return platformIp.slice(0, 64);
  } else if (TRUST_PROXY) {
    // Behind a known local reverse proxy (opt-in TRUST_PROXY=1), the right-most hop is the real client.
    const chain = String(req.headers['x-forwarded-for'] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (chain.length) return chain[chain.length - 1].slice(0, 64);
  }
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function getExpectedProto(req) {
  if (req.socket?.encrypted) return 'https';
  if (IS_VERCEL) return 'https';
  if (TRUST_PROXY) {
    const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (xfProto === 'https' || xfProto === 'http') return xfProto;
  }
  return 'http';
}

function getExpectedOrigin(req) {
  if (APP_ORIGIN) return APP_ORIGIN;
  const host = String(req.headers.host || '').split(',')[0].trim().toLowerCase();
  if (!host) return '';
  try {
    return new URL(`${getExpectedProto(req)}://${host}`).origin.toLowerCase();
  } catch {
    return '';
  }
}

function isSameOriginRequest(req) {
  const origin = String(req.headers.origin || '').trim();
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') return false;
  const expected = getExpectedOrigin(req);
  if (!expected) return false;
  // Never trust X-Forwarded-Host. Browsers attach Origin to state-changing requests; require it
  // (or explicit same-origin Fetch Metadata) so header-less cross-site requests cannot slip through.
  if (!origin) return secFetchSite === 'same-origin' || secFetchSite === 'none';
  try {
    return new URL(origin).origin.toLowerCase() === expected;
  } catch {
    return false;
  }
}

function isSessionRevoked(sess, userObj) {
  if (!sess?.u || !userObj) return true;
  const epoch = Number(userObj.sessionEpoch || 0);
  if (epoch > 0 && Number(sess.iat || 0) < epoch) return true;
  return false;
}

function syncSessionUserFromPayload(sess) {
  return {
    username: sess.u,
    displayName: sess.dn || sess.u,
    email: sess.em || '',
    avatarUrl: sess.av || '',
    avatarColor: sess.ac || '#e11d48',
    provider: sess.pr || 'local',
    createdAt: new Date().toISOString(),
    data: defaultUserData(),
  };
}

// Resolves a session to an existing, non-revoked account. Deleted accounts and logged-out tokens
// are rejected everywhere (prevents "ghost session" writes). Ephemeral-sync mode keeps its fallback.
async function resolveSessionUser(req) {
  const sess = getSessionPayload(req);
  if (!sess?.u) return { sess: null, user: null, revoked: false, ephemeral: false };
  const user = await getUser(__dirname, sess.u);
  if (!user) {
    if (getStorageMode() === 'ephemeral-sync') {
      return { sess, user: syncSessionUserFromPayload(sess), revoked: false, ephemeral: true };
    }
    return { sess: null, user: null, revoked: true, ephemeral: false };
  }
  if (isSessionRevoked(sess, user)) {
    return { sess: null, user: null, revoked: true, ephemeral: false };
  }
  return { sess, user, revoked: false, ephemeral: false };
}

async function getActiveUsername(req) {
  const { sess } = await resolveSessionUser(req);
  return sess?.u || null;
}

async function loadVerifiedCatalogPool() {
  try {
    const parsed = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'verified_complete_ar.json'), 'utf8'));
    const mapItem = (it) => ({
      key: String(it.id || it.url),
      id: it.id,
      url: it.url,
      title: it.title,
      arTitle: it.arTitle || '',
      coverUrl: it.coverUrl || '',
      source: it.source,
      sourceLabel: it.sourceLabel || '',
      chapterCount: it.chapterCount || 0,
      year: it.year || '',
    });
    const featured = Array.isArray(parsed?.featured) ? parsed.featured.map(mapItem) : [];
    const items = Array.isArray(parsed?.items) ? parsed.items.map(mapItem) : [];
    return { featured, items };
  } catch {
    return { featured: [], items: [] };
  }
}

async function getWeeklyNominees() {
  try {
    const [{ featured, items }, cfg] = await Promise.all([
      loadVerifiedCatalogPool(),
      getSiteConfig(__dirname).catch(() => null),
    ]);
    const allByKey = new Map();
    for (const it of [...featured, ...items]) {
      if (it.key && !allByKey.has(it.key)) allByKey.set(it.key, it);
    }
    const customKeys = cfg?.weeklyPick?.customNomineeKeys || [];
    if (customKeys.length >= 2) {
      const custom = customKeys.map((k) => allByKey.get(k)).filter(Boolean).slice(0, 6);
      if (custom.length >= 2) return custom;
    }
    return featured.length >= 5 ? featured.slice(0, 5) : items.slice(0, 5);
  } catch {
    return [];
  }
}

export async function handleRequest(req, res) {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (reqUrl.pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      await sendJson(req, res, 200, {
        ok: true,
        service: 'manga-motion-studio',
        version: 2,
        runtime: IS_VERCEL ? 'vercel' : 'node',
        storageMode: getStorageMode(),
        uptimeSec: Math.round(process.uptime()),
        imgLruEntries: imgLru.size,
      });
      return;
    }

    // Lightweight deployment fingerprint for zero-touch clients (never cached).
    if (reqUrl.pathname === '/api/version' && (req.method === 'GET' || req.method === 'HEAD')) {
      await sendJson(req, res, 200, { build: BUILD_ID }, { 'Cache-Control': 'no-store' });
      return;
    }

    // ===================== USER ACCOUNTS, GOOGLE OAUTH, LIBRARY & PROGRESS SYNC =====================
    const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    const googleAuthEnabled = Boolean(googleClientId && googleClientSecret);

    const getOriginInfo = () => {
      if (APP_ORIGIN) {
        try {
          const u = new URL(APP_ORIGIN);
          return { origin: u.origin, isHttps: u.protocol === 'https:' };
        } catch {}
      }
      // Never derive OAuth redirect_uri from X-Forwarded-Host (client-spoofable).
      const host = String(req.headers.host || '').split(',')[0].trim() || `127.0.0.1:${PORT}`;
      const proto = getExpectedProto(req);
      return { origin: `${proto}://${host}`, isHttps: proto === 'https' };
    };

    const redirectTo = (location, cookies = []) => {
      const headers = { Location: location, 'Cache-Control': 'no-store' };
      if (cookies.length) headers['Set-Cookie'] = cookies;
      res.writeHead(302, headers);
      res.end();
    };

    if (reqUrl.pathname === '/api/auth/me' && req.method === 'GET') {
      const providers = { google: googleAuthEnabled };
      const sess = getSessionPayload(req);
      if (!sess?.u) {
        await sendJson(req, res, 200, { authenticated: false, user: null, storageMode: getStorageMode(), providers });
        return;
      }
      let userObj = await getUser(__dirname, sess.u);
      if (!userObj && sess.dn && getStorageMode() === 'ephemeral-sync') {
        userObj = {
          username: sess.u,
          displayName: sess.dn,
          email: sess.em || '',
          avatarUrl: sess.av || '',
          avatarColor: sess.ac || '#e11d48',
          provider: sess.pr || 'local',
          createdAt: new Date().toISOString(),
          data: defaultUserData(),
        };
        await saveUser(__dirname, userObj);
      }
      if (!userObj || isSessionRevoked(sess, userObj)) {
        res.setHeader('Set-Cookie', buildSessionCookieHeader('', true));
        await sendJson(req, res, 200, { authenticated: false, user: null, storageMode: getStorageMode(), providers });
        return;
      }
      await sendJson(req, res, 200, {
        authenticated: true,
        user: toPublicProfile(userObj),
        storageMode: getStorageMode(),
        providers,
      });
      return;
    }

    if (reqUrl.pathname === '/api/auth/google' && req.method === 'GET') {
      const { origin, isHttps } = getOriginInfo();
      if (!googleAuthEnabled) {
        redirectTo('/?view=library&auth_err=google_not_configured');
        return;
      }
      const mode = reqUrl.searchParams.get('mode') === 'link' ? 'link' : 'login';
      const oauthNonce = crypto.randomBytes(24).toString('hex');
      let stateCookieVal = `login:${oauthNonce}`;

      if (mode === 'link') {
        const { sess: linkSess, user: currentUser } = await resolveSessionUser(req);
        if (!linkSess || !currentUser) {
          redirectTo('/?view=library&auth_err=link_login_required');
          return;
        }
        if (currentUser.googleSub || currentUser.provider === 'google') {
          redirectTo('/?view=library&auth_err=already_linked');
          return;
        }
        stateCookieVal = `link:${currentUser.username}:${oauthNonce}`;
      }

      const redirectUri = `${origin}/api/auth/google/callback`;
      const params = new URLSearchParams({
        client_id: googleClientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state: oauthNonce,
        prompt: 'select_account',
      });
      redirectTo(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, [
        buildOauthStateCookieHeader(stateCookieVal, false, isHttps),
      ]);
      return;
    }

    if (reqUrl.pathname === '/api/auth/google/callback' && req.method === 'GET') {
      const { origin, isHttps } = getOriginInfo();
      const clearStateCookie = buildOauthStateCookieHeader('', true, isHttps);
      if (!googleAuthEnabled) {
        redirectTo('/?view=library&auth_err=google_not_configured', [clearStateCookie]);
        return;
      }
      const errParam = reqUrl.searchParams.get('error');
      if (errParam) {
        redirectTo('/?view=library&auth_err=cancelled', [clearStateCookie]);
        return;
      }
      const code = reqUrl.searchParams.get('code') || '';
      const returnedState = reqUrl.searchParams.get('state') || '';
      const cookies = parseCookies(req.headers?.cookie || '');
      const expectedRaw = verifyOauthStateValue(cookies.mm_oauth_state || '') || '';

      let oauthMode = 'login';
      let linkTargetUser = '';
      let expectedNonce = expectedRaw;
      if (expectedRaw.startsWith('link:')) {
        const parts = expectedRaw.split(':');
        if (parts.length === 3 && parts[1] && parts[2]) {
          oauthMode = 'link';
          linkTargetUser = parts[1];
          expectedNonce = parts[2];
        } else {
          expectedNonce = '';
        }
      } else if (expectedRaw.startsWith('login:')) {
        expectedNonce = expectedRaw.slice(6);
      }

      const a = Buffer.from(returnedState);
      const b = Buffer.from(expectedNonce);
      if (!code || !returnedState || !expectedNonce || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        redirectTo('/?view=library&auth_err=invalid_state', [clearStateCookie]);
        return;
      }

      if (oauthMode === 'link') {
        const { sess: linkCallbackSess } = await resolveSessionUser(req);
        const currentSessUser = linkCallbackSess?.u || '';
        if (!currentSessUser || normalizeUsername(currentSessUser) !== normalizeUsername(linkTargetUser)) {
          redirectTo('/?view=library&auth_err=link_session_mismatch', [clearStateCookie]);
          return;
        }
      }

      try {
        const redirectUri = `${origin}/api/auth/google/callback`;
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: googleClientId,
            client_secret: googleClientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }),
          signal: AbortSignal.timeout(10000),
        });
        const tokenData = await tokenRes.json();
        if (!tokenRes.ok || !tokenData.access_token) {
          throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
        }

        const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
          signal: AbortSignal.timeout(8000),
        });
        const profile = await profileRes.json();
        if (!profileRes.ok || !profile.sub) {
          throw new Error('Failed to fetch Google userinfo');
        }

        if (oauthMode === 'link') {
          const userObj = await linkGoogleToLocalUser(__dirname, linkTargetUser, profile);
          const sessionToken = createSessionToken(userObj.username, {
            displayName: userObj.displayName,
            avatarUrl: userObj.avatarUrl,
            avatarColor: userObj.avatarColor,
            provider: userObj.provider || 'local',
            email: userObj.email,
          });
          redirectTo('/?view=library&auth=google_linked', [
            clearStateCookie,
            buildSessionCookieHeader(sessionToken, false),
          ]);
          return;
        }

        const userObj = await findOrCreateGoogleUser(__dirname, profile);
        const sessionToken = createSessionToken(userObj.username, {
          displayName: userObj.displayName,
          avatarUrl: userObj.avatarUrl,
          avatarColor: userObj.avatarColor,
          provider: userObj.provider || 'google',
          email: userObj.email,
        });
        redirectTo('/?view=library&auth=google_ok', [
          clearStateCookie,
          buildSessionCookieHeader(sessionToken, false),
        ]);
      } catch (err) {
        console.error('[Google OAuth Error]', err.message);
        const allowedCodes = new Set([
          'google_already_linked',
          'already_linked',
          'google_email_unverified',
          'link_session_mismatch',
        ]);
        const errCode = allowedCodes.has(err?.code) ? err.code : 'google_failed';
        redirectTo(`/?view=library&auth_err=${encodeURIComponent(errCode)}`, [clearStateCookie]);
      }
      return;
    }

    if (reqUrl.pathname === '/api/auth/google/unlink' && req.method === 'POST') {
      const secFetch = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (!isSameOriginRequest(req) || (secFetch && secFetch !== 'same-origin') || (!req.headers.origin && !secFetch)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const { sess: unlinkSess } = await resolveSessionUser(req);
      const username = unlinkSess?.u || '';
      if (!username) {
        await sendJson(req, res, 401, { error: 'يرجى تسجيل الدخول أولاً' });
        return;
      }
      if (!checkRateLimit(`unlink:${username}`, 6, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات كثيرة جداً — انتظر لحظة' });
        return;
      }
      const updated = await unlinkGoogleFromLocalUser(__dirname, username);
      if (!updated) {
        await sendJson(req, res, 404, { error: 'الحساب غير موجود' });
        return;
      }
      const sessionToken = createSessionToken(updated.username, {
        displayName: updated.displayName,
        avatarUrl: updated.avatarUrl,
        avatarColor: updated.avatarColor,
        provider: updated.provider || 'local',
        email: '',
      });
      res.setHeader('Set-Cookie', buildSessionCookieHeader(sessionToken, false));
      await sendJson(req, res, 200, { ok: true, user: toPublicProfile(updated) });
      return;
    }

    if (reqUrl.pathname === '/api/auth/register' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const regIp = getClientIp(req);
      if (!checkRateLimit(`reg:${regIp}`, 4, 15 * 60 * 1000)) {
        await sendJson(req, res, 429, { error: 'محاولات تسجيل كثيرة جداً — انتظر 15 دقيقة' });
        return;
      }
      const body = await readJsonBody(req, 64 * 1024);
      const rawUser = String(body.username || '').trim();
      const password = String(body.password || '');
      const displayName = String(body.displayName || rawUser).trim().slice(0, 32);

      const userErr = validateUsername(rawUser);
      if (userErr) {
        await sendJson(req, res, 400, { error: userErr });
        return;
      }
      if (password.length < 6 || password.length > 72) {
        await sendJson(req, res, 400, { error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
        return;
      }

      const norm = normalizeUsername(rawUser);
      const RESERVED_NAMES = new Set(['admin', 'administrator', 'root', 'moderator', 'mod', 'system', 'support', 'staff', 'owner']);
      const configuredAdminNames = String(process.env.ADMIN_USERNAMES || '')
        .split(',')
        .map((s) => normalizeUsername(s))
        .filter(Boolean);
      for (const aName of configuredAdminNames) RESERVED_NAMES.add(aName);
      if (norm.startsWith('g_') || RESERVED_NAMES.has(norm)) {
        await sendJson(req, res, 400, { error: 'اسم المستخدم هذا محجوز للنظام — اختر اسماً آخر' });
        return;
      }
      const existing = await getUser(__dirname, norm);
      if (existing) {
        await sendJson(req, res, 409, { error: 'اسم المستخدم مسجّل بالفعل — جرّب تسجيل الدخول أو اختر اسماً آخر' });
        return;
      }

      const palette = ['#e11d48', '#f59e0b', '#10b981', '#6366f1', '#ec4899', '#0ea5e9'];
      const avatarColor = palette[Math.floor(Math.random() * palette.length)];
      const initialData = body.initialData ? sanitizeUserData(body.initialData) : defaultUserData();

      const userObj = {
        username: norm,
        displayName: displayName || rawUser,
        avatarColor,
        provider: 'local',
        passwordHash: await hashPassword(password),
        createdAt: new Date().toISOString(),
        data: initialData,
      };
      await saveUser(__dirname, userObj);

      const token = createSessionToken(norm, {
        displayName: userObj.displayName,
        avatarColor: userObj.avatarColor,
        provider: 'local',
      });
      res.setHeader('Set-Cookie', buildSessionCookieHeader(token, false));
      await sendJson(req, res, 201, { ok: true, user: toPublicProfile(userObj) });
      return;
    }

    if (reqUrl.pathname === '/api/auth/login' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const loginIp = getClientIp(req);
      if (!checkRateLimit(`login-ip:${loginIp}`, 12, 10 * 60 * 1000)) {
        await sendJson(req, res, 429, { error: 'محاولات دخول كثيرة جداً — انتظر 10 دقائق' });
        return;
      }
      const body = await readJsonBody(req, 8 * 1024);
      const norm = normalizeUsername(body.username || '');
      const password = String(body.password || '');
      if (!norm || !password) {
        await sendJson(req, res, 400, { error: 'يرجى إدخال اسم المستخدم وكلمة المرور' });
        return;
      }
      // Account-wide lockout keyed only by username, so rotating client IPs cannot bypass it.
      if (!checkRateLimit(`login-u:${norm}`, 8, 10 * 60 * 1000)) {
        await sendJson(req, res, 429, { error: 'محاولات دخول متكررة لهذا الحساب — انتظر 10 دقائق' });
        return;
      }
      const userObj = await getUser(__dirname, norm);
      const passwordOk = userObj ? await verifyPassword(password, userObj.passwordHash) : false;
      if (!userObj || !passwordOk) {
        await sendJson(req, res, 401, { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
        return;
      }
      const token = createSessionToken(norm, {
        displayName: userObj.displayName,
        avatarColor: userObj.avatarColor,
        provider: userObj.provider || 'local',
      });
      res.setHeader('Set-Cookie', buildSessionCookieHeader(token, false));
      await sendJson(req, res, 200, { ok: true, user: toPublicProfile(userObj) });
      return;
    }

    if (reqUrl.pathname === '/api/auth/logout' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const logoutSess = getSessionPayload(req);
      if (logoutSess?.u) {
        try {
          await revokeUserSessions(__dirname, logoutSess.u, Number(logoutSess.iat || 0));
        } catch (err) {
          console.error('[Logout] session revocation failed:', err);
          // Do not claim success or clear the cookie when revocation could not be persisted.
          await sendJson(req, res, 503, { error: 'تعذر إنهاء الجلسة حالياً — حاول مرة أخرى' });
          return;
        }
      }
      res.setHeader('Set-Cookie', buildSessionCookieHeader('', true));
      await sendJson(req, res, 200, { ok: true });
      return;
    }

    if (reqUrl.pathname === '/api/user/sync' && (req.method === 'GET' || req.method === 'POST')) {
      if (req.method === 'POST' && !isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const sess = getSessionPayload(req);
      if (!sess?.u) {
        await sendJson(req, res, 401, { error: 'يرجى تسجيل الدخول أولاً' });
        return;
      }
      let userObj = await getUser(__dirname, sess.u);
      if (!userObj && sess.dn && getStorageMode() === 'ephemeral-sync') {
        userObj = {
          username: sess.u,
          displayName: sess.dn,
          avatarUrl: sess.av || '',
          avatarColor: sess.ac || '#e11d48',
          provider: sess.pr || 'local',
          createdAt: new Date().toISOString(),
          data: defaultUserData(),
        };
      }
      if (!userObj || isSessionRevoked(sess, userObj)) {
        await sendJson(req, res, 401, { error: 'الجلسة منتهية — يرجى تسجيل الدخول مجدداً' });
        return;
      }
      if (req.method === 'GET') {
        await sendJson(req, res, 200, { ok: true, user: toPublicProfile(userObj) });
        return;
      }
      if (!checkRateLimit(`sync:${sess.u}`, 30, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات مزامنة كثيرة جداً' });
        return;
      }
      const body = await readJsonBody(req, 512 * 1024);
      const nextDisplayName = typeof body.displayName === 'string' ? body.displayName : '';
      const updatedUser = await updateUserDataOnly(__dirname, sess.u, body.data || body, nextDisplayName);
      if (!updatedUser) {
        await sendJson(req, res, 401, { error: 'الحساب غير موجود — يرجى تسجيل الدخول مجدداً' });
        return;
      }
      await sendJson(req, res, 200, { ok: true, user: toPublicProfile(updatedUser) });
      return;
    }

    // ===================== COMMUNITY APIs (RATINGS, SPOILER COMMENTS, LIKES & WEEKLY VOTE) =====================

    if (reqUrl.pathname === '/api/community/ratings' && req.method === 'GET') {
      const seriesKey = reqUrl.searchParams.get('key') || '';
      const username = await getActiveUsername(req);
      const data = await getSeriesRatingSummary(__dirname, seriesKey, username);
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/community/ratings' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const { sess: rateSess, user: rateUser, revoked: rateRevoked } = await resolveSessionUser(req);
      if (!rateSess || !rateUser) {
        await sendJson(req, res, 401, {
          error: rateRevoked ? 'الجلسة منتهية — يرجى تسجيل الدخول مجدداً' : 'يرجى تسجيل الدخول لإضافة تقييمك',
        });
        return;
      }
      if (!checkRateLimit(`rate:${rateSess.u}`, 12, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات كثيرة جداً — انتظر لحظة' });
        return;
      }
      if (rateUser?.muted) {
        await sendJson(req, res, 403, { error: 'تم تقييد هذا الحساب من التقييم والتعليق من قبل الإدارة' });
        return;
      }
      const body = await readJsonBody(req, 8 * 1024);
      const score = Number(body.score);
      if (!body.key || !Number.isFinite(score) || score < 1 || score > 5) {
        await sendJson(req, res, 400, { error: 'التقييم يجب أن يكون بين 1 و 5 نجوم' });
        return;
      }
      try {
        const data = await setSeriesRating(__dirname, body.key, rateSess.u, score);
        await sendJson(req, res, 200, data);
      } catch (e) {
        await sendJson(req, res, 400, { error: e.message || 'تعذر حفظ التقييم' });
      }
      return;
    }

    if (reqUrl.pathname === '/api/community/comments' && req.method === 'GET') {
      const targetType = reqUrl.searchParams.get('type') === 'chapter' ? 'chapter' : 'series';
      const targetKey = reqUrl.searchParams.get('key') || '';
      const limit = Number(reqUrl.searchParams.get('limit') || 40);
      const username = await getActiveUsername(req);
      const data = await listComments(__dirname, targetType, targetKey, username, limit);
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/community/comments' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const { sess, user: userObj, revoked: commentRevoked } = await resolveSessionUser(req);
      if (!sess || !userObj) {
        await sendJson(req, res, 401, {
          error: commentRevoked ? 'الجلسة منتهية — يرجى تسجيل الدخول مجدداً' : 'يرجى تسجيل الدخول لكتابة تعليق',
        });
        return;
      }
      if (!checkRateLimit(`comment:${sess.u}`, 1, 8000)) {
        await sendJson(req, res, 429, { error: 'انتظر بضع ثوانٍ قبل إرسال تعليق آخر' });
        return;
      }
      const body = await readJsonBody(req, 8 * 1024);
      if (userObj?.muted) {
        await sendJson(req, res, 403, { error: 'تم تقييد هذا الحساب من التعليق من قبل الإدارة' });
        return;
      }
      try {
        const comment = await addComment(__dirname, {
          targetType: body.type === 'chapter' ? 'chapter' : 'series',
          targetKey: body.key,
          user: userObj,
          body: body.body,
          hasSpoiler: Boolean(body.hasSpoiler),
        });
        await sendJson(req, res, 201, { comment });
      } catch (e) {
        await sendJson(req, res, 400, { error: e.message || 'تعذر حفظ التعليق' });
      }
      return;
    }

    if (reqUrl.pathname === '/api/community/comments' && req.method === 'DELETE') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const username = await getActiveUsername(req);
      if (!username) {
        await sendJson(req, res, 401, { error: 'يرجى تسجيل الدخول' });
        return;
      }
      const id = reqUrl.searchParams.get('id') || '';
      const deleted = await deleteOwnComment(__dirname, id, username);
      if (!deleted) {
        await sendJson(req, res, 404, { error: 'التعليق غير موجود أو لا تملك صلاحية حذفه' });
        return;
      }
      await sendJson(req, res, 200, { ok: true, id });
      return;
    }

    if (reqUrl.pathname === '/api/community/chapter-like' && req.method === 'GET') {
      const key = reqUrl.searchParams.get('key') || '';
      const username = await getActiveUsername(req);
      const data = await getChapterLikeStatus(__dirname, key, username);
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/community/chapter-like' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const { sess: likeSess, user: likeUser, revoked: likeRevoked } = await resolveSessionUser(req);
      if (!likeSess || !likeUser) {
        await sendJson(req, res, 401, {
          error: likeRevoked ? 'الجلسة منتهية — يرجى تسجيل الدخول مجدداً' : 'يرجى تسجيل الدخول للإعجاب بالفصل',
        });
        return;
      }
      if (!checkRateLimit(`like:${likeSess.u}`, 20, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات كثيرة جداً — انتظر لحظة' });
        return;
      }
      if (likeUser?.muted) {
        await sendJson(req, res, 403, { error: 'تم تقييد هذا الحساب من التفاعل من قبل الإدارة' });
        return;
      }
      const body = await readJsonBody(req, 8 * 1024);
      if (!body.key) {
        await sendJson(req, res, 400, { error: 'معرّف الفصل مطلوب' });
        return;
      }
      const data = await toggleChapterLike(__dirname, body.key, likeSess.u);
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/community/weekly-pick' && req.method === 'GET') {
      const nominees = await getWeeklyNominees();
      const username = await getActiveUsername(req);
      const summary = await getWeeklyVoteSummary(__dirname, nominees.map((n) => n.key), username);
      await sendJson(req, res, 200, {
        ...summary,
        nominees: nominees.map((n) => ({ ...n, votes: summary.counts[n.key] || 0 })),
      });
      return;
    }

    if (reqUrl.pathname === '/api/community/weekly-pick' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const { sess: voteSess, user: voteUser, revoked: voteRevoked } = await resolveSessionUser(req);
      if (!voteSess || !voteUser) {
        await sendJson(req, res, 401, {
          error: voteRevoked ? 'الجلسة منتهية — يرجى تسجيل الدخول مجدداً' : 'يرجى تسجيل الدخول للتصويت لعمل الأسبوع',
        });
        return;
      }
      if (!checkRateLimit(`vote:${voteSess.u}`, 10, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات كثيرة جداً — انتظر لحظة' });
        return;
      }
      if (voteUser?.muted) {
        await sendJson(req, res, 403, { error: 'تم تقييد هذا الحساب من التصويت من قبل الإدارة' });
        return;
      }
      const body = await readJsonBody(req, 8 * 1024);
      const nominees = await getWeeklyNominees();
      try {
        const summary = await castWeeklyVote(__dirname, nominees.map((n) => n.key), body.seriesKey, voteSess.u);
        await sendJson(req, res, 200, {
          ...summary,
          nominees: nominees.map((n) => ({ ...n, votes: summary.counts[n.key] || 0 })),
        });
      } catch (e) {
        await sendJson(req, res, 400, { error: e.message || 'تعذر تسجيل التصويت' });
      }
      return;
    }

    // ===================== PUBLIC SITE CONFIG, PRESENCE HEARTBEAT & CONTENT REPORTS =====================

    if (reqUrl.pathname === '/api/site/config' && req.method === 'GET') {
      const cfg = await getSiteConfig(__dirname);
      let liveCount = null;
      if (cfg.features?.showLiveVisitors) {
        const p = await getLivePresenceStats(__dirname).catch(() => null);
        if (p) liveCount = { onlineNow: p.onlineNow, readingNow: p.readingNow };
      }
      await sendJson(
        req,
        res,
        200,
        {
          announcement: cfg.announcement,
          maintenance: cfg.maintenance,
          features: cfg.features,
          liveCount,
        },
        { 'Cache-Control': 'public, max-age=20, s-maxage=30, stale-while-revalidate=60' }
      );
      return;
    }

    if (reqUrl.pathname === '/api/presence/ping' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'Origin mismatch' });
        return;
      }
      const clientIp = getClientIp(req);
      if (!checkRateLimit(`ping:${clientIp}`, 12, 60000)) {
        await sendJson(req, res, 200, { ok: true, throttled: true });
        return;
      }
      const body = await readJsonBody(req, 2 * 1024);
      const { sess: pingSess } = await resolveSessionUser(req);
      await recordPresencePing(__dirname, {
        vid: body.vid,
        view: body.view,
        title: body.title,
        isSignedIn: Boolean(pingSess?.u),
      });
      await sendJson(req, res, 200, { ok: true });
      return;
    }

    if (reqUrl.pathname === '/api/community/reports' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const { sess, user: repUser, revoked: repRevoked } = await resolveSessionUser(req);
      if (repRevoked) {
        await sendJson(req, res, 401, { error: 'الجلسة منتهية — يرجى تسجيل الدخول مجدداً' });
        return;
      }
      const clientIp = getClientIp(req);
      const rlKey = sess?.u ? `rep:u:${sess.u}` : `rep:ip:${clientIp}`;
      if (!checkRateLimit(rlKey, 5, 10 * 60 * 1000)) {
        await sendJson(req, res, 429, { error: 'أرسلت عدة بلاغات مؤخراً — انتظر بضع دقائق' });
        return;
      }
      if (repUser?.muted) {
        await sendJson(req, res, 403, { error: 'تم تقييد هذا الحساب من الإبلاغ والتفاعل' });
        return;
      }
      const body = await readJsonBody(req, 4 * 1024);
      try {
        const created = await createContentReport(__dirname, {
          targetType: body.targetType,
          targetTitle: body.targetTitle,
          targetUrl: body.targetUrl,
          reason: body.reason,
          note: body.note,
          reporter: sess?.u ? `@${sess.u}` : 'زائر',
        });
        await sendJson(req, res, 201, { ok: true, report: created });
      } catch (e) {
        await sendJson(req, res, 400, { error: e.message || 'تعذر إرسال البلاغ' });
      }
      return;
    }

    // ===================== ADMIN PANEL APIs (STRICT SERVER-SIDE RBAC + CSRF) =====================

    if (reqUrl.pathname.startsWith('/api/admin/')) {
      const isMutation = req.method !== 'GET' && req.method !== 'HEAD';
      const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (isMutation && (!isSameOriginRequest(req) || (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none'))) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به (Origin)' });
        return;
      }

      const sess = getSessionPayload(req);
      if (!sess?.u) {
        await sendJson(req, res, 401, { error: 'يرجى تسجيل الدخول بحساب الإدارة أولاً' });
        return;
      }

      // STRICT DB-BACKED ADMIN CHECK: never grant admin from ephemeral cookie fallback alone!
      const adminObj = await getUser(__dirname, sess.u);
      if (isSessionRevoked(sess, adminObj)) {
        await sendJson(req, res, 401, { error: 'انتهت صلاحية الجلسة — يرجى تسجيل الدخول مجدداً' });
        return;
      }
      if (!isAdminUser(adminObj)) {
        await sendJson(req, res, 403, { error: 'الوصول مرفوض — هذه اللوحة مخصصة لمدير الموقع فقط' });
        return;
      }

      const adminLabel = adminObj.displayName || adminObj.username;

      if (reqUrl.pathname === '/api/admin/presence' && req.method === 'GET') {
        const presence = await getLivePresenceStats(__dirname);
        await sendJson(req, res, 200, { ok: true, presence });
        return;
      }

      if (reqUrl.pathname === '/api/admin/overview' && req.method === 'GET') {
        const [stats, siteConfig, nominees, pool, presence, reportsSummary, auditLog] = await Promise.all([
          getAdminOverviewStats(__dirname),
          getSiteConfig(__dirname),
          getWeeklyNominees(),
          loadVerifiedCatalogPool(),
          getLivePresenceStats(__dirname),
          listAdminReports(__dirname, { status: 'open', limit: 1, offset: 0 }),
          listAdminAuditLog(__dirname, 20),
        ]);
        const summary = await getWeeklyVoteSummary(__dirname, nominees.map((n) => n.key), null);
        const mergedPool = [];
        const seenPool = new Set();
        for (const it of [...pool.featured, ...pool.items]) {
          if (!it.key || seenPool.has(it.key)) continue;
          seenPool.add(it.key);
          mergedPool.push({
            key: it.key,
            title: it.title,
            arTitle: it.arTitle || '',
            sourceLabel: it.sourceLabel || '',
            chapterCount: it.chapterCount || 0,
            coverUrl: it.coverUrl || '',
          });
          if (mergedPool.length >= 45) break;
        }
        await sendJson(req, res, 200, {
          admin: toPublicProfile(adminObj),
          stats: { ...stats, openReportsCount: reportsSummary.openCount || 0 },
          presence,
          siteConfig,
          auditLog,
          weeklyPick: {
            weekId: summary.weekId,
            totalVotes: summary.totalVotes,
            nominees: nominees.map((n) => ({ ...n, votes: summary.counts[n.key] || 0 })),
          },
          catalogPool: mergedPool,
          runtime: {
            env: IS_VERCEL ? 'vercel' : 'node',
            uptimeSec: Math.round(process.uptime()),
            imgLruEntries: imgLru.size,
            memoryMb: Math.round((process.memoryUsage().rss || 0) / (1024 * 1024)),
          },
        });
        return;
      }

      if (reqUrl.pathname === '/api/admin/backup' && req.method === 'GET') {
        const secFetch = String(req.headers['sec-fetch-site'] || '').toLowerCase();
        if (secFetch && secFetch !== 'same-origin' && secFetch !== 'none') {
          await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
          return;
        }
        if (!checkRateLimit(`admin-backup:${adminObj.username}`, 3, 10 * 60 * 1000)) {
          await sendJson(req, res, 429, { error: 'يمكن تصدير 3 نسخ احتياطية كحد أقصى كل 10 دقائق' });
          return;
        }
        const dump = await exportAdminBackup(__dirname);
        await recordAdminAudit(__dirname, {
          adminUser: adminLabel,
          action: 'export_backup',
          target: 'database',
          detail: `${dump.counts.users} مستخدم • ${dump.counts.comments} تعليق`,
        }).catch(() => {});
        const dateTag = new Date().toISOString().slice(0, 10);
        const bodyBuf = Buffer.from(JSON.stringify(dump), 'utf8');
        await sendPayload(
          req,
          res,
          200,
          {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'private, no-store',
            'Content-Disposition': `attachment; filename="mangamotion-backup-${dateTag}.json"`,
            'X-Content-Type-Options': 'nosniff',
          },
          bodyBuf
        );
        return;
      }

      if (reqUrl.pathname === '/api/admin/users' && req.method === 'GET') {
        const q = reqUrl.searchParams.get('q') || '';
        const filter = reqUrl.searchParams.get('filter') || 'all';
        const limit = Number(reqUrl.searchParams.get('limit') || 60);
        const offset = Number(reqUrl.searchParams.get('offset') || 0);
        const data = await listAdminUsers(__dirname, { q, filter, limit, offset });
        await sendJson(req, res, 200, data);
        return;
      }

      if (reqUrl.pathname === '/api/admin/users' && req.method === 'DELETE') {
        const target = normalizeUsername(reqUrl.searchParams.get('username') || '');
        if (!target) {
          await sendJson(req, res, 400, { error: 'اسم المستخدم مطلوب' });
          return;
        }
        if (target === normalizeUsername(adminObj.username)) {
          await sendJson(req, res, 400, { error: 'لا يمكنك حذف حسابك الإداري' });
          return;
        }
        const targetObj = await getUser(__dirname, target);
        if (!targetObj) {
          await sendJson(req, res, 404, { error: 'المستخدم غير موجود' });
          return;
        }
        if (isAdminUser(targetObj)) {
          await sendJson(req, res, 400, { error: 'لا يمكن حذف حساب إداري آخر' });
          return;
        }
        const deleted = await adminDeleteUser(__dirname, target, { purgeContent: true });
        if (deleted) {
          await recordAdminAudit(__dirname, { adminUser: adminLabel, action: 'delete_user', target: `@${target}`, detail: 'حذف الحساب ومحتواه' }).catch(() => {});
        }
        await sendJson(req, res, 200, { ok: true, username: target });
        return;
      }

      if (reqUrl.pathname === '/api/admin/users/mute' && req.method === 'POST') {
        const body = await readJsonBody(req, 8 * 1024);
        const target = normalizeUsername(body.username || '');
        if (!target) {
          await sendJson(req, res, 400, { error: 'اسم المستخدم مطلوب' });
          return;
        }
        if (target === normalizeUsername(adminObj.username)) {
          await sendJson(req, res, 400, { error: 'لا يمكنك تقييد حسابك الإداري' });
          return;
        }
        const targetObj = await getUser(__dirname, target);
        if (!targetObj) {
          await sendJson(req, res, 404, { error: 'المستخدم غير موجود' });
          return;
        }
        if (isAdminUser(targetObj)) {
          await sendJson(req, res, 400, { error: 'لا يمكن تقييد حساب إداري آخر' });
          return;
        }
        const updated = await setUserMuted(__dirname, target, Boolean(body.muted), body.reason || '');
        await recordAdminAudit(__dirname, {
          adminUser: adminLabel,
          action: body.muted ? 'mute_user' : 'unmute_user',
          target: `@${target}`,
          detail: body.muted ? 'تقييد التفاعل' : 'إلغاء التقييد',
        }).catch(() => {});
        await sendJson(req, res, 200, { ok: true, user: updated });
        return;
      }

      if (reqUrl.pathname === '/api/admin/comments' && req.method === 'GET') {
        const q = reqUrl.searchParams.get('q') || '';
        const onlySpoilers = reqUrl.searchParams.get('spoiler') === '1';
        const limit = Number(reqUrl.searchParams.get('limit') || 60);
        const offset = Number(reqUrl.searchParams.get('offset') || 0);
        const data = await listAdminComments(__dirname, { q, onlySpoilers, limit, offset });
        await sendJson(req, res, 200, data);
        return;
      }

      if (reqUrl.pathname === '/api/admin/comments' && req.method === 'DELETE') {
        const id = reqUrl.searchParams.get('id') || '';
        if (!id) {
          await sendJson(req, res, 400, { error: 'معرّف التعليق مطلوب' });
          return;
        }
        const deleted = await adminDeleteComment(__dirname, id);
        if (!deleted) {
          await sendJson(req, res, 404, { error: 'التعليق غير موجود' });
          return;
        }
        await recordAdminAudit(__dirname, { adminUser: adminLabel, action: 'delete_comment', target: id, detail: 'حذف تعليق مخالف' }).catch(() => {});
        await sendJson(req, res, 200, { ok: true, id });
        return;
      }

      if (reqUrl.pathname === '/api/admin/reports' && req.method === 'GET') {
        const status = reqUrl.searchParams.get('status') || 'open';
        const limit = Number(reqUrl.searchParams.get('limit') || 60);
        const offset = Number(reqUrl.searchParams.get('offset') || 0);
        const data = await listAdminReports(__dirname, { status, limit, offset });
        await sendJson(req, res, 200, data);
        return;
      }

      if (reqUrl.pathname === '/api/admin/reports' && req.method === 'POST') {
        const body = await readJsonBody(req, 4 * 1024);
        const ok = await updateReportStatus(__dirname, body.id, body.status);
        if (!ok) {
          await sendJson(req, res, 404, { error: 'البلاغ غير موجود أو الحالة غير صالحة' });
          return;
        }
        await recordAdminAudit(__dirname, { adminUser: adminLabel, action: 'update_report', target: String(body.id || ''), detail: `الحالة -> ${body.status}` }).catch(() => {});
        await sendJson(req, res, 200, { ok: true, id: body.id, status: body.status });
        return;
      }

      if (reqUrl.pathname === '/api/admin/reports' && req.method === 'DELETE') {
        const id = reqUrl.searchParams.get('id') || '';
        const ok = await deleteReport(__dirname, id);
        if (!ok) {
          await sendJson(req, res, 404, { error: 'البلاغ غير موجود' });
          return;
        }
        await recordAdminAudit(__dirname, { adminUser: adminLabel, action: 'delete_report', target: id, detail: 'حذف البلاغ' }).catch(() => {});
        await sendJson(req, res, 200, { ok: true, id });
        return;
      }

      if (reqUrl.pathname === '/api/admin/config/announcement' && req.method === 'POST') {
        const body = await readJsonBody(req, 8 * 1024);
        const updated = await updateSiteConfig(__dirname, {
          announcement: {
            enabled: Boolean(body.enabled),
            text: String(body.text || ''),
            tone: String(body.tone || 'crimson'),
            linkUrl: String(body.linkUrl || ''),
            linkLabel: String(body.linkLabel || ''),
          },
        });
        await recordAdminAudit(__dirname, {
          adminUser: adminLabel,
          action: 'update_announcement',
          target: updated.announcement.enabled ? 'مفعّل' : 'متوقف',
          detail: updated.announcement.text.slice(0, 80),
        }).catch(() => {});
        await sendJson(req, res, 200, { ok: true, announcement: updated.announcement });
        return;
      }

      if (reqUrl.pathname === '/api/admin/config/operations' && req.method === 'POST') {
        const body = await readJsonBody(req, 8 * 1024);
        const patch = {};
        if (body.maintenance && typeof body.maintenance === 'object') {
          patch.maintenance = {
            enabled: Boolean(body.maintenance.enabled),
            message: String(body.maintenance.message || ''),
          };
        }
        if (body.features && typeof body.features === 'object') {
          patch.features = {
            showLiveVisitors: Boolean(body.features.showLiveVisitors),
            disabledSources: Array.isArray(body.features.disabledSources) ? body.features.disabledSources : [],
          };
        }
        const updated = await updateSiteConfig(__dirname, patch);
        await recordAdminAudit(__dirname, {
          adminUser: adminLabel,
          action: 'update_operations',
          target: updated.maintenance.enabled ? 'صيانة: مفعلة' : 'صيانة: متوقفة',
          detail: `مصادر معطلة: ${updated.features.disabledSources.length} • إظهار المتصلين: ${updated.features.showLiveVisitors ? 'نعم' : 'لا'}`,
        }).catch(() => {});
        await sendJson(req, res, 200, { ok: true, maintenance: updated.maintenance, features: updated.features });
        return;
      }

      if (reqUrl.pathname === '/api/admin/config/weekly-pick' && req.method === 'POST') {
        const body = await readJsonBody(req, 8 * 1024);
        if (body.action === 'reset') {
          const r = await resetWeeklyVotes(__dirname);
          await recordAdminAudit(__dirname, { adminUser: adminLabel, action: 'reset_weekly_votes', target: r.weekId, detail: `تصفير ${r.clearedCount} صوت` }).catch(() => {});
          await sendJson(req, res, 200, { ok: true, ...r });
          return;
        }
        const pool = await loadVerifiedCatalogPool();
        const validSet = new Set([...pool.featured, ...pool.items].map((it) => it.key));
        const requestedKeys = Array.isArray(body.nomineeKeys)
          ? [...new Set(body.nomineeKeys.map((k) => String(k || '').trim()).filter((k) => validSet.has(k)))].slice(0, 6)
          : [];
        if (requestedKeys.length !== 0 && requestedKeys.length < 2) {
          await sendJson(req, res, 400, { error: 'اختر عملين على الأقل (أو اترك القائمة فارغة للافتراضي)' });
          return;
        }
        const updated = await updateSiteConfig(__dirname, {
          weeklyPick: { customNomineeKeys: requestedKeys },
        });
        const nominees = await getWeeklyNominees();
        const summary = await getWeeklyVoteSummary(__dirname, nominees.map((n) => n.key), null);
        await recordAdminAudit(__dirname, { adminUser: adminLabel, action: 'update_weekly_pick', target: `${nominees.length} أعمال`, detail: 'تحديث مرشحي الأسبوع' }).catch(() => {});
        await sendJson(req, res, 200, {
          ok: true,
          weeklyPickConfig: updated.weeklyPick,
          weeklyPick: {
            weekId: summary.weekId,
            totalVotes: summary.totalVotes,
            nominees: nominees.map((n) => ({ ...n, votes: summary.counts[n.key] || 0 })),
          },
        });
        return;
      }

      if (reqUrl.pathname === '/api/admin/sources/check' && req.method === 'POST') {
        if (!checkRateLimit(`admin-src:${adminObj.username}`, 6, 60000)) {
          await sendJson(req, res, 429, { error: 'انتظر دقيقة قبل إعادة فحص كل المصادر' });
          return;
        }
        const runProbe = async (source, label, fn) => {
          const t0 = Date.now();
          let timer = null;
          try {
            const out = await Promise.race([
              fn(),
              new Promise((_, rej) => {
                timer = setTimeout(() => rej(new Error('انتهت مهلة الاتصال (6s)')), 6000);
              }),
            ]);
            const count = Array.isArray(out?.items) ? out.items.length : 0;
            return {
              source,
              label,
              ok: count > 0,
              count,
              ms: Date.now() - t0,
              sample: out?.items?.[0]?.title || '',
              error: count > 0 ? '' : 'عاد 0 نتائج',
            };
          } catch (e) {
            return {
              source,
              label,
              ok: false,
              count: 0,
              ms: Date.now() - t0,
              sample: '',
              error: String(e?.message || 'خطأ غير متوقع').slice(0, 120),
            };
          } finally {
            if (timer) clearTimeout(timer);
          }
        };
        const results = await Promise.all([
          runProbe('mangatime', 'مانجا تايم (MangaTime)', () => listMangatimeCatalog({ page: 1, limit: 6 })),
          runProbe('onma', 'مانجا أون لاين (Onma)', () => listOnmaCatalog({ page: 1 })),
          runProbe('3asq', 'مانجا العاشق (3asq)', () => list3asqCatalog({ page: 1 })),
          runProbe('azora', 'أزورا مانجا (Azora)', () => listAzoraCatalog({ page: 1 })),
          runProbe('fareeqx', 'تيم إكس (FareeqX)', () => listFareeqxCatalog({ page: 1 })),
          runProbe('xsano', 'xsano عربي', () => getXsanoArabicSeries()),
          runProbe('mangadex', 'MangaDex عربي', () => searchMangaDex('', 'ar', { offset: 0, limit: 6 })),
        ]);
        await sendJson(req, res, 200, { ok: true, checkedAt: new Date().toISOString(), results });
        return;
      }

      if (reqUrl.pathname === '/api/admin/cache/clear' && req.method === 'POST') {
        const clearedImgLru = imgLru.size;
        imgLru.clear();
        await recordAdminAudit(__dirname, { adminUser: adminLabel, action: 'clear_cache', target: `${clearedImgLru} صور`, detail: 'تفريغ كاش الصور' }).catch(() => {});
        await sendJson(req, res, 200, { ok: true, clearedImgLru });
        return;
      }

      await sendJson(req, res, 404, { error: 'مسار الإدارة غير موجود' });
      return;
    }

    if (reqUrl.pathname === '/api/catalog' && req.method === 'GET') {
      const source = (reqUrl.searchParams.get('source') || 'complete').toLowerCase();
      const q = reqUrl.searchParams.get('q') || '';
      const lang = reqUrl.searchParams.get('lang') || 'ar';
      const sort = reqUrl.searchParams.get('sort') || 'popular';
      const tag = (reqUrl.searchParams.get('tag') || '').toLowerCase();
      const format = (reqUrl.searchParams.get('format') || '').toLowerCase();
      const status = (reqUrl.searchParams.get('status') || '').toLowerCase();
      const offset = Number(reqUrl.searchParams.get('offset') || 0);
      const limit = Number(reqUrl.searchParams.get('limit') || 36);
      const page = Number(reqUrl.searchParams.get('page') || 1);
      const refresh = reqUrl.searchParams.get('refresh') === '1';

      let data;
      if (source === 'all') {
        data = await listAllSourcesCatalog({
          getXsanoArabicSeries,
          searchMangaDex,
          page,
          q,
          sort,
          lang,
          tag,
          format,
          status,
        });
      } else if (source === 'complete') {
        data = await getVerifiedCompleteCatalog({
          seriesCacheDir: SERIES_CACHE_DIR,
          bundledDataDir: DATA_DIR,
          getXsanoArabicSeries,
          getXsanoChaptersByLabel,
          searchMangaDex,
          getMangaDexChapters,
          offset,
          limit,
          q,
          tag,
          format,
          status,
          sort,
          forceRefresh: refresh,
        });
      } else if (source === 'onma') {
        data = await listOnmaCatalog({ page, q, sort, tag });
      } else if (source === 'mangatime') {
        data = await listMangatimeCatalog({ page, q, sort, tag, format, status, limit });
      } else if (source === '3asq') {
        data = await list3asqCatalog({ page, q, sort, tag });
      } else if (source === 'fareeqx') {
        data = await listFareeqxCatalog({ page, q, tag });
      } else if (source === 'azora') {
        data = await listAzoraCatalog({ page, q });
      } else if (source === 'xsano') {
        const xs = await getXsanoArabicSeries();
        const filtered = q.trim()
          ? (xs.items || []).filter((it) => `${it.title} ${it.id}`.toLowerCase().includes(q.trim().toLowerCase()))
          : xs.items || [];
        data = { source: 'xsano', total: filtered.length, hasMore: false, items: filtered };
      } else {
        data = await searchMangaDex(q, lang, { offset, limit, sort, tag, status });
        data.source = 'mangadex';
      }
      await sendJson(req, res, 200, data, {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=1800',
      });
      return;
    }

    if (reqUrl.pathname === '/api/catalog/recommend' && req.method === 'GET') {
      const genresRaw = reqUrl.searchParams.get('genres') || '';
      const genres = genresRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6);
      const length = (reqUrl.searchParams.get('length') || '').toLowerCase();
      const format = (reqUrl.searchParams.get('format') || '').toLowerCase();
      const status = (reqUrl.searchParams.get('status') || '').toLowerCase();
      const excludeRaw = reqUrl.searchParams.get('exclude') || '';
      const exclude = excludeRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40);
      const limit = Number(reqUrl.searchParams.get('limit') || 3);
      const data = await recommendVerifiedCatalog({
        bundledDataDir: DATA_DIR,
        seriesCacheDir: SERIES_CACHE_DIR,
        genres,
        length,
        format,
        status,
        exclude,
        limit,
      });
      await sendJson(req, res, 200, data, {
        'Cache-Control': 'no-store',
      });
      return;
    }

    if (reqUrl.pathname === '/api/catalog/series-info' && req.method === 'GET') {
      const source = (reqUrl.searchParams.get('source') || '').toLowerCase();
      const id = reqUrl.searchParams.get('id') || '';
      const title = reqUrl.searchParams.get('title') || '';
      if (!id && !title) {
        await sendJson(req, res, 400, { error: 'معرّف أو عنوان العمل مطلوب' });
        return;
      }
      const data = await getSeriesMetadata({
        source,
        id,
        title,
        seriesCacheDir: SERIES_CACHE_DIR,
        bundledDataDir: DATA_DIR,
      });
      await sendJson(req, res, 200, data, {
        'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
      });
      return;
    }

    if (reqUrl.pathname === '/api/catalog/chapters' && req.method === 'GET') {
      const source = (reqUrl.searchParams.get('source') || 'mangadex').toLowerCase();
      const id = reqUrl.searchParams.get('id') || '';
      const lang = reqUrl.searchParams.get('lang') || 'ar';
      const refresh = reqUrl.searchParams.get('refresh') === '1';

      let data;
      if (source === 'merged') {
        data = await getMergedChapters(id, SERIES_CACHE_DIR, DATA_DIR);
      } else if (source === 'onma') {
        data = await getOnmaChapters(id, SERIES_CACHE_DIR, { forceRefresh: refresh });
      } else if (source === 'mangatime') {
        data = await getMangatimeChapters(id, SERIES_CACHE_DIR, { forceRefresh: refresh });
      } else if (source === '3asq') {
        data = await get3asqChapters(id, SERIES_CACHE_DIR, { maxPages: 80, forceRefresh: refresh });
      } else if (source === 'fareeqx') {
        data = await getFareeqxChapters(id, SERIES_CACHE_DIR, { maxPages: 150, forceRefresh: refresh });
      } else if (source === 'azora') {
        data = await getAzoraChapters(id, SERIES_CACHE_DIR, { forceRefresh: refresh });
      } else if (source === 'xsano') {
        data = await getXsanoChaptersByLabel(id);
      } else {
        data = await getMangaDexChapters(id, lang, refresh);
      }
      await sendJson(req, res, 200, data, {
        'Cache-Control': 'public, max-age=120, s-maxage=600, stale-while-revalidate=3600',
      });
      return;
    }

    if (reqUrl.pathname === '/api/catalog/merge-chapters' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      if (!title) {
        await sendJson(req, res, 400, { error: 'عنوان المانغا مطلوب للدمج' });
        return;
      }
      const data = await mergeChaptersAcrossAllSources({
        title,
        currentItem: body.currentItem || null,
        currentChapters: Array.isArray(body.currentChapters) ? body.currentChapters : [],
        deps: {
          seriesCacheDir: SERIES_CACHE_DIR,
          getXsanoArabicSeries,
          getXsanoChaptersByLabel,
          searchMangaDex,
          getMangaDexChapters,
        },
      });
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/mangadex/search' && req.method === 'GET') {
      const q = reqUrl.searchParams.get('q') || '';
      const lang = reqUrl.searchParams.get('lang') || 'ar';
      const offset = Number(reqUrl.searchParams.get('offset') || 0);
      const limit = Number(reqUrl.searchParams.get('limit') || 36);
      const sort = reqUrl.searchParams.get('sort') || 'popular';
      const tag = reqUrl.searchParams.get('tag') || '';
      const data = await searchMangaDex(q, lang, { offset, limit, sort, tag });
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/mangadex/chapters' && req.method === 'GET') {
      const mangaId = reqUrl.searchParams.get('mangaId') || '';
      const lang = reqUrl.searchParams.get('lang') || 'ar';
      const data = await getMangaDexChapters(mangaId, lang, reqUrl.searchParams.get('refresh') === '1');
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/xsano/series' && req.method === 'GET') {
      const data = await getXsanoArabicSeries();
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/xsano/chapters' && req.method === 'GET') {
      const label = reqUrl.searchParams.get('label') || '';
      const data = await getXsanoChaptersByLabel(label);
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/extract/alternatives' && req.method === 'POST') {
      const ip = getClientIp(req);
      if (!checkRateLimit(`alt:${ip}`, 8, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات كثيرة — انتظر لحظة قبل البحث عن بدائل أخرى' });
        return;
      }
      const body = await readJsonBody(req, 8 * 1024);
      const title = String(body.title || '').trim().slice(0, 160);
      const chapterNum = Number(body.chapterNum);
      const currentUrl = String(body.currentUrl || '').trim().slice(0, 400);
      if (!title || !Number.isFinite(chapterNum)) {
        await sendJson(req, res, 400, { error: 'عنوان المانغا ورقم الفصل مطلوبان' });
        return;
      }
      const data = await findChapterAlternatives({
        title,
        chapterNum,
        currentUrl,
        deps: {
          seriesCacheDir: SERIES_CACHE_DIR,
          getXsanoArabicSeries,
          getXsanoChaptersByLabel,
          searchMangaDex,
          getMangaDexChapters,
        },
      });
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/library/check-updates' && req.method === 'POST') {
      const ip = getClientIp(req);
      if (!checkRateLimit(`upd:${ip}`, 6, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات كثيرة — انتظر لحظة قبل فحص التحديثات مجدداً' });
        return;
      }
      const body = await readJsonBody(req, 16 * 1024);
      const items = Array.isArray(body.items) ? body.items.slice(0, 10) : [];
      if (!items.length) {
        await sendJson(req, res, 200, { checkedAt: Date.now(), updates: [] });
        return;
      }
      const data = await checkLibraryChapterUpdates({
        items,
        deps: {
          seriesCacheDir: SERIES_CACHE_DIR,
          bundledDataDir: DATA_DIR,
          getXsanoArabicSeries,
          getXsanoChaptersByLabel,
          searchMangaDex,
          getMangaDexChapters,
        },
      });
      await sendJson(req, res, 200, data);
      return;
    }

    if (reqUrl.pathname === '/api/extract' && (req.method === 'GET' || req.method === 'POST')) {
      const extractIp = getClientIp(req);
      if (!checkRateLimit(`extract:${extractIp}`, 15, 60000)) {
        await sendJson(req, res, 429, { error: 'طلبات استخراج كثيرة جداً — انتظر دقيقة' });
        return;
      }
      let targetUrl = reqUrl.searchParams.get('url');
      let bypassCache = reqUrl.searchParams.get('refresh') === '1';
      let skipNav = reqUrl.searchParams.get('skipNav') === '1';
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        targetUrl = body.url || targetUrl;
        bypassCache = Boolean(body.refresh) || bypassCache;
        skipNav = Boolean(body.skipNav) || skipNav;
      }
      if (!targetUrl) {
        await sendJson(req, res, 400, { error: 'يرجى إدخال رابط الفصل' });
        return;
      }
      const data = await extractChapter(targetUrl, bypassCache, { skipNav });
      const cacheHdr = bypassCache
        ? { 'Cache-Control': 'no-store' }
        : { 'Cache-Control': 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400' };
      await sendJson(req, res, 200, data, cacheHdr);
      return;
    }

    if (reqUrl.pathname === '/api/script' && req.method === 'POST') {
      if (!isSameOriginRequest(req)) {
        await sendJson(req, res, 403, { error: 'طلب غير مصرح به' });
        return;
      }
      const { sess: scriptSess, user: scriptUserObj } = await resolveSessionUser(req);
      if (!scriptSess) {
        await sendJson(req, res, 401, { error: 'يتطلب صلاحيات الإدارة لحفظ سيناريو الإخراج' });
        return;
      }
      if (!scriptUserObj || !isAdminUser(scriptUserObj)) {
        await sendJson(req, res, 403, { error: 'غير مصرح — حفظ السيناريو متاح للإدارة فقط' });
        return;
      }
      const body = await readJsonBody(req, 256 * 1024);
      if (!body.sourceUrl || !body.script) {
        await sendJson(req, res, 400, { error: 'sourceUrl و script مطلوبان' });
        return;
      }
      const saved = await saveScriptForUrl(body.sourceUrl, body.script);
      await sendJson(req, res, 200, { ok: true, saved });
      return;
    }

    if (reqUrl.pathname === '/api/proxy' && (req.method === 'GET' || req.method === 'HEAD')) {
      await handleImageProxy(req, reqUrl, res);
      return;
    }

    if (reqUrl.pathname.startsWith('/api/audio/') && (req.method === 'GET' || req.method === 'HEAD')) {
      let decodedName = '';
      try {
        decodedName = decodeURIComponent(reqUrl.pathname.slice('/api/audio/'.length));
      } catch {
        res.writeHead(400);
        res.end('Invalid audio filename');
        return;
      }
      const safeName = path.basename(decodedName);
      if (!/^[a-zA-Z0-9._-]+$/.test(safeName)) {
        res.writeHead(400);
        res.end('Invalid audio filename');
        return;
      }
      let audioPath = path.join(PUBLIC_AUDIO_DIR, safeName);
      let stat = null;
      try {
        stat = await fs.stat(audioPath);
      } catch {
        audioPath = path.join(AUDIO_CACHE_DIR, safeName);
        stat = await fs.stat(audioPath).catch(() => null);
      }
      try {
        if (!stat || !stat.isFile()) throw new Error('Not a file');
        const etag = makeStatEtag(stat, false);
        if (isIfNoneMatch(req, etag)) {
          res.writeHead(304, {
            ETag: etag,
            'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
            'Access-Control-Allow-Origin': '*',
          });
          res.end();
          return;
        }
        const buf = await fs.readFile(audioPath);
        const ext = path.extname(safeName).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'audio/mpeg',
          'Content-Length': buf.length,
          ETag: etag,
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(req.method === 'HEAD' ? undefined : buf);
      } catch {
        await sendJson(req, res, 404, { error: 'Audio asset not found' });
      }
      return;
    }

    if (reqUrl.pathname === '/api/ai-direct' && req.method === 'POST') {
      await handleAiDirect(req, res);
      return;
    }

    await serveStatic(req, reqUrl.pathname, res);
  } catch (err) {
    const code = err?.statusCode || 500;
    console.error('[Server Error]', err);
    // Intentional HTTP errors (err.statusCode set by helpers) may surface their message;
    // unexpected 500s never leak parser/DB/filesystem internals to clients.
    const publicMessage = err?.statusCode ? err.message || 'حدث خطأ' : 'حدث خطأ داخلي في الخادم';
    if (!res.headersSent) {
      try {
        await sendJson(req, res, code, { error: publicMessage });
      } catch {
        res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: publicMessage }));
      }
    }
  }
}

const server = IS_VERCEL ? null : http.createServer(handleRequest);

function startServer(port) {
  if (!server) return;
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && !process.env.PORT) {
      console.log(`Port ${port} is busy, trying ${port + 1}...`);
      startServer(port + 1);
    } else {
      throw err;
    }
  });
  server.listen(port, HOST, () => {
    console.log(`MangaMotion Studio v2 listening on ${HOST}:${port}`);
    console.log(`  Local: http://127.0.0.1:${port}`);
    const lanIps = getLanIpv4Addresses();
    if (lanIps.length > 0 && (HOST === '0.0.0.0' || HOST === '::')) {
      for (const ip of lanIps) {
        console.log(`  LAN:   http://${ip}:${port}`);
      }
    } else if (HOST !== '127.0.0.1' && HOST !== '0.0.0.0') {
      console.log(`  URL:   http://${HOST}:${port}`);
    }

    // Warm up the verified complete-chapters Arabic landing catalog silently in background
    setTimeout(() => {
      getVerifiedCompleteCatalog({
        seriesCacheDir: SERIES_CACHE_DIR,
        bundledDataDir: DATA_DIR,
        getXsanoArabicSeries,
        getXsanoChaptersByLabel,
        searchMangaDex,
        getMangaDexChapters,
        offset: 0,
        limit: 36,
      })
        .then((r) => console.log(`  Catalog Ready: ${r.total} verified complete Arabic manga (inspected ${r.inspectedCount})`))
        .catch(() => {});
    }, 1200).unref();
  });
}

let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown || !server) return;
  shuttingDown = true;
  console.log(`\nReceived ${signal}, shutting down MangaMotion Studio gracefully...`);
  const forceTimer = setTimeout(() => {
    console.warn('Shutdown timeout reached, forcing exit.');
    process.exit(1);
  }, 5000);
  forceTimer.unref();

  server.close((err) => {
    clearTimeout(forceTimer);
    if (err) {
      console.error('Error during server close:', err);
      process.exit(1);
    }
    console.log('MangaMotion Studio stopped cleanly.');
    process.exit(0);
  });
  if (typeof server.closeIdleConnections === 'function') {
    server.closeIdleConnections();
  }
}

const IS_MAIN_MODULE = Boolean(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (!IS_VERCEL && IS_MAIN_MODULE) {
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  startServer(PORT);
}
