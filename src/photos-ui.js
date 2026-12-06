/*
 * 照片面板：缩略图列表 + 选图 / 替换 / 排序 / 删除
 * 只管这一块 UI 与照片仓库的交互，状态变化通过 api 回调交给页面。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var Photos = global.ArchivePhotos;

  var els = {};
  var api = {};

  function init(options) {
    els = options.els;
    api = options.api;
    bindEvents();
  }

  function createThumbButton(action, photoId, index, symbol, label) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'thumb-btn thumb-btn-' + action;
    button.setAttribute('data-action', action);
    button.setAttribute('data-id', photoId);
    button.setAttribute('aria-label', label + '第 ' + (index + 1) + ' 张照片');
    button.textContent = symbol;
    return button;
  }

  /* newIds：本次新增的照片（给它们一个入场动画） */
  function renderThumbs(newIds) {
    var list = Photos.list();
    var fresh = newIds || [];

    els.list.textContent = '';

    list.forEach(function (photo, index) {
      var item = document.createElement('li');
      item.className = fresh.indexOf(photo.id) >= 0 ? 'thumb is-new' : 'thumb';
      item.setAttribute('data-id', photo.id);

      var image = document.createElement('img');
      image.className = 'thumb-img';
      image.src = photo.thumb;
      image.alt = '第 ' + (index + 1) + ' 张照片，点击可在海报上调整位置';
      item.appendChild(image);

      var badge = document.createElement('span');
      badge.className = 'thumb-badge';
      badge.textContent = String(index + 1);
      item.appendChild(badge);

      var left = createThumbButton('left', photo.id, index, '‹', '左移');
      left.disabled = index === 0;
      item.appendChild(left);

      var right = createThumbButton('right', photo.id, index, '›', '右移');
      right.disabled = index === list.length - 1;
      item.appendChild(right);

      item.appendChild(createThumbButton('remove', photo.id, index, '×', '删除'));
      els.list.appendChild(item);
    });

    els.count.textContent = list.length + ' / ' + CONFIG.limits.maxPhotos;
    api.afterRender();
  }

  function handleAction(action, photoId) {
    var changed = false;
    if (action === 'left') changed = Photos.move(photoId, -1);
    else if (action === 'right') changed = Photos.move(photoId, 1);
    else if (action === 'remove') changed = Photos.remove(photoId);
    if (!changed) return;

    api.vibrate('light');
    renderThumbs();
    api.onStructuralChange();
  }

  function reportAddResult(result) {
    if (result.added.length) {
      api.vibrate('light');
      api.toast('已添加 ' + result.added.length + ' 张照片');
      return;
    }
    if (result.errors.length) {
      api.toast(result.errors[0].message + '（' + result.errors.length + ' 张未读取）');
      return;
    }
    if (result.overflow > 0) {
      api.toast('最多 ' + CONFIG.limits.maxPhotos + ' 张，已忽略多出的 ' + result.overflow + ' 张');
      return;
    }
    if (result.notImage > 0) api.toast('只能选择图片或视频文件');
  }

  function addFiles(fileList) {
    if (!fileList || !fileList.length) return;

    /* 有示例照片时，添加自己的照片会替换掉它们 */
    var replaced = Photos.hasSamples() ? Photos.removeSamples() : 0;

    api.setBusy(true);
    Photos.addFiles(fileList).then(function (result) {
      api.setBusy(false);
      renderThumbs(result.added.map(function (photo) { return photo.id; }));
      api.onStructuralChange();
      if (replaced > 0) api.toast('已用你的照片替换 ' + replaced + ' 张示例');
      reportAddResult(result);
    }, function (err) {
      api.setBusy(false);
      console.warn('[photos-ui] 读取照片失败', err);
      api.toast('读取照片失败：' + (err && err.message ? err.message : '未知错误'));
    });
  }

  function replace(photoId, file) {
    if (!file) return;

    api.setBusy(true);
    Photos.replace(photoId, file).then(function (result) {
      api.setBusy(false);
      if (!result.ok) {
        api.toast(result.message || '替换失败');
        return;
      }
      api.vibrate('light');
      renderThumbs([result.photo.id]);
      api.onStructuralChange();
      api.toast('已替换这张照片');
    }, function (err) {
      api.setBusy(false);
      console.warn('[photos-ui] 替换照片失败', err);
      api.toast('替换失败：' + (err && err.message ? err.message : '未知错误'));
    });
  }

  function bindEvents() {
    els.list.addEventListener('click', function (event) {
      var button = event.target.closest ? event.target.closest('.thumb-btn') : null;
      if (button) {
        if (!button.disabled) handleAction(button.getAttribute('data-action'), button.getAttribute('data-id'));
        return;
      }
      var item = event.target.closest ? event.target.closest('.thumb') : null;
      if (item) api.onSelect(item.getAttribute('data-id'));
    });
  }

  global.ArchivePhotosUI = {
    init: init,
    renderThumbs: renderThumbs,
    addFiles: addFiles,
    replace: replace
  };
})(window);
