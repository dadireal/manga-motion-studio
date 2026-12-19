import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function hashKey(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex').slice(0, 24);
}

export function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8217;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function stripTags(html = '') {
  return decodeHtmlEntities(String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function parseChapterNumber(text = '', url = '') {
  const cleanText = String(text);
  const m1 = /(?:الفصل|فصل|ch(?:apter)?\.?)\s*#?\s*(\d+(?:\.\d+)?)/i.exec(cleanText);
  if (m1) return Number(m1[1]);
  const m2 = /^\s*(\d+(?:\.\d+)?)\b/.exec(cleanText);
  if (m2) return Number(m2[1]);
  const m3 = /\/(?:chapter-?|ch-?)?(\d+(?:[.-]\d+)?)\/?(?:[?#]|$)/i.exec(String(url));
  if (m3) return Number(m3[1].replace('-', '.'));
  return null;
}

async function fetchText(url, opts = {}) {
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      ...(opts.headers || {}),
    },
    body: opts.body,
    redirect: 'follow',
    signal: AbortSignal.timeout(opts.timeoutMs || 9000),
  });
  return { ok: res.ok, status: res.status, url: res.url, text: await res.text() };
}

async function mapWithConcurrency(items, limit, fn) {
  const out = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const cur = idx++;
      try {
        out[cur] = await fn(items[cur], cur);
      } catch {
        out[cur] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function withTimeout(promise, ms, fallbackValue) {
  let timer = null;
  return Promise.race([
    Promise.resolve(promise).catch(() => fallbackValue),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackValue), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const catalogMemCache = new Map();
const CATALOG_MEM_TTL_MS = 10 * 60 * 1000;

function getMemCachedCatalog(key) {
  const hit = catalogMemCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CATALOG_MEM_TTL_MS) {
    catalogMemCache.delete(key);
    return null;
  }
  return hit.data;
}

function setMemCachedCatalog(key, data) {
  if (catalogMemCache.size >= 220) {
    const oldest = catalogMemCache.keys().next().value;
    if (oldest) catalogMemCache.delete(oldest);
  }
  catalogMemCache.set(key, { ts: Date.now(), data });
}

/**
 * Inspects a manga's real chapter list and verifies strict completeness:
 * 1. Must genuinely start at Chapter 0 or 1 (minChapter <= 1) — NO starting at 65, 117, 509, or 557!
 * 2. Must have real continuous coverage >= 85% across the entire span (NO missing hundreds of chapters in the middle!).
 * 3. Must have at least 10 chapters (or >= 6 if status is 'completed').
 */
export function evaluateChapterCompleteness(
  chapters,
  { status = '', estimatedTotal = null, explicitMin = null, explicitMax = null } = {}
) {
  const list = Array.isArray(chapters) ? chapters : [];
  const rawCount = list.length;
  const chapterCount = estimatedTotal !== null ? Math.max(rawCount, Math.round(estimatedTotal)) : rawCount;
  if (chapterCount === 0) {
    return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };
  }

  const nums = list
    .map((c) => (typeof c.num === 'number' && !Number.isNaN(c.num) ? c.num : parseChapterNumber(c.title, c.url)))
    .filter((n) => typeof n === 'number' && !Number.isNaN(n) && n >= 0 && n < 5000);

  const minChapter = explicitMin !== null ? explicitMin : nums.length ? Math.min(...nums) : null;
  const maxChapter = explicitMax !== null ? explicitMax : nums.length ? Math.max(...nums) : null;

  if (minChapter === null || maxChapter === null) {
    return { isComplete: false, chapterCount, minChapter: null, maxChapter: null, coverage: 0 };
  }

  const span = Math.max(1, Math.floor(maxChapter) - Math.floor(minChapter) + 1);
  // If we inspected the full chapter list (estimatedTotal === null), count unique integer chapters so .1/.5 extras don't hide missing gaps!
  const effectiveCovered =
    estimatedTotal !== null
      ? chapterCount
      : new Set(nums.map((n) => Math.floor(n))).size;
  const coverage = Math.min(1, effectiveCovered / span);

  const startsAtChapterOne = minChapter <= 1;
  const minRequired = status === 'completed' ? 6 : 10;
  const isComplete = startsAtChapterOne && chapterCount >= minRequired && coverage >= 0.85;

  return {
    isComplete,
    chapterCount,
    minChapter: Math.floor(minChapter),
    maxChapter: Math.floor(maxChapter),
    coverage: Number(coverage.toFixed(2)),
  };
}

function makeProxyCover(rawUrl, referer = '') {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return '';
  if (referer) {
    return `/api/proxy?url=${encodeURIComponent(rawUrl)}&referer=${encodeURIComponent(referer)}`;
  }
  return `/api/proxy?url=${encodeURIComponent(rawUrl)}`;
}

// ===================== SOURCE 1: 3ASQ.ONLINE (مانجا العاشق) =====================

const ASQ_BASE = 'https://3asq.online';

function normalize3asqUrl(u) {
  const out = String(u || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?3asq\.(?:org|online)/i, ASQ_BASE)
    .replace(/\/+$/, '') + '/';
  if (!/^https:\/\/3asq\.online\//i.test(out)) {
    throw new Error('رابط مانجا العاشق غير صالح');
  }
  return out;
}

function parse3asqCards(html, isSearch = false) {
  const bodyIdx = html.search(/<body\b/i);
  const body = bodyIdx >= 0 ? html.slice(bodyIdx) : html;
  const items = [];
  const seen = new Set();

  const splitRe = isSearch
    ? /<div[^>]*class=["'][^"']*\bc-tabs-item__content\b[^"']*["'][^>]*>/gi
    : /<div[^>]*class=["'][^"']*\bpage-item-detail\b[^"']*["'][^>]*>/gi;

  const chunks = body.split(splitRe).slice(1);
  for (const rawChunk of chunks) {
    const chunk = rawChunk.slice(0, 3200);
    const linkMatch = /<a[^>]+href=["'](https?:\/\/3asq\.(?:online|org)\/manga\/[^"'?#]+)["'][^>]*title=["']([^"']+)["']/i.exec(chunk)
      || /<a[^>]+title=["']([^"']+)["'][^>]*href=["'](https?:\/\/3asq\.(?:online|org)\/manga\/[^"'?#]+)["']/i.exec(chunk);

    let url = '';
    let title = '';
    if (linkMatch) {
      if (linkMatch[1].startsWith('http')) {
        url = normalize3asqUrl(linkMatch[1]);
        title = decodeHtmlEntities(linkMatch[2]);
      } else {
        title = decodeHtmlEntities(linkMatch[1]);
        url = normalize3asqUrl(linkMatch[2]);
      }
    }
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);

    // Prefer high-res WebP first entry from srcset, or data-src (ignore dflazy.jpg!)
    const webpMatch = /srcset=["']([^\s"',]+\.webp)\s+\d+w/i.exec(chunk);
    const dataSrcMatch = /data-src=["']([^"']+)["']/i.exec(chunk);
    const srcMatch = /<img[^>]+src=["'](https?:\/\/3asq\.[^"']+)["']/i.exec(chunk);
    let rawCover = webpMatch?.[1] || dataSrcMatch?.[1] || srcMatch?.[1] || '';
    if (/dflazy\.jpg/i.test(rawCover)) rawCover = '';

    const chHintMatch = /class=["'][^"']*chapter\b[^"']*["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i.exec(chunk);
    const latestHint = chHintMatch ? stripTags(chHintMatch[1]) : '';
    const ratingMatch = /class=["'][^"']*score\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(chunk);
    const rating = ratingMatch ? stripTags(ratingMatch[1]) : '';

    items.push({
      id: url,
      url,
      title,
      arTitle: '',
      year: rating ? `⭐ ${rating}` : '',
      status: '',
      tags: latestHint ? [latestHint.slice(0, 22)] : ['مانجا عربية'],
      coverUrl: makeProxyCover(rawCover, `${ASQ_BASE}/`),
      source: '3asq',
      sourceLabel: 'مانجا العاشق',
    });
  }

  const hasMore = /nextpostslink|rel=["']next["']|class=["'][^"']*next\b/i.test(body);
  return { items, hasMore };
}

const ASQ_GENRE_SLUGS = {
  action: 'action',
  adventure: 'adventure',
  comedy: 'comedy',
  drama: 'drama',
  fantasy: 'fantasy',
  historical: 'historical',
  horror: 'horror',
  martial: 'martial-arts',
  mystery: 'mystery',
  psychological: 'psychological',
  romance: 'romance',
  scifi: 'sci-fi',
  slice: 'slice-of-life',
  sports: 'sports',
};

export async function list3asqCatalog({ page = 1, q = '', sort = 'popular', tag = '' } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const genreSlug = !q?.trim() && tag ? ASQ_GENRE_SLUGS[tag] || '' : '';
  let url;
  if (q && q.trim()) {
    url = `${ASQ_BASE}/${safePage > 1 ? `page/${safePage}/` : ''}?s=${encodeURIComponent(q.trim())}&post_type=wp-manga`;
  } else {
    const orderMap = { popular: 'views', rating: 'rating', latest: 'latest', newest: 'new-manga' };
    const order = orderMap[sort] || 'views';
    const baseSection = genreSlug ? `manga-genre/${genreSlug}` : 'manga';
    url = `${ASQ_BASE}/${baseSection}/${safePage > 1 ? `page/${safePage}/` : ''}?m_orderby=${order}`;
  }
  const res = await fetchText(url);
  if (!res.ok) throw new Error(`تعذر تحميل قائمة مانجا العاشق (HTTP ${res.status})`);
  const { items, hasMore } = parse3asqCards(res.text, Boolean(q && q.trim()));
  return {
    source: '3asq',
    page: safePage,
    hasMore: items.length > 0 && hasMore,
    total: items.length,
    items,
  };
}

function parse3asqChapterHtml(html) {
  const rows = [];
  const re = /<li[^>]*wp-manga-chapter[^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const url = normalize3asqUrl(m[1]);
    const rawTitle = stripTags(m[2]);
    const num = parseChapterNumber(rawTitle, url);
    const title = /^\d/.test(rawTitle) ? `الفصل ${rawTitle}` : rawTitle || (num !== null ? `الفصل ${num}` : 'فصل');
    rows.push({
      id: url,
      url,
      num,
      chapter: num !== null ? String(num) : '',
      title,
      pages: 0,
      group: 'مانجا العاشق',
    });
  }
  const pageNums = [...html.matchAll(/data-page=["'](\d+)["']/gi)].map((x) => Number(x[1]));
  const maxPage = pageNums.length ? Math.max(...pageNums) : 1;
  return { rows, maxPage };
}

export async function inspect3asqCompleteness(seriesUrl, status = '') {
  const cleanSeries = normalize3asqUrl(seriesUrl);
  const first = await fetchText(`${cleanSeries}ajax/chapters/?t=1`, {
    method: 'POST',
    headers: { Referer: cleanSeries, 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!first.ok) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };
  const p1 = parse3asqChapterHtml(first.text);
  if (!p1.rows.length) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };

  if (p1.maxPage <= 1) {
    return evaluateChapterCompleteness(p1.rows, { status });
  }

  // Fetch the ACTUAL LAST page to check real oldest chapter (Chapter 0/1) and exact total count!
  const lastRes = await fetchText(`${cleanSeries}ajax/chapters/?t=${p1.maxPage}`, {
    method: 'POST',
    headers: { Referer: cleanSeries, 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!lastRes.ok) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };
  let pLast = parse3asqChapterHtml(lastRes.text);
  let realLastPage = p1.maxPage;
  if (pLast.maxPage > p1.maxPage) {
    realLastPage = pLast.maxPage;
    const deeper = await fetchText(`${cleanSeries}ajax/chapters/?t=${realLastPage}`, {
      method: 'POST',
      headers: { Referer: cleanSeries, 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (deeper.ok) pLast = parse3asqChapterHtml(deeper.text);
  }

  const combined = [...p1.rows, ...pLast.rows];
  const nums = combined.map((c) => c.num).filter((n) => typeof n === 'number' && !Number.isNaN(n) && n >= 0 && n < 5000);
  if (!nums.length) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };

  const minChapter = Math.min(...nums);
  const maxChapter = Math.max(...nums);
  const estimatedTotal = (realLastPage - 1) * p1.rows.length + pLast.rows.length;
  // Note: also check if page 1 itself is sparse compared to its own chapter number span!
  const p1Nums = p1.rows.map((c) => c.num).filter((n) => typeof n === 'number' && !Number.isNaN(n));
  const p1Span = p1Nums.length >= 2 ? Math.max(1, Math.max(...p1Nums) - Math.min(...p1Nums) + 1) : 1;
  const p1Density = Math.min(1, p1Nums.length / p1Span);
  if (p1Nums.length >= 10 && p1Density < 0.7) {
    return { isComplete: false, chapterCount: estimatedTotal, minChapter, maxChapter, coverage: Number(p1Density.toFixed(2)) };
  }

  return evaluateChapterCompleteness(combined, {
    status,
    estimatedTotal,
    explicitMin: minChapter,
    explicitMax: maxChapter,
  });
}

export async function get3asqChapters(seriesUrl, seriesCacheDir, { maxPages = 80, forceRefresh = false } = {}) {
  const cleanSeries = normalize3asqUrl(seriesUrl);
  const cachePath = path.join(seriesCacheDir, `asq_${hashKey(cleanSeries)}.json`);
  if (!forceRefresh) {
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 60 * 60 * 1000) {
        const cached = JSON.parse(await fs.readFile(cachePath, 'utf8'));
        if (!cached.truncated || maxPages <= (cached.fetchedPages || 4)) {
          return cached;
        }
      }
    } catch {}
  }

  const first = await fetchText(`${cleanSeries}ajax/chapters/?t=1`, {
    method: 'POST',
    headers: { Referer: cleanSeries, 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!first.ok) {
    throw new Error(`تعذر جلب فصول مانجا العاشق (HTTP ${first.status})`);
  }

  const p1 = parse3asqChapterHtml(first.text);
  const allRows = [...p1.rows];
  const lastPage = Math.min(p1.maxPage, maxPages);

  if (lastPage > 1) {
    const restPages = Array.from({ length: lastPage - 1 }, (_, i) => i + 2);
    const chunks = await mapWithConcurrency(restPages, 8, async (pg) => {
      const r = await fetchText(`${cleanSeries}ajax/chapters/?t=${pg}`, {
        method: 'POST',
        headers: { Referer: cleanSeries, 'X-Requested-With': 'XMLHttpRequest' },
      });
      return r.ok ? parse3asqChapterHtml(r.text).rows : [];
    });
    for (const c of chunks) {
      if (Array.isArray(c)) allRows.push(...c);
    }
  }

  const seen = new Set();
  const chapters = allRows
    .filter((c) => {
      if (!c.url || seen.has(c.url)) return false;
      seen.add(c.url);
      return true;
    })
    .sort((a, b) => {
      if (a.num !== null && b.num !== null) return a.num - b.num;
      return 0;
    });

  const payload = {
    source: '3asq',
    mangaId: cleanSeries,
    lang: 'ar',
    total: chapters.length,
    chapters,
    truncated: p1.maxPage > lastPage,
    fetchedPages: lastPage,
    completeness: evaluateChapterCompleteness(chapters),
  };
  await fs.writeFile(cachePath, JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

// ===================== SOURCE 2: FAREEQX.COM / OLYMPUSTAFF (تيم إكس) =====================

const FAREEQX_BASE = 'https://fareeqx.com';

function normalizeFareeqxUrl(u) {
  const out = String(u || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:olympustaff|fareeqx)\.com/i, FAREEQX_BASE)
    .replace(/\/+$/, '');
  if (!/^https:\/\/fareeqx\.com\//i.test(out)) {
    throw new Error('رابط fareeqx غير صالح');
  }
  return out;
}

const FAREEQX_GENRE_AR = {
  action: 'أكشن',
  adventure: 'مغامرة',
  sports: 'رياضة',
  fantasy: 'فانتازيا',
  drama: 'دراما',
  mystery: 'غموض',
  comedy: 'كوميديا',
  romance: 'رومانسي',
  psychological: 'نفسي',
  horror: 'رعب',
  scifi: 'خيال علمي',
  slice: 'شريحة حياة',
};

export async function listFareeqxHomepage() {
  const res = await fetchText(`${FAREEQX_BASE}/`);
  if (!res.ok) throw new Error(`تعذر تحميل الصفحة الرئيسية لـ fareeqx.com (HTTP ${res.status})`);

  const items = [];
  const seen = new Set();
  const re = /<a[^>]+href=["'](https?:\/\/(?:fareeqx|olympustaff)\.com\/series\/[^"'/?#]+)["'][^>]*>([\s\S]{0,650}?)<\/a>/gi;
  let m;
  while ((m = re.exec(res.text)) !== null) {
    const url = normalizeFareeqxUrl(m[1]);
    if (seen.has(url)) continue;
    const inner = m[2];
    const imgM = /<img[^>]+(?:data-src|src)=["']([^"']+)["'][^>]*>/i.exec(inner);
    if (!imgM) continue;
    const rawCover = imgM[1].trim();
    if (!/\/images\/manga\/|\/uploads\//i.test(rawCover)) continue;
    const altM = /\balt=["']([^"']+)["']/i.exec(imgM[0]);
    const title = decodeHtmlEntities(altM?.[1] || '');
    if (!title || title.length < 2) continue;

    seen.add(url);
    items.push({
      id: url,
      url,
      title,
      arTitle: '',
      year: '',
      status: '',
      tags: ['fareeqx • الأشهر'],
      coverUrl: makeProxyCover(rawCover, `${FAREEQX_BASE}/`),
      source: 'fareeqx',
      sourceLabel: 'fareeqx',
    });
  }

  return {
    source: 'fareeqx',
    page: 1,
    hasMore: true,
    total: items.length,
    items,
  };
}

export async function listFareeqxCatalog({ page = 1, q = '', tag = '' } = {}) {
  const safePage = Math.max(1, Number(page) || 1);

  if (q && q.trim()) {
    const res = await fetchText(`${FAREEQX_BASE}/ajax/search?keyword=${encodeURIComponent(q.trim())}`, {
      headers: { 'X-Requested-With': 'XMLHttpRequest', Referer: `${FAREEQX_BASE}/` },
    });
    if (!res.ok) throw new Error(`تعذر البحث في fareeqx.com (HTTP ${res.status})`);
    const items = [];
    const seen = new Set();
    const re = /<a[^>]+href=["'](https?:\/\/(?:fareeqx|olympustaff)\.com\/series\/[^"'?#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(res.text)) !== null) {
      const url = normalizeFareeqxUrl(m[1]);
      if (seen.has(url)) continue;
      seen.add(url);
      const inner = m[2];
      const imgMatch = /<img[^>]+src=["']([^"']+)["'][^>]*alt=["']([^"']*)["']/i.exec(inner)
        || /<img[^>]+alt=["']([^"']*)["'][^>]*src=["']([^"']+)["']/i.exec(inner);
      let rawCover = '';
      let title = '';
      if (imgMatch) {
        if (/^https?:\/\//i.test(imgMatch[1])) {
          rawCover = imgMatch[1];
          title = decodeHtmlEntities(imgMatch[2]);
        } else {
          title = decodeHtmlEntities(imgMatch[1]);
          rawCover = imgMatch[2];
        }
      }
      if (!title) title = stripTags(inner).slice(0, 60);
      if (!title) continue;
      items.push({
        id: url,
        url,
        title,
        arTitle: '',
        year: '',
        status: '',
        tags: ['fareeqx'],
        coverUrl: makeProxyCover(rawCover, `${FAREEQX_BASE}/`),
        source: 'fareeqx',
        sourceLabel: 'fareeqx',
      });
    }
    return { source: 'fareeqx', page: 1, hasMore: false, total: items.length, items };
  }

  // Page 1 without genre filter opens with the 50+ hottest popular & latest blockbusters from fareeqx.com homepage!
  const arGenre = tag && FAREEQX_GENRE_AR[tag] ? FAREEQX_GENRE_AR[tag] : '';
  if (safePage === 1 && !arGenre) {
    return listFareeqxHomepage();
  }

  const seriesPage = arGenre ? safePage : Math.max(1, safePage - 1);
  const params = new URLSearchParams();
  if (arGenre) params.set('genre', arGenre);
  params.set('page', String(seriesPage));
  const res = await fetchText(`${FAREEQX_BASE}/series?${params.toString()}`);
  if (!res.ok) throw new Error(`تعذر تحميل قائمة fareeqx.com (HTTP ${res.status})`);

  const items = [];
  const seen = new Set();
  const blocks = res.text.split(/<div[^>]*class=["'][^"']*\bbsx\b[^"']*["'][^>]*>/gi).slice(1);
  for (const rawBlock of blocks) {
    const block = rawBlock.slice(0, 1800);
    const linkMatch = /<a[^>]+href=["'](https?:\/\/(?:fareeqx|olympustaff)\.com\/series\/[^"'?#]+)["'][^>]*title=["']([^"']+)["']/i.exec(block)
      || /<a[^>]+href=["'](https?:\/\/(?:fareeqx|olympustaff)\.com\/series\/[^"'?#]+)["'][^>]*>/i.exec(block);
    if (!linkMatch) continue;
    const url = normalizeFareeqxUrl(linkMatch[1]);
    if (seen.has(url)) continue;
    seen.add(url);

    const imgMatch = /<img[^>]+src=["']([^"']+)["']/i.exec(block);
    const titleMatch = /class=["'][^"']*\btt\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(block);
    const title = decodeHtmlEntities(linkMatch[2] || (titleMatch ? stripTags(titleMatch[1]) : ''));
    if (!title) continue;

    const statusRaw = stripTags(/<span[^>]*class=["'][^"']*status[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block)?.[1] || '');
    const typeRaw = stripTags(/<span[^>]*class=["'][^"']*type[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block)?.[1] || '');
    const status = /مكتمل/.test(statusRaw) ? 'completed' : /مستمر/.test(statusRaw) ? 'ongoing' : '';

    items.push({
      id: url,
      url,
      title,
      arTitle: '',
      year: '',
      status,
      tags: [typeRaw || statusRaw || 'fareeqx'].filter(Boolean),
      coverUrl: makeProxyCover(imgMatch?.[1] || '', `${FAREEQX_BASE}/`),
      source: 'fareeqx',
      sourceLabel: 'fareeqx',
    });
  }

  const hasMore = new RegExp(`page=${seriesPage + 1}\\b`, 'i').test(res.text);
  return {
    source: 'fareeqx',
    page: safePage,
    hasMore: items.length > 0 && hasMore,
    total: items.length,
    items,
  };
}

function parseFareeqxChapterPage(html, cleanSeries) {
  const escaped = cleanSeries.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<a[^>]+href=["'](${escaped}\\/[^"'?#]+)["'][^>]*>([\\s\\S]*?)<\\/a>`, 'gi');
  const rows = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    const url = normalizeFareeqxUrl(m[1]);
    const text = stripTags(m[2]);
    // Skip top "الفصل الاول" / "فصل جديد" shortcut banner duplicates if text has no real chapter body or is redundant
    const num = parseChapterNumber(text, url);
    if (num === null) continue;
    const cleanedTitle = text
      .replace(/^(?:الفصل الاول|فصل جديد)\s*/i, '')
      .replace(/\b\d+\s*(?:hours?|days?|weeks?|months?|years?|minutes?)\s*ago\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const title = cleanedTitle || `الفصل ${num}`;
    rows.push({
      id: url,
      url,
      num,
      chapter: String(num),
      title,
      pages: 0,
      group: 'تيم إكس',
      isShortcut: /^(?:الفصل الاول|فصل جديد)/i.test(text),
    });
  }
  const pageNums = [...html.matchAll(/[?&]page=(\d+)/gi)].map((x) => Number(x[1]));
  const maxPage = pageNums.length ? Math.max(...pageNums) : 1;
  return { rows, maxPage };
}

export async function inspectFareeqxCompleteness(seriesUrl, status = '') {
  const cleanSeries = normalizeFareeqxUrl(seriesUrl);
  const first = await fetchText(cleanSeries);
  if (!first.ok) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };
  const p1 = parseFareeqxChapterPage(first.text, cleanSeries);
  const p1Unique = Array.from(new Map(p1.rows.map((r) => [r.url, r])).values());
  if (!p1Unique.length) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };

  if (p1.maxPage <= 1) {
    return evaluateChapterCompleteness(p1Unique, { status });
  }

  const lastRes = await fetchText(`${cleanSeries}?page=${p1.maxPage}`);
  if (!lastRes.ok) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };
  const pLast = parseFareeqxChapterPage(lastRes.text, cleanSeries);
  const pLastUnique = Array.from(new Map(pLast.rows.map((r) => [r.url, r])).values());

  // Non-shortcut count on page 1 gives accurate chapters-per-page (typically 40)
  const perPage = Math.max(1, p1Unique.filter((r) => !r.isShortcut).length || p1Unique.length);
  const lastCount = pLastUnique.filter((r) => !r.isShortcut).length || pLastUnique.length;
  const combined = [...p1Unique, ...pLastUnique];
  const nums = combined.map((c) => c.num).filter((n) => typeof n === 'number' && !Number.isNaN(n) && n >= 0 && n < 5000);
  if (!nums.length) return { isComplete: false, chapterCount: 0, minChapter: null, maxChapter: null, coverage: 0 };

  const minChapter = Math.min(...nums);
  const maxChapter = Math.max(...nums);
  const estimatedTotal = (p1.maxPage - 1) * perPage + lastCount;
  return evaluateChapterCompleteness(combined, {
    status,
    estimatedTotal,
    explicitMin: minChapter,
    explicitMax: maxChapter,
  });
}

export async function getFareeqxChapters(seriesUrl, seriesCacheDir, { maxPages = 150, forceRefresh = false } = {}) {
  const cleanSeries = normalizeFareeqxUrl(seriesUrl);
  const cachePath = path.join(seriesCacheDir, `fx_${hashKey(cleanSeries)}.json`);
  if (!forceRefresh) {
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 60 * 60 * 1000) {
        const cached = JSON.parse(await fs.readFile(cachePath, 'utf8'));
        if (!cached.truncated || maxPages <= (cached.fetchedPages || 4)) {
          return cached;
        }
      }
    } catch {}
  }

  const first = await fetchText(cleanSeries);
  if (!first.ok) throw new Error(`تعذر جلب فصول fareeqx (HTTP ${first.status})`);
  const p1 = parseFareeqxChapterPage(first.text, cleanSeries);
  const allRows = [...p1.rows];
  const lastPage = Math.min(p1.maxPage, maxPages);

  if (lastPage > 1) {
    const restPages = Array.from({ length: lastPage - 1 }, (_, i) => i + 2);
    const chunks = await mapWithConcurrency(restPages, 10, async (pg) => {
      const r = await fetchText(`${cleanSeries}?page=${pg}`);
      return r.ok ? parseFareeqxChapterPage(r.text, cleanSeries).rows : [];
    });
    for (const c of chunks) {
      if (Array.isArray(c)) allRows.push(...c);
    }
  }

  // Deduplicate by URL, preferring non-shortcut real chapter titles
  const byUrl = new Map();
  for (const row of allRows) {
    const existing = byUrl.get(row.url);
    if (!existing || (existing.isShortcut && !row.isShortcut)) {
      byUrl.set(row.url, {
        id: row.id,
        url: row.url,
        num: row.num,
        chapter: row.chapter,
        title: row.title,
        pages: 0,
        group: row.group,
      });
    }
  }

  const chapters = Array.from(byUrl.values()).sort((a, b) => a.num - b.num);
  const payload = {
    source: 'fareeqx',
    mangaId: cleanSeries,
    lang: 'ar',
    total: chapters.length,
    chapters,
    truncated: p1.maxPage > lastPage,
    fetchedPages: lastPage,
    completeness: evaluateChapterCompleteness(chapters),
  };
  await fs.writeFile(cachePath, JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

// ===================== SOURCE 3: AZORAFLY.COM / AZORANOV (أزورا مانجا) =====================

const AZORA_BASE = 'https://azorafly.com';

function normalizeAzoraUrl(u) {
  const s = String(u || '').trim();
  const out = s.startsWith('/')
    ? `${AZORA_BASE}${s}`.replace(/\/+$/, '')
    : s
      .replace(/^https?:\/\/(?:www\.)?(?:azoranov|azorafly)\.com/i, AZORA_BASE)
      .replace(/\/+$/, '');
  if (!/^https:\/\/azorafly\.com\//i.test(out)) {
    throw new Error('رابط أزورا مانجا غير صالح');
  }
  return out;
}

export async function listAzoraCatalog({ page = 1, q = '' } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const params = new URLSearchParams();
  if (safePage > 1) params.set('page', String(safePage));
  if (q && q.trim()) params.set('searchTerm', q.trim());
  const qs = params.toString();
  const url = `${AZORA_BASE}/series${qs ? `?${qs}` : ''}`;

  const res = await fetchText(url);
  if (!res.ok) throw new Error(`تعذر تحميل قائمة أزورا مانجا (HTTP ${res.status})`);

  const items = [];
  const seen = new Set();
  const cardRe = /<a\b[^>]*href=["'](\/series\/[^"'/?#]+)["'][^>]*title=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = cardRe.exec(res.text)) !== null) {
    const seriesUrl = normalizeAzoraUrl(m[1]);
    if (seen.has(seriesUrl)) continue;
    seen.add(seriesUrl);

    const title = decodeHtmlEntities(m[2]);
    const inner = m[3];
    const imgMatch = /<img[^>]+src=["']([^"']+)["']/i.exec(inner);
    const rawCover = imgMatch?.[1] && !/nocover/i.test(imgMatch[1]) ? imgMatch[1] : '';

    items.push({
      id: seriesUrl,
      url: seriesUrl,
      title,
      arTitle: '',
      year: '',
      status: '',
      tags: ['أزورا مانجا'],
      coverUrl: makeProxyCover(rawCover, `${AZORA_BASE}/`),
      source: 'azora',
      sourceLabel: 'أزورا مانجا',
    });
  }

  return {
    source: 'azora',
    page: safePage,
    hasMore: items.length >= 16,
    total: items.length,
    items,
  };
}

export async function getAzoraChapters(seriesUrl, seriesCacheDir, { forceRefresh = false } = {}) {
  const cleanSeries = normalizeAzoraUrl(seriesUrl);
  const cachePath = path.join(seriesCacheDir, `az_${hashKey(cleanSeries)}.json`);
  if (!forceRefresh) {
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 60 * 60 * 1000) {
        const cached = JSON.parse(await fs.readFile(cachePath, 'utf8'));
        if (!cached.truncated || maxPages <= (cached.fetchedPages || 4)) {
          return cached;
        }
      }
    } catch {}
  }

  const res = await fetchText(cleanSeries);
  if (!res.ok) throw new Error(`تعذر جلب فصول أزورا مانجا (HTTP ${res.status})`);

  const bySlug = new Map();

  // 1. Parse complete embedded RSC chapter objects: {id:...,slug:"chapter-342",number:342,title:"...",...,isLocked:!1}
  const objRe = /\{[^{}]{0,220}slug:"([^"]+)",number:(\d+(?:\.\d+)?),title:(?:"((?:\\.|[^"\\])*)"|null)[^{}]{0,600}\}/g;
  let m;
  while ((m = objRe.exec(res.text)) !== null) {
    const rawObj = m[0];
    if (/isLocked:!0|isLocked:true|isPermanentlyLocked:!0/i.test(rawObj)) continue;
    const slug = m[1];
    const num = Number(m[2]);
    let chTitle = '';
    if (m[3]) {
      try {
        chTitle = JSON.parse(`"${m[3]}"`);
      } catch {
        chTitle = m[3];
      }
    }
    const chUrl = `${cleanSeries}/${slug}`;
    bySlug.set(slug, {
      id: chUrl,
      url: chUrl,
      num,
      chapter: String(num),
      title: chTitle ? `الفصل ${num} — ${chTitle}` : `الفصل ${num}`,
      pages: 0,
      group: 'أزورا مانجا',
    });
  }

  // 2. Fallback: parse <a href="/series/<slug>/<chSlug>"> links if RSC format differed
  if (bySlug.size === 0) {
    const seriesPath = new URL(cleanSeries).pathname.replace(/\/+$/, '');
    const esc = seriesPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const aRe = new RegExp(`href=["'](${esc}\\/([^"'/?#]+))["']`, 'gi');
    while ((m = aRe.exec(res.text)) !== null) {
      const slug = m[2];
      if (bySlug.has(slug)) continue;
      const num = parseChapterNumber(slug, m[1]);
      if (num === null) continue;
      const chUrl = `${AZORA_BASE}${m[1]}`;
      bySlug.set(slug, {
        id: chUrl,
        url: chUrl,
        num,
        chapter: String(num),
        title: `الفصل ${num}`,
        pages: 0,
        group: 'أزورا مانجا',
      });
    }
  }

  const chapters = Array.from(bySlug.values()).sort((a, b) => a.num - b.num);
  const payload = {
    source: 'azora',
    mangaId: cleanSeries,
    lang: 'ar',
    total: chapters.length,
    chapters,
    completeness: evaluateChapterCompleteness(chapters),
  };
  await fs.writeFile(cachePath, JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

// ===================== 4. ONMA.ME (مانجا أون لاين — Massive Complete Arabic Classic Archive) =====================

const ONMA_BASE = 'https://onma.me';

const ARABIC_AND_ENGLISH_ALIASES = [
  ['akatsuki no yona', ['فجر يونا', 'يونا فتاة الفجر', 'أكاتسكي نو يونا', 'اكاتسكي نو يونا', 'yona of the dawn', 'akatsuki no yona']],
  ['one piece', ['ون بيس', 'وان بيس', 'one piece']],
  ['shingeki no kyojin', ['هجوم العمالقة', 'هجوم العمالقه', 'attack on titan', 'shingeki no kyojin', 'aot']],
  ['kimetsu no yaiba', ['قاتل الشياطين', 'كيميتسو', 'demon slayer', 'kimetsu no yaiba']],
  ['hunter x hunter', ['القناص', 'هنتر', 'هنتر x هنتر', 'hunter x hunter', 'hxh']],
  ['boku no hero academia', ['أكاديمية بطلي', 'اكاديمية بطلي', 'بوكو نو هيرو', 'my hero academia', 'boku no hero academia']],
  ['nanatsu no taizai', ['الخطايا السبع', 'الخطايا السبع المميتة', 'seven deadly sins', 'nanatsu no taizai']],
  ['naruto', ['ناروتو', 'naruto']],
  ['bleach', ['بليتش', 'bleach']],
  ['berserk', ['بيرسيرك', 'برسيرك', 'berserk']],
  ['jujutsu kaisen', ['جوجوتسو', 'جوجوتسو كايسن', 'jujutsu kaisen', 'jjk']],
  ['solo leveling', ['سولو ليفلينج', 'سولو ليفيلينج', 'رفع المستوى الفردي', 'solo leveling']],
  ['one punch man', ['رجل اللكمة الواحدة', 'ون بانش مان', 'one punch man', '0ne punch man']],
  ['black clover', ['بلاك كلوفر', 'البرسيم الأسود', 'black clover']],
  ['chainsaw man', ['رجل المنشار', 'تشينسو مان', 'chainsaw man']],
  ['tokyo ghoul', ['طوكيو غول', 'tokyo ghoul']],
  ['death note', ['مذكرة الموت', 'ديث نوت', 'death note']],
  ['vinland saga', ['فينلاند ساجا', 'ملحمة فينلاند', 'vinland saga']],
  ['kingdom', ['كينجدوم', 'كينقدوم', 'المملكة', 'kingdom']],
  ['blue lock', ['بلو لوك', 'القفل الأزرق', 'blue lock']],
  ['haikyuu', ['هايكيو', 'haikyuu', 'haikyu']],
  ['detective conan', ['المحقق كونان', 'كونان', 'detective conan']],
  ['dragon ball', ['دراغون بول', 'دراجون بول', 'dragon ball']],
  ['fairy tail', ['فيري تيل', 'fairy tail']],
  ['tower of god', ['برج الإله', 'برج الاله', 'tower of god']],
  ['demonic emperor', ['الإمبراطور الشيطاني', 'الامبراطور الشيطاني', 'إمبراطور السحر', 'امبراطور السحر', 'demonic emperor', 'magic emperor']],
  ['monster', ['مونستر', 'وحش', 'monster']],
  ['vagabond', ['فاجابوند', 'المتشرد', 'vagabond']],
  ['frieren', ['فرييرين', 'فريرين', 'sousou no frieren', 'frieren']],
  ['the promised neverland', ['نيفرلاند الموعودة', 'the promised neverland', 'yakusoku no neverland']],
  ['dr. stone', ['دكتور ستون', 'dr stone', 'dr. stone']],
  ['kuroshitsuji', ['الخادم الأسود', 'بلاك بتلر', 'black butler', 'kuroshitsuji']],
  ['fullmetal alchemist', ['الخيميائي المعدني', 'الكيميائي المعدني', 'fullmetal alchemist']],
  ['slam dunk', ['سلام دانك', 'slam dunk']],
  ['hajime no ippo', ['هاجيمي نو ايبو', 'ايبو', 'hajime no ippo']],
  ['ao ashi', ['او اشي', 'أو أشي', 'ao ashi']],
  ['eleceed', ['اليسيد', 'إليسيد', 'eleceed']],
  ['omniscient reader', ['قارئ وجهة النظر', 'القارئ العليم', 'omniscient reader']],
  ['nano machine', ['نانو ماشين', 'آلة النانو', 'nano machine']],
];

function getKnownAliasesForQuery(raw = '') {
  const norm = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ');
  if (!norm) return [];
  const out = [];
  for (const [primary, variants] of ARABIC_AND_ENGLISH_ALIASES) {
    const matched = variants.some((v) => {
      const nv = v.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
      return norm === nv || norm.includes(nv) || (norm.length >= 4 && nv.includes(norm));
    });
    if (matched) {
      out.push(primary);
      for (const v of variants) {
        if (/^[a-z0-9 .:'-]+$/i.test(v) && v.length >= 4) out.push(v);
      }
      break;
    }
  }
  return [...new Set(out)];
}

export async function resolveSearchTerms(rawQuery, searchMangaDex = null) {
  const term = String(rawQuery || '').trim();
  if (!term) return { primaryEn: '', allTerms: [] };
  const known = getKnownAliasesForQuery(term);
  const hasArabic = /[\u0600-\u06FF]/.test(term);
  const allTerms = [];

  if (!hasArabic) allTerms.push(term);
  for (const k of known) {
    if (!allTerms.some((t) => t.toLowerCase() === k.toLowerCase())) {
      allTerms.push(k);
    }
  }

  // Dynamic fallback: if user searched ANY Arabic manga title not in our dictionary,
  // ask MangaDex's multilingual index for its official Romaji/English title (~180ms)!
  if (hasArabic && allTerms.length === 0 && typeof searchMangaDex === 'function') {
    try {
      const md = await searchMangaDex(term, 'ar', { offset: 0, limit: 3 });
      const top = md?.items?.[0];
      if (top?.title) {
        const cleanEn = cleanDisplayTitle(top.title);
        if (cleanEn) {
          allTerms.push(cleanEn);
          for (const k of getKnownAliasesForQuery(cleanEn)) {
            if (!allTerms.some((t) => t.toLowerCase() === k.toLowerCase())) allTerms.push(k);
          }
        }
      }
    } catch {}
  }

  return {
    primaryEn: allTerms[0] || term,
    allTerms: allTerms.length ? allTerms : [term],
  };
}

const ONMA_GENRE_IDS = {
  action: '1',
  adventure: '2',
  comedy: '3',
  drama: '5',
  fantasy: '7',
  historical: '10',
  horror: '11',
  martial: '13',
  mystery: '16',
  psychological: '18',
  romance: '19',
  scifi: '21',
  slice: '27',
  sports: '28',
};

export async function listOnmaCatalog({ page = 1, q = '', sort = 'popular', tag = '' } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const term = String(q || '').trim();

  if (term) {
    if (safePage > 1) return { source: 'onma', page: safePage, hasMore: false, items: [] };
    const url = `${ONMA_BASE}/search?query=${encodeURIComponent(term)}`;
    const res = await fetchText(url, { timeoutMs: 8000 });
    if (!res.ok) return { source: 'onma', page: 1, hasMore: false, items: [] };
    let data = null;
    try {
      data = JSON.parse(res.text);
    } catch {
      return { source: 'onma', page: 1, hasMore: false, items: [] };
    }
    const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];
    const items = [];
    const seen = new Set();
    for (const s of suggestions.slice(0, 24)) {
      const slug = String(s?.data || '').trim();
      const title = stripTags(String(s?.value || ''));
      if (!slug || !title || seen.has(slug) || isForeignLanguageEdition(title)) continue;
      seen.add(slug);
      const rawCover = `https://www.onma.me/uploads/manga/${encodeURIComponent(slug)}/cover/cover_250x350.jpg`;
      items.push({
        id: `${ONMA_BASE}/manga/${slug}`,
        url: `${ONMA_BASE}/manga/${slug}`,
        title,
        arTitle: '',
        year: '',
        status: '',
        tags: [],
        coverUrl: makeProxyCover(rawCover, `${ONMA_BASE}/`),
        source: 'onma',
        sourceLabel: 'مانجا أون لاين',
      });
    }
    return { source: 'onma', page: 1, hasMore: false, items };
  }

  const sortBy = sort === 'latest' ? 'last_release' : 'views';
  const catId = ONMA_GENRE_IDS[tag] || '';
  const url = `${ONMA_BASE}/filterList?page=${safePage}&cat=${catId}&alpha=&sortBy=${sortBy}&asc=false&author=&tag=&artist=`;
  const res = await fetchText(url, { timeoutMs: 10000 });
  if (!res.ok) throw new Error(`تعذر تحميل قائمة مانجا أون لاين (HTTP ${res.status})`);

  const items = [];
  const seen = new Set();
  const cardRe = /<div class="chapter-container">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi;
  let m;
  while ((m = cardRe.exec(res.text)) !== null) {
    const block = m[1];
    const hrefM = /href=["'](https?:\/\/(?:www\.)?onma\.me\/manga\/([^"'/?#]+))["']/i.exec(block);
    if (!hrefM) continue;
    const itemUrl = `${ONMA_BASE}/manga/${hrefM[2]}`;
    if (seen.has(itemUrl)) continue;
    const titleM = /<strong[^>]*>([\s\S]*?)<\/strong>/i.exec(block) || /alt=["']([^"']+)["']/i.exec(block);
    const title = stripTags(titleM ? titleM[1] : hrefM[2]);
    if (!title || isForeignLanguageEdition(title)) continue;
    const imgM = /<img[^>]+src=['"]([^'"]+)['"]/i.exec(block);
    const rawCover = imgM ? imgM[1].trim() : `https://www.onma.me/uploads/manga/${encodeURIComponent(hrefM[2])}/cover/cover_250x350.jpg`;
    seen.add(itemUrl);
    items.push({
      id: itemUrl,
      url: itemUrl,
      title,
      arTitle: '',
      year: '',
      status: '',
      tags: [],
      coverUrl: makeProxyCover(rawCover, `${ONMA_BASE}/`),
      source: 'onma',
      sourceLabel: 'مانجا أون لاين',
    });
  }

  return {
    source: 'onma',
    page: safePage,
    hasMore: items.length >= 12,
    items,
  };
}

export async function getOnmaChapters(seriesUrl, seriesCacheDir, { forceRefresh = false } = {}) {
  const cleanSeries = String(seriesUrl || '').trim().replace(/\/+$/, '').replace(/^https?:\/\/www\.onma\.me/i, ONMA_BASE);
  if (!/^https?:\/\/(?:www\.)?onma\.(?:me|top)\/manga\/[^/?#]+$/i.test(cleanSeries)) {
    throw new Error('رابط مانجا أون لاين غير صالح');
  }

  const cachePath = path.join(seriesCacheDir, `onma_ch_${hashKey(cleanSeries)}.json`);
  if (!forceRefresh) {
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 30 * 60 * 1000) {
        const cached = JSON.parse(await fs.readFile(cachePath, 'utf8'));
        if (Array.isArray(cached?.chapters) && cached.chapters.length > 0) return cached;
      }
    } catch {}
  }

  const res = await fetchText(cleanSeries, { timeoutMs: 12000 });
  if (!res.ok) throw new Error(`تعذر جلب فصول مانجا أون لاين (HTTP ${res.status})`);

  const byUrl = new Map();
  const chRe = /<h5[^>]+class=["'][^"']*chapter-title-rtl[^"']*["'][^>]*>\s*<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = chRe.exec(res.text)) !== null) {
    const chUrl = m[1].trim().replace(/^http:\/\//i, 'https://').replace(/^https:\/\/www\.onma\.me/i, ONMA_BASE);
    if (!chUrl.startsWith(cleanSeries + '/') || byUrl.has(chUrl)) continue;
    const rawText = stripTags(m[2]);
    const slugPart = chUrl.slice(cleanSeries.length + 1).replace(/\/+$/, '');
    const num = parseChapterNumber(rawText, slugPart);
    if (num === null) continue;
    const colonParts = rawText.split(/\s*:\s*/);
    const subTitle = colonParts.length > 1 ? colonParts.slice(1).join(' : ').trim() : '';
    const displayTitle = subTitle && subTitle !== String(num) ? `الفصل ${num} — ${subTitle}` : `الفصل ${num}`;
    byUrl.set(chUrl, {
      id: chUrl,
      url: chUrl,
      num,
      chapter: String(num),
      title: displayTitle,
      pages: 0,
      group: 'مانجا أون لاين',
    });
  }

  const chapters = Array.from(byUrl.values()).sort((a, b) => a.num - b.num);
  const payload = {
    source: 'onma',
    mangaId: cleanSeries,
    lang: 'ar',
    total: chapters.length,
    chapters,
    completeness: evaluateChapterCompleteness(chapters),
  };
  await fs.writeFile(cachePath, JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

// ===================== 5. MANGATIME.ORG (مانجا تايم — Arabic tRPC Archive) =====================

const MT_BASE = 'https://mangatime.org';
const MT_SERIES_TYPES = ['manga', 'manhwa', 'manhua', 'webtoon', 'comic'];
const MT_API_HEADERS = {
  Accept: 'application/json',
  'X-MT-Platform': 'web',
  Referer: `${MT_BASE}/`,
};

// Maps our UI genre keys to MangaTime's Arabic genre slugs (verified against content.getGenres)
const MT_GENRE_SLUGS = {
  action: 'أكشن',
  adventure: 'مغامرة',
  comedy: 'كوميديا',
  drama: 'دراما',
  fantasy: 'فانتازيا',
  historical: 'تاريخي',
  horror: 'رعب',
  martial: 'فنون-قتالية',
  mystery: 'غموض',
  psychological: 'نفسي',
  romance: 'رومانسي',
  scifi: 'خيال-علمي',
  slice: 'شريحة-من-الحياة',
  sports: 'رياضة',
};

function normalizeMangatimeType(type) {
  const t = String(type || '').toLowerCase();
  return MT_SERIES_TYPES.includes(t) ? t : 'manga';
}

async function mtTrpc(proc, input, timeoutMs = 10000) {
  const qs = `batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { json: input } }))}`;
  const res = await fetchText(`${MT_BASE}/api/trpc/${proc}?${qs}`, {
    headers: MT_API_HEADERS,
    timeoutMs,
  });
  let json = null;
  try {
    json = JSON.parse(res.text);
  } catch {
    throw new Error(`تعذر الاتصال بمانجا تايم (HTTP ${res.status})`);
  }
  const first = Array.isArray(json) ? json[0] : json;
  const errObj = first?.error?.json || first?.error;
  if (errObj) {
    const rawMsg = String(errObj?.message || errObj?.data?.code || '');
    const code = String(errObj?.data?.code || errObj?.code || '');
    const notFound = /NOT_FOUND|not found/i.test(`${code} ${rawMsg}`);
    const err = new Error(notFound ? 'هذا الفصل أو العمل غير متوفر على مانجا تايم' : 'تعذر جلب البيانات من مانجا تايم');
    err.code = code;
    err.upstreamStatus = errObj?.data?.httpStatus;
    throw err;
  }
  const data = first?.result?.data;
  if (!data) throw new Error('استجابة غير متوقعة من مانجا تايم');
  return data.json !== undefined ? data.json : data;
}

function absMangatimeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s.replace(/^http:\/\//i, 'https://');
  if (s.startsWith('/')) return `${MT_BASE}${s}`;
  return '';
}

function mapMangatimeSeriesItem(s) {
  if (!s || !s.slug) return null;
  const slug = String(s.slug).trim();
  if (!slug) return null;
  const type = normalizeMangatimeType(s.type);
  const title = stripTags(String(s.nameEn || s.title || slug)).trim() || slug;
  const arTitleRaw = stripTags(String(s.nameAr || '')).trim();
  const arTitle = arTitleRaw && arTitleRaw.toLowerCase() !== title.toLowerCase() ? arTitleRaw : '';
  const rawCover = absMangatimeUrl(s.coverUrl);
  const genres = Array.isArray(s.genres) ? s.genres.filter((g) => typeof g === 'string' && g.trim()) : [];
  const statusRaw = String(s.status || '').toLowerCase();
  const status = ['ongoing', 'completed', 'hiatus', 'cancelled'].includes(statusRaw) ? statusRaw : '';
  const url = `${MT_BASE}/${type}/${slug}`;
  const chapterCount = Number.isFinite(Number(s.chapterCount)) ? Math.max(0, Number(s.chapterCount)) : 0;
  const ratingNum = Number(s.rating);
  const year = Number.isFinite(ratingNum) && ratingNum > 0 ? `⭐ ${ratingNum.toFixed(1)}` : '';
  return {
    id: url,
    url,
    title,
    arTitle,
    year,
    status,
    tags: genres.slice(0, 2),
    coverUrl: rawCover ? makeProxyCover(rawCover, `${MT_BASE}/`) : '',
    source: 'mangatime',
    sourceLabel: 'مانجا تايم',
    chapterCount,
    format: type === 'manga' ? 'manga' : 'manhwa',
  };
}

export async function listMangatimeCatalog({ page = 1, q = '', sort = 'popular', tag = '', format = '', status = '', limit = 36 } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(60, Math.max(6, Number(limit) || 36));
  const term = String(q || '').trim();
  const filters = {};
  const genreSlug = tag ? MT_GENRE_SLUGS[String(tag).toLowerCase()] : '';
  if (genreSlug) filters.genres = [genreSlug];
  const fmt = String(format || '').toLowerCase();
  if (fmt === 'manhwa') filters.type = ['manhwa', 'manhua', 'webtoon'];
  else if (fmt === 'manga') filters.type = ['manga'];
  const st = String(status || '').toLowerCase();
  if (st === 'ongoing' || st === 'completed' || st === 'hiatus') filters.status = [st];

  const sortMap = {
    popular: term ? ['relevance', 'desc'] : ['popularity', 'desc'],
    most_chapters: ['chapters', 'desc'],
    short: ['chapters', 'asc'],
    rating: ['rating', 'desc'],
    latest: ['recent', 'desc'],
    newest: ['recent', 'desc'],
    relevance: ['relevance', 'desc'],
    alphabetical: ['alphabetical', 'asc'],
  };
  const [sortBy, sortOrder] = sortMap[String(sort || 'popular').toLowerCase()] || sortMap.popular;

  const payload = await mtTrpc(
    'search.searchSeries',
    { query: term, filters, limit: safeLimit, page: safePage, sortBy, sortOrder },
    10000
  );

  const seen = new Set();
  const items = [];
  for (const raw of Array.isArray(payload?.results) ? payload.results : []) {
    const it = mapMangatimeSeriesItem(raw);
    if (!it || it.chapterCount <= 0 || seen.has(it.url) || isForeignLanguageEdition(it.title)) continue;
    seen.add(it.url);
    items.push(it);
  }

  const total = Math.max(0, Number(payload?.totalCount) || items.length);
  const totalPages = Math.max(0, Number(payload?.totalPages) || 0);
  const hasMore = Boolean(payload?.hasMore) && (totalPages ? safePage < totalPages : items.length >= safeLimit);
  return { source: 'mangatime', page: safePage, total, totalPages, hasMore, items };
}

function parseMangatimeSeriesRef(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const full = /^https?:\/\/(?:www\.)?mangatime\.org\/(manga|manhwa|manhua|webtoon|comic)\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(s);
  if (full) return { type: normalizeMangatimeType(full[1]), slug: decodeURIComponent(full[2]) };
  const short = /^(manga|manhwa|manhua|webtoon|comic)\/([^/?#]+)\/?$/i.exec(s);
  if (short) return { type: normalizeMangatimeType(short[1]), slug: decodeURIComponent(short[2]) };
  const slugOnly = /^[a-z0-9][a-z0-9-]{1,120}$/i.exec(s);
  if (slugOnly) return { type: '', slug: s };
  return null;
}

export async function getMangatimeChapters(seriesUrl, seriesCacheDir, { forceRefresh = false } = {}) {
  const ref = parseMangatimeSeriesRef(seriesUrl);
  if (!ref) throw new Error('رابط مانجا تايم غير صالح');

  const cacheKey = ref.type ? `${MT_BASE}/${ref.type}/${ref.slug}` : `slug:${ref.slug}`;
  const cachePath = path.join(seriesCacheDir, `mangatime_ch_${hashKey(cacheKey)}.json`);
  if (!forceRefresh) {
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 30 * 60 * 1000) {
        const cached = JSON.parse(await fs.readFile(cachePath, 'utf8'));
        if (cached?.source === 'mangatime' && Array.isArray(cached.chapters)) return cached;
      }
    } catch {}
  }

  const series = await mtTrpc('content.getSeriesBySlug', { slug: ref.slug }, 10000);
  if (!series || !series.id) throw new Error('لم يتم العثور على هذا العمل في مانجا تايم');
  const type = normalizeMangatimeType(series.type || ref.type);
  const slug = String(series.slug || ref.slug).trim();
  const chapterData = await mtTrpc(
    'content.getChapters',
    { seriesId: series.id, limit: -1, includeUnavailable: true },
    20000
  );

  const rawList = Array.isArray(chapterData?.chapters) ? chapterData.chapters : [];
  let lockedCount = 0;
  const playable = [];
  for (const c of rawList) {
    if (c?.isBlocked) {
      lockedCount += 1;
      continue;
    }
    if (c?.isUnlocked === false || (c?.isPremium && c?.isUnlocked !== true)) {
      lockedCount += 1;
      continue;
    }
    playable.push(c);
  }

  const arList = playable.filter((c) => !c?.language || String(c.language).toLowerCase() === 'ar');
  const otherList = playable.filter((c) => c?.language && String(c.language).toLowerCase() !== 'ar');
  const useAr = arList.length > 0;
  const chosenList = useAr ? arList : otherList;
  const effectiveLang = useAr ? 'ar' : (otherList.length > 0 ? String(otherList[0].language || 'en').toLowerCase() : 'ar');
  const skippedOtherLangCount = useAr ? otherList.length : 0;

  const byNum = new Map();
  for (const c of chosenList) {
    const num = Number(c?.number);
    if (!Number.isFinite(num) || num < 0 || num >= 100000) continue;
    if (byNum.has(num)) continue;
    const rawTitle = stripTags(String(c?.title || '')).trim();
    const isGenericTitle =
      !rawTitle ||
      rawTitle === String(num) ||
      /^(?:chapter|ch\.?|فصل|الفصل)?\s*[-–—#]*\s*\d+(?:\.\d+)?$/i.test(rawTitle);
    const numText = String(num);
    const chUrl = `${MT_BASE}/${type}/${slug}/chapter/${numText}`;
    const langTag = !useAr && effectiveLang !== 'ar' ? ` (${effectiveLang.toUpperCase()})` : '';
    byNum.set(num, {
      id: chUrl,
      url: chUrl,
      num,
      chapter: numText,
      title: (isGenericTitle ? `الفصل ${numText}` : `الفصل ${numText} — ${rawTitle}`) + langTag,
      pages: Number(c?.pageCount) || 0,
      group: 'مانجا تايم',
      lang: effectiveLang,
    });
  }
  const chapters = Array.from(byNum.values()).sort((a, b) => a.num - b.num);

  const unavailableCount = Array.isArray(chapterData?.unavailableChapters) ? chapterData.unavailableChapters.length : 0;
  const seriesTitle = stripTags(String(series.nameEn || series.title || slug)).trim() || slug;
  const payload = {
    source: 'mangatime',
    mangaId: `${MT_BASE}/${type}/${slug}`,
    seriesId: series.id,
    slug,
    seriesType: type,
    title: seriesTitle,
    arTitle: stripTags(String(series.nameAr || '')).trim(),
    lang: effectiveLang,
    total: chapters.length,
    unavailableCount,
    lockedCount,
    skippedOtherLangCount,
    chapters,
    completeness: evaluateChapterCompleteness(useAr ? chapters : [], { status: String(series.status || '').toLowerCase() }),
  };
  await fs.writeFile(cachePath, JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

export function parseMangatimeChapterUrl(raw) {
  const s = String(raw || '').trim();
  const m = /^https?:\/\/(?:www\.)?mangatime\.org\/(manga|manhwa|manhua|webtoon|comic)\/([^/?#]+)\/chapter\/(\d+(?:\.\d+)?)\/?(?:[?#].*)?$/i.exec(s);
  if (!m) return null;
  return { type: normalizeMangatimeType(m[1]), slug: decodeURIComponent(m[2]), chapterNumber: Number(m[3]) };
}

export async function getMangatimeChapterPages(seriesSlug, chapterNumber) {
  const slug = String(seriesSlug || '').trim();
  const num = Number(chapterNumber);
  if (!slug || !Number.isFinite(num) || num < 0) throw new Error('بيانات فصل مانجا تايم غير صالحة');
  return mtTrpc('content.getChapterPagesWeb', { seriesSlug: slug, chapterNumber: num }, 20000);
}

// ===================== CROSS-SOURCE CHAPTER MERGER & VERIFIED LANDING PAGE =====================

let verifiedBuildInFlight = null;

const SOURCE_PRIORITY = {
  xsano: 5,
  onma: 4,
  mangatime: 4,
  azora: 4,
  fareeqx: 4,
  '3asq': 3,
  mangadex: 2,
};

const SOURCE_AR_NAMES = {
  xsano: 'xsano-manga',
  onma: 'مانجا أون لاين',
  mangatime: 'مانجا تايم',
  azora: 'أزورا مانجا',
  fareeqx: 'fareeqx',
  '3asq': 'مانجا العاشق',
  mangadex: 'MangaDex عربي',
};

export function isForeignLanguageEdition(title = '') {
  return /(?:\(|\[|\b)(?:english|french|spanish|raw|raws|eng|fr|es|pt-br|indonesia|turkish)(?:\)|\]|\b)/i.test(
    String(title)
  );
}

/**
 * Strips ONLY known scanlation group tags and color-edition markers while keeping
 * real sequel/spin-off words (Brotherfoot, :re, s2, s3, Hearts, Shippuden) intact!
 */
export function cleanDisplayTitle(title = '') {
  return String(title)
    .replace(/(?:\(|\[)\s*(?:wan|manga\s*origin|blue\s*hawk|rot|digital\s*colored|official\s*colored|colored|remake|uncensored|ar|arabic)\s*(?:\)|\])/gi, ' ')
    .replace(/[–—-]\s*(?:digital\s*colored|official\s*colored|colored)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function canonicalMangaKey(title = '') {
  const cleaned = cleanDisplayTitle(title)
    .toLowerCase()
    .replace(/×/g, 'x')
    .replace(/【|】|\[|\]|\(|\)|[–—\-:!?.,'"’`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
}

/**
 * Merges chapter arrays from multiple sources/editions for the same manga.
 * Picks the highest-priority / cleanest source for each chapter number and
 * fills every missing chapter from the other sources seamlessly!
 */
export function mergeChapterLists(sourceEntries) {
  const byNumKey = new Map();
  const sourcesContribution = new Map();

  for (const entry of sourceEntries) {
    const src = entry.source || '3asq';
    const label = entry.sourceLabel || SOURCE_AR_NAMES[src] || src;
    const prio = SOURCE_PRIORITY[src] || 1;
    const chapters = Array.isArray(entry.chapters) ? entry.chapters : [];

    for (const ch of chapters) {
      const num = typeof ch.num === 'number' && !Number.isNaN(ch.num) ? ch.num : parseChapterNumber(ch.title, ch.url);
      if (num === null || num < 0 || num >= 5000) continue;

      const key = String(Number(num.toFixed(2)));
      const normalized = {
        id: ch.url || ch.id,
        url: ch.url,
        num,
        chapter: String(num),
        title: ch.title || `الفصل ${num}`,
        pages: ch.pages || 0,
        group: ch.group && ch.group !== label ? `${label} • ${ch.group}` : label,
        source: src,
        _prio: prio,
        _hasNamedTitle: Boolean(ch.title && /[-—]/.test(ch.title)),
      };

      const existing = byNumKey.get(key);
      if (
        !existing ||
        normalized._prio > existing._prio ||
        (normalized._prio === existing._prio && normalized._hasNamedTitle && !existing._hasNamedTitle)
      ) {
        byNumKey.set(key, normalized);
      }
    }
  }

  const merged = Array.from(byNumKey.values())
    .sort((a, b) => a.num - b.num)
    .map(({ _prio, _hasNamedTitle, ...rest }) => {
      sourcesContribution.set(rest.source, (sourcesContribution.get(rest.source) || 0) + 1);
      return rest;
    });

  const usedSources = Array.from(sourcesContribution.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([src, count]) => ({
      source: src,
      label: SOURCE_AR_NAMES[src] || src,
      count,
    }));

  return { chapters: merged, usedSources };
}

async function fetchFullChaptersForItem(item, deps) {
  const { seriesCacheDir, getXsanoChaptersByLabel, getMangaDexChapters } = deps;
  let data = null;
  if (item.source === 'onma') {
    data = await getOnmaChapters(item.url || item.id, seriesCacheDir);
  } else if (item.source === 'mangatime') {
    data = await getMangatimeChapters(item.url || item.id, seriesCacheDir);
  } else if (item.source === '3asq') {
    data = await get3asqChapters(item.url || item.id, seriesCacheDir, { maxPages: 80 });
  } else if (item.source === 'fareeqx') {
    data = await getFareeqxChapters(item.url || item.id, seriesCacheDir, { maxPages: 150 });
  } else if (item.source === 'azora') {
    data = await getAzoraChapters(item.url || item.id, seriesCacheDir);
  } else if (item.source === 'xsano') {
    data = await getXsanoChaptersByLabel(item.id);
  } else if (item.source === 'mangadex') {
    data = await getMangaDexChapters(item.id, 'ar');
  }
  return data?.chapters || [];
}

export async function getMergedChapters(mergedKey, seriesCacheDir, bundledDataDir = '') {
  const safeKey = String(mergedKey || '').replace(/[^a-z0-9\u0600-\u06ff_-]/gi, '');
  if (!safeKey) throw new Error('معرّف الدمج غير صالح');
  const fileName = `merged_${hashKey(safeKey)}.json`;
  const candidates = [path.join(seriesCacheDir, fileName)];
  if (bundledDataDir) candidates.push(path.join(bundledDataDir, 'merged', fileName));
  for (const p of candidates) {
    try {
      const data = JSON.parse(await fs.readFile(p, 'utf8'));
      if (Array.isArray(data?.chapters)) return data;
    } catch {}
  }
  throw new Error('انتهت صلاحية كاش الدمج — أعد تحميل القائمة الرئيسية');
}

/**
 * On-demand & automatic cross-source chapter filler: given ANY manga title & current chapters,
 * resolves Romaji/English/Arabic aliases and searches ALL 7 Arabic sources to stitch missing chapters in!
 */
export async function mergeChaptersAcrossAllSources({ title, currentItem, currentChapters = [], deps }) {
  const cleanName = cleanDisplayTitle(title);
  const targetKey = canonicalMangaKey(cleanName);
  if (!cleanName || !targetKey) {
    return { chapters: currentChapters, addedCount: 0, usedSources: [], completeness: evaluateChapterCompleteness(currentChapters) };
  }

  const { seriesCacheDir, getXsanoArabicSeries, searchMangaDex } = deps;
  const { allTerms } = await resolveSearchTerms(cleanName, searchMangaDex);
  const searchNames = [...new Set([cleanName, ...allTerms])].slice(0, 3);
  const targetKeys = new Set(searchNames.map((n) => canonicalMangaKey(n)).filter(Boolean));
  targetKeys.add(targetKey);

  const primarySearch = allTerms[0] || cleanName;
  const emptyList = { items: [] };
  const [onmaResList, mtResList, asqRes, fxRes, azRes, xsRes, mdRes] = await Promise.all([
    Promise.allSettled(searchNames.map((n) => withTimeout(listOnmaCatalog({ page: 1, q: n }), 3200, emptyList))),
    Promise.allSettled(searchNames.map((n) => withTimeout(listMangatimeCatalog({ page: 1, q: n, limit: 12 }), 3200, emptyList))),
    withTimeout(list3asqCatalog({ page: 1, q: primarySearch }), 3200, emptyList),
    withTimeout(listFareeqxCatalog({ page: 1, q: primarySearch }), 3200, emptyList),
    withTimeout(listAzoraCatalog({ page: 1, q: primarySearch }), 3200, emptyList),
    withTimeout(getXsanoArabicSeries(), 2500, emptyList),
    withTimeout(searchMangaDex(primarySearch, 'ar', { offset: 0, limit: 8 }), 3000, emptyList),
  ]);

  const matchedItems = [];
  const collect = (arr, forcedSource = null) => {
    for (const raw of arr || []) {
      const it = forcedSource ? { ...raw, source: forcedSource, sourceLabel: SOURCE_AR_NAMES[forcedSource] || forcedSource } : raw;
      if (isForeignLanguageEdition(it.title)) continue;
      const k = canonicalMangaKey(it.title);
      if (targetKeys.has(k)) {
        matchedItems.push(it);
      }
    }
  };

  for (const r of onmaResList) {
    if (r.status === 'fulfilled') collect(r.value.items, 'onma');
  }
  for (const r of mtResList) {
    if (r.status === 'fulfilled') collect(r.value.items, 'mangatime');
  }
  collect(asqRes.items);
  collect(fxRes.items);
  collect(azRes.items);
  collect(xsRes.items, 'xsano');
  collect(mdRes.items, 'mangadex');

  // Include current source chapters as baseline so we never lose already-loaded chapters
  const sourceEntries = [];
  if (currentChapters.length && currentItem) {
    sourceEntries.push({
      source: currentItem.source || '3asq',
      sourceLabel: currentItem.sourceLabel || SOURCE_AR_NAMES[currentItem.source] || 'عربي',
      chapters: currentChapters,
    });
  }

  // Deduplicate matched items by (source + id/url)
  const seenIds = new Set();
  const uniqueMatches = matchedItems.filter((it) => {
    const k = `${it.source}::${it.url || it.id}`;
    if (seenIds.has(k)) return false;
    seenIds.add(k);
    return true;
  });

  const fetched = await mapWithConcurrency(uniqueMatches, 5, async (it) => {
    const chapters = await withTimeout(fetchFullChaptersForItem(it, deps), 5500, []);
    return { source: it.source, sourceLabel: it.sourceLabel || SOURCE_AR_NAMES[it.source], chapters };
  });

  for (const f of fetched) {
    if (f && f.chapters?.length) sourceEntries.push(f);
  }

  const { chapters: merged, usedSources } = mergeChapterLists(sourceEntries);
  const completeness = evaluateChapterCompleteness(merged);
  const addedCount = Math.max(0, merged.length - currentChapters.length);

  const payload = {
    source: 'merged',
    mangaId: targetKey,
    title: cleanName,
    lang: 'ar',
    total: merged.length,
    addedCount,
    usedSources,
    chapters: merged,
    completeness,
  };
  await fs.writeFile(path.join(seriesCacheDir, `merged_${hashKey(targetKey)}.json`), JSON.stringify(payload), 'utf8').catch(() => {});
  return payload;
}

async function inspectAndMergeCanonicalGroups(candidates, deps, { allowSingleFastInspect = true } = {}) {
  const { seriesCacheDir, getXsanoChaptersByLabel, getMangaDexChapters } = deps;

  // 1. Filter out foreign editions and group candidates by strict canonical manga key
  const groups = new Map();
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    if (!item?.title || isForeignLanguageEdition(item.title)) continue;
    const key = canonicalMangaKey(item.title);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    const list = groups.get(key);
    const idKey = `${item.source}::${item.url || item.id}`;
    if (!list.some((x) => `${x.source}::${x.url || x.id}` === idKey)) {
      list.push({ ...item, _rank: i });
    }
  }

  const groupEntries = Array.from(groups.entries());

  // 2. Process every canonical group in parallel:
  //    - Multi-source / multi-edition groups: fetch full chapters of each & STITCH/MERGE missing chapters!
  //    - Single-source groups: fast 2-page completeness check!
  const evaluated = await mapWithConcurrency(groupEntries, 7, async ([key, items]) => {
    const primaryStatus = items.find((x) => x.status)?.status || '';

    if (items.length === 1 && allowSingleFastInspect) {
      const item = items[0];
      let comp = null;
      if (item.source === 'onma') {
        const chData = await getOnmaChapters(item.url || item.id, seriesCacheDir);
        comp = evaluateChapterCompleteness(chData?.chapters || [], { status: item.status });
      } else if (item.source === 'mangatime') {
        const chData = await withTimeout(getMangatimeChapters(item.url || item.id, seriesCacheDir), 8000, null);
        comp = chData ? evaluateChapterCompleteness(chData.chapters || [], { status: item.status }) : null;
      } else if (item.source === '3asq') {
        comp = await inspect3asqCompleteness(item.url || item.id, item.status);
      } else if (item.source === 'fareeqx') {
        comp = await inspectFareeqxCompleteness(item.url || item.id, item.status);
      } else if (item.source === 'azora') {
        const chData = await getAzoraChapters(item.url || item.id, seriesCacheDir);
        comp = evaluateChapterCompleteness(chData?.chapters || [], { status: item.status });
      } else if (item.source === 'xsano') {
        const chData = await getXsanoChaptersByLabel(item.id);
        comp = evaluateChapterCompleteness(chData?.chapters || [], { status: item.status });
      } else if (item.source === 'mangadex') {
        const chData = await getMangaDexChapters(item.id, 'ar');
        comp = evaluateChapterCompleteness(chData?.chapters || [], { status: item.status });
      }
      if (!comp || !comp.isComplete) return null;
      return {
        ...item,
        chapterCount: comp.chapterCount,
        minChapter: comp.minChapter,
        maxChapter: comp.maxChapter,
        coverage: comp.coverage,
      };
    }

    // MULTI-SOURCE / MULTI-EDITION GROUP -> STITCH MISSING CHAPTERS ACROSS SOURCES!
    const fetchedEntries = await mapWithConcurrency(items, 4, async (it) => {
      const chapters = await fetchFullChaptersForItem(it, deps);
      return { item: it, source: it.source, sourceLabel: it.sourceLabel || SOURCE_AR_NAMES[it.source], chapters };
    });

    const validEntries = fetchedEntries.filter((e) => e && e.chapters.length > 0);
    if (!validEntries.length) return null;

    const { chapters: merged, usedSources } = mergeChapterLists(validEntries);
    const comp = evaluateChapterCompleteness(merged, { status: primaryStatus });
    if (!comp.isComplete) return null;

    // Pick best representative metadata & cover (preferring cleaner title + highest chapter source cover)
    const sortedByCount = [...validEntries].sort((a, b) => b.chapters.length - a.chapters.length);
    const bestItem = sortedByCount.find((e) => e.item.coverUrl)?.item || sortedByCount[0].item;
    const arTitle = items.find((x) => x.arTitle)?.arTitle || '';
    const displayTitle = cleanDisplayTitle(bestItem.title) || bestItem.title;
    const year = items.find((x) => x.year)?.year || '';
    const tags = Array.from(new Set(items.flatMap((x) => x.tags || []))).slice(0, 2);

    // Did merging actually combine chapters from 2+ entries/sources?
    const trulyMerged = validEntries.length > 1 && merged.length > sortedByCount[0].chapters.length;
    if (!trulyMerged) {
      // Single winning edition already covers everything — no need for merged wrapper!
      return {
        ...sortedByCount[0].item,
        title: displayTitle,
        arTitle: arTitle || sortedByCount[0].item.arTitle,
        chapterCount: comp.chapterCount,
        minChapter: comp.minChapter,
        maxChapter: comp.maxChapter,
        coverage: comp.coverage,
      };
    }

    const distinctSourceNames = Array.from(new Set(usedSources.map((u) => u.label)));
    const mergedLabel =
      distinctSourceNames.length > 1
        ? `مدمج: ${distinctSourceNames.slice(0, 2).join(' + ')}`
        : `مدمج (${distinctSourceNames[0] || 'عربي'})`;

    const mergedPayload = {
      source: 'merged',
      mangaId: key,
      title: displayTitle,
      lang: 'ar',
      total: merged.length,
      usedSources,
      chapters: merged,
      completeness: comp,
    };
    await fs.writeFile(path.join(seriesCacheDir, `merged_${hashKey(key)}.json`), JSON.stringify(mergedPayload), 'utf8').catch(() => {});

    return {
      id: key,
      url: key,
      title: displayTitle,
      arTitle,
      year,
      status: primaryStatus,
      tags,
      coverUrl: bestItem.coverUrl,
      source: 'merged',
      sourceLabel: mergedLabel,
      mergedSourcesCount: validEntries.length,
      usedSources,
      chapterCount: comp.chapterCount,
      minChapter: comp.minChapter,
      maxChapter: comp.maxChapter,
      coverage: comp.coverage,
      _rank: Math.min(...items.map((x) => x._rank)),
    };
  });

  const passed = evaluated.filter(Boolean);
  return {
    totalGroups: groupEntries.length,
    passed,
    mergedCount: passed.filter((x) => x.source === 'merged').length,
  };
}

export async function getVerifiedCompleteCatalog({
  seriesCacheDir,
  bundledDataDir = '',
  getXsanoArabicSeries,
  getXsanoChaptersByLabel,
  searchMangaDex,
  getMangaDexChapters,
  offset = 0,
  limit = 36,
  q = '',
  tag = '',
  format = '',
  status = '',
  sort = 'popular',
  forceRefresh = false,
}) {
  const deps = {
    seriesCacheDir,
    getXsanoArabicSeries,
    getXsanoChaptersByLabel,
    searchMangaDex,
    getMangaDexChapters,
  };
  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeLimit = Math.min(60, Math.max(12, Number(limit) || 36));

  // If user is searching across ALL Arabic sources on the "Complete" tab:
  if (q && q.trim()) {
    const term = q.trim();
    const [mtRes, asqRes, fxRes, azRes, xsRes, mdRes] = await Promise.allSettled([
      withTimeout(listMangatimeCatalog({ page: 1, q: term, limit: 6 }), 4500, { items: [] }),
      list3asqCatalog({ page: 1, q: term }),
      listFareeqxCatalog({ page: 1, q: term }),
      listAzoraCatalog({ page: 1, q: term }),
      getXsanoArabicSeries(),
      searchMangaDex(term, 'ar', { offset: 0, limit: 12 }),
    ]);

    const rawCandidates = [];
    if (mtRes.status === 'fulfilled') rawCandidates.push(...(mtRes.value.items || []).slice(0, 6));
    if (asqRes.status === 'fulfilled') rawCandidates.push(...(asqRes.value.items || []).slice(0, 10));
    if (fxRes.status === 'fulfilled') rawCandidates.push(...(fxRes.value.items || []).slice(0, 10));
    if (azRes.status === 'fulfilled') rawCandidates.push(...(azRes.value.items || []).slice(0, 10));
    if (xsRes.status === 'fulfilled') {
      const xsMatched = (xsRes.value.items || [])
        .filter((x) => `${x.title} ${x.id}`.toLowerCase().includes(term.toLowerCase()))
        .map((x) => ({ ...x, source: 'xsano', sourceLabel: 'xsano-manga' }));
      rawCandidates.push(...xsMatched);
    }
    if (mdRes.status === 'fulfilled') {
      rawCandidates.push(
        ...(mdRes.value.items || []).slice(0, 10).map((x) => ({
          ...x,
          source: 'mangadex',
          sourceLabel: 'MangaDex عربي',
        }))
      );
    }

    const { totalGroups, passed, mergedCount } = await inspectAndMergeCanonicalGroups(rawCandidates, deps);
    const sorted = passed.sort((a, b) => b.chapterCount - a.chapterCount).map(({ _rank, ...rest }) => rest);

    const slice = sorted.slice(safeOffset, safeOffset + safeLimit);
    return {
      source: 'complete',
      total: sorted.length,
      inspectedCount: totalGroups,
      excludedCount: Math.max(0, totalGroups - sorted.length),
      mergedCount,
      offset: safeOffset,
      limit: safeLimit,
      hasMore: safeOffset + slice.length < sorted.length,
      items: slice,
    };
  }

  // Landing page verified & cross-source-merged catalog (6-hour disk cache + bundled cold-start seed for Vercel!)
  const cachePath = path.join(seriesCacheDir, 'verified_merged_ar_v6.json');
  let cachedPayload = null;
  if (!forceRefresh) {
    // Prefer bundled enriched seed if disk cache lacks genre tags
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 6 * 3600 * 1000) {
        const parsed = JSON.parse(await fs.readFile(cachePath, 'utf8'));
        if (Array.isArray(parsed?.items) && parsed.items.length >= 10 && Array.isArray(parsed.items[0]?.genres)) {
          cachedPayload = parsed;
        }
      }
    } catch {}

    // Instant cold-start seed from bundled data/verified_complete_ar.json (enriched with official genres & format!)
    if (!cachedPayload && bundledDataDir) {
      try {
        const seedPath = path.join(bundledDataDir, 'verified_complete_ar.json');
        const parsed = JSON.parse(await fs.readFile(seedPath, 'utf8'));
        if (Array.isArray(parsed?.items) && parsed.items.length >= 10) {
          cachedPayload = parsed;
        }
      } catch {}
    }
  }

  if (!cachedPayload) {
    if (!verifiedBuildInFlight) {
      verifiedBuildInFlight = (async () => {
        // Fetch rich candidate pool across ALL Arabic sources in parallel (including MangaTime & fareeqx blockbusters!)
        const [mt1, mt2, asq1, asq2, asq3, asq4, fxHome, fx2, fx3, az1, az2, xsList, mdList] = await Promise.allSettled([
          withTimeout(listMangatimeCatalog({ page: 1, sort: 'popular', limit: 36 }), 8000, { items: [] }),
          withTimeout(listMangatimeCatalog({ page: 2, sort: 'popular', limit: 36 }), 8000, { items: [] }),
          list3asqCatalog({ page: 1, sort: 'popular' }),
          list3asqCatalog({ page: 2, sort: 'popular' }),
          list3asqCatalog({ page: 3, sort: 'popular' }),
          list3asqCatalog({ page: 4, sort: 'popular' }),
          listFareeqxHomepage(),
          listFareeqxCatalog({ page: 2 }),
          listFareeqxCatalog({ page: 3 }),
          listAzoraCatalog({ page: 1 }),
          listAzoraCatalog({ page: 2 }),
          getXsanoArabicSeries(),
          searchMangaDex('', 'ar', { offset: 0, limit: 24, sort: 'popular' }),
        ]);

        const candidates = [];
        for (const r of [mt1, mt2, fxHome, asq1, asq2, asq3, asq4, fx2, fx3, az1, az2]) {
          if (r.status === 'fulfilled') candidates.push(...(r.value.items || []));
        }
        if (xsList.status === 'fulfilled') {
          candidates.push(
            ...(xsList.value.items || []).map((x) => ({
              ...x,
              source: 'xsano',
              sourceLabel: 'xsano-manga',
            }))
          );
        }
        if (mdList.status === 'fulfilled') {
          candidates.push(
            ...(mdList.value.items || []).map((x) => ({
              ...x,
              source: 'mangadex',
              sourceLabel: 'MangaDex عربي',
            }))
          );
        }

        const { totalGroups, passed, mergedCount } = await inspectAndMergeCanonicalGroups(candidates, deps);

        const finalItems = passed
          .sort((a, b) => {
            const bonus = (x) => (x.source === 'merged' ? 50 : x.source === '3asq' ? 30 : x.source === 'azora' ? 25 : x.source === 'xsano' ? 20 : 10);
            const scoreA = Math.min(450, a.chapterCount) + bonus(a);
            const scoreB = Math.min(450, b.chapterCount) + bonus(b);
            return scoreB - scoreA;
          })
          .map(({ _rank, ...rest }) => rest);

        const built = {
          builtAt: new Date().toISOString(),
          inspectedCount: totalGroups,
          excludedCount: Math.max(0, totalGroups - finalItems.length),
          mergedCount,
          total: finalItems.length,
          items: finalItems,
        };
        await fs.writeFile(cachePath, JSON.stringify(built), 'utf8').catch(() => {});
        return built;
      })().finally(() => {
        verifiedBuildInFlight = null;
      });
    }
    cachedPayload = await verifiedBuildInFlight;
  }

  const safeStatus = ['ongoing', 'completed', 'hiatus'].includes(String(status || '').toLowerCase())
    ? String(status).toLowerCase()
    : '';
  let allItems = [...(cachedPayload.items || [])];
  if (tag) {
    allItems = allItems.filter((it) => Array.isArray(it.genres) && it.genres.includes(tag));
  }
  if (format === 'manga' || format === 'manhwa') {
    // fareeqx / azora only host Korean & Chinese webtoons, so they always count as manhwa.
    const formatOf = (it) => (it.source === 'fareeqx' || it.source === 'azora') ? 'manhwa' : (it.format || 'manga');
    allItems = allItems.filter((it) => formatOf(it) === format);
  }
  if (safeStatus) {
    allItems = allItems.filter((it) => String(it.status || '').toLowerCase() === safeStatus);
  }
  if (sort === 'most_chapters') {
    allItems.sort((a, b) => (b.chapterCount || 0) - (a.chapterCount || 0));
  } else if (sort === 'short') {
    allItems.sort((a, b) => (a.chapterCount || 9999) - (b.chapterCount || 9999));
  } else if (sort === 'rating') {
    const numScore = (x) => Number(String(x.year || '').match(/\d+(?:\.\d+)?/)?.[0] || 0);
    allItems.sort((a, b) => numScore(b) - numScore(a) || (b.chapterCount || 0) - (a.chapterCount || 0));
  }

  const slice = allItems.slice(safeOffset, safeOffset + safeLimit);
  const includeFeatured = !tag && !format && !safeStatus && safeOffset === 0 && Array.isArray(cachedPayload.featured);
  return {
    source: 'complete',
    total: allItems.length,
    inspectedCount: cachedPayload.inspectedCount || allItems.length,
    excludedCount: cachedPayload.excludedCount || 0,
    mergedCount: cachedPayload.mergedCount || 0,
    offset: safeOffset,
    limit: safeLimit,
    hasMore: safeOffset + slice.length < allItems.length,
    featured: includeFeatured ? cachedPayload.featured : undefined,
    items: slice,
  };
}

/**
 * Smart "اختر لي" recommender powered by the verified-complete Arabic catalog.
 * Matches mood genres, chapter length & format, with graceful relaxation if strict filters are too narrow.
 */
export async function recommendVerifiedCatalog({
  bundledDataDir = '',
  seriesCacheDir = '',
  genres = [],
  length = '',
  format = '',
  status = '',
  exclude = [],
  limit = 3,
} = {}) {
  let pool = [];
  const tryRead = async (p) => {
    try {
      const parsed = JSON.parse(await fs.readFile(p, 'utf8'));
      return Array.isArray(parsed?.items) ? parsed.items : [];
    } catch {
      return [];
    }
  };
  if (bundledDataDir) {
    pool = await tryRead(path.join(bundledDataDir, 'verified_complete_ar.json'));
  }
  if (!pool.length && seriesCacheDir) {
    pool = await tryRead(path.join(seriesCacheDir, 'verified_merged_ar_v6.json'));
  }

  const safeGenres = (Array.isArray(genres) ? genres : [])
    .map((g) => String(g || '').toLowerCase().replace(/[^a-z]/g, ''))
    .filter(Boolean)
    .slice(0, 6);
  const safeLength = ['short', 'medium', 'epic'].includes(String(length || '').toLowerCase())
    ? String(length).toLowerCase()
    : '';
  const safeFormat = ['manga', 'manhwa'].includes(String(format || '').toLowerCase())
    ? String(format).toLowerCase()
    : '';
  const safeStatus = ['ongoing', 'completed', 'hiatus'].includes(String(status || '').toLowerCase())
    ? String(status).toLowerCase()
    : '';
  const safeExclude = new Set(
    (Array.isArray(exclude) ? exclude : []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 40)
  );
  const safeLimit = Math.min(6, Math.max(1, Number(limit) || 3));

  const formatOf = (it) => (it.source === 'fareeqx' || it.source === 'azora') ? 'manhwa' : (it.format || 'manga');
  const matchesLength = (it) => {
    const ch = Number(it.chapterCount) || 0;
    if (safeLength === 'short') return ch > 0 && ch < 80;
    if (safeLength === 'medium') return ch >= 80 && ch <= 250;
    if (safeLength === 'epic') return ch > 250;
    return true;
  };
  const matchesGenres = (it) => {
    if (!safeGenres.length) return true;
    const g = Array.isArray(it.genres) ? it.genres : [];
    return safeGenres.some((want) => g.includes(want));
  };
  const matchesFormat = (it) => (!safeFormat || formatOf(it) === safeFormat);
  const matchesStatus = (it) => (!safeStatus || String(it.status || '').toLowerCase() === safeStatus);
  const notExcluded = (it) => !safeExclude.has(String(it.id || it.url || ''));

  const pickShuffled = (list, n) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  };

  // Strict match first; gracefully relax length -> status -> exclude if pool has < limit items
  let relaxed = false;
  let candidates = pool.filter((it) => notExcluded(it) && matchesGenres(it) && matchesFormat(it) && matchesLength(it) && matchesStatus(it));
  if (candidates.length < safeLimit && safeLength) {
    relaxed = true;
    candidates = pool.filter((it) => notExcluded(it) && matchesGenres(it) && matchesFormat(it) && matchesStatus(it));
  }
  if (candidates.length < safeLimit && safeStatus) {
    relaxed = true;
    candidates = pool.filter((it) => notExcluded(it) && matchesGenres(it) && matchesFormat(it));
  }
  if (candidates.length < safeLimit && safeGenres.length) {
    relaxed = true;
    candidates = pool.filter((it) => notExcluded(it) && matchesFormat(it));
  }
  if (candidates.length < safeLimit) {
    relaxed = true;
    candidates = pool.filter((it) => matchesGenres(it) && matchesFormat(it));
  }
  if (candidates.length < safeLimit) {
    candidates = pool;
  }

  // Score slightly toward higher genre overlap while keeping picks fresh via shuffle
  const scored = candidates.map((it) => {
    const g = Array.isArray(it.genres) ? it.genres : [];
    const overlap = safeGenres.reduce((acc, want) => acc + (g.includes(want) ? 1 : 0), 0);
    return { it, score: overlap * 10 + Math.random() * 8 + (it.coverUrl ? 2 : 0) };
  });
  scored.sort((a, b) => b.score - a.score);
  const topWindow = scored.slice(0, Math.max(safeLimit * 4, 12)).map((x) => x.it);
  const items = pickShuffled(topWindow, safeLimit);

  return {
    totalPool: candidates.length,
    relaxed,
    items,
  };
}

const DAY_AR = {
  saturday: 'السبت',
  sunday: 'الأحد',
  monday: 'الإثنين',
  tuesday: 'الثلاثاء',
  wednesday: 'الأربعاء',
  thursday: 'الخميس',
  friday: 'الجمعة',
};

const ORIG_LANG_AR = {
  ja: 'اليابان',
  ko: 'كوريا',
  zh: 'الصين',
  'zh-hk': 'الصين',
  en: 'إنجليزي',
};

const GENRE_NAME_TO_KEY = {
  'أكشن': 'action',
  action: 'action',
  'مغامرة': 'adventure',
  'مغامرات': 'adventure',
  adventure: 'adventure',
  'كوميديا': 'comedy',
  'كوميدية': 'comedy',
  comedy: 'comedy',
  'دراما': 'drama',
  drama: 'drama',
  'فانتازيا': 'fantasy',
  fantasy: 'fantasy',
  'تاريخي': 'historical',
  'تاريخية': 'historical',
  historical: 'historical',
  'رعب': 'horror',
  horror: 'horror',
  'فنون قتالية': 'martial',
  'فنون-قتالية': 'martial',
  'martial arts': 'martial',
  'غموض': 'mystery',
  mystery: 'mystery',
  'نفسي': 'psychological',
  'نفسية': 'psychological',
  psychological: 'psychological',
  'رومانسي': 'romance',
  'رومانسية': 'romance',
  romance: 'romance',
  'خيال علمي': 'scifi',
  'خيال-علمي': 'scifi',
  'sci-fi': 'scifi',
  'شريحة حياة': 'slice',
  'شريحة من الحياة': 'slice',
  'شريحة-من-الحياة': 'slice',
  'slice of life': 'slice',
  'رياضة': 'sports',
  'رياضية': 'sports',
  sports: 'sports',
};

const KEY_TO_AR_GENRE = {
  action: 'أكشن',
  adventure: 'مغامرة',
  comedy: 'كوميديا',
  drama: 'دراما',
  fantasy: 'فانتازيا',
  historical: 'تاريخي',
  horror: 'رعب',
  martial: 'فنون قتالية',
  mystery: 'غموض',
  psychological: 'نفسي',
  romance: 'رومانسي',
  scifi: 'خيال علمي',
  slice: 'شريحة حياة',
  sports: 'رياضة',
};

function mapGenreTag(rawLabel) {
  const label = stripTags(String(rawLabel || '')).trim();
  if (!label) return null;
  const key = GENRE_NAME_TO_KEY[label.toLowerCase()] || GENRE_NAME_TO_KEY[label] || '';
  return { label: key && /^[a-z\s-]+$/i.test(label) ? (KEY_TO_AR_GENRE[key] || label) : label, key };
}

function formatMangatimeSchedule(sched) {
  if (!sched || !Array.isArray(sched.days) || !sched.days.length) return '';
  const days = sched.days
    .map((d) => DAY_AR[String(d || '').toLowerCase()])
    .filter(Boolean);
  if (!days.length) return '';
  return `ينزل كل ${days.join(' و')}`;
}

function normTitleForMatch(raw) {
  return cleanDisplayTitle(String(raw || ''))
    .toLowerCase()
    .replace(/^\([^)]*\)\s*/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
}

function mapMangatimeDetailToInfo(series) {
  if (!series) return null;
  const genres = [];
  const seenG = new Set();
  for (const g of Array.isArray(series.genres) ? series.genres : []) {
    const rawName = typeof g === 'string' ? g : (g?.name || g?.slug || '');
    const mapped = mapGenreTag(rawName);
    if (mapped && !seenG.has(mapped.label)) {
      seenG.add(mapped.label);
      genres.push(mapped);
    }
  }
  const altTitles = [];
  const seenAlt = new Set();
  for (const a of Array.isArray(series.alternativeTitles) ? series.alternativeTitles : []) {
    const t = stripTags(String(typeof a === 'string' ? a : (a?.title || ''))).trim();
    if (t && !seenAlt.has(t.toLowerCase())) {
      seenAlt.add(t.toLowerCase());
      altTitles.push(t);
    }
  }
  const rawBanner = absMangatimeUrl(series.bannerUrl);
  const rawCover = absMangatimeUrl(series.coverUrl);
  const ratingNum = Number(series?.stats?.rating);
  const ratingCount = Number(series?.stats?.ratingCount) || 0;
  const views = Number(series?.stats?.views) || 0;
  const statusRaw = String(series.status || '').toLowerCase();
  const status = ['ongoing', 'completed', 'hiatus', 'cancelled'].includes(statusRaw) ? statusRaw : '';
  const origLang = String(series.originalLanguage || '').toLowerCase();
  return {
    title: stripTags(String(series.nameEn || series.title || '')).trim(),
    arTitle: stripTags(String(series.nameAr || '')).trim(),
    description: stripTags(String(series.description || '')).replace(/\s+/g, ' ').trim(),
    author: stripTags(String(series.author || '')).trim(),
    artist: stripTags(String(series.artist || '')).trim(),
    year: series.year ? String(series.year) : '',
    status,
    rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Number(ratingNum.toFixed(1)) : null,
    ratingCount,
    views,
    releaseSchedule: formatMangatimeSchedule(series.releaseSchedule),
    origin: ORIG_LANG_AR[origLang] || '',
    bannerUrl: rawBanner ? makeProxyCover(rawBanner, `${MT_BASE}/`) : '',
    coverUrl: rawCover ? makeProxyCover(rawCover, `${MT_BASE}/`) : '',
    genres: genres.slice(0, 10),
    altTitles: altTitles.slice(0, 6),
    format: normalizeMangatimeType(series.type) === 'manga' ? 'manga' : 'manhwa',
  };
}

async function fetchMangaDexSeriesInfo(mangaId, titleFallback = '') {
  const MD_HEADERS = {
    'User-Agent': 'MangaMotionStudio/2.0 (https://github.com/dadireal/manga-motion-studio)',
    Accept: 'application/json',
  };
  let m = null;
  if (/^[0-9a-f-]{32,40}$/i.test(mangaId)) {
    const r = await fetch(`https://api.mangadex.org/manga/${mangaId}?includes[]=author&includes[]=artist&includes[]=cover_art`, {
      headers: MD_HEADERS,
      signal: AbortSignal.timeout(5500),
    });
    if (r.ok) {
      const j = await r.json();
      m = j?.data || null;
    }
  } else if (titleFallback) {
    const qs = new URLSearchParams({
      title: titleFallback.slice(0, 100),
      limit: '5',
      'contentRating[]': 'safe',
    });
    qs.append('includes[]', 'author');
    qs.append('includes[]', 'artist');
    const r = await fetch(`https://api.mangadex.org/manga?${qs.toString()}`, {
      headers: MD_HEADERS,
      signal: AbortSignal.timeout(3500),
    });
    if (r.ok) {
      const j = await r.json();
      const targetNorm = normTitleForMatch(titleFallback);
      const list = Array.isArray(j?.data) ? j.data : [];
      m = list.find((cand) => {
        const titles = [
          ...Object.values(cand?.attributes?.title || {}),
          ...(cand?.attributes?.altTitles || []).flatMap((o) => Object.values(o || {})),
        ];
        return titles.some((t) => normTitleForMatch(t) === targetNorm);
      }) || null;
    }
  }
  if (!m?.attributes) return null;
  const attr = m.attributes;
  const descObj = attr.description || {};
  const rawDesc = String(descObj.ar || descObj.en || Object.values(descObj)[0] || '');
  const desc = stripTags(rawDesc)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`~#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const rels = Array.isArray(m.relationships) ? m.relationships : [];
  const author = rels.find((r) => r.type === 'author')?.attributes?.name || '';
  const artist = rels.find((r) => r.type === 'artist')?.attributes?.name || '';
  const genres = [];
  const seenG = new Set();
  for (const t of Array.isArray(attr.tags) ? attr.tags : []) {
    const en = t?.attributes?.name?.en || '';
    const mapped = mapGenreTag(en);
    if (mapped && !seenG.has(mapped.label)) {
      seenG.add(mapped.label);
      genres.push(mapped);
    }
  }
  const altTitles = [];
  const seenAlt = new Set();
  for (const o of Array.isArray(attr.altTitles) ? attr.altTitles : []) {
    for (const v of Object.values(o || {})) {
      const s = stripTags(String(v || '')).trim();
      if (s && !seenAlt.has(s.toLowerCase())) {
        seenAlt.add(s.toLowerCase());
        altTitles.push(s);
      }
    }
  }
  const origLang = String(attr.originalLanguage || '').toLowerCase();
  const statusRaw = String(attr.status || '').toLowerCase();
  return {
    title: Object.values(attr.title || {})[0] || '',
    arTitle: attr.title?.ar || '',
    description: desc,
    author: stripTags(String(author)).trim(),
    artist: stripTags(String(artist)).trim(),
    year: attr.year ? String(attr.year) : '',
    status: ['ongoing', 'completed', 'hiatus', 'cancelled'].includes(statusRaw) ? statusRaw : '',
    rating: null,
    ratingCount: 0,
    views: 0,
    releaseSchedule: '',
    origin: ORIG_LANG_AR[origLang] || '',
    bannerUrl: '',
    coverUrl: '',
    genres: genres.slice(0, 10),
    altTitles: altTitles.slice(0, 6),
    format: origLang === 'ko' || origLang === 'zh' || origLang === 'zh-hk' ? 'manhwa' : 'manga',
  };
}

const seriesInfoMemCache = new Map();
const SERIES_INFO_MEM_MAX = 200;
const SERIES_INFO_MEM_TTL_MS = 20 * 60 * 1000;

function getMemSeriesInfo(key) {
  const hit = seriesInfoMemCache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.ts > SERIES_INFO_MEM_TTL_MS) {
    seriesInfoMemCache.delete(key);
    return undefined;
  }
  return hit.value; // may be null (negative cache hit)
}

function setMemSeriesInfo(key, value) {
  if (seriesInfoMemCache.size >= SERIES_INFO_MEM_MAX) {
    const firstK = seriesInfoMemCache.keys().next().value;
    if (firstK) seriesInfoMemCache.delete(firstK);
  }
  seriesInfoMemCache.set(key, { ts: Date.now(), value });
}

/**
 * Unified Series Metadata + Similar Picks endpoint backend:
 * Fetches rich Arabic synopsis, author/artist, year, release day, banner & genres
 * strictly from trusted MangaTime/MangaDex APIs + bundled verified catalog (zero SSRF).
 */
export async function getSeriesMetadata({
  source = '',
  id = '',
  title = '',
  seriesCacheDir = '',
  bundledDataDir = '',
} = {}) {
  const safeSrc = String(source || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
  const safeId = String(id || '').trim().slice(0, 320);
  const safeTitle = stripTags(String(title || '')).trim().slice(0, 140);

  // Load bundled verified catalog for instant fallback + similar-works matching
  let verifiedPool = [];
  let bundledFeatured = [];
  if (bundledDataDir) {
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(bundledDataDir, 'verified_complete_ar.json'), 'utf8'));
      if (Array.isArray(parsed?.items)) verifiedPool = parsed.items;
      if (Array.isArray(parsed?.featured)) bundledFeatured = parsed.featured;
    } catch {}
  }

  const targetNorm = normTitleForMatch(safeTitle);
  const localHit =
    bundledFeatured.find((x) => (safeId && (x.id === safeId || x.url === safeId)) || (targetNorm && normTitleForMatch(x.title) === targetNorm)) ||
    verifiedPool.find((x) => (safeId && (x.id === safeId || x.url === safeId)) || (targetNorm && normTitleForMatch(x.title) === targetNorm)) ||
    null;

  const cacheKey = `v1::${safeSrc}::${safeId || targetNorm}`;
  const cachePath = seriesCacheDir ? path.join(seriesCacheDir, `series_info_${hashKey(cacheKey)}.json`) : '';

  let remoteInfo = getMemSeriesInfo(cacheKey);
  const hasMemHit = remoteInfo !== undefined;
  if (!hasMemHit) remoteInfo = null;

  if (!hasMemHit && cachePath) {
    try {
      const stat = await fs.stat(cachePath);
      if (Date.now() - stat.mtimeMs < 24 * 3600 * 1000) {
        remoteInfo = JSON.parse(await fs.readFile(cachePath, 'utf8'));
        setMemSeriesInfo(cacheKey, remoteInfo);
      }
    } catch {}
  }

  if (!hasMemHit && !remoteInfo) {
    try {
      if (safeSrc === 'mangatime') {
        const ref = parseMangatimeSeriesRef(safeId);
        if (ref?.slug) {
          const s = await withTimeout(mtTrpc('content.getSeriesBySlug', { slug: ref.slug }, 6000), 6500, null);
          remoteInfo = mapMangatimeDetailToInfo(s);
        }
      } else if (safeSrc === 'mangadex' && /^[0-9a-f-]{32,40}$/i.test(safeId)) {
        remoteInfo = await withTimeout(fetchMangaDexSeriesInfo(safeId, ''), 6000, null);
      } else {
        // Cross-source Arabic enrichment for 3asq / azora / fareeqx / onma / xsano / merged:
        // Try fast MangaTime title lookup first (for Arabic synopsis + schedule + banner), then MangaDex fallback.
        const lookupTitle = cleanDisplayTitle(safeTitle || localHit?.title || '').replace(/^\([^)]*\)\s*/g, '').trim();
        if (lookupTitle.length >= 2) {
          const mtSearch = await withTimeout(
            mtTrpc('search.searchSeries', { query: lookupTitle, filters: {}, limit: 5, page: 1, sortBy: 'relevance', sortOrder: 'desc' }, 3000),
            3400,
            null
          );
          const lookupNorm = normTitleForMatch(lookupTitle);
          const mtMatch = (mtSearch?.results || []).find((cand) => {
            const cEn = normTitleForMatch(cand.nameEn || cand.title || '');
            const cAr = normTitleForMatch(cand.nameAr || '');
            return (cEn && cEn === lookupNorm) || (cAr && cAr === lookupNorm);
          });
          if (mtMatch?.slug) {
            const s = await withTimeout(mtTrpc('content.getSeriesBySlug', { slug: mtMatch.slug }, 3500), 3800, null);
            remoteInfo = mapMangatimeDetailToInfo(s);
          }
          if (!remoteInfo) {
            remoteInfo = await withTimeout(fetchMangaDexSeriesInfo('', lookupTitle), 3800, null);
          }
        }
      }
    } catch {}

    // Cache both hits and misses in bounded in-memory LRU; only persist positive hits to disk
    setMemSeriesInfo(cacheKey, remoteInfo || null);
    if (remoteInfo && cachePath) {
      await fs.writeFile(cachePath, JSON.stringify(remoteInfo), 'utf8').catch(() => {});
    }
  }

  // Merge remote metadata with bundled verified metadata cleanly
  const mergedGenres = [];
  const seenGenreLabels = new Set();
  const addGenre = (g) => {
    const mapped = typeof g === 'string' ? mapGenreTag(g) : g;
    if (mapped && mapped.label && !seenGenreLabels.has(mapped.label)) {
      seenGenreLabels.add(mapped.label);
      mergedGenres.push(mapped);
    }
  };
  for (const g of remoteInfo?.genres || []) addGenre(g);
  for (const g of localHit?.genres || []) addGenre(KEY_TO_AR_GENRE[g] || g);
  for (const g of localHit?.tags || []) addGenre(g);

  const genreWeights = new Map();
  mergedGenres.forEach((g, idx) => {
    if (g.key && !genreWeights.has(g.key)) {
      genreWeights.set(g.key, idx === 0 ? 7 : idx === 1 ? 5 : 3);
    }
  });
  const targetFormat = remoteInfo?.format || localHit?.format || '';

  // Compute up to 6 diverse Similar Works from the verified-complete Arabic pool (0ms!)
  const excludeNorms = new Set([targetNorm, normTitleForMatch(remoteInfo?.title || ''), normTitleForMatch(localHit?.title || '')].filter(Boolean));
  const franchiseKey = (t) =>
    cleanDisplayTitle(String(t || ''))
      .toLowerCase()
      .replace(/^\([^)]*\)\s*/g, '')
      .replace(/[^a-z0-9\u0600-\u06ff\s]+/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .join(' ');

  const rankedSimilar = verifiedPool
    .filter((cand) => {
      if (safeId && (cand.id === safeId || cand.url === safeId)) return false;
      const cn = normTitleForMatch(cand.title);
      return !cn || !excludeNorms.has(cn);
    })
    .map((cand) => {
      const cg = Array.isArray(cand.genres) ? cand.genres : [];
      const overlap = cg.reduce((acc, k) => acc + (genreWeights.get(k) || 0), 0);
      const fmtBonus = targetFormat && cand.format === targetFormat ? 2 : 0;
      const chBonus = Math.min(2, (Number(cand.chapterCount) || 0) / 300);
      return { cand, score: overlap + fmtBonus + chBonus };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score);

  const similar = [];
  const seenFranchise = new Set(
    [franchiseKey(safeTitle), franchiseKey(remoteInfo?.title || ''), franchiseKey(localHit?.title || '')].filter(Boolean)
  );
  for (const { cand } of rankedSimilar) {
    const fk = franchiseKey(cand.title);
    if (fk && seenFranchise.has(fk)) continue;
    if (fk) seenFranchise.add(fk);
    similar.push(cand);
    if (similar.length >= 6) break;
  }

  const finalTitle = remoteInfo?.title || localHit?.title || safeTitle;
  const finalArTitle = remoteInfo?.arTitle || localHit?.arTitle || '';
  const mainTitleSet = new Set([finalTitle, finalArTitle].map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
  const cleanAltTitles = (remoteInfo?.altTitles || [])
    .filter((alt) => !mainTitleSet.has(String(alt || '').trim().toLowerCase()))
    .slice(0, 6);

  return {
    source: safeSrc || localHit?.source || '',
    title: finalTitle,
    arTitle: finalArTitle,
    description: remoteInfo?.description || localHit?.description || '',
    author: remoteInfo?.author || localHit?.author || '',
    artist: remoteInfo?.artist || '',
    year: remoteInfo?.year || (localHit?.year && !String(localHit.year).includes('⭐') ? String(localHit.year) : ''),
    status: remoteInfo?.status || localHit?.status || '',
    rating: remoteInfo?.rating ?? (Number(String(localHit?.year || '').match(/⭐\s*(\d+(?:\.\d+)?)/)?.[1]) || null),
    ratingCount: remoteInfo?.ratingCount || 0,
    views: remoteInfo?.views || 0,
    releaseSchedule: remoteInfo?.releaseSchedule || '',
    origin: remoteInfo?.origin || '',
    bannerUrl: remoteInfo?.bannerUrl || localHit?.bannerUrl || '',
    coverUrl: remoteInfo?.coverUrl || localHit?.coverUrl || '',
    genres: mergedGenres.slice(0, 10),
    altTitles: cleanAltTitles,
    similar,
  };
}

/**
 * Unified "الكل" (All Sources) catalog & search:
 * Resolves Arabic/English aliases automatically and queries ALL 7 Arabic sources in parallel!
 */
export async function listAllSourcesCatalog({
  getXsanoArabicSeries,
  searchMangaDex,
  page = 1,
  q = '',
  sort = 'popular',
  lang = 'ar',
  tag = '',
  format = '',
  status = '',
}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeStatus = ['ongoing', 'completed', 'hiatus'].includes(String(status || '').toLowerCase())
    ? String(status).toLowerCase()
    : '';
  const term = String(q || '').trim();
  const memKey = `all::${safePage}::${sort}::${lang}::${tag}::${format}::${safeStatus}::${term.toLowerCase()}`;
  const cachedAll = getMemCachedCatalog(memKey);
  if (cachedAll) return cachedAll;

  const mdOffset = (safePage - 1) * 16;

  // Smart Arabic/English title resolution so typing "فجر يونا" or "ون بيس" searches ALL English-indexed Arabic sites too!
  const resolved = term ? await withTimeout(resolveSearchTerms(term, searchMangaDex), 1800, { primaryEn: term, allTerms: [term] }) : { primaryEn: '', allTerms: [] };
  const enTerm = resolved.primaryEn || term;
  const searchVariants = resolved.allTerms.length ? resolved.allTerms.slice(0, 2) : [term];

  // Tight 2.4s per-source timeout + format, status & genre routing across all 7 sources!
  const emptySrc = { items: [], hasMore: false };
  const skipMangaHubs = format === 'manhwa';
  const skipManhwaHubs = format === 'manga';
  const skipStatusBlindHubs = Boolean(safeStatus && !term);
  const mtQueries = term
    ? [...new Set([term, ...searchVariants].map((t) => String(t || '').trim()).filter(Boolean))].slice(0, 3)
    : [''];

  const [onmaResList, mtResList, asqRes, azRes, fxRes, xsRes, mdRes] = await Promise.all([
    skipMangaHubs || skipStatusBlindHubs
      ? Promise.resolve([])
      : term
        ? Promise.allSettled(searchVariants.map((t) => withTimeout(listOnmaCatalog({ page: safePage, q: t, sort, tag }), 2300, emptySrc)))
        : Promise.allSettled([withTimeout(listOnmaCatalog({ page: safePage, q: '', sort, tag }), 2300, emptySrc)]),
    Promise.allSettled(
      mtQueries.map((t) =>
        withTimeout(listMangatimeCatalog({ page: safePage, q: t, sort, tag, format, status: safeStatus, limit: 16 }), 2600, emptySrc)
      )
    ),
    skipMangaHubs || skipStatusBlindHubs ? Promise.resolve(emptySrc) : withTimeout(list3asqCatalog({ page: safePage, q: enTerm, sort, tag }), 2400, emptySrc),
    skipManhwaHubs || skipStatusBlindHubs || (tag && !term) ? Promise.resolve(emptySrc) : withTimeout(listAzoraCatalog({ page: safePage, q: enTerm }), 2400, emptySrc),
    skipManhwaHubs || skipStatusBlindHubs || (term && safePage > 1)
      ? Promise.resolve(emptySrc)
      : withTimeout(listFareeqxCatalog({ page: safePage, q: enTerm, tag }), 2400, emptySrc),
    skipMangaHubs || (tag && !term) || safePage > 1 ? Promise.resolve({ items: [] }) : withTimeout(getXsanoArabicSeries(), 1800, { items: [] }),
    withTimeout(searchMangaDex(term, lang, { offset: mdOffset, limit: 16, sort, tag, status: safeStatus }), 2300, emptySrc),
  ]);

  const buckets = [];
  const countsBySource = {};

  const matchesSafeStatus = (x) => !safeStatus || String(x.status || '').toLowerCase() === safeStatus;

  const onmaList = [];
  const onmaSeen = new Set();
  let onmaHasMore = false;
  for (const r of onmaResList) {
    if (r.status === 'fulfilled') {
      if (r.value.hasMore) onmaHasMore = true;
      for (const it of r.value.items || []) {
        if (!onmaSeen.has(it.url) && matchesSafeStatus(it)) {
          onmaSeen.add(it.url);
          onmaList.push(it);
        }
      }
    }
  }
  countsBySource['مانجا أون لاين'] = onmaList.length;
  buckets.push(onmaList);

  const mtList = [];
  const mtSeen = new Set();
  let mtHasMore = false;
  for (const r of mtResList) {
    if (r.status === 'fulfilled') {
      if (r.value.hasMore) mtHasMore = true;
      for (const it of r.value.items || []) {
        if (!mtSeen.has(it.url) && matchesSafeStatus(it)) {
          mtSeen.add(it.url);
          mtList.push(it);
        }
      }
    }
  }
  countsBySource['مانجا تايم'] = mtList.length;
  buckets.push(mtList);

  const asqList = (asqRes.items || []).filter((x) => !isForeignLanguageEdition(x.title) && matchesSafeStatus(x));
  countsBySource['مانجا العاشق'] = asqList.length;
  buckets.push(asqList);

  const azList = (azRes.items || []).filter((x) => !isForeignLanguageEdition(x.title) && matchesSafeStatus(x));
  countsBySource['أزورا مانجا'] = azList.length;
  buckets.push(azList);

  const fxList = (fxRes.items || []).filter((x) => !isForeignLanguageEdition(x.title) && matchesSafeStatus(x));
  countsBySource['تيم إكس'] = fxList.length;
  buckets.push(fxList);

  let xsList = (xsRes.items || []).map((x) => ({
    ...x,
    source: 'xsano',
    sourceLabel: 'xsano-manga',
  }));
  if (term) {
    const lowTerms = [...new Set([term, ...searchVariants])].map((t) => t.toLowerCase());
    xsList = xsList.filter((x) => {
      const hay = `${x.title} ${x.id}`.toLowerCase();
      return lowTerms.some((t) => hay.includes(t));
    });
  }
  if (safeStatus) {
    xsList = xsList.filter((x) => String(x.status || '').toLowerCase() === safeStatus);
  }
  countsBySource['xsano-manga'] = xsList.length;
  buckets.push(xsList);

  const mdList = (mdRes.items || []).map((x) => ({
    ...x,
    source: 'mangadex',
    sourceLabel: lang === 'en' ? 'MangaDex EN' : 'MangaDex عربي',
  }));
  countsBySource['MangaDex'] = mdList.length;
  buckets.push(mdList);

  // Interleave results round-robin across all 7 sources so every site appears prominently!
  const items = [];
  const seen = new Set();
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      const it = bucket[i];
      if (!it) continue;
      const key = `${it.source}::${it.url || it.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(it);
    }
  }

  const hasMore = Boolean(onmaHasMore || mtHasMore || asqRes.hasMore || azRes.hasMore || fxRes.hasMore || mdRes.hasMore);

  const result = {
    source: 'all',
    page: safePage,
    total: items.length,
    resolvedQuery: enTerm !== term ? enTerm : undefined,
    countsBySource,
    hasMore: items.length > 0 && hasMore,
    items,
  };
  if (items.length > 0) setMemCachedCatalog(memKey, result);
  return result;
}

const chapterAltMemCache = new Map();
const CHAPTER_ALT_TTL_MS = 5 * 60 * 1000;
const CHAPTER_ALT_MAX = 150;

function extractSlugTitleFromUrl(rawUrl = '') {
  try {
    const u = new URL(String(rawUrl || '').trim());
    const m = /\/(?:manga|series)\/([^/?#]+)/i.exec(u.pathname);
    if (!m?.[1]) return '';
    const decoded = decodeURIComponent(m[1]).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!decoded || /^\d+$/.test(decoded) || /^[0-9a-f-]{32,40}$/i.test(decoded)) return '';
    return decoded;
  } catch {
    return '';
  }
}

/**
 * In-Reader Source Failover ("تبديل المصدر بضغطة"):
 * Finds alternative Arabic chapter URLs for the exact same series & chapter number across all 7 sources.
 */
export async function findChapterAlternatives({ title, chapterNum, currentUrl = '', deps }) {
  const cleanName = cleanDisplayTitle(String(title || '')).replace(/^\([^)]*\)\s*/g, '').trim();
  const slugName = extractSlugTitleFromUrl(currentUrl);
  const targetNum = Number(chapterNum);
  const primarySeed = slugName || cleanName;
  const targetKey = canonicalMangaKey(primarySeed);
  if (!primarySeed || !targetKey || !Number.isFinite(targetNum) || targetNum < 0) {
    return { alternatives: [] };
  }

  const normCurrent = String(currentUrl || '').trim().replace(/\/+$/, '');
  const altCacheKey = `${targetKey}::${targetNum}`;
  const cachedAlt = chapterAltMemCache.get(altCacheKey);
  if (cachedAlt && Date.now() - cachedAlt.ts < CHAPTER_ALT_TTL_MS) {
    return {
      alternatives: cachedAlt.list.filter((a) => !normCurrent || String(a.url).trim().replace(/\/+$/, '') !== normCurrent),
    };
  }

  const { getXsanoArabicSeries, searchMangaDex } = deps;
  const resolveSeed = cleanName || slugName;
  const resolved = await withTimeout(resolveSearchTerms(resolveSeed, searchMangaDex), 1800, { allTerms: [resolveSeed] });
  const searchNames = [...new Set([slugName, ...(resolved?.allTerms || []), cleanName].filter(Boolean))].slice(0, 4);
  const targetKeys = new Set(searchNames.map((n) => canonicalMangaKey(n)).filter(Boolean));
  targetKeys.add(targetKey);
  if (cleanName) targetKeys.add(canonicalMangaKey(cleanName));

  // Prefer Latin/English title for English-indexed Arabic hubs (onma, 3asq, azora, fareeqx, MangaDex)
  const latinSearch = searchNames.find((n) => /[a-zA-Z]{2,}/.test(n)) || searchNames[0] || primarySeed;
  const primarySearch = latinSearch;
  const emptyList = { items: [] };
  const [onmaRes, mtRes, asqRes, fxRes, azRes, xsRes, mdRes] = await Promise.all([
    withTimeout(listOnmaCatalog({ page: 1, q: primarySearch }), 2800, emptyList),
    withTimeout(listMangatimeCatalog({ page: 1, q: primarySearch, limit: 10 }), 2800, emptyList),
    withTimeout(list3asqCatalog({ page: 1, q: primarySearch }), 2800, emptyList),
    withTimeout(listFareeqxCatalog({ page: 1, q: primarySearch }), 2800, emptyList),
    withTimeout(listAzoraCatalog({ page: 1, q: primarySearch }), 2800, emptyList),
    withTimeout(getXsanoArabicSeries(), 2000, emptyList),
    withTimeout(searchMangaDex(primarySearch, 'ar', { offset: 0, limit: 6 }), 2600, emptyList),
  ]);

  const matchedItems = [];
  const seen = new Set();
  const collect = (arr, forcedSource = null) => {
    for (const raw of arr || []) {
      const it = forcedSource ? { ...raw, source: forcedSource, sourceLabel: SOURCE_AR_NAMES[forcedSource] || forcedSource } : raw;
      if (isForeignLanguageEdition(it.title)) continue;
      const kTitle = canonicalMangaKey(it.title);
      const kAr = it.arTitle ? canonicalMangaKey(it.arTitle) : '';
      if (!targetKeys.has(kTitle) && (!kAr || !targetKeys.has(kAr))) continue;
      const k = `${it.source}::${it.url || it.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      matchedItems.push(it);
    }
  };
  collect(mtRes.items, 'mangatime');
  collect(onmaRes.items, 'onma');
  collect(asqRes.items);
  collect(fxRes.items);
  collect(azRes.items);
  collect(xsRes.items, 'xsano');
  collect(mdRes.items, 'mangadex');

  const fetched = await mapWithConcurrency(matchedItems.slice(0, 8), 5, async (it) => {
    const chapters = await withTimeout(fetchFullChaptersForItem(it, deps), 4200, []);
    const hit = (chapters || []).find((c) => typeof c.num === 'number' && Math.abs(c.num - targetNum) < 0.001);
    if (!hit?.url) return null;
    return {
      source: it.source,
      sourceLabel: it.sourceLabel || SOURCE_AR_NAMES[it.source] || it.source,
      url: hit.url,
      title: hit.title || `الفصل ${targetNum}`,
      pages: Number(hit.pages) || 0,
    };
  });

  const allAlts = [];
  const seenUrls = new Set();
  for (const alt of fetched) {
    if (!alt || seenUrls.has(alt.url)) continue;
    seenUrls.add(alt.url);
    allAlts.push(alt);
  }
  allAlts.sort((a, b) => (SOURCE_PRIORITY[b.source] || 0) - (SOURCE_PRIORITY[a.source] || 0));
  if (chapterAltMemCache.size >= CHAPTER_ALT_MAX) {
    const firstK = chapterAltMemCache.keys().next().value;
    if (firstK) chapterAltMemCache.delete(firstK);
  }
  chapterAltMemCache.set(altCacheKey, { ts: Date.now(), list: allAlts });

  const alternatives = allAlts.filter((a) => !normCurrent || String(a.url).trim().replace(/\/+$/, '') !== normCurrent);
  return { alternatives };
}

/**
 * Automatic New-Chapter Checker for user's "أقرؤها الآن" library list.
 * Strictly capped to 10 items, SSRF-safe (only calls known vetted source adapters).
 */
export async function checkLibraryChapterUpdates({ items = [], deps }) {
  const safeItems = (Array.isArray(items) ? items : []).slice(0, 10);
  const { seriesCacheDir, bundledDataDir } = deps;

  const results = await mapWithConcurrency(safeItems, 4, async (it) => {
    const key = String(it?.key || '').slice(0, 300);
    const source = String(it?.source || '').toLowerCase();
    const id = String(it?.url || it?.id || '').trim().slice(0, 320);
    const lastReadNum = Number(it?.lastChapterNum);
    if (!key || !source || !id) return null;

    let chapters = [];
    try {
      if (source === 'merged') {
        const d = await withTimeout(getMergedChapters(id, seriesCacheDir, bundledDataDir), 4000, null);
        chapters = d?.chapters || [];
      } else {
        chapters = await withTimeout(fetchFullChaptersForItem({ source, id, url: id }, deps), 4500, []);
      }
    } catch {
      return null;
    }

    if (!chapters.length) return null;
    const numeric = chapters
      .map((c) => ({ ...c, n: typeof c.num === 'number' && Number.isFinite(c.num) ? c.num : null }))
      .filter((c) => c.n !== null)
      .sort((a, b) => b.n - a.n);
    const latest = numeric[0] || chapters[chapters.length - 1];
    if (!latest?.url) return null;

    const latestNum = latest.n;
    let unreadCount = 0;
    if (Number.isFinite(lastReadNum) && latestNum !== null && latestNum > lastReadNum) {
      unreadCount = numeric.filter((c) => c.n > lastReadNum).length;
    }
    return {
      key,
      latestNum,
      latestUrl: latest.url,
      latestTitle: latest.title || (latestNum != null ? `الفصل ${latestNum}` : 'أحدث فصل'),
      totalChapters: chapters.length,
      unreadCount,
    };
  });

  return {
    checkedAt: Date.now(),
    updates: results.filter(Boolean),
  };
}
