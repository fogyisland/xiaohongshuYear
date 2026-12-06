/*
 * 分享码：把「玩法配置」编码成一段可复制的短码
 *
 * 小工具完全离线、不能联网，所以没有真正的短链服务；这里的做法是：
 *   - 分享码 = 玩法配置（主题 / 版式 / 文字 / 关键词 / 构成词 / 奖项 / 称号 / 贴纸）的 base64url
 *   - 对方把码粘回工具即可载入同一套玩法；链接带 #s= 码时打开小工具也会自动载入
 *   - 剪贴板 API 被容器禁用，所以提供的是「可选中文本 + 手动复制」的替代方案
 */
(function (global) {
  'use strict';

  function toBase64Url(text) {
    var binary;
    if (typeof global.TextEncoder === 'function') {
      var bytes = new global.TextEncoder().encode(text);
      binary = '';
      for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    } else {
      binary = global.unescape(global.encodeURIComponent(text));
    }
    return global.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(code) {
    var text = String(code).replace(/-/g, '+').replace(/_/g, '/');
    while (text.length % 4) text += '=';
    var binary = global.atob(text);
    if (typeof global.TextDecoder === 'function') {
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new global.TextDecoder().decode(bytes);
    }
    return global.decodeURIComponent(global.escape(binary));
  }

  /* 只带玩法配置，不带照片（照片无法分享） */
  function pick(state) {
    return {
      v: 1,
      t: state.themeId,
      m: state.templateId,
      f: state.filterId || 'none',
      ti: state.title,
      s: state.summary,
      o: state.owner,
      d: state.date,
      g: state.gift,
      k: state.keywords,
      c: state.composeWords,
      a: state.awardName,
      ar: state.awardReason,
      b: state.badge ? state.badge.name : '',
      br: state.badge ? state.badge.rarity : '',
      st: state.stickers
    };
  }

  function encode(state) {
    try {
      return toBase64Url(JSON.stringify(pick(state)));
    } catch (err) {
      console.warn('[share] 生成分享码失败', err);
      return '';
    }
  }

  function decode(code) {
    if (!code) return null;
    var text = String(code).trim();
    if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
    try {
      var data = JSON.parse(fromBase64Url(text));
      if (!data || typeof data !== 'object' || data.v !== 1) return null;
      return data;
    } catch (err) {
      console.warn('[share] 分享码解析失败', err);
      return null;
    }
  }

  function readCodeFromLink(loc) {
    var source = (loc.hash || '') + '&' + (loc.search || '');
    var match = source.match(/[?&#]s=([A-Za-z0-9_-]+)(?:&|$)/);
    return match ? decode(match[1]) : null;
  }

  function read(value) {
    var text = value.trim();
    if (!/^(?:https?:|\/)/i.test(text)) return decode(text);
    try {
      return readCodeFromLink(new global.URL(text, global.location));
    } catch (err) {
      console.warn('[share] 无法读取分享链接', err);
      return null;
    }
  }

  /* 从当前链接里取分享码：#s=xxx 或 ?s=xxx */
  function readFromLocation() {
    return readCodeFromLink(global.location);
  }

  function buildLink(code) {
    var loc = global.location || {};
    var origin = loc.origin && loc.origin !== 'null' ? loc.origin : '';
    return origin + (loc.pathname || '') + '#s=' + code;
  }

  global.ArchiveShare = {
    encode: encode,
    decode: decode,
    read: read,
    pick: pick,
    readFromLocation: readFromLocation,
    buildLink: buildLink
  };
})(window);
