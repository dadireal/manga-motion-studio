import { detectPanelsForImage, applySmartVisionDirectorToChapter, AMBIENCE_META } from './panelDetector.js';
import { MangaAudioEngine } from './audioEngine.js';
import { MangaCinemaRenderer } from './cinemaRenderer.js';
import { fixRecordedVideoDuration } from './videoMuxFix.js';

const $ = (id) => document.getElementById(id);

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

function setBtnIco(el, iconName, text = '', iconCls = 'ico') {
  if (!el) return;
  el.textContent = '';
  if (iconName) el.appendChild(mkIco(iconName, iconCls));
  if (text) {
    const span = document.createElement('span');
    span.textContent = text;
    el.appendChild(span);
  }
}

function syncAudioMuteIcons() {
  const icoName = audio.muted ? 'volume-x' : 'volume-2';
  setBtnIco(ui.muteBtn, icoName, 'الصوت');
  if (ui.fsMuteBtn) setBtnIco(ui.fsMuteBtn, icoName);
}

function syncReaderLikeIcon(liked) {
  const useEl = ui.readerLikeBtn?.querySelector('use');
  if (useEl) useEl.setAttribute('href', liked ? '/icons.svg#i-heart-fill' : '/icons.svg#i-heart');
}

const ui = {
  brandHomeBtn: $('brandHomeBtn'),
  urlForm: $('urlForm'),
  chapterUrlInput: $('chapterUrlInput'),
  loadChapterBtn: $('loadChapterBtn'),
  homeNavBtn: $('homeNavBtn'),
  libraryNavBtn: $('libraryNavBtn'),
  libUpdatesBadge: $('libUpdatesBadge'),
  resumeReaderBtn: $('resumeReaderBtn'),
  shareChapterBtn: $('shareChapterBtn'),
  localFilesInput: $('localFilesInput'),
  openDrawerBtn: $('openDrawerBtn'),
  topbarInstallBtn: $('topbarInstallBtn'),
  homeInstallBtn: $('homeInstallBtn'),
  installAppModal: $('installAppModal'),
  closeInstallModalBtn: $('closeInstallModalBtn'),
  installModalDoneBtn: $('installModalDoneBtn'),
  installGuideBody: $('installGuideBody'),
  themeToggleBtn: $('themeToggleBtn'),
  themeToggleIcon: $('themeToggleIcon'),
  themeToggleLabel: $('themeToggleLabel'),
  themeMenu: $('themeMenu'),
  accountNavBtn: $('accountNavBtn'),
  accountAvatar: $('accountAvatar'),
  accountLabel: $('accountLabel'),
  closeDrawerBtn: $('closeDrawerBtn'),
  drawerBackdrop: $('drawerBackdrop'),
  studioDrawer: $('studioDrawer'),

  // Homepage full manga catalog
  homeView: $('homeView'),
  libraryView: $('libraryView'),
  readerView: $('readerView'),
  readerBackHomeBtn: $('readerBackHomeBtn'),
  homeContinueBtn: $('homeContinueBtn'),
  openPickerBtn: $('openPickerBtn'),
  homeLatestBtn: $('homeLatestBtn'),
  homeDemoBtn: $('homeDemoBtn'),
  heroSpotlight: $('heroSpotlight'),
  heroStageGrid: $('heroStageGrid'),
  heroContinueCard: $('heroContinueCard'),
  heroContTime: $('heroContTime'),
  heroContCoverWrap: $('heroContCoverWrap'),
  heroContCover: $('heroContCover'),
  heroContTitle: $('heroContTitle'),
  heroContSub: $('heroContSub'),
  heroContProgWrap: $('heroContProgWrap'),
  heroContProgLabel: $('heroContProgLabel'),
  heroContProgFill: $('heroContProgFill'),
  heroContResumeBtn: $('heroContResumeBtn'),
  heroContResumeLabel: $('heroContResumeLabel'),
  heroBackdrop: $('heroBackdrop'),
  heroPoster: $('heroPoster'),
  heroBadges: $('heroBadges'),
  heroTitle: $('heroTitle'),
  heroSubtitle: $('heroSubtitle'),
  heroDesc: $('heroDesc'),
  heroGenres: $('heroGenres'),
  heroReadBtn: $('heroReadBtn'),
  heroDetailsBtn: $('heroDetailsBtn'),
  heroPrevBtn: $('heroPrevBtn'),
  heroNextBtn: $('heroNextBtn'),
  heroDots: $('heroDots'),
  heroCounter: $('heroCounter'),
  weeklyPickSection: $('weeklyPickSection'),
  weeklyPickMeta: $('weeklyPickMeta'),
  weeklyPickToggleBtn: $('weeklyPickToggleBtn'),
  weeklyPickGrid: $('weeklyPickGrid'),
  mdSourceTabs: $('mdSourceTabs'),
  mdSourceDisclosure: $('mdSourceDisclosure'),
  mdSourceSummaryLabel: $('mdSourceSummaryLabel'),
  mdCatalogSelectFilters: $('mdCatalogSelectFilters'),
  mdSearchForm: $('mdSearchForm'),
  mdSearchInput: $('mdSearchInput'),
  mdLangSelect: $('mdLangSelect'),
  mdSortSelect: $('mdSortSelect'),
  mdSearchBtn: $('mdSearchBtn'),
  mdFormatChips: $('mdFormatChips'),
  mdStatusChips: $('mdStatusChips'),
  mdGenreChips: $('mdGenreChips'),
  mdStatusBar: $('mdStatusBar'),
  mdGridWrap: $('mdGridWrap'),
  mdGrid: $('mdGrid'),
  mdLoadMoreWrap: $('mdLoadMoreWrap'),
  mdLoadMoreBtn: $('mdLoadMoreBtn'),
  mdChaptersView: $('mdChaptersView'),
  mdBackToGridBtn: $('mdBackToGridBtn'),
  mdResumeSeriesBtn: $('mdResumeSeriesBtn'),
  mdReadFirstBtn: $('mdReadFirstBtn'),
  mdReadLatestBtn: $('mdReadLatestBtn'),
  mdLibStatusSelect: $('mdLibStatusSelect'),
  mdFavBtn: $('mdFavBtn'),
  mdSaveOfflineBtn: $('mdSaveOfflineBtn'),
  mdMergeSourcesBtn: $('mdMergeSourcesBtn'),
  mdSwitchLangBtn: $('mdSwitchLangBtn'),
  mdSelectedCover: $('mdSelectedCover'),
  mdSelectedTitle: $('mdSelectedTitle'),
  mdSelectedMeta: $('mdSelectedMeta'),
  mdSeriesBackdrop: $('mdSeriesBackdrop'),
  mdSeriesFacts: $('mdSeriesFacts'),
  mdSeriesSynopsisWrap: $('mdSeriesSynopsisWrap'),
  mdSeriesSynopsis: $('mdSeriesSynopsis'),
  mdSynopsisToggleBtn: $('mdSynopsisToggleBtn'),
  mdSeriesGenres: $('mdSeriesGenres'),
  mdLatestChaptersRow: $('mdLatestChaptersRow'),
  mdSeriesSubTabs: $('mdSeriesSubTabs'),
  mdChapterFilterRow: $('mdChapterFilterRow'),
  mdChaptersPane: $('mdChaptersPane'),
  mdSeriesInfoPane: $('mdSeriesInfoPane'),
  mdSeriesDetailCard: $('mdSeriesDetailCard'),
  mdSimilarSection: $('mdSimilarSection'),
  mdSimilarGrid: $('mdSimilarGrid'),
  mdSeriesCommentsPane: $('mdSeriesCommentsPane'),
  seriesRatingSummary: $('seriesRatingSummary'),
  seriesStarPicker: $('seriesStarPicker'),
  seriesCommentForm: $('seriesCommentForm'),
  seriesCommentInput: $('seriesCommentInput'),
  seriesCommentSpoiler: $('seriesCommentSpoiler'),
  seriesCommentSubmitBtn: $('seriesCommentSubmitBtn'),
  seriesCommentsList: $('seriesCommentsList'),
  mdChapterFilter: $('mdChapterFilter'),
  mdJumpChapterForm: $('mdJumpChapterForm'),
  mdJumpChapterInput: $('mdJumpChapterInput'),
  mdChapterSortBtn: $('mdChapterSortBtn'),
  mdChapterRanges: $('mdChapterRanges'),
  mdChaptersList: $('mdChaptersList'),
  mdChaptersMoreWrap: $('mdChaptersMoreWrap'),
  mdChaptersMoreBtn: $('mdChaptersMoreBtn'),

  // Personal Library & Account Profile View
  libProfileAvatar: $('libProfileAvatar'),
  libProfileName: $('libProfileName'),
  libSyncBadge: $('libSyncBadge'),
  libProfileSub: $('libProfileSub'),
  statLibraryCount: $('statLibraryCount'),
  statReadCount: $('statReadCount'),
  statReadingCount: $('statReadingCount'),
  statFavCount: $('statFavCount'),
  statStreakDays: $('statStreakDays'),
  statReadingHours: $('statReadingHours'),
  libAuthBtn: $('libAuthBtn'),
  libCheckUpdatesBtn: $('libCheckUpdatesBtn'),
  libClearOfflineBtn: $('libClearOfflineBtn'),
  libExportBtn: $('libExportBtn'),
  libImportInput: $('libImportInput'),
  libLogoutBtn: $('libLogoutBtn'),
  libContinueSection: $('libContinueSection'),
  libContinueStrip: $('libContinueStrip'),
  libShelfTabs: $('libShelfTabs'),
  libGrid: $('libGrid'),

  // Smart "اختر لي" Picker Modal
  pickerModal: $('pickerModal'),
  closePickerModalBtn: $('closePickerModalBtn'),
  pickerMoodGroup: $('pickerMoodGroup'),
  pickerLengthGroup: $('pickerLengthGroup'),
  pickerFormatGroup: $('pickerFormatGroup'),
  pickerResultsMeta: $('pickerResultsMeta'),
  pickerResults: $('pickerResults'),
  pickerRerollBtn: $('pickerRerollBtn'),
  pickerDoneBtn: $('pickerDoneBtn'),

  // Auth Sign-In / Sign-Up Modal
  authModal: $('authModal'),
  authModalTitle: $('authModalTitle'),
  closeAuthModalBtn: $('closeAuthModalBtn'),
  authGoogleBtn: $('authGoogleBtn'),
  authTabLogin: $('authTabLogin'),
  authTabRegister: $('authTabRegister'),
  authForm: $('authForm'),
  authUsernameInput: $('authUsernameInput'),
  authDisplayNameField: $('authDisplayNameField'),
  authDisplayNameInput: $('authDisplayNameInput'),
  authPasswordInput: $('authPasswordInput'),
  authErrorText: $('authErrorText'),
  authSubmitBtn: $('authSubmitBtn'),

  // Mobile native tab bar & bottom sheet
  mobileTabBar: $('mobileTabBar'),
  mobTabCatalog: $('mobTabCatalog'),
  mobTabXsano: $('mobTabXsano'),
  mobTabLibrary: $('mobTabLibrary'),
  mobTabContinue: $('mobTabContinue'),
  mobTabImport: $('mobTabImport'),
  quickImportSheet: $('quickImportSheet'),
  closeImportSheetBtn: $('closeImportSheetBtn'),
  mobileUrlForm: $('mobileUrlForm'),
  mobileChapterUrlInput: $('mobileChapterUrlInput'),
  mobileLocalFilesBtn: $('mobileLocalFilesBtn'),

  openAiModalBtn: $('openAiModalBtn'),

  chapterTitle: $('chapterTitle'),
  directorModeBadge: $('directorModeBadge'),
  toggleCreditsBtn: $('toggleCreditsBtn'),
  modeInteractiveBtn: $('modeInteractiveBtn'),
  modeScrollBtn: $('modeScrollBtn'),
  modeAutoBtn: $('modeAutoBtn'),
  modeClassicBtn: $('modeClassicBtn'),
  viewModeSelect: $('viewModeSelect'),
  sceneFramingSelect: $('sceneFramingSelect'),
  audioMoodSelect: $('audioMoodSelect'),
  openPageThumbsBtn: $('openPageThumbsBtn'),
  switchSourceBtn: $('switchSourceBtn'),
  switchSourceMenu: $('switchSourceMenu'),
  readerSaveOfflineBtn: $('readerSaveOfflineBtn'),
  readerLikeBtn: $('readerLikeBtn'),
  readerLikeCount: $('readerLikeCount'),
  readerCommentsBtn: $('readerCommentsBtn'),
  readerCommentsCount: $('readerCommentsCount'),
  chapterCommentsBackdrop: $('chapterCommentsBackdrop'),
  chapterCommentsDrawer: $('chapterCommentsDrawer'),
  chapterCommentsDrawerTitle: $('chapterCommentsDrawerTitle'),
  closeChapterCommentsBtn: $('closeChapterCommentsBtn'),
  chapterCommentForm: $('chapterCommentForm'),
  chapterCommentInput: $('chapterCommentInput'),
  chapterCommentSpoiler: $('chapterCommentSpoiler'),
  chapterCommentSubmitBtn: $('chapterCommentSubmitBtn'),
  chapterCommentsList: $('chapterCommentsList'),
  pageThumbsBackdrop: $('pageThumbsBackdrop'),
  pageThumbsDrawer: $('pageThumbsDrawer'),
  pageThumbsTitle: $('pageThumbsTitle'),
  closePageThumbsBtn: $('closePageThumbsBtn'),
  pageThumbsGrid: $('pageThumbsGrid'),
  readerDisplayBtn: $('readerDisplayBtn'),
  readerDisplayPopover: $('readerDisplayPopover'),
  rdpResetBtn: $('rdpResetBtn'),
  rdpBrightness: $('rdpBrightness'),
  rdpBrightnessVal: $('rdpBrightnessVal'),
  rdpWarmth: $('rdpWarmth'),
  rdpWarmthVal: $('rdpWarmthVal'),
  rdpContrast: $('rdpContrast'),
  rdpContrastVal: $('rdpContrastVal'),
  rdpHideSysBarCheck: $('rdpHideSysBarCheck'),
  rdpCleanImmersiveCheck: $('rdpCleanImmersiveCheck'),
  readerImmersiveBtn: $('readerImmersiveBtn'),
  immersiveExitBtn: $('immersiveExitBtn'),
  quickReelBtn: $('quickReelBtn'),
  bubbleZoomBtn: $('bubbleZoomBtn'),

  // Classic / Normal Manga Reader
  classicReaderStage: $('classicReaderStage'),
  classicLayoutStripBtn: $('classicLayoutStripBtn'),
  classicLayoutSingleBtn: $('classicLayoutSingleBtn'),
  classicLayoutDoubleBtn: $('classicLayoutDoubleBtn'),
  classicFitSelect: $('classicFitSelect'),
  classicAutoScrollBtn: $('classicAutoScrollBtn'),
  classicAutoSpeedSelect: $('classicAutoSpeedSelect'),
  classicGapCheck: $('classicGapCheck'),
  classicPageBadge: $('classicPageBadge'),
  classicPagesContainer: $('classicPagesContainer'),
  classicSingleNav: $('classicSingleNav'),
  classicPrevPageBtn: $('classicPrevPageBtn'),
  classicPageSlider: $('classicPageSlider'),
  classicNextPageBtn: $('classicNextPageBtn'),
  classicEndBar: $('classicEndBar'),
  classicPrevChBtn: $('classicPrevChBtn'),
  classicTopBtn: $('classicTopBtn'),
  classicNextChBtn: $('classicNextChBtn'),
  classicFloatingPill: $('classicFloatingPill'),
  classicAutoFab: $('classicAutoFab'),
  classicFabToggleBtn: $('classicFabToggleBtn'),
  classicFabSpeedBtn: $('classicFabSpeedBtn'),
  chapterNavGroup: $('chapterNavGroup'),
  prevChapterBtn: $('prevChapterBtn'),
  chapterPickerSelect: $('chapterPickerSelect'),
  nextChapterBtn: $('nextChapterBtn'),
  muteBtn: $('muteBtn'),
  fullscreenBtn: $('fullscreenBtn'),

  scrollStageTrack: $('scrollStageTrack'),
  canvasShell: $('canvasShell'),
  canvas: $('cinemaCanvas'),
  navNextZone: $('navNextZone'),
  navPrevZone: $('navPrevZone'),
  scrollModeHint: $('scrollModeHint'),
  loadingBadge: $('loadingBadge'),
  loadingBadgeText: $('loadingBadgeText'),
  startOverlay: $('startOverlay'),
  bigStartBtn: $('bigStartBtn'),
  overlaySubtitle: $('overlaySubtitle'),

  // Cinematic Fullscreen HUD
  fsHud: $('fsHud'),
  fsExitTopBtn: $('fsExitTopBtn'),
  fsChapterTitle: $('fsChapterTitle'),
  fsProgressMeta: $('fsProgressMeta'),
  fsPrevChapterBtn: $('fsPrevChapterBtn'),
  fsNextChapterBtn: $('fsNextChapterBtn'),
  fsTimeCounter: $('fsTimeCounter'),
  fsTimelineSlider: $('fsTimelineSlider'),
  fsPageCounter: $('fsPageCounter'),
  fsPrevPanelBtn: $('fsPrevPanelBtn'),
  fsPlayPauseBtn: $('fsPlayPauseBtn'),
  fsNextPanelBtn: $('fsNextPanelBtn'),
  fsSpeedBtn: $('fsSpeedBtn'),
  fsBubbleZoomBtn: $('fsBubbleZoomBtn'),
  fsMuteBtn: $('fsMuteBtn'),
  fsExitBtn: $('fsExitBtn'),

  chapterEndOverlay: $('chapterEndOverlay'),
  endOverlayTitle: $('endOverlayTitle'),
  endOverlayNextName: $('endOverlayNextName'),
  endCountdownWrap: $('endCountdownWrap'),
  endCountdownFill: $('endCountdownFill'),
  endCountdownText: $('endCountdownText'),
  endGoNextBtn: $('endGoNextBtn'),
  endCancelAutoBtn: $('endCancelAutoBtn'),
  endReplayBtn: $('endReplayBtn'),
  endCloseBtn: $('endCloseBtn'),
  toggleAutoNextChapter: $('toggleAutoNextChapter'),

  timelineCounter: $('timelineCounter'),
  timelineSlider: $('timelineSlider'),
  pageCounter: $('pageCounter'),
  prevPageBtn: $('prevPageBtn'),
  prevPanelBtn: $('prevPanelBtn'),
  playPauseBtn: $('playPauseBtn'),
  nextPanelBtn: $('nextPanelBtn'),
  nextPageBtn: $('nextPageBtn'),
  speedSelect: $('speedSelect'),
  exportVideoBtn: $('exportVideoBtn'),
  exportScopeSelect: $('exportScopeSelect'),

  detectedSummary: $('detectedSummary'),
  pagesStrip: $('pagesStrip'),
  panelsChips: $('panelsChips'),

  // Drawer audio & settings
  testSfxBtn: $('testSfxBtn'),
  sfxVol: $('sfxVol'),
  sfxVolVal: $('sfxVolVal'),
  ambVol: $('ambVol'),
  ambVolVal: $('ambVolVal'),
  togglePageTurn: $('togglePageTurn'),
  toggleHaptics: $('toggleHaptics'),
  toggleVfx: $('toggleVfx'),
  toggleSfxText: $('toggleSfxText'),
  toggleHud: $('toggleHud'),

  activePanelBadge: $('activePanelBadge'),
  panelEventInput: $('panelEventInput'),
  panelAmbienceSelect: $('panelAmbienceSelect'),
  panelSfxSelect: $('panelSfxSelect'),
  panelAtmoSelect: $('panelAtmoSelect'),
  panelCameraSelect: $('panelCameraSelect'),
  panelEntranceSelect: $('panelEntranceSelect'),
  panelDurationInput: $('panelDurationInput'),
  panelDurationLabel: $('panelDurationLabel'),
  panelShakeCheck: $('panelShakeCheck'),
  panelCaptionInput: $('panelCaptionInput'),
  saveScriptBtn: $('saveScriptBtn'),

  aspectSelect: $('aspectSelect'),
  readingOrderSelect: $('readingOrderSelect'),

  // AI modal
  aiModal: $('aiModal'),
  closeAiModalBtn: $('closeAiModalBtn'),
  aiProviderSelect: $('aiProviderSelect'),
  aiModelInput: $('aiModelInput'),
  aiBaseUrlField: $('aiBaseUrlField'),
  aiBaseUrlInput: $('aiBaseUrlInput'),
  aiApiKeyInput: $('aiApiKeyInput'),
  aiDirectPageBtn: $('aiDirectPageBtn'),
  aiDirectFullChapterBtn: $('aiDirectFullChapterBtn'),
  aiProgressWrap: $('aiProgressWrap'),
  aiProgressFill: $('aiProgressFill'),
  aiStatusText: $('aiStatusText'),

  toast: $('toast'),
};

const audio = new MangaAudioEngine();
const renderer = new MangaCinemaRenderer(ui.canvas);

const SCROLL_PX_PER_PANEL = 460;

const DEMO_CHAPTER_URL = 'https://www.xsano-manga.com/2023/03/207-ao-ashi.html';

const state = {
  activeView: 'home', // 'home' | 'library' | 'reader'
  chapterTitle: '',
  sourceUrl: '',
  seriesGenre: 'action',
  hasServerAi: false,
  navigation: null,
  activeSeriesChapters: null,
  activeSeriesItem: null,
  nextChapterPrefetched: false,
  chapterAnalysisDone: false,
  storyScript: null,
  pages: [],
  hideCreditPages: true,
  timeline: [],
  currentIdx: 0,
  bubbleZoomIdx: -1,
  readingMode: 'classic', // 'classic' (primary default) | 'auto' | 'interactive' | 'scroll'
  userPickedAspect: false,
  classic: {
    layout: localStorage.getItem('mm_classic_layout') || 'strip', // 'strip' | 'single'
    fit: localStorage.getItem('mm_classic_fit') || 'comfortable', // 'comfortable' | 'width' | 'height'
    gap: localStorage.getItem('mm_classic_gap') === '1',
    currentPagePos: 0,
    observer: null,
    autoScroll: false,
    autoSpeed: Number(localStorage.getItem('mm_classic_auto_speed')) || 42,
    autoCarry: 0,
    autoLastTs: 0,
    autoPausedUntil: 0,
  },
  isFullscreen: false,
  classicFullscreen: false,
  fsHideTimer: null,
  scroll: {
    targetPos: 0,
    smoothPos: 0,
    velocity: 0,
    lastIdx: 0,
    lastAudioFireTs: 0,
    endShown: false,
    pxPerPanel: SCROLL_PX_PER_PANEL,
  },
  autoNextChapter: localStorage.getItem('mm_auto_next') !== '0',
  endCountdownTimer: null,
  sessionStarted: false,
  isAutoPlaying: false,
  speed: Number(localStorage.getItem('mm_cinema_speed')) || 1.0,
  panelElapsed: 0,
  totalTime: 0,
  lastFrameTs: 0,
  isRecording: false,
  recorder: null,
  recordedChunks: [],
  recordingStopIdx: null,
  loadToken: 0,
  aiAbort: false,
};

function getSavedLastChapter() {
  try {
    const raw = localStorage.getItem('mm_last_chapter');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.url && /^https?:\/\//i.test(parsed.url)) return parsed;
  } catch {}
  return null;
}

function saveLastChapter(url, title) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  try {
    localStorage.setItem('mm_last_chapter', JSON.stringify({ url, title: title || 'آخر فصل', ts: Date.now() }));
  } catch {}
  refreshContinueButtons();
}

function formatRelativeArabicTime(ts) {
  const n = Number(ts);
  if (!n || !Number.isFinite(n)) return 'مؤخراً';
  const diffSec = Math.max(0, Math.floor((Date.now() - n) / 1000));
  if (diffSec < 90) return 'الآن';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `منذ ${mins} د`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `منذ ${hrs} س`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `منذ ${days} يوم`;
  return 'مؤخراً';
}

function getHeroContinueTarget() {
  const saved = getSavedLastChapter();
  let hist = [];
  let libMap = {};
  let catalogItems = [];
  let featuredItems = [];
  try { hist = Array.isArray(userState?.data?.history) ? userState.data.history : []; } catch {}
  try { libMap = userState?.data?.library || {}; } catch {}
  try { catalogItems = Array.isArray(mdCatalog?.items) ? mdCatalog.items : []; } catch {}
  try { featuredItems = Array.isArray(heroState?.items) ? heroState.items : []; } catch {}

  const hist0 = hist[0] || null;
  const activeUrl = state.sourceUrl && !state.sourceUrl.startsWith('local://') ? state.sourceUrl : null;

  let target = null;
  if (state.pages.length > 0) {
    const sItem = state.activeSeriesItem || null;
    const chNum = typeof extractChapterNumberFromTitle === 'function' ? extractChapterNumberFromTitle(state.chapterTitle) : null;
    target = {
      url: activeUrl || saved?.url || '',
      title: sItem?.arTitle || sItem?.title || state.chapterTitle || 'آخر فصل',
      chapterTitle: state.chapterTitle || saved?.title || 'متابعة القراءة',
      chapterNum: chNum,
      totalChapters: Number(sItem?.maxChapter || sItem?.chapterCount || 0) || null,
      panelIdx: state.currentPanelIdx || 0,
      totalPanels: state.panels?.length || state.pages.length || 0,
      coverUrl: sItem?.coverUrl || '',
      sourceLabel: sItem?.sourceLabel || '',
      ts: Date.now(),
      seriesItem: sItem,
    };
  } else if (hist0?.chapterUrl && (!saved?.ts || (Number(hist0.readAt) || 0) >= (Number(saved.ts) || 0) - 5000)) {
    const libRef = hist0.seriesKey ? libMap[hist0.seriesKey] : null;
    target = {
      url: hist0.chapterUrl,
      title: hist0.title || libRef?.arTitle || libRef?.title || hist0.chapterTitle || 'آخر فصل',
      chapterTitle: hist0.chapterTitle || (hist0.chapterNum != null ? `الفصل ${hist0.chapterNum}` : 'متابعة القراءة'),
      chapterNum: hist0.chapterNum ?? libRef?.lastChapterNum ?? null,
      totalChapters: Number(libRef?.maxChapter || libRef?.chapterCount || 0) || null,
      panelIdx: Number(hist0.panelIdx) || 0,
      totalPanels: Number(hist0.totalPanels) || 0,
      coverUrl: hist0.coverUrl || libRef?.coverUrl || '',
      sourceLabel: hist0.sourceLabel || libRef?.sourceLabel || '',
      ts: hist0.readAt || saved?.ts || 0,
      seriesItem: libRef || (hist0.seriesUrl || hist0.seriesId ? {
        key: hist0.seriesKey,
        id: hist0.seriesId,
        url: hist0.seriesUrl,
        title: hist0.rawTitle || hist0.title,
        arTitle: hist0.title,
        coverUrl: hist0.coverUrl,
        source: hist0.source,
        sourceLabel: hist0.sourceLabel,
      } : null),
    };
  } else if (saved?.url) {
    const histMatch = hist.find((h) => h.chapterUrl === saved.url) || null;
    const libMatch = Object.values(libMap).find((l) => l?.lastChapterUrl === saved.url) || null;
    const chNum = histMatch?.chapterNum ?? libMatch?.lastChapterNum ??
      (typeof extractChapterNumberFromTitle === 'function' ? extractChapterNumberFromTitle(saved.title) : null);
    target = {
      url: saved.url,
      title: histMatch?.title || libMatch?.arTitle || libMatch?.title || saved.title || 'آخر فصل',
      chapterTitle: histMatch?.chapterTitle || saved.title || 'متابعة القراءة',
      chapterNum: chNum,
      totalChapters: Number(libMatch?.maxChapter || libMatch?.chapterCount || 0) || null,
      panelIdx: Number(histMatch?.panelIdx) || 0,
      totalPanels: Number(histMatch?.totalPanels) || 0,
      coverUrl: histMatch?.coverUrl || libMatch?.coverUrl || '',
      sourceLabel: histMatch?.sourceLabel || libMatch?.sourceLabel || '',
      ts: saved.ts || histMatch?.readAt || 0,
      seriesItem: libMatch || null,
    };
  }

  // Enrich cover or totalChapters from already-loaded catalog / featured items when available
  if (target && (!target.coverUrl || !target.totalChapters)) {
    const normTitle = String(target.title || '').trim().toLowerCase();
    const match = [...featuredItems, ...catalogItems].find((it) => {
      if (!it) return false;
      const a = String(it.arTitle || '').trim().toLowerCase();
      const t = String(it.title || '').trim().toLowerCase();
      return (a && normTitle && (normTitle === a || normTitle.includes(a))) ||
        (t && normTitle && (normTitle === t || normTitle.includes(t)));
    });
    if (match) {
      if (!target.coverUrl && match.coverUrl) target.coverUrl = match.coverUrl;
      if (!target.totalChapters && (match.maxChapter || match.chapterCount)) {
        target.totalChapters = Number(match.maxChapter || match.chapterCount) || null;
      }
      if (!target.sourceLabel && match.sourceLabel) target.sourceLabel = match.sourceLabel;
    }
  }

  return target;
}

function refreshContinueButtons() {
  const target = getHeroContinueTarget();
  const hasResume = Boolean(target);

  if (ui.resumeReaderBtn) {
    ui.resumeReaderBtn.classList.toggle('hidden', state.activeView === 'reader' || !hasResume);
  }

  const heroVisible = Boolean(ui.heroSpotlight && !ui.heroSpotlight.classList.contains('hidden'));
  const showHeroCard = Boolean(hasResume && heroVisible && ui.heroContinueCard);

  if (ui.heroContinueCard) {
    ui.heroContinueCard.classList.toggle('hidden', !showHeroCard);
  }
  if (ui.heroStageGrid) {
    ui.heroStageGrid.classList.toggle('is-solo', !showHeroCard);
  }

  if (showHeroCard && target) {
    if (ui.heroContTime) {
      ui.heroContTime.textContent = formatRelativeArabicTime(target.ts);
    }
    if (ui.heroContTitle) {
      ui.heroContTitle.textContent = target.title || 'آخر فصل';
    }
    if (ui.heroContSub) {
      const subParts = [];
      if (target.chapterTitle && target.chapterTitle !== target.title) {
        subParts.push(target.chapterTitle);
      } else if (target.chapterNum != null) {
        subParts.push(`الفصل ${target.chapterNum}`);
      }
      if (target.sourceLabel) subParts.push(target.sourceLabel);
      ui.heroContSub.textContent = subParts.join(' • ') || 'فصل محفوظ للمتابعة';
    }
    if (ui.heroContCover && ui.heroContCoverWrap) {
      const safeCover = target.coverUrl && (typeof isSafeImageSrc !== 'function' || isSafeImageSrc(target.coverUrl))
        ? target.coverUrl
        : '';
      if (safeCover) {
        if (ui.heroContCover.getAttribute('src') !== safeCover) {
          ui.heroContCover.src = safeCover;
        }
        ui.heroContCover.alt = target.title || 'غلاف العمل';
        ui.heroContCoverWrap.classList.remove('no-img');
      } else {
        ui.heroContCover.removeAttribute('src');
        ui.heroContCoverWrap.classList.add('no-img');
      }
    }
    if (ui.heroContProgWrap && ui.heroContProgLabel && ui.heroContProgFill) {
      const progMetaLabel = ui.heroContProgWrap.querySelector('.hero-cont-prog-meta > span:first-child');
      if (target.chapterNum != null && target.totalChapters && target.totalChapters > 0) {
        const cur = Number(target.chapterNum);
        const tot = Math.max(cur, Number(target.totalChapters));
        const pct = Math.max(6, Math.min(100, Math.round((cur / tot) * 100)));
        if (progMetaLabel) progMetaLabel.textContent = 'تقدم السلسلة';
        ui.heroContProgLabel.textContent = `${cur} / ${tot}`;
        ui.heroContProgFill.style.width = `${pct}%`;
        ui.heroContProgWrap.classList.remove('hidden');
      } else if (target.totalPanels > 1) {
        const curP = Math.min(target.totalPanels, Math.max(1, (target.panelIdx || 0) + 1));
        const pct = Math.max(8, Math.min(100, Math.round((curP / target.totalPanels) * 100)));
        if (progMetaLabel) progMetaLabel.textContent = 'تقدم الفصل';
        ui.heroContProgLabel.textContent = `${curP} / ${target.totalPanels}`;
        ui.heroContProgFill.style.width = `${pct}%`;
        ui.heroContProgWrap.classList.remove('hidden');
      } else {
        ui.heroContProgWrap.classList.add('hidden');
      }
    }
    if (ui.heroContResumeLabel) {
      const btnCh = target.chapterNum != null ? `الفصل ${target.chapterNum}` : String(target.chapterTitle || 'القراءة').slice(0, 22);
      ui.heroContResumeLabel.textContent = `متابعة: ${btnCh}`;
    }
  }

  if (ui.homeContinueBtn) {
    if (hasResume && !showHeroCard) {
      const label = String(target.chapterTitle || target.title || 'آخر فصل').slice(0, 34);
      ui.homeContinueBtn.textContent = `متابعة: ${label}`;
      ui.homeContinueBtn.classList.remove('hidden');
    } else {
      ui.homeContinueBtn.classList.add('hidden');
    }
  }
}

function syncMobileTabHighlight() {
  if (!ui.mobileTabBar) return;
  const isHome = state.activeView === 'home';
  const isLibrary = state.activeView === 'library';
  const showBar = isHome || isLibrary;
  ui.mobileTabBar.classList.toggle('hidden', !showBar);
  if (showBar) {
    ui.mobTabCatalog?.classList.toggle('active', isHome && mdCatalog.source === 'complete');
    ui.mobTabXsano?.classList.toggle('active', isHome && mdCatalog.source === 'all');
    ui.mobTabLibrary?.classList.toggle('active', isLibrary);
    ui.mobTabContinue?.classList.remove('active');
    ui.mobTabImport?.classList.remove('active');
  }
}

function setActiveView(view, { pushHistory = true } = {}) {
  const prevView = state.activeView;
  state.activeView = view;
  const isHome = view === 'home';
  const isLibrary = view === 'library';
  const isReader = view === 'reader';

  ui.homeView.classList.toggle('hidden', !isHome);
  ui.libraryView.classList.toggle('hidden', !isLibrary);
  ui.readerView.classList.toggle('hidden', !isReader);
  document.body.classList.toggle('reader-active', isReader);
  document.body.classList.toggle(
    'series-detail-open',
    isHome && Boolean(ui.mdChaptersView && !ui.mdChaptersView.classList.contains('hidden'))
  );
  ui.shareChapterBtn.classList.toggle('hidden', !isReader);
  ui.openDrawerBtn.classList.toggle('hidden', !isReader);
  ui.homeNavBtn.classList.toggle('btn-primary', isHome);
  ui.libraryNavBtn.classList.toggle('btn-primary', isLibrary);

  if (!isReader) {
    state.isAutoPlaying = false;
    setClassicAutoScroll(false);
    audio.stopSoundscape();
    if (state.isFullscreen) toggleCinemaFullscreen();
    setReaderImmersive(false);
    openPageThumbsDrawer(false);
    openChapterCommentsDrawer(false);
    closeReaderDisplayPopover();
    closeSwitchSourceMenu();
    openDrawer(false);
    hideChapterEndOverlay();
    if (state.bubbleZoomIdx >= 0) {
      state.bubbleZoomIdx = -1;
      renderer.setBubbleZoomIndex(-1);
    }
    if (pushHistory && (window.location.search.includes('chapter=') || window.location.search.includes('view='))) {
      try {
        window.history.pushState({ view }, '', isLibrary ? '/?view=library' : '/');
      } catch {}
    } else if (pushHistory && isLibrary && !window.location.search.includes('view=library')) {
      try {
        window.history.pushState({ view: 'library' }, '', '/?view=library');
      } catch {}
    }
    if (prevView !== view) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (isHome && !mdCatalog.loadedOnce) {
      syncCatalogControlsVisibility();
      loadCatalogPage({ reset: true });
    }
    if (isLibrary) {
      renderLibraryView();
    }
  } else {
    ui.quickImportSheet?.classList.add('hidden');
    if (prevView !== 'reader') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    updateScrollTrackHeight();
  }

  refreshContinueButtons();
  syncMobileTabHighlight();
  if (!isReader) flushPendingAutoUpdate();
}

function syncUrlBarToChapter(chapterUrl) {
  if (!chapterUrl || !/^https?:\/\//i.test(chapterUrl)) return;
  try {
    const nextUrl = new URL(window.location.href);
    const hadChapter = nextUrl.searchParams.has('chapter');
    nextUrl.searchParams.set('chapter', chapterUrl);
    if (!hadChapter) {
      window.history.pushState({ view: 'reader', chapter: chapterUrl }, '', nextUrl.toString());
    } else {
      window.history.replaceState({ view: 'reader', chapter: chapterUrl }, '', nextUrl.toString());
    }
  } catch {}
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function prewarmUpcomingSfx(fromIdx) {
  const upcoming = state.timeline[fromIdx + 1];
  if (upcoming?.sfx && upcoming.sfx !== 'none') {
    audio.prewarmPanelSfx?.(upcoming.sfx);
  }
}

function saveProgressAndPrefetch(idx) {
  if (state.sourceUrl) {
    try {
      localStorage.setItem(`mm_prog_${state.sourceUrl}`, JSON.stringify({ idx, ts: Date.now() }));
    } catch {}
    recordChapterProgress({
      chapterUrl: state.sourceUrl,
      chapterTitle: state.chapterTitle,
      panelIdx: idx,
      totalPanels: Math.max(1, state.timeline.length),
      silent: true,
    });
  }
  if (!state.nextChapterPrefetched && state.navigation?.nextUrl && state.timeline.length > 5 && idx >= state.timeline.length * 0.8) {
    state.nextChapterPrefetched = true;
    fetch(`/api/extract?url=${encodeURIComponent(state.navigation.nextUrl)}`).catch(() => {});
  }
}

function getStickyStageTop() {
  return window.innerWidth <= 768 ? 8 : 12;
}

function updateScrollTrackHeight() {
  if (!ui.scrollStageTrack || !ui.canvasShell) return;
  if (state.readingMode !== 'scroll') {
    ui.scrollStageTrack.style.height = '';
    return;
  }
  const total = Math.max(1, state.timeline.length);
  const stageH = ui.canvasShell.offsetHeight || Math.round(window.innerHeight * 0.72);
  const scrollablePx = total * state.scroll.pxPerPanel;
  ui.scrollStageTrack.style.height = `${Math.round(stageH + scrollablePx)}px`;
}

function scrollWindowToPanel(idx, smooth = false) {
  if (state.readingMode !== 'scroll' || !ui.scrollStageTrack) return;
  const rect = ui.scrollStageTrack.getBoundingClientRect();
  const trackDocTop = rect.top + window.scrollY;
  const targetY = Math.max(0, trackDocTop - getStickyStageTop() + idx * state.scroll.pxPerPanel);
  window.scrollTo({ top: targetY, behavior: smooth ? 'smooth' : 'auto' });
}

function readScrollTargetFromWindow() {
  if (state.activeView !== 'reader' || state.readingMode !== 'scroll' || !ui.scrollStageTrack || !state.timeline.length) return;
  const rect = ui.scrollStageTrack.getBoundingClientRect();
  const stickyTop = getStickyStageTop();
  const scrolledIntoTrack = stickyTop - rect.top;
  const maxIdx = Math.max(0, state.timeline.length - 1);
  const maxPos = maxIdx + 0.99;
  const rawPos = scrolledIntoTrack / state.scroll.pxPerPanel;
  state.scroll.targetPos = Math.max(0, Math.min(maxPos, rawPos));

  if (ui.scrollModeHint && scrolledIntoTrack > 55) {
    ui.scrollModeHint.classList.add('hidden');
  }

  if (!state.sessionStarted && scrolledIntoTrack > 45 && state.timeline.length > 0) {
    state.sessionStarted = true;
    ui.startOverlay.classList.add('hidden');
    const curPanel = getCurrentPanel();
    audio.startSoundscape(curPanel?.ambience || 'silence');
    prewarmUpcomingSfx(state.currentIdx);
  }
}

let toastTimer = null;
function showToast(msg, isError = false) {
  ui.toast.textContent = msg;
  ui.toast.classList.toggle('error', isError);
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 3600);
}

function setLoading(visible, text = '') {
  ui.loadingBadge.classList.toggle('hidden', !visible);
  if (text) ui.loadingBadgeText.textContent = text;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر تحميل الصورة'));
    img.src = src;
  });
}

function getVisiblePages() {
  return state.pages.filter((p) => !(state.hideCreditPages && p.isCreditPage));
}

function getDisplayPageInfo(pageIndex) {
  const visible = getVisiblePages();
  const pos = visible.findIndex((p) => p.index === pageIndex);
  return {
    displayPageNum: pos >= 0 ? pos + 1 : pageIndex + 1,
    displayTotalPages: Math.max(1, visible.length),
  };
}

function rebuildTimeline(keepPanelId = null) {
  const flat = [];
  for (const page of getVisiblePages()) {
    if (!page.panels?.length) continue;
    for (const panel of page.panels) {
      flat.push(panel);
    }
  }
  state.timeline = flat;

  if (keepPanelId) {
    const found = flat.findIndex((p) => p.id === keepPanelId);
    state.currentIdx = found >= 0 ? found : Math.min(state.currentIdx, Math.max(0, flat.length - 1));
  } else {
    state.currentIdx = Math.min(state.currentIdx, Math.max(0, flat.length - 1));
  }

  ui.timelineSlider.max = String(Math.max(0, flat.length - 1));
  ui.timelineSlider.value = String(state.currentIdx);
  if (ui.fsTimelineSlider) {
    ui.fsTimelineSlider.max = String(Math.max(0, flat.length - 1));
    ui.fsTimelineSlider.value = String(state.currentIdx);
  }
  updateScrollTrackHeight();
  updateCreditToggleBadge();
  updateDirectorBadge();
  updateDetectedSummary();
  updateTransportButtons();
}

function updateCreditToggleBadge() {
  const creditCount = state.pages.filter((p) => p.isCreditPage).length;
  if (creditCount > 0) {
    ui.toggleCreditsBtn.style.display = 'inline-flex';
    ui.toggleCreditsBtn.textContent = state.hideCreditPages
      ? `تم تخطي ${creditCount} صفحات فريق ترجمة (إظهار)`
      : `إخفاء ${creditCount} صفحات فريق ترجمة`;
  } else {
    ui.toggleCreditsBtn.style.display = 'none';
  }
}

function updateDirectorBadge() {
  const directedPanels = state.timeline.filter((p) => p.directed).length;
  const smartPanels = state.timeline.filter((p) => p.smartVision).length;
  if (directedPanels > 0) {
    ui.directorModeBadge.className = 'badge badge-synced';
    setBtnIco(ui.directorModeBadge, 'film', 'إخراج سينمائي مطابق', 'ico ico-sm');
  } else if (smartPanels > 0) {
    ui.directorModeBadge.className = 'badge badge-synced';
    setBtnIco(ui.directorModeBadge, 'zap', 'إخراج بصري تلقائي', 'ico ico-sm');
  } else if (state.timeline.length > 0) {
    ui.directorModeBadge.className = 'badge badge-neutral';
    setBtnIco(ui.directorModeBadge, 'book-open', 'جاهز للقراءة', 'ico ico-sm');
  } else {
    ui.directorModeBadge.className = 'badge';
    ui.directorModeBadge.textContent = 'بانتظار التحميل';
  }
}

function renderChapterNavigation() {
  const nav = state.navigation;
  const chapters = nav?.chapters || [];
  const hasAnyNav = Boolean(nav?.prevUrl || nav?.nextUrl || chapters.length > 1);

  ui.chapterNavGroup.style.display = hasAnyNav ? 'inline-flex' : 'none';
  if (!hasAnyNav) return;

  ui.prevChapterBtn.disabled = !nav.prevUrl;
  ui.prevChapterBtn.title = nav.prevTitle || 'الفصل السابق';
  if (ui.fsPrevChapterBtn) {
    ui.fsPrevChapterBtn.disabled = !nav.prevUrl;
    ui.fsPrevChapterBtn.title = nav.prevTitle || 'الفصل السابق';
  }
  if (ui.classicPrevChBtn) ui.classicPrevChBtn.disabled = !nav.prevUrl;

  ui.nextChapterBtn.disabled = !nav.nextUrl;
  ui.nextChapterBtn.title = nav.nextTitle || 'الفصل التالي';
  if (ui.fsNextChapterBtn) {
    ui.fsNextChapterBtn.disabled = !nav.nextUrl;
    ui.fsNextChapterBtn.title = nav.nextTitle || 'الفصل التالي';
  }
  if (ui.classicNextChBtn) ui.classicNextChBtn.disabled = !nav.nextUrl;

  ui.chapterPickerSelect.innerHTML = '';
  if (chapters.length > 0) {
    ui.chapterPickerSelect.style.display = 'inline-block';
    for (const ch of chapters) {
      const opt = document.createElement('option');
      opt.value = ch.url;
      opt.textContent = ch.title || `الفصل ${ch.num}`;
      if (ch.url === state.sourceUrl) opt.selected = true;
      ui.chapterPickerSelect.appendChild(opt);
    }
  } else {
    ui.chapterPickerSelect.style.display = 'none';
  }
}

function hideChapterEndOverlay() {
  if (state.endCountdownTimer) {
    clearInterval(state.endCountdownTimer);
    state.endCountdownTimer = null;
  }
  ui.chapterEndOverlay.classList.add('hidden');
}

function showChapterEndOverlay() {
  hideChapterEndOverlay();
  state.isAutoPlaying = false;
  updateTransportButtons();

  ui.endOverlayTitle.textContent = `انتهى: ${state.chapterTitle || 'الفصل'}`;
  const hasNext = Boolean(state.navigation?.nextUrl);

  ui.endGoNextBtn.style.display = hasNext ? 'inline-flex' : 'none';
  ui.endOverlayNextName.textContent = hasNext
    ? `الفصل التالي: ${state.navigation.nextTitle || 'التالي'}`
    : 'وصلت إلى آخر فصل متاح حالياً';

  ui.chapterEndOverlay.classList.remove('hidden');

  if (hasNext && state.autoNextChapter) {
    const totalMs = 4200;
    const startTs = performance.now();
    ui.endCountdownWrap.style.display = 'block';
    ui.endCancelAutoBtn.style.display = 'inline-flex';
    ui.endCountdownFill.style.width = '100%';

    state.endCountdownTimer = setInterval(() => {
      const elapsed = performance.now() - startTs;
      const rem = Math.max(0, totalMs - elapsed);
      const sec = Math.ceil(rem / 1000);
      ui.endCountdownFill.style.width = `${Math.max(0, (rem / totalMs) * 100)}%`;
      ui.endCountdownText.textContent = `الانتقال تلقائياً خلال ${sec} ثوانٍ...`;

      if (rem <= 0) {
        hideChapterEndOverlay();
        navigateToChapter(state.navigation.nextUrl, true);
      }
    }, 80);
  } else {
    ui.endCountdownWrap.style.display = 'none';
    ui.endCancelAutoBtn.style.display = 'none';
    ui.endCountdownText.textContent = hasNext ? 'اضغط للانتقال إلى الفصل التالي متى شئت' : '';
  }
}

function navigateToChapter(url, keepSessionActive = true) {
  if (!url) return;
  hideChapterEndOverlay();
  ui.chapterUrlInput.value = url;
  loadChapterFromUrl(url, { continueSession: keepSessionActive });
}

function updateDetectedSummary() {
  const visible = getVisiblePages();
  const analyzed = visible.filter((p) => p.analyzed).length;
  ui.detectedSummary.textContent = `${analyzed}/${visible.length} صفحة مانغا • ${state.timeline.length} مشهد`;
}

function updateTransportButtons() {
  const hasItems = state.timeline.length > 0;
  ui.playPauseBtn.disabled = !hasItems;
  ui.prevPanelBtn.disabled = !hasItems || state.currentIdx <= 0;
  ui.nextPanelBtn.disabled = !hasItems || state.currentIdx >= state.timeline.length - 1;
  ui.prevPageBtn.disabled = !hasItems;
  ui.nextPageBtn.disabled = !hasItems;
  ui.exportVideoBtn.disabled = !hasItems;

  setBtnIco(ui.playPauseBtn, state.isAutoPlaying ? 'pause' : 'play-fill', state.isAutoPlaying ? 'إيقاف التلقائي' : 'تشغيل تلقائي', 'ico ico-sm');
  ui.modeInteractiveBtn.classList.toggle('active', state.readingMode === 'interactive');
  ui.modeScrollBtn.classList.toggle('active', state.readingMode === 'scroll');
  ui.modeAutoBtn.classList.toggle('active', state.readingMode === 'auto');
  ui.modeClassicBtn.classList.toggle('active', state.readingMode === 'classic');

  if (ui.fsPlayPauseBtn) {
    ui.fsPlayPauseBtn.disabled = !hasItems;
    setBtnIco(ui.fsPlayPauseBtn, state.isAutoPlaying ? 'pause' : 'play-fill', state.isAutoPlaying ? 'إيقاف' : 'تشغيل', 'ico ico-sm');
    ui.fsPrevPanelBtn.disabled = !hasItems || state.currentIdx <= 0;
    ui.fsNextPanelBtn.disabled = !hasItems || state.currentIdx >= state.timeline.length - 1;
    ui.fsSpeedBtn.textContent = `${state.speed}x`;
    setBtnIco(ui.fsMuteBtn, audio.muted ? 'volume-x' : 'volume-2');
  }
}

function getCurrentPanel() {
  return state.timeline[state.currentIdx] || null;
}

function getCurrentPage() {
  const panel = getCurrentPanel();
  return panel ? state.pages[panel.pageIndex] || null : null;
}

function startReaderSession(autoMode = false) {
  if (!state.timeline.length) return;
  state.sessionStarted = true;
  ui.startOverlay.classList.add('hidden');

  const panel = getCurrentPanel();
  const panelX = panel ? (panel.focal?.x ?? panel.rect.x + panel.rect.w * 0.5) : 0.5;
  audio.startSoundscape(panel?.ambience || 'silence');
  if (panel?.sfx && panel.sfx !== 'none') {
    audio.playSfx(panel.sfx, { panelX });
  }
  prewarmUpcomingSfx(state.currentIdx);

  if (autoMode) {
    setReadingMode('auto');
    state.isAutoPlaying = true;
  } else {
    state.isAutoPlaying = state.readingMode === 'auto';
  }
  updateTransportButtons();
}

function renderClassicReader() {
  const pages = getVisiblePages();
  const total = pages.length;
  const container = ui.classicPagesContainer;
  if (state.classic.observer) {
    state.classic.observer.disconnect();
    state.classic.observer = null;
  }

  const isSingle = state.classic.layout === 'single';
  const isDouble = state.classic.layout === 'double';
  const isPaged = isSingle || isDouble;
  ui.classicLayoutStripBtn.classList.toggle('active', !isPaged);
  ui.classicLayoutSingleBtn.classList.toggle('active', isSingle);
  ui.classicLayoutDoubleBtn?.classList.toggle('active', isDouble);
  ui.classicSingleNav.classList.toggle('hidden', !isPaged || total === 0);
  const showStripFloating = !isPaged && total > 0 && state.readingMode === 'classic';
  ui.classicFloatingPill.classList.toggle('hidden', !showStripFloating);
  ui.classicAutoFab.classList.toggle('hidden', !showStripFloating);
  ui.classicAutoScrollBtn.classList.toggle('hidden', isPaged);
  ui.classicAutoSpeedSelect.classList.toggle('hidden', isPaged);
  if (isPaged && state.classic.autoScroll) {
    setClassicAutoScroll(false);
  }
  syncClassicAutoScrollUi();

  const layoutCls = isDouble ? 'layout-double' : isSingle ? 'layout-single' : 'layout-strip';
  container.className = `classic-pages ${layoutCls} fit-${state.classic.fit}${state.classic.gap && !isPaged ? ' with-gap' : ''}`;
  container.innerHTML = '';

  if (!total) {
    ui.classicPageBadge.textContent = 'جارٍ التحميل…';
    container.innerHTML = '<div style="padding:48px 16px; color:var(--text-3);">جارٍ تحميل صفحات الفصل…</div>';
    return;
  }

  state.classic.currentPagePos = Math.max(0, Math.min(total - 1, state.classic.currentPagePos));
  ui.classicPageSlider.max = String(Math.max(0, total - 1));
  ui.classicPageSlider.value = String(state.classic.currentPagePos);
  updateClassicPageIndicators(state.classic.currentPagePos, total);

  if (isPaged) {
    const indices = isDouble && state.classic.currentPagePos + 1 < total
      ? [state.classic.currentPagePos, state.classic.currentPagePos + 1]
      : [state.classic.currentPagePos];
    for (const pageIdx of indices) {
      const p = pages[pageIdx];
      const wrap = document.createElement('div');
      wrap.className = 'classic-page-wrap';
      const img = document.createElement('img');
      img.className = 'classic-page-img';
      img.src = p.src;
      img.alt = `صفحة ${pageIdx + 1}`;
      img.decoding = 'async';
      wrap.appendChild(img);
      container.appendChild(wrap);
    }
    const step = isDouble ? 2 : 1;
    ui.classicPrevPageBtn.disabled = state.classic.currentPagePos <= 0;
    ui.classicNextPageBtn.disabled = state.classic.currentPagePos + step >= total;
    // Preload next 1-2 pages cleanly for instant flip!
    for (let k = 1; k <= step; k++) {
      const nextP = pages[state.classic.currentPagePos + indices.length - 1 + k];
      if (nextP) {
        const pre = new Image();
        pre.src = nextP.src;
      }
    }
    return;
  }

  const frag = document.createDocumentFragment();
  pages.forEach((p, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'classic-page-wrap is-loading';
    wrap.dataset.pos = String(idx);
    const img = document.createElement('img');
    img.className = 'classic-page-img';
    img.src = p.src;
    img.alt = `صفحة ${idx + 1}`;
    img.loading = idx < 6 ? 'eager' : 'lazy';
    if (idx < 2) img.fetchPriority = 'high';
    img.decoding = 'async';
    const clearLoading = () => wrap.classList.remove('is-loading');
    img.addEventListener('load', clearLoading, { once: true });
    img.addEventListener('error', clearLoading, { once: true });
    if (img.complete) clearLoading();
    wrap.appendChild(img);
    frag.appendChild(wrap);
  });
  container.appendChild(frag);

  if (typeof IntersectionObserver !== 'undefined') {
    state.classic.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const pos = Number(entry.target.dataset.pos || 0);
            state.classic.currentPagePos = pos;
            updateClassicPageIndicators(pos, total);
          }
        }
      },
      { rootMargin: '-35% 0px -35% 0px', threshold: 0.01 }
    );
    container.querySelectorAll('.classic-page-wrap').forEach((el) => state.classic.observer.observe(el));
  }
}

function updateClassicPageIndicators(pos, total) {
  const txt = `صفحة ${pos + 1} / ${total}`;
  ui.classicPageBadge.textContent = txt;
  ui.classicFloatingPill.textContent = `${pos + 1} / ${total}`;
  ui.classicPageSlider.value = String(pos);
  if (state.sourceUrl && total > 0) {
    recordChapterProgress({
      chapterUrl: state.sourceUrl,
      chapterTitle: state.chapterTitle,
      panelIdx: pos,
      totalPanels: total,
      silent: true,
    });
    // Pre-warm next chapter cleanly at 70% through classic mode for instant Next Chapter flip!
    if (!state.nextChapterPrefetched && state.navigation?.nextUrl && total >= 3 && (pos + 1) / total >= 0.7) {
      state.nextChapterPrefetched = true;
      const skipQ = state.activeSeriesChapters?.length > 1 ? '&skipNav=1' : '';
      fetch(`/api/extract?url=${encodeURIComponent(state.navigation.nextUrl)}${skipQ}`).catch(() => {});
    }
  }
}

function stepClassicSinglePage(delta) {
  const pages = getVisiblePages();
  if (!pages.length) return;
  const step = state.classic.layout === 'double' ? 2 : 1;
  const nextPos = state.classic.currentPagePos + delta * step;
  if (nextPos < 0) {
    if (state.classic.currentPagePos > 0) {
      state.classic.currentPagePos = 0;
      renderClassicReader();
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    return;
  }
  if (nextPos >= pages.length) {
    if (state.navigation?.nextUrl) {
      navigateToChapter(state.navigation.nextUrl, false);
    } else {
      showToast('وصلت إلى آخر صفحة في الفصل');
    }
    return;
  }
  state.classic.currentPagePos = nextPos;
  if (audio.pageTurnEnabled && !audio.muted) {
    audio.playSfx('pageTurn');
  }
  audio.triggerHaptic?.('page');
  renderClassicReader();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function setReadingMode(mode, { persistSeries = true, autoStart = false } = {}) {
  const prevMode = state.readingMode;
  const nextMode =
    mode === 'auto' ? 'auto' : mode === 'scroll' ? 'scroll' : mode === 'classic' ? 'classic' : 'interactive';
  state.readingMode = nextMode;

  // Tachiyomi-style per-series remembered reading mode
  if (persistSeries && state.activeSeriesItem) {
    const sKey = getSeriesLibraryKey(state.activeSeriesItem);
    if (sKey && sKey !== '__proto__' && sKey !== 'constructor' && sKey !== 'prototype') {
      const prevMap = userState.data.prefs?.seriesModes && typeof userState.data.prefs.seriesModes === 'object'
        ? userState.data.prefs.seriesModes
        : {};
      if (prevMap[sKey] !== nextMode) {
        const nextMap = { ...prevMap, [sKey]: nextMode };
        const keys = Object.keys(nextMap);
        if (keys.length > 160) delete nextMap[keys[0]];
        userState.data.prefs = { ...(userState.data.prefs || {}), seriesModes: nextMap };
        scheduleUserSync();
      }
    }
  }

  const isScroll = nextMode === 'scroll';
  const isClassic = nextMode === 'classic';
  document.body.classList.toggle('scroll-mode', isScroll);
  ui.scrollStageTrack?.classList.toggle('scroll-active', isScroll);

  // Toggle Cinema Stage vs Classic Manga Reader cleanly!
  ui.classicReaderStage.classList.toggle('hidden', !isClassic);
  ui.scrollStageTrack.classList.toggle('hidden', isClassic);
  document.querySelector('.transport-bar')?.classList.toggle('hidden', isClassic);
  document.querySelector('.filmstrip-card')?.classList.toggle('hidden', isClassic);
  ui.viewModeSelect.style.display = isClassic ? 'none' : '';
  if (ui.sceneFramingSelect) ui.sceneFramingSelect.style.display = isClassic ? 'none' : '';
  ui.bubbleZoomBtn.style.display = isClassic ? 'none' : '';
  ui.fullscreenBtn.style.display = '';

  if (isClassic) {
    state.isAutoPlaying = false;
    if (state.isFullscreen) toggleCinemaFullscreen();
    // Sync classic reader to exact page currently open in Cinema mode
    const curPanel = getCurrentPanel();
    const visible = getVisiblePages();
    if (curPanel && visible.length) {
      const pos = visible.findIndex((p) => p.index === curPanel.pageIndex);
      if (pos >= 0) state.classic.currentPagePos = pos;
    }
    renderClassicReader();
    updateTransportButtons();
    syncFullscreenBtnUi();
    return;
  }

  if (
    state.classicFullscreen ||
    document.body.classList.contains('reader-immersive') ||
    getNativeFullscreenElement() === document.documentElement
  ) {
    setReaderImmersive(false);
  } else {
    ++fullscreenReqSeq;
  }
  syncFullscreenBtnUi();

  ui.classicFloatingPill.classList.add('hidden');
  ui.classicAutoFab.classList.add('hidden');
  setClassicAutoScroll(false);
  // If user loaded a chapter in Classic mode (which skipped heavy panel analysis), start analyzing now on switch!
  const needsAnalysis = !state.chapterAnalysisDone && state.pages.length > 0 && state.pages.some((p) => !p.analyzed);
  if (needsAnalysis) {
    if (autoStart) ui.startOverlay?.classList.add('hidden');
    analyzePagesProgressively(state.loadToken, Boolean(autoStart));
  } else if (autoStart && state.timeline.length > 0) {
    startReaderSession(nextMode === 'auto');
  }
  if (prevMode === 'classic') {
    // Sync cinema mode back to exact page the reader reached in Classic mode!
    const visible = getVisiblePages();
    const pageObj = visible[state.classic.currentPagePos];
    if (pageObj) {
      const tlIdx = state.timeline.findIndex((p) => p.pageIndex === pageObj.index);
      if (tlIdx >= 0) goToTimelineIndex(tlIdx, { triggerAudio: false, capturePrev: false });
    }
  }

  if (nextMode === 'auto') {
    if (state.sessionStarted) state.isAutoPlaying = true;
  } else {
    state.isAutoPlaying = false;
  }

  if (isScroll) {
    renderer.prevCam = null;
    const curPanel = getCurrentPanel();
    if (curPanel) renderer.lastPageIndex = curPanel.pageIndex;
    state.scroll.targetPos = state.currentIdx;
    state.scroll.smoothPos = state.currentIdx;
    state.scroll.velocity = 0;
    state.scroll.lastIdx = state.currentIdx;
    state.scroll.endShown = false;
    updateScrollTrackHeight();
    if (ui.scrollModeHint) ui.scrollModeHint.classList.remove('hidden');
    if (prevMode !== 'scroll') {
      requestAnimationFrame(() => {
        updateScrollTrackHeight();
        scrollWindowToPanel(state.currentIdx, false);
      });
    }
  } else {
    updateScrollTrackHeight();
    if (ui.scrollModeHint) ui.scrollModeHint.classList.add('hidden');
    if (prevMode === 'scroll') {
      hideChapterEndOverlay();
      window.scrollTo({ top: 0, behavior: 'auto' });
      state.panelElapsed = 0;
    }
  }

  updateTransportButtons();
}

function goToTimelineIndex(idx, { triggerAudio = true, capturePrev = true } = {}) {
  if (!state.timeline.length) return;
  const clamped = Math.max(0, Math.min(state.timeline.length - 1, idx));

  const prevPanel = getCurrentPanel();
  const prevPage = prevPanel ? state.pages[prevPanel.pageIndex] : null;
  if (capturePrev && prevPanel && prevPage?.img && state.readingMode !== 'scroll') {
    const prevDur = Math.max(0.6, prevPanel.duration / state.speed);
    renderer.captureCameraSnapshot(prevPage.img, prevPanel, Math.min(1, state.panelElapsed / prevDur), state.panelElapsed);
  }

  const prevPageIdx = prevPanel ? prevPanel.pageIndex : -1;
  state.currentIdx = clamped;
  renderer.resetUserZoom?.();
  state.panelElapsed = 0;
  state.bubbleZoomIdx = -1;
  renderer.setBubbleZoomIndex(-1);

  if (state.readingMode === 'scroll') {
    state.scroll.targetPos = clamped;
    state.scroll.smoothPos = clamped;
    state.scroll.velocity = 0;
    state.scroll.lastIdx = clamped;
    state.scroll.endShown = false;
    renderer.prevCam = null;
    scrollWindowToPanel(clamped, false);
  }

  const nextPanel = getCurrentPanel();
  if (!nextPanel) return;

  saveProgressAndPrefetch(clamped);

  if (triggerAudio && state.sessionStarted) {
    const panelX = nextPanel.focal?.x ?? (nextPanel.rect.x + nextPanel.rect.w * 0.5);
    const isPageChange = prevPageIdx !== -1 && prevPageIdx !== nextPanel.pageIndex;
    audio.transitionToPanel({
      ambience: nextPanel.ambience || 'silence',
      sfx: nextPanel.sfx || 'none',
      panelX,
      pageTurn: isPageChange,
      haptic: nextPanel.haptic || 'none',
      directed: Boolean(nextPanel.directed),
    });
  }

  prewarmUpcomingSfx(clamped);
  syncUiToCurrentPanel();
}

function cycleBubbleZoom() {
  const panel = getCurrentPanel();
  const bubbles = panel?.bubbles || [];
  if (!bubbles.length) {
    showToast('لا توجد فقاعات حوار صغيرة مكتشفة في هذا المشهد');
    return;
  }
  state.bubbleZoomIdx++;
  if (state.bubbleZoomIdx >= bubbles.length) {
    state.bubbleZoomIdx = -1;
  }
  renderer.setBubbleZoomIndex(state.bubbleZoomIdx);
}

function syncUiToCurrentPanel() {
  const panel = getCurrentPanel();
  ui.timelineSlider.value = String(state.currentIdx);
  ui.timelineCounter.textContent = state.timeline.length
    ? `${state.currentIdx + 1} / ${state.timeline.length}`
    : '0 / 0';

  if (!panel) {
    ui.pageCounter.textContent = 'صفحة 0/0';
    return;
  }

  const { displayPageNum, displayTotalPages } = getDisplayPageInfo(panel.pageIndex);
  ui.pageCounter.textContent = `صفحة ${displayPageNum}/${displayTotalPages}`;
  ui.activePanelBadge.textContent = `ص${displayPageNum} • مشهد ${panel.panelIndex + 1}`;
  if (ui.fsTimelineSlider) {
    ui.fsChapterTitle.textContent = state.chapterTitle || 'مانغا موشن';
    ui.fsProgressMeta.textContent = `صفحة ${displayPageNum}/${displayTotalPages} • مشهد ${state.currentIdx + 1}/${state.timeline.length}`;
    ui.fsTimeCounter.textContent = `${state.currentIdx + 1} / ${state.timeline.length}`;
    ui.fsPageCounter.textContent = `ص ${displayPageNum}/${displayTotalPages}`;
    ui.fsTimelineSlider.max = String(Math.max(0, state.timeline.length - 1));
    ui.fsTimelineSlider.value = String(state.currentIdx);
  }

  // Sync studio drawer fields
  ui.panelEventInput.value = panel.eventLabel || '';
  ui.panelAmbienceSelect.value = panel.ambience || 'silence';
  ui.panelSfxSelect.value = panel.sfx || 'none';
  ui.panelAtmoSelect.value = panel.atmosphere || 'none';
  ui.panelCameraSelect.value = panel.cameraMove || 'steady';
  ui.panelEntranceSelect.value = panel.entrance || 'popOut';
  ui.panelDurationInput.value = String(panel.duration || 4.0);
  ui.panelDurationLabel.textContent = `${Number(panel.duration || 4.0).toFixed(1)}s`;
  ui.panelShakeCheck.checked = Boolean(panel.shake);
  ui.panelCaptionInput.value = panel.caption || '';

  // Highlight active page thumb
  const thumbs = ui.pagesStrip.querySelectorAll('.page-thumb');
  thumbs.forEach((el) => {
    const pIdx = Number(el.dataset.pageIndex);
    el.classList.toggle('active', pIdx === panel.pageIndex);
  });
  const activeThumb = ui.pagesStrip.querySelector(`.page-thumb[data-page-index="${panel.pageIndex}"]`);
  if (activeThumb && state.readingMode !== 'scroll' && state.readingMode !== 'classic') {
    // Scroll ONLY the horizontal strip container — NEVER call scrollIntoView() which hijacks vertical page scroll on mobile!
    const strip = ui.pagesStrip;
    if (strip && strip.scrollWidth > strip.clientWidth) {
      const stripRect = strip.getBoundingClientRect();
      const thumbRect = activeThumb.getBoundingClientRect();
      const delta = (thumbRect.left + thumbRect.width / 2) - (stripRect.left + stripRect.width / 2);
      if (Math.abs(delta) > 8) {
        strip.scrollBy({ left: delta, behavior: 'smooth' });
      }
    }
  }

  renderPanelChipsForPage(panel.pageIndex, panel.id);
  updateTransportButtons();
}

function renderPagesStrip() {
  ui.pagesStrip.innerHTML = '';
  const pagesToShow = getVisiblePages();
  pagesToShow.forEach((p, displayIdx) => {
    const div = document.createElement('div');
    div.className = `page-thumb ${p.isCreditPage ? 'credit-page' : ''}`;
    div.dataset.pageIndex = String(p.index);
    const img = document.createElement('img');
    img.src = p.src;
    img.alt = `صفحة ${displayIdx + 1}`;
    img.loading = 'lazy';
    const lbl = document.createElement('div');
    lbl.className = 'page-thumb-label';
    lbl.textContent = p.isCreditPage ? 'فريق' : `ص ${displayIdx + 1}`;
    div.append(img, lbl);
    div.addEventListener('click', () => jumpToPage(p.index));
    ui.pagesStrip.appendChild(div);
  });
}

function renderPanelChipsForPage(pageIndex, activePanelId) {
  const page = state.pages[pageIndex];
  ui.panelsChips.innerHTML = '';
  if (!page || !page.panels?.length) return;

  page.panels.forEach((panel, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `panel-chip ${panel.id === activePanelId ? 'active' : ''}`;
    const envMeta = AMBIENCE_META[panel.ambience] || AMBIENCE_META.silence;
    const label = panel.eventLabel ? panel.eventLabel.slice(0, 26) : `مشهد ${i + 1}`;
    btn.textContent = `${i + 1}. ${label}`;
    if (panel.sfx && panel.sfx !== 'none') {
      btn.appendChild(mkIco('volume-2', 'ico ico-xs'));
    }
    btn.addEventListener('click', () => {
      const globalIdx = state.timeline.findIndex((p) => p.id === panel.id);
      if (globalIdx >= 0) {
        if (!state.sessionStarted) startReaderSession(false);
        goToTimelineIndex(globalIdx);
      }
    });
    ui.panelsChips.appendChild(btn);
  });
}

function jumpToPage(pageIndex) {
  const idx = state.timeline.findIndex((p) => p.pageIndex === pageIndex);
  if (idx >= 0) {
    if (!state.sessionStarted) startReaderSession(false);
    goToTimelineIndex(idx);
  } else {
    showToast('هذه الصفحة قيد التحليل...');
  }
}

function stepPage(delta) {
  const cur = getCurrentPanel();
  if (!cur) return;
  const visible = getVisiblePages();
  const pos = visible.findIndex((p) => p.index === cur.pageIndex);
  const nextPos = Math.max(0, Math.min(visible.length - 1, pos + delta));
  if (visible[nextPos]) jumpToPage(visible[nextPos].index);
}

async function analyzePagesProgressively(token, continueSession = false) {
  const readingOrder = ui.readingOrderSelect.value;
  const scriptPages = state.storyScript?.pages || {};

  const orderedIndices = [
    ...state.pages.filter((p) => !p.serverLikelyCredit && !scriptPages[String(p.index)]?.isCreditPage).map((p) => p.index),
    ...state.pages.filter((p) => p.serverLikelyCredit || scriptPages[String(p.index)]?.isCreditPage).map((p) => p.index),
  ];

  let firstReadyShown = false;

  for (let step = 0; step < orderedIndices.length; step++) {
    if (token !== state.loadToken) return;
    // Don't waste phone CPU/bandwidth slicing canvas panels while reading in Classic vertical mode!
    if (state.readingMode === 'classic') {
      setLoading(false);
      return;
    }
    const i = orderedIndices[step];
    const page = state.pages[i];
    if (page.analyzed) continue;
    setLoading(true, `جارٍ تحضير الصفحة ${step + 1} من ${orderedIndices.length}...`);

    // Parallel 2-page lookahead prefetch so Cinema decoding is ~2x faster!
    for (let ahead = 1; ahead <= 2; ahead++) {
      const nextIdx = orderedIndices[step + ahead];
      if (nextIdx !== undefined && state.pages[nextIdx] && !state.pages[nextIdx].img && !state.pages[nextIdx]._prefetch) {
        state.pages[nextIdx]._prefetch = loadImage(state.pages[nextIdx].src).catch(() => null);
      }
    }

    try {
      if (!page.img) {
        page.img = page._prefetch ? (await page._prefetch) || (await loadImage(page.src)) : await loadImage(page.src);
      }
      if (token !== state.loadToken) return;

      const scriptPage = scriptPages[String(i)] || null;
      const detected = detectPanelsForImage(page.img, {
        readingOrder,
        pageIndex: i,
        scriptPage,
        serverLikelyCredit: page.serverLikelyCredit,
        sceneFraming: ui.sceneFramingSelect?.value || 'scene',
      });

      page.panels = detected.panels;
      page.isCreditPage = detected.isCreditPage;
      page.pageSummary = detected.pageSummary || '';
      page.analyzed = true;

      // Apply Zero-API Smart Vision Director incrementally ONLY on this new page (O(1) instead of O(N^2)!)
      if (!state.storyScript) {
        applySmartVisionDirectorToChapter([page]);
      }

      const prevVisibleCount = ui.pagesStrip.children.length;
      const currentId = getCurrentPanel()?.id || null;
      rebuildTimeline(currentId);
      if (prevVisibleCount !== getVisiblePages().length) {
        renderPagesStrip();
      }

      if (!firstReadyShown && !page.isCreditPage && page.panels.length > 0) {
        firstReadyShown = true;
        const firstP = state.timeline[0];
        if (firstP?.sfx && firstP.sfx !== 'none') {
          audio.prewarmPanelSfx?.(firstP.sfx);
        }
        goToTimelineIndex(0, { triggerAudio: continueSession, capturePrev: false });
        if (continueSession) {
          startReaderSession(state.readingMode === 'auto');
        }
      } else {
        syncUiToCurrentPanel();
      }
    } catch (err) {
      console.warn(`Failed page ${i + 1}:`, err);
    }

    await new Promise((r) => setTimeout(r, 15));
  }

  if (token === state.loadToken) {
    state.chapterAnalysisDone = true;
    setLoading(false);
    if (!state.storyScript) {
      applySmartVisionDirectorToChapter(state.pages, {
        seriesGenre: state.seriesGenre,
        chapterTitle: state.chapterTitle,
      });
      rebuildTimeline(getCurrentPanel()?.id || null);
    } else {
      updateScrollTrackHeight();
    }
    renderPagesStrip();
    syncUiToCurrentPanel();

    // If the site owner configured an invisible server-side AI key in .env, silently enrich & cache!
    if (!state.storyScript && state.hasServerAi) {
      runSilentServerAiEnrichment(token);
    }

    const skipped = state.pages.filter((p) => p.isCreditPage).length;
    const msg = state.storyScript
      ? `الفصل جاهز بإخراج سينمائي مطابق للأحداث (${state.timeline.length} مشهد${skipped ? `، وتخطي ${skipped} صفحات فريق` : ''})`
      : `الفصل جاهز بالإخراج البصري التلقائي (${state.timeline.length} مشهد بدون أي إعدادات!)`;
    showToast(msg);
  }
}

async function runSilentServerAiEnrichment(token) {
  const targets = getVisiblePages();
  let prevSummary = 'بداية الفصل';
  let lastEnv = 'silence';
  for (const page of targets) {
    if (token !== state.loadToken) return;
    try {
      const out = await aiDirectOnePage(page, prevSummary, lastEnv, true);
      prevSummary = out.summary;
      lastEnv = out.lastEnv;
      rebuildTimeline(getCurrentPanel()?.id || null);
      syncUiToCurrentPanel();
    } catch {
      return; // Fall back silently to Smart Vision Director
    }
  }
  if (token === state.loadToken) {
    await saveCurrentChapterScript(true);
  }
}

async function loadChapterFromUrl(url, { continueSession = false, seriesChapters = undefined, seriesItem = undefined } = {}) {
  if (seriesChapters !== undefined) {
    state.activeSeriesChapters = Array.isArray(seriesChapters) && seriesChapters.length > 1 ? seriesChapters : null;
  }
  if (seriesItem !== undefined) {
    state.activeSeriesItem = seriesItem;
    if (!continueSession && seriesItem) {
      const sKey = getSeriesLibraryKey(seriesItem);
      const savedMode = sKey ? userState.data.prefs?.seriesModes?.[sKey] : null;
      if (savedMode && savedMode !== state.readingMode) {
        setReadingMode(savedMode, { persistSeries: false });
      }
    }
  } else if (seriesChapters === null) {
    state.activeSeriesItem = null;
  }
  setActiveView('reader', { pushHistory: false });
  const token = ++state.loadToken;
  hideChapterEndOverlay();
  if (!continueSession) {
    state.sessionStarted = false;
    state.isAutoPlaying = false;
    audio.stopSoundscape();
    ui.startOverlay.classList.remove('hidden');
  } else {
    state.isAutoPlaying = false;
    audio.fadeOutInterruptibleSfx(0.18);
    ui.startOverlay.classList.add('hidden');
  }

  ui.loadChapterBtn.disabled = true;
  state.pages = [];
  state.timeline = [];
  state.currentIdx = 0;
  state.chapterAnalysisDone = false;
  renderer.prevImg = null;
  renderer.prevCam = null;
  renderer.lastPageIndex = -1;
  ui.timelineSlider.max = '0';
  ui.timelineSlider.value = '0';
  ui.timelineCounter.textContent = '0 / 0';
  ui.pageCounter.textContent = 'صفحة 0/0';
  ui.pagesStrip.innerHTML = '';
  ui.panelsChips.innerHTML = '';
  if (ui.classicPagesContainer && state.readingMode === 'classic') {
    ui.classicPagesContainer.innerHTML = '<div class="classic-loading-state"><span class="spinner"></span><span>جارٍ تحميل صفحات الفصل…</span></div>';
  }
  setLoading(true, 'جارٍ استخراج صفحات الفصل...');

  try {
    const hasLocalNav = Array.isArray(state.activeSeriesChapters) && state.activeSeriesChapters.length > 1;
    const extractEndpoint = `/api/extract?url=${encodeURIComponent(url)}${hasLocalNav ? '&skipNav=1' : ''}`;
    const res = await fetch(extractEndpoint);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'فشل استخراج الفصل');
    if (token !== state.loadToken) return;

    state.storyScript = data.storyScript || null;
    state.seriesGenre = data.seriesGenre || 'action';
    state.hasServerAi = Boolean(data.hasServerAi);
    state.navigation = data.navigation || null;
    // If reading from a cross-source merged chapter list, stitch Prev/Next/Picker seamlessly across ALL sites!
    if (Array.isArray(state.activeSeriesChapters) && state.activeSeriesChapters.length > 1) {
      const normUrl = (u) => String(u || '').trim().replace(/\/+$/, '');
      const targetNorm = normUrl(data.sourceUrl || url);
      const mIdx = state.activeSeriesChapters.findIndex((c) => normUrl(c.url) === targetNorm);
      if (mIdx >= 0) {
        const list = state.activeSeriesChapters;
        state.navigation = {
          prevUrl: mIdx > 0 ? list[mIdx - 1].url : null,
          prevTitle: mIdx > 0 ? list[mIdx - 1].title : null,
          nextUrl: mIdx < list.length - 1 ? list[mIdx + 1].url : null,
          nextTitle: mIdx < list.length - 1 ? list[mIdx + 1].title : null,
          chapters: list.map((c) => ({
            url: c.url,
            title: c.group ? `${c.title} (${c.group})` : c.title,
            num: c.num,
          })),
        };
      } else {
        state.activeSeriesChapters = null;
      }
    }
    state.nextChapterPrefetched = false;
    state.chapterAnalysisDone = false;
    state.chapterTitle = state.storyScript?.title || data.title || 'فصل مانغا';
    state.sourceUrl = data.sourceUrl || url;
    ui.chapterTitle.textContent = state.chapterTitle;
    ui.chapterUrlInput.value = state.sourceUrl;
    syncUrlBarToChapter(state.sourceUrl);
    syncReaderOfflineBtn(state.sourceUrl);
    loadChapterCommunityState(state.sourceUrl);
    saveLastChapter(state.sourceUrl, state.chapterTitle);
    recordChapterProgress({
      chapterUrl: state.sourceUrl,
      chapterTitle: state.chapterTitle,
      panelIdx: 0,
      totalPanels: Math.max(1, data.pages?.length || 1),
      silent: false,
    });

    renderChapterNavigation();

    state.pages = data.pages.map((p, idx) => ({
      index: idx,
      src: p.proxyUrl,
      remoteUrl: p.url,
      img: null,
      analyzed: false,
      serverLikelyCredit: Boolean(p.likelyCredit),
      isCreditPage: Boolean(p.likelyCredit || state.storyScript?.pages?.[String(idx)]?.isCreditPage),
      pageSummary: '',
      panels: [],
    }));
    state.timeline = [];
    state.currentIdx = 0;
    state.panelElapsed = 0;
    state.scroll.targetPos = 0;
    state.scroll.smoothPos = 0;
    state.scroll.velocity = 0;
    state.scroll.lastIdx = 0;
    state.scroll.endShown = false;
    renderer.prevCam = null;
    renderer.lastPageIndex = -1;
    renderer.resetAtmospheres?.();
    updateScrollTrackHeight();

    renderPagesStrip();
    updateDirectorBadge();
    if (state.readingMode === 'classic') {
      state.classic.currentPagePos = 0;
      setLoading(false);
      renderClassicReader();
    } else {
      analyzePagesProgressively(token, continueSession);
    }
  } catch (err) {
    setLoading(false);
    if (ui.classicPagesContainer && state.readingMode === 'classic' && !state.pages.length) {
      ui.classicPagesContainer.innerHTML = '';
    }
    showToast(err.message || 'حدث خطأ أثناء تحميل الرابط', true);
  } finally {
    ui.loadChapterBtn.disabled = false;
  }
}

async function loadLocalFiles(fileList) {
  const files = Array.from(fileList)
    .filter((f) => f.type.startsWith('image/'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  if (!files.length) {
    showToast('يرجى اختيار ملفات صور (JPG / PNG / WebP)', true);
    return;
  }

  const token = ++state.loadToken;
  setActiveView('reader', { pushHistory: false });
  state.sessionStarted = false;
  state.isAutoPlaying = false;
  audio.stopSoundscape();
  ui.startOverlay.classList.remove('hidden');
  state.storyScript = null;
  state.navigation = null;
  renderChapterNavigation();
  hideChapterEndOverlay();
  state.sourceUrl = `local://${files[0].name}_${files.length}`;
  state.chapterTitle = `فصل محلي (${files.length} صفحة)`;
  ui.chapterTitle.textContent = state.chapterTitle;

  state.pages = files.map((file, idx) => ({
    index: idx,
    src: URL.createObjectURL(file),
    img: null,
    analyzed: false,
    serverLikelyCredit: false,
    isCreditPage: false,
    pageSummary: '',
    panels: [],
  }));
  state.timeline = [];
  state.currentIdx = 0;
  state.panelElapsed = 0;
  state.chapterAnalysisDone = false;
  state.scroll.targetPos = 0;
  state.scroll.smoothPos = 0;
  state.scroll.velocity = 0;
  state.scroll.lastIdx = 0;
  state.scroll.endShown = false;
  renderer.prevCam = null;
  renderer.lastPageIndex = -1;
  updateScrollTrackHeight();

  renderPagesStrip();
  if (state.readingMode === 'classic') {
    state.classic.currentPagePos = 0;
    setLoading(false);
    renderClassicReader();
  } else {
    analyzePagesProgressively(token);
  }
}

function buildCurrentScriptPayload() {
  const pagesObj = {};
  for (const page of state.pages) {
    if (page.isCreditPage) {
      pagesObj[String(page.index)] = { isCreditPage: true, pageSummary: page.pageSummary || 'صفحة فريق ترجمة' };
    } else if (page.panels?.length) {
      pagesObj[String(page.index)] = {
        isCreditPage: false,
        pageSummary: page.pageSummary || '',
        panels: page.panels.map((p) => ({
          rect: p.rect,
          eventLabel: p.eventLabel || '',
          ambience: p.ambience || 'silence',
          sfx: p.sfx || 'none',
          atmosphere: p.atmosphere || 'none',
          entrance: p.entrance || 'popOut',
          shake: Boolean(p.shake),
          cameraMove: p.cameraMove || 'steady',
          readingSeconds: p.duration || 4.0,
          caption: p.caption || '',
        })),
      };
    }
  }
  return {
    title: state.chapterTitle,
    directorType: 'story-matched',
    pages: pagesObj,
  };
}

async function saveCurrentChapterScript(silent = false) {
  if (!state.sourceUrl) return;
  try {
    const res = await fetch('/api/script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceUrl: state.sourceUrl,
        script: buildCurrentScriptPayload(),
      }),
    });
    if (!res.ok) throw new Error('فشل حفظ الإخراج');
    if (!silent) showToast('تم حفظ إخراج الفصل بنجاح — سيتم تحميله تلقائياً في المرة القادمة');
  } catch (err) {
    if (!silent) showToast(err.message, true);
  }
}

// ===================== AI STORY DIRECTOR (SINGLE PAGE & FULL CHAPTER) =====================

function encodePageImageToBase64(img) {
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const tmp = document.createElement('canvas');
  tmp.width = Math.max(64, Math.round((img.naturalWidth || 800) * scale));
  tmp.height = Math.max(64, Math.round((img.naturalHeight || 1200) * scale));
  tmp.getContext('2d').drawImage(img, 0, 0, tmp.width, tmp.height);
  return tmp.toDataURL('image/jpeg', 0.82).split(',')[1];
}

async function aiDirectOnePage(page, previousSummary, currentEnv, useServerKey = false) {
  const provider = useServerKey ? undefined : ui.aiProviderSelect.value;
  const apiKey = useServerKey ? '' : ui.aiApiKeyInput.value.trim();
  const model = useServerKey ? '' : ui.aiModelInput.value.trim();
  const baseUrl = useServerKey ? '' : ui.aiBaseUrlInput.value.trim();

  if (!page.img) page.img = await loadImage(page.src);
  if (!page.panels?.length) {
    const det = detectPanelsForImage(page.img, {
      readingOrder: ui.readingOrderSelect.value,
      pageIndex: page.index,
      serverLikelyCredit: page.serverLikelyCredit,
      sceneFraming: ui.sceneFramingSelect?.value || 'scene',
    });
    page.panels = det.panels;
    page.isCreditPage = det.isCreditPage;
    page.analyzed = true;
  }

  const res = await fetch('/api/ai-direct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider,
      apiKey,
      model,
      baseUrl,
      imageBase64: encodePageImageToBase64(page.img),
      mimeType: 'image/jpeg',
      panelCount: page.panels.length,
      panelRects: page.panels.map((p) => p.rect),
      mangaTitle: state.chapterTitle,
      previousSummary,
      currentEnv,
    }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'فشل تحليل الذكاء الاصطناعي');

  if (data.isCreditPage) {
    page.isCreditPage = true;
    page.pageSummary = data.pageSummary || 'صفحة فريق ترجمة';
    return { summary: previousSummary, lastEnv: currentEnv };
  }

  page.pageSummary = data.pageSummary || '';
  const aiPanels = Array.isArray(data.panels) ? data.panels : [];
  let lastEnv = currentEnv;

  page.panels.forEach((panel, idx) => {
    const ai = aiPanels[idx];
    if (!ai) return;
    panel.eventLabel = ai.eventLabel || panel.eventLabel;
    panel.ambience = ai.ambience || 'silence';
    panel.sfx = ai.sfx || 'none';
    panel.atmosphere = ai.atmosphere || 'none';
    if (ai.entrance) panel.entrance = ai.entrance;
    if (typeof ai.sfxText === 'string') panel.sfxText = ai.sfxText;
    panel.shake = Boolean(ai.shake);
    panel.cameraMove = ai.cameraMove || panel.cameraMove;
    if (ai.readingSeconds) panel.duration = Number(ai.readingSeconds);
    if (typeof ai.caption === 'string') panel.caption = ai.caption;
    panel.directed = true;
    lastEnv = panel.ambience;
  });

  return { summary: page.pageSummary || previousSummary, lastEnv };
}

function saveAiSettings() {
  localStorage.setItem('mm_ai_provider', ui.aiProviderSelect.value);
  localStorage.setItem('mm_ai_key', ui.aiApiKeyInput.value.trim());
  localStorage.setItem('mm_ai_model', ui.aiModelInput.value.trim());
  localStorage.setItem('mm_ai_baseurl', ui.aiBaseUrlInput.value.trim());
}

async function runAiDirector(fullChapter = false) {
  const apiKey = ui.aiApiKeyInput.value.trim();
  if (!apiKey) {
    ui.aiStatusText.textContent = 'يرجى إدخال مفتاح API أولاً.';
    return;
  }
  saveAiSettings();

  ui.aiDirectPageBtn.disabled = true;
  ui.aiDirectFullChapterBtn.disabled = true;

  try {
    if (!fullChapter) {
      const page = getCurrentPage();
      if (!page) throw new Error('حمّل فصلاً أولاً');
      ui.aiStatusText.textContent = `جارٍ قراءة وتحليل الصفحة الحالية بالذكاء الاصطناعي...`;
      await aiDirectOnePage(page, '', getCurrentPanel()?.ambience || 'silence');
      rebuildTimeline(getCurrentPanel()?.id);
      syncUiToCurrentPanel();
      await saveCurrentChapterScript(true);
      ui.aiStatusText.textContent = `تم إخراج الصفحة وحفظها. ${page.pageSummary || ''}`;
      showToast('تم ربط أصوات وأجواء الصفحة بالأحداث الفعلية');
    } else {
      const targets = getVisiblePages();
      if (!targets.length) throw new Error('لا توجد صفحات لتحليلها');
      ui.aiProgressWrap.style.display = 'block';
      ui.aiProgressFill.style.width = '0%';

      let prevSummary = 'بداية الفصل';
      let lastEnv = 'silence';

      for (let i = 0; i < targets.length; i++) {
        const page = targets[i];
        ui.aiStatusText.textContent = `جارٍ تحليل الصفحة ${i + 1} من ${targets.length} مع تتبّع سياق القصة...`;
        const out = await aiDirectOnePage(page, prevSummary, lastEnv);
        prevSummary = out.summary;
        lastEnv = out.lastEnv;

        const pct = Math.round(((i + 1) / targets.length) * 100);
        ui.aiProgressFill.style.width = `${pct}%`;
        rebuildTimeline(getCurrentPanel()?.id);
        renderPagesStrip();
        syncUiToCurrentPanel();
      }

      await saveCurrentChapterScript(true);
      ui.aiStatusText.textContent = `اكتمل إخراج الفصل بالكامل (${targets.length} صفحة) وتم حفظه تلقائياً.`;
      showToast('اكتمل إخراج الفصل بالكامل وربط الأصوات بالأحداث');
    }
  } catch (err) {
    ui.aiStatusText.textContent = err.message;
    showToast(err.message, true);
  } finally {
    ui.aiDirectPageBtn.disabled = false;
    ui.aiDirectFullChapterBtn.disabled = false;
  }
}

// ===================== VIDEO EXPORT (NATIVE MP4 FOR REELS / WEBM FALLBACK) =====================

function startOrStopRecording() {
  if (state.isRecording) {
    stopRecording();
    return;
  }
  if (!state.timeline.length) return;

  const scope = ui.exportScopeSelect.value;
  const cur = getCurrentPanel();
  let startIdx = state.currentIdx;
  let stopIdx = state.timeline.length - 1;

  if (scope === 'page' && cur) {
    const pageIndices = state.timeline
      .map((p, idx) => ({ p, idx }))
      .filter((x) => x.p.pageIndex === cur.pageIndex);
    if (pageIndices.length) {
      startIdx = pageIndices[0].idx;
      stopIdx = pageIndices[pageIndices.length - 1].idx;
    }
  }

  audio.ensureContext();
  const canvasStream = ui.canvas.captureStream(30);
  const audioStream = audio.getAudioStream();
  const tracks = [...canvasStream.getVideoTracks()];
  if (audioStream) tracks.push(...audioStream.getAudioTracks());

  // Prefer native MP4 (H.264/AAC) for direct TikTok / Instagram Reels / iOS upload; fallback to WebM
  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mimeType = typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
    ? (mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '')
    : '';

  try {
    state.recordedChunks = [];
    state.recorder = new MediaRecorder(
      new MediaStream(tracks),
      mimeType ? { mimeType, videoBitsPerSecond: 4500000 } : undefined
    );
  } catch {
    showToast('المتصفح لا يدعم التسجيل المباشر', true);
    return;
  }

  const activeMime = state.recorder.mimeType || mimeType || 'video/webm';
  const isMp4 = /^video\/mp4/i.test(activeMime);
  const fileExt = isMp4 ? 'mp4' : 'webm';
  let recordingStartedAt = performance.now();

  const cleanupRecordingState = () => {
    state.isRecording = false;
    state.recordingStopIdx = null;
    renderer.setRecordingWatermark?.(false);
    ui.exportVideoBtn.classList.remove('btn-recording');
    setBtnIco(ui.exportVideoBtn, 'film', 'تصدير فيديو');
    updateTransportButtons();
    for (const tr of canvasStream.getVideoTracks()) {
      try { tr.stop(); } catch {}
    }
  };

  state.recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) state.recordedChunks.push(e.data);
  };
  state.recorder.onerror = () => {
    state.isAutoPlaying = false;
    cleanupRecordingState();
    showToast('تعذر إكمال تسجيل الفيديو في المتصفح', true);
  };
  state.recorder.onstop = async () => {
    const durationMs = Math.max(400, Math.round(performance.now() - recordingStartedAt));
    cleanupRecordingState();
    if (!state.recordedChunks.length) return;
    const rawBlob = new Blob(state.recordedChunks, { type: activeMime });
    const blob = await fixRecordedVideoDuration(rawBlob, durationMs);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = (state.chapterTitle || 'manga-motion').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40);
    a.href = url;
    a.download = `${safeTitle}_${renderer.aspect.replace(':', 'x')}.${fileExt}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast(isMp4 ? 'تم حفظ الفيديو بصيغة MP4 قابل للتقديم والترجيع' : 'تم حفظ الفيديو بنجاح (WebM)');
  };

  try {
    state.isRecording = true;
    state.recordingStopIdx = stopIdx;
    renderer.setRecordingWatermark?.(true);
    ui.exportVideoBtn.classList.add('btn-recording');
    setBtnIco(ui.exportVideoBtn, 'square', 'إيقاف وحفظ');

    startReaderSession(true);
    goToTimelineIndex(startIdx, { triggerAudio: true, capturePrev: false });
    recordingStartedAt = performance.now();
    // Omit timeslice so Chrome finalizes a single clean seekable MP4/WebM container on stop()
    state.recorder.start();
    showToast(isMp4 ? 'بدأ تسجيل فيديو MP4 جاهز للنشر مع المؤثرات الصوتية…' : 'بدأ تسجيل الفيديو مع أصوات الأحداث…');
  } catch {
    state.isAutoPlaying = false;
    cleanupRecordingState();
    showToast('تعذر بدء تسجيل الفيديو في هذا المتصفح', true);
  }
}

function stopRecording() {
  if (!state.isRecording) return;
  state.isRecording = false;
  state.recordingStopIdx = null;
  state.isAutoPlaying = false;
  renderer.setRecordingWatermark?.(false);
  ui.exportVideoBtn.classList.remove('btn-recording');
  setBtnIco(ui.exportVideoBtn, 'film', 'تصدير فيديو');
  updateTransportButtons();
  if (state.recorder && state.recorder.state !== 'inactive') {
    try { state.recorder.stop(); } catch {}
  }
}

// ===================== 60 FPS RENDER LOOP =====================

function syncResponsiveCanvasAspect() {
  if (state.userPickedAspect) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  let targetAspect = '16:9';
  if (w <= 460 && h > w) {
    targetAspect = '9:16';
  } else if (w <= 900 && h > w) {
    targetAspect = '4:5';
  }
  if (renderer.aspect !== targetAspect) {
    renderer.setAspect(targetAspect);
    if (ui.aspectSelect) ui.aspectSelect.value = targetAspect;
  }
}

const CLASSIC_AUTO_SPEEDS = [
  { px: 26, label: '0.6x' },
  { px: 42, label: '1.0x' },
  { px: 68, label: '1.6x' },
  { px: 105, label: '2.5x' },
];

function syncClassicAutoScrollUi() {
  const on = Boolean(state.classic.autoScroll);
  const speedObj = CLASSIC_AUTO_SPEEDS.find((s) => s.px === state.classic.autoSpeed) || CLASSIC_AUTO_SPEEDS[1];
  if (ui.classicAutoScrollBtn) {
    setBtnIco(ui.classicAutoScrollBtn, on ? 'pause' : 'play-fill', on ? 'إيقاف التمرير' : 'تمرير تلقائي', 'ico ico-sm');
    ui.classicAutoScrollBtn.classList.toggle('btn-primary', on);
  }
  if (ui.classicAutoSpeedSelect) {
    ui.classicAutoSpeedSelect.value = String(speedObj.px);
  }
  if (ui.classicAutoFab) {
    ui.classicAutoFab.classList.toggle('is-running', on);
  }
  if (ui.classicFabToggleBtn) {
    setBtnIco(ui.classicFabToggleBtn, on ? 'pause' : 'play-fill', on ? 'إيقاف' : 'تلقائي', 'ico ico-sm');
  }
  if (ui.classicFabSpeedBtn) {
    ui.classicFabSpeedBtn.textContent = speedObj.label;
  }
}

function setClassicAutoScroll(enabled) {
  const next = Boolean(enabled) && state.readingMode === 'classic' && state.classic.layout === 'strip';
  state.classic.autoScroll = next;
  state.classic.autoCarry = 0;
  state.classic.autoLastTs = 0;
  state.classic.autoPausedUntil = 0;
  syncClassicAutoScrollUi();
}

function tick(ts) {
  if (state.activeView === 'reader' && state.readingMode === 'classic') {
    if (state.classic.autoScroll && state.classic.layout === 'strip') {
      if (!state.classic.autoLastTs) state.classic.autoLastTs = ts;
      const dt = Math.min(0.08, Math.max(0, (ts - state.classic.autoLastTs) / 1000));
      state.classic.autoLastTs = ts;
      if (performance.now() >= state.classic.autoPausedUntil) {
        const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (window.scrollY >= maxY - 4) {
          setClassicAutoScroll(false);
          showToast('وصلت إلى نهاية الفصل — اضغط «الفصل التالي» للمتابعة');
        } else {
          state.classic.autoCarry += state.classic.autoSpeed * dt;
          const stepPx = Math.floor(state.classic.autoCarry);
          if (stepPx >= 1) {
            state.classic.autoCarry -= stepPx;
            window.scrollBy(0, stepPx);
          }
        }
      }
    } else {
      state.classic.autoLastTs = ts;
    }
    state.lastFrameTs = ts;
    requestAnimationFrame(tick);
    return;
  }
  if (state.activeView !== 'reader') {
    state.lastFrameTs = ts;
    requestAnimationFrame(tick);
    return;
  }
  if (!state.lastFrameTs) state.lastFrameTs = ts;
  const dt = Math.min(0.08, (ts - state.lastFrameTs) / 1000);
  state.lastFrameTs = ts;
  state.totalTime += dt;

  let activePanel = getCurrentPanel();
  let activePage = getCurrentPage();
  let renderProgress = 0;
  let renderElapsed = state.panelElapsed;
  let nextPanel = null;
  let nextImg = null;
  let transitionBlend = 0;

  if (state.readingMode === 'scroll' && state.timeline.length > 0) {
    readScrollTargetFromWindow();

    const maxIdx = Math.max(0, state.timeline.length - 1);
    const maxPos = maxIdx + 0.99;

    // Critically damped spring inertia for velvety Webtoon Cinema Scrub
    const stepDt = Math.min(0.033, dt);
    const stiffness = 76;
    const damping = 17.5;
    const diff = state.scroll.targetPos - state.scroll.smoothPos;
    const accel = stiffness * diff - damping * state.scroll.velocity;
    state.scroll.velocity += accel * stepDt;
    state.scroll.smoothPos += state.scroll.velocity * stepDt;

    if (state.scroll.smoothPos < 0) {
      state.scroll.smoothPos = 0;
      state.scroll.velocity = 0;
    } else if (state.scroll.smoothPos > maxPos) {
      state.scroll.smoothPos = maxPos;
      state.scroll.velocity = 0;
    }
    if (Math.abs(state.scroll.targetPos - state.scroll.smoothPos) < 0.0005 && Math.abs(state.scroll.velocity) < 0.0005) {
      state.scroll.smoothPos = state.scroll.targetPos;
      state.scroll.velocity = 0;
    }

    const idx = Math.min(maxIdx, Math.floor(state.scroll.smoothPos));
    const frac = Math.max(0, state.scroll.smoothPos - idx);

    activePanel = state.timeline[idx] || null;
    activePage = activePanel ? state.pages[activePanel.pageIndex] || null : null;

    // Continuous scrub mode: disable discrete previous-panel jump transitions
    renderer.prevCam = null;
    if (activePanel) renderer.lastPageIndex = activePanel.pageIndex;

    const activeDur = activePanel ? Math.max(1.2, (activePanel.duration || 4.0) / state.speed) : 4.0;
    if (frac <= 0.78) {
      renderProgress = frac / 0.78;
      transitionBlend = 0;
      nextPanel = null;
      nextImg = null;
    } else {
      renderProgress = 1;
      const candidateNext = state.timeline[idx + 1] || null;
      if (candidateNext) {
        nextPanel = candidateNext;
        nextImg = state.pages[candidateNext.pageIndex]?.img || null;
        transitionBlend = Math.max(0, Math.min(1, (frac - 0.78) / 0.22));
      } else {
        nextPanel = null;
        nextImg = null;
        transitionBlend = 0;
      }
    }
    renderElapsed = Math.min(activeDur, 0.24 + renderProgress * activeDur);

    if (idx !== state.scroll.lastIdx) {
      const prevIdx = state.scroll.lastIdx;
      const prevPanel = state.timeline[prevIdx] || null;
      state.scroll.lastIdx = idx;
      state.currentIdx = idx;
      state.bubbleZoomIdx = -1;
      renderer.setBubbleZoomIndex(-1);

      prewarmUpcomingSfx(idx);
      saveProgressAndPrefetch(idx);

      // Edge-triggered audio: fire ONLY when idx increments forward (260ms debounce)
      if (idx > prevIdx && state.sessionStarted && activePanel) {
        const now = performance.now();
        if (now - state.scroll.lastAudioFireTs >= 260) {
          state.scroll.lastAudioFireTs = now;
          const panelX = activePanel.focal?.x ?? (activePanel.rect.x + activePanel.rect.w * 0.5);
          const isPageChange = Boolean(prevPanel && prevPanel.pageIndex !== activePanel.pageIndex);
          audio.transitionToPanel({
            ambience: activePanel.ambience || 'silence',
            sfx: activePanel.sfx || 'none',
            panelX,
            pageTurn: isPageChange,
            haptic: activePanel.haptic || 'none',
            directed: Boolean(activePanel.directed),
          });
        }
      }

      syncUiToCurrentPanel();
    }

    // Show chapter-end overlay cleanly at bottom of track; hide if user scrolls back up
    if (state.chapterAnalysisDone) {
      const atEnd = state.scroll.targetPos >= maxIdx + 0.86 && state.scroll.smoothPos >= maxIdx + 0.76;
      if (atEnd && !state.scroll.endShown) {
        state.scroll.endShown = true;
        showChapterEndOverlay();
      } else if (state.scroll.targetPos < maxIdx + 0.68 && state.scroll.endShown) {
        state.scroll.endShown = false;
        hideChapterEndOverlay();
      }
    }
  } else {
    if (activePanel && activePage?.img) {
      // Always smoothly animate subtle camera entrance & atmosphere even in Interactive Mode!
      const targetDuration = Math.max(2.0, (activePanel.duration || 4.8) / state.speed);
      const isZoomedReading = state.bubbleZoomIdx >= 0 || (renderer.userZoom?.scale || 1) > 1.04;

      if (state.isAutoPlaying && !isZoomedReading) {
        state.panelElapsed += dt;
        if (state.panelElapsed >= targetDuration) {
          if (state.isRecording && state.recordingStopIdx !== null && state.currentIdx >= state.recordingStopIdx) {
            stopRecording();
          } else if (state.currentIdx < state.timeline.length - 1) {
            goToTimelineIndex(state.currentIdx + 1, { triggerAudio: true, capturePrev: true });
          } else {
            showChapterEndOverlay();
          }
        }
      } else if (state.sessionStarted && !isZoomedReading) {
        // Gentle entrance glide then calm living hold while the reader reads at their own pace
        state.panelElapsed = Math.min(targetDuration, state.panelElapsed + dt);
      }
    }

    activePanel = getCurrentPanel();
    activePage = getCurrentPage();
    const activeDur = activePanel ? Math.max(1.2, (activePanel.duration || 4.0) / state.speed) : 4.0;
    renderProgress = activePanel ? Math.min(1, state.panelElapsed / activeDur) : 0;
    renderElapsed = state.panelElapsed;
  }

  const pageMeta = activePanel ? getDisplayPageInfo(activePanel.pageIndex) : { displayPageNum: 0, displayTotalPages: 0 };

  renderer.render({
    img: activePage?.img || null,
    panel: activePanel,
    pagePanels: activePage?.panels || [],
    progress: renderProgress,
    elapsedSec: renderElapsed,
    timeSec: state.totalTime,
    dt,
    pageMeta,
    panelGlobalIdx: state.currentIdx,
    totalGlobalPanels: state.timeline.length,
    readingMode: state.readingMode,
    nextPanel,
    nextImg,
    transitionBlend,
    statusText: state.pages.length ? 'جارٍ تحضير الصفحة الأولى...' : 'الصق رابط فصل مانغا للبدء',
  });

  requestAnimationFrame(tick);
}

// ===================== DRAWER & INTERACTION BINDINGS =====================

function openDrawer(open) {
  ui.studioDrawer.classList.toggle('closed', !open);
  ui.drawerBackdrop.classList.toggle('hidden', !open);
}

ui.openDrawerBtn.addEventListener('click', () => openDrawer(true));
document.getElementById('readerOpenStudioBtn')?.addEventListener('click', () => openDrawer(true));
ui.closeDrawerBtn.addEventListener('click', () => openDrawer(false));
ui.drawerBackdrop.addEventListener('click', () => openDrawer(false));

ui.urlForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const url = ui.chapterUrlInput.value.trim();
  if (url) loadChapterFromUrl(url, { seriesChapters: null });
});

ui.shareChapterBtn.addEventListener('click', async () => {
  const urlToShare = state.sourceUrl || ui.chapterUrlInput.value.trim();
  if (!urlToShare || urlToShare.startsWith('local://')) {
    showToast('لا يمكن مشاركة الصور المحلية — حمّل رابط فصل أونلاين أولاً', true);
    return;
  }
  const shareUrl = `${window.location.origin}/?chapter=${encodeURIComponent(urlToShare)}`;
  const copied = await copyTextToClipboard(shareUrl);
  if (copied) {
    showToast('تم نسخ رابط الفصل لمشاركته مع أصدقائك!');
  } else {
    showToast('تعذر النسخ التلقائي — يمكنك نسخ الرابط من شريط العنوان', true);
  }
});

ui.localFilesInput.addEventListener('change', (e) => {
  if (e.target.files?.length) loadLocalFiles(e.target.files);
});

ui.bigStartBtn.addEventListener('click', () => startReaderSession(state.readingMode === 'auto'));

ui.modeInteractiveBtn.addEventListener('click', () => {
  setReadingMode('interactive');
  showToast('وضع القراءة اليدوية: تنقّل بالنقر أو السحب أو ← بوتيرتك الخاصة');
});

ui.modeScrollBtn.addEventListener('click', () => {
  setReadingMode('scroll');
  if (!state.sessionStarted && state.timeline.length > 0) {
    startReaderSession(false);
  }
  showToast('وضع التمرير السينمائي: مرّر للأسفل بسلاسة للتحكم بحركة المشاهد');
});

ui.modeAutoBtn.addEventListener('click', () => {
  if (!state.sessionStarted) startReaderSession(true);
  else setReadingMode('auto');
});

ui.modeClassicBtn.addEventListener('click', () => {
  setReadingMode('classic');
  showToast('وضع القراءة العادي: صفحات كاملة بجودة أصلية (عمودي متصل أو صفحة بصفحة)');
});

// Classic Manga Reader bindings
ui.classicFitSelect.value = state.classic.fit;
ui.classicGapCheck.checked = state.classic.gap;
syncClassicAutoScrollUi();

ui.classicAutoScrollBtn.addEventListener('click', () => {
  setClassicAutoScroll(!state.classic.autoScroll);
  if (state.classic.autoScroll) {
    showToast('بدأ التمرير التلقائي الناعم — المس الشاشة للتعديل أو اضغط إيقاف في أي وقت');
  }
});
ui.classicFabToggleBtn.addEventListener('click', () => {
  setClassicAutoScroll(!state.classic.autoScroll);
});
ui.classicAutoSpeedSelect.addEventListener('change', (e) => {
  state.classic.autoSpeed = Number(e.target.value) || 42;
  localStorage.setItem('mm_classic_auto_speed', String(state.classic.autoSpeed));
  syncClassicAutoScrollUi();
});
ui.classicFabSpeedBtn.addEventListener('click', () => {
  const curIdx = CLASSIC_AUTO_SPEEDS.findIndex((s) => s.px === state.classic.autoSpeed);
  const nextObj = CLASSIC_AUTO_SPEEDS[(curIdx + 1) % CLASSIC_AUTO_SPEEDS.length];
  state.classic.autoSpeed = nextObj.px;
  localStorage.setItem('mm_classic_auto_speed', String(nextObj.px));
  syncClassicAutoScrollUi();
  showToast(`سرعة التمرير التلقائي: ${nextObj.label}`);
});

// Gently pause classic auto-scroll while the user's finger or wheel is actively adjusting position
window.addEventListener(
  'touchstart',
  (e) => {
    if (state.classic.autoScroll && !e.target?.closest?.('#classicAutoFab')) {
      state.classic.autoPausedUntil = performance.now() + 1800;
    }
  },
  { passive: true }
);
window.addEventListener(
  'touchmove',
  () => {
    if (state.classic.autoScroll) {
      state.classic.autoPausedUntil = performance.now() + 1200;
    }
  },
  { passive: true }
);
window.addEventListener(
  'wheel',
  () => {
    if (state.classic.autoScroll) {
      state.classic.autoPausedUntil = performance.now() + 1400;
    }
  },
  { passive: true }
);

ui.classicLayoutStripBtn.addEventListener('click', () => {
  state.classic.layout = 'strip';
  localStorage.setItem('mm_classic_layout', 'strip');
  renderClassicReader();
});
ui.classicLayoutSingleBtn.addEventListener('click', () => {
  state.classic.layout = 'single';
  localStorage.setItem('mm_classic_layout', 'single');
  renderClassicReader();
});
ui.classicLayoutDoubleBtn?.addEventListener('click', () => {
  state.classic.layout = 'double';
  localStorage.setItem('mm_classic_layout', 'double');
  renderClassicReader();
});
ui.classicFitSelect.addEventListener('change', (e) => {
  state.classic.fit = e.target.value;
  localStorage.setItem('mm_classic_fit', state.classic.fit);
  renderClassicReader();
});
ui.classicGapCheck.addEventListener('change', (e) => {
  state.classic.gap = e.target.checked;
  localStorage.setItem('mm_classic_gap', state.classic.gap ? '1' : '0');
  renderClassicReader();
});
ui.classicPrevPageBtn.addEventListener('click', () => stepClassicSinglePage(-1));
ui.classicNextPageBtn.addEventListener('click', () => stepClassicSinglePage(1));
ui.classicPageSlider.addEventListener('input', (e) => {
  state.classic.currentPagePos = Number(e.target.value);
  renderClassicReader();
});
ui.classicPagesContainer.addEventListener('click', (e) => {
  if (e.target.closest('button, a, input, select')) return;
  const rect = ui.classicPagesContainer.getBoundingClientRect();
  const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
  if (state.classic.layout === 'single' || state.classic.layout === 'double') {
    if (relX < 0.32) stepClassicSinglePage(1);
    else if (relX > 0.68) stepClassicSinglePage(-1);
    else setReaderImmersive(!document.body.classList.contains('reader-immersive'));
    return;
  }
  if (document.body.classList.contains('reader-immersive') || (relX >= 0.22 && relX <= 0.78)) {
    setReaderImmersive(!document.body.classList.contains('reader-immersive'));
  }
});
ui.classicPrevChBtn.addEventListener('click', () => navigateToChapter(state.navigation?.prevUrl, false));
ui.classicNextChBtn.addEventListener('click', () => navigateToChapter(state.navigation?.nextUrl, false));
ui.classicTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

// Audio Mood Picker & Haptics bindings
const savedMood = localStorage.getItem('mm_audio_mood') || 'paper_only';
ui.audioMoodSelect.value = savedMood;
audio.setMoodOverride(savedMood);

ui.audioMoodSelect.addEventListener('change', (e) => {
  const mood = e.target.value || 'paper_only';
  localStorage.setItem('mm_audio_mood', mood);
  audio.ensureContext();
  if (mood !== 'paper_only' && audio.muted) {
    audio.setMuted(false);
    syncAudioMuteIcons();
  }
  audio.setMoodOverride(mood);
  if (mood !== 'paper_only' && !audio.isActive) {
    audio.startSoundscape(mood === 'story' ? 'silence' : mood);
  }
});

ui.toggleHaptics.addEventListener('change', (e) => {
  audio.hapticsEnabled = e.target.checked;
});

ui.playPauseBtn.addEventListener('click', () => {
  if (!state.sessionStarted) {
    startReaderSession(true);
    return;
  }
  if (state.isAutoPlaying) {
    setReadingMode('interactive');
  } else {
    setReadingMode('auto');
  }
});

const advancePanel = (delta) => {
  if (!state.timeline.length) return;
  if (!state.sessionStarted) startReaderSession(false);
  if (delta > 0 && state.currentIdx >= state.timeline.length - 1) {
    showChapterEndOverlay();
    return;
  }
  hideChapterEndOverlay();
  goToTimelineIndex(state.currentIdx + delta);
};

ui.nextPanelBtn.addEventListener('click', () => advancePanel(1));
ui.prevPanelBtn.addEventListener('click', () => advancePanel(-1));
ui.navNextZone.addEventListener('click', () => advancePanel(1));
ui.navPrevZone.addEventListener('click', () => advancePanel(-1));
ui.nextPageBtn.addEventListener('click', () => stepPage(1));
ui.prevPageBtn.addEventListener('click', () => stepPage(-1));

// Interactive subtle 2.5D pointer parallax on the cinema stage
ui.canvasShell.addEventListener('pointermove', (e) => {
  const rect = ui.canvasShell.getBoundingClientRect();
  const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
  const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
  renderer.setPointerNormalized(nx, ny);
});
ui.canvasShell.addEventListener('pointerleave', () => {
  renderer.setPointerNormalized(0, 0);
});

// Touch swipe & 2-finger pinch-to-zoom on #cinemaCanvas
let touchStartX = 0;
let touchStartY = 0;
let touchStartTs = 0;
let touchActive = false;
let lastTouchSwipeTs = 0;
let pinchActive = false;
let pinchStartDist = 0;
let pinchStartScale = 1;
let panZoomActive = false;
let panZoomStartX = 0;
let panZoomStartY = 0;
let panZoomBaseX = 0;
let panZoomBaseY = 0;

ui.canvas.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length === 2) {
      pinchActive = true;
      touchActive = false;
      panZoomActive = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.max(10, Math.hypot(dx, dy));
      pinchStartScale = renderer.userZoom?.scale || 1;
      return;
    }
    if (e.touches.length === 1 && (renderer.userZoom?.scale || 1) > 1.02) {
      panZoomActive = true;
      touchActive = false;
      panZoomStartX = e.touches[0].clientX;
      panZoomStartY = e.touches[0].clientY;
      panZoomBaseX = renderer.userZoom.x;
      panZoomBaseY = renderer.userZoom.y;
      return;
    }
    if (state.readingMode !== 'interactive' || e.touches.length !== 1) {
      touchActive = false;
      return;
    }
    const t = e.touches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    touchStartTs = performance.now();
    touchActive = true;
  },
  { passive: true }
);

ui.canvas.addEventListener(
  'touchmove',
  (e) => {
    if (pinchActive && e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextScale = pinchStartScale * (dist / pinchStartDist);
      renderer.setUserZoom(nextScale, renderer.userZoom?.x || 0, renderer.userZoom?.y || 0);
      lastTouchSwipeTs = performance.now();
      return;
    }
    if (panZoomActive && e.touches.length === 1 && (renderer.userZoom?.scale || 1) > 1.02) {
      e.preventDefault();
      const rect = ui.canvas.getBoundingClientRect();
      const scaleToCanvas = ui.canvas.width / Math.max(1, rect.width);
      const dx = (e.touches[0].clientX - panZoomStartX) * scaleToCanvas;
      const dy = (e.touches[0].clientY - panZoomStartY) * scaleToCanvas;
      renderer.setUserZoom(renderer.userZoom.scale, panZoomBaseX + dx, panZoomBaseY + dy);
      lastTouchSwipeTs = performance.now();
    }
  },
  { passive: false }
);

ui.canvas.addEventListener(
  'touchcancel',
  () => {
    touchActive = false;
    pinchActive = false;
    panZoomActive = false;
  },
  { passive: true }
);

ui.canvas.addEventListener(
  'touchend',
  (e) => {
    if (pinchActive && e.touches.length < 2) {
      pinchActive = false;
      lastTouchSwipeTs = performance.now();
      return;
    }
    if (panZoomActive) {
      panZoomActive = false;
      lastTouchSwipeTs = performance.now();
      return;
    }
    if (!touchActive || state.readingMode !== 'interactive') return;
    touchActive = false;
    if (!e.changedTouches.length) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    const dtMs = performance.now() - touchStartTs;

    if (dtMs > 750) return;
    if (Math.abs(dx) < 44) return;
    if (Math.abs(dx) <= Math.abs(dy) * 1.35) return;

    lastTouchSwipeTs = performance.now();
    if (state.bubbleZoomIdx >= 0) {
      state.bubbleZoomIdx = -1;
      renderer.setBubbleZoomIndex(-1);
    }
    if (dx < 0) advancePanel(1);
    else advancePanel(-1);
  },
  { passive: true }
);

// Click directly on canvas: if Bubble Zoom is open, cycle/close it; in Fullscreen tap shows HUD; left/right edges navigate panels; center in auto mode pauses/resumes
ui.canvas.addEventListener('click', (e) => {
  if (performance.now() - lastTouchSwipeTs < 350) return;
  if (state.isFullscreen) showFsHudTemporarily();
  if (state.bubbleZoomIdx >= 0) {
    cycleBubbleZoom();
    return;
  }
  if (state.readingMode === 'scroll') {
    if (!state.sessionStarted && state.timeline.length) startReaderSession(false);
    return;
  }
  const rect = ui.canvas.getBoundingClientRect();
  const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
  if (state.readingMode === 'auto' && relX >= 0.28 && relX <= 0.72) {
    if (!state.sessionStarted) startReaderSession(true);
    else {
      state.isAutoPlaying = !state.isAutoPlaying;
      updateTransportButtons();
      if (state.isFullscreen) showFsHudTemporarily();
    }
    return;
  }
  if (relX < 0.5) advancePanel(1);
  else advancePanel(-1);
});

ui.canvas.addEventListener('dblclick', (e) => {
  e.preventDefault();
  toggleCinemaFullscreen();
});

// Mouse wheel smooth panel navigation on the stage (debounced; bypassed in scroll mode so native vertical scroll drives scrubbing)
let lastWheelTs = 0;
ui.canvasShell.addEventListener(
  'wheel',
  (e) => {
    if (state.readingMode === 'scroll') return;
    if (!state.timeline.length) return;
    const now = performance.now();
    if (now - lastWheelTs < 340) return;
    if (Math.abs(e.deltaY) < 12) return;
    e.preventDefault();
    lastWheelTs = now;
    advancePanel(e.deltaY > 0 ? 1 : -1);
  },
  { passive: false }
);

window.addEventListener('scroll', readScrollTargetFromWindow, { passive: true });
window.addEventListener('resize', () => {
  if (state.readingMode === 'scroll') updateScrollTrackHeight();
});

ui.timelineSlider.addEventListener('input', (e) => {
  if (!state.sessionStarted) startReaderSession(false);
  goToTimelineIndex(Number(e.target.value), { triggerAudio: true, capturePrev: false });
});

ui.toggleCreditsBtn.addEventListener('click', () => {
  state.hideCreditPages = !state.hideCreditPages;
  rebuildTimeline();
  renderPagesStrip();
  goToTimelineIndex(0, { triggerAudio: false, capturePrev: false });
});

if (ui.speedSelect.querySelector(`option[value="${state.speed}"]`)) {
  ui.speedSelect.value = String(state.speed);
}
ui.speedSelect.addEventListener('change', (e) => {
  state.speed = Number(e.target.value) || 1.0;
  localStorage.setItem('mm_cinema_speed', String(state.speed));
  if (ui.fsSpeedBtn) ui.fsSpeedBtn.textContent = `${state.speed}x`;
});
ui.viewModeSelect.addEventListener('change', (e) => renderer.setViewMode(e.target.value));
{
  const savedFraming = localStorage.getItem('mm_scene_framing');
  if (ui.sceneFramingSelect && (savedFraming === 'scene' || savedFraming === 'page' || savedFraming === 'panel')) {
    ui.sceneFramingSelect.value = savedFraming;
  }
}
function reanalyzeLoadedPages() {
  const readingOrder = ui.readingOrderSelect.value;
  const sceneFraming = ui.sceneFramingSelect?.value || 'scene';
  const curPageIdx = state.timeline?.[state.currentIndex]?.pageIndex ?? 0;
  for (const page of state.pages) {
    if (page.img) {
      const det = detectPanelsForImage(page.img, {
        readingOrder,
        pageIndex: page.index,
        serverLikelyCredit: page.serverLikelyCredit,
        sceneFraming,
      });
      page.panels = det.panels;
      page.isCreditPage = det.isCreditPage;
    }
  }
  if (!state.storyScript) {
    applySmartVisionDirectorToChapter(state.pages, {
      seriesGenre: state.seriesGenre,
      chapterTitle: state.chapterTitle,
    });
  }
  rebuildTimeline();
  const nextTIdx = (state.timeline || []).findIndex((t) => t.pageIndex === curPageIdx);
  goToTimelineIndex(nextTIdx >= 0 ? nextTIdx : 0, { triggerAudio: false, capturePrev: false });
}
ui.sceneFramingSelect?.addEventListener('change', () => {
  localStorage.setItem('mm_scene_framing', ui.sceneFramingSelect.value);
  reanalyzeLoadedPages();
  const labels = {
    scene: 'مشهد كامل (يحافظ على الشخصية والحوار معاً)',
    page: 'صفحة كاملة سينمائية (بدون أي قص)',
    panel: 'تقسيم بانل مفصل',
  };
  showToast(`تم التبديل إلى: ${labels[ui.sceneFramingSelect.value] || ui.sceneFramingSelect.value}`);
});
ui.aspectSelect.addEventListener('change', (e) => {
  state.userPickedAspect = true;
  renderer.setAspect(e.target.value);
});
window.addEventListener('resize', syncResponsiveCanvasAspect);
window.addEventListener('orientationchange', syncResponsiveCanvasAspect);
ui.readingOrderSelect.addEventListener('change', reanalyzeLoadedPages);

// ===================== ENHANCED READER FULLSCREEN (ANDROID STATUS-BAR HIDE + CINEMA HUD + IOS FALLBACK) =====================

let fsHoveringControls = false;
let fullscreenReqSeq = 0;
const HIDE_SYS_BAR_KEY = 'mm_reader_hide_sysbar';
const CLEAN_IMMERSIVE_KEY = 'mm_reader_clean_immersive';
let immersiveExitFadeTimer = null;
let shownCleanImmersiveHint = false;

function isMobileTouchDevice() {
  return Boolean(window.matchMedia?.('(pointer: coarse)')?.matches || window.innerWidth <= 900);
}

function shouldHideSysBarInImmersive() {
  try {
    return localStorage.getItem(HIDE_SYS_BAR_KEY) !== '0';
  } catch {
    return true;
  }
}

function shouldUseCleanImmersive() {
  try {
    return localStorage.getItem(CLEAN_IMMERSIVE_KEY) !== '0';
  } catch {
    return true;
  }
}

function getNativeFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

async function requestSystemFullscreen(targetEl) {
  if (!targetEl) return false;
  const req = targetEl.requestFullscreen || targetEl.webkitRequestFullscreen;
  if (!req) return false;
  try {
    // Hides Android status bar (clock/notifications) & bottom navigation bar
    const p = req.call(targetEl, { navigationUI: 'hide' });
    if (p && typeof p.then === 'function') await p;
    return true;
  } catch {
    // Retry without options bag for browsers that reject navigationUI with any error type
    try {
      const p2 = req.call(targetEl);
      if (p2 && typeof p2.then === 'function') await p2;
      return true;
    } catch {
      return false;
    }
  }
}

async function exitSystemFullscreen() {
  if (!getNativeFullscreenElement()) return;
  try {
    const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
    if (exitFn) {
      const p = exitFn.call(document);
      if (p && typeof p.then === 'function') await p;
    }
  } catch {}
}

function syncFullscreenBtnUi() {
  if (!ui.fullscreenBtn) return;
  const active = Boolean(
    state.isFullscreen ||
    state.classicFullscreen ||
    (state.readingMode === 'classic' && document.body.classList.contains('reader-immersive'))
  );
  setBtnIco(ui.fullscreenBtn, active ? 'minimize-2' : 'maximize-2', active ? 'خروج' : 'ملء الشاشة');
  ui.fullscreenBtn.classList.toggle('btn-primary', active);
  ui.fullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  ui.fullscreenBtn.title = active
    ? 'خروج من ملء الشاشة (Esc)'
    : 'ملء الشاشة — إخفاء شريط الساعة والإشعارات (F)';
}

function scheduleFsHudAutoHide() {
  clearTimeout(state.fsHideTimer);
  if (!state.isFullscreen) return;
  if (!state.isAutoPlaying || fsHoveringControls) return;
  state.fsHideTimer = setTimeout(() => {
    if (state.isFullscreen && state.isAutoPlaying && !fsHoveringControls) {
      ui.canvasShell.classList.remove('fs-controls-visible');
      ui.canvasShell.classList.add('fs-idle');
    }
  }, 2600);
}

function showFsHudTemporarily() {
  if (!state.isFullscreen) return;
  ui.canvasShell.classList.add('fs-controls-visible');
  ui.canvasShell.classList.remove('fs-idle');
  scheduleFsHudAutoHide();
}

function applyFullscreenVisualState(active, isPseudo = false) {
  state.isFullscreen = active;
  ui.canvasShell.classList.toggle('is-fullscreen', active);
  ui.canvasShell.classList.toggle('is-pseudo-fullscreen', active && isPseudo);
  syncFullscreenBtnUi();

  if (active) {
    document.body.style.overflow = isPseudo ? 'hidden' : '';
    syncUiToCurrentPanel();
    showFsHudTemporarily();
  } else {
    clearTimeout(state.fsHideTimer);
    document.body.style.overflow = '';
    ui.canvasShell.classList.remove('fs-controls-visible', 'fs-idle');
  }
}

async function toggleCinemaFullscreen() {
  const seq = ++fullscreenReqSeq;
  const nativeEl = getNativeFullscreenElement();
  if (nativeEl === ui.canvasShell) {
    await exitSystemFullscreen();
    if (seq === fullscreenReqSeq) applyFullscreenVisualState(false, false);
    return;
  }
  if (state.isFullscreen && ui.canvasShell.classList.contains('is-pseudo-fullscreen')) {
    applyFullscreenVisualState(false, false);
    return;
  }
  if (state.activeView !== 'reader' || state.readingMode === 'classic') return;

  // Request directly inside the click user-gesture so browsers preserve activation
  const enteredNative = await requestSystemFullscreen(ui.canvasShell);
  if (seq !== fullscreenReqSeq || state.activeView !== 'reader' || state.readingMode === 'classic') {
    if (enteredNative && getNativeFullscreenElement() === ui.canvasShell) {
      await exitSystemFullscreen();
    }
    return;
  }
  if (enteredNative) {
    state.classicFullscreen = false;
    applyFullscreenVisualState(true, false);
    return;
  }
  // Fall back to mobile/iOS pseudo-fullscreen!
  applyFullscreenVisualState(true, true);
}

async function toggleReaderFullscreen() {
  if (state.readingMode === 'classic') {
    const currentlyActive = Boolean(
      state.classicFullscreen ||
      getNativeFullscreenElement() === document.documentElement ||
      document.body.classList.contains('reader-immersive')
    );
    if (currentlyActive) {
      setReaderImmersive(false);
    } else {
      setReaderImmersive(true, { forceSystemFullscreen: true });
    }
    return;
  }
  await toggleCinemaFullscreen();
}

function handleNativeFullscreenChange() {
  const fsEl = getNativeFullscreenElement();
  if (fsEl === ui.canvasShell) {
    state.classicFullscreen = false;
    applyFullscreenVisualState(true, false);
    return;
  }
  if (fsEl === document.documentElement) {
    state.classicFullscreen = true;
    if (state.activeView === 'reader') {
      setReaderImmersive(true, { syncNative: false });
    }
    syncFullscreenBtnUi();
    return;
  }
  // Native fullscreen was exited (e.g., Android Back/swipe or Esc)
  if (state.classicFullscreen) {
    state.classicFullscreen = false;
    if (document.body.classList.contains('reader-immersive')) {
      setReaderImmersive(false, { syncNative: false });
    }
  }
  if (!ui.canvasShell.classList.contains('is-pseudo-fullscreen') && state.isFullscreen) {
    applyFullscreenVisualState(false, false);
  }
  syncFullscreenBtnUi();
}

document.addEventListener('fullscreenchange', handleNativeFullscreenChange);
document.addEventListener('webkitfullscreenchange', handleNativeFullscreenChange);

ui.canvasShell.addEventListener('pointermove', (e) => {
  if (!state.isFullscreen) return;
  fsHoveringControls = Boolean(e.target?.closest?.('.fs-top-bar, .fs-bottom-bar'));
  showFsHudTemporarily();
});
ui.canvasShell.addEventListener('pointerleave', () => {
  fsHoveringControls = false;
  if (state.isFullscreen) scheduleFsHudAutoHide();
});

ui.fullscreenBtn.addEventListener('click', toggleReaderFullscreen);
ui.fsExitBtn.addEventListener('click', toggleCinemaFullscreen);
ui.fsExitTopBtn.addEventListener('click', toggleCinemaFullscreen);
ui.fsPlayPauseBtn.addEventListener('click', () => {
  ui.playPauseBtn.click();
  showFsHudTemporarily();
});
ui.fsPrevPanelBtn.addEventListener('click', () => {
  advancePanel(-1);
  showFsHudTemporarily();
});
ui.fsNextPanelBtn.addEventListener('click', () => {
  advancePanel(1);
  showFsHudTemporarily();
});
ui.fsPrevChapterBtn.addEventListener('click', () => navigateToChapter(state.navigation?.prevUrl, true));
ui.fsNextChapterBtn.addEventListener('click', () => navigateToChapter(state.navigation?.nextUrl, true));
ui.fsTimelineSlider.addEventListener('input', (e) => {
  if (!state.sessionStarted) startReaderSession(state.readingMode === 'auto');
  goToTimelineIndex(Number(e.target.value), { triggerAudio: true, capturePrev: false });
  showFsHudTemporarily();
});
const FS_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];
ui.fsSpeedBtn.addEventListener('click', () => {
  const idx = FS_SPEEDS.indexOf(state.speed);
  const next = FS_SPEEDS[(idx + 1) % FS_SPEEDS.length];
  state.speed = next;
  localStorage.setItem('mm_cinema_speed', String(next));
  if (ui.speedSelect.querySelector(`option[value="${next}"]`)) {
    ui.speedSelect.value = String(next);
  }
  ui.fsSpeedBtn.textContent = `${next}x`;
  showFsHudTemporarily();
});
ui.fsBubbleZoomBtn.addEventListener('click', () => {
  cycleBubbleZoom();
  showFsHudTemporarily();
});
ui.fsMuteBtn.addEventListener('click', () => {
  ui.muteBtn.click();
  showFsHudTemporarily();
});

// Audio mixer bindings
ui.muteBtn.addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  syncAudioMuteIcons();
});

ui.sfxVol.addEventListener('input', (e) => {
  const v = Number(e.target.value);
  audio.setVolume('sfx', v);
  ui.sfxVolVal.textContent = `${Math.round(v * 100)}%`;
});

ui.ambVol.addEventListener('input', (e) => {
  const v = Number(e.target.value);
  audio.setVolume('ambience', v);
  ui.ambVolVal.textContent = `${Math.round(v * 100)}%`;
});

ui.testSfxBtn.addEventListener('click', () => {
  audio.ensureContext();
  audio.playSfx(ui.panelSfxSelect.value === 'none' ? 'doorKnock' : ui.panelSfxSelect.value);
});

ui.togglePageTurn.addEventListener('change', (e) => { audio.pageTurnEnabled = e.target.checked; });
ui.toggleVfx.addEventListener('change', (e) => { renderer.showVfx = e.target.checked; });
ui.toggleSfxText.addEventListener('change', (e) => { renderer.showSfxText = e.target.checked; });
ui.toggleHud.addEventListener('change', (e) => { renderer.showHud = e.target.checked; });

ui.bubbleZoomBtn.addEventListener('click', cycleBubbleZoom);
ui.prevChapterBtn.addEventListener('click', () => navigateToChapter(state.navigation?.prevUrl, state.sessionStarted));
ui.nextChapterBtn.addEventListener('click', () => navigateToChapter(state.navigation?.nextUrl, state.sessionStarted));
ui.chapterPickerSelect.addEventListener('change', (e) => {
  if (e.target.value && e.target.value !== state.sourceUrl) {
    navigateToChapter(e.target.value, state.sessionStarted);
  }
});

// Chapter End Overlay bindings
ui.toggleAutoNextChapter.checked = state.autoNextChapter;
ui.toggleAutoNextChapter.addEventListener('change', (e) => {
  state.autoNextChapter = e.target.checked;
  localStorage.setItem('mm_auto_next', state.autoNextChapter ? '1' : '0');
});
ui.endGoNextBtn.addEventListener('click', () => navigateToChapter(state.navigation?.nextUrl, true));
ui.endCancelAutoBtn.addEventListener('click', () => {
  if (state.endCountdownTimer) {
    clearInterval(state.endCountdownTimer);
    state.endCountdownTimer = null;
  }
  ui.endCountdownWrap.style.display = 'none';
  ui.endCancelAutoBtn.style.display = 'none';
  ui.endCountdownText.textContent = 'تم إيقاف العدّ التنازلي';
});
ui.endReplayBtn.addEventListener('click', () => {
  hideChapterEndOverlay();
  state.scroll.endShown = false;
  goToTimelineIndex(0, { triggerAudio: true, capturePrev: false });
  if (state.readingMode === 'auto') state.isAutoPlaying = true;
  updateTransportButtons();
});
ui.endCloseBtn.addEventListener('click', hideChapterEndOverlay);

// Active Panel live editing
function bindEdit(el, evt, fn) {
  el.addEventListener(evt, () => {
    const panel = getCurrentPanel();
    if (!panel) return;
    fn(panel);
    panel.directed = true;
    updateDirectorBadge();
    renderPanelChipsForPage(panel.pageIndex, panel.id);
  });
}

bindEdit(ui.panelEventInput, 'input', (p) => { p.eventLabel = ui.panelEventInput.value; });
bindEdit(ui.panelAmbienceSelect, 'change', (p) => {
  p.ambience = ui.panelAmbienceSelect.value;
  if (state.sessionStarted) audio.setAmbience(p.ambience);
});
bindEdit(ui.panelSfxSelect, 'change', (p) => {
  p.sfx = ui.panelSfxSelect.value;
  audio.ensureContext();
  audio.playSfx(p.sfx);
});
bindEdit(ui.panelAtmoSelect, 'change', (p) => { p.atmosphere = ui.panelAtmoSelect.value; });
bindEdit(ui.panelCameraSelect, 'change', (p) => { p.cameraMove = ui.panelCameraSelect.value; });
bindEdit(ui.panelEntranceSelect, 'change', (p) => { p.entrance = ui.panelEntranceSelect.value; });
bindEdit(ui.panelDurationInput, 'input', (p) => {
  p.duration = Number(ui.panelDurationInput.value);
  ui.panelDurationLabel.textContent = `${p.duration.toFixed(1)}s`;
});
bindEdit(ui.panelShakeCheck, 'change', (p) => { p.shake = ui.panelShakeCheck.checked; });
bindEdit(ui.panelCaptionInput, 'input', (p) => { p.caption = ui.panelCaptionInput.value; });

ui.saveScriptBtn.addEventListener('click', () => saveCurrentChapterScript(false));
ui.exportVideoBtn.addEventListener('click', startOrStopRecording);

// AI Modal bindings
ui.aiProviderSelect.value = localStorage.getItem('mm_ai_provider') || 'gemini';
ui.aiApiKeyInput.value = localStorage.getItem('mm_ai_key') || '';
ui.aiModelInput.value = localStorage.getItem('mm_ai_model') || '';
ui.aiBaseUrlInput.value = localStorage.getItem('mm_ai_baseurl') || '';

const syncProviderFields = () => {
  const isOpenAi = ui.aiProviderSelect.value === 'openai';
  ui.aiBaseUrlField.style.display = isOpenAi ? 'flex' : 'none';
  ui.aiModelInput.placeholder = isOpenAi ? 'gpt-4o-mini' : 'gemini-2.5-flash';
};
syncProviderFields();
ui.aiProviderSelect.addEventListener('change', syncProviderFields);

ui.openAiModalBtn.addEventListener('click', () => ui.aiModal.classList.remove('hidden'));
ui.closeAiModalBtn.addEventListener('click', () => ui.aiModal.classList.add('hidden'));
ui.aiModal.addEventListener('click', (e) => {
  if (e.target === ui.aiModal) ui.aiModal.classList.add('hidden');
});
ui.aiDirectPageBtn.addEventListener('click', () => runAiDirector(false));
ui.aiDirectFullChapterBtn.addEventListener('click', () => runAiDirector(true));

// ===================== FULL MANGA CATALOG (HOMEPAGE — MULTI-SOURCE VERIFIED ARABIC) =====================

const mdCatalog = {
  loadedOnce: false,
  source: 'complete', // 'complete' | '3asq' | 'azora' | 'fareeqx' | 'xsano' | 'mangadex'
  page: 1,
  offset: 0,
  limit: 36,
  total: 0,
  shownCount: 0,
  hasMore: false,
  loading: false,
  tag: '',
  format: '',
  status: '',
  featured: [],
  requestToken: 0,
  lastGridStatus: '',
  currentChapters: [],
  chapterSort: 'asc', // 'asc' | 'desc'
  chapterBuckets: [],
  activeBucketIdx: 0, // -1 means 'all'
  chapterVisibleLimit: 200,
  selectedItem: null,
  selectedLang: 'ar',
  seriesLoadToken: 0,
};

const MD_STATUS_AR = {
  ongoing: 'مستمرة',
  completed: 'مكتملة',
  hiatus: 'متوقفة',
  cancelled: 'ملغاة',
};

const SOURCE_LABELS = {
  complete: 'فصول كاملة عربي',
  all: 'كل المواقع',
  merged: 'مدمج من عدة مصادر',
  onma: 'مانجا أون لاين',
  mangatime: 'مانجا تايم',
  '3asq': 'مانجا العاشق',
  azora: 'أزورا مانجا',
  fareeqx: 'fareeqx (تيم إكس)',
  xsano: 'xsano-manga',
  mangadex: 'MangaDex',
};

const numFmt = new Intl.NumberFormat('en-US');

function syncCatalogControlsVisibility() {
  const src = mdCatalog.source;
  const isMd = src === 'mangadex';
  const hasGenres = src !== 'xsano' && src !== 'azora';
  const hasFormat = src === 'complete' || src === 'all' || src === 'mangatime';
  const hasStatus = src === 'complete' || src === 'all' || src === 'mangatime' || src === 'mangadex';
  const hasSort = src === 'complete' || src === 'mangadex' || src === '3asq' || src === 'onma' || src === 'mangatime' || src === 'all';

  if (!hasFormat && mdCatalog.format) {
    mdCatalog.format = '';
    ui.mdFormatChips?.querySelectorAll('.md-format-chip').forEach((c) => {
      c.classList.toggle('active', (c.dataset.format || '') === '');
    });
  }
  if (!hasStatus && mdCatalog.status) {
    mdCatalog.status = '';
    ui.mdStatusChips?.querySelectorAll('.md-status-chip').forEach((c) => {
      c.classList.toggle('active', (c.dataset.status || '') === '');
    });
  }

  ui.mdLangSelect.style.display = isMd ? '' : 'none';
  ui.mdSortSelect.style.display = hasSort ? '' : 'none';
  ui.mdCatalogSelectFilters?.classList.toggle('hidden', !(isMd || hasSort));
  ui.mdGenreChips.classList.toggle('hidden', !hasGenres);
  ui.mdFormatChips?.classList.toggle('hidden', !hasFormat);
  ui.mdStatusChips?.classList.toggle('hidden', !hasStatus);
  syncHeroVisibility();

  const placeholders = {
    complete: 'ابحث عن أي مانغا أو مانهوا…',
    all: 'ابحث في جميع المصادر معاً…',
    onma: 'ابحث في مانجا أون لاين…',
    mangatime: 'ابحث في مانجا تايم…',
    '3asq': 'ابحث في مانجا العاشق…',
    azora: 'ابحث في أزورا مانجا…',
    fareeqx: 'ابحث في فريق إكس (fareeqx)…',
    xsano: 'ابحث في xsano عربي…',
    mangadex: 'ابحث في MangaDex…',
  };
  ui.mdSearchInput.placeholder = placeholders[src] || placeholders.complete;

  ui.mdSourceTabs.querySelectorAll('.md-tab').forEach((t) => {
    const active = t.dataset.source === src;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active && ui.mdSourceSummaryLabel) {
      ui.mdSourceSummaryLabel.textContent = `المصدر: ${t.textContent.trim()}`;
    }
  });
  syncMobileTabHighlight();
}

function renderCatalogSkeletons(count = 12) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const sk = document.createElement('div');
    sk.className = 'md-skeleton-card';
    sk.setAttribute('aria-hidden', 'true');
    sk.innerHTML = '<div class="md-skeleton-poster"></div><div class="md-skeleton-lines"><div class="md-skeleton-line"></div><div class="md-skeleton-line short"></div></div>';
    frag.appendChild(sk);
  }
  ui.mdGrid.innerHTML = '';
  ui.mdGrid.appendChild(frag);
}

function buildChapterBuckets(chapters) {
  const total = chapters.length;
  if (total <= 120) return [];
  const step = total > 1200 ? 200 : 100;
  const buckets = [];
  for (let start = 0; start < total; start += step) {
    const end = Math.min(total, start + step);
    const firstCh = chapters[start];
    const lastCh = chapters[end - 1];
    const a = firstCh?.num !== null && firstCh?.num !== undefined ? Math.floor(firstCh.num) : start + 1;
    const b = lastCh?.num !== null && lastCh?.num !== undefined ? Math.floor(lastCh.num) : end;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    buckets.push({
      start,
      end,
      label: `${numFmt.format(lo)} – ${numFmt.format(hi)}`,
    });
  }
  return buckets;
}

function renderChapterRangeBar() {
  const buckets = mdCatalog.chapterBuckets;
  const hasFilter = Boolean(ui.mdChapterFilter.value.trim());
  if (!buckets.length || hasFilter) {
    ui.mdChapterRanges.classList.add('hidden');
    ui.mdChapterRanges.innerHTML = '';
    return;
  }

  ui.mdChapterRanges.classList.remove('hidden');
  ui.mdChapterRanges.innerHTML = '';
  const frag = document.createDocumentFragment();

  const orderIndices = buckets.map((_, idx) => idx);
  if (mdCatalog.chapterSort === 'desc') orderIndices.reverse();

  for (const idx of orderIndices) {
    const b = buckets[idx];
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.role = 'tab';
    const isActive = mdCatalog.activeBucketIdx === idx;
    chip.className = isActive ? 'chapter-range-chip active' : 'chapter-range-chip';
    chip.setAttribute('aria-selected', isActive ? 'true' : 'false');
    chip.textContent = b.label;
    chip.addEventListener('click', () => {
      mdCatalog.activeBucketIdx = idx;
      mdCatalog.chapterVisibleLimit = 250;
      renderChapterRangeBar();
      renderMdChapters(ui.mdChapterFilter.value);
    });
    frag.appendChild(chip);
  }

  // Optional "الكل" chip at end (loads progressively in chunks of 200!)
  const allChip = document.createElement('button');
  allChip.type = 'button';
  allChip.role = 'tab';
  const allActive = mdCatalog.activeBucketIdx === -1;
  allChip.className = allActive ? 'chapter-range-chip active' : 'chapter-range-chip';
  allChip.setAttribute('aria-selected', allActive ? 'true' : 'false');
  allChip.textContent = `الكل (${numFmt.format(mdCatalog.currentChapters.length)})`;
  allChip.addEventListener('click', () => {
    mdCatalog.activeBucketIdx = -1;
    mdCatalog.chapterVisibleLimit = 200;
    renderChapterRangeBar();
    renderMdChapters(ui.mdChapterFilter.value);
  });
  frag.appendChild(allChip);

  ui.mdChapterRanges.appendChild(frag);
}

function isChapterPreviouslyRead(chUrl) {
  if (!chUrl) return false;
  if (userState?.data?.readChapters?.[chUrl]) return true;
  try {
    return Boolean(localStorage.getItem(`mm_prog_${chUrl}`));
  } catch {
    return false;
  }
}

function syncSeriesProgressMetric() {
  const valEl = document.getElementById('seriesMetricProgressVal');
  const subEl = document.getElementById('seriesMetricProgressSub');
  if (!valEl) return;
  const total = mdCatalog.currentChapters?.length || 0;
  let readInSeries = 0;
  for (const ch of mdCatalog.currentChapters || []) {
    if (isChapterPreviouslyRead(ch.url)) readInSeries++;
  }
  valEl.textContent = total > 0 ? `${numFmt.format(readInSeries)} / ${numFmt.format(total)}` : '—';
  if (subEl) {
    subEl.textContent = readInSeries > 0 ? 'مقروء' : 'الفصول';
  }
}

function renderMdChapters(filterText = '') {
  const q = filterText.trim().toLowerCase();
  let list;
  if (q) {
    list = mdCatalog.currentChapters.filter((c) => `${c.chapter} ${c.title} ${c.group}`.toLowerCase().includes(q));
    if (mdCatalog.chapterSort === 'desc') list = [...list].reverse();
  } else if (mdCatalog.chapterBuckets.length && mdCatalog.activeBucketIdx >= 0) {
    const b = mdCatalog.chapterBuckets[mdCatalog.activeBucketIdx] || mdCatalog.chapterBuckets[0];
    list = mdCatalog.currentChapters.slice(b.start, b.end);
    if (mdCatalog.chapterSort === 'desc') list = [...list].reverse();
  } else {
    list = mdCatalog.chapterSort === 'desc' ? [...mdCatalog.currentChapters].reverse() : mdCatalog.currentChapters;
  }

  if (mdCatalog.unreadOnly) {
    list = list.filter((c) => !isChapterPreviouslyRead(c.url));
  }

  syncSeriesProgressMetric();

  ui.mdChaptersList.innerHTML = '';
  if (!list.length) {
    ui.mdChaptersMoreWrap.classList.add('hidden');
    ui.mdChaptersList.innerHTML = mdCatalog.unreadOnly
      ? '<div class="md-empty-state">أنهيت قراءة جميع الفصول في هذا النطاق.</div>'
      : '<div class="md-empty-state">لا توجد فصول مطابقة لهذا البحث.</div>';
    return;
  }

  const lastReadUrl = findResumeChapterForSeries(mdCatalog.selectedItem)?.url || '';
  const limit = mdCatalog.chapterVisibleLimit;
  const visibleSlice = list.slice(0, limit);
  const frag = document.createDocumentFragment();
  for (const ch of visibleSlice) {
    const row = document.createElement('div');
    const wasRead = isChapterPreviouslyRead(ch.url);
    const isCurrent = Boolean(lastReadUrl && ch.url === lastReadUrl);
    const isOff = isChapterSavedOffline(ch.url);
    row.className = `md-chapter-btn${wasRead ? ' is-read' : ' is-unread'}${isCurrent ? ' is-current' : ''}${isOff ? ' is-offline' : ''}`;

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'ch-row-open';
    const strong = document.createElement('strong');
    strong.textContent = ch.title;
    const span = document.createElement('span');
    const metaParts = [];
    if (ch.pages > 0) metaParts.push(`${ch.pages} صفحة`);
    if (ch.group) metaParts.push(ch.group);
    span.textContent = metaParts.join(' • ') || 'فصل متاح';
    openBtn.append(strong, span);

    openBtn.addEventListener(
      'pointerdown',
      () => {
        const skipQ = mdCatalog.currentChapters.length > 1 ? '&skipNav=1' : '';
        fetch(`/api/extract?url=${encodeURIComponent(ch.url)}${skipQ}`).catch(() => {});
      },
      { once: true, passive: true }
    );
    openBtn.addEventListener('click', () => {
      const mergedList = mdCatalog.currentChapters.length > 1 ? mdCatalog.currentChapters : null;
      loadChapterFromUrl(ch.url, {
        continueSession: false,
        seriesChapters: mergedList,
        seriesItem: mdCatalog.selectedItem,
      });
    });

    // MangaDex / Tachiyomi 1-tap manual read/unread eye toggle
    const stateBtn = document.createElement('button');
    stateBtn.type = 'button';
    stateBtn.className = isCurrent
      ? 'ch-state-pill is-current'
      : wasRead
        ? 'ch-state-pill is-read'
        : 'ch-state-pill is-unread';
    if (isCurrent) {
      setBtnIco(stateBtn, 'play-fill', 'آخر قراءة', 'ico ico-xs');
    } else if (wasRead) {
      setBtnIco(stateBtn, 'check', 'مقروء', 'ico ico-xs');
    } else {
      setBtnIco(stateBtn, 'eye', '', 'ico ico-sm');
    }
    stateBtn.setAttribute('aria-label', isCurrent ? 'آخر قراءة — اضغط لتعليمه كغير مقروء' : wasRead ? 'مقروء — اضغط لتعليمه كغير مقروء' : 'غير مقروء — اضغط لتعليمه كمقروء');
    stateBtn.title = wasRead ? 'اضغط لتعليمه كغير مقروء' : 'اضغط لتعليمه كمقروء';
    stateBtn.setAttribute('aria-pressed', wasRead ? 'true' : 'false');
    stateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleChapterReadManual(ch);
    });

    row.append(openBtn, stateBtn);
    frag.appendChild(row);
  }
  ui.mdChaptersList.appendChild(frag);

  const hasMoreCh = list.length > visibleSlice.length;
  ui.mdChaptersMoreWrap.classList.toggle('hidden', !hasMoreCh);
  if (hasMoreCh) {
    const rem = list.length - visibleSlice.length;
    ui.mdChaptersMoreBtn.textContent = `عرض المزيد من الفصول (متبقي ${numFmt.format(rem)})`;
  }
}

function setupLoadedChaptersUi() {
  mdCatalog.chapterBuckets = buildChapterBuckets(mdCatalog.currentChapters);
  mdCatalog.chapterVisibleLimit = 250;
  mdCatalog.activeBucketIdx = mdCatalog.chapterBuckets.length
    ? (mdCatalog.chapterSort === 'desc' ? mdCatalog.chapterBuckets.length - 1 : 0)
    : -1;
  ui.mdChapterSortBtn.textContent = mdCatalog.chapterSort === 'desc' ? 'الأحدث أولاً ↓' : 'الأقدم أولاً ↑';
  renderChapterRangeBar();
  renderMdChapters(ui.mdChapterFilter.value);
  renderSeriesLatestChapters();
}

async function openCatalogChapters(item, overrideLang = null) {
  const itemSource = item.source || (mdCatalog.source === 'complete' ? 'mangadex' : mdCatalog.source);
  const lang = overrideLang || (itemSource === 'mangadex' ? (ui.mdLangSelect.value || 'ar') : 'ar');
  const sToken = ++mdCatalog.seriesLoadToken;
  mdCatalog.selectedItem = item;
  mdCatalog.selectedLang = lang;

  ui.mdGridWrap.classList.add('hidden');
  ui.mdChaptersView.classList.remove('hidden');
  syncHeroVisibility();
  window.scrollTo({ top: 0, behavior: 'instant' });
  resetSeriesDetailUi(item);
  ui.mdSelectedTitle.textContent = item.arTitle ? `${item.arTitle} (${item.title})` : item.title;
  const appbarTitleEl = document.getElementById('seriesAppbarTitle');
  if (appbarTitleEl) appbarTitleEl.textContent = item.arTitle || item.title || 'تفاصيل العمل';
  document.getElementById('seriesMoreTray')?.classList.add('hidden');
  document.getElementById('seriesMoreActionsBtn')?.setAttribute('aria-expanded', 'false');
  mdCatalog.unreadOnly = false;
  const unreadBtn = document.getElementById('mdUnreadOnlyBtn');
  if (unreadBtn) {
    unreadBtn.classList.remove('is-active');
    unreadBtn.setAttribute('aria-pressed', 'false');
  }
  const ratingValEl = document.getElementById('seriesMetricRatingVal');
  const ratingSubEl = document.getElementById('seriesMetricRatingSub');
  if (ratingValEl) ratingValEl.textContent = item.rating ? String(item.rating) : '—';
  if (ratingSubEl) ratingSubEl.textContent = item.rating ? 'التقييم' : 'بدون تقييم';
  const progValEl = document.getElementById('seriesMetricProgressVal');
  if (progValEl) progValEl.textContent = item.chapterCount ? `0 / ${numFmt.format(item.chapterCount)}` : '—';
  ui.mdSelectedMeta.textContent = item.sourceLabel || SOURCE_LABELS[itemSource] || '';

  if (item.coverUrl) {
    ui.mdSelectedCover.src = item.coverUrl;
    ui.mdSelectedCover.alt = item.arTitle || item.title;
    ui.mdSelectedCover.classList.remove('hidden');
  } else {
    ui.mdSelectedCover.classList.add('hidden');
  }

  ui.mdResumeSeriesBtn.classList.add('hidden');
  ui.mdReadFirstBtn.classList.add('hidden');
  ui.mdReadLatestBtn.classList.add('hidden');
  ui.mdMergeSourcesBtn.classList.add('hidden');
  ui.mdSwitchLangBtn.classList.add('hidden');
  syncSeriesLibraryControls(item);
  ui.mdChapterRanges.classList.add('hidden');
  ui.mdChaptersMoreWrap.classList.add('hidden');
  ui.mdChapterFilter.value = '';
  ui.mdJumpChapterInput.value = '';
  ui.mdChaptersList.innerHTML = '<div style="color:var(--text-2); padding:14px;">جارٍ جلب جميع الفصول المتاحة…</div>';
  window.scrollTo({ top: 0, behavior: 'smooth' });

  // Load rich series metadata & similar picks in parallel (non-blocking!)
  loadSeriesMetadata(item, itemSource, sToken);
  loadSeriesCommunity(item, sToken);

  try {
    const idVal = item.url || item.id;
    const endpoint = `/api/catalog/chapters?source=${encodeURIComponent(itemSource)}&id=${encodeURIComponent(idVal)}&lang=${encodeURIComponent(lang)}`;
    mdCatalog._chaptersCache = mdCatalog._chaptersCache || new Map();
    const cachedCh = mdCatalog._chaptersCache.get(endpoint);
    let data;
    if (cachedCh && Date.now() - cachedCh.ts < 8 * 60 * 1000) {
      data = cachedCh.data;
    } else {
      const res = await fetch(endpoint);
      data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل جلب الفصول');
      if (mdCatalog._chaptersCache.size >= 30) {
        const firstK = mdCatalog._chaptersCache.keys().next().value;
        if (firstK) mdCatalog._chaptersCache.delete(firstK);
      }
      mdCatalog._chaptersCache.set(endpoint, { ts: Date.now(), data });
    }
    if (sToken !== mdCatalog.seriesLoadToken) return;
    mdCatalog.currentChapters = data.chapters || [];

    const usedDesc = Array.isArray(data.usedSources) && data.usedSources.length > 1
      ? data.usedSources.map((u) => `${u.label} (${u.count})`).join(' + ')
      : '';
    const sourceTag = usedDesc
      || (itemSource === 'mangadex'
        ? (lang === 'ar' ? 'MangaDex بالعربية' : 'MangaDex EN')
        : (data.lang === 'en'
          ? `${item.sourceLabel || SOURCE_LABELS[itemSource] || 'مصدر'} — إنجليزي (EN)`
          : (item.sourceLabel || SOURCE_LABELS[itemSource] || 'عربي')));
    const extraNotes = [];
    if (data.skippedOtherLangCount > 0) extraNotes.push(`تم إخفاء ${numFmt.format(data.skippedOtherLangCount)} فصل غير عربي`);
    if (data.lockedCount > 0) extraNotes.push(`${numFmt.format(data.lockedCount)} مقفل`);
    if (data.unavailableCount > 0) extraNotes.push(`${numFmt.format(data.unavailableCount)} غير متاح على الويب`);
    ui.mdStatusBar.textContent = `${item.arTitle || item.title} — ${numFmt.format(mdCatalog.currentChapters.length)} فصل متاح (${sourceTag})${extraNotes.length ? ` • ${extraNotes.join(' • ')}` : ''}`;
    if (usedDesc) {
      ui.mdSelectedMeta.textContent = `مدمج تلقائياً: ${usedDesc}`;
    }

    if (mdCatalog.currentChapters.length > 0) {
      ui.mdReadFirstBtn.classList.remove('hidden');
      if (ui.mdSaveOfflineBtn && 'caches' in window) ui.mdSaveOfflineBtn.classList.remove('hidden');
      if (mdCatalog.currentChapters.length > 1) {
        ui.mdReadLatestBtn.classList.remove('hidden');
      }
    }

    // Show on-demand cross-source merge button on any non-merged Arabic series so users can stitch missing chapters anytime!
    if (itemSource !== 'merged' && lang === 'ar') {
      ui.mdMergeSourcesBtn.disabled = false;
      ui.mdMergeSourcesBtn.textContent = 'دمج الفصول الناقصة من المصادر';
      ui.mdMergeSourcesBtn.classList.remove('hidden');
    }

    // 1-click AR <-> EN switch for MangaDex titles (especially when AR only has a few chapters!)
    if (itemSource === 'mangadex') {
      if (lang === 'ar' && data.altLangCount?.count) {
        ui.mdSwitchLangBtn.textContent = `عرض ${numFmt.format(data.altLangCount.count)} فصل بالإنجليزية (EN)`;
        ui.mdSwitchLangBtn.classList.remove('hidden');
      } else {
        ui.mdSwitchLangBtn.textContent = lang === 'ar' ? 'التبديل للإنجليزية (EN)' : 'التبديل للعربية (AR)';
        ui.mdSwitchLangBtn.classList.remove('hidden');
      }
    }

    setupLoadedChaptersUi();
    syncSeriesLibraryControls(item);

    // Auto-fill missing chapters from all 6 Arabic sources seamlessly whenever gaps are detected!
    if (itemSource !== 'merged' && lang === 'ar' && sToken === mdCatalog.seriesLoadToken) {
      const nums = mdCatalog.currentChapters.map((c) => c.num).filter((n) => typeof n === 'number' && !Number.isNaN(n));
      const minCh = nums.length ? Math.min(...nums) : 999;
      const maxCh = nums.length ? Math.max(...nums) : 0;
      const hasMissingGap =
        nums.length === 0 ||
        minCh > 1 ||
        maxCh > nums.length * 1.15 ||
        (itemSource === 'mangadex' && nums.length < 40);

      if (hasMissingGap) {
        ui.mdMergeSourcesBtn.disabled = true;
        ui.mdMergeSourcesBtn.textContent = 'جارٍ إكمال الفصول الناقصة تلقائياً…';
        fetch('/api/catalog/merge-chapters', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: item.title,
            currentItem: item,
            currentChapters: mdCatalog.currentChapters,
          }),
        })
          .then((r) => r.json())
          .then((mData) => {
            if (sToken !== mdCatalog.seriesLoadToken) return;
            if (mData?.addedCount > 0 && Array.isArray(mData.chapters)) {
              mdCatalog.currentChapters = mData.chapters;
              const usedAutoDesc = (mData.usedSources || []).map((u) => `${u.label} (${u.count})`).join(' + ');
              if (usedAutoDesc) ui.mdSelectedMeta.textContent = `مدمج تلقائياً من: ${usedAutoDesc}`;
              ui.mdStatusBar.textContent = `${item.arTitle || item.title} — ${numFmt.format(mdCatalog.currentChapters.length)} فصل مدمج`;
              ui.mdReadFirstBtn.classList.remove('hidden');
              if (mdCatalog.currentChapters.length > 1) ui.mdReadLatestBtn.classList.remove('hidden');
              setupLoadedChaptersUi();
              syncSeriesLibraryControls(item);
              ui.mdMergeSourcesBtn.classList.add('hidden');
              showToast(`تم إكمال ${numFmt.format(mData.addedCount)} فصلاً ناقصاً تلقائياً من باقي المصادر ✓`);
            } else {
              ui.mdMergeSourcesBtn.disabled = false;
              ui.mdMergeSourcesBtn.textContent = 'تم فحص كل المصادر ✓';
            }
          })
          .catch(() => {
            if (sToken !== mdCatalog.seriesLoadToken) return;
            ui.mdMergeSourcesBtn.disabled = false;
            ui.mdMergeSourcesBtn.textContent = 'دمج الفصول الناقصة من المصادر';
          });
      }
    }
  } catch (err) {
    ui.mdChaptersList.innerHTML = '';
    const errDiv = document.createElement('div');
    errDiv.style.cssText = 'color:#fda4af; padding:14px;';
    errDiv.textContent = err.message || 'تعذر جلب الفصول';
    ui.mdChaptersList.appendChild(errDiv);
  }
}

function createCatalogCard(item) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'md-card';

  const displayTitle = item.arTitle ? `${item.arTitle} (${item.title})` : item.title;
  const sourceBadge = item.sourceLabel || SOURCE_LABELS[item.source] || MD_STATUS_AR[item.status] || '';
  const rawYear = String(item.year || '');
  const isStarRating = rawYear.includes('⭐');
  const cleanYear = rawYear.replace(/⭐/g, '').trim();
  const metaParts = [cleanYear, ...(item.tags || []).slice(0, 2)].filter(Boolean);
  const meta = metaParts.join(' • ');

  const coverWrap = document.createElement('div');
  coverWrap.className = item.coverUrl ? 'md-cover-wrap' : 'md-cover-wrap no-img';

  if (item.coverUrl) {
    const img = document.createElement('img');
    img.src = item.coverUrl;
    img.alt = displayTitle;
    img.width = 256;
    img.height = 384;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      coverWrap.classList.add('no-img');
    });
    coverWrap.appendChild(img);
  }

  const fallback = document.createElement('div');
  fallback.className = 'md-cover-fallback';
  fallback.textContent = item.arTitle || item.title;
  coverWrap.appendChild(fallback);

  if (sourceBadge) {
    const badge = document.createElement('span');
    badge.className = item.source === 'merged' ? 'md-card-badge merged' : 'md-card-badge';
    badge.textContent = sourceBadge;
    coverWrap.appendChild(badge);
  }

  // Clear at-a-glance "what I already read / saved" indicator on every catalog card
  const libKey = getSeriesLibraryKey(item);
  const libEntry = userState.data.library?.[libKey];
  const histMatch = !libEntry?.lastChapterNum && !libEntry?.lastChapterUrl
    ? (userState.data.history || []).find((h) => h.seriesKey === libKey)
    : null;
  const lastReadNum = libEntry?.lastChapterNum ?? histMatch?.chapterNum ?? null;
  const hasRead = Boolean(libEntry?.lastChapterUrl || histMatch?.chapterUrl || lastReadNum != null);
  if (hasRead || libEntry?.status || libEntry?.favorite) {
    const readPill = document.createElement('span');
    readPill.className = hasRead ? 'md-card-read-pill is-read' : 'md-card-read-pill';
    if (hasRead && lastReadNum != null) {
      setBtnIco(readPill, libEntry?.favorite ? 'heart-fill' : 'check', `ف ${lastReadNum}`, 'ico ico-xs');
    } else if (hasRead) {
      setBtnIco(readPill, 'check', 'قُرئ', 'ico ico-xs');
    } else if (libEntry?.status && SHELF_LABELS[libEntry.status]) {
      setBtnIco(readPill, libEntry.favorite ? 'heart-fill' : 'bookmark', SHELF_LABELS[libEntry.status], 'ico ico-xs');
    } else {
      setBtnIco(readPill, 'heart-fill', 'مفضلة', 'ico ico-xs');
    }
    coverWrap.appendChild(readPill);

    if (hasRead && item.chapterCount > 0 && lastReadNum != null) {
      const totalCh = Math.max(Number(item.maxChapter) || Number(item.chapterCount) || 1, 1);
      const pct = Math.max(8, Math.min(100, Math.round((Number(lastReadNum) / totalCh) * 100)));
      const progTrack = document.createElement('span');
      progTrack.className = 'md-card-progress-track';
      progTrack.setAttribute('aria-hidden', 'true');
      const progFill = document.createElement('i');
      progFill.style.width = `${pct}%`;
      progTrack.appendChild(progFill);
      coverWrap.appendChild(progTrack);
    }
  }

  if (item.chapterCount > 0) {
    const chBadge = document.createElement('span');
    chBadge.className = 'md-card-ch-badge';
    if (item.minChapter !== null && item.minChapter !== undefined && item.maxChapter) {
      chBadge.textContent = `ف ${item.minChapter} ← ${numFmt.format(item.maxChapter)}`;
    } else {
      chBadge.textContent = `${numFmt.format(item.chapterCount)} فصل`;
    }
    coverWrap.appendChild(chBadge);
  }

  const body = document.createElement('div');
  body.className = 'md-card-body';

  const titleEl = document.createElement('div');
  titleEl.className = 'md-card-title';
  titleEl.textContent = displayTitle;

  const metaEl = document.createElement('div');
  metaEl.className = 'md-card-meta';
  const genresText = (item.tags || []).slice(0, 2).join(' • ') || (!isStarRating && cleanYear ? cleanYear : '') || sourceBadge || 'عربي';
  const genresEl = document.createElement('span');
  genresEl.className = 'md-card-genres';
  genresEl.textContent = genresText;
  metaEl.appendChild(genresEl);

  if (isStarRating && cleanYear) {
    const ratingEl = document.createElement('span');
    ratingEl.className = 'md-card-rating';
    ratingEl.dir = 'ltr';
    ratingEl.append(mkIco('star-fill', 'ico ico-xs ico-star'));
    const txt = document.createElement('span');
    txt.textContent = cleanYear;
    ratingEl.appendChild(txt);
    metaEl.appendChild(ratingEl);
  }

  body.append(titleEl, metaEl);
  card.append(coverWrap, body);
  // Instant pointer-intent prefetch: warms chapter list ~180ms before click completes!
  card.addEventListener(
    'pointerdown',
    () => {
      const src = item.source || 'mangadex';
      const idVal = item.url || item.id;
      const langVal = src === 'mangadex' ? (ui.mdLangSelect.value || 'ar') : 'ar';
      const ep = `/api/catalog/chapters?source=${encodeURIComponent(src)}&id=${encodeURIComponent(idVal)}&lang=${encodeURIComponent(langVal)}`;
      mdCatalog._chaptersCache = mdCatalog._chaptersCache || new Map();
      if (!mdCatalog._chaptersCache.has(ep)) {
        fetch(ep)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.chapters) mdCatalog._chaptersCache.set(ep, { ts: Date.now(), data: d });
          })
          .catch(() => {});
      }
    },
    { once: true, passive: true }
  );
  card.addEventListener('click', () => openCatalogChapters(item));
  return card;
}

function updateLoadMoreUi() {
  const showMore = mdCatalog.hasMore;
  ui.mdLoadMoreWrap.classList.toggle('hidden', !showMore);
  if (showMore) {
    ui.mdLoadMoreBtn.disabled = mdCatalog.loading;
    if (mdCatalog.loading) {
      ui.mdLoadMoreBtn.textContent = 'جارٍ تحميل المزيد…';
    } else if (mdCatalog.source === 'mangadex' || mdCatalog.source === 'complete') {
      const remaining = Math.max(0, Math.min(mdCatalog.total, 10000) - mdCatalog.shownCount);
      ui.mdLoadMoreBtn.textContent = remaining > 0
        ? `عرض المزيد من المانغا (متبقي ${numFmt.format(remaining)})`
        : 'عرض المزيد من المانغا';
    } else {
      ui.mdLoadMoreBtn.textContent = 'عرض المزيد من المانغا';
    }
  }
}

async function loadCatalogPage({ reset = true } = {}) {
  if (!reset && (mdCatalog.loading || !mdCatalog.hasMore)) {
    return;
  }

  const token = reset ? ++mdCatalog.requestToken : mdCatalog.requestToken;
  const src = mdCatalog.source;
  const q = ui.mdSearchInput.value.trim();
  const lang = ui.mdLangSelect.value || 'ar';
  const sort = ui.mdSortSelect.value || 'popular';

  ui.mdChaptersView.classList.add('hidden');
  ui.mdGridWrap.classList.remove('hidden');
  syncHeroVisibility();

  if (reset) {
    mdCatalog.page = 1;
    mdCatalog.offset = 0;
    mdCatalog.shownCount = 0;
    mdCatalog.total = 0;
    mdCatalog.hasMore = false;
    ui.mdLoadMoreWrap.classList.add('hidden');

    // Instant <15ms homepage boot from localStorage snapshot before network even replies!
    let paintedFromSnapshot = false;
    if (src === 'complete' && !q && !mdCatalog.tag && !mdCatalog.format && !mdCatalog.status && sort === 'popular' && !mdCatalog.loadedOnce) {
      try {
        const snap = JSON.parse(localStorage.getItem('mm_home_snap_v2') || 'null');
        if (Array.isArray(snap?.items) && snap.items.length > 0 && Date.now() - (snap.ts || 0) < 24 * 3600 * 1000) {
          if (Array.isArray(snap.featured) && snap.featured.length > 0) {
            setHeroItems(snap.featured);
          }
          ui.mdGrid.innerHTML = '';
          const frag = document.createDocumentFragment();
          for (const it of snap.items) frag.appendChild(createCatalogCard(it));
          ui.mdGrid.appendChild(frag);
          ui.mdStatusBar.textContent = `مانغا عربية بفصول كاملة ومفحوصة — عرض ${numFmt.format(snap.items.length)} من أصل ${numFmt.format(snap.total || snap.items.length)}`;
          paintedFromSnapshot = true;
        }
      } catch {}
    }

    if (!paintedFromSnapshot) {
      renderCatalogSkeletons(src === 'xsano' ? 7 : 12);
      ui.mdStatusBar.textContent =
        src === 'complete'
          ? (q ? `جارٍ البحث وفحص اكتمال الفصول لـ «${q}» عبر كل المصادر…` : 'جارٍ فحص الفصول وتجهيز المانغا العربية الكاملة…')
          : src === 'all'
            ? (q ? `جارٍ جلب كل نتائج «${q}» من جميع المواقع…` : 'جارٍ تحميل المانغا من جميع المواقع…')
            : (q ? `جارٍ البحث عن «${q}»…` : `جارٍ تحميل قائمة ${SOURCE_LABELS[src] || src}…`);
    }
  }

  mdCatalog.loading = true;
  ui.mdSearchBtn.disabled = true;
  updateLoadMoreUi();

  try {
    const params = new URLSearchParams({
      source: src,
      q,
      lang,
      sort,
      tag: mdCatalog.tag,
      format: mdCatalog.format,
      status: mdCatalog.status,
      page: String(mdCatalog.page),
      offset: String(mdCatalog.offset),
      limit: String(mdCatalog.limit),
    });

    const urlStr = `/api/catalog?${params.toString()}`;
    mdCatalog._respCache = mdCatalog._respCache || new Map();
    const cachedHit = mdCatalog._respCache.get(urlStr);
    let data;
    if (cachedHit && Date.now() - cachedHit.ts < 5 * 60 * 1000) {
      data = cachedHit.data;
    } else {
      const res = await fetch(urlStr);
      data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل تحميل القائمة');
      if (mdCatalog._respCache.size >= 40) {
        const firstKey = mdCatalog._respCache.keys().next().value;
        if (firstKey) mdCatalog._respCache.delete(firstKey);
      }
      mdCatalog._respCache.set(urlStr, { ts: Date.now(), data });
    }
    if (token !== mdCatalog.requestToken) return;

    const items = data.items || [];
    mdCatalog.total = data.total || items.length;
    mdCatalog.offset = (data.offset || mdCatalog.offset) + items.length;
    mdCatalog.page += 1;
    mdCatalog.shownCount += items.length;
    mdCatalog.hasMore = Boolean(data.hasMore);

    if (src === 'complete') {
      const mergedNote = data.mergedCount > 0 ? ` • ${numFmt.format(data.mergedCount)} مدمجة من عدة مصادر` : '';
      const inspectedNote = data.excludedCount > 0
        ? ` (تم فحص ${numFmt.format(data.inspectedCount)} واستبعاد ${numFmt.format(data.excludedCount)} ناقصة${mergedNote})`
        : mergedNote;
      mdCatalog.lastGridStatus = q
        ? `نتائج «${q}» بفصول كاملة — ${numFmt.format(mdCatalog.total)} مانغا${inspectedNote}`
        : `مانغا عربية بفصول كاملة ومفحوصة — عرض ${numFmt.format(mdCatalog.shownCount)} من أصل ${numFmt.format(mdCatalog.total)}${inspectedNote}`;
    } else if (src === 'all') {
      const breakdown = Object.entries(data.countsBySource || {})
        .filter(([, count]) => count > 0)
        .map(([label, count]) => `${label}: ${count}`)
        .join(' • ');
      const suffix = breakdown ? ` (${breakdown})` : '';
      mdCatalog.lastGridStatus = q
        ? `كل نتائج «${q}» من جميع المواقع — ${numFmt.format(mdCatalog.shownCount)} نتيجة${suffix}`
        : `كل المواقع — عرض ${numFmt.format(mdCatalog.shownCount)} مانغا${suffix}`;
    } else if (src === 'mangadex') {
      const langLabel = lang === 'ar' ? 'بالعربية' : 'بالإنجليزية';
      mdCatalog.lastGridStatus = q
        ? `MangaDex «${q}» — عرض ${numFmt.format(mdCatalog.shownCount)} من أصل ${numFmt.format(mdCatalog.total)} (${langLabel})`
        : `MangaDex — عرض ${numFmt.format(mdCatalog.shownCount)} من أصل ${numFmt.format(mdCatalog.total)} مانغا ${langLabel}`;
    } else {
      mdCatalog.lastGridStatus = q
        ? `${SOURCE_LABELS[src]}: ${numFmt.format(mdCatalog.shownCount)} نتيجة لـ «${q}»`
        : `${SOURCE_LABELS[src]} — تم عرض ${numFmt.format(mdCatalog.shownCount)} مانغا عربية`;
    }
    ui.mdStatusBar.textContent = mdCatalog.lastGridStatus;

    if (reset) ui.mdGrid.innerHTML = '';

    if (reset && !items.length) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'md-empty-state';
      const p = document.createElement('p');
      p.textContent =
        src === 'complete' && q
          ? `لم نجد نسخة كاملة 100% من الفصل 1 لـ «${q}»، لكن قد تتوفر فصولها في أحد المواقع.`
          : 'لا توجد نتائج مطابقة هنا — جرّب كتابة الاسم بشكل مختلف أو التبديل لتبويب آخر.';
      emptyBox.appendChild(p);
      if (src !== 'all' && q) {
        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.className = 'btn btn-primary';
        allBtn.textContent = `عرض كل نتائج «${q}» من جميع المواقع`;
        allBtn.addEventListener('click', () => switchCatalogSource('all'));
        emptyBox.appendChild(allBtn);
      }
      ui.mdGrid.appendChild(emptyBox);
      return;
    }

    if (reset && Array.isArray(data.featured) && data.featured.length > 0) {
      setHeroItems(data.featured);
    }
    syncHeroVisibility();

    const frag = document.createDocumentFragment();
    for (const item of items) frag.appendChild(createCatalogCard(item));
    ui.mdGrid.appendChild(frag);
    mdCatalog.loadedOnce = true;

    // Persist instant-boot homepage snapshot for <15ms next load
    if (reset && src === 'complete' && !q && !mdCatalog.tag && !mdCatalog.format && !mdCatalog.status && sort === 'popular' && items.length > 0) {
      try {
        localStorage.setItem(
          'mm_home_snap_v2',
          JSON.stringify({
            ts: Date.now(),
            total: mdCatalog.total,
            featured: mdCatalog.featured.slice(0, 8),
            items: items.slice(0, 36),
          })
        );
      } catch {}
    }
  } catch (err) {
    if (token === mdCatalog.requestToken) {
      if (reset) ui.mdGrid.innerHTML = '';
      ui.mdStatusBar.textContent = `تعذر التحميل: ${err.message}`;
    }
  } finally {
    if (token === mdCatalog.requestToken) {
      mdCatalog.loading = false;
      ui.mdSearchBtn.disabled = false;
      updateLoadMoreUi();
    }
  }
}

function switchCatalogSource(source) {
  if (state.activeView !== 'home') {
    setActiveView('home');
  }
  if (source === mdCatalog.source && !ui.mdGridWrap.classList.contains('hidden') && mdCatalog.loadedOnce) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  mdCatalog.source = source;
  syncCatalogControlsVisibility();
  loadCatalogPage({ reset: true });
}

function resumeLastOrActiveChapter() {
  if (state.pages.length > 0) {
    setActiveView('reader');
    if (state.sourceUrl && /^https?:\/\//i.test(state.sourceUrl)) {
      syncUrlBarToChapter(state.sourceUrl);
      syncReaderOfflineBtn(state.sourceUrl);
      loadChapterCommunityState(state.sourceUrl);
    }
    return;
  }
  const target = getHeroContinueTarget();
  if (target?.url) {
    loadChapterFromUrl(target.url, { seriesChapters: null, seriesItem: target.seriesItem || null });
  } else {
    loadChapterFromUrl(DEMO_CHAPTER_URL);
  }
}

// Homepage & Reader navigation bindings
ui.brandHomeBtn.addEventListener('click', () => {
  setActiveView('home');
  ui.mdChaptersView.classList.add('hidden');
  ui.mdGridWrap.classList.remove('hidden');
  syncHeroVisibility();
  if (mdCatalog.lastGridStatus) ui.mdStatusBar.textContent = mdCatalog.lastGridStatus;
});

ui.homeNavBtn.addEventListener('click', () => {
  setActiveView('home');
  ui.mdChaptersView.classList.add('hidden');
  ui.mdGridWrap.classList.remove('hidden');
  syncHeroVisibility();
  if (mdCatalog.lastGridStatus) ui.mdStatusBar.textContent = mdCatalog.lastGridStatus;
});

ui.readerBackHomeBtn.addEventListener('click', () => setActiveView('home'));
ui.resumeReaderBtn.addEventListener('click', resumeLastOrActiveChapter);
ui.homeContinueBtn.addEventListener('click', resumeLastOrActiveChapter);
ui.heroContResumeBtn?.addEventListener('click', resumeLastOrActiveChapter);
ui.heroContCover?.addEventListener('error', () => {
  ui.heroContCoverWrap?.classList.add('no-img');
});
ui.homeDemoBtn.addEventListener('click', () => loadChapterFromUrl(DEMO_CHAPTER_URL));

ui.homeLatestBtn?.addEventListener('click', () => {
  if (state.activeView !== 'home') setActiveView('home');
  ui.mdSearchInput.value = '';
  mdCatalog.source = 'mangatime';
  mdCatalog.tag = '';
  mdCatalog.format = '';
  mdCatalog.status = '';
  ui.mdSortSelect.value = 'latest';
  ui.mdGenreChips?.querySelectorAll('.md-genre-chip').forEach((c) => c.classList.toggle('active', (c.dataset.tag || '') === ''));
  ui.mdFormatChips?.querySelectorAll('.md-format-chip').forEach((c) => c.classList.toggle('active', (c.dataset.format || '') === ''));
  ui.mdStatusChips?.querySelectorAll('.md-status-chip').forEach((c) => c.classList.toggle('active', (c.dataset.status || '') === ''));
  syncCatalogControlsVisibility();
  loadCatalogPage({ reset: true });
});

ui.mdSourceTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.md-tab');
  if (!btn || !btn.dataset.source) return;
  switchCatalogSource(btn.dataset.source);
  if (ui.mdSourceDisclosure) ui.mdSourceDisclosure.open = false;
});

ui.mdFormatChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.md-format-chip');
  if (!chip) return;
  const fmt = chip.dataset.format || '';
  if (fmt === mdCatalog.format && !ui.mdGridWrap.classList.contains('hidden')) return;
  mdCatalog.format = fmt;
  ui.mdFormatChips.querySelectorAll('.md-format-chip').forEach((c) => {
    c.classList.toggle('active', c === chip);
  });
  loadCatalogPage({ reset: true });
});

ui.mdStatusChips?.addEventListener('click', (e) => {
  const chip = e.target.closest('.md-status-chip');
  if (!chip) return;
  const st = chip.dataset.status || '';
  if (st === mdCatalog.status && !ui.mdGridWrap.classList.contains('hidden')) return;
  mdCatalog.status = st;
  ui.mdStatusChips.querySelectorAll('.md-status-chip').forEach((c) => {
    c.classList.toggle('active', c === chip);
  });
  loadCatalogPage({ reset: true });
});

ui.mdGenreChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.md-genre-chip');
  if (!chip) return;
  const tag = chip.dataset.tag || '';
  if (tag === mdCatalog.tag && !ui.mdGridWrap.classList.contains('hidden')) return;
  mdCatalog.tag = tag;
  ui.mdGenreChips.querySelectorAll('.md-genre-chip').forEach((c) => {
    c.classList.toggle('active', c === chip);
  });
  loadCatalogPage({ reset: true });
});

ui.mdSearchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = ui.mdSearchInput.value.trim();
  // When searching for a specific title, always search across ALL sites automatically!
  if (q && mdCatalog.source !== 'all') {
    mdCatalog.source = 'all';
    syncCatalogControlsVisibility();
  }
  loadCatalogPage({ reset: true });
});
ui.mdSearchInput.addEventListener('search', () => {
  if (!ui.mdSearchInput.value.trim()) {
    loadCatalogPage({ reset: true });
  }
});
ui.mdLangSelect.addEventListener('change', () => loadCatalogPage({ reset: true }));
ui.mdSortSelect.addEventListener('change', () => loadCatalogPage({ reset: true }));
ui.mdLoadMoreBtn.addEventListener('click', () => loadCatalogPage({ reset: false }));

ui.mdBackToGridBtn.addEventListener('click', () => {
  ui.mdChaptersView.classList.add('hidden');
  ui.mdGridWrap.classList.remove('hidden');
  syncHeroVisibility();
  if (mdCatalog.lastGridStatus) {
    ui.mdStatusBar.textContent = mdCatalog.lastGridStatus;
  }
});
ui.mdReadFirstBtn.addEventListener('click', () => {
  if (mdCatalog.currentChapters[0]?.url) {
    loadChapterFromUrl(mdCatalog.currentChapters[0].url, {
      seriesChapters: mdCatalog.currentChapters,
      seriesItem: mdCatalog.selectedItem,
    });
  }
});
ui.mdReadLatestBtn.addEventListener('click', () => {
  const last = mdCatalog.currentChapters[mdCatalog.currentChapters.length - 1];
  if (last?.url) {
    loadChapterFromUrl(last.url, {
      seriesChapters: mdCatalog.currentChapters,
      seriesItem: mdCatalog.selectedItem,
    });
  }
});
ui.mdMergeSourcesBtn.addEventListener('click', async () => {
  if (!mdCatalog.selectedItem) return;
  ui.mdMergeSourcesBtn.disabled = true;
  ui.mdMergeSourcesBtn.textContent = 'جارٍ فحص ودمج باقي المصادر…';
  try {
    const res = await fetch('/api/catalog/merge-chapters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: mdCatalog.selectedItem.title,
        currentItem: mdCatalog.selectedItem,
        currentChapters: mdCatalog.currentChapters,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'تعذر دمج المصادر');
    mdCatalog.currentChapters = data.chapters || mdCatalog.currentChapters;
    const usedDesc = (data.usedSources || []).map((u) => `${u.label} (${u.count})`).join(' + ');
    if (usedDesc) ui.mdSelectedMeta.textContent = `مدمج من: ${usedDesc}`;
    ui.mdStatusBar.textContent = `${mdCatalog.selectedItem.arTitle || mdCatalog.selectedItem.title} — ${numFmt.format(mdCatalog.currentChapters.length)} فصل مدمج`;
    if (mdCatalog.currentChapters.length > 0) {
      ui.mdReadFirstBtn.classList.remove('hidden');
      if (mdCatalog.currentChapters.length > 1) ui.mdReadLatestBtn.classList.remove('hidden');
    }
    setupLoadedChaptersUi();
    if (data.addedCount > 0) {
      showToast(`تم لصق ${numFmt.format(data.addedCount)} فصلاً ناقصاً من باقي المصادر بنجاح!`);
      ui.mdMergeSourcesBtn.classList.add('hidden');
    } else {
      showToast('تم فحص باقي المصادر — كل الفصول المتاحة مدمجة بالفعل');
      ui.mdMergeSourcesBtn.textContent = 'تم الفحص والدمج';
    }
  } catch (err) {
    showToast(err.message, true);
    ui.mdMergeSourcesBtn.disabled = false;
    ui.mdMergeSourcesBtn.textContent = 'دمج الفصول الناقصة من المصادر';
  }
});
ui.mdSwitchLangBtn.addEventListener('click', () => {
  if (!mdCatalog.selectedItem) return;
  const nextLang = mdCatalog.selectedLang === 'ar' ? 'en' : 'ar';
  openCatalogChapters(mdCatalog.selectedItem, nextLang);
});
ui.mdChapterFilter.addEventListener('input', (e) => {
  mdCatalog.chapterVisibleLimit = 250;
  renderChapterRangeBar();
  renderMdChapters(e.target.value);
});

ui.mdChapterSortBtn.addEventListener('click', () => {
  mdCatalog.chapterSort = mdCatalog.chapterSort === 'asc' ? 'desc' : 'asc';
  ui.mdChapterSortBtn.textContent = mdCatalog.chapterSort === 'desc' ? 'الأحدث أولاً ↓' : 'الأقدم أولاً ↑';
  if (mdCatalog.chapterBuckets.length && mdCatalog.activeBucketIdx >= 0) {
    mdCatalog.activeBucketIdx = mdCatalog.chapterSort === 'desc' ? mdCatalog.chapterBuckets.length - 1 : 0;
  }
  renderChapterRangeBar();
  renderMdChapters(ui.mdChapterFilter.value);
});

ui.mdChaptersMoreBtn.addEventListener('click', () => {
  mdCatalog.chapterVisibleLimit += 250;
  renderMdChapters(ui.mdChapterFilter.value);
});

ui.mdJumpChapterForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = ui.mdJumpChapterInput.value.trim();
  if (!raw || !mdCatalog.currentChapters.length) return;
  const targetNum = Number(raw);
  if (Number.isNaN(targetNum)) return;

  // Find exact match first, otherwise closest chapter number
  let match = mdCatalog.currentChapters.find((c) => c.num === targetNum || String(c.chapter) === raw);
  if (!match) {
    let bestDiff = Infinity;
    for (const c of mdCatalog.currentChapters) {
      if (typeof c.num !== 'number' || Number.isNaN(c.num)) continue;
      const d = Math.abs(c.num - targetNum);
      if (d < bestDiff) {
        bestDiff = d;
        match = c;
      }
    }
  }
  if (!match?.url) {
    showToast(`لم يتم العثور على الفصل ${raw}`, true);
    return;
  }
  if (match.num !== targetNum) {
    showToast(`أقرب فصل متاح هو ${match.title}`);
  }
  loadChapterFromUrl(match.url, {
    continueSession: false,
    seriesChapters: mdCatalog.currentChapters,
    seriesItem: mdCatalog.selectedItem,
  });
});

// Window infinite scroll on Homepage Manga Grid
window.addEventListener(
  'scroll',
  () => {
    if (state.activeView !== 'home') return;
    if (ui.mdGridWrap.classList.contains('hidden')) return;
    if (mdCatalog.loading || !mdCatalog.hasMore) return;
    const remainPx = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
    if (remainPx < 420) {
      loadCatalogPage({ reset: false });
    }
  },
  { passive: true }
);

// Mobile Bottom Tab Bar & Quick Import Bottom Sheet bindings
ui.mobTabCatalog.addEventListener('click', () => switchCatalogSource('complete'));
ui.mobTabXsano.addEventListener('click', () => switchCatalogSource('all'));
ui.mobTabLibrary.addEventListener('click', () => setActiveView('library'));
ui.mobTabContinue.addEventListener('click', resumeLastOrActiveChapter);
ui.mobTabImport.addEventListener('click', () => {
  ui.quickImportSheet.classList.remove('hidden');
});
ui.closeImportSheetBtn.addEventListener('click', () => {
  ui.quickImportSheet.classList.add('hidden');
});
ui.quickImportSheet.addEventListener('click', (e) => {
  if (e.target === ui.quickImportSheet) ui.quickImportSheet.classList.add('hidden');
});
ui.mobileUrlForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const url = ui.mobileChapterUrlInput.value.trim();
  if (!url) return;
  ui.quickImportSheet.classList.add('hidden');
  ui.chapterUrlInput.value = url;
  loadChapterFromUrl(url);
});
ui.mobileLocalFilesBtn.addEventListener('click', () => {
  ui.quickImportSheet.classList.add('hidden');
  ui.localFilesInput.click();
});

// Browser Back / Forward history sync
window.addEventListener('popstate', () => {
  const params = new URLSearchParams(window.location.search);
  const ch = params.get('chapter')?.trim();
  const v = params.get('view')?.trim();
  if (ch && /^https?:\/\//i.test(ch)) {
    if (state.sourceUrl === ch && state.pages.length > 0) {
      setActiveView('reader', { pushHistory: false });
    } else {
      loadChapterFromUrl(ch);
    }
  } else if (v === 'library') {
    setActiveView('library', { pushHistory: false });
  } else {
    setActiveView('home', { pushHistory: false });
  }
});

// Keyboard navigation (Reader shortcuts active only in Reader View)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (state.isFullscreen && ui.canvasShell.classList.contains('is-pseudo-fullscreen')) {
      applyFullscreenVisualState(false, false);
      return;
    }
    if (state.bubbleZoomIdx >= 0) {
      state.bubbleZoomIdx = -1;
      renderer.setBubbleZoomIndex(-1);
    }
    openDrawer(false);
    ui.aiModal.classList.add('hidden');
    ui.authModal.classList.add('hidden');
    ui.quickImportSheet.classList.add('hidden');
    return;
  }
  if (state.activeView !== 'reader') return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (state.readingMode === 'classic') {
    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      toggleReaderFullscreen();
      return;
    }
    if (state.classic.layout === 'single') {
      if (e.code === 'ArrowLeft') { e.preventDefault(); stepClassicSinglePage(1); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); stepClassicSinglePage(-1); }
    }
    return;
  }
  if (e.code === 'ArrowLeft') {
    e.preventDefault();
    advancePanel(1);
  } else if (e.code === 'ArrowRight') {
    e.preventDefault();
    advancePanel(-1);
  } else if (e.code === 'Space') {
    if (state.readingMode === 'scroll') return;
    e.preventDefault();
    if (!state.sessionStarted) startReaderSession(state.readingMode === 'auto');
    else if (state.readingMode === 'interactive') advancePanel(1);
    else {
      state.isAutoPlaying = !state.isAutoPlaying;
      updateTransportButtons();
      if (state.isFullscreen) showFsHudTemporarily();
    }
  } else if (e.key === 'z' || e.key === 'Z') {
    e.preventDefault();
    cycleBubbleZoom();
  } else if (e.key === 'f' || e.key === 'F') {
    ui.fullscreenBtn.click();
  }
});

// ===================== ACCOUNTS, PERSONAL LIBRARY & READING PROGRESS SYNC =====================

const USER_DATA_STORAGE_KEY = 'mm_user_data_v1';

const SHELF_LABELS = {
  all: 'كل المكتبة',
  reading: 'أقرؤها الآن',
  plan: 'للقراءة لاحقاً',
  completed: 'مكتملة',
  on_hold: 'متوقفة مؤقتاً',
  favorite: 'المفضلة',
  history: 'سجل القراءة',
};

function createEmptyUserData() {
  return {
    library: {},
    history: [],
    readChapters: {},
    prefs: {
      audioMood: localStorage.getItem('mm_audio_mood') || 'paper_only',
      readingMode: 'classic',
      classicLayout: localStorage.getItem('mm_classic_layout') || 'strip',
    },
    updatedAt: Date.now(),
  };
}

function normalizeUserData(raw) {
  const base = createEmptyUserData();
  if (!raw || typeof raw !== 'object') return base;
  if (raw.library && typeof raw.library === 'object') {
    base.library = { ...raw.library };
  }
  if (Array.isArray(raw.history)) {
    base.history = raw.history.filter((h) => h && h.chapterUrl).slice(0, 120);
  }
  if (raw.readChapters && typeof raw.readChapters === 'object') {
    base.readChapters = { ...raw.readChapters };
  }
  if (raw.prefs && typeof raw.prefs === 'object') {
    base.prefs = { ...base.prefs, ...raw.prefs };
  }
  base.updatedAt = Number(raw.updatedAt) || Date.now();
  return base;
}

function loadLocalUserData() {
  let data = createEmptyUserData();
  try {
    const raw = localStorage.getItem(USER_DATA_STORAGE_KEY);
    if (raw) {
      data = normalizeUserData(JSON.parse(raw));
    }
    // Migrate legacy mm_prog_* keys smoothly so readers never lose previously read chapters
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('mm_prog_')) {
        const url = k.slice('mm_prog_'.length);
        if (url && !data.readChapters[url]) {
          try {
            const p = JSON.parse(localStorage.getItem(k) || '{}');
            data.readChapters[url] = Number(p.ts) || Date.now();
          } catch {
            data.readChapters[url] = Date.now();
          }
        }
      }
    }
  } catch {}
  return data;
}

function mergeUserData(localData, remoteData) {
  const a = normalizeUserData(localData);
  const b = normalizeUserData(remoteData);

  // Merge library keeping newest entry while preserving favorites
  const library = { ...b.library };
  for (const [key, item] of Object.entries(a.library)) {
    const existing = library[key];
    if (!existing) {
      library[key] = item;
    } else {
      const newer = (Number(item.updatedAt) || 0) >= (Number(existing.updatedAt) || 0) ? item : existing;
      const older = newer === item ? existing : item;
      library[key] = {
        ...older,
        ...newer,
        favorite: Boolean(newer.favorite || (newer.favorite === undefined && older.favorite)),
        lastChapterUrl: newer.lastChapterUrl || older.lastChapterUrl || '',
        lastChapterTitle: newer.lastChapterTitle || older.lastChapterTitle || '',
        lastChapterNum: newer.lastChapterNum ?? older.lastChapterNum ?? null,
      };
    }
  }

  // Merge readChapters taking latest read timestamp
  const readChapters = { ...b.readChapters };
  for (const [chUrl, ts] of Object.entries(a.readChapters)) {
    readChapters[chUrl] = Math.max(Number(readChapters[chUrl]) || 0, Number(ts) || Date.now());
  }

  // Merge history deduped by chapterUrl, newest first
  const histMap = new Map();
  for (const entry of [...a.history, ...b.history]) {
    if (!entry?.chapterUrl) continue;
    const prev = histMap.get(entry.chapterUrl);
    if (!prev || (Number(entry.readAt) || 0) > (Number(prev.readAt) || 0)) {
      histMap.set(entry.chapterUrl, entry);
    }
  }
  const history = Array.from(histMap.values())
    .sort((x, y) => (Number(y.readAt) || 0) - (Number(x.readAt) || 0))
    .slice(0, 120);

  return {
    library,
    history,
    readChapters,
    prefs: { ...b.prefs, ...a.prefs },
    updatedAt: Math.max(a.updatedAt, b.updatedAt, Date.now()),
  };
}

const userState = {
  user: null, // { username, displayName, email, avatarUrl, avatarColor, provider }
  providers: { google: false },
  storageMode: 'local',
  activeShelf: 'all',
  authMode: 'login', // 'login' | 'register'
  syncTimer: null,
  syncing: false,
  lastProgressRecordTs: 0,
  data: loadLocalUserData(),
};

function saveLocalUserData() {
  try {
    userState.data.updatedAt = Date.now();
    localStorage.setItem(USER_DATA_STORAGE_KEY, JSON.stringify(userState.data));
  } catch {}
}

function getSeriesLibraryKey(item) {
  if (!item) return '';
  if (item.key) return item.key;
  const src = item.source || 'manga';
  const idPart = String(item.url || item.id || item.title || '').trim().replace(/\/+$/, '');
  return `${src}::${idPart}`;
}

function upsertLibrarySeries(item, patch = {}) {
  const key = getSeriesLibraryKey(item);
  if (!key) return null;
  const now = Date.now();
  const prev = userState.data.library[key] || {};
  const next = {
    key,
    id: item.id || prev.id || item.url || key,
    url: item.url || prev.url || '',
    title: item.title || prev.title || 'مانغا',
    arTitle: item.arTitle || prev.arTitle || '',
    coverUrl: item.coverUrl || prev.coverUrl || '',
    source: item.source || prev.source || 'complete',
    sourceLabel: item.sourceLabel || prev.sourceLabel || SOURCE_LABELS[item.source] || '',
    year: item.year || prev.year || '',
    tags: item.tags || prev.tags || [],
    chapterCount: item.chapterCount || prev.chapterCount || 0,
    minChapter: item.minChapter ?? prev.minChapter ?? null,
    maxChapter: item.maxChapter ?? prev.maxChapter ?? null,
    status: patch.status !== undefined ? patch.status : (prev.status || 'reading'),
    favorite: patch.favorite !== undefined ? Boolean(patch.favorite) : Boolean(prev.favorite),
    lastChapterUrl: patch.lastChapterUrl !== undefined ? patch.lastChapterUrl : (prev.lastChapterUrl || ''),
    lastChapterTitle: patch.lastChapterTitle !== undefined ? patch.lastChapterTitle : (prev.lastChapterTitle || ''),
    lastChapterNum: patch.lastChapterNum !== undefined ? patch.lastChapterNum : (prev.lastChapterNum ?? null),
    addedAt: prev.addedAt || now,
    updatedAt: now,
  };
  userState.data.library[key] = next;
  scheduleUserSync();
  return next;
}

function removeLibrarySeries(key) {
  if (!key || !userState.data.library[key]) return;
  delete userState.data.library[key];
  scheduleUserSync();
  refreshContinueButtons();
}

function extractChapterNumberFromTitle(title = '') {
  const m = String(title || '').match(/(?:الفصل|chapter|ch\.?)\s*(\d+(?:\.\d+)?)/i) || String(title || '').match(/\b(\d+(?:\.\d+)?)\b/);
  return m ? Number(m[1]) : null;
}

function recordChapterProgress({ chapterUrl, chapterTitle, panelIdx = 0, totalPanels = 1, silent = false } = {}) {
  if (!chapterUrl || chapterUrl.startsWith('local://')) return;
  const now = Date.now();
  if (silent && now - userState.lastProgressRecordTs < 1200) {
    return;
  }
  userState.lastProgressRecordTs = now;

  userState.data.readChapters[chapterUrl] = now;

  const seriesItem = state.activeSeriesItem || null;
  const seriesKey = seriesItem ? getSeriesLibraryKey(seriesItem) : '';
  const chNum = extractChapterNumberFromTitle(chapterTitle);

  // Update history (keep one latest entry per chapterUrl, newest first)
  const existingIdx = userState.data.history.findIndex((h) => h.chapterUrl === chapterUrl);
  const existing = existingIdx >= 0 ? userState.data.history[existingIdx] : null;
  const entry = {
    seriesKey: seriesKey || existing?.seriesKey || '',
    title: seriesItem?.arTitle || seriesItem?.title || existing?.title || chapterTitle || 'فصل مانغا',
    rawTitle: seriesItem?.title || existing?.rawTitle || '',
    coverUrl: seriesItem?.coverUrl || existing?.coverUrl || '',
    source: seriesItem?.source || existing?.source || '',
    sourceLabel: seriesItem?.sourceLabel || existing?.sourceLabel || '',
    seriesUrl: seriesItem?.url || existing?.seriesUrl || '',
    seriesId: seriesItem?.id || existing?.seriesId || '',
    chapterUrl,
    chapterTitle: chapterTitle || existing?.chapterTitle || 'فصل مانغا',
    chapterNum: chNum ?? existing?.chapterNum ?? null,
    panelIdx: Math.max(0, Number(panelIdx) || 0),
    totalPanels: Math.max(1, Number(totalPanels) || 1),
    readAt: now,
  };
  if (existingIdx >= 0) {
    userState.data.history.splice(existingIdx, 1);
  }
  userState.data.history.unshift(entry);
  if (userState.data.history.length > 120) {
    userState.data.history.length = 120;
  }

  // If this series is already in the user's library, update its latest chapter & promote 'plan' -> 'reading'
  const matchedKey =
    (seriesKey && userState.data.library[seriesKey] ? seriesKey : '') ||
    Object.keys(userState.data.library).find((k) => {
      const lib = userState.data.library[k];
      return lib.lastChapterUrl === chapterUrl || (entry.seriesKey && k === entry.seriesKey);
    });

  if (matchedKey) {
    const lib = userState.data.library[matchedKey];
    lib.lastChapterUrl = chapterUrl;
    lib.lastChapterTitle = chapterTitle || lib.lastChapterTitle;
    lib.lastChapterNum = chNum ?? lib.lastChapterNum;
    if (lib.status === 'plan') lib.status = 'reading';
    lib.updatedAt = now;
  }

  scheduleUserSync();
  refreshContinueButtons();
}

function updateSyncBadge(textOverride = '') {
  if (!ui.libSyncBadge) return;
  if (textOverride) {
    ui.libSyncBadge.textContent = textOverride;
    ui.libSyncBadge.className = 'badge badge-neutral';
    return;
  }
  if (!userState.user) {
    ui.libSyncBadge.textContent = 'حفظ محلي تلقائي';
    ui.libSyncBadge.className = 'badge badge-neutral';
    return;
  }
  if (userState.storageMode === 'postgres' || userState.storageMode === 'cloud-kv') {
    ui.libSyncBadge.textContent = 'متزامن سحابياً ✓';
    ui.libSyncBadge.className = 'badge badge-synced';
  } else if (userState.storageMode === 'local-disk') {
    ui.libSyncBadge.textContent = 'متزامن مع حسابك ✓';
    ui.libSyncBadge.className = 'badge badge-synced';
  } else {
    ui.libSyncBadge.textContent = 'حساب نشط • حفظ تلقائي ✓';
    ui.libSyncBadge.className = 'badge badge-synced';
  }
}

function renderAvatarInto(el, user) {
  const initial = (user?.displayName || user?.username || 'م').trim().charAt(0).toUpperCase();
  el.innerHTML = '';
  el.style.background = user?.avatarColor || '#e11d48';
  if (user?.avatarUrl) {
    const img = document.createElement('img');
    img.src = user.avatarUrl;
    img.alt = user.displayName || '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      el.innerHTML = '';
      el.textContent = initial;
    });
    el.appendChild(img);
  } else {
    el.textContent = initial;
  }
}

function updateAccountHeaderUi() {
  const isAdmin = Boolean(userState.user?.isAdmin);
  document.getElementById('adminPanelNavBtn')?.classList.toggle('hidden', !isAdmin);
  document.getElementById('libAdminPanelBtn')?.classList.toggle('hidden', !isAdmin);
  if (isAdmin) document.getElementById('maintenanceOverlay')?.classList.add('hidden');
  if (userState.user) {
    const label = userState.user.displayName || userState.user.username;
    renderAvatarInto(ui.accountAvatar, userState.user);
    ui.accountAvatar.classList.remove('hidden');
    ui.accountLabel.textContent = label;
    ui.accountNavBtn?.classList.add('is-signed-in');
    if (ui.accountNavBtn) ui.accountNavBtn.title = label;
  } else {
    ui.accountAvatar.classList.add('hidden');
    ui.accountLabel.textContent = 'تسجيل الدخول';
    ui.accountNavBtn?.classList.remove('is-signed-in');
    if (ui.accountNavBtn) ui.accountNavBtn.title = 'تسجيل الدخول';
  }
}

function scheduleUserSync() {
  saveLocalUserData();
  if (state.activeView === 'library') {
    renderLibraryView();
  }
  if (!userState.user) return;
  clearTimeout(userState.syncTimer);
  updateSyncBadge('جارٍ الحفظ والمزامنة…');
  userState.syncTimer = setTimeout(async () => {
    try {
      userState.syncing = true;
      const res = await fetch('/api/user/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: userState.data }),
      });
      if (res.ok) {
        const out = await res.json();
        if (out.storageMode) userState.storageMode = out.storageMode;
        updateSyncBadge();
      } else if (res.status === 401) {
        userState.user = null;
        updateAccountHeaderUi();
        updateSyncBadge();
      }
    } catch {
      updateSyncBadge('حفظ محلي (غير متصل)');
    } finally {
      userState.syncing = false;
    }
  }, 750);
}

function findResumeChapterForSeries(item) {
  const key = getSeriesLibraryKey(item);
  const libEntry = userState.data.library[key];
  if (libEntry?.lastChapterUrl) {
    return {
      url: libEntry.lastChapterUrl,
      title: libEntry.lastChapterTitle || (libEntry.lastChapterNum != null ? `الفصل ${libEntry.lastChapterNum}` : 'آخر فصل'),
    };
  }
  const histMatch = userState.data.history.find((h) => h.seriesKey === key);
  if (histMatch?.chapterUrl) {
    return {
      url: histMatch.chapterUrl,
      title: histMatch.chapterTitle || 'آخر فصل',
    };
  }
  // Also scan loaded chapters against readChapters map to find latest read chapter
  if (mdCatalog.currentChapters?.length) {
    let bestCh = null;
    let bestTs = 0;
    for (const ch of mdCatalog.currentChapters) {
      const ts = Number(userState.data.readChapters[ch.url]) || 0;
      if (ts > bestTs) {
        bestTs = ts;
        bestCh = ch;
      }
    }
    if (bestCh?.url) {
      return { url: bestCh.url, title: bestCh.title || 'آخر فصل' };
    }
  }
  return null;
}

function syncSeriesLibraryControls(item) {
  if (!item || !ui.mdLibStatusSelect || !ui.mdFavBtn) return;
  const key = getSeriesLibraryKey(item);
  const entry = userState.data.library[key];

  ui.mdLibStatusSelect.value = entry?.status || '';
  const isFav = Boolean(entry?.favorite);
  setBtnIco(ui.mdFavBtn, isFav ? 'heart-fill' : 'heart', '', 'ico ico-lg');
  ui.mdFavBtn.setAttribute('aria-label', isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة');
  ui.mdFavBtn.classList.toggle('btn-fav-active', isFav);

  const listValEl = document.getElementById('seriesMetricListVal');
  const listSubEl = document.getElementById('seriesMetricListSub');
  if (listValEl && listSubEl) {
    if (entry?.status && SHELF_LABELS[entry.status]) {
      listValEl.textContent = 'قائمتي';
      listSubEl.textContent = SHELF_LABELS[entry.status];
    } else {
      listValEl.textContent = 'قائمتي';
      listSubEl.textContent = 'أضف للمكتبة';
    }
  }

  const resumeCh = findResumeChapterForSeries(item);
  if (resumeCh?.url) {
    const shortResumeTitle = String(resumeCh.title || 'آخر فصل').split(/\s[—–-]\s/)[0].trim().slice(0, 22);
    setBtnIco(ui.mdResumeSeriesBtn, 'play-fill', `متابعة: ${shortResumeTitle}`, 'ico ico-sm');
    ui.mdResumeSeriesBtn.dataset.resumeUrl = resumeCh.url;
    ui.mdResumeSeriesBtn.classList.remove('hidden');
  } else {
    ui.mdResumeSeriesBtn.classList.add('hidden');
    delete ui.mdResumeSeriesBtn.dataset.resumeUrl;
  }
}

function renderLibraryView() {
  const libList = Object.values(userState.data.library || {});
  const readCount = Object.keys(userState.data.readChapters || {}).length;
  const readingCount = libList.filter((i) => i.status === 'reading').length;
  const favCount = libList.filter((i) => i.favorite).length;

  // Profile header
  const linkGoogleBtn = document.getElementById('libLinkGoogleBtn');
  const unlinkGoogleBtn = document.getElementById('libUnlinkGoogleBtn');
  if (userState.user) {
    const name = userState.user.displayName || userState.user.username;
    renderAvatarInto(ui.libProfileAvatar, userState.user);
    ui.libProfileName.textContent = name;
    const isNativeGoogle = userState.user.provider === 'google';
    const isLinkedGoogle = !isNativeGoogle && Boolean(userState.user.googleLinked);
    const handleText = isNativeGoogle
      ? (userState.user.email ? `حساب Google (${userState.user.email})` : 'حساب Google')
      : isLinkedGoogle
        ? `@${userState.user.username} • مرتبط بـ Google${userState.user.email ? ` (${userState.user.email})` : ''}`
        : `@${userState.user.username}`;
    ui.libProfileSub.textContent = `${handleText} • يتم حفظ مكتبتك وتقدمك في القراءة تلقائياً.`;
    ui.libAuthBtn.classList.add('hidden');
    ui.libLogoutBtn.classList.remove('hidden');
    if (linkGoogleBtn) {
      linkGoogleBtn.classList.toggle('hidden', isNativeGoogle || isLinkedGoogle || !userState.providers?.google);
    }
    if (unlinkGoogleBtn) {
      unlinkGoogleBtn.classList.toggle('hidden', !isLinkedGoogle || userState.user.hasPassword === false);
    }
  } else {
    ui.libProfileAvatar.innerHTML = '';
    ui.libProfileAvatar.textContent = 'م';
    ui.libProfileAvatar.style.background = '#e11d48';
    ui.libProfileName.textContent = 'قارئ زائر';
    ui.libProfileSub.textContent = 'مكتبتك وسجل قراءتك محفوظان تلقائياً على هذا الجهاز — سجّل حساباً (بـ Google أو اسم مستخدم) لحفظها ومزامنتها.';
    ui.libAuthBtn.classList.remove('hidden');
    ui.libLogoutBtn.classList.add('hidden');
    linkGoogleBtn?.classList.add('hidden');
    unlinkGoogleBtn?.classList.add('hidden');
  }
  updateSyncBadge();

  ui.statLibraryCount.textContent = numFmt.format(libList.length);
  ui.statReadCount.textContent = numFmt.format(readCount);
  ui.statReadingCount.textContent = numFmt.format(readingCount);
  ui.statFavCount.textContent = numFmt.format(favCount);
  const { streakDays, readingHours } = computeReaderStats();
  if (ui.statStreakDays) ui.statStreakDays.textContent = numFmt.format(streakDays);
  if (ui.statReadingHours) ui.statReadingHours.textContent = readingHours;

  // Continue Reading horizontal strip (deduped by seriesKey or chapterUrl, top 10)
  const seenSeries = new Set();
  const continueItems = [];
  for (const h of userState.data.history || []) {
    const dedupeKey = h.seriesKey || h.chapterUrl;
    if (seenSeries.has(dedupeKey)) continue;
    seenSeries.add(dedupeKey);
    continueItems.push(h);
    if (continueItems.length >= 10) break;
  }

  ui.libContinueSection.classList.toggle('hidden', continueItems.length === 0);
  ui.libContinueStrip.innerHTML = '';
  if (continueItems.length > 0) {
    const frag = document.createDocumentFragment();
    for (const h of continueItems) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'lib-continue-card';
      const pct = Math.min(100, Math.max(8, Math.round(((h.panelIdx + 1) / Math.max(1, h.totalPanels)) * 100)));

      if (h.coverUrl) {
        const img = document.createElement('img');
        img.className = 'lib-continue-thumb';
        img.src = h.coverUrl;
        img.alt = h.title || '';
        img.loading = 'lazy';
        card.appendChild(img);
      } else {
        const ph = document.createElement('div');
        ph.className = 'lib-continue-thumb';
        ph.style.display = 'grid';
        ph.style.placeItems = 'center';
        ph.style.fontWeight = '900';
        ph.style.color = 'var(--text-3)';
        ph.appendChild(mkIco('book-open', 'ico'));
        card.appendChild(ph);
      }

      const info = document.createElement('div');
      info.className = 'lib-continue-info';
      const titleEl = document.createElement('strong');
      titleEl.textContent = h.title || h.chapterTitle;
      const chEl = document.createElement('span');
      chEl.textContent = h.chapterTitle || 'متابعة القراءة';
      const bar = document.createElement('div');
      bar.className = 'lib-progress-bar';
      const fill = document.createElement('i');
      fill.style.width = `${pct}%`;
      bar.appendChild(fill);
      info.append(titleEl, chEl, bar);
      card.appendChild(info);

      card.addEventListener('click', () => {
        const libRef = h.seriesKey ? userState.data.library[h.seriesKey] : null;
        loadChapterFromUrl(h.chapterUrl, {
          seriesChapters: null,
          seriesItem: libRef || (h.seriesUrl || h.seriesId ? {
            key: h.seriesKey,
            id: h.seriesId,
            url: h.seriesUrl,
            title: h.rawTitle || h.title,
            arTitle: h.title,
            coverUrl: h.coverUrl,
            source: h.source,
            sourceLabel: h.sourceLabel,
          } : null),
        });
      });
      frag.appendChild(card);
    }
    ui.libContinueStrip.appendChild(frag);
  }

  // Shelf tabs active state
  ui.libShelfTabs.querySelectorAll('.md-tab').forEach((t) => {
    const active = t.dataset.shelf === userState.activeShelf;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  // Render Grid for active shelf
  ui.libGrid.innerHTML = '';
  const shelf = userState.activeShelf;

  if (shelf === 'history') {
    const hist = userState.data.history || [];
    if (!hist.length) {
      renderLibraryEmptyState('سجل القراءة فارغ حتى الآن — ابدأ بقراءة أي فصل ليظهر هنا تلقائياً.');
      return;
    }
    const frag = document.createDocumentFragment();
    for (const h of hist) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'md-card';

      const coverWrap = document.createElement('div');
      coverWrap.className = h.coverUrl ? 'md-cover-wrap' : 'md-cover-wrap no-img';
      if (h.coverUrl) {
        const img = document.createElement('img');
        img.src = h.coverUrl;
        img.alt = h.title || '';
        img.loading = 'lazy';
        img.addEventListener('error', () => coverWrap.classList.add('no-img'));
        coverWrap.appendChild(img);
      }
      const fb = document.createElement('div');
      fb.className = 'md-cover-fallback';
      fb.textContent = h.title || h.chapterTitle;
      coverWrap.appendChild(fb);

      if (h.sourceLabel || SOURCE_LABELS[h.source]) {
        const b = document.createElement('span');
        b.className = 'md-card-badge';
        b.textContent = h.sourceLabel || SOURCE_LABELS[h.source];
        coverWrap.appendChild(b);
      }
      const chBadge = document.createElement('span');
      chBadge.className = 'md-card-ch-badge';
      chBadge.textContent = h.chapterNum != null ? `ف ${h.chapterNum}` : 'متابعة';
      coverWrap.appendChild(chBadge);

      const body = document.createElement('div');
      body.className = 'md-card-body';
      const titleEl = document.createElement('div');
      titleEl.className = 'md-card-title';
      titleEl.textContent = h.title || h.chapterTitle;
      const metaEl = document.createElement('div');
      metaEl.className = 'md-card-meta';
      metaEl.textContent = h.chapterTitle;
      body.append(titleEl, metaEl);
      card.append(coverWrap, body);

      card.addEventListener('click', () => loadChapterFromUrl(h.chapterUrl));
      frag.appendChild(card);
    }
    ui.libGrid.appendChild(frag);
    return;
  }

  let items = [...libList].sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  if (shelf === 'updates') {
    items = items
      .filter((i) => Number(libraryUpdatesMap[i.key]?.unreadCount) > 0)
      .sort((a, b) => (Number(libraryUpdatesMap[b.key]?.unreadCount) || 0) - (Number(libraryUpdatesMap[a.key]?.unreadCount) || 0));
    if (!items.length) {
      ui.libGrid.innerHTML = '';
      const empty = document.createElement('div');
      empty.className = 'md-empty-state';
      const p = document.createElement('p');
      p.textContent = 'لا توجد فصول جديدة مكتشفة لأعمال مكتبتك حالياً — اضغط لفحص آخر الإصدارات.';
      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'btn btn-primary';
      setBtnIco(checkBtn, 'bell', 'فحص التحديثات الآن');
      checkBtn.addEventListener('click', () => checkLibraryUpdates({ silent: false }));
      empty.append(p, checkBtn);
      ui.libGrid.appendChild(empty);
      return;
    }
  } else if (shelf === 'favorite') {
    items = items.filter((i) => i.favorite);
  } else if (shelf !== 'all') {
    items = items.filter((i) => i.status === shelf);
  }

  if (!items.length) {
    renderLibraryEmptyState(
      shelf === 'all'
        ? 'مكتبتك فارغة حالياً — افتح أي مانغا من القائمة واختر «+ أضف لمكتبتي» أو «♡ مفضلة».'
        : `لا توجد مانغا في رف «${SHELF_LABELS[shelf] || shelf}» حتى الآن.`
    );
    return;
  }

  const frag = document.createDocumentFragment();
  for (const entry of items) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'md-card';

    const displayTitle = entry.arTitle ? `${entry.arTitle} (${entry.title})` : entry.title;
    const coverWrap = document.createElement('div');
    coverWrap.className = entry.coverUrl ? 'md-cover-wrap' : 'md-cover-wrap no-img';
    if (entry.coverUrl) {
      const img = document.createElement('img');
      img.src = entry.coverUrl;
      img.alt = displayTitle;
      img.loading = 'lazy';
      img.addEventListener('error', () => coverWrap.classList.add('no-img'));
      coverWrap.appendChild(img);
    }
    const fb = document.createElement('div');
    fb.className = 'md-cover-fallback';
    fb.textContent = entry.arTitle || entry.title;
    coverWrap.appendChild(fb);

    const statusBadge = document.createElement('span');
    statusBadge.className = entry.status === 'completed' ? 'md-card-badge merged' : 'md-card-badge';
    if (entry.favorite) {
      setBtnIco(statusBadge, 'heart-fill', SHELF_LABELS[entry.status] || 'مكتبتي', 'ico ico-xs');
    } else {
      statusBadge.textContent = SHELF_LABELS[entry.status] || 'مكتبتي';
    }
    coverWrap.appendChild(statusBadge);

    const upd = libraryUpdatesMap[entry.key];
    if (upd && upd.unreadCount > 0) {
      const updBadge = document.createElement('span');
      updBadge.className = 'lib-update-badge';
      updBadge.textContent = `+${numFmt.format(upd.unreadCount)} جديد`;
      coverWrap.appendChild(updBadge);
    }

    if (entry.lastChapterNum != null || entry.chapterCount > 0) {
      const chBadge = document.createElement('span');
      chBadge.className = 'md-card-ch-badge';
      chBadge.textContent =
        entry.lastChapterNum != null
          ? `وصلت ف ${entry.lastChapterNum}`
          : `${numFmt.format(entry.chapterCount)} فصل`;
      coverWrap.appendChild(chBadge);
    }

    const body = document.createElement('div');
    body.className = 'md-card-body';
    const titleEl = document.createElement('div');
    titleEl.className = 'md-card-title';
    titleEl.textContent = displayTitle;
    const metaEl = document.createElement('div');
    metaEl.className = 'md-card-meta';
    metaEl.textContent = entry.lastChapterTitle || entry.sourceLabel || SOURCE_LABELS[entry.source] || 'عربي';
    body.append(titleEl, metaEl);
    card.append(coverWrap, body);

    card.addEventListener('click', () => {
      setActiveView('home');
      openCatalogChapters(entry);
    });
    frag.appendChild(card);
  }
  ui.libGrid.appendChild(frag);
}

function renderLibraryEmptyState(message) {
  const box = document.createElement('div');
  box.className = 'md-empty-state';
  const p = document.createElement('p');
  p.textContent = message;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-primary';
  btn.textContent = 'تصفح قائمة المانغا';
  btn.addEventListener('click', () => setActiveView('home'));
  box.append(p, btn);
  ui.libGrid.appendChild(box);
}

function setAuthModalMode(mode) {
  userState.authMode = mode === 'register' ? 'register' : 'login';
  const isReg = userState.authMode === 'register';
  ui.authTabLogin.classList.toggle('active', !isReg);
  ui.authTabRegister.classList.toggle('active', isReg);
  ui.authModalTitle.textContent = isReg ? 'إنشاء حساب مجاني في مانغا موشن' : 'تسجيل الدخول إلى مانغا موشن';
  ui.authDisplayNameField.classList.toggle('hidden', !isReg);
  ui.authPasswordInput.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
  ui.authSubmitBtn.textContent = isReg ? 'إنشاء الحساب وحفظ مكتبتي' : 'تسجيل الدخول';
  ui.authErrorText.classList.add('hidden');
  ui.authErrorText.textContent = '';
}

function openAuthModal(mode = 'login') {
  setAuthModalMode(mode);
  ui.authModal.classList.remove('hidden');
  setTimeout(() => ui.authUsernameInput.focus(), 40);
}

async function bootstrapAuthSession() {
  updateAccountHeaderUi();
  const params = new URLSearchParams(window.location.search);
  const authOutcome = params.get('auth');
  const authErr = params.get('auth_err');
  if (authOutcome || authErr) {
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('auth');
      cleanUrl.searchParams.delete('auth_err');
      window.history.replaceState({}, '', cleanUrl.pathname + (cleanUrl.search || ''));
    } catch {}
  }

  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) return;
    const out = await res.json();
    if (out.storageMode) userState.storageMode = out.storageMode;
    if (out.providers) userState.providers = out.providers;
    if (out.authenticated && out.user) {
      userState.user = {
        username: out.user.username,
        displayName: out.user.displayName,
        email: out.user.email || '',
        avatarUrl: out.user.avatarUrl || '',
        avatarColor: out.user.avatarColor,
        provider: out.user.provider || 'local',
        googleLinked: Boolean(out.user.googleLinked),
        hasPassword: Boolean(out.user.hasPassword),
        isAdmin: Boolean(out.user.isAdmin),
        muted: Boolean(out.user.muted),
      };
      if (out.user.data) {
        userState.data = mergeUserData(userState.data, out.user.data);
        saveLocalUserData();
        if (userState.data.prefs?.theme) {
          applyTheme(userState.data.prefs.theme, { sync: false });
        }
      }
      updateAccountHeaderUi();
      updateSyncBadge();
      refreshContinueButtons();
      if (state.activeView === 'library') renderLibraryView();
      if (mdCatalog.selectedItem) syncSeriesLibraryControls(mdCatalog.selectedItem);
      if (authOutcome === 'google_ok') {
        scheduleUserSync();
        showToast(`أهلاً بك ${userState.user.displayName}! تم تسجيل الدخول بحساب Google ✓`);
      } else if (authOutcome === 'google_linked') {
        scheduleUserSync();
        showToast('تم ربط حسابك بحساب Google بنجاح دون فقدان مكتبتك! يمكنك الآن الدخول بأي منهما ✓');
      }
    }
  } catch {}

  if (authErr === 'google_not_configured') {
    showToast('تسجيل الدخول عبر Google يحتاج إضافة GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في إعدادات البيئة', true);
  } else if (authErr === 'cancelled') {
    showToast('تم إلغاء عملية Google');
  } else if (authErr === 'google_already_linked') {
    showToast('حساب Google هذا مرتبط بالفعل بحساب آخر على المنصة', true);
  } else if (authErr === 'already_linked') {
    showToast('حسابك مرتبط بالفعل بحساب Google ✓');
  } else if (authErr === 'google_email_unverified') {
    showToast('حساب Google المختار لا يحتوي على بريد إلكتروني موثّق', true);
  } else if (authErr === 'link_login_required' || authErr === 'link_session_mismatch') {
    showToast('انتهت جلسة الربط — يرجى المحاولة مرة أخرى من صفحة مكتبتي', true);
  } else if (authErr) {
    showToast('تعذر إكمال العملية عبر Google — جرّب مرة أخرى', true);
  }
}

// Account, Library & Series Status Event Bindings
ui.authGoogleBtn.addEventListener('click', () => {
  if (!userState.providers?.google) {
    ui.authErrorText.textContent =
      'لتفعيل زر Google على موقعك، أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في إعدادات Vercel (Environment Variables). يمكنك التسجيل باسم المستخدم الآن فوراً!';
    ui.authErrorText.classList.remove('hidden');
    return;
  }
  saveLocalUserData();
  window.location.href = '/api/auth/google';
});
ui.libraryNavBtn.addEventListener('click', () => setActiveView('library'));
ui.accountNavBtn.addEventListener('click', () => {
  if (userState.user) setActiveView('library');
  else openAuthModal('login');
});
ui.libAuthBtn.addEventListener('click', () => openAuthModal('login'));
ui.closeAuthModalBtn.addEventListener('click', () => ui.authModal.classList.add('hidden'));
ui.authModal.addEventListener('click', (e) => {
  if (e.target === ui.authModal) ui.authModal.classList.add('hidden');
});
ui.authTabLogin.addEventListener('click', () => setAuthModalMode('login'));
ui.authTabRegister.addEventListener('click', () => setAuthModalMode('register'));

ui.authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = ui.authUsernameInput.value.trim();
  const displayName = ui.authDisplayNameInput.value.trim();
  const password = ui.authPasswordInput.value;
  if (!username || !password) return;

  ui.authErrorText.classList.add('hidden');
  ui.authSubmitBtn.disabled = true;
  const isReg = userState.authMode === 'register';
  const endpoint = isReg ? '/api/auth/register' : '/api/auth/login';

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        displayName: isReg ? displayName : undefined,
        password,
        initialData: isReg ? userState.data : undefined,
      }),
    });
    const out = await res.json();
    if (!res.ok) {
      throw new Error(out.error || 'تعذر إتمام العملية');
    }
    userState.user = {
      username: out.user.username,
      displayName: out.user.displayName,
      email: out.user.email || '',
      avatarUrl: out.user.avatarUrl || '',
      avatarColor: out.user.avatarColor,
      provider: out.user.provider || 'local',
      googleLinked: Boolean(out.user.googleLinked),
      hasPassword: Boolean(out.user.hasPassword),
      isAdmin: Boolean(out.user.isAdmin),
      muted: Boolean(out.user.muted),
    };
    if (out.user.storageMode) userState.storageMode = out.user.storageMode;
    userState.data = mergeUserData(userState.data, out.user.data);
    saveLocalUserData();

    ui.authPasswordInput.value = '';
    ui.authModal.classList.add('hidden');
    updateAccountHeaderUi();
    updateSyncBadge();
    if (state.activeView === 'library') renderLibraryView();
    if (mdCatalog.selectedItem) syncSeriesLibraryControls(mdCatalog.selectedItem);

    // Push merged local data into cloud/account immediately after sign-in
    scheduleUserSync();
    showToast(isReg ? `أهلاً بك ${userState.user.displayName}! تم حفظ مكتبتك في حسابك ✓` : `أهلاً بعودتك ${userState.user.displayName}! ✓`);
  } catch (err) {
    ui.authErrorText.textContent = err.message;
    ui.authErrorText.classList.remove('hidden');
  } finally {
    ui.authSubmitBtn.disabled = false;
  }
});

ui.libLogoutBtn.addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch {}
  userState.user = null;
  updateAccountHeaderUi();
  renderLibraryView();
  showToast('تم تسجيل الخروج بنجاح');
});

document.getElementById('libLinkGoogleBtn')?.addEventListener('click', () => {
  if (!userState.user) {
    openAuthModal('login');
    return;
  }
  if (!userState.providers?.google) {
    showToast('ربط Google غير مفعّل حالياً على الخادم', true);
    return;
  }
  saveLocalUserData();
  window.location.href = '/api/auth/google?mode=link';
});

document.getElementById('libUnlinkGoogleBtn')?.addEventListener('click', async (e) => {
  if (!userState.user) return;
  const ok = window.confirm('هل تريد فك ربط حساب Google؟ ستبقى مكتبتك وحسابك المحلي وكلمة مرورك كما هي تماماً.');
  if (!ok) return;
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const res = await fetch('/api/auth/google/unlink', { method: 'POST' });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'تعذر فك ربط Google');
    if (out.user) {
      userState.user = {
        ...userState.user,
        email: out.user.email || '',
        avatarUrl: out.user.avatarUrl || '',
        googleLinked: Boolean(out.user.googleLinked),
        hasPassword: Boolean(out.user.hasPassword),
      };
    }
    updateAccountHeaderUi();
    renderLibraryView();
    showToast('تم فك ربط Google مع الإبقاء على حسابك المحلي ومكتبتك ✓');
  } catch (err) {
    showToast(err.message || 'تعذر فك ربط Google', true);
  } finally {
    btn.disabled = false;
  }
});

ui.libShelfTabs.addEventListener('click', (e) => {
  const tab = e.target.closest('.md-tab');
  if (!tab?.dataset.shelf) return;
  userState.activeShelf = tab.dataset.shelf;
  renderLibraryView();
});

ui.mdLibStatusSelect.addEventListener('change', (e) => {
  const item = mdCatalog.selectedItem;
  if (!item) return;
  const val = e.target.value;
  const key = getSeriesLibraryKey(item);
  if (val === '__remove') {
    removeLibrarySeries(key);
    syncSeriesLibraryControls(item);
    showToast('تمت الإزالة من مكتبتك');
    return;
  }
  if (!val) return;
  upsertLibrarySeries(item, { status: val });
  syncSeriesLibraryControls(item);
  showToast(`تم الحفظ في «${SHELF_LABELS[val] || val}» ✓`);
});

ui.mdFavBtn.addEventListener('click', () => {
  const item = mdCatalog.selectedItem;
  if (!item) return;
  const key = getSeriesLibraryKey(item);
  const existing = userState.data.library[key];
  const nextFav = !existing?.favorite;
  upsertLibrarySeries(item, {
    status: existing?.status || 'reading',
    favorite: nextFav,
  });
  syncSeriesLibraryControls(item);
  showToast(nextFav ? 'تمت الإضافة إلى المفضلة' : 'تمت الإزالة من المفضلة');
});

ui.mdResumeSeriesBtn.addEventListener('click', () => {
  const resumeUrl = ui.mdResumeSeriesBtn.dataset.resumeUrl;
  if (!resumeUrl) return;
  loadChapterFromUrl(resumeUrl, {
    continueSession: false,
    seriesChapters: mdCatalog.currentChapters.length > 1 ? mdCatalog.currentChapters : null,
    seriesItem: mdCatalog.selectedItem,
  });
});

ui.libExportBtn.addEventListener('click', () => {
  const payload = {
    app: 'MangaMotion Studio',
    version: 1,
    exportedAt: new Date().toISOString(),
    username: userState.user?.username || 'guest',
    data: userState.data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `mangamotion-library-${dateStr}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 6000);
  showToast('تم تحميل نسخة احتياطية من مكتبتك وتقدمك ✓');
});

ui.libImportInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const incoming = parsed?.data || parsed;
    if (!incoming || (typeof incoming.library !== 'object' && !Array.isArray(incoming.history))) {
      throw new Error('ملف النسخة الاحتياطية غير صالح');
    }
    userState.data = mergeUserData(userState.data, incoming);
    scheduleUserSync();
    renderLibraryView();
    showToast('تم استيراد ودمج مكتبتك وتقدمك بنجاح ✓');
  } catch (err) {
    showToast(err.message || 'تعذر قراءة ملف النسخة الاحتياطية', true);
  }
});

// ==================== PHASE 1: THEME SWITCHER, HERO SPOTLIGHT CAROUSEL & SMART PICKER ====================

const THEME_META = {
  dark: { icon: 'moon', label: 'داكن', color: '#0d0e12' },
  amoled: { icon: 'contrast', label: 'AMOLED', color: '#000000' },
  sepia: { icon: 'book-open', label: 'ورقي', color: '#1a140f' },
  light: { icon: 'sun', label: 'نهاري', color: '#faf9f7' },
};

function applyTheme(rawTheme, { sync = true } = {}) {
  const theme = THEME_META[rawTheme] ? rawTheme : 'dark';
  const meta = THEME_META[theme];
  document.documentElement.classList.add('theme-switching');
  document.documentElement.dataset.theme = theme;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.documentElement.classList.remove('theme-switching');
    });
  });
  try {
    localStorage.setItem('mm_theme', theme);
  } catch {}
  const themeMetaEl = document.querySelector('meta[name="theme-color"]');
  if (themeMetaEl) themeMetaEl.setAttribute('content', meta.color);
  if (ui.themeToggleIcon) setBtnIco(ui.themeToggleIcon, meta.icon);
  if (ui.themeToggleLabel) ui.themeToggleLabel.textContent = meta.label;
  ui.themeMenu?.querySelectorAll('.theme-option').forEach((opt) => {
    const active = opt.dataset.themeVal === theme;
    opt.classList.toggle('active', active);
    opt.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  if (sync) {
    userState.data.prefs = { ...(userState.data.prefs || {}), theme };
    scheduleUserSync();
  }
}

function closeThemeMenu() {
  ui.themeMenu?.classList.add('hidden');
  document.getElementById('themeMenuBackdrop')?.classList.add('hidden');
  ui.themeToggleBtn?.setAttribute('aria-expanded', 'false');
}

function positionThemeMenu() {
  if (!ui.themeMenu || !ui.themeToggleBtn) return;
  if (window.innerWidth <= 768) {
    // Mobile: CSS handles native bottom-sheet layout (left/right/bottom fixed)
    ui.themeMenu.style.top = '';
    ui.themeMenu.style.left = '';
    ui.themeMenu.style.right = '';
    return;
  }
  const rect = ui.themeToggleBtn.getBoundingClientRect();
  const menuW = Math.max(210, ui.themeMenu.offsetWidth || 216);
  const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - menuW - 12));
  const top = Math.min(rect.bottom + 8, window.innerHeight - 240);
  ui.themeMenu.style.left = `${Math.round(clampedLeft)}px`;
  ui.themeMenu.style.right = 'auto';
  ui.themeMenu.style.top = `${Math.round(Math.max(12, top))}px`;
}

ui.themeToggleBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = !ui.themeMenu.classList.contains('hidden');
  if (isOpen) {
    closeThemeMenu();
  } else {
    ui.themeMenu.classList.remove('hidden');
    if (window.innerWidth <= 768) {
      document.getElementById('themeMenuBackdrop')?.classList.remove('hidden');
    }
    positionThemeMenu();
    ui.themeToggleBtn.setAttribute('aria-expanded', 'true');
  }
});

document.getElementById('closeThemeMenuBtn')?.addEventListener('click', closeThemeMenu);
document.getElementById('themeMenuBackdrop')?.addEventListener('click', closeThemeMenu);
window.addEventListener('resize', () => {
  if (ui.themeMenu && !ui.themeMenu.classList.contains('hidden')) positionThemeMenu();
});

ui.themeMenu?.addEventListener('click', (e) => {
  const opt = e.target.closest('.theme-option');
  if (!opt?.dataset.themeVal) return;
  applyTheme(opt.dataset.themeVal, { sync: true });
  closeThemeMenu();
});

document.addEventListener('click', (e) => {
  if (!ui.themeMenu || ui.themeMenu.classList.contains('hidden')) return;
  if (!e.target.closest('.theme-switcher-wrap') && !e.target.closest('#themeMenu')) closeThemeMenu();
});

// Initialize saved theme UI state
{
  let initTheme = document.documentElement.dataset.theme || '';
  if (!THEME_META[initTheme]) {
    try {
      initTheme = localStorage.getItem('mm_theme') || userState.data.prefs?.theme || 'dark';
    } catch {
      initTheme = 'dark';
    }
  }
  applyTheme(initTheme, { sync: false });
}

// Editorial Hero Spotlight Carousel
const heroState = {
  items: [],
  idx: 0,
  timer: null,
  pointerHover: false,
  focusInside: false,
  opening: false,
};

function isHeroPaused() {
  return heroState.pointerHover || heroState.focusInside;
}

function isSafeImageSrc(u) {
  const s = String(u || '').trim();
  return (s.startsWith('/api/proxy?') || /^https:\/\//i.test(s)) && !/[\r\n\\]/.test(s);
}

function syncHeroVisibility() {
  const isSeriesOpen =
    state.activeView === 'home' &&
    Boolean(ui.mdChaptersView && !ui.mdChaptersView.classList.contains('hidden'));
  document.body.classList.toggle('series-detail-open', isSeriesOpen);
  if (typeof syncFilterToggleBadge === 'function') syncFilterToggleBadge();
  if (!ui.heroSpotlight) return;
  const onDefaultComplete =
    mdCatalog.source === 'complete' &&
    !ui.mdSearchInput.value.trim() &&
    !mdCatalog.tag &&
    !mdCatalog.format &&
    !mdCatalog.status &&
    (ui.mdSortSelect.value || 'popular') === 'popular' &&
    !isSeriesOpen;
  const shouldShow = onDefaultComplete && heroState.items.length > 0;
  ui.heroSpotlight.classList.toggle('hidden', !shouldShow);
  ui.heroStageGrid?.classList.toggle('hidden', !shouldShow);
  if (shouldShow) startHeroAutoplay();
  else stopHeroAutoplay();
  refreshContinueButtons();
  syncWeeklyPickVisibility(onDefaultComplete);
}

function stopHeroAutoplay() {
  if (heroState.timer) {
    clearInterval(heroState.timer);
    heroState.timer = null;
  }
}

function startHeroAutoplay() {
  stopHeroAutoplay();
  if (heroState.items.length < 2 || isHeroPaused()) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  heroState.timer = setInterval(() => {
    if (document.hidden || isHeroPaused() || ui.heroSpotlight?.classList.contains('hidden')) return;
    renderHeroSlide((heroState.idx + 1) % heroState.items.length);
  }, 6500);
}

function renderHeroSlide(index) {
  if (!heroState.items.length || !ui.heroSpotlight) return;
  heroState.idx = ((index % heroState.items.length) + heroState.items.length) % heroState.items.length;
  const item = heroState.items[heroState.idx];

  const bgSrc = isSafeImageSrc(item.bannerUrl) ? item.bannerUrl : (isSafeImageSrc(item.coverUrl) ? item.coverUrl : '');
  ui.heroBackdrop.style.backgroundImage = bgSrc ? `url("${bgSrc.replace(/"/g, '%22')}")` : 'none';
  if (isSafeImageSrc(item.coverUrl)) {
    ui.heroPoster.src = item.coverUrl;
    ui.heroPoster.alt = item.arTitle || item.title;
    ui.heroPoster.classList.remove('hidden');
  } else {
    ui.heroPoster.classList.add('hidden');
  }

  ui.heroBadges.innerHTML = '';
  const mkPill = (text, extraCls = '') => {
    const span = document.createElement('span');
    span.className = `hero-pill${extraCls ? ` ${extraCls}` : ''}`;
    span.textContent = text;
    return span;
  };
  ui.heroBadges.appendChild(mkPill('مختار للقراءة', 'accent'));
  if (item.sourceLabel || SOURCE_LABELS[item.source]) {
    ui.heroBadges.appendChild(mkPill(item.sourceLabel || SOURCE_LABELS[item.source]));
  }
  if (item.format) {
    ui.heroBadges.appendChild(mkPill(item.format === 'manhwa' ? 'مانهوا / مانها' : 'مانغا يابانية'));
  }
  if (item.status && MD_STATUS_AR[item.status]) {
    ui.heroBadges.appendChild(mkPill(MD_STATUS_AR[item.status]));
  }
  if (item.year) {
    const cleanYear = String(item.year).replace(/⭐/g, '').trim();
    if (cleanYear) ui.heroBadges.appendChild(mkPill(cleanYear, String(item.year).includes('⭐') ? 'rating' : ''));
  }
  if (item.chapterCount > 0) {
    const chLabel = item.minChapter != null && item.maxChapter
      ? `ف ${item.minChapter} ← ${numFmt.format(item.maxChapter)}`
      : `${numFmt.format(item.chapterCount)} فصل`;
    ui.heroBadges.appendChild(mkPill(chLabel));
  }

  ui.heroTitle.textContent = item.arTitle || item.title;
  ui.heroSubtitle.textContent = item.arTitle && item.title && item.arTitle !== item.title ? item.title : '';
  ui.heroSubtitle.classList.toggle('hidden', !ui.heroSubtitle.textContent);
  ui.heroDesc.textContent = item.description || 'عمل عربي مفحوص وكامل من الفصل الأول — اقرأه بدون إعلانات بالوضع السينمائي أو العادي.';

  ui.heroGenres.innerHTML = '';
  for (const tag of (item.tags || []).slice(0, 4)) {
    const g = document.createElement('span');
    g.className = 'hero-genre-tag';
    g.textContent = tag;
    ui.heroGenres.appendChild(g);
  }

  ui.heroCounter.textContent = `${heroState.idx + 1} / ${heroState.items.length}`;
  ui.heroDots.querySelectorAll('.hero-dot').forEach((dot, i) => {
    const active = i === heroState.idx;
    dot.classList.toggle('active', active);
    dot.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function setHeroItems(list) {
  if (!Array.isArray(list) || !list.length) return;
  mdCatalog.featured = list;
  heroState.items = list;
  ui.heroDots.innerHTML = '';
  list.forEach((it, i) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.role = 'tab';
    dot.className = i === 0 ? 'hero-dot active' : 'hero-dot';
    dot.setAttribute('aria-label', `عرض ${it.arTitle || it.title}`);
    dot.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
    dot.addEventListener('click', () => {
      renderHeroSlide(i);
      startHeroAutoplay();
    });
    ui.heroDots.appendChild(dot);
  });
  renderHeroSlide(0);
  syncHeroVisibility();
}

ui.heroPrevBtn?.addEventListener('click', () => {
  renderHeroSlide(heroState.idx - 1);
  startHeroAutoplay();
});
ui.heroNextBtn?.addEventListener('click', () => {
  renderHeroSlide(heroState.idx + 1);
  startHeroAutoplay();
});
ui.heroSpotlight?.addEventListener('pointerenter', (e) => {
  if (e.pointerType === 'touch') return;
  heroState.pointerHover = true;
  stopHeroAutoplay();
});
ui.heroSpotlight?.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'touch') return;
  heroState.pointerHover = false;
  startHeroAutoplay();
});
ui.heroSpotlight?.addEventListener('focusin', () => {
  heroState.focusInside = true;
  stopHeroAutoplay();
});
ui.heroSpotlight?.addEventListener('focusout', (e) => {
  if (ui.heroSpotlight?.contains(e.relatedTarget)) return;
  heroState.focusInside = false;
  startHeroAutoplay();
});

ui.heroDetailsBtn?.addEventListener('click', () => {
  const item = heroState.items[heroState.idx];
  if (item) openCatalogChapters(item);
});

ui.heroReadBtn?.addEventListener('click', async () => {
  const item = heroState.items[heroState.idx];
  if (!item || heroState.opening) return;
  heroState.opening = true;
  ui.heroReadBtn.disabled = true;
  ui.heroReadBtn.textContent = 'جارٍ فتح الفصل 1…';
  try {
    const src = item.source || 'complete';
    const idVal = item.url || item.id;
    const res = await fetch(`/api/catalog/chapters?source=${encodeURIComponent(src)}&id=${encodeURIComponent(idVal)}&lang=ar`);
    const data = res.ok ? await res.json() : null;
    const chapters = Array.isArray(data?.chapters) ? data.chapters : [];
    if (chapters[0]?.url) {
      await loadChapterFromUrl(chapters[0].url, { seriesChapters: chapters, seriesItem: item });
    } else {
      openCatalogChapters(item);
    }
  } catch {
    openCatalogChapters(item);
  } finally {
    heroState.opening = false;
    ui.heroReadBtn.disabled = false;
    setBtnIco(ui.heroReadBtn, 'play-fill', 'ابدأ القراءة الآن', 'ico ico-sm');
  }
});

// Smart "اختر لي" 2-Step Mood Picker Modal
const pickerState = {
  genres: '',
  length: '',
  format: '',
  seenIds: [],
  reqToken: 0,
  abortCtrl: null,
  lastTrigger: null,
};

async function fetchPickerRecommendations({ reroll = false } = {}) {
  if (!ui.pickerResults) return;
  if (pickerState.abortCtrl) {
    try { pickerState.abortCtrl.abort(); } catch {}
  }
  const ctrl = new AbortController();
  pickerState.abortCtrl = ctrl;
  const token = ++pickerState.reqToken;

  ui.pickerRerollBtn.disabled = true;
  ui.pickerResultsMeta.textContent = 'جارٍ اختيار أفضل الأعمال المناسبة لك…';
  ui.pickerResults.innerHTML = '';

  if (!reroll) pickerState.seenIds = [];
  const params = new URLSearchParams({
    genres: pickerState.genres,
    length: pickerState.length,
    format: pickerState.format,
    exclude: pickerState.seenIds.slice(-18).join(','),
    limit: '3',
  });

  try {
    const res = await fetch(`/api/catalog/recommend?${params.toString()}`, { signal: ctrl.signal });
    const data = await res.json();
    if (token !== pickerState.reqToken) return;
    if (!res.ok) throw new Error(data.error || 'تعذر جلب التوصيات');
    const picks = Array.isArray(data.items) ? data.items : [];
    for (const p of picks) {
      const pid = String(p.id || p.url || '');
      if (pid && !pickerState.seenIds.includes(pid)) pickerState.seenIds.push(pid);
    }
    ui.pickerResultsMeta.textContent = picks.length
      ? `تم اختيار ${picks.length} أعمال كاملة من أصل ${numFmt.format(data.totalPool || picks.length)} عمل مطابق${data.relaxed ? ' (تم توسيع النطاق قليلاً لإعطائك خيارات أكثر)' : ''}:`
      : 'لم نجد نتائج — جرّب تغيير الاختيارات.';

    const frag = document.createDocumentFragment();
    for (const item of picks) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'picker-card';

      if (isSafeImageSrc(item.coverUrl)) {
        const img = document.createElement('img');
        img.className = 'picker-card-thumb';
        img.src = item.coverUrl;
        img.alt = item.arTitle || item.title;
        img.loading = 'lazy';
        card.appendChild(img);
      } else {
        const ph = document.createElement('div');
        ph.className = 'picker-card-thumb';
        card.appendChild(ph);
      }

      const body = document.createElement('div');
      body.className = 'picker-card-body';
      const title = document.createElement('div');
      title.className = 'picker-card-title';
      title.textContent = item.arTitle ? `${item.arTitle} (${item.title})` : item.title;

      const sub = document.createElement('div');
      sub.className = 'picker-card-sub';
      const bits = [
        item.sourceLabel || SOURCE_LABELS[item.source],
        item.format === 'manhwa' ? 'مانهوا' : 'مانغا',
        item.status && MD_STATUS_AR[item.status] ? MD_STATUS_AR[item.status] : '',
        item.chapterCount > 0 ? `${numFmt.format(item.chapterCount)} فصل` : '',
        String(item.year || '').replace(/⭐/g, '').trim(),
        ...(item.tags || []).slice(0, 2),
      ].filter(Boolean);
      sub.textContent = bits.join(' • ');
      body.append(title, sub);

      const cta = document.createElement('span');
      cta.className = 'picker-card-cta';
      cta.textContent = 'تصفح الفصول';

      card.append(body, cta);
      card.addEventListener('click', () => {
        closePickerModal();
        if (state.activeView !== 'home') setActiveView('home');
        openCatalogChapters(item);
      });
      frag.appendChild(card);
    }
    ui.pickerResults.appendChild(frag);
  } catch (err) {
    if (err?.name === 'AbortError' || token !== pickerState.reqToken) return;
    ui.pickerResultsMeta.textContent = err.message || 'حدث خطأ أثناء جلب الاقتراحات';
  } finally {
    if (token === pickerState.reqToken) {
      ui.pickerRerollBtn.disabled = false;
    }
  }
}

function openPickerModal() {
  pickerState.lastTrigger = document.activeElement;
  ui.pickerModal?.classList.remove('hidden');
  setTimeout(() => ui.closePickerModalBtn?.focus(), 30);
  fetchPickerRecommendations({ reroll: false });
}

function closePickerModal() {
  if (pickerState.abortCtrl) {
    try { pickerState.abortCtrl.abort(); } catch {}
  }
  ui.pickerModal?.classList.add('hidden');
  if (pickerState.lastTrigger && typeof pickerState.lastTrigger.focus === 'function') {
    pickerState.lastTrigger.focus();
  }
}

ui.openPickerBtn?.addEventListener('click', openPickerModal);
ui.closePickerModalBtn?.addEventListener('click', closePickerModal);
ui.pickerDoneBtn?.addEventListener('click', closePickerModal);
ui.pickerModal?.addEventListener('click', (e) => {
  if (e.target === ui.pickerModal) closePickerModal();
});
ui.pickerRerollBtn?.addEventListener('click', () => fetchPickerRecommendations({ reroll: true }));

ui.pickerMoodGroup?.addEventListener('click', (e) => {
  const btn = e.target.closest('.picker-chip');
  if (!btn) return;
  pickerState.genres = btn.dataset.genres || '';
  ui.pickerMoodGroup.querySelectorAll('.picker-chip').forEach((c) => c.classList.toggle('active', c === btn));
  fetchPickerRecommendations({ reroll: false });
});

ui.pickerLengthGroup?.addEventListener('click', (e) => {
  const btn = e.target.closest('.picker-chip');
  if (!btn) return;
  pickerState.length = btn.dataset.length || '';
  ui.pickerLengthGroup.querySelectorAll('.picker-chip').forEach((c) => c.classList.toggle('active', c === btn));
  fetchPickerRecommendations({ reroll: false });
});

ui.pickerFormatGroup?.addEventListener('click', (e) => {
  const btn = e.target.closest('.picker-chip');
  if (!btn) return;
  pickerState.format = btn.dataset.format || '';
  ui.pickerFormatGroup.querySelectorAll('.picker-chip').forEach((c) => c.classList.toggle('active', c === btn));
  fetchPickerRecommendations({ reroll: false });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeThemeMenu();
    if (ui.pickerModal && !ui.pickerModal.classList.contains('hidden')) closePickerModal();
    ui.installAppModal?.classList.add('hidden');
  }
});

// ==================== PHASE 2: RICH SERIES DETAIL PAGE ====================

function setSeriesSubTab(tabName) {
  const activeTab = tabName === 'info' ? 'info' : tabName === 'comments' ? 'comments' : 'chapters';
  ui.mdSeriesSubTabs?.querySelectorAll('.md-tab').forEach((btn) => {
    const isActive = btn.dataset.seriesTab === activeTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  ui.mdChaptersPane?.classList.toggle('hidden', activeTab !== 'chapters');
  ui.mdChapterFilterRow?.classList.toggle('hidden', activeTab !== 'chapters');
  ui.mdSeriesInfoPane?.classList.toggle('hidden', activeTab !== 'info');
  ui.mdSeriesCommentsPane?.classList.toggle('hidden', activeTab !== 'comments');
}

function setSeriesHeaderBackdrop(imgUrl) {
  const headerEl = ui.mdSeriesBackdrop?.parentElement;
  if (!ui.mdSeriesBackdrop || !headerEl) return;
  if (isSafeImageSrc(imgUrl)) {
    ui.mdSeriesBackdrop.style.backgroundImage = `url("${imgUrl.replace(/"/g, '%22')}")`;
    headerEl.classList.add('backdrop-active');
  } else {
    ui.mdSeriesBackdrop.style.backgroundImage = 'none';
    headerEl.classList.remove('backdrop-active');
  }
}

function resetSeriesDetailUi(item) {
  setSeriesSubTab('chapters');
  setSeriesHeaderBackdrop(item?.bannerUrl || item?.coverUrl || '');
  if (ui.mdSeriesFacts) {
    ui.mdSeriesFacts.innerHTML = '';
    ui.mdSeriesFacts.classList.add('hidden');
  }
  if (ui.mdSeriesSynopsisWrap) {
    ui.mdSeriesSynopsisWrap.classList.add('hidden');
    ui.mdSeriesSynopsis.textContent = '';
    ui.mdSeriesSynopsis.classList.add('clamped');
    ui.mdSynopsisToggleBtn.textContent = 'عرض المزيد';
    ui.mdSynopsisToggleBtn.classList.add('hidden');
  }
  if (ui.mdSeriesGenres) {
    ui.mdSeriesGenres.innerHTML = '';
    ui.mdSeriesGenres.classList.add('hidden');
  }
  if (ui.mdLatestChaptersRow) {
    ui.mdLatestChaptersRow.innerHTML = '';
    ui.mdLatestChaptersRow.classList.add('hidden');
  }
  if (ui.mdSeriesDetailCard) {
    ui.mdSeriesDetailCard.innerHTML = '';
    const loadingP = document.createElement('p');
    loadingP.className = 'hint-text';
    loadingP.textContent = 'جارٍ تحميل معلومات العمل…';
    ui.mdSeriesDetailCard.appendChild(loadingP);
  }
  if (ui.mdSimilarSection) ui.mdSimilarSection.classList.add('hidden');
  if (ui.mdSimilarGrid) ui.mdSimilarGrid.innerHTML = '';
  const infoTabBtn = ui.mdSeriesSubTabs?.querySelector('[data-series-tab="info"]');
  if (infoTabBtn) infoTabBtn.textContent = 'التفاصيل';

  // Immediately show inline description if already present on the item (e.g. from Hero Spotlight)
  if (item?.description) {
    applySynopsisText(item.description);
  }
}

function applySynopsisText(desc) {
  if (!ui.mdSeriesSynopsisWrap || !ui.mdSeriesSynopsis) return;
  const clean = String(desc || '').trim();
  if (!clean) {
    ui.mdSeriesSynopsisWrap.classList.add('hidden');
    return;
  }
  ui.mdSeriesSynopsis.textContent = clean;
  ui.mdSeriesSynopsis.classList.add('clamped');
  ui.mdSeriesSynopsisWrap.classList.remove('hidden');
  ui.mdSynopsisToggleBtn.textContent = 'عرض المزيد';
  ui.mdSynopsisToggleBtn.classList.add('hidden');
  requestAnimationFrame(() => {
    if (!ui.mdSeriesSynopsis || !ui.mdSynopsisToggleBtn) return;
    const isOverflowing = ui.mdSeriesSynopsis.scrollHeight > ui.mdSeriesSynopsis.clientHeight + 2;
    ui.mdSynopsisToggleBtn.classList.toggle('hidden', !isOverflowing);
  });
}

function jumpToCatalogGenre(genreKey) {
  if (!genreKey) return;
  ui.mdChaptersView.classList.add('hidden');
  ui.mdGridWrap.classList.remove('hidden');
  ui.mdSearchInput.value = '';
  // Always switch to a genre-capable source and clear stale format/status filters
  const genreCapable = new Set(['complete', 'all', 'mangatime', 'onma', '3asq', 'fareeqx', 'mangadex']);
  if (!genreCapable.has(mdCatalog.source)) {
    mdCatalog.source = 'complete';
  }
  mdCatalog.tag = genreKey;
  mdCatalog.format = '';
  mdCatalog.status = '';
  ui.mdGenreChips?.querySelectorAll('.md-genre-chip').forEach((c) => {
    c.classList.toggle('active', (c.dataset.tag || '') === genreKey);
  });
  ui.mdFormatChips?.querySelectorAll('.md-format-chip').forEach((c) => {
    c.classList.toggle('active', (c.dataset.format || '') === '');
  });
  ui.mdStatusChips?.querySelectorAll('.md-status-chip').forEach((c) => {
    c.classList.toggle('active', (c.dataset.status || '') === '');
  });
  syncCatalogControlsVisibility();
  loadCatalogPage({ reset: true });
}

function renderSeriesLatestChapters() {
  if (!ui.mdLatestChaptersRow) return;
  ui.mdLatestChaptersRow.innerHTML = '';
  const chs = mdCatalog.currentChapters || [];
  if (chs.length < 2) {
    ui.mdLatestChaptersRow.classList.add('hidden');
    return;
  }
  const latestThree = chs
    .map((ch, idx) => ({ ch, idx, num: typeof ch.num === 'number' && Number.isFinite(ch.num) ? ch.num : idx }))
    .sort((a, b) => b.num - a.num || b.idx - a.idx)
    .slice(0, 3)
    .map((x) => x.ch);
  const lbl = document.createElement('span');
  lbl.className = 'series-latest-label';
  lbl.textContent = 'آخر الفصول:';
  ui.mdLatestChaptersRow.appendChild(lbl);

  for (const ch of latestThree) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'series-latest-pill';
    btn.textContent = ch.chapter ? `الفصل ${ch.chapter}` : (ch.title || 'فصل');
    btn.addEventListener('click', () => {
      loadChapterFromUrl(ch.url, {
        continueSession: false,
        seriesChapters: mdCatalog.currentChapters,
        seriesItem: mdCatalog.selectedItem,
      });
    });
    ui.mdLatestChaptersRow.appendChild(btn);
  }
  ui.mdLatestChaptersRow.classList.remove('hidden');
}

function formatCompactViews(n) {
  const num = Number(n) || 0;
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M مشاهدة`;
  if (num >= 1000) return `${Math.round(num / 1000)}K مشاهدة`;
  return num > 0 ? `${numFmt.format(num)} مشاهدة` : '';
}

function renderSeriesInfo(info, item) {
  if (!info) return;

  if (isSafeImageSrc(info.bannerUrl)) {
    setSeriesHeaderBackdrop(info.bannerUrl);
  }

  if (info.arTitle && info.title && !item.arTitle && ui.mdSelectedTitle) {
    ui.mdSelectedTitle.textContent = `${info.arTitle} (${info.title})`;
  }

  // Update 4-column Slayer rating metric tile
  const ratingValEl = document.getElementById('seriesMetricRatingVal');
  const ratingSubEl = document.getElementById('seriesMetricRatingSub');
  if (ratingValEl && info.rating) {
    ratingValEl.textContent = String(info.rating);
    if (ratingSubEl) {
      ratingSubEl.textContent = info.ratingCount > 0 ? `${numFmt.format(info.ratingCount)} تقييم` : 'التقييم';
    }
  }

  // Calm compact facts in header (Manga Slayer style — quiet typography, zero emoji clutter)
  if (ui.mdSeriesFacts) {
    ui.mdSeriesFacts.innerHTML = '';
    const addFact = (text, extraCls = '') => {
      if (!text) return;
      const el = document.createElement('span');
      el.className = `series-fact-pill${extraCls ? ` ${extraCls}` : ''}`;
      el.textContent = text;
      ui.mdSeriesFacts.appendChild(el);
    };
    if (info.status && MD_STATUS_AR[info.status]) {
      addFact(MD_STATUS_AR[info.status], 'is-status');
    }
    if (info.author) addFact(info.author, 'is-author');
    if (info.origin) addFact(info.origin);
    if (info.releaseSchedule) {
      addFact(info.releaseSchedule, 'schedule');
    }
    ui.mdSeriesFacts.classList.toggle('hidden', ui.mdSeriesFacts.children.length === 0);
  }

  if (info.description) {
    applySynopsisText(info.description);
  }

  // Clickable genre chips
  if (ui.mdSeriesGenres) {
    ui.mdSeriesGenres.innerHTML = '';
    for (const g of info.genres || []) {
      if (!g?.label) continue;
      if (g.key) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'series-genre-pill clickable';
        btn.textContent = g.label;
        btn.title = `تصفح أعمال ${g.label}`;
        btn.addEventListener('click', () => jumpToCatalogGenre(g.key));
        ui.mdSeriesGenres.appendChild(btn);
      } else {
        const span = document.createElement('span');
        span.className = 'series-genre-pill';
        span.textContent = g.label;
        ui.mdSeriesGenres.appendChild(span);
      }
    }
    ui.mdSeriesGenres.classList.toggle('hidden', ui.mdSeriesGenres.children.length === 0);
  }

  // Detailed Info Pane
  if (ui.mdSeriesDetailCard) {
    ui.mdSeriesDetailCard.innerHTML = '';
    const heading = document.createElement('h3');
    heading.style.cssText = 'font-size:15px; font-weight:900;';
    heading.textContent = 'نبذة وتفاصيل العمل';
    ui.mdSeriesDetailCard.appendChild(heading);

    const fullDesc = document.createElement('p');
    fullDesc.className = 'series-synopsis';
    fullDesc.textContent = info.description || 'لا تتوفر نبذة مفصلة لهذا العمل حالياً من المصدر.';
    ui.mdSeriesDetailCard.appendChild(fullDesc);

    const statsGrid = document.createElement('div');
    statsGrid.className = 'series-detail-grid';
    const detailRows = [
      ['المؤلف', info.author],
      ['الرسّام', info.artist],
      ['الحالة', info.status ? (MD_STATUS_AR[info.status] || info.status) : ''],
      ['سنة الإصدار', info.year],
      ['الأصل', info.origin],
      ['مواعيد النشر', info.releaseSchedule],
      ['التقييم', info.rating ? `${info.rating}${info.ratingCount ? ` (${numFmt.format(info.ratingCount)} تقييم)` : ''}` : ''],
      ['المصدر الحالي', item.sourceLabel || SOURCE_LABELS[item.source] || ''],
    ].filter(([, v]) => Boolean(v));

    for (const [k, v] of detailRows) {
      const box = document.createElement('div');
      box.className = 'series-detail-stat';
      const lbl = document.createElement('span');
      lbl.textContent = k;
      const val = document.createElement('strong');
      val.textContent = v;
      box.append(lbl, val);
      statsGrid.appendChild(box);
    }
    if (detailRows.length) ui.mdSeriesDetailCard.appendChild(statsGrid);

    if (Array.isArray(info.altTitles) && info.altTitles.length) {
      const altLbl = document.createElement('div');
      altLbl.style.cssText = 'font-size:12px; font-weight:800; color:var(--text-3);';
      altLbl.textContent = 'أسماء بديلة:';
      const altRow = document.createElement('div');
      altRow.className = 'series-alt-titles';
      for (const alt of info.altTitles) {
        const chip = document.createElement('span');
        chip.className = 'series-alt-chip';
        chip.textContent = alt;
        altRow.appendChild(chip);
      }
      ui.mdSeriesDetailCard.append(altLbl, altRow);
    }
  }

  // Similar verified-complete Arabic picks
  const similar = Array.isArray(info.similar) ? info.similar : [];
  if (ui.mdSimilarSection && ui.mdSimilarGrid) {
    ui.mdSimilarGrid.innerHTML = '';
    if (similar.length > 0) {
      const frag = document.createDocumentFragment();
      for (const sim of similar) frag.appendChild(createCatalogCard(sim));
      ui.mdSimilarGrid.appendChild(frag);
      ui.mdSimilarSection.classList.remove('hidden');
    } else {
      ui.mdSimilarSection.classList.add('hidden');
    }
  }

  const infoTabBtn = ui.mdSeriesSubTabs?.querySelector('[data-series-tab="info"]');
  if (infoTabBtn) {
    infoTabBtn.textContent = similar.length
      ? `التفاصيل (${similar.length})`
      : 'التفاصيل';
  }
}

async function loadSeriesMetadata(item, itemSource, sToken) {
  const idVal = String(item?.url || item?.id || '').trim();
  const titleVal = String(item?.title || item?.arTitle || '').trim();
  if (!idVal && !titleVal) return;

  const qs = new URLSearchParams({ source: itemSource || '', id: idVal, title: titleVal });
  const ep = `/api/catalog/series-info?${qs.toString()}`;
  mdCatalog._seriesInfoCache = mdCatalog._seriesInfoCache || new Map();
  const cached = mdCatalog._seriesInfoCache.get(ep);
  if (cached && Date.now() - cached.ts < 20 * 60 * 1000) {
    if (sToken === mdCatalog.seriesLoadToken) renderSeriesInfo(cached.data, item);
    return;
  }

  const renderFallback = () => {
    if (sToken !== mdCatalog.seriesLoadToken) return;
    renderSeriesInfo(
      {
        title: item?.title || '',
        arTitle: item?.arTitle || '',
        description: item?.description || '',
        author: item?.author || '',
        artist: '',
        year: item?.year && !String(item.year).includes('⭐') ? String(item.year) : '',
        status: item?.status || '',
        rating: null,
        ratingCount: 0,
        views: 0,
        releaseSchedule: '',
        origin: '',
        bannerUrl: '',
        genres: (item?.tags || []).map((label) => ({ label, key: '' })),
        altTitles: [],
        similar: [],
      },
      item
    );
  };

  try {
    const res = await fetch(ep);
    if (!res.ok) {
      renderFallback();
      return;
    }
    const data = await res.json();
    if (mdCatalog._seriesInfoCache.size >= 40) {
      const firstK = mdCatalog._seriesInfoCache.keys().next().value;
      if (firstK) mdCatalog._seriesInfoCache.delete(firstK);
    }
    mdCatalog._seriesInfoCache.set(ep, { ts: Date.now(), data });
    if (sToken === mdCatalog.seriesLoadToken) {
      renderSeriesInfo(data, item);
    }
  } catch {
    renderFallback();
  }
}

ui.mdSynopsisToggleBtn?.addEventListener('click', () => {
  if (!ui.mdSeriesSynopsis) return;
  const expanded = !ui.mdSeriesSynopsis.classList.toggle('clamped');
  ui.mdSynopsisToggleBtn.textContent = expanded ? 'عرض أقل' : 'عرض المزيد';
});

ui.mdSeriesSubTabs?.addEventListener('click', (e) => {
  const btn = e.target.closest('.md-tab');
  if (!btn?.dataset.seriesTab) return;
  setSeriesSubTab(btn.dataset.seriesTab);
});

// Clean Manga-Slayer-Inspired App Bar & Metric Actions
document.getElementById('seriesMoreActionsBtn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const tray = document.getElementById('seriesMoreTray');
  if (!tray) return;
  const open = tray.classList.toggle('hidden') === false;
  e.currentTarget.setAttribute('aria-expanded', open ? 'true' : 'false');
});

function jumpToSeriesComments() {
  setSeriesSubTab('comments');
  document.getElementById('mdSeriesCommentsPane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
document.getElementById('seriesAppbarCommentsBtn')?.addEventListener('click', jumpToSeriesComments);
document.getElementById('seriesMetricRatingBtn')?.addEventListener('click', jumpToSeriesComments);
document.getElementById('seriesMetricRateBtn')?.addEventListener('click', jumpToSeriesComments);

function toggleChapterReadManual(ch) {
  if (!ch?.url) return;
  const currentlyRead = isChapterPreviouslyRead(ch.url);
  if (currentlyRead) {
    delete userState.data.readChapters[ch.url];
    const item = mdCatalog.selectedItem;
    const key = item ? getSeriesLibraryKey(item) : '';
    if (key && userState.data.library?.[key]?.lastChapterUrl === ch.url) {
      delete userState.data.library[key].lastChapterUrl;
      delete userState.data.library[key].lastChapterTitle;
      delete userState.data.library[key].lastChapterNum;
    }
    showToast('تم تعليمه كغير مقروء');
  } else {
    userState.data.readChapters[ch.url] = Date.now();
    showToast('تم تعليمه كمقروء ✓');
  }
  if (mdCatalog.selectedItem) syncSeriesLibraryControls(mdCatalog.selectedItem);
  renderMdChapters(ui.mdChapterFilter?.value || '');
  scheduleUserSync();
  refreshContinueButtons();
}

function markChaptersUpToNumber(targetNum) {
  const chs = mdCatalog.currentChapters || [];
  const item = mdCatalog.selectedItem;
  if (!chs.length || !item || !Number.isFinite(targetNum) || targetNum < 0) {
    showToast('أدخل رقم فصل صحيح أولاً', true);
    return;
  }
  const parsedList = chs.map((ch, idx) => {
    const parsedNum = typeof ch.num === 'number' && Number.isFinite(ch.num)
      ? ch.num
      : parseFloat(String(ch.chapter ?? '').replace(/[^\d.]/g, ''));
    return { ch, idx, parsedNum: Number.isFinite(parsedNum) ? parsedNum : null };
  });
  const anyNumeric = parsedList.some((p) => p.parsedNum !== null);
  const matched = [];
  for (const entry of parsedList) {
    // When the series has numeric chapters, never mark non-numeric extras/notices by index
    const effectiveNum = anyNumeric ? entry.parsedNum : entry.idx + 1;
    if (effectiveNum !== null && effectiveNum <= targetNum) {
      matched.push({ ch: entry.ch, num: effectiveNum });
    }
  }
  if (!matched.length) {
    showToast(`لم يتم العثور على فصول حتى رقم ${targetNum}`, true);
    return;
  }
  matched.sort((a, b) => a.num - b.num);
  const baseTs = Date.now() - matched.length * 10;
  matched.forEach((m, i) => {
    userState.data.readChapters[m.ch.url] = baseTs + i * 10;
  });

  const latest = matched[matched.length - 1];
  const key = getSeriesLibraryKey(item);
  let addedToLibrary = false;
  if (key) {
    const existing = userState.data.library[key];
    addedToLibrary = !existing;
    const baseEntry = existing || {
      key,
      id: item.id || item.url || key,
      url: item.url || '',
      title: item.title || '',
      arTitle: item.arTitle || '',
      coverUrl: item.coverUrl || '',
      source: item.source || mdCatalog.source || 'complete',
      sourceLabel: item.sourceLabel || SOURCE_LABELS[item.source] || '',
      status: 'reading',
      favorite: false,
      addedAt: Date.now(),
    };
    userState.data.library[key] = {
      ...baseEntry,
      lastChapterUrl: latest.ch.url,
      lastChapterTitle: latest.ch.title || `الفصل ${latest.num}`,
      lastChapterNum: latest.num,
      updatedAt: Date.now(),
    };
  }

  syncSeriesLibraryControls(item);
  renderMdChapters(ui.mdChapterFilter?.value || '');
  scheduleUserSync();
  document.getElementById('seriesMoreTray')?.classList.add('hidden');
  document.getElementById('seriesMoreActionsBtn')?.setAttribute('aria-expanded', 'false');
  showToast(
    addedToLibrary
      ? `تم تعليم ${numFmt.format(matched.length)} فصل كمقروء وإضافته لـ «أقرؤها الآن» ✓`
      : `تم تعليم ${numFmt.format(matched.length)} فصل كمقروء حتى الفصل ${latest.num} ✓`
  );
}

document.getElementById('seriesMarkUpToForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = document.getElementById('seriesMarkUpToInput');
  const num = parseFloat(String(inp?.value || '').trim());
  if (!Number.isFinite(num) || num < 0) {
    showToast('اكتب رقم الفصل الذي وصلت إليه', true);
    return;
  }
  markChaptersUpToNumber(num);
  if (inp) inp.value = '';
});

document.getElementById('mdUnreadOnlyBtn')?.addEventListener('click', (e) => {
  mdCatalog.unreadOnly = !mdCatalog.unreadOnly;
  e.currentTarget.classList.toggle('is-active', mdCatalog.unreadOnly);
  e.currentTarget.setAttribute('aria-pressed', mdCatalog.unreadOnly ? 'true' : 'false');
  renderMdChapters(ui.mdChapterFilter?.value || '');
});

// ==================== PHASE 3: NEXT-GEN READER (IMMERSIVE, PAGE DRAWER, EYE-CARE, REELS) ====================

function setReaderImmersive(active, { forceSystemFullscreen = false, syncNative = true } = {}) {
  const on = Boolean(active) && state.activeView === 'reader';
  const clean = on && shouldUseCleanImmersive();
  clearTimeout(immersiveExitFadeTimer);
  immersiveExitFadeTimer = null;

  document.body.classList.toggle('reader-immersive', on);
  document.body.classList.toggle('reader-immersive-clean', clean);
  ui.immersiveExitBtn?.classList.toggle('hidden', !on);
  ui.immersiveExitBtn?.classList.remove('is-faded');
  ui.readerImmersiveBtn?.classList.toggle('btn-primary', on);
  if (on) closeReaderDisplayPopover();

  // In Clean Fullscreen + Classic mode, fade out the top exit pill after 1.8s for 100% pure art
  if (clean && state.readingMode === 'classic') {
    immersiveExitFadeTimer = setTimeout(() => {
      if (document.body.classList.contains('reader-immersive-clean') && state.readingMode === 'classic') {
        ui.immersiveExitBtn?.classList.add('is-faded');
      }
    }, 1800);
    if (!shownCleanImmersiveHint) {
      shownCleanImmersiveHint = true;
      let alreadyHinted = false;
      try {
        alreadyHinted = sessionStorage.getItem('mm_clean_fs_hint') === '1';
        sessionStorage.setItem('mm_clean_fs_hint', '1');
      } catch {}
      if (!alreadyHinted) showToast('اضغط منتصف الصفحة في أي وقت لإظهار الأدوات');
    }
  }

  if (on && syncNative) {
    const wantsNativeFs =
      forceSystemFullscreen ||
      (state.readingMode === 'classic' && shouldHideSysBarInImmersive() && isMobileTouchDevice());
    if (wantsNativeFs && getNativeFullscreenElement() !== document.documentElement) {
      const seq = ++fullscreenReqSeq;
      requestSystemFullscreen(document.documentElement).then((entered) => {
        const stillValid =
          seq === fullscreenReqSeq &&
          state.activeView === 'reader' &&
          state.readingMode === 'classic' &&
          document.body.classList.contains('reader-immersive');
        if (entered && stillValid) {
          state.classicFullscreen = true;
          syncFullscreenBtnUi();
        } else if (entered && getNativeFullscreenElement() === document.documentElement) {
          exitSystemFullscreen();
        }
      });
    }
  } else if (!on) {
    if (syncNative) ++fullscreenReqSeq;
    state.classicFullscreen = false;
    if (syncNative && getNativeFullscreenElement() === document.documentElement) {
      exitSystemFullscreen();
    }
  }
  syncFullscreenBtnUi();
}

if (ui.rdpHideSysBarCheck) {
  ui.rdpHideSysBarCheck.checked = shouldHideSysBarInImmersive();
  ui.rdpHideSysBarCheck.addEventListener('change', () => {
    try {
      localStorage.setItem(HIDE_SYS_BAR_KEY, ui.rdpHideSysBarCheck.checked ? '1' : '0');
    } catch {}
    if (!ui.rdpHideSysBarCheck.checked && (state.classicFullscreen || getNativeFullscreenElement() === document.documentElement)) {
      ++fullscreenReqSeq;
      state.classicFullscreen = false;
      exitSystemFullscreen();
      syncFullscreenBtnUi();
    }
  });
}

if (ui.rdpCleanImmersiveCheck) {
  ui.rdpCleanImmersiveCheck.checked = shouldUseCleanImmersive();
  ui.rdpCleanImmersiveCheck.addEventListener('change', () => {
    const enabled = ui.rdpCleanImmersiveCheck.checked;
    try {
      localStorage.setItem(CLEAN_IMMERSIVE_KEY, enabled ? '1' : '0');
    } catch {}
    const isImmersive = document.body.classList.contains('reader-immersive');
    document.body.classList.toggle('reader-immersive-clean', isImmersive && enabled);
    if (!enabled) {
      clearTimeout(immersiveExitFadeTimer);
      immersiveExitFadeTimer = null;
      ui.immersiveExitBtn?.classList.remove('is-faded');
    }
  });
}

ui.readerImmersiveBtn?.addEventListener('click', () => {
  setReaderImmersive(!document.body.classList.contains('reader-immersive'));
});
ui.immersiveExitBtn?.addEventListener('click', () => setReaderImmersive(false));

// Visual Page-Thumbnail Side Drawer
function renderPageThumbsGrid() {
  if (!ui.pageThumbsGrid) return;
  const pages = getVisiblePages();
  ui.pageThumbsGrid.innerHTML = '';
  if (ui.pageThumbsTitle) {
    setBtnIco(ui.pageThumbsTitle, 'layout-grid', pages.length ? `صفحات الفصل (${pages.length})` : 'صفحات الفصل');
  }
  if (!pages.length) {
    const empty = document.createElement('div');
    empty.className = 'hint-text';
    empty.style.gridColumn = '1 / -1';
    empty.textContent = 'لا توجد صفحات محملة حالياً.';
    ui.pageThumbsGrid.appendChild(empty);
    return;
  }

  const activePos = state.readingMode === 'classic'
    ? state.classic.currentPagePos
    : Math.max(0, pages.findIndex((p) => p.index === state.timeline?.[state.currentIndex]?.pageIndex));

  const frag = document.createDocumentFragment();
  pages.forEach((p, pos) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = pos === activePos ? 'page-thumb-card active' : 'page-thumb-card';
    btn.setAttribute('aria-label', `الانتقال إلى الصفحة ${pos + 1}`);
    const img = document.createElement('img');
    img.src = p.src;
    img.alt = `صفحة ${pos + 1}`;
    img.loading = 'lazy';
    img.decoding = 'async';
    const num = document.createElement('span');
    num.className = 'page-thumb-num';
    num.textContent = String(pos + 1);
    btn.append(img, num);
    btn.addEventListener('click', () => {
      openPageThumbsDrawer(false);
      if (state.readingMode === 'classic') {
        state.classic.currentPagePos = pos;
        if (state.classic.layout === 'strip') {
          const targetEl = ui.classicPagesContainer.querySelector(`[data-pos="${pos}"]`);
          if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          updateClassicPageIndicators(pos, pages.length);
        } else {
          renderClassicReader();
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      } else {
        jumpToPage(p.index);
      }
    });
    frag.appendChild(btn);
  });
  ui.pageThumbsGrid.appendChild(frag);
  const activeCard = ui.pageThumbsGrid.querySelector('.page-thumb-card.active');
  if (activeCard) {
    requestAnimationFrame(() => activeCard.scrollIntoView({ block: 'center', behavior: 'auto' }));
  }
}

function openPageThumbsDrawer(open) {
  if (!ui.pageThumbsDrawer) return;
  const shouldOpen = Boolean(open);
  ui.pageThumbsDrawer.classList.toggle('closed', !shouldOpen);
  ui.pageThumbsBackdrop?.classList.toggle('hidden', !shouldOpen);
  if (shouldOpen) {
    closeReaderDisplayPopover();
    renderPageThumbsGrid();
  }
}

ui.openPageThumbsBtn?.addEventListener('click', () => {
  const isClosed = ui.pageThumbsDrawer?.classList.contains('closed');
  openPageThumbsDrawer(isClosed);
});
ui.closePageThumbsBtn?.addEventListener('click', () => openPageThumbsDrawer(false));
ui.pageThumbsBackdrop?.addEventListener('click', () => openPageThumbsDrawer(false));

// Eye-Care & Display Controls Popover
const READER_DISPLAY_KEY = 'mm_reader_display_v1';
const RDP_PRESETS = {
  default: { brightness: 100, warmth: 0, contrast: 100 },
  night: { brightness: 75, warmth: 15, contrast: 100 },
  warm: { brightness: 95, warmth: 35, contrast: 100 },
  crisp: { brightness: 105, warmth: 0, contrast: 125 },
};

let readerDisplayState = { ...RDP_PRESETS.default };

function applyReaderDisplay(next, { save = true } = {}) {
  const b = Math.min(120, Math.max(55, Number(next?.brightness) || 100));
  const w = Math.min(45, Math.max(0, Number(next?.warmth) || 0));
  const c = Math.min(140, Math.max(90, Number(next?.contrast) || 100));
  readerDisplayState = { brightness: b, warmth: w, contrast: c };

  const isDefault = b === 100 && w === 0 && c === 100;
  const filterStr = isDefault ? 'none' : `brightness(${b}%) sepia(${w}%) contrast(${c}%)`;
  document.documentElement.style.setProperty('--reader-filter', filterStr);

  if (ui.rdpBrightness) ui.rdpBrightness.value = String(b);
  if (ui.rdpBrightnessVal) ui.rdpBrightnessVal.textContent = `${b}%`;
  if (ui.rdpWarmth) ui.rdpWarmth.value = String(w);
  if (ui.rdpWarmthVal) ui.rdpWarmthVal.textContent = `${w}%`;
  if (ui.rdpContrast) ui.rdpContrast.value = String(c);
  if (ui.rdpContrastVal) ui.rdpContrastVal.textContent = `${c}%`;
  ui.readerDisplayBtn?.classList.toggle('btn-primary', !isDefault);

  ui.readerDisplayPopover?.querySelectorAll('.rdp-preset-btn').forEach((btn) => {
    const p = RDP_PRESETS[btn.dataset.rdpPreset];
    const match = Boolean(p && p.brightness === b && p.warmth === w && p.contrast === c);
    btn.classList.toggle('active', match);
  });

  if (save) {
    try {
      localStorage.setItem(READER_DISPLAY_KEY, JSON.stringify(readerDisplayState));
    } catch {}
  }
}

function closeReaderDisplayPopover() {
  ui.readerDisplayPopover?.classList.add('hidden');
  ui.readerDisplayBtn?.setAttribute('aria-expanded', 'false');
}

ui.readerDisplayBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = !ui.readerDisplayPopover?.classList.contains('hidden');
  ui.readerDisplayPopover?.classList.toggle('hidden', isOpen);
  ui.readerDisplayBtn.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
});

ui.readerDisplayPopover?.addEventListener('click', (e) => {
  const btn = e.target.closest('.rdp-preset-btn');
  if (!btn?.dataset.rdpPreset || !RDP_PRESETS[btn.dataset.rdpPreset]) return;
  applyReaderDisplay(RDP_PRESETS[btn.dataset.rdpPreset]);
});

ui.rdpResetBtn?.addEventListener('click', () => applyReaderDisplay(RDP_PRESETS.default));
ui.rdpBrightness?.addEventListener('input', () =>
  applyReaderDisplay({ ...readerDisplayState, brightness: Number(ui.rdpBrightness.value) })
);
ui.rdpWarmth?.addEventListener('input', () =>
  applyReaderDisplay({ ...readerDisplayState, warmth: Number(ui.rdpWarmth.value) })
);
ui.rdpContrast?.addEventListener('input', () =>
  applyReaderDisplay({ ...readerDisplayState, contrast: Number(ui.rdpContrast.value) })
);

document.addEventListener('click', (e) => {
  if (!ui.readerDisplayPopover || ui.readerDisplayPopover.classList.contains('hidden')) return;
  if (!e.target.closest('.reader-display-wrap')) closeReaderDisplayPopover();
});

// Restore saved Reader Display settings on boot
try {
  const savedRdp = JSON.parse(localStorage.getItem(READER_DISPLAY_KEY) || 'null');
  if (savedRdp) applyReaderDisplay(savedRdp, { save: false });
  else applyReaderDisplay(RDP_PRESETS.default, { save: false });
} catch {
  applyReaderDisplay(RDP_PRESETS.default, { save: false });
}

// 1-Click 9:16 Reels Video Export Shortcut
ui.quickReelBtn?.addEventListener('click', () => {
  if (!state.pages.length) {
    showToast('افتح فصلاً أولاً لتصدير ريلز 9:16', true);
    return;
  }
  if (state.readingMode === 'classic') {
    setReadingMode('auto');
  }
  if (ui.aspectSelect) {
    ui.aspectSelect.value = '9:16';
    ui.aspectSelect.dispatchEvent(new Event('change'));
  }
  showToast('جارٍ تجهيز تصدير ريلز 9:16 للصفحة الحالية…');
  setTimeout(() => {
    if (!ui.exportVideoBtn?.disabled) startOrStopRecording();
  }, 180);
});

// Keyboard shortcuts inside Reader: G = page thumbnails drawer, Escape = close drawer / popover / immersive
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select')) return;
  if (e.key === 'Escape') {
    closeReaderDisplayPopover();
    closeSwitchSourceMenu();
    openPageThumbsDrawer(false);
    openChapterCommentsDrawer(false);
    if (document.body.classList.contains('reader-immersive')) setReaderImmersive(false);
  } else if ((e.key === 'g' || e.key === 'G') && state.activeView === 'reader') {
    e.preventDefault();
    const isClosed = ui.pageThumbsDrawer?.classList.contains('closed');
    openPageThumbsDrawer(isClosed);
  }
});

// ==================== PHASE 4: IN-READER SOURCE FAILOVER, OFFLINE CACHE & NEW-CHAPTER ALERTS ====================

const OFFLINE_CACHE_NAME = 'mangamotion-offline-v1';
const OFFLINE_META_KEY = 'mm_offline_chapters_v1';
const LIB_UPDATES_KEY = 'mm_lib_updates_v1';

let offlineChapterSet = new Set();
try {
  const savedOff = JSON.parse(localStorage.getItem(OFFLINE_META_KEY) || '[]');
  if (Array.isArray(savedOff)) offlineChapterSet = new Set(savedOff);
} catch {}

function persistOfflineSet() {
  try {
    localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(Array.from(offlineChapterSet).slice(-120)));
  } catch {}
  syncOfflineLibraryUi();
}

function isChapterSavedOffline(url) {
  return Boolean(url && offlineChapterSet.has(url));
}

function syncOfflineLibraryUi() {
  if (!ui.libClearOfflineBtn) return;
  const count = offlineChapterSet.size;
  ui.libClearOfflineBtn.classList.toggle('hidden', count === 0);
  if (count > 0) setBtnIco(ui.libClearOfflineBtn, 'trash-2', `مسح الأوفلاين (${count})`);
}

async function cacheChapterForOffline(chapterUrl, { onProgress = null } = {}) {
  if (!('caches' in window) || !chapterUrl || chapterUrl.startsWith('local://')) return false;
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  const extractUrl = `/api/extract?url=${encodeURIComponent(chapterUrl)}&skipNav=1`;
  const extractFullUrl = `/api/extract?url=${encodeURIComponent(chapterUrl)}`;
  const res = await fetch(extractUrl);
  if (!res.ok) return false;
  const clone1 = res.clone();
  const clone2 = res.clone();
  const data = await res.json();
  await Promise.all([
    cache.put(extractUrl, clone1).catch(() => {}),
    cache.put(extractFullUrl, clone2).catch(() => {}),
  ]);

  const pages = Array.isArray(data?.pages) ? data.pages : [];
  let done = 0;
  const queue = [...pages];
  const workers = Array.from({ length: Math.min(4, Math.max(1, queue.length)) }, async () => {
    while (queue.length) {
      const p = queue.shift();
      const u = p?.proxyUrl || p?.url;
      if (u && isSafeImageSrc(u)) {
        try {
          const imgRes = await fetch(u);
          if (imgRes.ok) await cache.put(u, imgRes);
        } catch {}
      }
      done += 1;
      if (onProgress) onProgress(done, pages.length);
    }
  });
  await Promise.all(workers);
  offlineChapterSet.add(chapterUrl);
  persistOfflineSet();
  return true;
}

ui.readerSaveOfflineBtn?.addEventListener('click', async () => {
  if (!('caches' in window)) {
    showToast('متصفحك لا يدعم الحفظ أوفلاين هنا', true);
    return;
  }
  if (!state.sourceUrl || state.sourceUrl.startsWith('local://')) {
    showToast('افتح فصلاً من الإنترنت أولاً لحفظه أوفلاين', true);
    return;
  }
  ui.readerSaveOfflineBtn.disabled = true;
  ui.readerSaveOfflineBtn.textContent = 'جارٍ الحفظ…';
  try {
    const ok = await cacheChapterForOffline(state.sourceUrl, {
      onProgress: (done, total) => {
        setBtnIco(ui.readerSaveOfflineBtn, 'download', `${done}/${total}`);
      },
    });
    if (ok) {
      setBtnIco(ui.readerSaveOfflineBtn, 'check', 'محفوظ');
      showToast('تم حفظ الفصل بالكامل للقراءة بدون إنترنت');
    } else {
      setBtnIco(ui.readerSaveOfflineBtn, 'download', 'أوفلاين');
      showToast('تعذر حفظ الفصل أوفلاين', true);
    }
  } catch {
    setBtnIco(ui.readerSaveOfflineBtn, 'download', 'أوفلاين');
    showToast('تعذر حفظ الفصل أوفلاين', true);
  } finally {
    ui.readerSaveOfflineBtn.disabled = false;
  }
});

ui.mdSaveOfflineBtn?.addEventListener('click', async () => {
  if (!('caches' in window) || !mdCatalog.currentChapters.length) return;
  const chs = mdCatalog.currentChapters;
  // Pick next 5 unread chapters starting from resume position (or ch 1)
  const firstUnreadIdx = chs.findIndex((c) => !isChapterPreviouslyRead(c.url));
  const startIdx = firstUnreadIdx >= 0 ? firstUnreadIdx : 0;
  const batch = chs.slice(startIdx, startIdx + 5).filter((c) => c?.url && !isChapterSavedOffline(c.url));
  if (!batch.length) {
    showToast('الفصول الخمسة القادمة محفوظة أوفلاين بالفعل');
    return;
  }
  ui.mdSaveOfflineBtn.disabled = true;
  let saved = 0;
  try {
    for (let i = 0; i < batch.length; i++) {
      setBtnIco(ui.mdSaveOfflineBtn, 'download', `حفظ ${i + 1}/${batch.length}…`, 'ico ico-sm');
      const ok = await cacheChapterForOffline(batch[i].url).catch(() => false);
      if (ok) saved += 1;
    }
    renderMdChapters(ui.mdChapterFilter.value);
    showToast(`تم حفظ ${saved} فصول للقراءة بدون إنترنت`);
  } finally {
    ui.mdSaveOfflineBtn.disabled = false;
    setBtnIco(ui.mdSaveOfflineBtn, 'download', 'حفظ 5 أوفلاين', 'ico ico-sm');
  }
});

ui.libClearOfflineBtn?.addEventListener('click', async () => {
  if ('caches' in window) {
    await caches.delete(OFFLINE_CACHE_NAME).catch(() => {});
  }
  offlineChapterSet.clear();
  persistOfflineSet();
  showToast('تم مسح الفصول المحفوظة أوفلاين ✓');
});

// In-Reader Source Failover ("تبديل المصدر بضغطة")
function closeSwitchSourceMenu() {
  ui.switchSourceMenu?.classList.add('hidden');
  ui.switchSourceBtn?.setAttribute('aria-expanded', 'false');
}

ui.switchSourceBtn?.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (!ui.switchSourceMenu) return;
  const isOpen = !ui.switchSourceMenu.classList.contains('hidden');
  if (isOpen) {
    closeSwitchSourceMenu();
    return;
  }
  ui.switchSourceMenu.classList.remove('hidden');
  ui.switchSourceBtn.setAttribute('aria-expanded', 'true');
  ui.switchSourceMenu.innerHTML = '';

  const title = state.activeSeriesItem?.title || state.chapterTitle || '';
  const chNum = extractChapterNumberFromTitle(state.chapterTitle);
  if (!title || chNum === null) {
    const p = document.createElement('div');
    p.className = 'hint-text';
    p.style.padding = '6px';
    p.textContent = 'افتح فصلاً من القائمة للبحث عن مصادر بديلة له.';
    ui.switchSourceMenu.appendChild(p);
    return;
  }

  const loadingEl = document.createElement('div');
  loadingEl.className = 'hint-text';
  loadingEl.style.padding = '6px';
  loadingEl.textContent = `جارٍ البحث عن الفصل ${chNum} في باقي المواقع…`;
  ui.switchSourceMenu.appendChild(loadingEl);

  try {
    const res = await fetch('/api/extract/alternatives', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        chapterNum: chNum,
        currentUrl: state.sourceUrl || '',
      }),
    });
    const data = await res.json();
    const alts = Array.isArray(data?.alternatives) ? data.alternatives : [];
    ui.switchSourceMenu.innerHTML = '';
    if (!alts.length) {
      const p = document.createElement('div');
      p.className = 'hint-text';
      p.style.padding = '6px';
      p.textContent = 'لم نجد نسخة بديلة لهذا الفصل في المصادر الأخرى.';
      ui.switchSourceMenu.appendChild(p);
      return;
    }
    const head = document.createElement('div');
    head.style.cssText = 'font-size:11.5px; font-weight:800; color:var(--text-3); padding:2px 4px;';
    head.textContent = `نسخ بديلة للفصل ${chNum}:`;
    ui.switchSourceMenu.appendChild(head);

    for (const alt of alts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'switch-source-item';
      const lbl = document.createElement('span');
      lbl.textContent = alt.sourceLabel || SOURCE_LABELS[alt.source] || alt.source;
      const meta = document.createElement('small');
      meta.textContent = alt.pages > 0 ? `${alt.pages} ص` : 'فتح الآن';
      btn.append(lbl, meta);
      btn.addEventListener('click', () => {
        closeSwitchSourceMenu();
        showToast(`جارٍ التبديل إلى ${alt.sourceLabel}…`);
        loadChapterFromUrl(alt.url, {
          seriesChapters: state.activeSeriesChapters,
          seriesItem: state.activeSeriesItem,
        });
      });
      ui.switchSourceMenu.appendChild(btn);
    }
  } catch {
    ui.switchSourceMenu.innerHTML = '';
    const p = document.createElement('div');
    p.className = 'hint-text';
    p.style.padding = '6px';
    p.textContent = 'تعذر فحص المصادر البديلة حالياً.';
    ui.switchSourceMenu.appendChild(p);
  }
});

document.addEventListener('click', (e) => {
  if (!ui.switchSourceMenu || ui.switchSourceMenu.classList.contains('hidden')) return;
  if (!e.target.closest('.switch-source-wrap')) closeSwitchSourceMenu();
});

// Automatic New-Chapter Checker & Library Unread Badges
let libraryUpdatesMap = {};
let lastUpdatesCheckTs = 0;
try {
  const savedUpd = JSON.parse(localStorage.getItem(LIB_UPDATES_KEY) || 'null');
  if (savedUpd && typeof savedUpd.map === 'object') {
    libraryUpdatesMap = savedUpd.map;
    lastUpdatesCheckTs = Number(savedUpd.ts) || 0;
  }
} catch {}

let silentUpdatesToastShown = false;

function syncLibraryUpdatesBadge() {
  let totalNewSeries = 0;
  for (const [key, info] of Object.entries(libraryUpdatesMap)) {
    if (userState.data.library?.[key] && info?.unreadCount > 0) {
      totalNewSeries += 1;
    }
  }
  const badgeText = totalNewSeries > 9 ? '9+' : String(totalNewSeries);
  if (ui.libUpdatesBadge) {
    ui.libUpdatesBadge.textContent = badgeText;
    ui.libUpdatesBadge.classList.toggle('hidden', totalNewSeries === 0);
  }
  const mobBadge = document.getElementById('mobLibUpdatesBadge');
  if (mobBadge) {
    mobBadge.textContent = badgeText;
    mobBadge.classList.toggle('hidden', totalNewSeries === 0);
  }
  const shelfBadge = document.getElementById('libShelfUpdatesCount');
  if (shelfBadge) {
    shelfBadge.textContent = badgeText;
    shelfBadge.classList.toggle('hidden', totalNewSeries === 0);
  }
}

async function checkLibraryUpdates({ silent = false } = {}) {
  const reading = Object.values(userState.data.library || {})
    .filter((i) => (i.status === 'reading' || i.favorite) && i.source && (i.url || i.id))
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .slice(0, 10);

  if (!reading.length) {
    if (!silent) showToast('أضف أعمالاً إلى رف «أقرؤها الآن» أو المفضلة لفحص فصولها الجديدة');
    return;
  }

  if (ui.libCheckUpdatesBtn) {
    ui.libCheckUpdatesBtn.disabled = true;
    ui.libCheckUpdatesBtn.textContent = 'جارٍ الفحص…';
  }
  try {
    const res = await fetch('/api/library/check-updates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: reading.map((r) => ({
          key: r.key,
          source: r.source,
          id: r.id,
          url: r.url,
          lastChapterNum: r.lastChapterNum,
        })),
      }),
    });
    if (!res.ok) throw new Error('فشل الفحص');
    const data = await res.json();
    const nextMap = {};
    let newSeriesCount = 0;
    for (const u of data.updates || []) {
      nextMap[u.key] = u;
      if (u.unreadCount > 0) newSeriesCount += 1;
    }
    libraryUpdatesMap = nextMap;
    lastUpdatesCheckTs = Date.now();
    try {
      localStorage.setItem(LIB_UPDATES_KEY, JSON.stringify({ ts: lastUpdatesCheckTs, map: libraryUpdatesMap }));
    } catch {}
    syncLibraryUpdatesBadge();
    if (state.activeView === 'library') renderLibraryView();
    if (!silent) {
      showToast(
        newSeriesCount > 0
          ? `لديك فصول جديدة في ${newSeriesCount} أعمال تتابعها`
          : 'مكتبتك محدّثة بالكامل — لا توجد فصول جديدة حالياً'
      );
    } else if (newSeriesCount > 0 && !silentUpdatesToastShown) {
      silentUpdatesToastShown = true;
      showToast(`تتوفر فصول جديدة لـ ${newSeriesCount} أعمال في مكتبتك`);
    }
  } catch {
    if (!silent) showToast('تعذر فحص الفصول الجديدة حالياً', true);
  } finally {
    if (ui.libCheckUpdatesBtn) {
      ui.libCheckUpdatesBtn.disabled = false;
      setBtnIco(ui.libCheckUpdatesBtn, 'bell', 'فحص الفصول الجديدة');
    }
  }
}

ui.libCheckUpdatesBtn?.addEventListener('click', () => checkLibraryUpdates({ silent: false }));

syncOfflineLibraryUi();
syncLibraryUpdatesBadge();
setTimeout(() => {
  if (Date.now() - lastUpdatesCheckTs > 30 * 60 * 1000) {
    checkLibraryUpdates({ silent: true });
  }
}, 4500);

// ==================== PHASE 5: COMMUNITY (RATINGS, SPOILER COMMENTS, LIKES, WEEKLY PICK & STREAK) ====================

function syncReaderOfflineBtn(url) {
  if (!ui.readerSaveOfflineBtn) return;
  const saved = isChapterSavedOffline(url);
  setBtnIco(ui.readerSaveOfflineBtn, saved ? 'check' : 'download', saved ? 'محفوظ' : 'أوفلاين');
}

function computeReaderStats() {
  const timestamps = Object.values(userState.data.readChapters || {})
    .map(Number)
    .filter((t) => Number.isFinite(t) && t > 0);
  const totalChapters = timestamps.length;
  const hours = totalChapters > 0 ? (totalChapters * 0.1).toFixed(1) : '0';

  if (!timestamps.length) return { streakDays: 0, readingHours: hours };
  const dayKeys = new Set(
    timestamps.map((ts) => {
      const d = new Date(ts);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })
  );
  let streak = 0;
  const cursor = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!dayKeys.has(fmt(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dayKeys.has(fmt(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3650) break;
  }
  return { streakDays: streak, readingHours: hours };
}

function formatRelativeTimeAr(isoStr) {
  const ts = new Date(isoStr).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} د`;
  if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)} س`;
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return `منذ ${days} يوم`;
  return new Date(ts).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
}

function renderCommentsInto(container, comments, onDelete) {
  if (!container) return;
  container.innerHTML = '';
  if (!comments.length) {
    const empty = document.createElement('p');
    empty.className = 'hint-text';
    empty.textContent = 'لا توجد تعليقات بعد — كن أول من يشارك رأيه!';
    container.appendChild(empty);
    return;
  }
  const frag = document.createDocumentFragment();
  for (const c of comments) {
    const card = document.createElement('div');
    card.className = 'comment-item';

    const head = document.createElement('div');
    head.className = 'comment-head';

    const author = document.createElement('div');
    author.className = 'comment-author';
    const av = document.createElement('span');
    av.className = 'comment-avatar';
    av.style.background = /^#[0-9a-f]{3,8}$/i.test(c.avatarColor || '') ? c.avatarColor : '#e11d48';
    av.textContent = String(c.displayName || 'ق').trim().charAt(0).toUpperCase();
    const nameEl = document.createElement('span');
    nameEl.textContent = c.displayName || 'قارئ';
    const timeEl = document.createElement('span');
    timeEl.className = 'comment-time';
    timeEl.textContent = formatRelativeTimeAr(c.createdAt);
    author.append(av, nameEl, timeEl);
    head.appendChild(author);

    if (c.canDelete) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost';
      delBtn.style.cssText = 'min-height:26px; padding:2px 8px; font-size:11px; color:#fda4af;';
      delBtn.textContent = 'حذف';
      delBtn.addEventListener('click', () => onDelete(c.id));
      head.appendChild(delBtn);
    }

    const bodyEl = document.createElement('div');
    bodyEl.className = c.hasSpoiler ? 'comment-body spoiler-hidden' : 'comment-body';
    bodyEl.textContent = c.body;

    card.appendChild(head);
    if (c.hasSpoiler) {
      const revBtn = document.createElement('button');
      revBtn.type = 'button';
      revBtn.className = 'spoiler-reveal-btn';
      setBtnIco(revBtn, 'triangle-alert', 'تحذير حرق — اضغط للإظهار', 'ico ico-sm');
      const reveal = () => {
        bodyEl.classList.remove('spoiler-hidden');
        revBtn.remove();
      };
      revBtn.addEventListener('click', reveal);
      bodyEl.addEventListener('click', reveal, { once: true });
      card.appendChild(revBtn);
    }
    card.appendChild(bodyEl);
    frag.appendChild(card);
  }
  container.appendChild(frag);
}

// Series Ratings & Comments
const communityState = {
  seriesKey: '',
  seriesComments: [],
  chapterKey: '',
  chapterComments: [],
  chapterLiked: false,
  weeklyData: null,
  weeklyDismissed: false,
};

function renderSeriesRatingUi(data) {
  if (!ui.seriesRatingSummary || !ui.seriesStarPicker) return;
  const avg = Number(data?.average) || 0;
  const cnt = Number(data?.count) || 0;
  const my = Number(data?.myScore) || 0;
  ui.seriesRatingSummary.textContent = cnt > 0
    ? `متوسط التقييم: ${avg} / 5 (${numFmt.format(cnt)} تقييم)${my ? ` • تقييمك: ${my} ★` : ''}`
    : 'لا توجد تقييمات بعد — كن أول من يقيّم!';
  ui.seriesStarPicker.querySelectorAll('.star-btn').forEach((btn) => {
    const s = Number(btn.dataset.star);
    btn.classList.toggle('filled', s <= (my || Math.round(avg)));
  });
}

async function loadSeriesCommunity(item, sToken) {
  const key = getSeriesLibraryKey(item);
  communityState.seriesKey = key;
  communityState.seriesComments = [];
  const tabBtn = ui.mdSeriesSubTabs?.querySelector('[data-series-tab="comments"]');
  if (tabBtn) tabBtn.textContent = 'التعليقات';
  if (!key) return;

  try {
    const [rRes, cRes] = await Promise.all([
      fetch(`/api/community/ratings?key=${encodeURIComponent(key)}`),
      fetch(`/api/community/comments?type=series&key=${encodeURIComponent(key)}`),
    ]);
    if (sToken !== mdCatalog.seriesLoadToken) return;
    if (rRes.ok) renderSeriesRatingUi(await rRes.json());
    if (cRes.ok) {
      const cData = await cRes.json();
      communityState.seriesComments = cData.comments || [];
      if (tabBtn && cData.total > 0) tabBtn.textContent = `التعليقات (${numFmt.format(cData.total)})`;
      renderCommentsInto(ui.seriesCommentsList, communityState.seriesComments, deleteSeriesComment);
    }
  } catch {}
}

async function deleteSeriesComment(id) {
  try {
    const res = await fetch(`/api/community/comments?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error();
    communityState.seriesComments = communityState.seriesComments.filter((c) => c.id !== id);
    renderCommentsInto(ui.seriesCommentsList, communityState.seriesComments, deleteSeriesComment);
    showToast('تم حذف التعليق ✓');
  } catch {
    showToast('تعذر حذف التعليق', true);
  }
}

ui.seriesStarPicker?.addEventListener('click', async (e) => {
  const btn = e.target.closest('.star-btn');
  if (!btn || !communityState.seriesKey) return;
  if (!userState.user) {
    showToast('سجّل الدخول أولاً لتقييم العمل');
    openAuthModal('login');
    return;
  }
  const score = Number(btn.dataset.star);
  try {
    const res = await fetch('/api/community/ratings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: communityState.seriesKey, score }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'تعذر حفظ التقييم');
    renderSeriesRatingUi(data);
    showToast(`تم حفظ تقييمك (${score} ★) ✓`);
  } catch (err) {
    showToast(err.message || 'تعذر حفظ التقييم', true);
  }
});

ui.seriesCommentForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!communityState.seriesKey) return;
  if (!userState.user) {
    showToast('سجّل الدخول أولاً لكتابة تعليق');
    openAuthModal('login');
    return;
  }
  const body = (ui.seriesCommentInput?.value || '').trim();
  if (body.length < 2) {
    showToast('اكتب تعليقاً قصيراً أولاً', true);
    return;
  }
  ui.seriesCommentSubmitBtn.disabled = true;
  try {
    const res = await fetch('/api/community/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'series',
        key: communityState.seriesKey,
        body,
        hasSpoiler: Boolean(ui.seriesCommentSpoiler?.checked),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'تعذر إرسال التعليق');
    ui.seriesCommentInput.value = '';
    if (ui.seriesCommentSpoiler) ui.seriesCommentSpoiler.checked = false;
    communityState.seriesComments.unshift(data.comment);
    renderCommentsInto(ui.seriesCommentsList, communityState.seriesComments, deleteSeriesComment);
    showToast('تم نشر تعليقك ✓');
  } catch (err) {
    showToast(err.message || 'تعذر إرسال التعليق', true);
  } finally {
    ui.seriesCommentSubmitBtn.disabled = false;
  }
});

// In-Reader Chapter Like & Comments Drawer
function openChapterCommentsDrawer(open) {
  if (!ui.chapterCommentsDrawer) return;
  const shouldOpen = Boolean(open);
  ui.chapterCommentsDrawer.classList.toggle('closed', !shouldOpen);
  ui.chapterCommentsBackdrop?.classList.toggle('hidden', !shouldOpen);
  if (shouldOpen) {
    openPageThumbsDrawer(false);
    closeReaderDisplayPopover();
    closeSwitchSourceMenu();
  }
}

async function loadChapterCommunityState(chapterUrl) {
  const key = String(chapterUrl || '').trim().replace(/\/+$/, '');
  communityState.chapterKey = key;
  communityState.chapterComments = [];
  if (ui.readerLikeCount) ui.readerLikeCount.textContent = '0';
  if (ui.readerCommentsCount) ui.readerCommentsCount.textContent = '0';
  ui.readerLikeBtn?.classList.remove('liked');
  syncReaderLikeIcon(false);
  if (!key || key.startsWith('local://')) return;

  try {
    const [lRes, cRes] = await Promise.all([
      fetch(`/api/community/chapter-like?key=${encodeURIComponent(key)}`),
      fetch(`/api/community/comments?type=chapter&key=${encodeURIComponent(key)}`),
    ]);
    if (communityState.chapterKey !== key) return;
    if (lRes.ok) {
      const lData = await lRes.json();
      communityState.chapterLiked = Boolean(lData.liked);
      if (ui.readerLikeCount) ui.readerLikeCount.textContent = numFmt.format(lData.count || 0);
      ui.readerLikeBtn?.classList.toggle('liked', communityState.chapterLiked);
      syncReaderLikeIcon(communityState.chapterLiked);
    }
    if (cRes.ok) {
      const cData = await cRes.json();
      communityState.chapterComments = cData.comments || [];
      if (ui.readerCommentsCount) ui.readerCommentsCount.textContent = numFmt.format(cData.total || 0);
      if (ui.chapterCommentsDrawerTitle) {
        setBtnIco(ui.chapterCommentsDrawerTitle, 'message-square', `تعليقات الفصل (${numFmt.format(cData.total || 0)})`);
      }
      renderCommentsInto(ui.chapterCommentsList, communityState.chapterComments, deleteChapterComment);
    }
  } catch {}
}

async function deleteChapterComment(id) {
  try {
    const res = await fetch(`/api/community/comments?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error();
    communityState.chapterComments = communityState.chapterComments.filter((c) => c.id !== id);
    if (ui.readerCommentsCount) ui.readerCommentsCount.textContent = numFmt.format(communityState.chapterComments.length);
    renderCommentsInto(ui.chapterCommentsList, communityState.chapterComments, deleteChapterComment);
    showToast('تم حذف التعليق ✓');
  } catch {
    showToast('تعذر حذف التعليق', true);
  }
}

ui.readerLikeBtn?.addEventListener('click', async () => {
  if (!communityState.chapterKey || communityState.chapterKey.startsWith('local://')) return;
  if (!userState.user) {
    showToast('سجّل الدخول للإعجاب بالفصل');
    openAuthModal('login');
    return;
  }
  try {
    const res = await fetch('/api/community/chapter-like', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: communityState.chapterKey }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'تعذر التحديث');
    communityState.chapterLiked = Boolean(data.liked);
    if (ui.readerLikeCount) ui.readerLikeCount.textContent = numFmt.format(data.count || 0);
    ui.readerLikeBtn.classList.toggle('liked', communityState.chapterLiked);
    syncReaderLikeIcon(communityState.chapterLiked);
  } catch (err) {
    showToast(err.message || 'تعذر تسجيل الإعجاب', true);
  }
});

ui.readerCommentsBtn?.addEventListener('click', () => {
  const isClosed = ui.chapterCommentsDrawer?.classList.contains('closed');
  openChapterCommentsDrawer(isClosed);
});
ui.closeChapterCommentsBtn?.addEventListener('click', () => openChapterCommentsDrawer(false));
ui.chapterCommentsBackdrop?.addEventListener('click', () => openChapterCommentsDrawer(false));

ui.chapterCommentForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!communityState.chapterKey || communityState.chapterKey.startsWith('local://')) return;
  if (!userState.user) {
    showToast('سجّل الدخول لكتابة تعليق على الفصل');
    openAuthModal('login');
    return;
  }
  const body = (ui.chapterCommentInput?.value || '').trim();
  if (body.length < 2) {
    showToast('اكتب تعليقاً قصيراً أولاً', true);
    return;
  }
  ui.chapterCommentSubmitBtn.disabled = true;
  try {
    const res = await fetch('/api/community/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'chapter',
        key: communityState.chapterKey,
        body,
        hasSpoiler: Boolean(ui.chapterCommentSpoiler?.checked),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'تعذر إرسال التعليق');
    ui.chapterCommentInput.value = '';
    if (ui.chapterCommentSpoiler) ui.chapterCommentSpoiler.checked = false;
    communityState.chapterComments.unshift(data.comment);
    if (ui.readerCommentsCount) ui.readerCommentsCount.textContent = numFmt.format(communityState.chapterComments.length);
    renderCommentsInto(ui.chapterCommentsList, communityState.chapterComments, deleteChapterComment);
    showToast('تم نشر تعليقك ✓');
  } catch (err) {
    showToast(err.message || 'تعذر إرسال التعليق', true);
  } finally {
    ui.chapterCommentSubmitBtn.disabled = false;
  }
});

// Homepage Weekly Spotlight Vote ("عمل الأسبوع")
function syncWeeklyPickVisibility(onDefaultComplete) {
  if (!ui.weeklyPickSection) return;
  const show = Boolean(onDefaultComplete && !communityState.weeklyDismissed && communityState.weeklyData?.nominees?.length);
  ui.weeklyPickSection.classList.toggle('hidden', !show);
}

function renderWeeklyPick(data) {
  communityState.weeklyData = data;
  if (!ui.weeklyPickGrid || !data?.nominees?.length) return;
  const total = Math.max(0, Number(data.totalVotes) || 0);
  if (ui.weeklyPickMeta) {
    ui.weeklyPickMeta.textContent = total > 0
      ? `إجمالي الأصوات هذا الأسبوع: ${numFmt.format(total)} • اختر عملك المفضل`
      : 'صوّت لعملك المفضل هذا الأسبوع (صوت واحد لكل حساب)';
  }
  ui.weeklyPickGrid.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const nom of data.nominees) {
    const voted = data.myVote === nom.key;
    const pct = total > 0 ? Math.round(((nom.votes || 0) / total) * 100) : 0;
    const card = document.createElement('div');
    card.className = voted ? 'weekly-nominee-card voted' : 'weekly-nominee-card';

    const top = document.createElement('div');
    top.className = 'weekly-nominee-top';
    if (isSafeImageSrc(nom.coverUrl)) {
      const img = document.createElement('img');
      img.className = 'weekly-nominee-thumb';
      img.src = nom.coverUrl;
      img.alt = nom.arTitle || nom.title;
      img.loading = 'lazy';
      top.appendChild(img);
    }
    const title = document.createElement('div');
    title.className = 'weekly-nominee-title';
    title.textContent = nom.arTitle || nom.title;
    top.appendChild(title);

    const track = document.createElement('div');
    track.className = 'weekly-vote-track';
    const fill = document.createElement('div');
    fill.className = 'weekly-vote-fill';
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const foot = document.createElement('div');
    foot.className = 'weekly-vote-foot';
    const pctTxt = document.createElement('span');
    pctTxt.textContent = total > 0 ? `${pct}% (${numFmt.format(nom.votes || 0)})` : '0 صوت';
    const voteBtn = document.createElement('button');
    voteBtn.type = 'button';
    voteBtn.className = 'weekly-vote-btn';
    voteBtn.textContent = voted ? '✓ صوتك' : 'صوّت';
    voteBtn.addEventListener('click', () => submitWeeklyVote(nom.key));
    foot.append(pctTxt, voteBtn);

    card.append(top, track, foot);
    frag.appendChild(card);
  }
  ui.weeklyPickGrid.appendChild(frag);
  syncHeroVisibility();
}

async function submitWeeklyVote(seriesKey) {
  if (!userState.user) {
    showToast('سجّل الدخول للتصويت لعمل الأسبوع');
    openAuthModal('login');
    return;
  }
  try {
    const res = await fetch('/api/community/weekly-pick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesKey }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'تعذر تسجيل التصويت');
    renderWeeklyPick(data);
    showToast('تم تسجيل صوتك لعمل الأسبوع');
  } catch (err) {
    showToast(err.message || 'تعذر التصويت', true);
  }
}

ui.weeklyPickToggleBtn?.addEventListener('click', () => {
  communityState.weeklyDismissed = true;
  ui.weeklyPickSection?.classList.add('hidden');
});

fetch('/api/community/weekly-pick')
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => { if (d?.nominees?.length) renderWeeklyPick(d); })
  .catch(() => {});

// ==================== PWA INSTALL BUTTON (1-TAP CHROME/ANDROID/PC + IOS GUIDE) ====================

let deferredInstallPrompt = null;

function isRunningStandalonePwa() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function syncInstallButtonsVisibility() {
  const hide = isRunningStandalonePwa();
  ui.topbarInstallBtn?.classList.toggle('hidden', hide);
  ui.homeInstallBtn?.classList.toggle('hidden', hide);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  syncInstallButtonsVisibility();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  ui.topbarInstallBtn?.classList.add('hidden');
  ui.homeInstallBtn?.classList.add('hidden');
  ui.installAppModal?.classList.add('hidden');
  showToast('تم تثبيت مانغا موشن كتطبيق على جهازك بنجاح ✓');
});

function detectInAppBrowser(ua = navigator.userAgent || '') {
  if (/Instagram/i.test(ua)) return { isInApp: true, appName: 'Instagram' };
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { isInApp: true, appName: 'Facebook' };
  if (/Messenger/i.test(ua)) return { isInApp: true, appName: 'Messenger' };
  if (/BytedanceWebview|Musical_ly|TikTok/i.test(ua)) return { isInApp: true, appName: 'TikTok' };
  if (/Snapchat/i.test(ua)) return { isInApp: true, appName: 'Snapchat' };
  if (/WhatsApp/i.test(ua)) return { isInApp: true, appName: 'WhatsApp' };
  if (/Telegram/i.test(ua)) return { isInApp: true, appName: 'Telegram' };
  if (/Twitter/i.test(ua)) return { isInApp: true, appName: 'X (Twitter)' };
  if (/Line\//i.test(ua)) return { isInApp: true, appName: 'LINE' };
  if (/Android/i.test(ua) && /;\s*wv\)/i.test(ua)) return { isInApp: true, appName: 'متصفح داخل تطبيق' };
  return { isInApp: false, appName: '' };
}

function openInstallGuideModal() {
  if (!ui.installAppModal || !ui.installGuideBody) return;
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const inApp = detectInAppBrowser(ua);
  const targetBrowser = isIos ? 'Safari' : 'Google Chrome';

  ui.installGuideBody.innerHTML = '';

  // Prominent warning if opened inside Instagram / Facebook / TikTok / etc. in-app browser
  if (inApp.isInApp) {
    const alertBox = document.createElement('div');
    alertBox.className = 'install-guide-alert';
    const strong = document.createElement('strong');
    strong.className = 'inline-ico-head';
    strong.append(mkIco('triangle-alert', 'ico ico-sm'), document.createTextNode(` أنت تفتح الموقع داخل ${inApp.appName}`));
    const desc = document.createElement('p');
    desc.textContent = `متصفح ${inApp.appName} الداخلي لا يُظهر خيار «تثبيت التطبيق». افتح الموقع في ${targetBrowser} أولاً ثم ثبّته بضغطة واحدة.`;
    alertBox.append(strong, desc);
    ui.installGuideBody.appendChild(alertBox);
  }

  const steps = inApp.isInApp
    ? isIos
      ? [
          '1. اضغط على القائمة (⋯ أو أيقونة البوصلة) واختر «فتح في Safari» (Open in Safari).',
          '2. بعد الفتح في Safari، اضغط زر المشاركة (Share) ثم اختر «إضافة إلى الشاشة الرئيسية».',
          '3. اضغط «إضافة» وسيظهر مانغا موشن كتطبيق مستقل على شاشتك.',
        ]
      : [
          '1. اضغط على النقاط الثلاث (⋮) في أعلى الشاشة واختر «فتح في Chrome» (Open in Chrome).',
          '2. بعد الفتح في Chrome، اضغط زر «تثبيت» في الموقع أو من قائمة (⋮) ← «تثبيت التطبيق».',
          '3. أكّد التثبيت ليظهر مانغا موشن فوراً على شاشة هاتفك.',
        ]
    : isIos
      ? [
          '1. اضغط على زر المشاركة (Share) في الشريط السفلي لمتصفح Safari.',
          '2. مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).',
          '3. اضغط «إضافة» وسيظهر مانغا موشن كتطبيق مستقل على شاشتك.',
        ]
      : isAndroid
        ? [
            '1. افتح قائمة المتصفح (⋮) في الزاوية العلوية من Google Chrome.',
            '2. اختر «تثبيت التطبيق» (Install app) أو «إضافة إلى الشاشة الرئيسية».',
            '3. أكّد التثبيت ليظهر التطبيق فوراً على هاتفك بدون شريط المتصفح.',
          ]
        : [
            '1. في متصفح Chrome أو Edge على الكمبيوتر، اضغط أيقونة التثبيت الموجودة في طرف شريط العنوان بالأعلى.',
            '2. أو افتح قائمة المتصفح (⋮) ← «حفظ ومشاركة» ← «تثبيت مانغا موشن».',
            '3. سيُفتح التطبيق في نافذة مستقلة مع أيقونة على سطح المكتب.',
          ];

  for (const text of steps) {
    const div = document.createElement('div');
    div.className = 'install-guide-step';
    div.textContent = text;
    ui.installGuideBody.appendChild(div);
  }

  // Always show a clear "Make sure you're in Chrome/Safari" note when not already showing the in-app alert
  if (!inApp.isInApp) {
    const tip = document.createElement('div');
    tip.className = 'install-guide-tip';
    tip.textContent = isIos
      ? 'تنبيه: في حال لم تجد خيار «إضافة إلى الشاشة الرئيسية»، تأكد أنك فاتح الموقع في متصفح Safari وليس داخل Instagram أو WhatsApp.'
      : isAndroid
        ? 'تنبيه: في حال لم تجد خيار «تثبيت التطبيق» في القائمة (⋮)، تأكد أنك فاتح الموقع في Google Chrome وليس داخل Instagram أو Facebook — اضغط (⋮) واختر «فتح في Chrome».'
        : 'تنبيه: ميزة التثبيت كتطبيق مدعومة في Google Chrome و Microsoft Edge و Brave.';
    ui.installGuideBody.appendChild(tip);
  }

  // Quick helper actions on mobile (Direct "Open in Chrome" intent on Android + Copy URL)
  if (inApp.isInApp || isAndroid || isIos) {
    const actions = document.createElement('div');
    actions.className = 'install-guide-actions';

    if (isAndroid && inApp.isInApp) {
      const openChromeLink = document.createElement('a');
      openChromeLink.className = 'btn btn-primary';
      const targetUrl = `${location.host}${location.pathname}${location.search}`;
      openChromeLink.href = `intent://${targetUrl}#Intent;scheme=https;package=com.android.chrome;end`;
      setBtnIco(openChromeLink, 'globe', 'فتح في Chrome مباشرةً');
      actions.appendChild(openChromeLink);
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-ghost';
    setBtnIco(copyBtn, 'copy', `نسخ الرابط لفتحه في ${targetBrowser}`);
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        showToast(`تم نسخ الرابط — الصقه في ${targetBrowser} ✓`);
      } catch {
        const tmp = document.createElement('input');
        tmp.value = location.href;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        tmp.remove();
        showToast(`تم نسخ الرابط — الصقه في ${targetBrowser} ✓`);
      }
    });
    actions.appendChild(copyBtn);
    ui.installGuideBody.appendChild(actions);
  }

  ui.installAppModal.classList.remove('hidden');
}

async function handleInstallAppClick() {
  if (isRunningStandalonePwa()) {
    showToast('التطبيق مثبت ومفتوح بالفعل ✓');
    return;
  }
  if (deferredInstallPrompt) {
    try {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        ui.topbarInstallBtn?.classList.add('hidden');
        ui.homeInstallBtn?.classList.add('hidden');
        showToast('جارٍ تثبيت تطبيق مانغا موشن ✓');
      } else {
        showToast('يمكنك التثبيت في أي وقت من هذا الزر');
      }
      return;
    } catch {}
  }
  openInstallGuideModal();
}

ui.topbarInstallBtn?.addEventListener('click', handleInstallAppClick);
ui.homeInstallBtn?.addEventListener('click', handleInstallAppClick);
ui.closeInstallModalBtn?.addEventListener('click', () => ui.installAppModal?.classList.add('hidden'));
ui.installModalDoneBtn?.addEventListener('click', () => ui.installAppModal?.classList.add('hidden'));
ui.installAppModal?.addEventListener('click', (e) => {
  if (e.target === ui.installAppModal) ui.installAppModal.classList.add('hidden');
});

syncInstallButtonsVisibility();

// ==================== INK & CINEMA UI CONTROLS (TOPBAR IMPORT, FILTER TRAY, READER SCENE POPOVER) ====================
const topbarImportBtn = $('topbarImportBtn');
const mdFiltersToggleBtn = $('mdFiltersToggleBtn');
const mdFiltersPanel = $('mdFiltersPanel');
const mdFilterCountBadge = $('mdFilterCountBadge');
const readerCinemaToolsBtn = $('readerCinemaToolsBtn');
const readerCinemaToolsPopover = $('readerCinemaToolsPopover');
const closeCinemaToolsBtn = $('closeCinemaToolsBtn');

function syncFilterToggleBadge() {
  const toggleBtn = document.getElementById('mdFiltersToggleBtn');
  const countBadge = document.getElementById('mdFilterCountBadge');
  if (!toggleBtn || !countBadge) return;
  const activeCount = (mdCatalog.format ? 1 : 0) + (mdCatalog.status ? 1 : 0) + (mdCatalog.tag ? 1 : 0);
  countBadge.textContent = String(activeCount);
  countBadge.classList.toggle('hidden', activeCount === 0);
  toggleBtn.classList.toggle('has-active', activeCount > 0);
}

topbarImportBtn?.addEventListener('click', () => {
  ui.quickImportSheet?.classList.remove('hidden');
  setTimeout(() => ui.mobileChapterUrlInput?.focus(), 60);
});

mdFiltersToggleBtn?.addEventListener('click', () => {
  if (!mdFiltersPanel) return;
  const open = mdFiltersPanel.classList.toggle('hidden') === false;
  mdFiltersToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
});

function setReaderToolsPopoverOpen(open) {
  if (!readerCinemaToolsPopover || !readerCinemaToolsBtn) return;
  readerCinemaToolsPopover.classList.toggle('hidden', !open);
  readerCinemaToolsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

readerCinemaToolsBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = readerCinemaToolsPopover?.classList.contains('hidden');
  setReaderToolsPopoverOpen(Boolean(willOpen));
});

closeCinemaToolsBtn?.addEventListener('click', () => setReaderToolsPopoverOpen(false));

document.addEventListener('click', (e) => {
  if (!readerCinemaToolsPopover || readerCinemaToolsPopover.classList.contains('hidden')) return;
  if (!readerCinemaToolsPopover.contains(e.target) && e.target !== readerCinemaToolsBtn) {
    setReaderToolsPopoverOpen(false);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && readerCinemaToolsPopover && !readerCinemaToolsPopover.classList.contains('hidden')) {
    setReaderToolsPopoverOpen(false);
  }
});

syncFilterToggleBadge();

// Overlay quick-mode switcher pills & mobile tools rail scroll cue
document.querySelectorAll('#startOverlay [data-overlay-mode]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const mode = btn.dataset.overlayMode;
    if (mode === 'interactive') ui.modeInteractiveBtn?.click();
    else if (mode === 'scroll') ui.modeScrollBtn?.click();
    else if (mode === 'classic') ui.modeClassicBtn?.click();
    ui.startOverlay?.classList.add('hidden');
  });
});

document.querySelector('#startOverlay [data-overlay-action="tools"]')?.addEventListener('click', (e) => {
  e.stopPropagation();
  setReaderToolsPopoverOpen(true);
});

const readerToolsRail = $('readerToolsRail');
const readerRailMoreBtn = $('readerRailMoreBtn');

function syncReaderRailCue() {
  if (!readerToolsRail || !readerRailMoreBtn) return;
  const maxScroll = Math.max(0, readerToolsRail.scrollWidth - readerToolsRail.clientWidth);
  if (maxScroll < 16) {
    readerRailMoreBtn.classList.add('is-end');
    return;
  }
  // In RTL horizontal containers, scrollLeft is negative (0 -> -maxScroll) in Chrome/Safari/Firefox
  const scrolledDist = Math.abs(readerToolsRail.scrollLeft);
  readerRailMoreBtn.classList.toggle('is-end', scrolledDist >= maxScroll - 24);
}

readerRailMoreBtn?.addEventListener('click', () => {
  if (!readerToolsRail) return;
  const step = Math.max(180, Math.round(readerToolsRail.clientWidth * 0.72));
  readerToolsRail.scrollBy({ left: -step, behavior: 'smooth' });
  setTimeout(syncReaderRailCue, 340);
});

readerToolsRail?.addEventListener('scroll', syncReaderRailCue, { passive: true });
window.addEventListener('resize', syncReaderRailCue, { passive: true });
if (readerToolsRail && typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(syncReaderRailCue).observe(readerToolsRail);
}
setTimeout(syncReaderRailCue, 400);

// ===================== Zero-Touch Auto-Update (Web + Installed PWA) =====================
// Guarantees every visitor receives new deployments automatically:
// 1) Service Worker is registered with updateViaCache:'none' and checked on open/resume/online + periodically.
// 2) New SW versions call skipWaiting() + clients.claim() (see public/sw.js).
// 3) A tiny /api/version build-id check catches deployments that did not change sw.js bytes.
// 4) When an update is detected we refresh caches and reload in-place — no manual refresh or reinstall.
//    If the user is mid-chapter, the reload waits until they leave the reader so reading is never interrupted.
const AUTO_UPDATE_RELOAD_GUARD_KEY = 'mm_auto_update_reload_at';
const AUTO_UPDATE_POLL_MS = 120000;
const AUTO_UPDATE_SUPPORTED =
  'serviceWorker' in navigator &&
  (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost');

let swRegistration = null;
let currentBuildId = null;
let bootedOffline = navigator.onLine === false;
let autoUpdateReloading = false;
let autoUpdateTimer = null;
let pendingUpdateOpts = null;
let lastUpdateCheckAt = 0;
let updateCheckInFlight = false;
let hadServiceWorkerController = AUTO_UPDATE_SUPPORTED ? Boolean(navigator.serviceWorker.controller) : false;

function isReaderScreenOpen() {
  return Boolean(ui.readerView && !ui.readerView.classList.contains('hidden'));
}

function performAutoUpdateReload({ refreshShell = false } = {}) {
  if (autoUpdateReloading) return;
  let lastReloadAt = 0;
  try {
    lastReloadAt = Number(sessionStorage.getItem(AUTO_UPDATE_RELOAD_GUARD_KEY) || 0);
  } catch {}
  if (Date.now() - lastReloadAt < 15000) return; // hard loop guard
  autoUpdateReloading = true;
  pendingUpdateOpts = null;
  clearTimeout(autoUpdateTimer);
  autoUpdateTimer = null;
  try {
    sessionStorage.setItem(AUTO_UPDATE_RELOAD_GUARD_KEY, String(Date.now()));
  } catch {}
  if (refreshShell) {
    try {
      navigator.serviceWorker?.controller?.postMessage({ type: 'REFRESH_SHELL' });
    } catch {}
  }
  location.reload();
}

function scheduleAutoUpdateApply(opts = {}) {
  if (autoUpdateReloading) return;
  // Backgrounded tabs / installed PWAs: reload invisibly right away.
  if (document.visibilityState === 'hidden') {
    performAutoUpdateReload(opts);
    return;
  }
  // Never interrupt an active reading session — defer until the reader is closed.
  if (isReaderScreenOpen()) {
    pendingUpdateOpts = { ...(pendingUpdateOpts || {}), ...opts };
    return;
  }
  if (autoUpdateTimer) return;
  try {
    showToast('جارٍ تحديث مانغا موشن تلقائياً لآخر نسخة…');
  } catch {}
  autoUpdateTimer = setTimeout(() => {
    autoUpdateTimer = null;
    if (isReaderScreenOpen() && document.visibilityState !== 'hidden') {
      pendingUpdateOpts = { ...(pendingUpdateOpts || {}), ...opts };
      return;
    }
    performAutoUpdateReload(opts);
  }, 650);
}

function flushPendingAutoUpdate() {
  if (!pendingUpdateOpts || autoUpdateReloading || isReaderScreenOpen()) return;
  const opts = pendingUpdateOpts;
  pendingUpdateOpts = null;
  scheduleAutoUpdateApply(opts);
}

async function fetchDeployedBuildId() {
  try {
    const res = await fetch('/api/version?_=' + Date.now(), { cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.build === 'string' && data.build ? data.build : null;
  } catch {
    return null;
  }
}

async function checkForAutoUpdate({ force = false } = {}) {
  if (!AUTO_UPDATE_SUPPORTED || autoUpdateReloading || updateCheckInFlight) return;
  const now = Date.now();
  if (!force && now - lastUpdateCheckAt < 15000) return;
  lastUpdateCheckAt = now;
  updateCheckInFlight = true;
  try {
    // Ask the browser to re-fetch /sw.js; a byte change installs + activates the new worker.
    if (swRegistration) {
      try {
        await swRegistration.update();
      } catch {}
    }
    // Compare live deployment build with the one this page booted with.
    const build = await fetchDeployedBuildId();
    if (!build) return;
    if (!currentBuildId) {
      currentBuildId = build;
      if (bootedOffline) {
        // Page may have booted from an older offline cache — refresh once now that we're online.
        bootedOffline = false;
        scheduleAutoUpdateApply({ refreshShell: true });
      }
      return;
    }
    if (build !== currentBuildId) {
      scheduleAutoUpdateApply({ refreshShell: true });
    }
  } finally {
    updateCheckInFlight = false;
  }
}

if (AUTO_UPDATE_SUPPORTED) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadServiceWorkerController) {
      // First-ever service worker claiming this page — the page itself is already fresh.
      hadServiceWorkerController = true;
      return;
    }
    // A new version of the Service Worker took control: switch to the new build now.
    scheduleAutoUpdateApply({ refreshShell: false });
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        swRegistration = reg;
        if (reg.waiting) {
          try {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } catch {}
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              try {
                installing.postMessage({ type: 'SKIP_WAITING' });
              } catch {}
            }
          });
        });
        checkForAutoUpdate({ force: true });
      })
      .catch(() => {});
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForAutoUpdate({ force: true });
    } else if (pendingUpdateOpts && !isReaderScreenOpen()) {
      performAutoUpdateReload(pendingUpdateOpts);
    }
  });
  window.addEventListener('focus', () => checkForAutoUpdate());
  window.addEventListener('online', () => checkForAutoUpdate({ force: true }));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) checkForAutoUpdate({ force: true });
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') checkForAutoUpdate();
  }, AUTO_UPDATE_POLL_MS);
}

// Match canvas aspect ratio cleanly to Mobile Portrait (9:16) vs Desktop Landscape (16:9)
syncResponsiveCanvasAspect();

// Initialize primary Classic reader default + wire dismissible Cinema Mode discovery banner
const CINEMA_PROMO_KEY = 'mm_cinema_promo_dismissed_v1';
const classicCinemaPromo = $('classicCinemaPromo');
function syncCinemaPromoBanner() {
  if (!classicCinemaPromo) return;
  let dismissed = false;
  try { dismissed = localStorage.getItem(CINEMA_PROMO_KEY) === '1'; } catch {}
  classicCinemaPromo.classList.toggle('hidden', dismissed);
}
function dismissCinemaPromo() {
  try { localStorage.setItem(CINEMA_PROMO_KEY, '1'); } catch {}
  classicCinemaPromo?.classList.add('hidden');
}
$('promoDismissBtn')?.addEventListener('click', dismissCinemaPromo);
$('promoTryAutoBtn')?.addEventListener('click', () => {
  dismissCinemaPromo();
  setReadingMode('auto', { autoStart: true });
});
$('promoTryInteractiveBtn')?.addEventListener('click', () => {
  dismissCinemaPromo();
  setReadingMode('interactive', { autoStart: true });
});
syncCinemaPromoBanner();
setReadingMode('classic', { persistSeries: false });

// Unlock mobile iOS/Android Web Audio seamlessly on first user gesture
audio.unlockOnFirstGesture?.();

// Restore active account session (if signed in)
bootstrapAuthSession();
refreshContinueButtons();

// Load admin-managed site config (announcement, maintenance, disabled sources, optional live badge)
let latestSiteConfig = null;
function applyMaintenanceGate() {
  const ov = document.getElementById('maintenanceOverlay');
  const txt = document.getElementById('maintenanceMsgText');
  if (!ov || !latestSiteConfig?.maintenance) return;
  const shouldBlock = Boolean(latestSiteConfig.maintenance.enabled) && !Boolean(userState.user?.isAdmin);
  ov.classList.toggle('hidden', !shouldBlock);
  if (txt && latestSiteConfig.maintenance.message) {
    txt.textContent = latestSiteConfig.maintenance.message;
  }
}

(async function loadSiteConfigAndPresence() {
  const bar = document.getElementById('siteAnnouncementBar');
  const txtEl = document.getElementById('siteAnnouncementText');
  const linkEl = document.getElementById('siteAnnouncementLink');
  const dismissBtn = document.getElementById('dismissAnnouncementBtn');
  try {
    const res = await fetch('/api/site/config');
    if (res.ok) {
      const data = await res.json();
      latestSiteConfig = data;
      applyMaintenanceGate();

      // Apply source kill-switches from admin panel
      const disabledSources = new Set(data?.features?.disabledSources || []);
      if (disabledSources.size) {
        document.querySelectorAll('#mdSourceTabs [data-source]').forEach((tab) => {
          const s = tab.dataset.source;
          if (disabledSources.has(s)) tab.classList.add('hidden');
        });
      }

      // Optional public live visitors badge
      const liveBadge = document.getElementById('publicLiveBadge');
      const liveText = document.getElementById('publicLiveText');
      if (liveBadge && liveText && data?.features?.showLiveVisitors && data?.liveCount) {
        liveText.textContent = `${data.liveCount.onlineNow || 1} متصل الآن`;
        liveBadge.classList.remove('hidden');
      }

      // Announcement banner
      const ann = data?.announcement;
      if (bar && txtEl && ann?.enabled && ann.text) {
        const stamp = String(ann.updatedAt || ann.text);
        let dismissed = false;
        try { dismissed = localStorage.getItem('mm_dismissed_ann') === stamp; } catch {}
        if (!dismissed) {
          const tone = ['crimson', 'info', 'amber', 'emerald'].includes(ann.tone) ? ann.tone : 'crimson';
          bar.className = `site-announcement tone-${tone}`;
          txtEl.textContent = ann.text;
          let safeHref = '';
          if (ann.linkUrl && !/[\x00-\x1f\\]/.test(ann.linkUrl)) {
            if (ann.linkUrl.startsWith('/') && !ann.linkUrl.startsWith('//')) {
              try {
                const u = new URL(ann.linkUrl, 'https://x.invalid');
                if (u.origin === 'https://x.invalid') safeHref = `${u.pathname}${u.search}${u.hash}`;
              } catch {}
            } else if (/^https?:\/\//i.test(ann.linkUrl)) {
              safeHref = ann.linkUrl;
            }
          }
          if (linkEl && safeHref) {
            linkEl.href = safeHref;
            linkEl.textContent = ann.linkLabel || 'التفاصيل';
            linkEl.classList.remove('hidden');
          } else if (linkEl) {
            linkEl.classList.add('hidden');
          }
          dismissBtn?.addEventListener('click', () => {
            bar.classList.add('hidden');
            try { localStorage.setItem('mm_dismissed_ann', stamp); } catch {}
          });
        }
      }
    }
  } catch {}

  // Anonymous Real-Time Visitor Heartbeat (every 45s while tab visible)
  let vid = '';
  try {
    vid = sessionStorage.getItem('mm_vid') || '';
    if (!vid) {
      vid = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem('mm_vid', vid);
    }
  } catch {
    vid = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function sendPresencePing() {
    if (document.hidden || !vid) return;
    let view = 'home';
    let title = '';
    if (ui.readerView && !ui.readerView.classList.contains('hidden')) {
      view = 'reader';
      title = ui.chapterTitle?.textContent?.trim() || '';
    } else if (ui.libraryView && !ui.libraryView.classList.contains('hidden')) {
      view = 'library';
    } else if (ui.mdChaptersView && !ui.mdChaptersView.classList.contains('hidden')) {
      view = 'series';
      title = ui.mdSelectedTitle?.textContent?.trim() || '';
    }
    fetch('/api/presence/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vid, view, title }),
      keepalive: true,
    }).catch(() => {});
  }

  setTimeout(sendPresencePing, 1200);
  setInterval(sendPresencePing, 45000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sendPresencePing();
  });
})();

// User Content Reports Modal (Reader + Series Detail)
const reportState = { targetType: 'chapter', targetTitle: '', targetUrl: '' };
function openReportModal({ targetType, targetTitle, targetUrl }) {
  const modal = document.getElementById('reportModal');
  const lbl = document.getElementById('reportTargetLabel');
  const note = document.getElementById('reportNoteInput');
  if (!modal) return;
  reportState.targetType = targetType || 'chapter';
  reportState.targetTitle = String(targetTitle || '').trim() || 'محتوى على مانغا موشن';
  reportState.targetUrl = String(targetUrl || '').trim();
  if (lbl) lbl.textContent = `الإبلاغ عن: ${reportState.targetTitle}`;
  if (note) note.value = '';
  modal.classList.remove('hidden');
}

document.getElementById('readerReportBtn')?.addEventListener('click', () => {
  openReportModal({
    targetType: 'chapter',
    targetTitle: ui.chapterTitle?.textContent?.trim() || 'فصل حالي',
    targetUrl: state.sourceUrl ? `/?chapter=${encodeURIComponent(state.sourceUrl)}` : window.location.pathname + window.location.search,
  });
});

document.getElementById('mdReportSeriesBtn')?.addEventListener('click', () => {
  const item = mdCatalog.selectedItem;
  openReportModal({
    targetType: 'series',
    targetTitle: ui.mdSelectedTitle?.textContent?.trim() || item?.title || 'عمل مانغا',
    targetUrl: item?.url || '/',
  });
});

document.getElementById('closeReportModalBtn')?.addEventListener('click', () => {
  document.getElementById('reportModal')?.classList.add('hidden');
});

document.getElementById('reportModal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) e.currentTarget.classList.add('hidden');
});

document.getElementById('reportForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById('reportSubmitBtn');
  if (submitBtn) submitBtn.disabled = true;
  try {
    const res = await fetch('/api/community/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: reportState.targetType,
        targetTitle: reportState.targetTitle,
        targetUrl: reportState.targetUrl,
        reason: document.getElementById('reportReasonSelect')?.value || 'other',
        note: document.getElementById('reportNoteInput')?.value || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'تعذر إرسال البلاغ');
    document.getElementById('reportModal')?.classList.add('hidden');
    showToast('شكراً لك! تم إرسال البلاغ للإدارة بنجاح ✓');
  } catch (err) {
    showToast(err.message || 'تعذر إرسال البلاغ');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

// Start render loop
requestAnimationFrame(tick);

// Deep link (?chapter=<url> or ?view=library) opens directly; otherwise land on Homepage Manga Catalog!
const initialSearchParams = new URLSearchParams(window.location.search);
const initialChapterParam = initialSearchParams.get('chapter')?.trim();
const initialViewParam = initialSearchParams.get('view')?.trim();
if (initialChapterParam && /^https?:\/\//i.test(initialChapterParam)) {
  ui.chapterUrlInput.value = initialChapterParam;
  loadChapterFromUrl(initialChapterParam);
} else if (initialViewParam === 'library') {
  setActiveView('library', { pushHistory: false });
} else {
  setActiveView('home', { pushHistory: false });
}
