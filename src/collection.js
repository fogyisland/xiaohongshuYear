/*
 * 称号图鉴：把抽到的称号存下来，凑成一本「图鉴」
 *
 * 存储遵循官方《能力清单》§3.7：统一使用容器 Storage（客户端 9.46+），
 * 版本不达标、SDK 缺失或调用失败时**不回退浏览器存储**，只在内存里保留本次会话的记录。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var Bridge = global.ArchiveBridge;

  var items = [];
  var loaded = false;
  var persistent = false;

  function sanitize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.w !== 'string' || !raw.w) return null;
    return {
      w: raw.w,
      r: raw.r === 'SSR' || raw.r === 'SR' ? raw.r : 'R',
      s: typeof raw.s === 'string' ? raw.s : '',
      t: typeof raw.t === 'number' ? raw.t : 0
    };
  }

  function parse(text) {
    if (!text) return [];
    try {
      var parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitize).filter(function (item) { return !!item; });
    } catch (err) {
      console.warn('[collection] 图鉴数据解析失败', err);
      return [];
    }
  }

  function load() {
    return Promise.all([
      Bridge.canUseStorage(),
      Bridge.getStorage(CONFIG.collectionKey)
    ]).then(function (results) {
      var supported = !!results[0];
      var text = results[1];
      if (text) items = parse(text);
      loaded = true;
      persistent = supported;
      return items.slice();
    }, function (err) {
      console.warn('[collection] 读取图鉴失败', err);
      loaded = true;
      persistent = false;
      return items.slice();
    });
  }

  function persist() {
    return Bridge.setStorage(CONFIG.collectionKey, JSON.stringify(items)).then(function (ok) {
      persistent = ok;
      return ok;
    }, function (err) {
      console.warn('[collection] 写入图鉴失败', err);
      persistent = false;
      return false;
    });
  }

  /* 新抽到的排最前；同一条只保留最新一次 */
  function add(badge) {
    if (!badge || !badge.name) return Promise.resolve(false);
    var entry = {
      w: badge.name,
      r: badge.rarity || 'R',
      s: badge.story || '',
      t: Date.now()
    };
    items = [entry].concat(items.filter(function (item) { return item.w !== entry.w; }));
    return persist();
  }

  function list() {
    return items.slice();
  }

  function count() {
    return items.length;
  }

  function isLoaded() {
    return loaded;
  }

  function isPersistent() {
    return persistent;
  }

  global.ArchiveCollection = {
    load: load,
    add: add,
    list: list,
    count: count,
    isLoaded: isLoaded,
    isPersistent: isPersistent
  };
})(window);
