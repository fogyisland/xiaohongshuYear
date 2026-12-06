/*
 * 应用入口：状态 → 4 Tab 工作台 → 滤镜/贴纸/双图签文卡 → 草稿自动记忆 → 海报重绘 → 发布
 * 经典脚本，事件一律 addEventListener（容器禁止内联脚本与行内事件）。
 * 照片贴合调整（选中 / 拖动 / 捏合 / 缩放 / 完整显示 / 替换）由 adjust.js 负责。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var Bridge = global.ArchiveBridge;
  var Motion = global.ArchiveMotion;
  var Grain = global.ArchiveGrain;
  var Particles = global.ArchiveParticles;
  var DragScroll = global.ArchiveDragScroll;
  var Music = global.ArchiveMusic;
  var Photos = global.ArchivePhotos;
  var Poster = global.ArchivePoster;
  var Templates = global.ArchiveTemplates;
  var Adjust = global.ArchiveAdjust;
  var Publish = global.ArchivePublish;
  var Play = global.ArchivePlay;
  var Samples = global.ArchiveSamples;
  var Stickers = global.ArchiveStickers;
  var Share = global.ArchiveShare;
  var PhotosUI = global.ArchivePhotosUI;

  var POSTER_SEED = 2026;
  var TOAST_MS = 2600;
  var REVEAL_MS = 520;
  var DRAFT_DEBOUNCE_MS = 650;

  var defaultTheme = CONFIG.themes[0];

  var state = {
    themeId: defaultTheme.id,
    templateId: CONFIG.templates[0].id,
    filterId: 'none',
    title: defaultTheme.title,
    summary: defaultTheme.summary,
    owner: CONFIG.defaults.owner,
    date: CONFIG.defaults.date,
    hasSharedTemplate: false,
    gift: '',
    keywords: [],
    composeWords: [],
    awardName: '',
    awardReason: '',
    badge: null,
    textTouched: { title: false, summary: false },
    pendingReplaceId: null
  };

  var els = null;
  var renderQueued = false;
  var toastTimer = 0;
  var draftTimer = 0;
  var isBusy = false;
  var activeTab = 'photos';
  var TAB_ORDER = ['photos', 'style', 'text', 'decor'];
  var TAB_NEXT_LABEL = {
    photos: '去选照片',
    style: '选风格',
    text: '写文案',
    decor: '滤镜贴纸'
  };
  var visitedTabs = { photos: true, style: false, text: false, decor: false };
  var styleMode = 'templates';
  var customModeVisited = false;
  var dualCardEnabled = false;
  var previewShowingP2 = false;
  var cachedPosterDataUrl = '';
  var cachedBadgeCardDataUrl = '';
  var emptyPreviewIndex = 0;

  var EMPTY_PREVIEW_PRESETS = [
    {
      themeId: 'compose',
      templateId: 'dossier',
      label: '我由什么构成',
      title: '我由什么构成？',
      summary: '这一年，我由这些闪光瞬间构成。',
      composeWords: ['看海', '火锅', '小猫', '晚风'],
      keywords: [],
      awardName: '',
      awardReason: '',
      badge: { name: '岁岁常欢愉', rarity: 'SSR', story: '' }
    },
    {
      themeId: 'award',
      templateId: 'dossier',
      label: '年度奖状',
      title: '年度奖状',
      summary: '在很多个想放弃的瞬间，还是稳稳扛过来了。',
      composeWords: [],
      keywords: [],
      awardName: '年度最能扛事奖',
      awardReason: '这一年没白过，每一步都算数。',
      badge: { name: '乘风破浪', rarity: 'SR', story: '' }
    },
    {
      themeId: 'film',
      templateId: 'dossier',
      label: '年度胶卷',
      title: '2026 年度胶卷',
      summary: '每一帧都是回不去的 2026。',
      composeWords: [],
      keywords: ['热爱', '自由', '治愈'],
      awardName: '',
      awardReason: '',
      badge: null
    },
    {
      themeId: 'festive',
      templateId: 'dossier',
      label: '跨年闪亮版',
      title: '2026 → 2027',
      summary: '把遗憾留在今年，把好运带去明年。',
      composeWords: [],
      keywords: ['热爱', '治愈', '收获'],
      awardName: '',
      awardReason: '',
      badge: { name: '吉星高照', rarity: 'SSR', story: '' }
    },
    {
      themeId: 'calendar',
      templateId: 'dossier',
      label: '2026 月历',
      title: '我的 2026 月历',
      summary: '一年十二个月，都被认真过了一遍。',
      composeWords: [],
      keywords: ['成长', '旅行', '收获'],
      awardName: '',
      awardReason: '',
      badge: null
    }
  ];

  function byId(id) {
    return document.getElementById(id);
  }

  function collectElements() {
    els = {
      page: byId('page'),
      workbenchSticky: byId('workbench-sticky'),
      stage: byId('page').querySelector('.stage'),
      poster: byId('poster'),
      highlight: byId('cell-highlight'),
      studioTabs: byId('studio-tabs'),
      thumbs: byId('thumbs'),
      emptyPreview: byId('empty-preview'),
      emptyPreviewFrame: byId('empty-preview-frame'),
      emptyPreviewCanvas: byId('empty-preview-canvas'),
      emptyPreviewTag: byId('empty-preview-tag'),
      btnEmptyPreviewNext: byId('btn-empty-preview-next'),
      count: byId('count'),
      file: byId('file'),
      add: byId('btn-add'),
      stepNext: byId('btn-step-next'),
      generate: byId('btn-generate'),
      resultActions: byId('result-actions'),
      dualCardBar: byId('dual-card-bar'),
      btnDualCard: byId('btn-dual-card'),
      btnPreviewP2: byId('btn-preview-p2'),
      save: byId('btn-save'),
      post: byId('btn-post'),
      actions: byId('actions'),
      samples: byId('samples'),
      styleModeSwitch: byId('style-mode-switch'),
      btnModeCustom: byId('btn-mode-custom'),
      btnJumpCustom: byId('btn-jump-custom'),
      btnJumpTemplates: byId('btn-jump-templates'),
      panelSamples: byId('panel-samples'),
      panelTheme: byId('panel-theme'),
      filterChoices: byId('filter-choices'),
      hintNext: byId('hint-next'),
      stickerChoices: byId('sticker-choices'),
      stickerList: byId('sticker-list'),
      stickerCount: byId('sticker-count'),
      stickerDragTip: byId('sticker-drag-tip'),
      title: byId('in-title'),
      summary: byId('in-summary'),
      owner: byId('in-owner'),
      date: byId('in-date'),
      gift: byId('in-gift'),
      toast: byId('toast'),
      zoomBtn: byId('btn-zoom'),
      blindboxBtn: byId('btn-blindbox'),
      zoomModal: byId('zoom-modal'),
      zoomImg: byId('zoom-img'),
      zoomClose: byId('btn-zoom-close'),
      adjustBar: byId('adjust'),
      adjustTitle: byId('adjust-title'),
      fit: byId('btn-fit'),
      replace: byId('btn-replace'),
      reset: byId('btn-reset'),
      done: byId('btn-done'),
      zoom: byId('in-zoom'),
      zoomValue: byId('zoom-value'),
      stylePreview: byId('style-preview'),
      heroSerial: byId('hero-serial'),
      heroCountdown: byId('hero-countdown'),
      heroYearFill: byId('hero-year-fill'),
      musicButton: byId('btn-music'),
      musicAudio: byId('bgm')
    };
  }

  function applyDefaults() {
    els.title.value = state.title;
    els.summary.value = state.summary;
    els.owner.value = state.owner;
    els.date.value = state.date;
    els.poster.width = CONFIG.poster.width;
    els.poster.height = CONFIG.poster.height;
    els.zoom.min = String(CONFIG.adjust.minZoom);
    els.zoom.max = String(CONFIG.adjust.maxZoom);
    els.zoom.step = String(CONFIG.adjust.zoomStep);
  }

  /* ---------- 岁末时间刻度（动态计算 2026 进度与跨年倒计时） ---------- */

  function updateYearProgress() {
    var now = new Date();
    var start = new Date(2026, 0, 1).getTime();
    var end = new Date(2027, 0, 1).getTime();
    var current = now.getTime();
    var ratio = Math.max(0.01, Math.min(1, (current - start) / (end - start)));
    var pct = Math.round(ratio * 100);
    var daysLeft = Math.max(0, Math.ceil((end - current) / 86400000));
    if (els.heroCountdown) {
      els.heroCountdown.textContent = daysLeft > 0
        ? ('2026 已走过 ' + pct + '% · 剩 ' + daysLeft + ' 天')
        : '2026 已封存 · 2027 启程';
    }
    if (els.heroYearFill) {
      els.heroYearFill.style.width = pct + '%';
    }
  }

  /* ---------- 一键盲盒出片：同时联动风格 + 滤镜 + 文案 + 称号 ---------- */

  function pickOne(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function runBlindbox() {
    if (!Photos.count() || isBusy) return;
    Play.stopAutoCycle();

    var stylePool = [
      { themeId: 'compose', templateId: 'dossier', label: '我由什么构成' },
      { themeId: 'award', templateId: 'dossier', label: '年度奖状' },
      { themeId: 'film', templateId: 'dossier', label: '年度瞬间胶卷' },
      { themeId: 'archive', templateId: 'dossier', label: '年度档案袋' },
      { themeId: 'archive', templateId: 'memoir', label: '年末回忆录' },
      { themeId: 'letter', templateId: 'dossier', label: '写给 2027' },
      { themeId: 'calendar', templateId: 'dossier', label: '2026 月历' },
      { themeId: 'festive', templateId: 'dossier', label: '跨年闪亮版' }
    ].filter(function (item) {
      return item.themeId !== state.themeId || item.templateId !== state.templateId;
    });
    var chosen = pickOne(stylePool);
    state.themeId = chosen.themeId;
    state.templateId = chosen.templateId;

    var filterPool = ['film', 'fuji', 'cream', 'none'];
    state.filterId = pickOne(filterPool);

    var tone = pickOne(CONFIG.copyStyles);
    state.title = pickOne(tone.titles);
    state.summary = pickOne(tone.summaries);
    state.textTouched.title = true;
    state.textTouched.summary = true;

    if (chosen.themeId === 'compose') {
      var wordsPool = CONFIG.composeWords.slice();
      state.composeWords = Photos.list().map(function () {
        var idx = Math.floor(Math.random() * wordsPool.length);
        return wordsPool.splice(idx, 1)[0] || '瞬间';
      });
    } else if (chosen.themeId === 'award') {
      state.awardName = pickOne(CONFIG.awardNames);
      state.awardReason = pickOne(CONFIG.awardReasons);
    }

    /* 抽 2 个关键词 + 抽 1 个年度称号并收进图鉴 */
    var kwPool = CONFIG.keywords.slice();
    state.keywords = [];
    for (var k = 0; k < 2 && kwPool.length; k++) {
      state.keywords.push(kwPool.splice(Math.floor(Math.random() * kwPool.length), 1)[0]);
    }
    var idioms = global.ArchiveIdioms || [];
    if (idioms.length) {
      var pickedIdiom = pickOne(idioms);
      var roll = Math.random() * 100;
      var rarity = roll < 18 ? 'SSR' : (roll < 52 ? 'SR' : 'R');
      state.badge = { name: pickedIdiom.w, rarity: rarity, story: pickedIdiom.s };
      if (global.ArchiveCollection && global.ArchiveCollection.add) {
        global.ArchiveCollection.add(state.badge).then(function () {
          if (Play.syncCollection) Play.syncCollection();
        });
      }
    }

    els.title.value = state.title;
    els.summary.value = state.summary;
    syncAllFieldEmpty();
    syncFilterChoices();
    Play.syncTheme();
    Play.syncKeywords();
    Play.syncWords();
    Play.syncBadge();
    Play.syncAwardInputs();
    Adjust.clear();
    requestAnimatedRender();
    scheduleDraftSave();
    Bridge.vibrateShort('medium');
    toast('🎲 盲盒出片：' + chosen.label + (state.badge ? (' · ' + state.badge.rarity + ' ' + state.badge.name) : ''));
  }

  /* ---------- Chrome 61 兼容：空输入框光标类同步（替代 :has()） ---------- */

  function syncFieldEmpty(input) {
    if (!input || !input.parentNode || !input.parentNode.classList) return;
    if (input.parentNode.classList.contains('field')) {
      input.parentNode.classList.toggle('is-empty', !input.value);
    }
  }

  function syncAllFieldEmpty() {
    var inputs = document.querySelectorAll('.field .field-input');
    Array.prototype.forEach.call(inputs, syncFieldEmpty);
  }

  /* ---------- 提示与忙碌态 ---------- */

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove('show');
    }, TOAST_MS);
  }

  function setBusy(flag) {
    isBusy = flag;
    els.page.classList.toggle('is-busy', flag);
    updateActions();
  }

  function isReady() {
    return Photos.count() >= CONFIG.limits.minPhotos;
  }

  /* ---------- 4 Tab 工作台（全程分步，完成 4 页后解锁总生成按钮） ---------- */

  function isTabDone(tab) {
    if (tab === 'photos') return Photos.count() >= CONFIG.limits.minPhotos;
    return !!visitedTabs[tab];
  }

  function completedStepCount() {
    var total = 0;
    for (var i = 0; i < TAB_ORDER.length; i++) {
      if (isTabDone(TAB_ORDER[i])) total += 1;
    }
    return total;
  }

  function allStepsDone() {
    return completedStepCount() === TAB_ORDER.length;
  }

  function nextStepTab() {
    var cur = TAB_ORDER.indexOf(activeTab);
    if (cur < 0) cur = 0;
    for (var i = cur + 1; i < TAB_ORDER.length; i++) {
      if (!isTabDone(TAB_ORDER[i])) return TAB_ORDER[i];
    }
    for (var j = 0; j <= cur; j++) {
      if (!isTabDone(TAB_ORDER[j])) return TAB_ORDER[j];
    }
    return TAB_ORDER[(cur + 1) % TAB_ORDER.length];
  }

  function syncTabsVisibility() {
    document.body.classList.add('is-workbench');
    if (els.studioTabs) els.studioTabs.hidden = false;

    if (els.styleModeSwitch) {
      els.styleModeSwitch.classList.toggle('is-tab-hidden', activeTab !== 'style');
      var modeBtns = els.styleModeSwitch.querySelectorAll('.style-mode-btn');
      Array.prototype.forEach.call(modeBtns, function (btn) {
        var m = btn.getAttribute('data-style-mode');
        var on = m === styleMode;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        if (m === 'custom') btn.classList.toggle('is-visited', customModeVisited);
      });
    }

    var panels = document.querySelectorAll('.panel[data-tab]');
    Array.prototype.forEach.call(panels, function (panel) {
      var tab = panel.getAttribute('data-tab');
      panel.classList.toggle('is-tab-hidden', tab !== activeTab);
      var stylePanel = panel.getAttribute('data-style-panel');
      if (stylePanel) {
        panel.classList.toggle('is-mode-hidden', stylePanel !== styleMode);
      }
    });

    if (els.studioTabs) {
      var buttons = els.studioTabs.querySelectorAll('.studio-tab');
      Array.prototype.forEach.call(buttons, function (btn) {
        var tab = btn.getAttribute('data-tab');
        var on = tab === activeTab;
        btn.classList.toggle('is-active', on);
        btn.classList.toggle('is-done', isTabDone(tab));
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
  }

  function setStyleMode(mode) {
    var next = mode === 'custom' ? 'custom' : 'templates';
    styleMode = next;
    if (next === 'custom') {
      customModeVisited = true;
      if (els.panelTheme && els.panelTheme.classList.contains('is-collapsed')) {
        els.panelTheme.classList.remove('is-collapsed');
        var toggleBtn = byId('btn-theme-toggle');
        var action = byId('theme-fold-action');
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'true');
        if (action) action.textContent = '收起';
      }
      renderStylePreview();
    } else {
      Play.stopAutoCycle();
      Samples.syncDots(els.samples);
    }
    syncTabsVisibility();
  }

  function ensureTabPanelInView(tab) {
    var sticky = byId('workbench-sticky');
    var target = tab === 'style' && els.styleModeSwitch
      ? els.styleModeSwitch
      : document.querySelector('.panel[data-tab="' + tab + '"]:not([hidden]):not(.is-tab-hidden):not(.is-mode-hidden)');
    if (!sticky || !target) return;
    var stickyRect = sticky.getBoundingClientRect();
    var panelRect = target.getBoundingClientRect();
    if (panelRect.top < stickyRect.bottom + 8 || (Photos.count() > 0 && panelRect.top > global.innerHeight * 0.68)) {
      var targetY = Math.max(0, global.scrollY + panelRect.top - stickyRect.bottom - 16);
      global.scrollTo(0, targetY);
    }
  }

  function setActiveTab(tab) {
    if (!tab) return;
    var prevTab = activeTab;
    activeTab = tab;
    visitedTabs[tab] = true;
    if (tab === 'style') {
      if (isStylePreviewVisible()) renderStylePreview();
      Samples.syncDots(els.samples);
    }
    syncTabsVisibility();
    updateActions();
    if (prevTab === 'photos' && tab !== 'photos' && Photos.count() > 0) {
      global.scrollTo(0, 0);
      syncStickyCompact();
    } else {
      ensureTabPanelInView(tab);
    }
  }

  /* ---------- 草稿自动留存（仅非照片配置，9.46+ 容器 Storage） ---------- */

  function scheduleDraftSave() {
    if (!CONFIG.draftKey) return;
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      var payload = Share.pick(state);
      payload.dk = document.documentElement.classList.contains('is-dark') ? 1 : 0;
      Bridge.setStorage(CONFIG.draftKey, JSON.stringify(payload));
    }, DRAFT_DEBOUNCE_MS);
  }

  function restoreDraftIfAny() {
    if (!CONFIG.draftKey || state.hasSharedTemplate) return;
    Bridge.getStorage(CONFIG.draftKey).then(function (raw) {
      if (!raw || state.hasSharedTemplate) return;
      try {
        var data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || data.v !== 1) return;
        applySharedState(data, true);
      } catch (err) {
        console.warn('[app] 草稿解析失败', err);
      }
    });
  }

  /* ---------- 胶片滤镜 ---------- */

  function buildFilterChoices() {
    if (!els.filterChoices || !CONFIG.filters) return;
    CONFIG.filters.forEach(function (item) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.setAttribute('role', 'radio');
      chip.setAttribute('data-filter', item.id);
      chip.setAttribute('aria-checked', item.id === state.filterId ? 'true' : 'false');
      chip.textContent = item.name;
      els.filterChoices.appendChild(chip);
    });
    syncFilterChoices();
  }

  function syncFilterChoices() {
    if (!els.filterChoices) return;
    var chips = els.filterChoices.querySelectorAll('.chip');
    Array.prototype.forEach.call(chips, function (chip) {
      var on = chip.getAttribute('data-filter') === state.filterId;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  /* ---------- 模板作品 ---------- */

  function renderSamples() {
    Samples.renderStrip(els.samples, loadSample);
    DragScroll.init({ els: { strip: els.samples } });
  }

  function loadSample(sampleId) {
    var sample = null;
    Samples.list.forEach(function (item) {
      if (item.id === sampleId) sample = item;
    });
    if (!sample) return;

    Play.stopAutoCycle();
    state.hasSharedTemplate = false;
    state.themeId = sample.themeId;
    state.templateId = sample.templateId;
    state.filterId = 'none';
    state.title = sample.title;
    state.summary = sample.summary;
    state.owner = sample.owner;
    state.date = sample.date;
    state.gift = sample.gift;
    state.keywords = sample.keywords.slice();
    state.composeWords = sample.composeWords.slice();
    state.awardName = sample.awardName;
    state.awardReason = sample.awardReason;
    state.badge = sample.badge;
    state.textTouched.title = false;
    state.textTouched.summary = false;

    els.title.value = state.title;
    els.summary.value = state.summary;
    els.owner.value = state.owner;
    els.date.value = state.date;
    els.gift.value = state.gift;
    syncAllFieldEmpty();

    /* 模板仅用于预览与套用风格/文案，绝不往用户相册塞入假示例照，避免「已选图」的错觉 */
    if (els.samples) {
      var cards = els.samples.querySelectorAll('.sample-card');
      Array.prototype.forEach.call(cards, function (card) {
        card.classList.toggle('is-active', card.getAttribute('data-sample') === sampleId);
      });
    }

    syncFilterChoices();
    Play.syncTheme();
    Play.syncKeywords();
    Play.syncWords();
    Play.syncBadge();
    Play.syncAwardInputs();
    Adjust.clear();
    renderStylePreview();
    if (Photos.count() > 0) {
      requestAnimatedRender();
    } else {
      renderPoster(1, 1);
    }
    scheduleDraftSave();
    Bridge.vibrateShort('medium');
    toast(Photos.count() > 0
      ? ('已套用「' + sample.name + '」风格与文案')
      : ('已预览「' + sample.name + '」风格，去「1 照片」选图即可生成'));
  }

  /* ---------- 贴纸（矢量徽章 + emoji） ---------- */

  function buildStickerChoices() {
    (CONFIG.vectorStickers || []).forEach(function (item) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip chip-sticker chip-sticker-vec';
      chip.setAttribute('data-sticker-emoji', item.token);
      chip.setAttribute('aria-label', '添加贴纸 ' + item.label);
      chip.textContent = item.label;
      els.stickerChoices.appendChild(chip);
    });

    CONFIG.stickers.forEach(function (emoji) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip chip-sticker';
      chip.setAttribute('data-sticker-emoji', emoji);
      chip.setAttribute('aria-label', '添加贴纸 ' + emoji);
      chip.textContent = emoji;
      els.stickerChoices.appendChild(chip);
    });
  }

  function initStickers() {
    Stickers.init({
      els: { canvas: els.poster, list: els.stickerList, count: els.stickerCount, tip: els.stickerDragTip },
      handlers: {
        onChange: function () {
          requestRender();
          scheduleDraftSave();
        }
      }
    });
    buildStickerChoices();
  }

  /* ---------- 分享玩法（分享码） ---------- */

  function currentShareState() {
    return {
      themeId: state.themeId,
      templateId: state.templateId,
      filterId: state.filterId,
      title: state.title,
      summary: state.summary,
      owner: state.owner,
      date: state.date,
      gift: state.gift,
      keywords: state.keywords,
      composeWords: state.composeWords,
      awardName: state.awardName,
      awardReason: state.awardReason,
      badge: state.badge,
      stickers: Stickers.list()
    };
  }

  function applySharedState(data, isDraft) {
    if (!data) return false;

    if (!isDraft) state.hasSharedTemplate = true;
    if (data.t) state.themeId = data.t;
    if (data.m) state.templateId = data.m;
    if (typeof data.f === 'string') state.filterId = data.f;
    if (typeof data.ti === 'string') { state.title = data.ti; state.textTouched.title = true; }
    if (typeof data.s === 'string') { state.summary = data.s; state.textTouched.summary = true; }
    if (data.o !== undefined) state.owner = data.o;
    if (typeof data.d === 'string') state.date = data.d;
    if (data.g !== undefined) state.gift = data.g;
    if (data.k) state.keywords = data.k;
    if (data.c) state.composeWords = data.c;
    if (data.a !== undefined) state.awardName = data.a;
    if (data.ar !== undefined) state.awardReason = data.ar;
    if (typeof data.b === 'string') {
      state.badge = data.b ? { name: data.b, rarity: data.br || 'R', story: '' } : null;
    }
    if (data.st) Stickers.setAll(data.st);

    els.title.value = state.title;
    els.summary.value = state.summary;
    els.owner.value = state.owner;
    els.date.value = state.date;
    els.gift.value = state.gift;
    syncAllFieldEmpty();

    syncFilterChoices();
    Play.syncTheme();
    Play.syncKeywords();
    Play.syncWords();
    Play.syncBadge();
    Play.syncAwardInputs();
    Adjust.clear();
    PhotosUI.renderThumbs();
    requestAnimatedRender();
    return true;
  }

  /* ---------- 底部操作栏随状态变化 ---------- */

  function hasRealPhotos() {
    var list = Photos.list();
    for (var i = 0; i < list.length; i++) {
      if (!list[i].sample) return true;
    }
    return false;
  }

  function nextStepText() {
    var doneCount = completedStepCount();
    if (!Photos.count()) return '';
    if (!allStepsDone()) return '已完成 ' + doneCount + ' / 4 页 · 看完 4 页后解锁生成海报';
    return '4 页已全部完成 · 点下方「生成海报并分享」';
  }

  function updateActions() {
    var ready = isReady();
    var count = Photos.count();
    var doneCount = completedStepCount();
    var unlocked = allStepsDone();

    els.actions.hidden = false;
    els.save.disabled = !ready || isBusy;
    els.post.disabled = !ready || isBusy;
    els.generate.disabled = !unlocked || isBusy;
    els.generate.textContent = unlocked
      ? '生成海报并分享'
      : ('完成 4 页解锁（' + doneCount + '/4）');

    if (els.stepNext) {
      els.stepNext.hidden = unlocked;
      if (!unlocked) {
        var nextTab = nextStepTab();
        els.stepNext.textContent = (nextTab === 'photos' ? '去第 1 页选图' : ('下一步：' + TAB_NEXT_LABEL[nextTab])) + ' →';
      }
    }

    els.add.disabled = isBusy || count >= CONFIG.limits.maxPhotos;
    els.add.textContent = count ? '＋ 再添加几张' : '＋ 从相册选择照片';
    els.panelSamples.hidden = false;
    /* 第 1 页（照片）只展示已选图片，不展示生成海报；进入第 2-4 页后再展开实时海报工作台 */
    var showStage = count > 0 && activeTab !== 'photos';
    els.stage.hidden = !showStage;
    document.body.classList.toggle('has-photos', showStage);
    if (els.emptyPreview) {
      els.emptyPreview.hidden = count > 0;
      if (count === 0) renderEmptyPreview();
    }
    syncStickyCompact();
    syncTabsVisibility();
    var nextStep = nextStepText();
    els.hintNext.textContent = nextStep;
    els.hintNext.hidden = !nextStep;
  }

  function syncStickyCompact() {
    if (!els.workbenchSticky) return;
    var compact = !els.stage.hidden && global.scrollY > 48;
    els.workbenchSticky.classList.toggle('is-compact', compact);
  }

  function renderEmptyPreview() {
    var canvas = els.emptyPreviewCanvas;
    if (!canvas || Photos.count() > 0) return;
    try {
      var preset = EMPTY_PREVIEW_PRESETS[emptyPreviewIndex % EMPTY_PREVIEW_PRESETS.length];
      var model = {
        themeId: preset.themeId,
        filterId: 'none',
        photos: Samples.getPreviewPhotos(),
        title: preset.title,
        summary: preset.summary,
        owner: '小红薯',
        date: state.date || CONFIG.defaults.date,
        gift: '',
        keywords: preset.keywords.slice(),
        stickers: [],
        composeWords: preset.composeWords.slice(),
        awardName: preset.awardName,
        awardReason: preset.awardReason,
        badge: preset.badge,
        seed: POSTER_SEED,
        reveal: 1,
        stamp: 1
      };
      Templates.renderScaled(canvas, model, preset.templateId, 1080, 1440);
      if (els.emptyPreviewTag) {
        els.emptyPreviewTag.textContent = preset.label;
      }
    } catch (err) {
      console.warn('[app] 首屏示例预览渲染失败', err);
    }
  }

  function resetFileInput() {
    try {
      els.file.value = '';
    } catch (err) {
      console.warn('[app] 重置文件选择器失败', err);
    }
  }

  /* ---------- 海报渲染 ---------- */

  function buildModel() {
    return {
      themeId: state.themeId,
      filterId: state.filterId,
      photos: Photos.list(),
      title: state.title || defaultTheme.title,
      summary: state.summary || defaultTheme.summary,
      owner: state.owner,
      date: state.date || CONFIG.defaults.date,
      gift: state.gift,
      keywords: state.keywords.slice(),
      stickers: Stickers.list(),
      composeWords: state.composeWords.slice(),
      awardName: state.awardName,
      awardReason: state.awardReason,
      badge: state.badge,
      seed: POSTER_SEED
    };
  }

  function isStylePreviewVisible() {
    return !!(els.panelTheme && !els.panelTheme.classList.contains('is-collapsed'));
  }

  function renderPoster(reveal, stamp) {
    var r = typeof reveal === 'number' ? reveal : 1;
    var s = typeof stamp === 'number' ? stamp : 1;
    try {
      var model = buildModel();
      model.reveal = r;
      model.stamp = s;
      var cells = Templates.render(els.poster, model, state.templateId);
      Adjust.setCells(cells);
      if (els.heroSerial) {
        els.heroSerial.textContent = 'ARCHIVE NO. ' + Poster.buildSerial(model).slice(3);
      }
    } catch (err) {
      console.warn('[app] 海报渲染失败', err);
      toast('海报渲染失败：' + (err && err.message ? err.message : '未知错误'));
    }
    /* 入场动效中间帧不重绘小预览与 DOM 按钮态，防止掉帧 */
    if (r >= 1) {
      if (isStylePreviewVisible()) renderStylePreview();
      updateActions();
    }
  }

  /*
   * 「我要变」上方的成品预览：面板可见时才重绘，无照片时复用缓存示例图。
   */
  function renderStylePreview() {
    var canvas = els.stylePreview;
    if (!canvas) return;
    try {
      var model = buildModel();
      model.reveal = 1;
      model.stamp = 1;

      if (!model.photos.length) {
        model.photos = Samples.getPreviewPhotos();
      }

      Templates.renderScaled(canvas, model, state.templateId, 1080, 1440);
    } catch (err) {
      console.warn('[app] 风格预览渲染失败', err);
    }
  }

  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    global.requestAnimationFrame(function () {
      renderQueued = false;
      renderPoster(1, 1);
    });
  }

  /* 即时重绘：文字输入、关键词、拖动 / 缩放调整 */
  function requestRender() {
    Motion.cancel();
    scheduleRender();
  }

  /* 照片逐格入场 + 印章盖下；后半段才落章 */
  function renderWithProgress(progress) {
    renderPoster(progress, Math.max(0, Math.min(1, (progress - 0.5) * 2)));
  }

  /* 带入场动效的重绘：加图、删图、调序、换图、换版式等结构变化 */
  function requestAnimatedRender() {
    Motion.cancel();
    if (Motion.prefersReducedMotion() || document.hidden) {
      scheduleRender();
      return;
    }
    renderWithProgress(0);
    Motion.start({
      duration: REVEAL_MS,
      onFrame: renderWithProgress,
      onDone: function () { renderPoster(1, 1); }
    });
  }

  /* ---------- 海报大图预览与双图签文卡 ---------- */

  function syncDualCardUI() {
    if (!els.dualCardBar) return;
    var hasBadge = !!(state.badge && state.badge.name);
    var showBar = !els.resultActions.hidden && hasBadge;
    els.dualCardBar.hidden = !showBar;
    if (!showBar) return;

    els.btnDualCard.setAttribute('aria-pressed', dualCardEnabled ? 'true' : 'false');
    els.btnDualCard.classList.toggle('is-active', dualCardEnabled);
    els.btnDualCard.textContent = dualCardEnabled ? '✓ 已附赠 P2 称号签文卡' : '✨ 附赠 P2 称号签文卡';
    els.btnPreviewP2.textContent = previewShowingP2 ? '看 P1 海报' : '看 P2 签文卡';
    els.post.textContent = dualCardEnabled ? '双图发存档笔记' : '发存档笔记';
  }

  function openZoom(isResult) {
    if (isResult && (!allStepsDone() || isBusy)) return;
    if (renderQueued) renderPoster(1, 1);
    var dataUrl = Publish.exportPosterDataUrl(isResult ? undefined : 0.9);
    if (!dataUrl) return;
    cachedPosterDataUrl = dataUrl;
    cachedBadgeCardDataUrl = '';
    previewShowingP2 = false;
    dualCardEnabled = !!(isResult && state.badge && state.badge.name);

    els.zoomImg.src = dataUrl;
    els.resultActions.hidden = !isResult;
    els.zoomModal.classList.toggle('is-result', isResult);
    els.zoomModal.setAttribute('aria-label', isResult ? '生成的海报' : '海报预览');
    els.zoomModal.hidden = false;
    syncDualCardUI();
    document.documentElement.classList.add('is-preview-open');
    if (Particles.setPaused) Particles.setPaused(true);
    els.zoomClose.focus();
  }

  function closeZoom() {
    els.zoomModal.hidden = true;
    document.documentElement.classList.remove('is-preview-open');
    els.zoomImg.removeAttribute('src');
    cachedPosterDataUrl = '';
    cachedBadgeCardDataUrl = '';
    previewShowingP2 = false;
    if (Particles.setPaused) Particles.setPaused(false);
    (els.resultActions.hidden ? els.zoomBtn : els.generate).focus();
  }

  /* ---------- 事件绑定 ---------- */

  function bindTextInput(element, key) {
    element.addEventListener('input', function () {
      state[key] = element.value;
      if (key === 'title' || key === 'summary') state.textTouched[key] = true;
      syncFieldEmpty(element);
      requestRender();
      scheduleDraftSave();
    });
  }

  function isTextInput(element) {
    return !!element && element.tagName === 'INPUT' && element.type === 'text';
  }

  function bindEditingState() {
    document.addEventListener('focusin', function (event) {
      if (isTextInput(event.target)) {
        document.body.classList.add('is-editing');
        if (Particles.setPaused) Particles.setPaused(true);
      }
    });
    document.addEventListener('focusout', function () {
      setTimeout(function () {
        if (!isTextInput(document.activeElement)) {
          document.body.classList.remove('is-editing');
          if (Particles.setPaused && els.zoomModal.hidden) Particles.setPaused(false);
        }
      }, 0);
    });
  }

  function openPicker() {
    state.pendingReplaceId = null;
    els.file.click();
  }

  function bindEvents() {
    var colorMode = byId('btn-color-mode');

    function bindPanelFold(sectionId, buttonId, actionId) {
      var section = byId(sectionId);
      var button = byId(buttonId);
      var action = byId(actionId);
      if (!section || !button) return;

      function sync() {
        var collapsed = section.classList.contains('is-collapsed');
        button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        if (action) action.textContent = collapsed ? '展开' : '收起';
      }

      button.addEventListener('click', function () {
        section.classList.toggle('is-collapsed');
        sync();
        Bridge.vibrateShort('light');
        if (sectionId === 'panel-samples') Samples.syncDots(els.samples);
        if (sectionId === 'panel-theme' && !section.classList.contains('is-collapsed')) {
          renderStylePreview();
        }
      });

      sync();
    }

    bindPanelFold('panel-samples', 'btn-samples-toggle', 'samples-fold-action');
    bindPanelFold('panel-theme', 'btn-theme-toggle', 'theme-fold-action');

    if (els.studioTabs) {
      els.studioTabs.addEventListener('click', function (event) {
        var tabBtn = event.target.closest ? event.target.closest('.studio-tab') : null;
        if (!tabBtn) return;
        Bridge.vibrateShort('light');
        setActiveTab(tabBtn.getAttribute('data-tab'));
      });
    }

    if (els.styleModeSwitch) {
      els.styleModeSwitch.addEventListener('click', function (event) {
        var modeBtn = event.target.closest ? event.target.closest('.style-mode-btn') : null;
        if (!modeBtn) return;
        Bridge.vibrateShort('light');
        setStyleMode(modeBtn.getAttribute('data-style-mode'));
      });
    }

    if (els.btnJumpCustom) {
      els.btnJumpCustom.addEventListener('click', function () {
        Bridge.vibrateShort('light');
        setStyleMode('custom');
      });
    }

    if (els.btnJumpTemplates) {
      els.btnJumpTemplates.addEventListener('click', function () {
        Bridge.vibrateShort('light');
        setStyleMode('templates');
      });
    }

    if (els.filterChoices) {
      els.filterChoices.addEventListener('click', function (event) {
        var chip = event.target.closest ? event.target.closest('.chip') : null;
        if (!chip) return;
        var next = chip.getAttribute('data-filter') || 'none';
        if (next === state.filterId) return;
        state.filterId = next;
        syncFilterChoices();
        Bridge.vibrateShort('light');
        requestRender();
        scheduleDraftSave();
      });
    }

    function syncColorMode(isDark) {
      colorMode.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      colorMode.setAttribute('aria-label', isDark ? '切换白底' : '切换黑底');
    }

    function applyColorMode(isDark) {
      Poster.setDark(isDark);
      if (Particles.setDark) Particles.setDark(isDark);
      syncColorMode(isDark);
      Samples.refreshThumbs(els.samples);
      renderEmptyPreview();
      requestAnimatedRender();
    }

    colorMode.addEventListener('click', function () {
      applyColorMode(document.documentElement.classList.toggle('is-dark'));
      scheduleDraftSave();
    });

    applyColorMode(document.documentElement.classList.contains('is-dark'));

    els.add.addEventListener('click', openPicker);

    if (els.emptyPreviewFrame) {
      els.emptyPreviewFrame.addEventListener('click', openPicker);
    }

    if (els.btnEmptyPreviewNext) {
      els.btnEmptyPreviewNext.addEventListener('click', function () {
        emptyPreviewIndex = (emptyPreviewIndex + 1) % EMPTY_PREVIEW_PRESETS.length;
        Bridge.vibrateShort('light');
        renderEmptyPreview();
      });
    }

    global.addEventListener('scroll', syncStickyCompact, { passive: true });

    els.file.addEventListener('change', function () {
      var files = els.file.files;
      if (state.pendingReplaceId) {
        var targetId = state.pendingReplaceId;
        state.pendingReplaceId = null;
        PhotosUI.replace(targetId, files && files[0]);
      } else {
        PhotosUI.addFiles(files);
      }
      resetFileInput();
    });

    els.stickerChoices.addEventListener('click', function (event) {
      var chip = event.target.closest ? event.target.closest('.chip-sticker') : null;
      if (chip) {
        var isFirst = Stickers.list().length === 0;
        Bridge.vibrateShort('light');
        Stickers.add(chip.getAttribute('data-sticker-emoji'));
        if (isFirst) toast('已贴到海报上 · 按住海报上的贴纸可直接拖动');
      }
    });

    els.stickerList.addEventListener('click', function (event) {
      var removeBtn = event.target.closest ? event.target.closest('.sticker-remove') : null;
      if (removeBtn) {
        Stickers.remove(removeBtn.getAttribute('data-sticker'));
        return;
      }
      var toolBtn = event.target.closest ? event.target.closest('.sticker-tool') : null;
      if (toolBtn) {
        var id = toolBtn.getAttribute('data-sticker');
        var act = toolBtn.getAttribute('data-sticker-action');
        if (act === 'smaller') Stickers.transform(id, -0.2, 0);
        else if (act === 'bigger') Stickers.transform(id, 0.2, 0);
        else if (act === 'rotate') Stickers.transform(id, 0, Math.PI / 12);
        Bridge.vibrateShort('light');
      }
    });

    bindTextInput(els.title, 'title');
    bindTextInput(els.summary, 'summary');
    bindTextInput(els.owner, 'owner');
    bindTextInput(els.date, 'date');
    bindTextInput(els.gift, 'gift');

    if (els.btnDualCard) {
      els.btnDualCard.addEventListener('click', function () {
        dualCardEnabled = !dualCardEnabled;
        Bridge.vibrateShort('light');
        syncDualCardUI();
      });
    }

    if (els.btnPreviewP2) {
      els.btnPreviewP2.addEventListener('click', function () {
        previewShowingP2 = !previewShowingP2;
        if (previewShowingP2) {
          if (!cachedBadgeCardDataUrl) {
            cachedBadgeCardDataUrl = Publish.exportBadgeCardDataUrl() || '';
          }
          if (cachedBadgeCardDataUrl) els.zoomImg.src = cachedBadgeCardDataUrl;
        } else if (cachedPosterDataUrl) {
          els.zoomImg.src = cachedPosterDataUrl;
        }
        syncDualCardUI();
      });
    }

    els.save.addEventListener('click', function () {
      Publish.savePoster(previewShowingP2 && cachedBadgeCardDataUrl ? cachedBadgeCardDataUrl : (cachedPosterDataUrl || els.zoomImg.src));
    });
    els.post.addEventListener('click', function () {
      Publish.postNote(cachedPosterDataUrl || els.zoomImg.src, dualCardEnabled);
    });

    els.zoomBtn.addEventListener('click', function () { openZoom(false); });
    if (els.blindboxBtn) {
      els.blindboxBtn.addEventListener('click', runBlindbox);
    }
    if (els.stepNext) {
      els.stepNext.addEventListener('click', function () {
        var next = nextStepTab();
        Bridge.vibrateShort('light');
        setActiveTab(next);
        if (next === 'photos' && !Photos.count()) {
          toast('请先选择至少 1 张照片');
        }
      });
    }
    els.generate.addEventListener('click', function () { openZoom(true); });
    els.zoomClose.addEventListener('click', closeZoom);
    els.zoomModal.addEventListener('click', function (event) {
      if (event.target === els.zoomModal) closeZoom();
    });
    els.zoomModal.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeZoom();
      if (event.key !== 'Tab') return;
      var last = els.resultActions.hidden || els.post.disabled ? els.zoomClose : els.post;
      if (document.activeElement === (event.shiftKey ? els.zoomClose : last)) {
        event.preventDefault();
        (event.shiftKey ? last : els.zoomClose).focus();
      }
    });

    bindEditingState();
  }

  function initAdjust() {
    Adjust.init({
      els: {
        poster: els.poster,
        stage: els.stage,
        highlight: els.highlight,
        adjust: els.adjustBar,
        title: els.adjustTitle,
        fit: els.fit,
        replace: els.replace,
        reset: els.reset,
        done: els.done,
        zoom: els.zoom,
        zoomValue: els.zoomValue,
        thumbs: els.thumbs
      },
      handlers: {
        onChange: requestRender,
        onSelect: function () { Bridge.vibrateShort('light'); },
        onReplace: function (photoId) {
          state.pendingReplaceId = photoId;
          els.file.click();
        }
      }
    });
  }

  function initPublish() {
    Publish.init({
      els: { poster: els.poster },
      hooks: {
        toast: toast,
        setBusy: setBusy,
        isReady: isReady,
        isBusy: function () { return isBusy; },
        getState: function () { return state; },
        getModel: buildModel
      }
    });
  }

  function initPlay() {
    Play.init({
      state: state,
      handlers: {
        onChange: function () {
          syncAllFieldEmpty();
          requestRender();
          scheduleDraftSave();
        },
        /* 抽奖滚动时只刷新小预览，不重绘整张主海报，保证动画跟手 */
        onPreview: renderStylePreview,
        /* 自动轮播：单帧即时渲染主海报（小预览已由 onPreview 刷新），跳过 520ms 逐帧动画与震动 */
        onQuickThemeChange: function () {
          Adjust.clear();
          if (Photos.count() > 0) requestRender();
        },
        onAutoCycleEnd: function () {
          scheduleDraftSave();
        },
        onStructuralChange: function () {
          Bridge.vibrateShort('light');
          requestAnimatedRender();
          scheduleDraftSave();
        },
        onThemeChange: function () {
          Adjust.clear();
          Bridge.vibrateShort('light');
          requestAnimatedRender();
          scheduleDraftSave();
        },
        vibrate: function (type) { Bridge.vibrateShort(type); },
        toast: toast
      }
    });
  }

  function initPhotosUI() {
    PhotosUI.init({
      els: { list: els.thumbs, count: els.count },
      api: {
        afterRender: function () {
          Adjust.refresh();
          Play.syncWords();
          updateActions();
        },
        onSelect: function (photoId) {
          if (activeTab === 'photos') setActiveTab('style');
          Adjust.select(photoId);
        },
        onStructuralChange: requestAnimatedRender,
        setBusy: setBusy,
        toast: toast,
        vibrate: function (type) { Bridge.vibrateShort(type); }
      }
    });
  }

  function initMusic() {
    Music.init({
      els: { button: els.musicButton, audio: els.musicAudio },
      handlers: {
        toast: toast,
        vibrate: function (type) { Bridge.vibrateShort(type); }
      }
    });
  }

  function init() {
    collectElements();
    applyDefaults();
    buildFilterChoices();
    initAdjust();
    initPublish();
    initPlay();
    initStickers();
    initPhotosUI();
    initMusic();
    bindEvents();
    updateYearProgress();
    syncAllFieldEmpty();
    Grain.init();
    Particles.init();
    PhotosUI.renderThumbs();
    requestAnimatedRender();
    Bridge.readWindowInfo();

    /* 带分享码打开时自动载入；否则尝试恢复上次非照片草稿 */
    var shared = Share.readFromLocation();
    if (shared && applySharedState(shared, false)) {
      toast('已载入分享的玩法');
    } else {
      restoreDraftIfAny();
    }

    Samples.loadLibrary().then(function () {
      renderSamples();
      renderEmptyPreview();
      requestAnimatedRender();
    });
  }

  global.ArchiveApp = {
    setTab: setActiveTab,
    getTab: function () { return activeTab; },
    setStyleMode: setStyleMode,
    getStyleMode: function () { return styleMode; },
    allStepsDone: allStepsDone,
    getProgress: function () { return completedStepCount(); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
