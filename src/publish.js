/*
 * 导出与发布：导出海报（强制落到最终帧）、支持附赠 P2 称号签文卡双图连发、保存相册、带活动话题发笔记
 * 页面通过 hooks 注入 toast / setBusy / isReady / isBusy / getState / getModel，避免与 UI 逻辑耦合。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var Bridge = global.ArchiveBridge;
  var Motion = global.ArchiveMotion;
  var Enhance = global.ArchiveEnhance;
  var Poster = global.ArchivePoster;

  var els = null;
  var hooks = null;

  var THEME_HOOKS = {
    compose: '✨ 你的 2026 由什么构成？来评论区晒晒你的年度词👇',
    award: '🏆 这一年辛苦啦！你最想给自己颁什么奖？',
    film: '🎞️ 把 2026 冲成一卷胶片，哪一帧你最舍不得删？',
    archive: '📁 我的 2026 已盖章存档，你也来封存这一年吧～',
    letter: '✉️ 写给 2027 的自己：愿明年的今天，我们依然热烈。',
    calendar: '📅 一年十二个月都被认真过了一遍，2027 见！',
    festive: '🎆 和 2026 好好道别，祝看到这条笔记的你新年红火！'
  };

  function init(options) {
    els = options.els;
    hooks = options.hooks;
  }

  /* 正在播入场动效时先跳到最终帧，保证导出的海报是完整的 */
  function exportPosterDataUrl(quality) {
    Motion.finish();
    try {
      var enhanced = Enhance.enhance(els.poster);
      return enhanced.toDataURL('image/jpeg', quality || CONFIG.poster.jpegQuality);
    } catch (err) {
      console.warn('[publish] 导出海报失败', err);
      hooks.toast('导出海报失败：' + (err && err.message ? err.message : '未知错误'));
      return null;
    }
  }

  /* 生成 P2 年度称号签文鉴定卡（1080×1440） */
  function exportBadgeCardDataUrl(quality) {
    var model = hooks && hooks.getModel ? hooks.getModel() : null;
    if (!model || !model.badge || !model.badge.name || !Poster.renderBadgeCard) return null;
    try {
      var cardCanvas = document.createElement('canvas');
      cardCanvas.width = CONFIG.poster.width;
      cardCanvas.height = CONFIG.poster.height;
      if (!Poster.renderBadgeCard(cardCanvas, model)) return null;
      return cardCanvas.toDataURL('image/jpeg', quality || CONFIG.poster.jpegQuality);
    } catch (err) {
      console.warn('[publish] 导出称号签文卡失败', err);
      return null;
    }
  }

  function topicNames() {
    return CONFIG.topics.main.name + ' ' + CONFIG.topics.sub.name;
  }

  function buildNote(state) {
    var title = (state.title || CONFIG.note.title).slice(0, CONFIG.note.titleMax);
    var parts = [state.summary || state.awardReason || CONFIG.defaults.summary];
    if (state.gift) {
      parts.push('@' + state.gift + ' 你的 2026 我也一起存档啦，轮到你交卷了👇');
    }
    if (state.badge && state.badge.name) {
      var story = state.badge.story ? '（' + state.badge.story + '）' : '';
      parts.push('🎁 抽到称号：' + state.badge.rarity + ' · ' + state.badge.name + story);
    }
    if (state.keywords && state.keywords.length) {
      parts.push('🏷️ 年度关键词：' + state.keywords.join(' / '));
    }
    var hook = THEME_HOOKS[state.themeId];
    if (hook) parts.push(hook);
    if (CONFIG.appendTopicTextToContent) parts.push(topicNames());
    return { title: title, content: parts.join('\n\n') };
  }

  function savePoster(generatedDataUrl) {
    if (!hooks.isReady() || hooks.isBusy()) return;
    var dataUrl = generatedDataUrl || exportPosterDataUrl();
    if (!dataUrl) return;

    Bridge.vibrateShort('medium');
    hooks.setBusy(true);
    Bridge.saveImageToPhotosAlbum(dataUrl).then(function (result) {
      hooks.setBusy(false);
      hooks.toast(result.ok ? '已保存到相册' : '保存失败：' + result.message);
    });
  }

  function postNote(generatedDataUrl, withBadgeCard) {
    if (!hooks.isReady() || hooks.isBusy()) return;
    var dataUrl = generatedDataUrl || exportPosterDataUrl();
    if (!dataUrl) return;

    var state = hooks.getState();
    var note = buildNote(state);
    var badgeDataUrl = withBadgeCard ? exportBadgeCardDataUrl() : null;

    Bridge.vibrateShort('medium');
    hooks.setBusy(true);

    var tasks = [Bridge.writeTempFile(dataUrl)];
    if (badgeDataUrl) tasks.push(Bridge.writeTempFile(badgeDataUrl));

    Promise.all(tasks).then(function (paths) {
      var mainPath = paths[0] || dataUrl;
      var payload = {
        title: note.title,
        content: note.content,
        imagePath: mainPath
      };
      if (badgeDataUrl) {
        payload.imagePaths = [mainPath, paths[1] || badgeDataUrl];
      }
      return Bridge.postNote(payload);
    }).then(function (result) {
      hooks.setBusy(false);
      if (result.ok && result.tagsApplied === false) {
        hooks.toast('已唤起发布页，但未能自动带上话题，请手动添加 ' + topicNames());
        return;
      }
      hooks.toast(result.ok ? '已唤起发布页，确认发布即可带上活动话题' : '唤起发布页失败：' + result.message);
    }, function (err) {
      hooks.setBusy(false);
      console.warn('[publish] 发笔记失败', err);
      hooks.toast('唤起发布页失败：' + (err && err.message ? err.message : '未知错误'));
    });
  }

  global.ArchivePublish = {
    init: init,
    exportPosterDataUrl: exportPosterDataUrl,
    exportBadgeCardDataUrl: exportBadgeCardDataUrl,
    savePoster: savePoster,
    postNote: postNote
  };
})(window);
