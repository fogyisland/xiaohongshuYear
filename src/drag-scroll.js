/*
 * 横向拖动滚动：给模板条这类横向列表用。
 *
 * 之前依赖浏览器原生横向滚动，手机上能滑，桌面端用鼠标却拖不动
 * （鼠标拖拽只会选中文本）。这里自己实现一套：
 *   - 鼠标按下后横向拖动，直接改 scrollLeft；
 *   - 触摸时把 touch-action 设为 pan-y，浏览器只处理竖向滚动，
 *     横向手势交给我们，行为与鼠标一致；
 *   - 拖动超过阈值就判定为「拖」，松手后补发的那次 click 会被吃掉，
 *     避免误载入某个模板。
 */
(function (global) {
  'use strict';

  var els = {};

  var dragging = false;
  var moved = false;
  var startX = 0;
  var startY = 0;
  var startScroll = 0;
  var pointerId = null;

  var THRESHOLD = 6;

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragging = true;
    moved = false;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startScroll = els.strip.scrollLeft;
  }

  function onPointerMove(event) {
    if (!dragging) return;

    var dx = event.clientX - startX;
    var dy = event.clientY - startY;

    if (!moved) {
      if (Math.abs(dx) < THRESHOLD && Math.abs(dy) < THRESHOLD) return;
      /* 竖向为主时不抢手势，交给页面滚动 */
      if (Math.abs(dy) > Math.abs(dx)) {
        dragging = false;
        return;
      }
      moved = true;
      els.strip.classList.add('is-dragging');
      if (els.strip.setPointerCapture) {
        try {
          els.strip.setPointerCapture(event.pointerId);
        } catch (err) {
          console.warn('[drag] 无法捕获指针', err);
        }
      }
    }

    if (event.cancelable) event.preventDefault();
    els.strip.scrollLeft = startScroll - dx;
  }

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    els.strip.classList.remove('is-dragging');
    if (pointerId !== null && els.strip.releasePointerCapture) {
      try {
        els.strip.releasePointerCapture(pointerId);
      } catch (err) {
        /* 指针已释放时忽略 */
      }
    }
    pointerId = null;
  }

  function onClick(event) {
    /* 拖动结束后浏览器会补一次 click，这里拦住，避免误触模板 */
    if (!moved) return;
    moved = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function init(options) {
    els = options.els;

    els.strip.addEventListener('pointerdown', onPointerDown);
    els.strip.addEventListener('pointermove', onPointerMove);
    els.strip.addEventListener('pointerup', endDrag);
    els.strip.addEventListener('pointercancel', endDrag);
    els.strip.addEventListener('click', onClick, true);
  }

  global.ArchiveDragScroll = {
    init: init
  };
})(window);
