const $ = (id) => document.getElementById(id);

const state = {
  overview: null,
  selectedNominees: new Set(),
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
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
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
    comments: $('tabComments'),
    users: $('tabUsers'),
    content: $('tabContent'),
    sources: $('tabSources'),
  };
  for (const [k, el] of Object.entries(map)) {
    el?.classList.toggle('hidden', k !== tabName);
  }
  if (tabName === 'comments') loadComments();
  if (tabName === 'users') loadUsers();
}

function renderOverview(data) {
  state.overview = data;
  const s = data.stats || {};
  const rt = data.runtime || {};

  $('admTabCommentsCount').textContent = String(s.commentsCount || 0);
  $('admTabUsersCount').textContent = String(s.usersCount || 0);

  if (data.admin) {
    renderAvatar($('admAvatar'), data.admin);
    $('admAdminName').textContent = data.admin.displayName || data.admin.username;
    $('admProfileChip').classList.remove('hidden');
  }

  const kpis = [
    { label: 'إجمالي المستخدمين', val: s.usersCount || 0, sub: `${s.googleUsersCount || 0} عبر Google • ${s.mutedUsersCount || 0} مقيّد` },
    { label: 'الفصول المقروءة', val: s.totalChaptersRead || 0, sub: `${s.totalLibraryEntries || 0} عمل في مكتبات القرّاء` },
    { label: 'التعليقات', val: s.commentsCount || 0, sub: 'أعمال وفصول مع دعم الحرق' },
    { label: 'التقييمات', val: s.ratingsCount || 0, sub: `${s.likesCount || 0} إعجاب بالفصول` },
    { label: 'أصوات الأسبوع', val: s.weeklyVotesCount || 0, sub: `الأسبوع ${s.weekId || ''}` },
  ];

  const kpiGrid = $('admKpiGrid');
  kpiGrid.textContent = '';
  for (const k of kpis) {
    const card = document.createElement('div');
    card.className = 'adm-kpi-card';
    const lbl = document.createElement('span');
    lbl.className = 'adm-kpi-label';
    lbl.textContent = k.label;
    const val = document.createElement('strong');
    val.className = 'adm-kpi-val';
    val.textContent = Number(k.val).toLocaleString('en-US');
    const sub = document.createElement('span');
    sub.className = 'adm-kpi-sub';
    sub.textContent = k.sub;
    card.append(lbl, val, sub);
    kpiGrid.appendChild(card);
  }

  const storagePill = $('admStoragePill');
  storagePill.textContent = s.storageMode === 'postgres' ? 'Neon Postgres متصل ✓' : `تخزين: ${s.storageMode || 'local'}`;

  const kvRows = [
    ['بيئة التشغيل', rt.env === 'vercel' ? 'Vercel Serverless' : 'Node.js محلي'],
    ['قاعدة البيانات', s.storageMode || '—'],
    ['كاش الصور بالذاكرة', `${rt.imgLruEntries ?? 0} صورة`],
    ['استهلاك الذاكرة (RSS)', `${rt.memoryMb ?? 0} MB`],
    ['وقت التشغيل', `${rt.uptimeSec ?? 0} ثانية`],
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
  prev.textContent = `${enabled ? '🟢 مفعل: ' : '⚪ متوقف (مسودة): '}${txt}${linkLabel ? `  [${linkLabel}]` : ''}`;
}

function hydrateContentTab(data) {
  const ann = data.siteConfig?.announcement || {};
  $('admAnnEnabled').checked = Boolean(ann.enabled);
  $('admAnnText').value = ann.text || '';
  $('admAnnTone').value = ann.tone || 'crimson';
  $('admAnnLinkUrl').value = ann.linkUrl || '';
  $('admAnnLinkLabel').value = ann.linkLabel || '';
  updateAnnPreview();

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

async function loadComments() {
  const list = $('admCommentsList');
  list.textContent = 'جارٍ تحميل التعليقات…';
  try {
    const q = $('admCommentsSearch').value.trim();
    const sp = $('admCommentsSpoilerOnly').checked ? '1' : '0';
    const data = await apiJson(`/api/admin/comments?q=${encodeURIComponent(q)}&spoiler=${sp}`);
    list.textContent = '';
    if (!data.items?.length) {
      const p = document.createElement('p');
      p.className = 'adm-muted';
      p.textContent = 'لا توجد تعليقات مطابقة.';
      list.appendChild(p);
      return;
    }
    for (const c of data.items) {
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
        spPill.textContent = '⚠️ حرق';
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
      delBtn.textContent = '🗑️ حذف';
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
  } catch (e) {
    list.textContent = e.message;
  }
}

async function loadUsers() {
  const list = $('admUsersList');
  list.textContent = 'جارٍ تحميل المستخدمين…';
  try {
    const q = $('admUsersSearch').value.trim();
    const data = await apiJson(`/api/admin/users?q=${encodeURIComponent(q)}`);
    list.textContent = '';
    if (!data.items?.length) {
      const p = document.createElement('p');
      p.className = 'adm-muted';
      p.textContent = 'لا يوجد مستخدمون مطابقون.';
      list.appendChild(p);
      return;
    }
    for (const u of data.items) {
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
        admPill.textContent = '🛡️ مدير';
        top.appendChild(admPill);
      }
      if (u.muted) {
        const mPill = document.createElement('span');
        mPill.className = 'adm-pill danger';
        mPill.textContent = '🔇 مقيّد';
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
        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = `adm-btn adm-btn-sm ${u.muted ? '' : 'adm-btn-danger'}`;
        muteBtn.textContent = u.muted ? '🔓 إلغاء التقييد' : '🔇 تقييد التفاعل';
        muteBtn.addEventListener('click', async () => {
          muteBtn.disabled = true;
          try {
            await apiJson('/api/admin/users/mute', {
              method: 'POST',
              body: JSON.stringify({ username: u.username, muted: !u.muted }),
            });
            showToast(!u.muted ? `تم تقييد @${u.username}` : `تم فك تقييد @${u.username}`);
            loadUsers();
            loadOverview(true);
          } catch (e) {
            showToast(e.message);
            muteBtn.disabled = false;
          }
        });
        card.appendChild(muteBtn);
      }

      list.appendChild(card);
    }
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
    btn.textContent = '▶ تشغيل الفحص الشامل';
  }
}

async function loadOverview(silent = false) {
  try {
    const data = await apiJson('/api/admin/overview');
    $('admGate').classList.add('hidden');
    $('admShell').classList.remove('hidden');
    $('admRefreshBtn').classList.remove('hidden');
    renderOverview(data);
    if (!silent) showToast('مرحباً بك في لوحة الإدارة ✓');
  } catch (e) {
    $('admShell').classList.add('hidden');
    $('admGate').classList.remove('hidden');
    $('admGateActions').classList.remove('hidden');
    if (e.status === 401) {
      $('admGateIcon').textContent = '🔐';
      $('admGateTitle').textContent = 'يلزم تسجيل الدخول بحساب الإدارة';
      $('admGateDesc').textContent = 'سجّل الدخول بحساب Google الإداري للوصول إلى لوحة تحكم مانغا موشن.';
      $('admGoogleSignInBtn').classList.remove('hidden');
    } else {
      $('admGateIcon').textContent = '⛔';
      $('admGateTitle').textContent = 'الوصول مرفوض (403)';
      $('admGateDesc').textContent = e.message || 'هذا الحساب لا يملك صلاحية إدارة الموقع.';
      $('admGoogleSignInBtn').classList.add('hidden');
    }
  }
}

// Bindings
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

$('admCommentsFilterForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  loadComments();
});
$('admCommentsSpoilerOnly')?.addEventListener('change', loadComments);

$('admUsersFilterForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  loadUsers();
});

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
  } catch (e) {
    showToast(e.message);
  }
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
  } catch (e) {
    showToast(e.message);
  }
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
  } catch (e) {
    showToast(e.message);
  }
});

loadOverview(true);
