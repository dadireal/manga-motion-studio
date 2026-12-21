import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const HAS_KV = Boolean(KV_URL && KV_TOKEN);
// Neon Postgres (Vercel Marketplace). Queried over Neon's HTTP SQL endpoint — no npm dependency.
const PG_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const HAS_PG = /^postgres(ql)?:\/\//i.test(PG_URL);

// Cryptographically derive session signing secret from server-only private env vars
// (NEVER rely on a public hardcoded fallback in production/Vercel!)
const PRIVATE_SECRET_PARTS = [
  process.env.SESSION_SECRET || '',
  process.env.GOOGLE_CLIENT_SECRET || '',
  process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  process.env.KV_REST_API_TOKEN || '',
].filter(Boolean);

const SESSION_SECRET = PRIVATE_SECRET_PARTS.length
  ? crypto.createHash('sha256').update(`mm-session-v3::${PRIVATE_SECRET_PARTS.join('::')}`).digest('hex')
  : (IS_VERCEL
      ? crypto.randomBytes(32).toString('hex')
      : 'mangamotion-local-dev-only-secret');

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
  if (HAS_PG) return 'postgres';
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

async function pgQuery(query, params = []) {
  const host = new URL(PG_URL).hostname;
  const res = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: {
      'Neon-Connection-String': PG_URL,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, params }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Postgres HTTP ${res.status}: ${detail.slice(0, 160)}`);
  }
  const data = await res.json();
  return data.rows || [];
}

let pgSchemaReady = null;
function ensurePgSchema() {
  if (!pgSchemaReady) {
    pgSchemaReady = (async () => {
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_users (
           username   TEXT PRIMARY KEY,
           doc        JSONB NOT NULL,
           created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
           updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
         )`
      );
      await pgQuery(
        `CREATE UNIQUE INDEX IF NOT EXISTS mm_users_google_sub_uidx
         ON mm_users ((doc->>'googleSub'))
         WHERE doc->>'googleSub' IS NOT NULL AND doc->>'googleSub' <> ''`
      ).catch(() => {});
    })().catch((err) => {
      pgSchemaReady = null; // retry on next call
      throw err;
    });
  }
  return pgSchemaReady;
}

async function pgGetUser(key) {
  await ensurePgSchema();
  const rows = await pgQuery('SELECT doc FROM mm_users WHERE username = $1', [key]);
  if (!rows.length) return null;
  const doc = rows[0].doc;
  return typeof doc === 'string' ? JSON.parse(doc) : doc;
}

async function pgSaveUser(key, userObj) {
  await ensurePgSchema();
  await pgQuery(
    `INSERT INTO mm_users (username, doc) VALUES ($1, $2::jsonb)
     ON CONFLICT (username) DO UPDATE SET doc = EXCLUDED.doc, updated_at = now()`,
    [key, JSON.stringify(userObj)]
  );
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
  return String(raw).normalize('NFKC').trim().toLowerCase();
}

export function validateUsername(raw = '') {
  const clean = String(raw || '').normalize('NFKC').trim();
  if (clean.length < 3 || clean.length > 24) {
    return 'اسم المستخدم يجب أن يكون بين 3 و 24 حرفاً';
  }
  const lower = clean.toLowerCase();
  if (lower === '__proto__' || lower === 'constructor' || lower === 'prototype') {
    return 'اسم المستخدم هذا محجوز للنظام — اختر اسماً آخر';
  }
  // Latin + Arabic scripts only: blocks Cyrillic/Greek homoglyph impersonation (e.g. "аdmin")
  if (!/^[\p{Script=Latin}\p{Script=Arabic}\p{N}\p{M}_.-]+$/u.test(clean)) {
    return 'اسم المستخدم يقبل الحروف الإنجليزية أو العربية والأرقام و _ و - فقط';
  }
  return null;
}

export async function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = await scryptAsync(String(password), salt, 32);
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string') return false;
  const sep = storedHash.indexOf(':');
  if (sep <= 0) return false;
  const salt = storedHash.slice(0, sep);
  const expectedHex = storedHash.slice(sep + 1);
  // Reject malformed/corrupt hashes before touching scrypt (prevents 500s on bad records).
  if (salt.length > 128 || !/^[0-9a-f]{64}$/i.test(expectedHex)) return false;
  let actual;
  try {
    actual = await scryptAsync(String(password), salt, 32);
  } catch {
    return false;
  }
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function createSessionToken(username, extra = {}) {
  const payload = {
    u: normalizeUsername(username),
    iat: Date.now(),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  if (extra.displayName) payload.dn = String(extra.displayName).slice(0, 40);
  if (extra.avatarUrl) payload.av = String(extra.avatarUrl).slice(0, 300);
  if (extra.avatarColor) payload.ac = String(extra.avatarColor).slice(0, 16);
  if (extra.provider) payload.pr = String(extra.provider).slice(0, 16);
  if (extra.email) payload.em = String(extra.email).trim().toLowerCase().slice(0, 120);
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

export function verifySessionPayload(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [b64, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (!payload?.u || !payload?.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function verifySessionToken(token) {
  return verifySessionPayload(token)?.u || null;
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

export function signOauthStateValue(rawValue) {
  const b64 = Buffer.from(String(rawValue || ''), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`oauth:${b64}`).digest('base64url');
  return `${b64}.${sig}`;
}

export function verifyOauthStateValue(signedToken) {
  if (!signedToken || typeof signedToken !== 'string' || !signedToken.includes('.')) return null;
  const [b64, sig] = signedToken.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`oauth:${b64}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return Buffer.from(b64, 'base64url').toString('utf8');
  } catch {
    return null;
  }
}

export function buildOauthStateCookieHeader(stateVal, clear = false, isHttps = IS_VERCEL) {
  const secure = isHttps ? '; Secure' : '';
  if (clear) {
    return `mm_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  const signed = signOauthStateValue(stateVal);
  return `mm_oauth_state=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`;
}

export function getSessionPayload(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  return verifySessionPayload(cookies[COOKIE_NAME]);
}

export function getSessionUsername(req) {
  return getSessionPayload(req)?.u || null;
}

export function defaultUserData() {
  return {
    library: {}, // key -> { key, id, url, title, arTitle, coverUrl, source, sourceLabel, status, favorite, addedAt, updatedAt, lastChapterUrl, lastChapterTitle, lastChapterNum }
    history: [], // [{ seriesKey, title, coverUrl, source, chapterUrl, chapterTitle, chapterNum, panelIdx, totalPanels, readAt }]
    readChapters: {}, // chapterUrl -> ts
    prefs: {
      audioMood: 'paper_only',
      readingMode: 'classic',
      classicLayout: 'strip',
      theme: 'dark',
    },
    updatedAt: Date.now(),
  };
}

const UNSAFE_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_PREF_KEYS = new Set(['audioMood', 'readingMode', 'classicLayout', 'theme', 'display', 'autoNextChapter']);

function isSafeMapKey(k, maxLen = 512) {
  if (typeof k !== 'string' || !k || k.length > maxLen) return false;
  if (UNSAFE_MAP_KEYS.has(k)) return false;
  if (/[\x00-\x1f\x7f]/.test(k)) return false;
  const parts = k.split(':');
  if (parts.some((p) => UNSAFE_MAP_KEYS.has(p))) return false;
  return true;
}

export function sanitizeUserData(input) {
  const base = defaultUserData();
  if (!input || typeof input !== 'object') return base;
  if (input.library && typeof input.library === 'object') {
    const entries = Object.entries(input.library)
      .filter(([k, v]) => isSafeMapKey(k, 320) && v && typeof v === 'object' && !Array.isArray(v))
      .slice(0, 500);
    base.library = Object.fromEntries(entries);
  }
  if (Array.isArray(input.history)) {
    base.history = input.history.slice(0, 120);
  }
  if (input.readChapters && typeof input.readChapters === 'object') {
    const entries = Object.entries(input.readChapters)
      .filter(([k]) => isSafeMapKey(k, 1024))
      .slice(-4000)
      .map(([k, v]) => [k, Number(v) || Date.now()]);
    base.readChapters = Object.fromEntries(entries);
  }
  if (input.prefs && typeof input.prefs === 'object') {
    const allowedThemes = new Set(['dark', 'amoled', 'sepia', 'light']);
    const allowedModes = new Set(['auto', 'interactive', 'scroll', 'classic']);
    const nextPrefs = { ...base.prefs };
    for (const [k, v] of Object.entries(input.prefs)) {
      if (!ALLOWED_PREF_KEYS.has(k)) continue;
      nextPrefs[k] = v;
    }
    nextPrefs.theme = allowedThemes.has(nextPrefs.theme) ? nextPrefs.theme : 'dark';
    if (input.prefs.seriesModes && typeof input.prefs.seriesModes === 'object') {
      const modeEntries = Object.entries(input.prefs.seriesModes)
        .filter(([k, v]) => isSafeMapKey(k, 320) && allowedModes.has(v))
        .slice(-160);
      nextPrefs.seriesModes = Object.fromEntries(modeEntries);
    }
    base.prefs = nextPrefs;
  }
  base.updatedAt = Number(input.updatedAt) || Date.now();
  return base;
}

export async function getUser(baseDir, username) {
  const key = normalizeUsername(username);
  if (!key) return null;

  if (HAS_PG) {
    const fromPg = await pgGetUser(key);
    if (fromPg) {
      memUsers.set(key, fromPg);
      return fromPg;
    }
    // One-time migration: a user still held in this instance's old temporary storage.
    const localDb = await readLocalDb(baseDir);
    const legacy = memUsers.get(key) || (Object.hasOwn(localDb, key) ? localDb[key] : null) || null;
    if (legacy) await pgSaveUser(key, legacy).catch(() => {});
    return legacy;
  }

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
  if (Object.hasOwn(db, key)) {
    memUsers.set(key, db[key]);
    return db[key];
  }
  return null;
}

export async function saveUser(baseDir, userObj, { strict = false } = {}) {
  const key = normalizeUsername(userObj.username);
  const hadPrevMem = memUsers.has(key);
  const prevMem = memUsers.get(key);
  const rollbackMem = () => {
    if (hadPrevMem) memUsers.set(key, prevMem);
    else memUsers.delete(key);
  };
  memUsers.set(key, userObj);

  if (HAS_PG) {
    try {
      await pgSaveUser(key, userObj);
    } catch (err) {
      if (strict) rollbackMem();
      throw err;
    }
    return;
  }

  if (HAS_KV) {
    try {
      await kvCommand('SET', `mm:user:${key}`, JSON.stringify(userObj));
    } catch (err) {
      if (strict) rollbackMem();
      throw err;
    }
    return;
  }

  try {
    const db = await readLocalDb(baseDir);
    db[key] = userObj;
    if (strict) await writeLocalDb(baseDir, db);
    else await writeLocalDb(baseDir, db).catch(() => {});
  } catch (err) {
    if (strict) rollbackMem();
    throw err;
  }
}

// Server-side session invalidation: bumps the account epoch so every token issued earlier is rejected.
// Idempotent: a token that is already revoked (iat < sessionEpoch) cannot bump the epoch again,
// otherwise a stale logged-out token could keep invalidating the user's newer sessions.
export async function revokeUserSessions(baseDir, username, tokenIat = null) {
  const key = normalizeUsername(username);
  if (!key) return false;
  const userObj = await getUser(baseDir, key);
  if (!userObj) return false;
  const prevEpoch = Number(userObj.sessionEpoch || 0);
  if (tokenIat !== null && prevEpoch > 0 && Number(tokenIat || 0) < prevEpoch) return true;
  const nextEpoch = Math.max(Date.now(), prevEpoch + 1);
  // strict: persistence failure must surface to the caller (logout reports 503 instead of a fake success).
  await saveUser(baseDir, { ...userObj, sessionEpoch: nextEpoch }, { strict: true });
  return true;
}

// Atomic user-data sync that NEVER overwrites admin-managed fields like `muted`
export async function updateUserDataOnly(baseDir, username, data, optionalDisplayName = '') {
  const key = normalizeUsername(username);
  if (!key) return null;
  const safeData = sanitizeUserData(data);
  const cleanName = typeof optionalDisplayName === 'string' ? optionalDisplayName.trim().slice(0, 32) : '';

  if (HAS_PG) {
    await ensurePgSchema();
    const rows = cleanName
      ? await pgQuery(
          `UPDATE mm_users
           SET doc = CASE
             WHEN COALESCE((doc->>'muted')::boolean, false) = true
               THEN jsonb_set(doc, '{data}', $2::jsonb, true)
             ELSE jsonb_set(jsonb_set(doc, '{data}', $2::jsonb, true), '{displayName}', to_jsonb($3::text), true)
           END,
           updated_at = now()
           WHERE username = $1
           RETURNING doc`,
          [key, JSON.stringify(safeData), cleanName]
        )
      : await pgQuery(
          `UPDATE mm_users
           SET doc = jsonb_set(doc, '{data}', $2::jsonb, true),
               updated_at = now()
           WHERE username = $1
           RETURNING doc`,
          [key, JSON.stringify(safeData)]
        );
    const updated = rows[0]?.doc || null;
    if (updated) memUsers.set(key, updated);
    return updated;
  }

  const existing = await getUser(baseDir, key);
  if (!existing) return null;
  const next = { ...existing, data: safeData };
  if (!existing.muted && cleanName) next.displayName = cleanName;
  await saveUser(baseDir, next);
  return next;
}

export async function findUserByGoogleSub(baseDir, rawSub) {
  const sub = String(rawSub || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (!sub) return null;

  if (HAS_PG) {
    await ensurePgSchema();
    const rows = await pgQuery(
      `SELECT doc FROM mm_users
       WHERE doc->>'googleSub' = $1
          OR (username = $2 AND COALESCE(doc->>'provider', 'local') = 'google')
       LIMIT 1`,
      [sub, normalizeUsername(`g_${sub}`)]
    );
    const found = rows[0]?.doc || null;
    if (found) memUsers.set(normalizeUsername(found.username), found);
    return found;
  }

  if (HAS_KV) {
    try {
      const mappedUsername = await kvCommand('GET', `mm:gsub:${sub}`);
      if (mappedUsername) {
        const mappedUser = await getUser(baseDir, mappedUsername);
        if (mappedUser && mappedUser.googleSub === sub) return mappedUser;
      }
    } catch {}
  }

  // Check in-memory cache
  for (const u of memUsers.values()) {
    if (u && u.googleSub === sub) return u;
  }
  const direct = await getUser(baseDir, `g_${sub}`);
  if (direct && (direct.provider === 'google' || direct.googleSub === sub)) return direct;

  if (!HAS_KV) {
    const db = await readLocalDb(baseDir);
    for (const u of Object.values(db)) {
      if (u && u.googleSub === sub) {
        memUsers.set(normalizeUsername(u.username), u);
        return u;
      }
    }
  }
  return null;
}

export async function linkGoogleToLocalUser(baseDir, username, profile) {
  const key = normalizeUsername(username);
  const sub = String(profile?.sub || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (!key || !sub) {
    const err = new Error('بيانات الربط غير صالحة');
    err.code = 'google_failed';
    throw err;
  }
  const emailVerified = profile.email_verified === true;
  const email = emailVerified ? String(profile.email || '').trim().slice(0, 120) : '';
  if (!emailVerified || !email) {
    const err = new Error('حساب Google لا يحتوي على بريد إلكتروني موثّق');
    err.code = 'google_email_unverified';
    throw err;
  }
  const avatarUrl = typeof profile.picture === 'string' && /^https:\/\//i.test(profile.picture)
    ? profile.picture.slice(0, 300)
    : '';

  const userObj = await getUser(baseDir, key);
  if (!userObj) {
    const err = new Error('الحساب المحلي غير موجود');
    err.code = 'link_session_mismatch';
    throw err;
  }
  if (userObj.googleSub) {
    const err = new Error('هذا الحساب مرتبط بالفعل بحساب Google');
    err.code = 'already_linked';
    throw err;
  }

  // Prevent hijacking or colliding with another account that already owns this Google identity
  const existingOwner = await findUserByGoogleSub(baseDir, sub);
  if (existingOwner && normalizeUsername(existingOwner.username) !== key) {
    const err = new Error('حساب Google هذا مرتبط بالفعل بحساب آخر على المنصة');
    err.code = 'google_already_linked';
    throw err;
  }

  const patch = {
    googleSub: sub,
    googleLinked: true,
    email,
    emailVerified: true,
    googleLinkedAt: new Date().toISOString(),
  };
  if (!userObj.avatarUrl && avatarUrl) {
    patch.avatarUrl = avatarUrl;
  }

  if (HAS_PG) {
    await ensurePgSchema();
    try {
      // Atomic partial JSONB merge: preserves concurrent library/history updates AND enforces unique googleSub index!
      const rows = await pgQuery(
        `UPDATE mm_users
         SET doc = doc || $2::jsonb,
             updated_at = now()
         WHERE username = $1
           AND COALESCE(doc->>'googleSub', '') = ''
         RETURNING doc`,
        [key, JSON.stringify(patch)]
      );
      if (!rows.length) {
        const err = new Error('هذا الحساب مرتبط بالفعل بحساب Google');
        err.code = 'already_linked';
        throw err;
      }
      const updated = rows[0].doc;
      memUsers.set(key, updated);
      return updated;
    } catch (pgErr) {
      if (/duplicate key|unique|mm_users_google_sub_uidx|23505/i.test(String(pgErr?.message || ''))) {
        const err = new Error('حساب Google هذا مرتبط بالفعل بحساب آخر على المنصة');
        err.code = 'google_already_linked';
        throw err;
      }
      throw pgErr;
    }
  }

  if (HAS_KV) {
    const claimed = await kvCommand('SET', `mm:gsub:${sub}`, key, 'NX').catch(() => null);
    if (!claimed) {
      const err = new Error('حساب Google هذا مرتبط بالفعل بحساب آخر على المنصة');
      err.code = 'google_already_linked';
      throw err;
    }
  }

  // Local / KV fallback: re-read latest user doc before saving so concurrent library edits are never lost
  const freshUser = (await getUser(baseDir, key)) || userObj;
  Object.assign(freshUser, patch);
  await saveUser(baseDir, freshUser);
  return freshUser;
}

export async function unlinkGoogleFromLocalUser(baseDir, username) {
  const key = normalizeUsername(username);
  if (!key) return null;
  const userObj = await getUser(baseDir, key);
  if (!userObj) return null;
  if (!userObj.passwordHash || userObj.provider === 'google') {
    const err = new Error('لا يمكن فك ربط Google من حساب لا يملك كلمة مرور محلية');
    err.statusCode = 400;
    throw err;
  }
  const prevSub = userObj.googleSub || '';
  const clearAvatar = typeof userObj.avatarUrl === 'string' && /googleusercontent\.com/i.test(userObj.avatarUrl);
  const patch = {
    googleLinked: false,
    email: '',
    emailVerified: false,
    ...(clearAvatar ? { avatarUrl: '' } : {}),
  };

  if (HAS_PG) {
    await ensurePgSchema();
    const rows = await pgQuery(
      `UPDATE mm_users
       SET doc = (doc - 'googleSub' - 'googleLinkedAt') || $2::jsonb,
           updated_at = now()
       WHERE username = $1
       RETURNING doc`,
      [key, JSON.stringify(patch)]
    );
    const updated = rows[0]?.doc || null;
    if (updated) memUsers.set(key, updated);
    return updated;
  }

  if (HAS_KV && prevSub) {
    await kvCommand('DEL', `mm:gsub:${prevSub}`).catch(() => {});
  }

  const freshUser = (await getUser(baseDir, key)) || userObj;
  delete freshUser.googleSub;
  delete freshUser.googleLinkedAt;
  Object.assign(freshUser, patch);
  await saveUser(baseDir, freshUser);
  return freshUser;
}

export async function findOrCreateGoogleUser(baseDir, profile) {
  const sub = String(profile?.sub || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (!sub) throw new Error('Invalid Google profile sub');
  const emailVerified = profile.email_verified === true;
  const email = emailVerified ? String(profile.email || '').trim().slice(0, 120) : '';
  const displayName = String(profile.name || (email ? email.split('@')[0] : 'قارئ Google')).trim().slice(0, 40);
  const avatarUrl = typeof profile.picture === 'string' && /^https:\/\//i.test(profile.picture)
    ? profile.picture.slice(0, 300)
    : '';

  // 1. Check if ANY existing account (linked local OR native Google) already owns this Google sub!
  const existing = await findUserByGoogleSub(baseDir, sub);
  if (existing) {
    const patch = { googleSub: sub, googleLinked: true };
    if (existing.provider === 'google') {
      if (displayName) patch.displayName = displayName;
      if (avatarUrl) patch.avatarUrl = avatarUrl;
    } else if (!existing.avatarUrl && avatarUrl) {
      patch.avatarUrl = avatarUrl;
    }
    if (emailVerified && email) {
      patch.email = email;
      patch.emailVerified = true;
    } else if (profile.email_verified === false) {
      patch.emailVerified = false;
    }

    if (HAS_PG) {
      await ensurePgSchema();
      const rows = await pgQuery(
        `UPDATE mm_users SET doc = doc || $2::jsonb, updated_at = now() WHERE username = $1 RETURNING doc`,
        [normalizeUsername(existing.username), JSON.stringify(patch)]
      );
      const updated = rows[0]?.doc || { ...existing, ...patch };
      memUsers.set(normalizeUsername(updated.username), updated);
      return updated;
    }

    Object.assign(existing, patch);
    await saveUser(baseDir, existing);
    if (HAS_KV) await kvCommand('SET', `mm:gsub:${sub}`, normalizeUsername(existing.username)).catch(() => {});
    return existing;
  }

  const key = normalizeUsername(`g_${sub}`);
  const palette = ['#e11d48', '#f59e0b', '#10b981', '#6366f1', '#0ea5e9'];
  const avatarColor = palette[sub.charCodeAt(0) % palette.length];
  const userObj = {
    username: key,
    displayName,
    email,
    emailVerified,
    avatarUrl,
    avatarColor,
    provider: 'google',
    googleLinked: true,
    googleSub: sub,
    createdAt: new Date().toISOString(),
    data: defaultUserData(),
  };
  await saveUser(baseDir, userObj);
  if (HAS_KV) await kvCommand('SET', `mm:gsub:${sub}`, key).catch(() => {});
  return userObj;
}

export function isAdminUser(userObj) {
  if (!userObj || typeof userObj !== 'object') return false;
  const adminEmails = String(process.env.ADMIN_EMAILS || 'dadireal@gmail.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const adminUsernames = String(process.env.ADMIN_USERNAMES || '')
    .split(',')
    .map((s) => normalizeUsername(s))
    .filter(Boolean);

  // Only trust verified Google OAuth email for email-based admin checks
  const email = String(userObj.email || '').trim().toLowerCase();
  if (userObj.provider === 'google' && userObj.emailVerified !== false && email && adminEmails.includes(email)) {
    return true;
  }
  const uname = normalizeUsername(userObj.username || '');
  if (uname && adminUsernames.includes(uname)) {
    return true;
  }
  return false;
}

export function toPublicProfile(userObj) {
  return {
    username: userObj.username,
    displayName: userObj.displayName || userObj.username,
    email: userObj.email || '',
    avatarUrl: userObj.avatarUrl || '',
    avatarColor: userObj.avatarColor || '#e11d48',
    provider: userObj.provider || 'local',
    googleLinked: Boolean(userObj.googleSub || userObj.googleLinked || userObj.provider === 'google'),
    hasPassword: Boolean(userObj.passwordHash),
    muted: Boolean(userObj.muted),
    isAdmin: isAdminUser(userObj),
    createdAt: userObj.createdAt,
    storageMode: getStorageMode(),
    data: sanitizeUserData(userObj.data),
  };
}

// ===================== COMMUNITY STORAGE (NEON POSTGRES + LOCAL DISK FALLBACK) =====================

let pgCommunitySchemaReady = null;
function ensurePgCommunitySchema() {
  if (!pgCommunitySchemaReady) {
    pgCommunitySchemaReady = (async () => {
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_ratings (
           series_key TEXT NOT NULL,
           username   TEXT NOT NULL,
           score      SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
           updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
           PRIMARY KEY (series_key, username)
         )`
      );
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_comments (
           id           TEXT PRIMARY KEY,
           target_type  TEXT NOT NULL,
           target_key   TEXT NOT NULL,
           username     TEXT NOT NULL,
           display_name TEXT NOT NULL,
           avatar_color TEXT NOT NULL,
           body         TEXT NOT NULL,
           has_spoiler  BOOLEAN NOT NULL DEFAULT false,
           created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
         )`
      );
      await pgQuery(
        `CREATE INDEX IF NOT EXISTS idx_mm_comments_target ON mm_comments (target_type, target_key, created_at DESC)`
      );
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_chapter_likes (
           chapter_key TEXT NOT NULL,
           username    TEXT NOT NULL,
           created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
           PRIMARY KEY (chapter_key, username)
         )`
      );
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_weekly_votes (
           week_id    TEXT NOT NULL,
           username   TEXT NOT NULL,
           series_key TEXT NOT NULL,
           created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
           PRIMARY KEY (week_id, username)
         )`
      );
    })().catch((err) => {
      pgCommunitySchemaReady = null;
      throw err;
    });
  }
  return pgCommunitySchemaReady;
}

const FORBIDDEN_OBJ_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function sanitizeStoreKey(raw, maxLen = 240) {
  const k = String(raw || '').trim().slice(0, maxLen);
  if (!k || FORBIDDEN_OBJ_KEYS.has(k)) return '';
  return k;
}

function toNullProtoMap(obj) {
  const out = Object.create(null);
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (!FORBIDDEN_OBJ_KEYS.has(k)) out[k] = v;
    }
  }
  return out;
}

let localCommunityWriteChain = Promise.resolve();
function withLocalCommunityLock(fn) {
  const next = localCommunityWriteChain.then(fn, fn);
  localCommunityWriteChain = next.catch(() => {});
  return next;
}

function getLocalCommunityPath(baseDir) {
  if (IS_VERCEL) return path.join(os.tmpdir(), 'mangamotion-community.json');
  return path.join(baseDir, 'data', 'community.json');
}

async function readLocalCommunity(baseDir) {
  try {
    const raw = await fs.readFile(getLocalCommunityPath(baseDir), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ratings: toNullProtoMap(parsed?.ratings),
      comments: Array.isArray(parsed?.comments) ? parsed.comments : [],
      likes: toNullProtoMap(parsed?.likes),
      weeklyVotes: toNullProtoMap(parsed?.weeklyVotes),
    };
  } catch {
    return {
      ratings: Object.create(null),
      comments: [],
      likes: Object.create(null),
      weeklyVotes: Object.create(null),
    };
  }
}

async function writeLocalCommunity(baseDir, db) {
  const fp = getLocalCommunityPath(baseDir);
  await fs.mkdir(path.dirname(fp), { recursive: true });
  const tmp = `${fp}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
  await fs.rename(tmp, fp);
}

export function getCurrentWeekId() {
  const d = new Date();
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export async function getSeriesRatingSummary(baseDir, seriesKey, username = null) {
  const key = sanitizeStoreKey(seriesKey);
  if (!key) return { average: 0, count: 0, myScore: null };

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const agg = await pgQuery(
      'SELECT COALESCE(ROUND(AVG(score)::numeric, 1), 0) AS avg_score, COUNT(*)::int AS cnt FROM mm_ratings WHERE series_key = $1',
      [key]
    );
    let myScore = null;
    if (username) {
      const me = await pgQuery('SELECT score FROM mm_ratings WHERE series_key = $1 AND username = $2', [key, normalizeUsername(username)]);
      if (me.length) myScore = Number(me[0].score);
    }
    return {
      average: Number(agg[0]?.avg_score) || 0,
      count: Number(agg[0]?.cnt) || 0,
      myScore,
    };
  }

  const db = await readLocalCommunity(baseDir);
  const map = Object.hasOwn(db.ratings, key) ? toNullProtoMap(db.ratings[key]) : Object.create(null);
  const vals = Object.values(map).map(Number).filter((n) => n >= 1 && n <= 5);
  const count = vals.length;
  const average = count ? Number((vals.reduce((a, b) => a + b, 0) / count).toFixed(1)) : 0;
  const uKey = username ? sanitizeStoreKey(normalizeUsername(username), 64) : '';
  const myScore = uKey && Object.hasOwn(map, uKey) ? Number(map[uKey]) : null;
  return { average, count, myScore };
}

export async function setSeriesRating(baseDir, seriesKey, username, score) {
  const key = sanitizeStoreKey(seriesKey);
  const uKey = sanitizeStoreKey(normalizeUsername(username), 64);
  const safeScore = Math.round(Number(score));
  if (!key || !uKey || !Number.isFinite(safeScore) || safeScore < 1 || safeScore > 5) {
    throw new Error('التقييم يجب أن يكون بين 1 و 5');
  }

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    await pgQuery(
      `INSERT INTO mm_ratings (series_key, username, score) VALUES ($1, $2, $3)
       ON CONFLICT (series_key, username) DO UPDATE SET score = EXCLUDED.score, updated_at = now()`,
      [key, uKey, safeScore]
    );
    return getSeriesRatingSummary(baseDir, key, uKey);
  }

  return withLocalCommunityLock(async () => {
    const db = await readLocalCommunity(baseDir);
    const map = Object.hasOwn(db.ratings, key) ? toNullProtoMap(db.ratings[key]) : Object.create(null);
    map[uKey] = safeScore;
    db.ratings[key] = map;
    await writeLocalCommunity(baseDir, db);
    return getSeriesRatingSummary(baseDir, key, uKey);
  });
}

export async function listComments(baseDir, targetType, targetKey, viewerUsername = null, limit = 40) {
  const tType = targetType === 'chapter' ? 'chapter' : 'series';
  const tKey = String(targetKey || '').trim().slice(0, 240);
  const safeLimit = Math.min(60, Math.max(5, Number(limit) || 40));
  const viewer = viewerUsername ? normalizeUsername(viewerUsername) : '';
  if (!tKey) return { total: 0, comments: [] };

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const rows = await pgQuery(
      `SELECT id, username, display_name, avatar_color, body, has_spoiler, created_at
       FROM mm_comments
       WHERE target_type = $1 AND target_key = $2
       ORDER BY created_at DESC
       LIMIT $3`,
      [tType, tKey, safeLimit]
    );
    const cntRows = await pgQuery(
      'SELECT COUNT(*)::int AS cnt FROM mm_comments WHERE target_type = $1 AND target_key = $2',
      [tType, tKey]
    );
    return {
      total: Number(cntRows[0]?.cnt) || rows.length,
      comments: rows.map((r) => ({
        id: r.id,
        displayName: r.display_name,
        avatarColor: r.avatar_color,
        body: r.body,
        hasSpoiler: Boolean(r.has_spoiler),
        createdAt: r.created_at,
        canDelete: Boolean(viewer && normalizeUsername(r.username) === viewer),
      })),
    };
  }

  const db = await readLocalCommunity(baseDir);
  const matched = db.comments.filter((c) => c.targetType === tType && c.targetKey === tKey);
  matched.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return {
    total: matched.length,
    comments: matched.slice(0, safeLimit).map((r) => ({
      id: r.id,
      displayName: r.displayName,
      avatarColor: r.avatarColor,
      body: r.body,
      hasSpoiler: Boolean(r.hasSpoiler),
      createdAt: r.createdAt,
      canDelete: Boolean(viewer && normalizeUsername(r.username) === viewer),
    })),
  };
}

export async function addComment(baseDir, { targetType, targetKey, user, body, hasSpoiler = false }) {
  const tType = targetType === 'chapter' ? 'chapter' : 'series';
  const tKey = String(targetKey || '').trim().slice(0, 240);
  const cleanBody = String(body || '').replace(/\r\n/g, '\n').trim();
  if (!tKey) throw new Error('معرّف المحتوى غير صالح');
  if (cleanBody.length < 2 || cleanBody.length > 600) {
    throw new Error('التعليق يجب أن يكون بين حرفين و 600 حرف');
  }
  const uKey = normalizeUsername(user?.username);
  if (!uKey) throw new Error('يرجى تسجيل الدخول');
  const id = `c_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
  const displayName = String(user.displayName || user.username).trim().slice(0, 40);
  const avatarColor = String(user.avatarColor || '#e11d48').slice(0, 16);
  const spoiler = Boolean(hasSpoiler);
  const createdAt = new Date().toISOString();

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    await pgQuery(
      `INSERT INTO mm_comments (id, target_type, target_key, username, display_name, avatar_color, body, has_spoiler)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, tType, tKey, uKey, displayName, avatarColor, cleanBody, spoiler]
    );
  } else {
    await withLocalCommunityLock(async () => {
      const db = await readLocalCommunity(baseDir);
      db.comments.unshift({
        id,
        targetType: tType,
        targetKey: tKey,
        username: uKey,
        displayName,
        avatarColor,
        body: cleanBody,
        hasSpoiler: spoiler,
        createdAt,
      });
      if (db.comments.length > 5000) db.comments.length = 5000;
      await writeLocalCommunity(baseDir, db);
    });
  }

  return {
    id,
    displayName,
    avatarColor,
    body: cleanBody,
    hasSpoiler: spoiler,
    createdAt,
    canDelete: true,
  };
}

export async function deleteOwnComment(baseDir, commentId, username) {
  const cid = String(commentId || '').trim().slice(0, 80);
  const uKey = normalizeUsername(username);
  if (!cid || !uKey) return false;

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const rows = await pgQuery(
      'DELETE FROM mm_comments WHERE id = $1 AND username = $2 RETURNING id',
      [cid, uKey]
    );
    return rows.length > 0;
  }

  return withLocalCommunityLock(async () => {
    const db = await readLocalCommunity(baseDir);
    const before = db.comments.length;
    db.comments = db.comments.filter((c) => !(c.id === cid && normalizeUsername(c.username) === uKey));
    if (db.comments.length === before) return false;
    await writeLocalCommunity(baseDir, db);
    return true;
  });
}

export async function getChapterLikeStatus(baseDir, chapterKey, username = null) {
  const key = sanitizeStoreKey(chapterKey);
  const uKey = username ? sanitizeStoreKey(normalizeUsername(username), 64) : '';
  if (!key) return { count: 0, liked: false };

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const cnt = await pgQuery('SELECT COUNT(*)::int AS cnt FROM mm_chapter_likes WHERE chapter_key = $1', [key]);
    let liked = false;
    if (uKey) {
      const me = await pgQuery('SELECT 1 FROM mm_chapter_likes WHERE chapter_key = $1 AND username = $2', [key, uKey]);
      liked = me.length > 0;
    }
    return { count: Number(cnt[0]?.cnt) || 0, liked };
  }

  const db = await readLocalCommunity(baseDir);
  const set = Object.hasOwn(db.likes, key) && Array.isArray(db.likes[key]) ? db.likes[key] : [];
  return { count: set.length, liked: Boolean(uKey && set.includes(uKey)) };
}

export async function toggleChapterLike(baseDir, chapterKey, username) {
  const key = sanitizeStoreKey(chapterKey);
  const uKey = sanitizeStoreKey(normalizeUsername(username), 64);
  if (!key || !uKey) throw new Error('يرجى تسجيل الدخول');

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const del = await pgQuery(
      'DELETE FROM mm_chapter_likes WHERE chapter_key = $1 AND username = $2 RETURNING username',
      [key, uKey]
    );
    if (!del.length) {
      await pgQuery(
        'INSERT INTO mm_chapter_likes (chapter_key, username) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [key, uKey]
      );
    }
    return getChapterLikeStatus(baseDir, key, uKey);
  }

  return withLocalCommunityLock(async () => {
    const db = await readLocalCommunity(baseDir);
    const list = Object.hasOwn(db.likes, key) && Array.isArray(db.likes[key]) ? [...db.likes[key]] : [];
    const idx = list.indexOf(uKey);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(uKey);
    db.likes[key] = list;
    await writeLocalCommunity(baseDir, db);
    return { count: list.length, liked: idx < 0 };
  });
}

export async function getWeeklyVoteSummary(baseDir, allowedSeriesKeys, username = null) {
  const weekId = getCurrentWeekId();
  const uKey = username ? sanitizeStoreKey(normalizeUsername(username), 64) : '';
  const counts = Object.create(null);
  for (const k of allowedSeriesKeys) {
    if (!FORBIDDEN_OBJ_KEYS.has(k)) counts[k] = 0;
  }
  let myVote = null;

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const rows = await pgQuery(
      'SELECT series_key, COUNT(*)::int AS cnt FROM mm_weekly_votes WHERE week_id = $1 GROUP BY series_key',
      [weekId]
    );
    for (const r of rows) {
      if (Object.hasOwn(counts, r.series_key)) {
        counts[r.series_key] = Number(r.cnt) || 0;
      }
    }
    if (uKey) {
      const me = await pgQuery('SELECT series_key FROM mm_weekly_votes WHERE week_id = $1 AND username = $2', [weekId, uKey]);
      if (me.length) myVote = me[0].series_key;
    }
  } else {
    const db = await readLocalCommunity(baseDir);
    const weekMap = Object.hasOwn(db.weeklyVotes, weekId) ? toNullProtoMap(db.weeklyVotes[weekId]) : Object.create(null);
    for (const [u, sk] of Object.entries(weekMap)) {
      if (Object.hasOwn(counts, sk)) counts[sk] += 1;
      if (uKey && u === uKey) myVote = sk;
    }
  }

  const plainCounts = { ...counts };
  const totalVotes = Object.values(plainCounts).reduce((a, b) => a + b, 0);
  return { weekId, totalVotes, counts: plainCounts, myVote };
}

export async function castWeeklyVote(baseDir, allowedSeriesKeys, seriesKey, username) {
  const weekId = getCurrentWeekId();
  const uKey = sanitizeStoreKey(normalizeUsername(username), 64);
  const sk = sanitizeStoreKey(seriesKey);
  if (!uKey) throw new Error('يرجى تسجيل الدخول للتصويت');
  if (!sk || !allowedSeriesKeys.includes(sk)) throw new Error('العمل المختار غير موجود ضمن ترشيحات هذا الأسبوع');

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    await pgQuery(
      `INSERT INTO mm_weekly_votes (week_id, username, series_key) VALUES ($1, $2, $3)
       ON CONFLICT (week_id, username) DO UPDATE SET series_key = EXCLUDED.series_key, created_at = now()`,
      [weekId, uKey, sk]
    );
    return getWeeklyVoteSummary(baseDir, allowedSeriesKeys, uKey);
  }

  return withLocalCommunityLock(async () => {
    const db = await readLocalCommunity(baseDir);
    const weekMap = Object.hasOwn(db.weeklyVotes, weekId) ? toNullProtoMap(db.weeklyVotes[weekId]) : Object.create(null);
    weekMap[uKey] = sk;
    db.weeklyVotes[weekId] = weekMap;
    await writeLocalCommunity(baseDir, db);
    return getWeeklyVoteSummary(baseDir, allowedSeriesKeys, uKey);
  });
}

// ===================== ADMIN & SITE CONFIG STORAGE (NEON POSTGRES + LOCAL ATOMIC FALLBACK) =====================

let pgSiteConfigReady = null;
function ensurePgSiteConfigSchema() {
  if (!pgSiteConfigReady) {
    pgSiteConfigReady = pgQuery(
      `CREATE TABLE IF NOT EXISTS mm_site_config (
         config_key TEXT PRIMARY KEY,
         value      JSONB NOT NULL,
         updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`
    ).catch((err) => {
      pgSiteConfigReady = null;
      throw err;
    });
  }
  return pgSiteConfigReady;
}

function getLocalSiteConfigPath(baseDir) {
  return IS_VERCEL
    ? path.join('/tmp', 'mangamotion_site_config.json')
    : path.join(baseDir, '.cache', 'site_config.json');
}

let localSiteConfigQueue = Promise.resolve();
function withLocalSiteConfigLock(fn) {
  const run = localSiteConfigQueue.then(fn, fn);
  localSiteConfigQueue = run.catch(() => {});
  return run;
}

const KNOWN_SOURCE_KEYS = ['mangatime', 'onma', '3asq', 'azora', 'fareeqx', 'xsano', 'mangadex'];

export function defaultSiteConfig() {
  return {
    announcement: {
      enabled: false,
      text: '',
      tone: 'crimson',
      linkUrl: '',
      linkLabel: '',
      updatedAt: null,
    },
    weeklyPick: {
      customNomineeKeys: [],
      updatedAt: null,
    },
    maintenance: {
      enabled: false,
      message: 'الموقع قيد تحديث سريع لتحسين الأداء — سنعود خلال دقائق.',
      updatedAt: null,
    },
    features: {
      showLiveVisitors: false,
      disabledSources: [],
      updatedAt: null,
    },
  };
}

function sanitizeSafeLinkUrl(raw = '') {
  const s = String(raw || '').trim().slice(0, 320);
  if (!s || /[\x00-\x1f\\]/.test(s)) return '';
  if (s.startsWith('/')) {
    if (s.startsWith('//')) return '';
    try {
      const u = new URL(s, 'https://x.invalid');
      if (u.origin === 'https://x.invalid') return `${u.pathname}${u.search}${u.hash}`;
    } catch {}
    return '';
  }
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {}
  return '';
}

function sanitizeSiteConfig(raw = {}) {
  const ann = raw?.announcement && typeof raw.announcement === 'object' ? raw.announcement : {};
  const allowedTones = ['crimson', 'info', 'amber', 'emerald'];
  const tone = allowedTones.includes(ann.tone) ? ann.tone : 'crimson';
  const wp = raw?.weeklyPick && typeof raw.weeklyPick === 'object' ? raw.weeklyPick : {};
  const customKeys = Array.isArray(wp.customNomineeKeys)
    ? [...new Set(wp.customNomineeKeys.map((k) => sanitizeStoreKey(k)).filter(Boolean))].slice(0, 6)
    : [];
  const maint = raw?.maintenance && typeof raw.maintenance === 'object' ? raw.maintenance : {};
  const feat = raw?.features && typeof raw.features === 'object' ? raw.features : {};
  const disabledSources = Array.isArray(feat.disabledSources)
    ? [...new Set(feat.disabledSources.map((s) => String(s || '').trim().toLowerCase()).filter((s) => KNOWN_SOURCE_KEYS.includes(s)))]
    : [];

  return {
    announcement: {
      enabled: Boolean(ann.enabled) && Boolean(String(ann.text || '').trim()),
      text: String(ann.text || '').trim().slice(0, 220),
      tone,
      linkUrl: sanitizeSafeLinkUrl(ann.linkUrl),
      linkLabel: String(ann.linkLabel || '').trim().slice(0, 36),
      updatedAt: ann.updatedAt || null,
    },
    weeklyPick: {
      customNomineeKeys: customKeys,
      updatedAt: wp.updatedAt || null,
    },
    maintenance: {
      enabled: Boolean(maint.enabled),
      message: String(maint.message || 'الموقع قيد تحديث سريع لتحسين الأداء — سنعود خلال دقائق.').trim().slice(0, 220),
      updatedAt: maint.updatedAt || null,
    },
    features: {
      showLiveVisitors: Boolean(feat.showLiveVisitors),
      disabledSources,
      updatedAt: feat.updatedAt || null,
    },
  };
}

export async function getSiteConfig(baseDir) {
  if (HAS_PG) {
    await ensurePgSiteConfigSchema();
    const rows = await pgQuery('SELECT value FROM mm_site_config WHERE config_key = $1', ['main']);
    if (!rows.length) return defaultSiteConfig();
    const val = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
    return sanitizeSiteConfig(val);
  }
  try {
    const parsed = JSON.parse(await fs.readFile(getLocalSiteConfigPath(baseDir), 'utf8'));
    return sanitizeSiteConfig(parsed);
  } catch {
    return defaultSiteConfig();
  }
}

export async function updateSiteConfig(baseDir, patch = {}) {
  const mergePatch = (current) => {
    const now = new Date().toISOString();
    return sanitizeSiteConfig({
      announcement: patch.announcement ? { ...current.announcement, ...patch.announcement, updatedAt: now } : current.announcement,
      weeklyPick: patch.weeklyPick ? { ...current.weeklyPick, ...patch.weeklyPick, updatedAt: now } : current.weeklyPick,
      maintenance: patch.maintenance ? { ...current.maintenance, ...patch.maintenance, updatedAt: now } : current.maintenance,
      features: patch.features ? { ...current.features, ...patch.features, updatedAt: now } : current.features,
    });
  };

  if (HAS_PG) {
    await ensurePgSiteConfigSchema();
    const current = await getSiteConfig(baseDir);
    const merged = mergePatch(current);
    await pgQuery(
      `INSERT INTO mm_site_config (config_key, value) VALUES ($1, $2::jsonb)
       ON CONFLICT (config_key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      ['main', JSON.stringify(merged)]
    );
    return merged;
  }

  return withLocalSiteConfigLock(async () => {
    const current = await getSiteConfig(baseDir);
    const merged = mergePatch(current);
    const filePath = getLocalSiteConfigPath(baseDir);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(merged, null, 2), 'utf8');
    await fs.rename(tmpPath, filePath);
    return merged;
  });
}

function summarizeUserForAdmin(u, createdAt = null, updatedAt = null) {
  const data = sanitizeUserData(u?.data);
  const libEntries = Object.values(data.library || {});
  const readCount = Object.keys(data.readChapters || {}).length;
  return {
    username: String(u?.username || ''),
    displayName: String(u?.displayName || u?.username || ''),
    email: String(u?.email || ''),
    avatarUrl: String(u?.avatarUrl || ''),
    avatarColor: String(u?.avatarColor || '#e11d48'),
    provider: String(u?.provider || 'local'),
    muted: Boolean(u?.muted),
    mutedReason: String(u?.mutedReason || '').slice(0, 120),
    isAdmin: isAdminUser(u),
    libraryCount: libEntries.length,
    readChaptersCount: readCount,
    historyCount: (data.history || []).length,
    streakDays: Number(data.stats?.streakDays) || 0,
    createdAt: u?.createdAt || createdAt || null,
    updatedAt: updatedAt || null,
  };
}

export async function getAdminOverviewStats(baseDir) {
  const weekId = getCurrentWeekId();
  if (HAS_PG) {
    await ensurePgSchema();
    await ensurePgCommunitySchema();
    const [uRows, cRows, rRows, lRows, wRows] = await Promise.all([
      pgQuery('SELECT doc, created_at, updated_at FROM mm_users ORDER BY created_at DESC LIMIT 1000'),
      pgQuery('SELECT COUNT(*)::int AS cnt FROM mm_comments'),
      pgQuery('SELECT COUNT(*)::int AS cnt FROM mm_ratings'),
      pgQuery('SELECT COUNT(*)::int AS cnt FROM mm_chapter_likes'),
      pgQuery('SELECT COUNT(*)::int AS cnt FROM mm_weekly_votes WHERE week_id = $1', [weekId]),
    ]);
    let googleUsers = 0;
    let mutedUsers = 0;
    let totalChaptersRead = 0;
    let totalLibraryEntries = 0;
    for (const row of uRows) {
      const doc = typeof row.doc === 'string' ? JSON.parse(row.doc) : row.doc;
      if (doc?.provider === 'google') googleUsers += 1;
      if (doc?.muted) mutedUsers += 1;
      totalChaptersRead += Object.keys(doc?.data?.readChapters || {}).length;
      totalLibraryEntries += Object.keys(doc?.data?.library || {}).length;
    }
    return {
      storageMode: getStorageMode(),
      weekId,
      usersCount: uRows.length,
      googleUsersCount: googleUsers,
      mutedUsersCount: mutedUsers,
      commentsCount: Number(cRows[0]?.cnt) || 0,
      ratingsCount: Number(rRows[0]?.cnt) || 0,
      likesCount: Number(lRows[0]?.cnt) || 0,
      weeklyVotesCount: Number(wRows[0]?.cnt) || 0,
      totalChaptersRead,
      totalLibraryEntries,
    };
  }

  const [usersDb, commDb] = await Promise.all([readLocalDb(baseDir), readLocalCommunity(baseDir)]);
  const allUsers = Object.values(usersDb || {});
  let googleUsers = 0;
  let mutedUsers = 0;
  let totalChaptersRead = 0;
  let totalLibraryEntries = 0;
  for (const doc of allUsers) {
    if (doc?.provider === 'google') googleUsers += 1;
    if (doc?.muted) mutedUsers += 1;
    totalChaptersRead += Object.keys(doc?.data?.readChapters || {}).length;
    totalLibraryEntries += Object.keys(doc?.data?.library || {}).length;
  }
  const ratingsCount = Object.values(commDb.ratings || {}).reduce((acc, m) => acc + Object.keys(m || {}).length, 0);
  const likesCount = Object.values(commDb.likes || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
  const weekVotes = Object.hasOwn(commDb.weeklyVotes || {}, weekId) ? Object.keys(commDb.weeklyVotes[weekId] || {}).length : 0;

  return {
    storageMode: getStorageMode(),
    weekId,
    usersCount: allUsers.length,
    googleUsersCount: googleUsers,
    mutedUsersCount: mutedUsers,
    commentsCount: (commDb.comments || []).length,
    ratingsCount,
    likesCount,
    weeklyVotesCount: weekVotes,
    totalChaptersRead,
    totalLibraryEntries,
  };
}

export async function listAdminUsers(baseDir, { q = '', filter = 'all', limit = 60, offset = 0 } = {}) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 60), 150);
  const safeOffset = Math.max(0, Number(offset) || 0);
  const term = String(q || '').trim().slice(0, 100);
  const safeFilter = ['all', 'google', 'local', 'muted'].includes(filter) ? filter : 'all';

  if (HAS_PG) {
    await ensurePgSchema();
    const params = [];
    const clauses = [];
    if (safeFilter === 'google') clauses.push(`COALESCE(doc->>'provider', 'local') = 'google'`);
    else if (safeFilter === 'local') clauses.push(`COALESCE(doc->>'provider', 'local') <> 'google'`);
    else if (safeFilter === 'muted') clauses.push(`COALESCE((doc->>'muted')::boolean, false) = true`);
    if (term) {
      params.push(`%${term}%`);
      const idx = params.length;
      clauses.push(`(
        username ILIKE $${idx}
        OR COALESCE(doc->>'displayName', '') ILIKE $${idx}
        OR COALESCE(doc->>'email', '') ILIKE $${idx}
        OR COALESCE(doc->>'provider', '') ILIKE $${idx}
      )`);
    }
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countRows = await pgQuery(`SELECT COUNT(*)::int AS cnt FROM mm_users ${whereSql}`, params);
    const total = Number(countRows[0]?.cnt) || 0;
    const limIdx = params.length + 1;
    const offIdx = params.length + 2;
    const rows = await pgQuery(
      `SELECT
         username,
         doc->>'displayName' AS display_name,
         doc->>'email' AS email,
         doc->>'avatarUrl' AS avatar_url,
         doc->>'avatarColor' AS avatar_color,
         doc->>'provider' AS provider,
         COALESCE((doc->>'muted')::boolean, false) AS muted,
         doc->>'mutedReason' AS muted_reason,
         (doc->>'emailVerified') AS email_verified,
         (SELECT COUNT(*)::int FROM jsonb_object_keys(COALESCE(doc->'data'->'library', '{}'::jsonb))) AS lib_count,
         (SELECT COUNT(*)::int FROM jsonb_object_keys(COALESCE(doc->'data'->'readChapters', '{}'::jsonb))) AS read_count,
         jsonb_array_length(COALESCE(doc->'data'->'history', '[]'::jsonb)) AS hist_count,
         COALESCE((doc->'data'->'stats'->>'streakDays')::int, 0) AS streak_days,
         created_at,
         updated_at
       FROM mm_users
       ${whereSql}
       ORDER BY updated_at DESC
       LIMIT $${limIdx} OFFSET $${offIdx}`,
      [...params, safeLimit, safeOffset]
    );
    const items = rows.map((r) => {
      const probeObj = {
        username: r.username,
        email: r.email || '',
        provider: r.provider || 'local',
        emailVerified: r.email_verified === 'false' ? false : true,
      };
      return {
        username: String(r.username || ''),
        displayName: String(r.display_name || r.username || ''),
        email: String(r.email || ''),
        avatarUrl: String(r.avatar_url || ''),
        avatarColor: String(r.avatar_color || '#e11d48'),
        provider: String(r.provider || 'local'),
        muted: Boolean(r.muted),
        mutedReason: String(r.muted_reason || '').slice(0, 120),
        isAdmin: isAdminUser(probeObj),
        libraryCount: Number(r.lib_count) || 0,
        readChaptersCount: Number(r.read_count) || 0,
        historyCount: Number(r.hist_count) || 0,
        streakDays: Number(r.streak_days) || 0,
        createdAt: r.created_at || null,
        updatedAt: r.updated_at || null,
      };
    });
    return { total, items };
  }

  const db = await readLocalDb(baseDir);
  let list = Object.values(db || {})
    .map((doc) => summarizeUserForAdmin(doc))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  if (safeFilter === 'google') list = list.filter((u) => u.provider === 'google');
  else if (safeFilter === 'local') list = list.filter((u) => u.provider !== 'google');
  else if (safeFilter === 'muted') list = list.filter((u) => u.muted);
  if (term) {
    const low = term.toLowerCase();
    list = list.filter((u) =>
      `${u.username} ${u.displayName} ${u.email} ${u.provider}`.toLowerCase().includes(low)
    );
  }
  return {
    total: list.length,
    items: list.slice(safeOffset, safeOffset + safeLimit),
  };
}

export async function setUserMuted(baseDir, targetUsername, muted, reason = '') {
  const norm = normalizeUsername(targetUsername);
  if (!norm) throw new Error('اسم المستخدم مطلوب');
  const userObj = await getUser(baseDir, norm);
  if (!userObj) throw new Error('المستخدم غير موجود');
  userObj.muted = Boolean(muted);
  userObj.mutedReason = userObj.muted ? String(reason || '').trim().slice(0, 120) : '';
  await saveUser(baseDir, userObj);
  return summarizeUserForAdmin(userObj);
}

export async function listAdminComments(baseDir, { q = '', onlySpoilers = false, limit = 80, offset = 0 } = {}) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 80), 200);
  const safeOffset = Math.max(0, Number(offset) || 0);
  const term = String(q || '').trim().slice(0, 100);

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const clauses = [];
    const params = [];
    if (onlySpoilers) clauses.push('has_spoiler = true');
    if (term) {
      params.push(`%${term}%`);
      const idx = params.length;
      clauses.push(`(display_name ILIKE $${idx} OR username ILIKE $${idx} OR body ILIKE $${idx} OR target_key ILIKE $${idx})`);
    }
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countRows = await pgQuery(`SELECT COUNT(*)::int AS cnt FROM mm_comments ${whereSql}`, params);
    const total = Number(countRows[0]?.cnt) || 0;
    const limIdx = params.length + 1;
    const offIdx = params.length + 2;
    const rows = await pgQuery(
      `SELECT id, target_type, target_key, username, display_name, avatar_color, body, has_spoiler, created_at
       FROM mm_comments
       ${whereSql}
       ORDER BY created_at DESC
       LIMIT $${limIdx} OFFSET $${offIdx}`,
      [...params, safeLimit, safeOffset]
    );
    return {
      total,
      items: rows.map((r) => ({
        id: r.id,
        targetType: r.target_type,
        targetKey: r.target_key,
        username: r.username,
        displayName: r.display_name,
        avatarColor: r.avatar_color,
        body: r.body,
        hasSpoiler: Boolean(r.has_spoiler),
        createdAt: r.created_at,
      })),
    };
  }

  const db = await readLocalCommunity(baseDir);
  let items = (db.comments || []).map((c) => ({
    id: c.id,
    targetType: c.targetType,
    targetKey: c.targetKey,
    username: c.username,
    displayName: c.displayName,
    avatarColor: c.avatarColor,
    body: c.body,
    hasSpoiler: Boolean(c.hasSpoiler),
    createdAt: c.createdAt,
  }));
  if (onlySpoilers) items = items.filter((c) => c.hasSpoiler);
  if (term) {
    const low = term.toLowerCase();
    items = items.filter((c) =>
      `${c.displayName} ${c.username} ${c.body} ${c.targetKey}`.toLowerCase().includes(low)
    );
  }
  return {
    total: items.length,
    items: items.slice(safeOffset, safeOffset + safeLimit),
  };
}

export async function adminDeleteComment(baseDir, commentId) {
  const cid = String(commentId || '').trim().slice(0, 80);
  if (!cid) return false;

  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const rows = await pgQuery('DELETE FROM mm_comments WHERE id = $1 RETURNING id', [cid]);
    return rows.length > 0;
  }

  return withLocalCommunityLock(async () => {
    const db = await readLocalCommunity(baseDir);
    const before = db.comments.length;
    db.comments = db.comments.filter((c) => c.id !== cid);
    if (db.comments.length === before) return false;
    await writeLocalCommunity(baseDir, db);
    return true;
  });
}

export async function resetWeeklyVotes(baseDir) {
  const weekId = getCurrentWeekId();
  if (HAS_PG) {
    await ensurePgCommunitySchema();
    const rows = await pgQuery('DELETE FROM mm_weekly_votes WHERE week_id = $1 RETURNING username', [weekId]);
    return { weekId, clearedCount: rows.length };
  }
  return withLocalCommunityLock(async () => {
    const db = await readLocalCommunity(baseDir);
    const prev = Object.hasOwn(db.weeklyVotes, weekId) ? Object.keys(db.weeklyVotes[weekId] || {}).length : 0;
    delete db.weeklyVotes[weekId];
    await writeLocalCommunity(baseDir, db);
    return { weekId, clearedCount: prev };
  });
}

export async function adminDeleteUser(baseDir, targetUsername, { purgeContent = true } = {}) {
  const norm = normalizeUsername(targetUsername);
  if (!norm) throw new Error('اسم المستخدم مطلوب');
  memUsers.delete(norm);
  if (HAS_PG) {
    await ensurePgSchema();
    const del = await pgQuery('DELETE FROM mm_users WHERE username = $1 RETURNING username', [norm]);
    if (!del.length) return false;
    if (purgeContent) {
      await ensurePgCommunitySchema();
      await Promise.all([
        pgQuery('DELETE FROM mm_comments WHERE username = $1', [norm]),
        pgQuery('DELETE FROM mm_ratings WHERE username = $1', [norm]),
        pgQuery('DELETE FROM mm_chapter_likes WHERE username = $1', [norm]),
        pgQuery('DELETE FROM mm_weekly_votes WHERE username = $1', [norm]),
      ]).catch(() => {});
    }
    return true;
  }

  const db = await readLocalDb(baseDir);
  if (!Object.hasOwn(db, norm)) return false;
  delete db[norm];
  await writeLocalDb(baseDir, db);
  if (purgeContent) {
    await withLocalCommunityLock(async () => {
      const cdb = await readLocalCommunity(baseDir);
      cdb.comments = (cdb.comments || []).filter((c) => normalizeUsername(c.username) !== norm);
      for (const k of Object.keys(cdb.ratings || {})) {
        if (Object.hasOwn(cdb.ratings[k], norm)) delete cdb.ratings[k][norm];
      }
      for (const k of Object.keys(cdb.likes || {})) {
        if (Array.isArray(cdb.likes[k])) cdb.likes[k] = cdb.likes[k].filter((u) => u !== norm);
      }
      for (const wk of Object.keys(cdb.weeklyVotes || {})) {
        if (Object.hasOwn(cdb.weeklyVotes[wk], norm)) delete cdb.weeklyVotes[wk][norm];
      }
      await writeLocalCommunity(baseDir, cdb);
    }).catch(() => {});
  }
  return true;
}

// ===================== LIVE VISITOR PRESENCE, REPORTS & ADMIN AUDIT LOG =====================

let pgOpsSchemaReady = null;
function ensurePgOpsSchema() {
  if (!pgOpsSchemaReady) {
    pgOpsSchemaReady = (async () => {
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_presence (
           vid           TEXT PRIMARY KEY,
           last_seen     TIMESTAMPTZ NOT NULL DEFAULT now(),
           visit_day     DATE NOT NULL DEFAULT CURRENT_DATE,
           current_view  TEXT NOT NULL DEFAULT 'home',
           current_title TEXT NOT NULL DEFAULT '',
           is_signed_in  BOOLEAN NOT NULL DEFAULT false
         )`
      );
      await pgQuery('CREATE INDEX IF NOT EXISTS idx_mm_presence_seen ON mm_presence (last_seen DESC)');
      await pgQuery('CREATE INDEX IF NOT EXISTS idx_mm_presence_day ON mm_presence (visit_day)');
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_reports (
           id           TEXT PRIMARY KEY,
           target_type  TEXT NOT NULL,
           target_title TEXT NOT NULL,
           target_url   TEXT NOT NULL DEFAULT '',
           reason       TEXT NOT NULL,
           note         TEXT NOT NULL DEFAULT '',
           reporter     TEXT NOT NULL DEFAULT 'guest',
           status       TEXT NOT NULL DEFAULT 'open',
           created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
         )`
      );
      await pgQuery('CREATE INDEX IF NOT EXISTS idx_mm_reports_status ON mm_reports (status, created_at DESC)');
      await pgQuery(
        `CREATE TABLE IF NOT EXISTS mm_audit_log (
           id         TEXT PRIMARY KEY,
           admin_user TEXT NOT NULL,
           action     TEXT NOT NULL,
           target     TEXT NOT NULL DEFAULT '',
           detail     TEXT NOT NULL DEFAULT '',
           created_at TIMESTAMPTZ NOT NULL DEFAULT now()
         )`
      );
      await pgQuery('CREATE INDEX IF NOT EXISTS idx_mm_audit_created ON mm_audit_log (created_at DESC)');
    })().catch((err) => {
      pgOpsSchemaReady = null;
      throw err;
    });
  }
  return pgOpsSchemaReady;
}

function getLocalOpsPath(baseDir) {
  return IS_VERCEL
    ? path.join('/tmp', 'mangamotion_ops.json')
    : path.join(baseDir, '.cache', 'ops.json');
}

let localOpsQueue = Promise.resolve();
function withLocalOpsLock(fn) {
  const run = localOpsQueue.then(fn, fn);
  localOpsQueue = run.catch(() => {});
  return run;
}

async function readLocalOps(baseDir) {
  try {
    const parsed = JSON.parse(await fs.readFile(getLocalOpsPath(baseDir), 'utf8'));
    return {
      presence: parsed?.presence && typeof parsed.presence === 'object' ? parsed.presence : {},
      reports: Array.isArray(parsed?.reports) ? parsed.reports : [],
      audit: Array.isArray(parsed?.audit) ? parsed.audit : [],
    };
  } catch {
    return { presence: {}, reports: [], audit: [] };
  }
}

async function writeLocalOps(baseDir, ops) {
  const filePath = getLocalOpsPath(baseDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(ops, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

function sanitizeVisitorId(raw = '') {
  const clean = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return clean.length >= 8 ? clean : '';
}

let lastPresencePruneTs = 0;

export async function recordPresencePing(baseDir, { vid, view = 'home', title = '', isSignedIn = false }) {
  const safeVid = sanitizeVisitorId(vid);
  if (!safeVid) return { ok: false };
  const safeView = ['home', 'series', 'reader', 'library'].includes(view) ? view : 'home';
  const safeTitle = String(title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
  const signed = Boolean(isSignedIn);

  if (HAS_PG) {
    await ensurePgOpsSchema();
    await pgQuery(
      `INSERT INTO mm_presence (vid, last_seen, visit_day, current_view, current_title, is_signed_in)
       VALUES ($1, now(), CURRENT_DATE, $2, $3, $4)
       ON CONFLICT (vid) DO UPDATE SET
         last_seen = now(),
         visit_day = CURRENT_DATE,
         current_view = EXCLUDED.current_view,
         current_title = EXCLUDED.current_title,
         is_signed_in = EXCLUDED.is_signed_in`,
      [safeVid, safeView, safeTitle, signed]
    );
    if (Date.now() - lastPresencePruneTs > 5 * 60 * 1000 || Math.random() < 0.04) {
      lastPresencePruneTs = Date.now();
      pgQuery(`DELETE FROM mm_presence WHERE last_seen < now() - interval '8 days'`).catch(() => {});
    }
    return { ok: true };
  }

  return withLocalOpsLock(async () => {
    const ops = await readLocalOps(baseDir);
    const nowMs = Date.now();
    const todayStr = new Date().toISOString().slice(0, 10);
    if (!FORBIDDEN_OBJ_KEYS.has(safeVid)) {
      ops.presence[safeVid] = {
        lastSeenMs: nowMs,
        visitDay: todayStr,
        currentView: safeView,
        currentTitle: safeTitle,
        isSignedIn: signed,
      };
    }
    const cutoff = nowMs - 8 * 24 * 60 * 60 * 1000;
    for (const k of Object.keys(ops.presence)) {
      if ((ops.presence[k]?.lastSeenMs || 0) < cutoff) delete ops.presence[k];
    }
    await writeLocalOps(baseDir, ops);
    return { ok: true };
  });
}

export async function getLivePresenceStats(baseDir) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    days.push(d.toISOString().slice(0, 10));
  }

  if (HAS_PG) {
    await ensurePgOpsSchema();
    const [summaryRows, liveReadRows, trendRows] = await Promise.all([
      pgQuery(
        `SELECT
           COUNT(*) FILTER (WHERE last_seen > now() - interval '2 minutes')::int AS online_now,
           COUNT(*) FILTER (WHERE last_seen > now() - interval '2 minutes' AND current_view = 'reader')::int AS reading_now,
           COUNT(*) FILTER (WHERE last_seen > now() - interval '2 minutes' AND is_signed_in = true)::int AS signed_online,
           COUNT(*) FILTER (WHERE visit_day = CURRENT_DATE)::int AS today_visitors,
           COUNT(*) FILTER (WHERE last_seen > now() - interval '7 days')::int AS week_visitors
         FROM mm_presence`
      ),
      pgQuery(
        `SELECT current_title AS title, COUNT(*)::int AS cnt
         FROM mm_presence
         WHERE last_seen > now() - interval '2 minutes'
           AND current_view = 'reader'
           AND current_title <> ''
         GROUP BY current_title
         ORDER BY cnt DESC
         LIMIT 8`
      ),
      pgQuery(
        `SELECT to_char(visit_day, 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
         FROM mm_presence
         WHERE visit_day >= CURRENT_DATE - interval '6 days'
         GROUP BY visit_day
         ORDER BY visit_day ASC`
      ),
    ]);
    const s = summaryRows[0] || {};
    const trendMap = new Map(trendRows.map((r) => [String(r.day), Number(r.cnt) || 0]));
    return {
      onlineNow: Number(s.online_now) || 0,
      readingNow: Number(s.reading_now) || 0,
      signedInOnline: Number(s.signed_online) || 0,
      guestOnline: Math.max(0, (Number(s.online_now) || 0) - (Number(s.signed_online) || 0)),
      todayVisitors: Number(s.today_visitors) || 0,
      weekVisitors: Number(s.week_visitors) || 0,
      liveReadings: liveReadRows.map((r) => ({ title: String(r.title || ''), count: Number(r.cnt) || 0 })),
      dailyTrend: days.map((day) => ({ day, count: trendMap.get(day) || 0 })),
    };
  }

  const ops = await readLocalOps(baseDir);
  const nowMs = Date.now();
  const twoMinAgo = nowMs - 2 * 60 * 1000;
  const sevenDaysAgo = nowMs - 7 * 86400000;
  const todayStr = new Date().toISOString().slice(0, 10);

  let onlineNow = 0;
  let readingNow = 0;
  let signedInOnline = 0;
  let todayVisitors = 0;
  let weekVisitors = 0;
  const readingCounts = new Map();
  const trendMap = new Map();

  for (const p of Object.values(ops.presence || {})) {
    if (!p) continue;
    if (p.lastSeenMs >= twoMinAgo) {
      onlineNow += 1;
      if (p.isSignedIn) signedInOnline += 1;
      if (p.currentView === 'reader') {
        readingNow += 1;
        if (p.currentTitle) readingCounts.set(p.currentTitle, (readingCounts.get(p.currentTitle) || 0) + 1);
      }
    }
    if (p.visitDay === todayStr) todayVisitors += 1;
    if (p.lastSeenMs >= sevenDaysAgo) weekVisitors += 1;
    if (p.visitDay) trendMap.set(p.visitDay, (trendMap.get(p.visitDay) || 0) + 1);
  }

  const liveReadings = [...readingCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([title, count]) => ({ title, count }));

  return {
    onlineNow,
    readingNow,
    signedInOnline,
    guestOnline: Math.max(0, onlineNow - signedInOnline),
    todayVisitors,
    weekVisitors,
    liveReadings,
    dailyTrend: days.map((day) => ({ day, count: trendMap.get(day) || 0 })),
  };
}

export async function createContentReport(baseDir, { targetType, targetTitle, targetUrl = '', reason, note = '', reporter = 'guest' }) {
  const safeType = ['chapter', 'series', 'bug'].includes(targetType) ? targetType : 'chapter';
  const safeTitle = String(targetTitle || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);
  const safeUrl = sanitizeSafeLinkUrl(targetUrl);
  const allowedReasons = ['broken_images', 'wrong_chapter', 'missing_pages', 'bad_translation', 'offensive', 'other'];
  const safeReason = allowedReasons.includes(reason) ? reason : 'other';
  const safeNote = String(note || '').replace(/\r/g, '').trim().slice(0, 320);
  const safeReporter = String(reporter || 'guest').trim().slice(0, 64);
  if (!safeTitle) throw new Error('عنوان العمل أو الفصل مطلوب للإبلاغ');

  const id = `r_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();

  if (HAS_PG) {
    await ensurePgOpsSchema();
    await pgQuery(
      `INSERT INTO mm_reports (id, target_type, target_title, target_url, reason, note, reporter, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'open')`,
      [id, safeType, safeTitle, safeUrl, safeReason, safeNote, safeReporter]
    );
    // Keep reports table bounded (prune old entries beyond newest 600)
    if (Math.random() < 0.1) {
      pgQuery(
        `DELETE FROM mm_reports
         WHERE id NOT IN (SELECT id FROM mm_reports ORDER BY created_at DESC LIMIT 600)`
      ).catch(() => {});
    }
  } else {
    await withLocalOpsLock(async () => {
      const ops = await readLocalOps(baseDir);
      ops.reports.unshift({
        id,
        targetType: safeType,
        targetTitle: safeTitle,
        targetUrl: safeUrl,
        reason: safeReason,
        note: safeNote,
        reporter: safeReporter,
        status: 'open',
        createdAt,
      });
      if (ops.reports.length > 500) ops.reports.length = 500;
      await writeLocalOps(baseDir, ops);
    });
  }

  return { id, status: 'open', createdAt };
}

export async function listAdminReports(baseDir, { status = 'open', limit = 60, offset = 0 } = {}) {
  const safeStatus = ['all', 'open', 'resolved', 'dismissed'].includes(status) ? status : 'open';
  const safeLimit = Math.min(Math.max(1, Number(limit) || 60), 150);
  const safeOffset = Math.max(0, Number(offset) || 0);

  if (HAS_PG) {
    await ensurePgOpsSchema();
    const params = [];
    const whereSql = safeStatus === 'all' ? '' : (params.push(safeStatus), 'WHERE status = $1');
    const [countRows, openRows, rows] = await Promise.all([
      pgQuery(`SELECT COUNT(*)::int AS cnt FROM mm_reports ${whereSql}`, params),
      pgQuery(`SELECT COUNT(*)::int AS cnt FROM mm_reports WHERE status = 'open'`),
      pgQuery(
        `SELECT id, target_type, target_title, target_url, reason, note, reporter, status, created_at
         FROM mm_reports
         ${whereSql}
         ORDER BY created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, safeLimit, safeOffset]
      ),
    ]);
    return {
      total: Number(countRows[0]?.cnt) || 0,
      openCount: Number(openRows[0]?.cnt) || 0,
      items: rows.map((r) => ({
        id: r.id,
        targetType: r.target_type,
        targetTitle: r.target_title,
        targetUrl: r.target_url,
        reason: r.reason,
        note: r.note,
        reporter: r.reporter,
        status: r.status,
        createdAt: r.created_at,
      })),
    };
  }

  const ops = await readLocalOps(baseDir);
  const all = ops.reports || [];
  const openCount = all.filter((r) => r.status === 'open').length;
  const filtered = safeStatus === 'all' ? all : all.filter((r) => r.status === safeStatus);
  return {
    total: filtered.length,
    openCount,
    items: filtered.slice(safeOffset, safeOffset + safeLimit),
  };
}

export async function updateReportStatus(baseDir, reportId, status) {
  const id = String(reportId || '').trim().slice(0, 80);
  const safeStatus = ['open', 'resolved', 'dismissed'].includes(status) ? status : null;
  if (!id || !safeStatus) return false;

  if (HAS_PG) {
    await ensurePgOpsSchema();
    const rows = await pgQuery('UPDATE mm_reports SET status = $2 WHERE id = $1 RETURNING id', [id, safeStatus]);
    return rows.length > 0;
  }
  return withLocalOpsLock(async () => {
    const ops = await readLocalOps(baseDir);
    const hit = (ops.reports || []).find((r) => r.id === id);
    if (!hit) return false;
    hit.status = safeStatus;
    await writeLocalOps(baseDir, ops);
    return true;
  });
}

export async function deleteReport(baseDir, reportId) {
  const id = String(reportId || '').trim().slice(0, 80);
  if (!id) return false;
  if (HAS_PG) {
    await ensurePgOpsSchema();
    const rows = await pgQuery('DELETE FROM mm_reports WHERE id = $1 RETURNING id', [id]);
    return rows.length > 0;
  }
  return withLocalOpsLock(async () => {
    const ops = await readLocalOps(baseDir);
    const before = (ops.reports || []).length;
    ops.reports = (ops.reports || []).filter((r) => r.id !== id);
    if (ops.reports.length === before) return false;
    await writeLocalOps(baseDir, ops);
    return true;
  });
}

export async function recordAdminAudit(baseDir, { adminUser, action, target = '', detail = '' }) {
  const id = `a_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const cleanAdmin = String(adminUser || 'admin').slice(0, 64);
  const cleanAction = String(action || '').slice(0, 48);
  const cleanTarget = String(target || '').slice(0, 120);
  const cleanDetail = String(detail || '').slice(0, 180);
  const createdAt = new Date().toISOString();

  if (HAS_PG) {
    await ensurePgOpsSchema();
    await pgQuery(
      `INSERT INTO mm_audit_log (id, admin_user, action, target, detail) VALUES ($1, $2, $3, $4, $5)`,
      [id, cleanAdmin, cleanAction, cleanTarget, cleanDetail]
    );
    return;
  }
  await withLocalOpsLock(async () => {
    const ops = await readLocalOps(baseDir);
    ops.audit.unshift({ id, adminUser: cleanAdmin, action: cleanAction, target: cleanTarget, detail: cleanDetail, createdAt });
    if (ops.audit.length > 200) ops.audit.length = 200;
    await writeLocalOps(baseDir, ops);
  });
}

export async function listAdminAuditLog(baseDir, limit = 25) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 25), 100);
  if (HAS_PG) {
    await ensurePgOpsSchema();
    const rows = await pgQuery(
      `SELECT id, admin_user, action, target, detail, created_at
       FROM mm_audit_log
       ORDER BY created_at DESC
       LIMIT $1`,
      [safeLimit]
    );
    return rows.map((r) => ({
      id: r.id,
      adminUser: r.admin_user,
      action: r.action,
      target: r.target,
      detail: r.detail,
      createdAt: r.created_at,
    }));
  }
  const ops = await readLocalOps(baseDir);
  return (ops.audit || []).slice(0, safeLimit);
}

export async function exportAdminBackup(baseDir) {
  const exportedAt = new Date().toISOString();
  // Explicit allowlist: omits passwordHash/salt/tokens while preserving libraries, links & profile metadata
  const sanitizeBackupUser = (doc) => {
    if (!doc || typeof doc !== 'object') return null;
    return {
      username: doc.username || '',
      displayName: doc.displayName || '',
      email: doc.email || '',
      emailVerified: Boolean(doc.emailVerified),
      avatarUrl: doc.avatarUrl || '',
      avatarColor: doc.avatarColor || '#e11d48',
      provider: doc.provider || 'local',
      googleSub: doc.googleSub || '',
      googleLinked: Boolean(doc.googleLinked || doc.googleSub || doc.provider === 'google'),
      googleLinkedAt: doc.googleLinkedAt || '',
      muted: Boolean(doc.muted),
      mutedReason: doc.mutedReason || '',
      createdAt: doc.createdAt || '',
      data: doc.data || defaultUserData(),
    };
  };

  const siteConfig = await getSiteConfig(baseDir);
  const securityNote = 'Sensitive admin backup (contains user emails and libraries — store privately). Password hashes and secrets are intentionally excluded.';

  if (HAS_PG) {
    await Promise.all([ensurePgSchema(), ensurePgCommunitySchema(), ensurePgOpsSchema()]);
    const LIMITS = { users: 5000, ratings: 20000, comments: 10000, likes: 20000, votes: 10000, reports: 1000, audit: 500 };
    const [usersRows, ratingsRows, commentsRows, likesRows, votesRows, reportsRows, auditRows] = await Promise.all([
      pgQuery(`SELECT username, doc, created_at, updated_at FROM mm_users ORDER BY created_at DESC LIMIT ${LIMITS.users}`),
      pgQuery(`SELECT series_key, username, score, updated_at FROM mm_ratings ORDER BY updated_at DESC LIMIT ${LIMITS.ratings}`),
      pgQuery(`SELECT id, target_type, target_key, username, display_name, avatar_color, body, has_spoiler, created_at FROM mm_comments ORDER BY created_at DESC LIMIT ${LIMITS.comments}`),
      pgQuery(`SELECT chapter_key, username, created_at FROM mm_chapter_likes ORDER BY created_at DESC LIMIT ${LIMITS.likes}`),
      pgQuery(`SELECT week_id, username, series_key, updated_at FROM mm_weekly_votes ORDER BY updated_at DESC LIMIT ${LIMITS.votes}`),
      pgQuery(`SELECT id, target_type, target_title, target_url, reason, note, reporter, status, created_at FROM mm_reports ORDER BY created_at DESC LIMIT ${LIMITS.reports}`),
      pgQuery(`SELECT id, admin_user, action, target, detail, created_at FROM mm_audit_log ORDER BY created_at DESC LIMIT ${LIMITS.audit}`),
    ]);

    const users = usersRows.map((r) => ({
      username: r.username,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      doc: sanitizeBackupUser(typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc),
    }));

    const truncated =
      usersRows.length >= LIMITS.users ||
      ratingsRows.length >= LIMITS.ratings ||
      commentsRows.length >= LIMITS.comments ||
      likesRows.length >= LIMITS.likes ||
      votesRows.length >= LIMITS.votes ||
      reportsRows.length >= LIMITS.reports ||
      auditRows.length >= LIMITS.audit;

    return {
      schemaVersion: 1,
      exportedAt,
      storageMode: getStorageMode(),
      securityNote,
      truncated,
      counts: {
        users: users.length,
        ratings: ratingsRows.length,
        comments: commentsRows.length,
        chapterLikes: likesRows.length,
        weeklyVotes: votesRows.length,
        reports: reportsRows.length,
        auditLog: auditRows.length,
      },
      siteConfig,
      users,
      ratings: ratingsRows,
      comments: commentsRows,
      chapterLikes: likesRows,
      weeklyVotes: votesRows,
      reports: reportsRows,
      auditLog: auditRows,
    };
  }

  const [localUsers, localComm, localOps] = await Promise.all([
    readLocalDb(baseDir),
    readLocalCommunity(baseDir),
    readLocalOps(baseDir),
  ]);
  const users = Object.entries(localUsers || {}).map(([username, doc]) => ({
    username,
    doc: sanitizeBackupUser(doc),
  }));
  const comments = Array.isArray(localComm?.comments) ? localComm.comments : [];
  const reports = Array.isArray(localOps?.reports) ? localOps.reports : [];
  const auditLog = Array.isArray(localOps?.audit) ? localOps.audit : [];

  return {
    schemaVersion: 1,
    exportedAt,
    storageMode: getStorageMode(),
    securityNote,
    truncated: false,
    counts: {
      users: users.length,
      ratings: Object.keys(localComm?.ratings || {}).length,
      comments: comments.length,
      chapterLikes: Object.keys(localComm?.likes || {}).length,
      weeklyVotes: Object.keys(localComm?.weeklyVotes || {}).length,
      reports: reports.length,
      auditLog: auditLog.length,
    },
    siteConfig,
    users,
    ratings: localComm?.ratings || {},
    comments,
    chapterLikes: localComm?.likes || {},
    weeklyVotes: localComm?.weeklyVotes || {},
    reports,
    auditLog,
  };
}
