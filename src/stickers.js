/*
 * 贴纸层：小红书风 emoji 贴纸
 *
 * 点一下加到海报上（默认落在预设空位），然后直接在海报上拖动调整位置；
 * 选中态在面板里高亮，可以删除。贴纸会随海报一起导出和分享。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;

  var els = {};
  var handlers = {};
  var stickers = [];
  var sequence = 0;
  var selectedId = null;
  var dragging = null;

  function init(options) {
    els = options.els;
    handlers = options.handlers;
    bindCanvas();
    renderList();
  }

  function nextId() {
    sequence += 1;
    return 'sticker-' + sequence;
  }

  var VECTOR_LABELS = {
    'V:2026': '2026',
    'V:NICE': 'NICE!',
    'V:STAR': '✦',
    'V:TAPE': 'ARCHIVE'
  };

  function displayLabel(emoji) {
    return VECTOR_LABELS[emoji] || emoji;
  }

  function add(emoji) {
    var slot = CONFIG.stickerSlots[stickers.length % CONFIG.stickerSlots.length];
    var sticker = {
      id: nextId(),
      emoji: emoji,
      x: slot.x,
      y: slot.y,
      size: CONFIG.stickerSize,
      scale: 1,
      rotate: 0
    };
    stickers.push(sticker);
    selectedId = sticker.id;
    renderList();
    handlers.onChange();
    return sticker;
  }

  function transform(id, deltaScale, deltaRotate) {
    for (var i = 0; i < stickers.length; i++) {
      if (stickers[i].id !== id) continue;
      if (deltaScale) {
        var nextScale = (stickers[i].scale || 1) + deltaScale;
        stickers[i].scale = Math.max(0.6, Math.min(2.0, Math.round(nextScale * 10) / 10));
      }
      if (deltaRotate) {
        stickers[i].rotate = ((stickers[i].rotate || 0) + deltaRotate) % (Math.PI * 2);
      }
      selectedId = id;
      renderList();
      handlers.onChange();
      return true;
    }
    return false;
  }

  function remove(id) {
    var before = stickers.length;
    stickers = stickers.filter(function (item) { return item.id !== id; });
    if (selectedId === id) selectedId = null;
    if (stickers.length !== before) {
      renderList();
      handlers.onChange();
    }
  }

  function clear() {
    stickers = [];
    selectedId = null;
    renderList();
    handlers.onChange();
  }

  function list() {
    return stickers.map(function (item) {
      return {
        id: item.id,
        emoji: item.emoji,
        x: item.x,
        y: item.y,
        size: item.size,
        scale: item.scale || 1,
        rotate: item.rotate || 0
      };
    });
  }

  function setAll(items) {
    stickers = (items || []).map(function (item) {
      return {
        id: item.id || nextId(),
        emoji: item.emoji,
        x: typeof item.x === 'number' ? item.x : 200,
        y: typeof item.y === 'number' ? item.y : 300,
        size: item.size || CONFIG.stickerSize,
        scale: typeof item.scale === 'number' ? item.scale : 1,
        rotate: typeof item.rotate === 'number' ? item.rotate : 0
      };
    });
    selectedId = null;
    renderList();
    handlers.onChange();
  }

  /* ---------- 面板 ---------- */

  function makeToolBtn(className, id, action, text, label) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.setAttribute('data-sticker', id);
    btn.setAttribute('data-sticker-action', action);
    btn.setAttribute('aria-label', label);
    btn.textContent = text;
    return btn;
  }

  function renderList() {
    if (!els.list) return;
    els.list.textContent = '';
    if (els.count) els.count.textContent = stickers.length + ' 个';
    if (els.tip) {
      var hasAny = stickers.length > 0;
      els.tip.classList.toggle('is-active', hasAny);
      els.tip.textContent = hasAny
        ? '✋ 按住上方海报上的贴纸可自由拖动，下方按钮可缩放 / 旋转'
        : '👆 点选贴纸后，按住上方海报上的贴纸可直接拖动位置';
    }

    stickers.forEach(function (item) {
      var row = document.createElement('li');
      row.className = 'sticker-item' + (item.id === selectedId ? ' is-selected' : '');

      var label = document.createElement('span');
      label.className = 'sticker-emoji';
      label.textContent = displayLabel(item.emoji);

      var dragTag = document.createElement('span');
      dragTag.className = 'sticker-drag-hint';
      dragTag.textContent = '海报上可拖动';

      var tools = document.createElement('div');
      tools.className = 'sticker-tools';
      tools.appendChild(makeToolBtn('sticker-tool', item.id, 'smaller', '−', '缩小贴纸'));
      tools.appendChild(makeToolBtn('sticker-tool', item.id, 'bigger', '＋', '放大贴纸'));
      tools.appendChild(makeToolBtn('sticker-tool', item.id, 'rotate', '↻', '旋转贴纸'));

      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'sticker-remove';
      removeBtn.setAttribute('data-sticker', item.id);
      removeBtn.setAttribute('aria-label', '删除这个贴纸');
      removeBtn.textContent = '×';
      tools.appendChild(removeBtn);

      row.appendChild(label);
      row.appendChild(dragTag);
      row.appendChild(tools);
      els.list.appendChild(row);
    });
  }

  /* ---------- 海报上拖动 ---------- */

  function toCanvasPoint(event) {
    var rect = els.canvas.getBoundingClientRect();
    var scaleX = els.canvas.width / (rect.width || 1);
    var scaleY = els.canvas.height / (rect.height || 1);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY
    };
  }

  function hitTest(point) {
    for (var i = stickers.length - 1; i >= 0; i--) {
      var item = stickers[i];
      var radius = (item.size || 76) * (item.scale || 1) * 0.68;
      var dx = point.x - item.x;
      var dy = point.y - item.y;
      if (dx * dx + dy * dy <= radius * radius) return item;
    }
    return null;
  }

  function onPointerDown(event) {
    var point = toCanvasPoint(event);
    var hit = hitTest(point);
    if (!hit) return;

    /* 贴纸优先：拦住照片拖动 */
    event.stopPropagation();
    event.preventDefault();

    selectedId = hit.id;
    dragging = { id: hit.id, dx: point.x - hit.x, dy: point.y - hit.y };
    renderList();
    if (els.canvas.setPointerCapture) {
      try {
        els.canvas.setPointerCapture(event.pointerId);
      } catch (err) {
        console.warn('[stickers] 指针捕获失败', err);
      }
    }
  }

  function onPointerMove(event) {
    if (!dragging) return;
    var point = toCanvasPoint(event);
    for (var i = 0; i < stickers.length; i++) {
      if (stickers[i].id !== dragging.id) continue;
      stickers[i].x = Math.round(point.x - dragging.dx);
      stickers[i].y = Math.round(point.y - dragging.dy);
      break;
    }
    handlers.onChange();
  }

  function onPointerUp(event) {
    if (!dragging) return;
    dragging = null;
    if (els.canvas.releasePointerCapture) {
      try {
        els.canvas.releasePointerCapture(event.pointerId);
      } catch (err) {
        // 指针可能已释放，忽略
      }
    }
  }

  function bindCanvas() {
    els.canvas.addEventListener('pointerdown', onPointerDown, true);
    els.canvas.addEventListener('pointermove', onPointerMove, true);
    els.canvas.addEventListener('pointerup', onPointerUp, true);
    els.canvas.addEventListener('pointercancel', onPointerUp, true);
  }

  global.ArchiveStickers = {
    init: init,
    add: add,
    remove: remove,
    transform: transform,
    clear: clear,
    list: list,
    setAll: setAll,
    hitTestAt: hitTest,
    selectedId: function () { return selectedId; }
  };
})(window);
