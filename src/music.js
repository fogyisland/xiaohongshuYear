/*
 * 背景音乐：3 首暖冬和弦配乐（均为公有领域，随包内置，不联网）
 *   - 进入页面时随机挑选 1 首作为起播曲目；
 *   - 播完当前曲目后自动按顺序轮播下一首，循环播放；
 *   - 浏览器若拦截自动播放，等用户第一次点页面任意位置时静默开始；
 *   - 点右上角喇叭按钮随时暂停 / 恢复；切到后台自动暂停。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var els = {};
  var handlers = {};

  var wanted = true;          /* 用户意愿：默认想听 */
  var tracks = [];
  var currentIndex = 0;
  var gestureHandler = null;  /* 自动播放被拦截时挂的一次性手势监听 */

  var GESTURE_EVENTS = ['pointerdown', 'touchend', 'keydown'];

  function setButtonState(on) {
    els.button.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.button.setAttribute('aria-label', on ? '关闭背景音乐' : '开启背景音乐');
  }

  function fail(message) {
    wanted = false;
    disarmGesture();
    setButtonState(false);
    handlers.toast(message);
  }

  function onPlay() {
    setButtonState(true);
  }

  function onPause() {
    setButtonState(false);
  }

  function onError() {
    var code = els.audio.error ? els.audio.error.code : 0;
    if (code === 4) fail('背景音乐格式不支持，已跳过');
    else fail('背景音乐加载失败，已跳过');
  }

  function disarmGesture() {
    if (!gestureHandler) return;
    GESTURE_EVENTS.forEach(function (name) {
      document.removeEventListener(name, gestureHandler, true);
    });
    gestureHandler = null;
  }

  /* 自动播放被拦截：等第一次用户手势再播 */
  function armGestureStart() {
    if (gestureHandler) return;

    gestureHandler = function (event) {
      if (els.button.contains(event.target)) return;
      disarmGesture();
      if (wanted) play();
    };

    GESTURE_EVENTS.forEach(function (name) {
      document.addEventListener(name, gestureHandler, true);
    });
  }

  function play() {
    var promise;
    try {
      promise = els.audio.play();
    } catch (err) {
      console.warn('[music] 播放失败', err);
      fail('背景音乐播放失败，已跳过');
      return;
    }
    if (promise && typeof promise.catch === 'function') {
      promise.catch(function (err) {
        if (err && err.name === 'NotAllowedError') {
          armGestureStart();
          return;
        }
        console.warn('[music] 播放被拒绝', err);
        fail('背景音乐播放失败，已跳过');
      });
    }
  }

  function applyTrack(index, shouldLoad) {
    if (!tracks.length) return;
    currentIndex = ((index % tracks.length) + tracks.length) % tracks.length;
    var track = tracks[currentIndex];
    els.audio.setAttribute('src', track.src);
    els.audio.setAttribute('aria-label', '背景音乐：' + track.name + '（暖冬和弦）');
    if (shouldLoad) {
      try {
        els.audio.load();
      } catch (err) {
        /* 忽略个别容器不支持显式 load */
      }
    }
  }

  function nextTrack() {
    if (!tracks.length) return;
    applyTrack(currentIndex + 1, true);
    if (wanted) play();
  }

  function toggle() {
    if (!els.audio.paused) {
      wanted = false;
      disarmGesture();
      els.audio.pause();
      setButtonState(false);
      return;
    }
    wanted = true;
    play();
  }

  function init(options) {
    els = options.els;
    handlers = options.handlers;
    tracks = (CONFIG && Array.isArray(CONFIG.tracks) && CONFIG.tracks.length)
      ? CONFIG.tracks.slice()
      : [{ id: 'jingle', name: '铃儿响叮当', src: './jingle-bells.mp3' }];

    els.audio.loop = false;
    try {
      els.audio.volume = 0.38;
    } catch (err) {
      /* 部分移动 WebView 音量由系统硬件控制，忽略 */
    }

    /* 进页面随机选 1 首起播，播完后按曲目表顺序轮播 */
    var startIdx = Math.floor(Math.random() * tracks.length);
    applyTrack(startIdx, false);

    els.audio.addEventListener('play', onPlay);
    els.audio.addEventListener('pause', onPause);
    els.audio.addEventListener('ended', nextTrack);
    els.audio.addEventListener('error', onError);

    els.button.addEventListener('click', function () {
      handlers.vibrate('light');
      toggle();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (!els.audio.paused) els.audio.pause();
      } else if (wanted && els.audio.paused) {
        play();
      }
    });

    wanted = true;
    setButtonState(!els.audio.paused);
    play();
  }

  global.ArchiveMusic = {
    init: init,
    toggle: toggle,
    nextTrack: nextTrack,
    getTrackId: function () { return tracks[currentIndex] ? tracks[currentIndex].id : ''; }
  };
})(window);
