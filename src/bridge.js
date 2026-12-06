/*
 * 小红书小工具 JSBridge 封装
 *
 * 只调用官方《能力清单》列出的 window.xhs.miniTool.* 方法：
 *   postNote / writeTempFile / saveImageToPhotosAlbum / getLaunchOptions /
 *   getWindowInfo / vibrateShort
 * 版本判断遵循 §3.6（buildVersion 末 3 位是编译序号，判断时忽略）。
 * 所有失败都返回结构化结果并 console.warn，不静默吞错、不伪造成功。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var buildVersionPromise = null;
  var notified = {};

  function warn(scope, err) {
    var message = (err && (err.errMsg || err.message)) || String(err);
    console.warn('[bridge] ' + scope + ' 失败：' + message);
    return message;
  }

  /* 能力被跳过的提示只说一次，避免同一个方法反复刷屏 */
  function notifyOnce(key, message) {
    if (notified[key]) return;
    notified[key] = true;
    console.warn('[bridge] ' + message);
  }

  function clampText(text, maxLength) {
    var chars = Array.from(String(text == null ? '' : text));
    return chars.length > maxLength ? chars.slice(0, maxLength).join('') : chars.join('');
  }

  function getMiniTool() {
    var xhs = global.xhs;
    return (xhs && xhs.miniTool) || null;
  }

  function hasMethods(miniTool, methodNames) {
    if (!miniTool) return false;
    for (var i = 0; i < methodNames.length; i++) {
      if (typeof miniTool[methodNames[i]] !== 'function') return false;
    }
    return true;
  }

  function readBuildVersion(launchOptions) {
    var env = launchOptions && launchOptions.miniToolEnv;
    var value = env && env.buildVersion;
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
    var version = Number(value);
    return Number.isSafeInteger(version) ? version : null;
  }

  function getClientVersion(buildVersion) {
    return Number.isSafeInteger(buildVersion) && buildVersion > 0
      ? Math.floor(buildVersion / 1000)
      : null;
  }

  function isClientVersionAtLeast(buildVersion, minimumClientVersion) {
    var clientVersion = getClientVersion(buildVersion);
    return clientVersion !== null && clientVersion >= minimumClientVersion;
  }

  async function resolveBuildVersion() {
    var xhs = global.xhs;
    var syncVersion = readBuildVersion(xhs && xhs.launchOptions);
    if (syncVersion !== null) return syncVersion;

    var miniTool = getMiniTool();
    if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') return null;

    try {
      var launchOptions = await miniTool.getLaunchOptions();
      return readBuildVersion(launchOptions);
    } catch (err) {
      warn('getLaunchOptions', err);
      return null;
    }
  }

  function getBuildVersion() {
    if (!buildVersionPromise) buildVersionPromise = resolveBuildVersion();
    return buildVersionPromise;
  }

  /* 有明确最低客户端版本要求的 API：版本不达标或方法缺失都返回 null */
  async function getMiniToolForClient(minimumClientVersion, methodNames) {
    var names = methodNames.join('/');

    /* 根本不在小红书容器里：这是浏览器预览的正常情况，说清楚就好 */
    if (!getMiniTool()) {
      notifyOnce('no-container:' + names, '当前不在小红书容器内，跳过 ' + names);
      return null;
    }

    var buildVersion = await getBuildVersion();
    if (!isClientVersionAtLeast(buildVersion, minimumClientVersion)) {
      var known = getClientVersion(buildVersion) !== null;
      notifyOnce(
        'version:' + names + ':' + minimumClientVersion,
        (known ? '客户端版本低于 ' : '客户端版本未知（需 ') +
          minimumClientVersion + (known ? '，跳过 ' : '+），跳过 ') + names
      );
      return null;
    }

    var miniTool = getMiniTool();
    if (!hasMethods(miniTool, methodNames)) {
      notifyOnce('missing:' + names, 'SDK 缺少方法：' + names);
      return null;
    }
    return miniTool;
  }

  /* 未注明最低版本的 API：不得推定版本支持，只检查命名空间与方法是否存在 */
  function getMiniToolWithMethods(methodNames) {
    var miniTool = getMiniTool();
    if (!hasMethods(miniTool, methodNames)) {
      notifyOnce('absent:' + methodNames.join('/'), '当前环境未提供：' + methodNames.join('/'));
      return null;
    }
    return miniTool;
  }

  function isNativeEnvironment() {
    return !!getMiniTool();
  }

  async function writeTempFile(dataUri) {
    var miniTool = getMiniToolWithMethods(['writeTempFile']);
    if (!miniTool) return null;
    try {
      var result = await miniTool.writeTempFile({ data: dataUri });
      var filePath = result && result.filePath;
      if (typeof filePath === 'string' && filePath) return filePath;
      warn('writeTempFile', '未返回 filePath');
      return null;
    } catch (err) {
      warn('writeTempFile', err);
      return null;
    }
  }

  async function saveImageToPhotosAlbum(dataUri) {
    var miniTool = await getMiniToolForClient(CONFIG.clientMin.saveImage, ['saveImageToPhotosAlbum']);
    if (!miniTool) {
      return { ok: false, reason: 'unavailable', message: '当前客户端不支持保存相册（需 9.42+）' };
    }
    var filePath = await writeTempFile(dataUri);
    try {
      await miniTool.saveImageToPhotosAlbum({ filePath: filePath || dataUri });
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: 'failed', message: warn('saveImageToPhotosAlbum', err) };
    }
  }

  async function buildPostNoteOptions(payload) {
    var paths = Array.isArray(payload.imagePaths) && payload.imagePaths.length
      ? payload.imagePaths
      : [payload.imagePath];
    var resources = paths.filter(Boolean).map(function (url) {
      return { url: url };
    });
    var options = {
      title: clampText(payload.title, CONFIG.note.titleMax),
      content: clampText(payload.content, CONFIG.note.contentMax),
      tags: CONFIG.tags,
      mediaInfo: { image_resources: resources }
    };
    var buildVersion = await getBuildVersion();
    if (isClientVersionAtLeast(buildVersion, CONFIG.clientMin.pageType)) {
      options.pageType = 'photo_publish';
    }
    return options;
  }

  /*
   * 兜底：个别客户端若不接受 tags 字段（本地参数校验失败），去掉 tags 再试一次，
   * 让用户至少能进发布页；正文里已带话题名，提示用户手动确认话题即可。
   */
  async function retryWithoutTags(options) {
    var miniTool = getMiniToolWithMethods(['postNote']);
    if (!miniTool) return null;
    var fallback = {};
    Object.keys(options).forEach(function (key) {
      if (key !== 'tags') fallback[key] = options[key];
    });
    try {
      await miniTool.postNote(fallback);
      return fallback;
    } catch (err) {
      warn('postNote（无 tags 重试）', err);
      return null;
    }
  }

  async function postNote(payload) {
    var miniTool = getMiniToolWithMethods(['postNote']);
    if (!miniTool) {
      return { ok: false, reason: 'unavailable', message: '当前环境未注入小红书发笔记能力' };
    }
    if (!payload || (!payload.imagePath && !(Array.isArray(payload.imagePaths) && payload.imagePaths.length))) {
      return { ok: false, reason: 'invalid', message: '缺少可发布的图片' };
    }
    var options = await buildPostNoteOptions(payload);
    try {
      await miniTool.postNote(options);
      return { ok: true, tagsApplied: true, options: options };
    } catch (err) {
      var message = warn('postNote', err);
      var fallback = await retryWithoutTags(options);
      if (fallback) return { ok: true, tagsApplied: false, message: message, options: fallback };
      return { ok: false, reason: 'failed', message: message, options: options };
    }
  }

  async function vibrateShort(type) {
    var miniTool = await getMiniToolForClient(CONFIG.clientMin.vibrate, ['vibrateShort']);
    if (!miniTool) return false;
    try {
      await miniTool.vibrateShort({ type: type });
      return true;
    } catch (err) {
      warn('vibrateShort', err);
      return false;
    }
  }

  function isVisibleRect(rect) {
    return !!rect && rect.width > 0 && rect.height > 0;
  }

  function applyContentTop(info) {
    var menuButtons = (info && info.menuButtons) || {};
    var capsule = menuButtons.capsule;
    var rects = isVisibleRect(capsule)
      ? [capsule]
      : [menuButtons.back, menuButtons.me, menuButtons.share].filter(isVisibleRect);
    var safeTop = info && info.safeArea && typeof info.safeArea.top === 'number' ? info.safeArea.top : 0;
    var top = rects.reduce(function (acc, rect) {
      return Math.max(acc, rect.bottom);
    }, safeTop);
    document.documentElement.style.setProperty('--content-top', (top + 8) + 'px');
  }

  async function readWindowInfo() {
    var miniTool = await getMiniToolForClient(CONFIG.clientMin.windowInfo, ['getWindowInfo']);
    if (!miniTool) return null;
    try {
      var info = await miniTool.getWindowInfo();
      applyContentTop(info);
      return info;
    } catch (err) {
      warn('getWindowInfo', err);
      return null;
    }
  }

  /*
   * 容器 Storage（官方 §3.7）：正常业务统一用它，不回退浏览器存储。
   * 版本不达标 / SDK 缺失 / 调用失败一律返回 null / false，由调用方决定降级。
   */
  async function getStorage(key) {
    var miniTool = await getMiniToolForClient(CONFIG.clientMin.storage, ['getStorage']);
    if (!miniTool) return null;
    try {
      var result = await miniTool.getStorage({ key: key });
      var data = result && result.data;
      return typeof data === 'string' && data ? data : null;
    } catch (err) {
      warn('getStorage', err);
      return null;
    }
  }

  async function setStorage(key, value) {
    var miniTool = await getMiniToolForClient(CONFIG.clientMin.storage, ['setStorage']);
    if (!miniTool) return false;
    try {
      var result = await miniTool.setStorage({ key: key, data: value });
      return !!result && result.errMsg === 'setStorage:ok';
    } catch (err) {
      warn('setStorage', err);
      return false;
    }
  }

  async function canUseStorage() {
    var miniTool = await getMiniToolForClient(CONFIG.clientMin.storage, ['getStorage', 'setStorage']);
    return !!miniTool;
  }

  global.ArchiveBridge = {
    isNativeEnvironment: isNativeEnvironment,
    getBuildVersion: getBuildVersion,
    getClientVersion: getClientVersion,
    isClientVersionAtLeast: isClientVersionAtLeast,
    canUseStorage: canUseStorage,
    writeTempFile: writeTempFile,
    saveImageToPhotosAlbum: saveImageToPhotosAlbum,
    postNote: postNote,
    vibrateShort: vibrateShort,
    readWindowInfo: readWindowInfo,
    getStorage: getStorage,
    setStorage: setStorage
  };
})(window);
