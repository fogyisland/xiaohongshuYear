/*
 * 照片贴合调整
 *
 * 选中一张照片后进入「调整态」：
 *   - 在海报上直接拖动 → 改变裁切位置（focus）
 *   - 双指捏合 / 滑杆 → 缩放（zoom）
 *   - 完整显示 ↔ 铺满裁切（fit）
 *   - 换一张 / 重置 / 完成
 * 只修改 Photos 里的贴合参数，海报由页面统一重绘；不改动任何绘制代码。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var Photos = global.ArchivePhotos;
  var Poster = global.ArchivePoster;

  var els = {};
  var handlers = {};
  var cells = [];
  var selectedId = null;

  var pointers = {};
  var pointerCount = 0;
  var drag = null;
  var pinch = null;

  function init(options) {
    els = options.els;
    handlers = options.handlers;
    bindPoster();
    bindBar();
    syncAll();
  }

  /* ---------- 几何换算 ---------- */

  function toCanvasPoint(event) {
    var rect = els.poster.getBoundingClientRect();
    var scaleX = els.poster.width / (rect.width || 1);
    var scaleY = els.poster.height / (rect.height || 1);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY
    };
  }

  function hitTest(point) {
    for (var i = 0; i < cells.length; i++) {
      var area = cells[i].image || cells[i];
      if (point.x >= area.x && point.x <= area.x + area.w &&
          point.y >= area.y && point.y <= area.y + area.h) {
        return cells[i];
      }
    }
    return null;
  }

  function pointerDistance() {
    var ids = Object.keys(pointers);
    if (ids.length < 2) return 0;
    var a = pointers[ids[0]];
    var b = pointers[ids[1]];
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function selectedPhoto() {
    return selectedId ? Photos.get(selectedId) : null;
  }

  function selectedCell() {
    var photo = selectedPhoto();
    if (!photo) return null;
    return cells[Photos.indexOf(photo.id)] || null;
  }

  /* ---------- 海报上的指针交互 ---------- */

  function startDrag(photo, cell, point) {
    var area = cell.image || cell;
    var focus = Poster.resolveFocus(photo, cell);
    var rect = Poster.computeDrawRect(photo.canvas, area.x, area.y, area.w, area.h, {
      fit: photo.fit,
      zoom: photo.zoom,
      focusX: focus.x,
      focusY: focus.y
    });
    drag = {
      id: photo.id,
      startX: point.x,
      startY: point.y,
      focusX: focus.x,
      focusY: focus.y,
      overflowX: Math.max(0, rect.w - area.w),
      overflowY: Math.max(0, rect.h - area.h),
      moved: false
    };
  }

  function onPointerDown(event) {
    var point = toCanvasPoint(event);

    /* 点到贴纸时交给贴纸层处理，别开始拖照片 */
    var stickers = global.ArchiveStickers;
    if (stickers && stickers.hitTestAt && stickers.hitTestAt(point)) return;

    pointers[event.pointerId] = point;
    pointerCount += 1;

    if (pointerCount === 2) {
      pinch = { startDist: pointerDistance(), startZoom: currentZoom() };
      drag = null;
      return;
    }

    var cell = hitTest(point);
    if (!cell) return;
    var photo = Photos.list()[cell.index];
    if (!photo) return;

    if (selectedId !== photo.id) {
      select(photo.id);
      handlers.onSelect();
      return;
    }

    startDrag(photo, cell, point);
    if (els.poster.setPointerCapture) {
      try {
        els.poster.setPointerCapture(event.pointerId);
      } catch (err) {
        console.warn('[adjust] 指针捕获失败', err);
      }
    }
  }

  function onPointerMove(event) {
    if (!(event.pointerId in pointers)) return;
    var point = toCanvasPoint(event);
    pointers[event.pointerId] = point;

    if (pinch && pointerCount >= 2) {
      if (pinch.startDist > 0) setZoom(pinch.startZoom * pointerDistance() / pinch.startDist);
      return;
    }

    if (!drag) return;
    var dx = point.x - drag.startX;
    var dy = point.y - drag.startY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;

    Photos.setAdjust(drag.id, {
      focusX: drag.overflowX > 0 ? drag.focusX - dx / drag.overflowX : drag.focusX,
      focusY: drag.overflowY > 0 ? drag.focusY - dy / drag.overflowY : drag.focusY
    });
    handlers.onChange();
  }

  function onPointerUp(event) {
    if (!(event.pointerId in pointers)) return;
    delete pointers[event.pointerId];
    pointerCount = Math.max(0, pointerCount - 1);
    if (pointerCount < 2) pinch = null;
    if (pointerCount === 0) drag = null;
  }

  function bindPoster() {
    els.poster.addEventListener('pointerdown', onPointerDown);
    els.poster.addEventListener('pointermove', onPointerMove);
    els.poster.addEventListener('pointerup', onPointerUp);
    els.poster.addEventListener('pointercancel', onPointerUp);
  }

  /* ---------- 调整条 ---------- */

  function currentZoom() {
    var photo = selectedPhoto();
    return photo ? photo.zoom : 1;
  }

  function setZoom(value) {
    if (!selectedId) return;
    Photos.setAdjust(selectedId, { zoom: value });
    syncControls();
    handlers.onChange();
  }

  function bindBar() {
    els.zoom.addEventListener('input', function () {
      setZoom(parseFloat(els.zoom.value));
    });

    els.fit.addEventListener('click', function () {
      var photo = selectedPhoto();
      if (!photo) return;
      Photos.setAdjust(selectedId, { fit: photo.fit === 'contain' ? 'cover' : 'contain' });
      syncControls();
      handlers.onChange();
    });

    els.reset.addEventListener('click', function () {
      if (!selectedId) return;
      Photos.resetAdjust(selectedId);
      syncControls();
      handlers.onChange();
    });

    els.done.addEventListener('click', function () {
      clear();
      handlers.onSelect();
    });

    els.replace.addEventListener('click', function () {
      if (selectedId) handlers.onReplace(selectedId);
    });
  }

  /* ---------- 选中态同步 ---------- */

  function syncHighlight() {
    var cell = selectedCell();
    if (!cell) {
      els.highlight.hidden = true;
      return;
    }
    var area = cell.image || cell;
    els.highlight.hidden = false;
    els.highlight.style.left = (area.x / els.poster.width * 100) + '%';
    els.highlight.style.top = (area.y / els.poster.height * 100) + '%';
    els.highlight.style.width = (area.w / els.poster.width * 100) + '%';
    els.highlight.style.height = (area.h / els.poster.height * 100) + '%';
  }

  function syncControls() {
    var photo = selectedPhoto();
    if (!photo) return;
    var index = Photos.indexOf(photo.id);
    els.title.textContent = '第 ' + (index + 1) + ' 张';
    els.zoom.value = String(photo.zoom);
    els.zoomValue.textContent = photo.zoom.toFixed(1) + '×';
    els.fit.textContent = photo.fit === 'contain' ? '铺满裁切' : '完整显示';
  }

  function syncThumbs() {
    var items = els.thumbs.querySelectorAll('.thumb');
    Array.prototype.forEach.call(items, function (item) {
      var id = item.getAttribute('data-id');
      item.classList.toggle('is-selected', !!selectedId && id === selectedId);
    });
  }

  function syncAll() {
    var isAdjusting = !!selectedPhoto();
    els.stage.classList.toggle('is-adjusting', isAdjusting);
    els.adjust.hidden = !isAdjusting;
    syncThumbs();
    if (isAdjusting) {
      syncControls();
      syncHighlight();
    } else {
      els.highlight.hidden = true;
    }
  }

  /* ---------- 对外接口 ---------- */

  function select(id) {
    if (!Photos.get(id)) return;
    selectedId = id;
    drag = null;
    pinch = null;
    syncAll();
  }

  function clear() {
    selectedId = null;
    drag = null;
    pinch = null;
    pointers = {};
    pointerCount = 0;
    syncAll();
  }

  /* 海报重绘后调用：格子变了，选中框与可拖动范围要跟着更新 */
  function setCells(nextCells) {
    cells = nextCells || [];
    if (selectedId && !Photos.get(selectedId)) selectedId = null;
    syncAll();
  }

  global.ArchiveAdjust = {
    init: init,
    select: select,
    clear: clear,
    setCells: setCells,
    refresh: syncAll,
    selectedId: function () { return selectedId; },
    maxZoom: CONFIG.adjust.maxZoom
  };
})(window);
