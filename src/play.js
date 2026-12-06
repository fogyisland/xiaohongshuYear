/*
 * 玩法层：主题切换、版式、年度关键词、构成词、奖项、抽签、年度称号
 *
 * 爆款小工具的共性是「一句可复述的钩子 + 一个可炫耀的结果 + 一点随机惊喜」，
 * 这里把三件事做成可交互的玩法：主题（概念）、抽签（惊喜）、称号（社交货币）。
 * 只改共享 state，真正的重绘由页面通过 handlers 触发。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var Photos = global.ArchivePhotos;
  var Collection = global.ArchiveCollection;

  var LOTTERY_STEP = 70;

  var els = {};
  var handlers = {};
  var state = null;
  var rolling = false;
  var spinning = false;
  var copyToneId = '';
  var autoTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function pickRandom(pool) {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function pickUnique(pool, count) {
    var rest = pool.slice();
    var picked = [];
    while (picked.length < count && rest.length) {
      picked.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    }
    return picked;
  }

  function themeById(id) {
    var found = CONFIG.themes.filter(function (theme) { return theme.id === id; });
    return found.length ? found[0] : null;
  }

  /* ---------- 抽签：滚动若干帧后定格 ---------- */

  function runLottery(button, onTick, onSettle) {
    if (rolling) return;
    rolling = true;
    button.classList.add('is-rolling');

    var elapsed = 0;
    var timer = setInterval(function () {
      elapsed += LOTTERY_STEP;
      if (elapsed >= CONFIG.lotteryMs) {
        clearInterval(timer);
        rolling = false;
        button.classList.remove('is-rolling');
        onSettle();
        return;
      }
      onTick();
    }, LOTTERY_STEP);
  }

  /* ---------- 风格（外观） ---------- */

  /*
   * 「我要变」只管一件事：长什么样。
   * 主题本身是一套版式；「年度存档袋」还带三种版式，所以把三种版式也摊平成
   * 同一组可选项，外观选择就只剩这一处，不会再出现第二个「版式」面板。
   */
  function styleOptions() {
    var options = [];
    CONFIG.themes.forEach(function (theme) {
      if (theme.id === 'archive') {
        CONFIG.templates.forEach(function (template) {
          options.push({
            id: 'archive:' + template.id,
            label: template.short || template.name,
            name: template.name,
            ariaLabel: theme.name + ' · ' + template.name + '：' + template.desc,
            themeId: theme.id,
            templateId: template.id,
            desc: template.desc
          });
        });
        return;
      }
      options.push({
        id: theme.id,
        label: theme.short,
        name: theme.name,
        ariaLabel: theme.name + '：' + theme.hook,
        themeId: theme.id,
        templateId: null,
        desc: theme.desc
      });
    });
    return options;
  }

  var options = [];

  function optionIndexById(optionId) {
    for (var i = 0; i < options.length; i++) {
      if (options[i].id === optionId) return i;
    }
    return -1;
  }

  function optionById(optionId) {
    var idx = optionIndexById(optionId);
    return idx >= 0 ? options[idx] : null;
  }

  /* 当前状态对应哪一个风格 */
  function currentOptionId() {
    for (var i = 0; i < options.length; i++) {
      var option = options[i];
      if (option.themeId !== state.themeId) continue;
      if (option.templateId && option.templateId !== state.templateId) continue;
      return option.id;
    }
    return options.length ? options[0].id : '';
  }

  function buildThemeOptions() {
    options = styleOptions();

    /* 看得懂的选项列表：名字就是海报上会出现的标题 */
    options.forEach(function (option) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.setAttribute('role', 'radio');
      chip.setAttribute('data-option', option.id);
      chip.setAttribute('aria-label', option.ariaLabel);
      chip.textContent = option.name;
      chip.addEventListener('click', function () {
        stopAutoCycle();
        selectOption(option.id);
      });
      els.styleChips.appendChild(chip);
    });
  }

  function updateCollectionHint() {
    if (!els.collectionHint) return;
    var theme = themeById(state.themeId);
    var tags = (theme && theme.tags) || [];
    var themeNote = tags.indexOf('badge') >= 0
      ? '带稀有度的成语称号，印在海报上并写进笔记正文'
      : '这套海报不印称号，仍会写进笔记正文并收进图鉴';
    var storageNote = Collection.isLoaded()
      ? (Collection.isPersistent()
        ? '图鉴保存在本机小工具存储里，下次打开还在'
        : '当前客户端不支持图鉴存档（需 9.46+），仅本次会话有效')
      : '';
    els.collectionHint.textContent = storageNote ? (themeNote + ' · ' + storageNote) : themeNote;
  }

  function syncTheme() {
    var optionId = currentOptionId();
    var option = optionById(optionId);
    els.styleName.textContent = option ? option.name : '';
    els.styleDesc.textContent = option ? option.desc : '';
    /* 面板折起来时，这一行也要说清现在是什么风格 */
    if (els.themeFoldText) {
      els.themeFoldText.textContent = '当前：' + (option ? option.name : '');
    }
    els.panelCompose.hidden = state.themeId !== 'compose' || Photos.count() === 0;
    els.panelAward.hidden = state.themeId !== 'award';
    /* 关键词只有海报真会印的风格才显示；称号恒定可抽（写进笔记正文 + 收进图鉴） */
    var theme = themeById(state.themeId);
    var tags = (theme && theme.tags) || [];
    els.panelKeywords.hidden = tags.indexOf('keywords') < 0;
    updateCollectionHint();

    var chips = els.styleChips.querySelectorAll('.chip');
    Array.prototype.forEach.call(chips, function (chip) {
      var active = chip.getAttribute('data-option') === optionId;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-checked', active ? 'true' : 'false');
    });
  }

  /*
   * 「随机换一种」：做成会滚动的转盘抽奖。
   *
   * 不是静默替换，而是像抽奖机一样：转盘持续加速滚动、越滚越快，
   * 最后减速停在某一套上，停下时震一下并把结果写进预览。
   * 滚动期间每帧换风格并实时重绘预览，所以用户全程看得到效果在变。
   */
  function spinRandomStyle() {
    if (spinning) return;
    if (options.length < 2) return;

    spinning = true;
    var total = options.length;
    var startOptionId = currentOptionId();
    var startIdx = Math.max(0, optionIndexById(startOptionId));
    var targetOffset = 1 + Math.floor(Math.random() * (total - 1));
    var totalSteps = total * 2 + targetOffset;
    var current = startOptionId;
    var started = global.performance && global.performance.now ? global.performance.now() : Date.now();
    var duration = 1600;
    var lastPosterSync = 0;

    els.styleRandom.disabled = true;
    els.styleRandom.classList.add('is-rolling');
    els.styleRandom.textContent = '转动中…';
    els.stylePreview.classList.add('is-rolling');

    function finish() {
      spinning = false;
      els.styleRandom.disabled = false;
      els.styleRandom.classList.remove('is-rolling');
      els.styleRandom.textContent = '随机换一种';
      els.stylePreview.classList.remove('is-rolling');
      els.stylePreview.classList.add('is-settling');
      global.setTimeout(function () {
        els.stylePreview.classList.remove('is-settling');
      }, 420);
      handlers.vibrate('medium');
    }

    function step() {
      if (!spinning) return;

      var now = global.performance && global.performance.now ? global.performance.now() : Date.now();
      var progress = Math.min(1, (now - started) / duration);

      /* 先快后慢：progress 走缓出曲线，转速逐渐降下来 */
      var eased = 1 - Math.pow(1 - progress, 3);
      var stepped = Math.min(totalSteps, Math.max(1, Math.round(eased * totalSteps)));
      var nextIdx = (startIdx + stepped) % total;
      var candidate = options[nextIdx];
      if (candidate && candidate.id !== current) {
        current = candidate.id;
        applyStyle(candidate, false);
      }

      /* 主海报较重，节流刷新；小预览每帧都刷，保证跟手 */
      if (now - lastPosterSync >= 150) {
        lastPosterSync = now;
        if (handlers.onChange) handlers.onChange();
      }

      if (progress < 1) {
        global.requestAnimationFrame(step);
        return;
      }

      /* 落定：停在目标选项上，保证与起始风格不同 */
      var finalOption = options[(startIdx + targetOffset) % total] || optionById(current);
      if (finalOption) {
        current = finalOption.id;
        applyStyle(finalOption, true);
      }
      finish();
    }

    global.requestAnimationFrame(step);
  }

  /* 只改外观与预览，不触发整页重绘；settle 为真时补一次正式重绘 */
  function applyStyle(option, settle) {
    if (!option) return;
    if (option.themeId !== state.themeId ||
        (option.templateId && option.templateId !== state.templateId)) {
      state.themeId = option.themeId;
      if (option.templateId) state.templateId = option.templateId;
      if (!state.textTouched.title) {
        var theme = themeById(option.themeId);
        if (theme) {
          state.title = theme.title;
          els.title.value = theme.title;
        }
      }
      if (!state.textTouched.summary) {
        var themeSummary = themeById(option.themeId);
        if (themeSummary) {
          state.summary = themeSummary.summary;
          els.summary.value = themeSummary.summary;
        }
      }
    }
    syncTheme();
    if (settle) handlers.onThemeChange();
    else if (handlers.onPreview) handlers.onPreview();
    else handlers.onChange();
  }

  function selectOption(optionId) {
    var option = optionById(optionId);
    if (!option) return;
    if (option.themeId === state.themeId &&
        (!option.templateId || option.templateId === state.templateId)) return;

    var theme = themeById(option.themeId);
    if (!theme) return;

    state.themeId = option.themeId;
    if (option.templateId) state.templateId = option.templateId;
    if (!state.textTouched.title) {
      state.title = theme.title;
      els.title.value = theme.title;
    }
    if (!state.textTouched.summary) {
      state.summary = theme.summary;
      els.summary.value = theme.summary;
    }
    syncTheme();
    handlers.onThemeChange();
  }

  /* ---------- 年度关键词 ---------- */

  function buildKeywordChips() {
    CONFIG.keywords.forEach(function (keyword) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.setAttribute('data-keyword', keyword);
      chip.setAttribute('aria-pressed', 'false');
      chip.textContent = keyword;
      els.keywords.appendChild(chip);
    });
    syncKeywordChips();
  }

  function syncKeywordChips() {
    var selected = state.keywords;
    var isFull = selected.length >= CONFIG.keywordMax;
    var chips = els.keywords.querySelectorAll('.chip');
    Array.prototype.forEach.call(chips, function (chip) {
      var keyword = chip.getAttribute('data-keyword');
      var active = selected.indexOf(keyword) >= 0;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      chip.disabled = !active && isFull;
    });
    els.keywordCount.textContent = selected.length + ' / ' + CONFIG.keywordMax;
  }

  function toggleKeyword(keyword) {
    var index = state.keywords.indexOf(keyword);
    if (index >= 0) {
      state.keywords.splice(index, 1);
    } else if (state.keywords.length < CONFIG.keywordMax) {
      state.keywords.push(keyword);
    } else {
      return;
    }
    handlers.vibrate('light');
    syncKeywordChips();
    handlers.onChange();
  }

  /*
   * 一组文案：标题 + 一句话一起换。
   * 之前标题和一句话各有一套「选风格 + 换一个」，控件重复两遍；
   * 现在共用一组语气按钮，点一下同时换上两句，之后仍可单独改写。
   */
  function pickCopy(toneId) {
    var tone = null;
    if (toneId) {
      tone = CONFIG.copyStyles.find(function (item) { return item.id === toneId; }) || null;
    }
    if (!tone) {
      tone = CONFIG.copyStyles.find(function (item) { return item.id === copyToneId; }) || CONFIG.copyStyles[0];
    }
    if (!tone) return;

    copyToneId = tone.id;

    var titles = tone.titles.filter(function (item) { return item !== state.title; });
    var summaries = tone.summaries.filter(function (item) { return item !== state.summary; });

    if (titles.length) {
      state.title = pickRandom(titles);
      state.textTouched.title = true;
      els.title.value = state.title;
    }
    if (summaries.length) {
      state.summary = pickRandom(summaries);
      state.textTouched.summary = true;
      els.summary.value = state.summary;
    }

    syncCopyTones();
    handlers.vibrate('light');
    handlers.onChange();
  }

  function buildCopyStyles() {
    CONFIG.copyStyles.forEach(function (style) {
      var tone = document.createElement('button');
      tone.type = 'button';
      tone.className = 'tone-dot';
      tone.setAttribute('role', 'radio');
      tone.setAttribute('data-tone', style.id);
      tone.setAttribute('aria-label', style.name + '语气');
      tone.setAttribute('aria-checked', 'false');
      tone.textContent = style.name;
      tone.addEventListener('click', function () {
        pickCopy(style.id);
      });
      els.copyTones.appendChild(tone);
    });
  }

  function syncCopyTones() {
    var tones = els.copyTones.querySelectorAll('.tone-dot');
    Array.prototype.forEach.call(tones, function (tone) {
      var active = tone.getAttribute('data-tone') === copyToneId;
      tone.classList.toggle('is-active', active);
      tone.setAttribute('aria-checked', active ? 'true' : 'false');
    });
  }

  function lotteryKeywords() {
    runLottery(els.keywordLottery, function () {
      state.keywords = pickUnique(CONFIG.keywords, CONFIG.keywordMax);
      syncKeywordChips();
      handlers.onChange();
    }, function () {
      state.keywords = pickUnique(CONFIG.keywords, CONFIG.keywordMax);
      syncKeywordChips();
      handlers.vibrate('medium');
      handlers.onChange();
      handlers.toast('抽到：' + state.keywords.join(' · '));
    });
  }

  /* ---------- 构成词 ---------- */

  function syncComposeCount() {
    var filled = state.composeWords.filter(function (word) { return !!word; }).length;
    els.composeCount.textContent = filled + ' / ' + state.composeWords.length;
  }

  function syncWords() {
    var photos = Photos.list();
    var words = state.composeWords;
    while (words.length < photos.length) words.push('');

    els.words.textContent = '';
    photos.forEach(function (photo, index) {
      var item = document.createElement('div');
      item.className = 'word-item';

      var label = document.createElement('span');
      label.className = 'word-index';
      label.textContent = '第 ' + (index + 1) + ' 张';
      item.appendChild(label);

      var input = document.createElement('input');
      input.className = 'word-input';
      input.type = 'text';
      input.maxLength = 6;
      input.value = words[index] || '';
      input.setAttribute('data-index', String(index));
      input.setAttribute('aria-label', '第 ' + (index + 1) + ' 张的构成词');
      item.appendChild(input);

      els.words.appendChild(item);
    });
    syncComposeCount();
    els.panelCompose.hidden = state.themeId !== 'compose' || photos.length === 0;
  }

  function fillWordsRandomly() {
    var pool = pickUnique(CONFIG.composeWords, CONFIG.composeWords.length);
    state.composeWords = Photos.list().map(function (photo, index) {
      return pool[index % pool.length];
    });
    syncWords();
    handlers.onChange();
  }

  function randomWords() {
    if (!Photos.count()) {
      handlers.toast('先添加照片');
      return;
    }
    runLottery(els.wordsRandom, fillWordsRandomly, function () {
      fillWordsRandomly();
      handlers.vibrate('medium');
      handlers.toast('构成词已随机填好');
    });
  }

  /* ---------- 奖项 ---------- */

  function lotteryAward() {
    runLottery(els.awardLottery, function () {
      state.awardName = pickRandom(CONFIG.awardNames);
      els.award.value = state.awardName;
      handlers.onChange();
    }, function () {
      state.awardName = pickRandom(CONFIG.awardNames);
      els.award.value = state.awardName;
      handlers.vibrate('medium');
      handlers.onChange();
      handlers.toast('抽到「' + state.awardName + '」');
    });
  }

  function randomReason() {
    runLottery(els.reasonRandom, function () {
      state.awardReason = pickRandom(CONFIG.awardReasons);
      els.reason.value = state.awardReason;
      handlers.onChange();
    }, function () {
      state.awardReason = pickRandom(CONFIG.awardReasons);
      els.reason.value = state.awardReason;
      handlers.vibrate('medium');
      handlers.onChange();
    });
  }

  /* ---------- 年度称号（300 条成语 + 加权稀有度） ---------- */

  var RARITIES = ['SSR', 'SR', 'R'];

  function pickRarity() {
    var weights = CONFIG.badgeRarityWeights;
    var total = 0;
    RARITIES.forEach(function (rarity) { total += weights[rarity] || 1; });

    var roll = Math.random() * total;
    for (var i = 0; i < RARITIES.length; i++) {
      roll -= weights[RARITIES[i]] || 1;
      if (roll <= 0) return RARITIES[i];
    }
    return RARITIES[RARITIES.length - 1];
  }

  function pickBadge() {
    var pool = global.ArchiveIdioms || [];
    if (!pool.length) return { name: '年度存档员', rarity: 'R', story: '' };
    var entry = pool[Math.floor(Math.random() * pool.length)];
    return { name: entry.w, rarity: pickRarity(), story: entry.s };
  }

  function syncBadge() {
    var badge = state.badge;
    if (!badge) {
      els.badgeName.textContent = '点右边抽一个';
      els.badgeName.removeAttribute('data-rarity');
      els.badgeRarity.textContent = '⌛ 待抽取';
      els.badgeRarity.setAttribute('data-rarity', '');
      els.badgeStory.textContent = '';
      return;
    }
    els.badgeName.textContent = badge.name;
    els.badgeName.setAttribute('data-rarity', badge.rarity);
    els.badgeRarity.textContent = badge.rarity;
    els.badgeRarity.setAttribute('data-rarity', badge.rarity);
    els.badgeStory.textContent = badge.story || '';
  }

  function lotteryBadge() {
    runLottery(els.badgeButton, function () {
      state.badge = pickBadge();
      syncBadge();
    }, function () {
      state.badge = pickBadge();
      syncBadge();
      handlers.vibrate('medium');
      handlers.onChange();
      Collection.add(state.badge).then(function () {
        syncCollection();
        handlers.toast('抽到 ' + state.badge.rarity + ' · ' + state.badge.name);
      });
    });
  }

  /* ---------- 称号图鉴 ---------- */

  function syncCollection() {
    var total = (global.ArchiveIdioms || []).length;
    var count = Collection.count();
    els.collectionCount.textContent = '已收集 ' + count + ' / ' + total;
    /* 进度条：把「集卡」的进度直接画出来 */
    if (els.collectionBar) {
      var ratio = total > 0 ? Math.min(1, count / total) : 0;
      els.collectionBar.style.width = (ratio * 100).toFixed(1) + '%';
    }
    updateCollectionHint();
  }

  function renderCollectionList() {
    var list = Collection.list();
    els.collectionList.textContent = '';

    if (!list.length) {
      var empty = document.createElement('li');
      empty.className = 'collection-empty';
      empty.textContent = '还没有称号，先抽一个吧';
      els.collectionList.appendChild(empty);
      return;
    }

    list.forEach(function (item) {
      var row = document.createElement('li');
      row.className = 'collection-item';

      var head = document.createElement('div');
      head.className = 'collection-head';

      var rarity = document.createElement('span');
      rarity.className = 'collection-rarity';
      rarity.setAttribute('data-rarity', item.r);
      rarity.textContent = item.r;

      var word = document.createElement('span');
      word.className = 'collection-word';
      word.textContent = item.w;

      head.appendChild(rarity);
      head.appendChild(word);

      var story = document.createElement('p');
      story.className = 'collection-story';
      story.textContent = item.s;

      row.appendChild(head);
      row.appendChild(story);
      els.collectionList.appendChild(row);
    });
  }

  function openCollection() {
    renderCollectionList();
    els.collectionModal.hidden = false;
  }

  function closeCollection() {
    els.collectionModal.hidden = true;
  }

  /* ---------- 自动轮播：点开即切 + 单帧轻渲染（跳过 520ms 入场重绘，丝滑不卡顿） ---------- */

  var AUTO_STEP_MS = 900;

  function stepAutoCycle() {
    if (!options.length) return;
    var idx = optionIndexById(currentOptionId());
    var next = options[(idx + 1) % options.length];
    if (!next) return;
    applyStyle(next, false);
    if (handlers.onQuickThemeChange) handlers.onQuickThemeChange();
  }

  function stopAutoCycle() {
    var wasRunning = !!autoTimer;
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
    els.themeAuto.setAttribute('aria-pressed', 'false');
    els.themeAuto.textContent = '自动轮播';
    if (wasRunning && handlers.onAutoCycleEnd) handlers.onAutoCycleEnd();
  }

  function startAutoCycle() {
    stopAutoCycle();
    els.themeAuto.setAttribute('aria-pressed', 'true');
    els.themeAuto.textContent = '停止轮播';
    stepAutoCycle();
    autoTimer = setInterval(stepAutoCycle, AUTO_STEP_MS);
  }

  function toggleAutoCycle() {
    if (autoTimer) stopAutoCycle();
    else startAutoCycle();
  }

  /* ---------- 事件绑定 ---------- */

  function bindEvents() {
    els.themeAuto.addEventListener('click', toggleAutoCycle);

    els.styleRandom.addEventListener('click', function () {
      stopAutoCycle();
      spinRandomStyle();
    });

    els.keywords.addEventListener('click', function (event) {
      var chip = event.target.closest ? event.target.closest('.chip') : null;
      if (chip && !chip.disabled) toggleKeyword(chip.getAttribute('data-keyword'));
    });

    els.copyRandom.addEventListener('click', function () {
      pickCopy();
    });

    els.words.addEventListener('input', function (event) {
      var input = event.target;
      if (!input.classList || !input.classList.contains('word-input')) return;
      state.composeWords[Number(input.getAttribute('data-index'))] = input.value;
      syncComposeCount();
      handlers.onChange();
    });

    els.award.addEventListener('input', function () {
      state.awardName = els.award.value;
      handlers.onChange();
    });

    els.reason.addEventListener('input', function () {
      state.awardReason = els.reason.value;
      handlers.onChange();
    });

    els.wordsRandom.addEventListener('click', randomWords);
    els.awardLottery.addEventListener('click', lotteryAward);
    els.reasonRandom.addEventListener('click', randomReason);
    els.keywordLottery.addEventListener('click', lotteryKeywords);
    els.badgeButton.addEventListener('click', lotteryBadge);

    els.collectionButton.addEventListener('click', openCollection);
    els.collectionClose.addEventListener('click', closeCollection);
    els.collectionModal.addEventListener('click', function (event) {
      if (event.target === els.collectionModal) closeCollection();
    });
  }

  function init(config) {
    state = config.state;
    handlers = config.handlers;
    els = {
      themeAuto: byId('btn-theme-auto'),
      styleChips: byId('style-chips'),
      styleName: byId('style-name'),
      styleDesc: byId('style-desc'),
      themeFoldText: byId('theme-fold-text'),
      styleRandom: byId('btn-style-random'),
      keywords: byId('keywords'),
      keywordCount: byId('keyword-count'),
      keywordLottery: byId('btn-keyword-lottery'),
      copyTones: byId('copy-tones'),
      copyRandom: byId('btn-copy'),
      title: byId('in-title'),
      summary: byId('in-summary'),
      panelCompose: byId('panel-compose'),
      panelAward: byId('panel-award'),
      panelKeywords: byId('panel-keywords'),
      panelBadge: byId('panel-badge'),
      words: byId('words'),
      composeCount: byId('compose-count'),
      wordsRandom: byId('btn-words-random'),
      award: byId('in-award'),
      awardLottery: byId('btn-award-lottery'),
      reason: byId('in-reason'),
      reasonRandom: byId('btn-reason-random'),
      badgeName: byId('badge-name'),
      badgeRarity: byId('badge-rarity'),
      badgeStory: byId('badge-story'),
      badgeButton: byId('btn-badge'),
      collectionCount: byId('collection-count'),
      collectionBar: byId('collection-bar-fill'),
      collectionHint: byId('collection-hint'),
      collectionList: byId('collection-list'),
      collectionModal: byId('collection-modal'),
      collectionButton: byId('btn-collection'),
      collectionClose: byId('btn-collection-close'),
      stylePreview: byId('style-preview')
    };
    buildThemeOptions();
    buildKeywordChips();
    buildCopyStyles();
    bindEvents();
    syncTheme();
    syncWords();
    syncBadge();
    syncCollection();
    Collection.load().then(syncCollection);
  }

  /* 把 state 里的奖项 / 理由同步回输入框（载入模板时用） */
  function syncAwardInputs() {
    els.award.value = state.awardName || '';
    els.reason.value = state.awardReason || '';
  }

  global.ArchivePlay = {
    init: init,
    syncTheme: syncTheme,
    syncWords: syncWords,
    syncBadge: syncBadge,
    syncCollection: syncCollection,
    syncKeywords: syncKeywordChips,
    syncAwardInputs: syncAwardInputs,
    stopAutoCycle: stopAutoCycle
  };
})(window);
