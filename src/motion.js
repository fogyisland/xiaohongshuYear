/*
 * 动效基元：rAF 补间 + 减弱动效偏好
 * 只做两件事：按时间推进 0→1 的进度、允许外部随时取消或直接跳到终点。
 * 页面隐藏或系统开启「减弱动态效果」时不播动画，直接落到最终帧。
 */
(function (global) {
  'use strict';

  var active = null;

  function prefersReducedMotion() {
    try {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (err) {
      return false;
    }
  }

  function now() {
    return global.performance && global.performance.now ? global.performance.now() : Date.now();
  }

  function cancel() {
    if (!active) return;
    global.cancelAnimationFrame(active.frame);
    active = null;
  }

  /* 正在播放时直接跳到最终帧（导出海报前必须调用，避免导出入场中途的画面） */
  function finish() {
    if (!active) return;
    var current = active;
    active = null;
    global.cancelAnimationFrame(current.frame);
    current.onFrame(1);
    if (current.onDone) current.onDone();
  }

  function start(options) {
    cancel();

    if (prefersReducedMotion() || global.document.hidden) {
      options.onFrame(1);
      if (options.onDone) options.onDone();
      return;
    }

    var duration = Math.max(1, options.duration || 400);
    var startTime = now();
    active = { frame: 0, onFrame: options.onFrame, onDone: options.onDone };

    function tick() {
      if (!active) return;
      var progress = Math.min(1, Math.max(0, (now() - startTime) / duration));
      options.onFrame(progress);
      if (progress >= 1) {
        var done = active.onDone;
        active = null;
        if (done) done();
        return;
      }
      active.frame = global.requestAnimationFrame(tick);
    }

    active.frame = global.requestAnimationFrame(tick);
  }

  function isAnimating() {
    return !!active;
  }

  global.ArchiveMotion = {
    start: start,
    cancel: cancel,
    finish: finish,
    isAnimating: isAnimating,
    prefersReducedMotion: prefersReducedMotion
  };
})(window);
