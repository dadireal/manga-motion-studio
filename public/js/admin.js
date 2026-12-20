const $ = (id) => document.getElementById(id);

const ALL_SOURCES = [
  { key: 'mangatime', label: 'مانجا تايم (MangaTime)' },
  { key: 'onma', label: 'مانجا أون لاين (Onma)' },
  { key: '3asq', label: 'مانجا العاشق (3asq)' },
  { key: 'azora', label: 'أزورا مانجا (Azora)' },
  { key: 'fareeqx', label: 'تيم إكس (FareeqX)' },
  { key: 'xsano', label: 'xsano عربي' },
  { key: 'mangadex', label: 'MangaDex عربي' },
];

const REPORT_REASON_AR = {
  broken_images: 'صور لا تعمل / معطّلة',
  wrong_chapter: 'فصل خاطئ أو مكرر',
  missing_pages: 'صفحات ناقصة',
  bad_translation: 'مشكلة في الترجمة',
  offensive: 'محتوى مخالف',
  other: 'مشكلة أخرى',
};

const AUDIT_ACTION_AR = {
  delete_user: 'حذف حساب',
  mute_user: 'تقييد مستخدم',
  unmute_user: 'فك تقييد',
  delete_comment: 'حذف تعليق',
  update_report: 'تحديث بلاغ',
  delete_report: 'حذف بلاغ',
  update_announcement: 'تحديث الإعلان',
  update_operations: 'إعدادات التشغيل',
  update_weekly_pick: 'تحديث عمل الأسبوع',
  reset_weekly_votes: 'تصفير الأصوات',
  clear_cache: 'تفريغ الكاش',
  export_backup: 'تصدير نسخة احتياطية',
};

const SVG_NS = 'http://www.w3.org/2000/svg';
function mkIco(name, cls = 'ico') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `/icons.svg#i-${name}`);
  svg.appendChild(use);
  return svg;
}

function setBtnContent(btn, iconName, labelText, iconCls = 'ico') {
  if (!btn) return;
  btn.textContent = '';
  if (iconName) btn.appendChild(mkIco(iconName, iconCls));
  if (labelText) {
    const span = document.createElement('span');
    span.textContent = labelText;
    btn.appendChild(span);
  }
}

const state = {
  overview: null,
  selectedNominees: new Set(),
  disabledSources: new Set(),
  usersFilter: 'all',
  usersOffset: 0,
  usersTotal: 0,
  commentsOffset: 0,
  commentsTotal: 0,
  reportsStatus: 'open',
  reportsOffset: 0,
  reportsTotal: 0,
  liveTimer: null,
  toastTimer: null,
};

function showToast(msg) {
  const el = $('admToast');
  if (!el) return;
  el.textContent = String(msg || '');
  el.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 16);
  }
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function renderAvatar(container, user) {
  container.textContent = '';
  const color = /^#[0-9a-f]{3,8}$/i.test(user?.avatarColor || '') ? user.avatarColor : '#e11d48';
  container.style.background = color;
  if (user?.avatarUrl && /^https:\/\//i.test(user.avatarUrl)) {
    const img = document.createElement('img');
    img.src = user.avatarUrl;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    container.appendChild(img);
  } else {
    container.textContent = (user?.displayName || user?.username || 'A').trim().slice(0, 1).toUpperCase();
  }
}

function setActiveTab(tabName) {
  document.querySelectorAll('.adm-nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const map = {
    overview: $('tabOverview'),
    reports: $('tabReports'),
    comments: $('tabComments'),
    users: $('tabUsers'),
    content: $('tabContent'),
    sources: $('tabSources'),
  };
  for (const [k, el] of Object.entries(map)) {
    el?.classList.toggle('hidden', k !== tabName);
  }
  if (tabName === 'reports') loadReports(true);
  if (tabName === 'comments') loadComments(true);
  if (tabName === 'users') loadUsers(true);
}

function renderPresenceWidgets(p) {
  const pres = p || {};
  $('admLiveTopCount').textContent = String(pres.onlineNow || 0);
  $('admLiveTopPill').classList.remove('hidden');

  // 7-day trend bar chart
  const chart = $('admTrendChart');
  const trend = pres.dailyTrend || [];
  const total7 = trend.reduce((a, b) => a + (Number(b.count) || 0), 0);
  $('admTrendSummary').textContent = `اليوم: ${pres.todayVisitors || 0} • آخر 7 أيام: ${total7}`;
  chart.textContent = '';
  const maxC = Math.max(1, ...trend.map((x) => Number(x.count) || 0));
  for (const pt of trend) {
    const col = document.createElement('div');
    col.className = 'adm-trend-col';
    const val = document.createElement('span');
    val.className = 'adm-trend-val';
    val.textContent = String(pt.count || 0);
    const wrap = document.createElement('div');
    wrap.className = 'adm-trend-bar-wrap';
    const bar = document.createElement('div');
    bar.className = 'adm-trend-bar';
    bar.style.height = `${Math.max(5, Math.round(((Number(pt.count) || 0) / maxC) * 100))}%`;
    wrap.appendChild(bar);
    const day = document.createElement('span');
    day.className = 'adm-trend-day';
    day.textContent = String(pt.day || '').slice(5);
    col.append(val, wrap, day);
    chart.appendChild(col);
  }

  // Live Readings Now
  const list = $('admLiveReadingsList');
  list.textContent = '';
  const readings = pres.liveReadings || [];
  if (!readings.length) {
    const empty = document.createElement('p');
    empty.className = 'adm-muted';
    empty.textContent = 'لا يوجد قارئ داخل فصل في هذه اللحظة.';
    list.appendChild(empty);
    return;
  }
  for (const item of readings) {
    const row = document.createElement('div');
    row.className = 'adm-kv-row';
    const title = document.createElement('span');
    title.textContent = item.title;
    const cnt = document.createElement('strong');
    cnt.textContent = `${item.count} يقرأ الآن`;
    row.append(title, cnt);
    list.appendChild(row);
  }
}

function renderAuditLog(entries) {
  const list = $('admAuditList');
  list.textContent = '';
  if (!entries?.length) {
    const p = document.createElement('p');
    p.className = 'adm-muted';
    p.textContent = 'لا توجد إجراءات مسجّلة بعد.';
    list.appendChild(p);
    return;
  }
  for (const row of entries) {
    const div = document.createElement('div');
    div.className = 'adm-audit-row';
    const left = document.createElement('span');
    left.textContent = `${AUDIT_ACTION_AR[row.action] || row.action} — ${row.target}${row.detail ? ` (${row.detail})` : ''}`;
    const right = document.createElement('span');
    right.className = 'adm-muted';
    right.style.fontSize = '11.5px';
    right.textContent = `${row.adminUser} • ${fmtDate(row.createdAt)}`;
    div.append(left, right);
    list.appendChild(div);
  }
}

function renderOverview(data) {
  state.overview = data;
  const s = data.stats || {};
  const p = data.presence || {};
  const rt = data.runtime || {};

  $('admTabReportsCount').textContent = String(s.openReportsCount || 0);
  $('admTabCommentsCount').textContent = String(s.commentsCount || 0);
  $('admTabUsersCount').textContent = String(s.usersCount || 0);

  if (data.admin) {
    renderAvatar($('admAvatar'), data.admin);
    $('admAdminName').textContent = data.admin.displayName || data.admin.username;
    $('admProfileChip').classList.remove('hidden');
  }

  const kpis = [
    {
      label: 'المتواجدون الآن',
      val: p.onlineNow || 0,
      sub: `${p.readingNow || 0} يقرؤون • ${p.guestOnline || 0} زائر • ${p.signedInOnline || 0} مسجّل`,
      live: true,
    },
    { icon: 'calendar', label: 'زوار اليوم', val: p.todayVisitors || 0, sub: `${p.weekVisitors || 0} زائر خلال 7 أيام` },
    { icon: 'users', label: 'الحسابات المسجّلة', val: s.usersCount || 0, sub: `حسابات Google: ${s.googleUsersCount || 0} • مقيّد: ${s.mutedUsersCount || 0}` },
    { icon: 'book-open', label: 'الفصول المقروءة', val: s.totalChaptersRead || 0, sub: `${s.totalLibraryEntries || 0} عمل في المكتبات` },
    { icon: 'flag', label: 'بلاغات مفتوحة', val: s.openReportsCount || 0, sub: 'تنتظر المراجعة' },
    { icon: 'message-square', label: 'التعليقات والتفاعل', val: s.commentsCount || 0, sub: `${s.ratingsCount || 0} تقييم • ${s.likesCount || 0} إعجاب` },
  ];

  const kpiGrid = $('admKpiGrid');
  kpiGrid.textContent = '';
  for (const k of kpis) {
    const card = document.createElement('div');
    card.className = 'adm-kpi-card' + (k.live ? ' is-live' : '');
    const lbl = document.createElement('span');
    lbl.className = 'adm-kpi-label';
    if (k.live) {
      const dot = document.createElement('span');
      dot.className = 'adm-pulse-dot';
      dot.setAttribute('aria-hidden', 'true');
      lbl.appendChild(dot);
    } else if (k.icon) {
      lbl.appendChild(mkIco(k.icon, 'ico ico-sm'));
    }
    lbl.appendChild(document.createTextNode(k.label));
    const val = document.createElement('strong');
    val.className = 'adm-kpi-val';
    val.textContent = Number(k.val).toLocaleString('en-US');
    const sub = document.createElement('span');
    sub.className = 'adm-kpi-sub';
    sub.textContent = k.sub;
    card.append(lbl, val, sub);
    kpiGrid.appendChild(card);
  }

  renderPresenceWidgets(p);

  const storagePill = $('admStoragePill');
  storagePill.textContent = s.storageMode === 'postgres' ? 'Neon Postgres متصل' : `تخزين: ${s.storageMode || 'local'}`;

  const kvRows = [
    ['بيئة التشغيل', rt.env === 'vercel' ? 'Vercel Serverless' : 'Node.js محلي'],
    ['قاعدة البيانات', s.storageMode || '—'],
    ['وضع الصيانة', data.siteConfig?.maintenance?.enabled ? 'مفعّل' : 'متوقف (الموقع مفتوح)'],
    ['المصادر المعطّلة', `${(data.siteConfig?.features?.disabledSources || []).length} من 7`],
    ['كاش الصور بالذاكرة', `${rt.imgLruEntries ?? 0} صورة • ${rt.memoryMb ?? 0} MB`],
  ];
  const kvList = $('admRuntimeList');
  kvList.textContent = '';
  for (const [k, v] of kvRows) {
    const row = document.createElement('div');
    row.className = 'adm-kv-row';
    const s1 = document.createElement('span');
    s1.textContent = k;
    const s2 = document.createElement('strong');
    s2.textContent = v;
    row.append(s1, s2);
    kvList.appendChild(row);
  }

  renderWeeklySummary(data.weeklyPick);
  renderAuditLog(data.auditLog || []);
  hydrateContentTab(data);
}

function renderWeeklySummary(wp) {
  $('admWeekBadge').textContent = wp?.weekId || '';
  const list = $('admWeeklySummaryList');
  list.textContent = '';
  const nominees = wp?.nominees || [];
  const maxV = Math.max(1, ...nominees.map((n) => Number(n.votes) || 0));
  if (!nominees.length) {
    const p = document.createElement('p');
    p.className = 'adm-muted';
    p.textContent = 'لا يوجد مرشحون حالياً.';
    list.appendChild(p);
    return;
  }
  for (const n of nominees) {
    const item = document.createElement('div');
    item.className = 'adm-bar-item';
    const top = document.createElement('div');
    top.className = 'adm-bar-top';
    const name = document.createElement('span');
    name.textContent = n.arTitle || n.title;
    const cnt = document.createElement('span');
    cnt.textContent = `${n.votes || 0} صوت`;
    top.append(name, cnt);
    const track = document.createElement('div');
    track.className = 'adm-bar-track';
    const fill = document.createElement('div');
    fill.className = 'adm-bar-fill';
    fill.style.width = `${Math.round(((Number(n.votes) || 0) / maxV) * 100)}%`;
    track.appendChild(fill);
    item.append(top, track);
    list.appendChild(item);
  }
}

function updateAnnPreview() {
  const prev = $('admAnnPreview');
  const txt = $('admAnnText').value.trim();
  const tone = $('admAnnTone').value || 'crimson';
  const enabled = $('admAnnEnabled').checked;
  const linkLabel = $('admAnnLinkLabel').value.trim();
  prev.className = `adm-ann-preview tone-${tone}`;
  if (!txt) {
    prev.textContent = 'اكتب نص الإعلان لمعاينته هنا…';
    return;
  }
  prev.textContent = `${enabled ? 'مفعّل: ' : 'مسودة (متوقف): '}${txt}${linkLabel ? `  [${linkLabel}]` : ''}`;
}

function renderSourceSwitches() {
  const wrap = $('admSourceSwitches');
  wrap.textContent = '';
  for (const src of ALL_SOURCES) {
    const isOff = state.disabledSources.has(src.key);
    const lbl = document.createElement('label');
    lbl.className = 'adm-src-toggle' + (isOff ? ' is-off' : '');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !isOff;
    cb.addEventListener('change', () => {
      if (cb.checked) state.disabledSources.delete(src.key);
      else state.disabledSources.add(src.key);
      lbl.classList.toggle('is-off', !cb.checked);
    });
    const span = document.createElement('span');
    span.textContent = src.label;
    lbl.append(cb, span);
    wrap.appendChild(lbl);
  }
}

function hydrateContentTab(data) {
  const ann = data.siteConfig?.announcement || {};
  $('admAnnEnabled').checked = Boolean(ann.enabled);
  $('admAnnText').value = ann.text || '';
  $('admAnnTone').value = ann.tone || 'crimson';
  $('admAnnLinkUrl').value = ann.linkUrl || '';
  $('admAnnLinkLabel').value = ann.linkLabel || '';
  updateAnnPreview();

  const maint = data.siteConfig?.maintenance || {};
  const feat = data.siteConfig?.features || {};
  $('admMaintEnabled').checked = Boolean(maint.enabled);
  $('admMaintMessage').value = maint.message || '';
  $('admShowLiveVisitors').checked = Boolean(feat.showLiveVisitors);
  state.disabledSources = new Set(feat.disabledSources || []);
  renderSourceSwitches();

  state.selectedNominees = new Set(data.siteConfig?.weeklyPick?.customNomineeKeys || []);
  renderNomineePool(data.catalogPool || []);
}

function renderNomineePool(pool) {
  const wrap = $('admWeeklyPool');
  wrap.textContent = '';
  const updateCount = () => {
    $('admWeeklySelectedCount').textContent = `المختار: ${state.selectedNominees.size} / 6`;
  };
  for (const it of pool) {
    const label = document.createElement('label');
    label.className = 'adm-nominee-opt' + (state.selectedNominees.has(it.key) ? ' selected' : '');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = state.selectedNominees.has(it.key);
    cb.addEventListener('change', () => {
      if (cb.checked) {
        if (state.selectedNominees.size >= 6) {
          cb.checked = false;
          showToast('الحد الأقصى 6 أعمال لعمل الأسبوع');
          return;
        }
        state.selectedNominees.add(it.key);
      } else {
        state.selectedNominees.delete(it.key);
      }
      label.classList.toggle('selected', cb.checked);
      updateCount();
    });
    const text = document.createElement('span');
    text.textContent = it.arTitle ? `${it.arTitle} (${it.title})` : it.title;
    const meta = document.createElement('small');
    meta.className = 'adm-muted';
    meta.style.marginRight = 'auto';
    meta.textContent = it.sourceLabel || '';
    label.append(cb, text, meta);
    wrap.appendChild(label);
  }
  updateCount();
}

async function loadReports(reset = true) {
  const list = $('admReportsList');
  if (reset) {
    state.reportsOffset = 0;
    list.textContent = 'جارٍ تحميل البلاغات…';
  }
  try {
    const data = await apiJson(`/api/admin/reports?status=${encodeURIComponent(state.reportsStatus)}&limit=40&offset=${state.reportsOffset}`);
    $('admTabReportsCount').textContent = String(data.openCount || 0);
    state.reportsTotal = data.total || 0;
    if (reset) list.textContent = '';
    if (!data.items?.length && reset) {
      const p = document.createElement('p');
      p.className = 'adm-muted';
      p.textContent = 'لا توجد بلاغات في هذا القسم حالياً.';
      list.appendChild(p);
      $('admReportsMoreWrap').classList.add('hidden');
      return;
    }
    for (const r of data.items || []) {
      const card = document.createElement('div');
      card.className = 'adm-row-card';
      const main = document.createElement('div');
      main.className = 'adm-row-main';
      const top = document.createElement('div');
      top.className = 'adm-row-top';
      const title = document.createElement('strong');
      title.textContent = r.targetTitle;
      const reasonPill = document.createElement('span');
      reasonPill.className = 'adm-pill warn';
      reasonPill.textContent = REPORT_REASON_AR[r.reason] || r.reason;
      const statusPill = document.createElement('span');
      statusPill.className = `adm-pill ${r.status === 'resolved' ? 'ok' : r.status === 'open' ? 'danger' : ''}`;
      statusPill.textContent = r.status === 'open' ? 'مفتوح' : r.status === 'resolved' ? 'تم الحل' : 'متجاهل';
      top.append(title, reasonPill, statusPill);

      const meta = document.createElement('div');
      meta.className = 'adm-muted';
      meta.textContent = `بواسطة: ${r.reporter} • ${fmtDate(r.createdAt)}`;
      main.append(top, meta);

      if (r.note) {
        const note = document.createElement('p');
        note.className = 'adm-comment-body';
        note.textContent = r.note;
        main.appendChild(note);
      }

      const actions = document.createElement('div');
      actions.className = 'adm-row-actions';
      // Only link to safe internal same-origin paths (never lure Admin to guest-submitted external phishing URLs)
      if (r.targetUrl && r.targetUrl.startsWith('/') && !r.targetUrl.startsWith('//') && !r.targetUrl.includes('\\')) {
        const openLink = document.createElement('a');
        openLink.className = 'adm-btn adm-btn-sm adm-btn-ghost';
        openLink.href = r.targetUrl;
        openLink.target = '_blank';
        openLink.rel = 'noopener noreferrer';
        setBtnContent(openLink, 'external-link', 'فحص', 'ico ico-sm');
        actions.appendChild(openLink);
      }
      if (r.status !== 'resolved') {
        const resBtn = document.createElement('button');
        resBtn.type = 'button';
        resBtn.className = 'adm-btn adm-btn-sm adm-btn-primary';
        setBtnContent(resBtn, 'check', 'تم الحل', 'ico ico-sm');
        resBtn.addEventListener('click', async () => {
          resBtn.disabled = true;
          try {
            await apiJson('/api/admin/reports', { method: 'POST', body: JSON.stringify({ id: r.id, status: 'resolved' }) });
            showToast('تم تعليم البلاغ كمحلول');
            loadReports(true);
            loadOverview(true);
          } catch (e) { showToast(e.message); resBtn.disabled = false; }
        });
        actions.appendChild(resBtn);
      }
      if (r.status === 'open') {
        const disBtn = document.createElement('button');
        disBtn.type = 'button';
        disBtn.className = 'adm-btn adm-btn-sm';
        disBtn.textContent = 'تجاهل';
        disBtn.addEventListener('click', async () => {
          disBtn.disabled = true;
          try {
            await apiJson('/api/admin/reports', { method: 'POST', body: JSON.stringify({ id: r.id, status: 'dismissed' }) });
            showToast('تم تجاهل البلاغ');
            loadReports(true);
            loadOverview(true);
          } catch (e) { showToast(e.message); disBtn.disabled = false; }
        });
        actions.appendChild(disBtn);
      }
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'adm-btn adm-btn-sm adm-btn-danger';
      setBtnContent(delBtn, 'trash-2', '', 'ico ico-sm');
      delBtn.setAttribute('aria-label', 'حذف البلاغ');
      delBtn.addEventListener('click', async () => {
        if (!window.confirm('حذف هذا البلاغ نهائياً؟')) return;
        delBtn.disabled = true;
        try {
          await apiJson(`/api/admin/reports?id=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
          card.remove();
          showToast('تم حذف البلاغ');
          loadOverview(true);
        } catch (e) { showToast(e.message); delBtn.disabled = false; }
      });
      actions.appendChild(delBtn);

      card.append(main, actions);
      list.appendChild(card);
    }
    state.reportsOffset += (data.items || []).length;
    $('admReportsMoreWrap').classList.toggle('hidden', state.reportsOffset >= state.reportsTotal);
  } catch (e) {
    list.textContent = e.message;
  }
}

async function loadComments(reset = true) {
  const list = $('admCommentsList');
  if (reset) {
    state.commentsOffset = 0;
    list.textContent = 'جارٍ تحميل التعليقات…';
  }
  try {
    const q = $('admCommentsSearch').value.trim();
    const sp = $('admCommentsSpoilerOnly').checked ? '1' : '0';
    const data = await apiJson(`/api/admin/comments?q=${encodeURIComponent(q)}&spoiler=${sp}&limit=40&offset=${state.commentsOffset}`);
    state.commentsTotal = data.total || 0;
    if (reset) list.textContent = '';
    if (!data.items?.length && reset) {
      const p = document.createElement('p');
      p.className = 'adm-muted';
      p.textContent = 'لا توجد تعليقات مطابقة.';
      list.appendChild(p);
      $('admCommentsMoreWrap').classList.add('hidden');
      return;
    }
    for (const c of data.items || []) {
      const card = document.createElement('div');
      card.className = 'adm-row-card';
      const main = document.createElement('div');
      main.className = 'adm-row-main';
      const top = document.createElement('div');
      top.className = 'adm-row-top';
      const name = document.createElement('strong');
      name.textContent = `${c.displayName || c.username} (@${c.username})`;
      const typePill = document.createElement('span');
      typePill.className = 'adm-pill';
      typePill.textContent = c.targetType === 'chapter' ? 'تعليق فصل' : 'تعليق عمل';
      top.append(name, typePill);
      if (c.hasSpoiler) {
        const spPill = document.createElement('span');
        spPill.className = 'adm-pill warn';
        spPill.append(mkIco('triangle-alert', 'ico ico-sm'), document.createTextNode('حرق'));
        top.appendChild(spPill);
      }
      const dateEl = document.createElement('span');
      dateEl.className = 'adm-muted';
      dateEl.textContent = fmtDate(c.createdAt);
      top.appendChild(dateEl);

      const body = document.createElement('p');
      body.className = 'adm-comment-body';
      body.textContent = c.body;

      const target = document.createElement('span');
      target.className = 'adm-muted';
      target.style.fontSize = '11.5px';
      target.dir = 'ltr';
      target.textContent = c.targetKey;

      main.append(top, body, target);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'adm-btn adm-btn-danger adm-btn-sm';
      setBtnContent(delBtn, 'trash-2', 'حذف', 'ico ico-sm');
      delBtn.addEventListener('click', async () => {
        if (!window.confirm('هل تريد حذف هذا التعليق نهائياً؟')) return;
        delBtn.disabled = true;
        try {
          await apiJson(`/api/admin/comments?id=${encodeURIComponent(c.id)}`, { method: 'DELETE' });
          card.remove();
          showToast('تم حذف التعليق بنجاح');
          loadOverview(true);
        } catch (e) {
          showToast(e.message);
          delBtn.disabled = false;
        }
      });

      card.append(main, delBtn);
      list.appendChild(card);
    }
    state.commentsOffset += (data.items || []).length;
    $('admCommentsMoreWrap').classList.toggle('hidden', state.commentsOffset >= state.commentsTotal);
  } catch (e) {
    list.textContent = e.message;
  }
}

async function loadUsers(reset = true) {
  const list = $('admUsersList');
  if (reset) {
    state.usersOffset = 0;
    list.textContent = 'جارٍ تحميل المستخدمين…';
  }
  try {
    const q = $('admUsersSearch').value.trim();
    const data = await apiJson(
      `/api/admin/users?q=${encodeURIComponent(q)}&filter=${encodeURIComponent(state.usersFilter)}&limit=40&offset=${state.usersOffset}`
    );
    state.usersTotal = data.total || 0;
    if (reset) list.textContent = '';
    if (!data.items?.length && reset) {
      const p = document.createElement('p');
      p.className = 'adm-muted';
      p.textContent = 'لا يوجد مستخدمون مطابقون.';
      list.appendChild(p);
      $('admUsersMoreWrap').classList.add('hidden');
      return;
    }
    for (const u of data.items || []) {
      const card = document.createElement('div');
      card.className = 'adm-row-card';

      const main = document.createElement('div');
      main.className = 'adm-row-main';
      const top = document.createElement('div');
      top.className = 'adm-row-top';

      const av = document.createElement('span');
      av.className = 'adm-avatar';
      renderAvatar(av, u);
      const name = document.createElement('strong');
      name.textContent = u.displayName || u.username;

      const provPill = document.createElement('span');
      provPill.className = 'adm-pill';
      provPill.textContent = u.provider === 'google' ? 'Google' : 'حساب محلي';
      top.append(av, name, provPill);

      if (u.isAdmin) {
        const admPill = document.createElement('span');
        admPill.className = 'adm-pill ok';
        admPill.append(mkIco('shield', 'ico ico-sm'), document.createTextNode('مدير'));
        top.appendChild(admPill);
      }
      if (u.muted) {
        const mPill = document.createElement('span');
        mPill.className = 'adm-pill danger';
        mPill.append(mkIco('user-x', 'ico ico-sm'), document.createTextNode('مقيّد'));
        top.appendChild(mPill);
      }

      const meta = document.createElement('div');
      meta.className = 'adm-muted';
      meta.textContent = `@${u.username}${u.email ? ` • ${u.email}` : ''} • المكتبة: ${u.libraryCount} • مقروء: ${u.readChaptersCount} فصل • سلسلة: ${u.streakDays} يوم`;
      const joined = document.createElement('div');
      joined.className = 'adm-muted';
      joined.style.fontSize = '11.5px';
      joined.textContent = `انضم: ${fmtDate(u.createdAt)}`;

      main.append(top, meta, joined);
      card.appendChild(main);

      if (!u.isAdmin) {
        const actions = document.createElement('div');
        actions.className = 'adm-row-actions';

        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = `adm-btn adm-btn-sm ${u.muted ? '' : 'adm-btn-ghost'}`;
        setBtnContent(muteBtn, u.muted ? 'user-check' : 'user-x', u.muted ? 'إلغاء التقييد' : 'تقييد', 'ico ico-sm');
        muteBtn.addEventListener('click', async () => {
          muteBtn.disabled = true;
          try {
            await apiJson('/api/admin/users/mute', {
              method: 'POST',
              body: JSON.stringify({ username: u.username, muted: !u.muted }),
            });
            showToast(!u.muted ? `تم تقييد @${u.username}` : `تم فك تقييد @${u.username}`);
            loadUsers(true);
            loadOverview(true);
          } catch (e) {
            showToast(e.message);
            muteBtn.disabled = false;
          }
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'adm-btn adm-btn-sm adm-btn-danger';
        setBtnContent(delBtn, 'trash-2', 'حذف', 'ico ico-sm');
        delBtn.addEventListener('click', async () => {
          if (!window.confirm(`هل تريد حذف الحساب @${u.username} وجميع تعليقاته نهائياً؟`)) return;
          delBtn.disabled = true;
          try {
            await apiJson(`/api/admin/users?username=${encodeURIComponent(u.username)}`, { method: 'DELETE' });
            card.remove();
            showToast(`تم حذف الحساب @${u.username}`);
            loadOverview(true);
          } catch (e) {
            showToast(e.message);
            delBtn.disabled = false;
          }
        });

        actions.append(muteBtn, delBtn);
        card.appendChild(actions);
      }

      list.appendChild(card);
    }
    state.usersOffset += (data.items || []).length;
    $('admUsersMoreWrap').classList.toggle('hidden', state.usersOffset >= state.usersTotal);
  } catch (e) {
    list.textContent = e.message;
  }
}

async function runSourcesCheck() {
  const btn = $('admRunSourcesCheckBtn');
  const meta = $('admSourcesMeta');
  const grid = $('admSourcesGrid');
  btn.disabled = true;
  btn.textContent = 'جارٍ فحص المصادر الـ 7…';
  meta.textContent = 'يتم الآن اختبار الاتصال المباشر بجميع مصادر المانغا…';

  try {
    const data = await apiJson('/api/admin/sources/check', { method: 'POST', body: '{}' });
    const okCount = (data.results || []).filter((r) => r.ok).length;
    meta.textContent = `تم الفحص (${fmtDate(data.checkedAt)}) — يعمل الآن ${okCount} من أصل ${(data.results || []).length} مصادر.`;
    grid.textContent = '';
    for (const r of data.results || []) {
      const card = document.createElement('div');
      card.className = `adm-source-card ${r.ok ? 'is-ok' : 'is-fail'}`;
      const head = document.createElement('div');
      head.className = 'adm-card-head';
      const title = document.createElement('strong');
      title.textContent = r.label;
      const pill = document.createElement('span');
      pill.className = `adm-pill ${r.ok ? 'ok' : 'danger'}`;
      pill.textContent = r.ok ? `يعمل ✓ (${r.ms}ms)` : `متوقف ✕ (${r.ms}ms)`;
      head.append(title, pill);

      const detail = document.createElement('div');
      detail.className = 'adm-muted';
      detail.textContent = r.ok
        ? `أعاد ${r.count} أعمال — مثال: ${r.sample || '—'}`
        : `السبب: ${r.error || 'لا توجد استجابة'}`;

      card.append(head, detail);
      grid.appendChild(card);
    }
  } catch (e) {
    meta.textContent = e.message;
    showToast(e.message);
  } finally {
    btn.disabled = false;
    setBtnContent(btn, 'play-fill', 'تشغيل الفحص الشامل', 'ico');
  }
}

async function pollLivePresence() {
  if (document.hidden || $('admShell').classList.contains('hidden')) return;
  try {
    const res = await apiJson('/api/admin/presence');
    if (res?.presence) {
      renderPresenceWidgets(res.presence);
      const firstKpiVal = document.querySelector('#admKpiGrid .adm-kpi-card.is-live .adm-kpi-val');
      const firstKpiSub = document.querySelector('#admKpiGrid .adm-kpi-card.is-live .adm-kpi-sub');
      if (firstKpiVal) firstKpiVal.textContent = Number(res.presence.onlineNow || 0).toLocaleString('en-US');
      if (firstKpiSub) {
        firstKpiSub.textContent = `${res.presence.readingNow || 0} يقرؤون • ${res.presence.guestOnline || 0} زائر • ${res.presence.signedInOnline || 0} مسجّل`;
      }
    }
  } catch {}
}

function startLivePresencePolling() {
  if (state.liveTimer) clearInterval(state.liveTimer);
  state.liveTimer = setInterval(pollLivePresence, 20000);
}

async function loadOverview(silent = false) {
  try {
    const data = await apiJson('/api/admin/overview');
    $('admGate').classList.add('hidden');
    $('admShell').classList.remove('hidden');
    $('admRefreshBtn').classList.remove('hidden');
    renderOverview(data);
    startLivePresencePolling();
    if (!silent) showToast('تم تحديث لوحة الإدارة ✓');
  } catch (e) {
    $('admShell').classList.add('hidden');
    $('admGate').classList.remove('hidden');
    $('admGateActions').classList.remove('hidden');
    if (e.status === 401) {
      const gi = $('admGateIcon');
      gi.textContent = '';
      gi.appendChild(mkIco('lock', 'ico ico-xl'));
      $('admGateTitle').textContent = 'يلزم تسجيل الدخول بحساب الإدارة';
      $('admGateDesc').textContent = 'سجّل الدخول بحساب Google الإداري للوصول إلى لوحة تحكم مانغا موشن.';
      $('admGoogleSignInBtn').classList.remove('hidden');
    } else {
      const gi = $('admGateIcon');
      gi.textContent = '';
      gi.appendChild(mkIco('ban', 'ico ico-xl'));
      $('admGateTitle').textContent = 'الوصول مرفوض (403)';
      $('admGateDesc').textContent = e.message || 'هذا الحساب لا يملك صلاحية إدارة الموقع.';
      $('admGoogleSignInBtn').classList.add('hidden');
    }
  }
}

// Navigation & Actions
document.querySelectorAll('.adm-nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});

$('admRefreshBtn')?.addEventListener('click', () => loadOverview(false));
$('admQuickCheckSourcesBtn')?.addEventListener('click', () => {
  setActiveTab('sources');
  runSourcesCheck();
});
$('admRunSourcesCheckBtn')?.addEventListener('click', runSourcesCheck);

$('admClearCacheBtn')?.addEventListener('click', async () => {
  try {
    const res = await apiJson('/api/admin/cache/clear', { method: 'POST', body: '{}' });
    showToast(`تم تفريغ كاش الصور (${res.clearedImgLru} عنصر) ✓`);
    loadOverview(true);
  } catch (e) {
    showToast(e.message);
  }
});

// Reports filter & load more
document.querySelectorAll('#admReportsFilterPills .adm-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.reportsStatus = btn.dataset.reportStatus || 'open';
    document.querySelectorAll('#admReportsFilterPills .adm-chip').forEach((b) => b.classList.toggle('active', b === btn));
    loadReports(true);
  });
});
$('admReportsMoreBtn')?.addEventListener('click', () => loadReports(false));

// Comments filter & load more
$('admCommentsFilterForm')?.addEventListener('submit', (e) => { e.preventDefault(); loadComments(true); });
$('admCommentsSpoilerOnly')?.addEventListener('change', () => loadComments(true));
$('admCommentsMoreBtn')?.addEventListener('click', () => loadComments(false));

// Users filter & load more
$('admUsersFilterForm')?.addEventListener('submit', (e) => { e.preventDefault(); loadUsers(true); });
document.querySelectorAll('#admUsersFilterPills .adm-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.usersFilter = btn.dataset.userFilter || 'all';
    document.querySelectorAll('#admUsersFilterPills .adm-chip').forEach((b) => b.classList.toggle('active', b === btn));
    loadUsers(true);
  });
});
$('admUsersMoreBtn')?.addEventListener('click', () => loadUsers(false));

// Operations form (Maintenance + Live Counter Visibility + Source Kill-Switches)
$('admOpsForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('admOpsSaveBtn');
  btn.disabled = true;
  try {
    await apiJson('/api/admin/config/operations', {
      method: 'POST',
      body: JSON.stringify({
        maintenance: {
          enabled: $('admMaintEnabled').checked,
          message: $('admMaintMessage').value,
        },
        features: {
          showLiveVisitors: $('admShowLiveVisitors').checked,
          disabledSources: [...state.disabledSources],
        },
      }),
    });
    showToast('تم حفظ إعدادات التشغيل بنجاح ✓');
    loadOverview(true);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
});

// Announcement form
['admAnnEnabled', 'admAnnText', 'admAnnTone', 'admAnnLinkLabel'].forEach((id) => {
  $(id)?.addEventListener('input', updateAnnPreview);
  $(id)?.addEventListener('change', updateAnnPreview);
});

$('admAnnForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('admAnnSaveBtn');
  btn.disabled = true;
  try {
    await apiJson('/api/admin/config/announcement', {
      method: 'POST',
      body: JSON.stringify({
        enabled: $('admAnnEnabled').checked,
        text: $('admAnnText').value,
        tone: $('admAnnTone').value,
        linkUrl: $('admAnnLinkUrl').value,
        linkLabel: $('admAnnLinkLabel').value,
      }),
    });
    showToast('تم حفظ الإعلان العام بنجاح ✓');
    loadOverview(true);
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
});

// Weekly Pick controls
$('admWeeklyDefaultBtn')?.addEventListener('click', async () => {
  state.selectedNominees.clear();
  try {
    const res = await apiJson('/api/admin/config/weekly-pick', {
      method: 'POST',
      body: JSON.stringify({ nomineeKeys: [] }),
    });
    renderWeeklySummary(res.weeklyPick);
    renderNomineePool(state.overview?.catalogPool || []);
    showToast('تمت إعادة مرشحي عمل الأسبوع للافتراضي ✓');
  } catch (e) { showToast(e.message); }
});

$('admWeeklySaveBtn')?.addEventListener('click', async () => {
  const keys = [...state.selectedNominees];
  if (keys.length !== 0 && keys.length < 2) {
    showToast('اختر عملين على الأقل أو اضغط الافتراضي');
    return;
  }
  try {
    const res = await apiJson('/api/admin/config/weekly-pick', {
      method: 'POST',
      body: JSON.stringify({ nomineeKeys: keys }),
    });
    renderWeeklySummary(res.weeklyPick);
    showToast('تم تحديث مرشحي عمل الأسبوع بنجاح ✓');
  } catch (e) { showToast(e.message); }
});

$('admWeeklyResetBtn')?.addEventListener('click', async () => {
  if (!window.confirm('هل تريد تصفير أصوات عمل الأسبوع الحالي بالكامل؟')) return;
  try {
    const res = await apiJson('/api/admin/config/weekly-pick', {
      method: 'POST',
      body: JSON.stringify({ action: 'reset' }),
    });
    showToast(`تم تصفير ${res.clearedCount || 0} صوت للأسبوع ${res.weekId} ✓`);
    loadOverview(true);
  } catch (e) { showToast(e.message); }
});

$('admBackupBtn')?.addEventListener('click', async () => {
  const btn = $('admBackupBtn');
  if (!btn) return;
  btn.disabled = true;
  setBtnContent(btn, 'download', 'جارٍ تجهيز النسخة…', 'ico');
  try {
    const res = await fetch('/api/admin/backup', { credentials: 'same-origin' });
    if (!res.ok) {
      let msg = `خطأ (${res.status})`;
      try {
        const j = await res.json();
        if (j?.error) msg = j.error;
      } catch {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `mangamotion-backup-${dateTag}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast('تم تحميل النسخة الاحتياطية بنجاح');
    loadOverview(true);
  } catch (e) {
    showToast(e.message || 'تعذر تحميل النسخة الاحتياطية');
  } finally {
    btn.disabled = false;
    setBtnContent(btn, 'download', 'نسخة احتياطية (JSON)', 'ico');
  }
});

loadOverview(true);
