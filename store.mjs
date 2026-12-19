import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const HAS_KV = Boolean(KV_URL && KV_TOKEN);
// Neon Postgres (Vercel Marketplace). Queried over Neon's HTTP SQL endpoint — no npm dependency.
const PG_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const HAS_PG = /^postgres(ql)?:\/\//i.test(PG_URL);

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
    pgSchemaReady = pgQuery(
      `CREATE TABLE IF NOT EXISTS mm_users (
         username   TEXT PRIMARY KEY,
         doc        JSONB NOT NULL,
         created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
         updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`
    ).catch((err) => {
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

export function createSessionToken(username, extra = {}) {
  const payload = {
    u: normalizeUsername(username),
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

export function buildOauthStateCookieHeader(stateVal, clear = false, isHttps = IS_VERCEL) {
  const secure = isHttps ? '; Secure' : '';
  if (clear) {
    return `mm_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  return `mm_oauth_state=${encodeURIComponent(stateVal)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`;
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
      readingMode: 'auto',
      classicLayout: 'strip',
      theme: 'dark',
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
    const allowedThemes = new Set(['dark', 'amoled', 'sepia', 'light']);
    const nextPrefs = { ...base.prefs, ...input.prefs };
    nextPrefs.theme = allowedThemes.has(nextPrefs.theme) ? nextPrefs.theme : 'dark';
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
    const legacy = memUsers.get(key) || (await readLocalDb(baseDir))[key] || null;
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
  if (db[key]) {
    memUsers.set(key, db[key]);
    return db[key];
  }
  return null;
}

export async function saveUser(baseDir, userObj) {
  const key = normalizeUsername(userObj.username);
  memUsers.set(key, userObj);

  if (HAS_PG) {
    await pgSaveUser(key, userObj);
    return;
  }

  if (HAS_KV) {
    await kvCommand('SET', `mm:user:${key}`, JSON.stringify(userObj));
    return;
  }

  const db = await readLocalDb(baseDir);
  db[key] = userObj;
  await writeLocalDb(baseDir, db).catch(() => {});
}

export async function findOrCreateGoogleUser(baseDir, profile) {
  const sub = String(profile?.sub || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (!sub) throw new Error('Invalid Google profile sub');
  const key = normalizeUsername(`g_${sub}`);
  const existing = await getUser(baseDir, key);
  const emailVerified = profile.email_verified === true;
  const email = emailVerified ? String(profile.email || '').trim().slice(0, 120) : '';
  const displayName = String(profile.name || (email ? email.split('@')[0] : 'قارئ Google')).trim().slice(0, 40);
  const avatarUrl = typeof profile.picture === 'string' && /^https:\/\//i.test(profile.picture)
    ? profile.picture.slice(0, 300)
    : '';

  if (existing) {
    existing.displayName = displayName || existing.displayName;
    if (emailVerified && email) {
      existing.email = email;
      existing.emailVerified = true;
    } else if (profile.email_verified === false) {
      existing.emailVerified = false;
    }
    if (avatarUrl) existing.avatarUrl = avatarUrl;
    existing.provider = 'google';
    await saveUser(baseDir, existing);
    return existing;
  }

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
    googleSub: sub,
    createdAt: new Date().toISOString(),
    data: defaultUserData(),
  };
  await saveUser(baseDir, userObj);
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
  const base = defaultSiteConfig();
  const ann = raw?.announcement && typeof raw.announcement === 'object' ? raw.announcement : {};
  const allowedTones = ['crimson', 'info', 'amber', 'emerald'];
  const tone = allowedTones.includes(ann.tone) ? ann.tone : 'crimson';
  const wp = raw?.weeklyPick && typeof raw.weeklyPick === 'object' ? raw.weeklyPick : {};
  const customKeys = Array.isArray(wp.customNomineeKeys)
    ? [...new Set(wp.customNomineeKeys.map((k) => sanitizeStoreKey(k)).filter(Boolean))].slice(0, 6)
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
  if (HAS_PG) {
    await ensurePgSiteConfigSchema();
    const current = await getSiteConfig(baseDir);
    const merged = sanitizeSiteConfig({
      announcement: patch.announcement ? { ...current.announcement, ...patch.announcement, updatedAt: new Date().toISOString() } : current.announcement,
      weeklyPick: patch.weeklyPick ? { ...current.weeklyPick, ...patch.weeklyPick, updatedAt: new Date().toISOString() } : current.weeklyPick,
    });
    await pgQuery(
      `INSERT INTO mm_site_config (config_key, value) VALUES ($1, $2::jsonb)
       ON CONFLICT (config_key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      ['main', JSON.stringify(merged)]
    );
    return merged;
  }

  return withLocalSiteConfigLock(async () => {
    const current = await getSiteConfig(baseDir);
    const merged = sanitizeSiteConfig({
      announcement: patch.announcement ? { ...current.announcement, ...patch.announcement, updatedAt: new Date().toISOString() } : current.announcement,
      weeklyPick: patch.weeklyPick ? { ...current.weeklyPick, ...patch.weeklyPick, updatedAt: new Date().toISOString() } : current.weeklyPick,
    });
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

export async function listAdminUsers(baseDir, { q = '', limit = 60, offset = 0 } = {}) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 60), 150);
  const safeOffset = Math.max(0, Number(offset) || 0);
  const term = String(q || '').trim().slice(0, 100);

  if (HAS_PG) {
    await ensurePgSchema();
    const params = [];
    let whereSql = '';
    if (term) {
      params.push(`%${term}%`);
      whereSql = `WHERE (
        username ILIKE $1
        OR COALESCE(doc->>'displayName', '') ILIKE $1
        OR COALESCE(doc->>'email', '') ILIKE $1
        OR COALESCE(doc->>'provider', '') ILIKE $1
      )`;
    }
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
