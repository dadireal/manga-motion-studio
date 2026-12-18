import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const HAS_KV = Boolean(KV_URL && KV_TOKEN);

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  process.env.VERCEL_PROJECT_ID ||
  'mangamotion-studio-default-signing-secret-v2';

const COOKIE_NAME = 'mm_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

// In-memory fallback cache for warm serverless invocations without KV
const memUsers = new Map();

function getLocalStorePath(baseDir) {
  if (IS_VERCEL) {
    return path.join(os.tmpdir(), 'mangamotion-users.json');
  }
  return path.join(baseDir, 'data', 'users.json');
}

export function getStorageMode() {
  if (HAS_KV) return 'cloud-kv';
  if (IS_VERCEL) return 'ephemeral-sync';
  return 'local-disk';
}

async function kvCommand(...args) {
  const res = await fetch(`${KV_URL.replace(/\/+$/, '')}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KV_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`KV HTTP ${res.status}`);
  const data = await res.json();
  return data.result;
}

async function readLocalDb(baseDir) {
  const filePath = getLocalStorePath(baseDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeLocalDb(baseDir, db) {
  const filePath = getLocalStorePath(baseDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true }).catch(() => {});
  await fs.writeFile(filePath, JSON.stringify(db, null, 2), 'utf8');
}

export function normalizeUsername(raw = '') {
  return String(raw).trim().toLowerCase();
}

export function validateUsername(raw = '') {
  const clean = String(raw).trim();
  if (clean.length < 3 || clean.length > 24) {
    return 'اسم المستخدم يجب أن يكون بين 3 و 24 حرفاً';
  }
  if (!/^[\p{L}\p{N}_.-]+$/u.test(clean)) {
    return 'اسم المستخدم يقبل الحروف والأرقام و _ و - فقط';
  }
  return null;
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const actualHex = crypto.scryptSync(String(password), salt, 32).toString('hex');
  const a = Buffer.from(actualHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(username) {
  const payload = {
    u: normalizeUsername(username),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [b64, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (!payload?.u || !payload?.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload.u;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function buildSessionCookieHeader(token, clear = false) {
  const secure = IS_VERCEL ? '; Secure' : '';
  if (clear) {
    return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function getSessionUsername(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function defaultUserData() {
  return {
    library: {}, // key -> { key, id, url, title, arTitle, coverUrl, source, sourceLabel, status, favorite, addedAt, updatedAt, lastChapterUrl, lastChapterTitle, lastChapterNum }
    history: [], // [{ seriesKey, title, coverUrl, source, chapterUrl, chapterTitle, chapterNum, panelIdx, totalPanels, readAt }]
    readChapters: {}, // chapterUrl -> ts
    prefs: {
      audioMood: 'paper_only',
      readingMode: 'auto',
      classicLayout: 'strip',
    },
    updatedAt: Date.now(),
  };
}

export function sanitizeUserData(input) {
  const base = defaultUserData();
  if (!input || typeof input !== 'object') return base;
  if (input.library && typeof input.library === 'object') {
    const entries = Object.entries(input.library).slice(0, 500);
    base.library = Object.fromEntries(entries);
  }
  if (Array.isArray(input.history)) {
    base.history = input.history.slice(0, 120);
  }
  if (input.readChapters && typeof input.readChapters === 'object') {
    const entries = Object.entries(input.readChapters).slice(-4000);
    base.readChapters = Object.fromEntries(entries);
  }
  if (input.prefs && typeof input.prefs === 'object') {
    base.prefs = { ...base.prefs, ...input.prefs };
  }
  base.updatedAt = Number(input.updatedAt) || Date.now();
  return base;
}

export async function getUser(baseDir, username) {
  const key = normalizeUsername(username);
  if (!key) return null;

  if (HAS_KV) {
    try {
      const raw = await kvCommand('GET', `mm:user:${key}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return memUsers.get(key) || null;
    }
  }

  if (memUsers.has(key)) return memUsers.get(key);
  const db = await readLocalDb(baseDir);
  if (db[key]) {
    memUsers.set(key, db[key]);
    return db[key];
  }
  return null;
}

export async function saveUser(baseDir, userObj) {
  const key = normalizeUsername(userObj.username);
  memUsers.set(key, userObj);

  if (HAS_KV) {
    await kvCommand('SET', `mm:user:${key}`, JSON.stringify(userObj));
    return;
  }

  const db = await readLocalDb(baseDir);
  db[key] = userObj;
  await writeLocalDb(baseDir, db).catch(() => {});
}

export function toPublicProfile(userObj) {
  return {
    username: userObj.username,
    displayName: userObj.displayName || userObj.username,
    avatarColor: userObj.avatarColor || '#e11d48',
    createdAt: userObj.createdAt,
    storageMode: getStorageMode(),
    data: sanitizeUserData(userObj.data),
  };
}
