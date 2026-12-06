/*
 * 照片仓库：选图 → 解码 → 等比缩小 → 供海报绘制
 *
 * 约束（官方《能力清单》）：
 *   - 只能用 <input type="file"> 选图，系统选择器仅支持图片和视频；
 *   - 图片仅在实现功能所必需的范围内使用，全部留在内存，不外传、不落盘；
 *   - 缩略图用 data: URI（原图解码后立即 revoke blob URL，避免长期持有文件句柄）。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;
  var MAX_SIDE = CONFIG.poster.maxPhotoSide;
  var THUMB_SIDE = 240;

  var photos = [];
  var sequence = 0;

  function nextId() {
    sequence += 1;
    return 'photo-' + sequence;
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = function () { reject(new Error('图片解码失败')); };
      image.src = url;
    });
  }

  function scaleInto(image, maxSide) {
    var naturalWidth = image.naturalWidth || image.width;
    var naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) throw new Error('图片尺寸无效');

    var scale = Math.min(1, maxSide / Math.max(naturalWidth, naturalHeight));
    var width = Math.max(1, Math.round(naturalWidth * scale));
    var height = Math.max(1, Math.round(naturalHeight * scale));

    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建画布');
    context.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in context) context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    return canvas;
  }

  function isImageFile(file) {
    return !!file && typeof file.type === 'string' && file.type.indexOf('image/') === 0;
  }

  function readOneFile(file) {
    var url = URL.createObjectURL(file);
    return loadImage(url).then(function (image) {
      var rawCanvas = scaleInto(image, MAX_SIDE);
      var Enhance = global.ArchiveEnhance;
      var canvas = Enhance && Enhance.enhancePhoto ? Enhance.enhancePhoto(rawCanvas) : rawCanvas;
      var thumbCanvas = scaleInto(image, THUMB_SIDE);
      URL.revokeObjectURL(url);
      return {
        ok: true,
        photo: {
          id: nextId(),
          canvas: canvas,
          filterCache: {},
          thumb: thumbCanvas.toDataURL('image/jpeg', 0.72),
          width: canvas.width,
          height: canvas.height,
          /* 贴合参数：fit=cover 铺满 / contain 完整显示；focus 为 null 表示自动 */
          fit: 'cover',
          zoom: 1,
          focusX: null,
          focusY: null
        }
      };
    }, function (err) {
      URL.revokeObjectURL(url);
      return { ok: false, name: file.name || '未命名图片', message: err.message };
    });
  }

  /*
   * 返回 { added, errors, notImage, overflow }
   *   added    成功入库的照片
   *   errors   解码失败的文件（逐个回报，不影响其他文件）
   *   notImage 非图片文件数量
   *   overflow  超出上限被忽略的数量
   */
  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    var room = Math.max(0, CONFIG.limits.maxPhotos - photos.length);
    var imageFiles = files.filter(isImageFile);
    var accepted = imageFiles.slice(0, room);
    var overflow = imageFiles.length - accepted.length;

    if (!accepted.length) {
      return Promise.resolve({
        added: [],
        errors: [],
        notImage: files.length - imageFiles.length,
        overflow: overflow
      });
    }

    return Promise.all(accepted.map(readOneFile)).then(function (results) {
      var added = [];
      var errors = [];
      results.forEach(function (result) {
        if (result.ok) {
          photos.push(result.photo);
          added.push(result.photo);
        } else {
          errors.push(result);
        }
      });
      return {
        added: added,
        errors: errors,
        notImage: files.length - imageFiles.length,
        overflow: overflow
      };
    });
  }

  function indexOf(id) {
    for (var i = 0; i < photos.length; i++) {
      if (photos[i].id === id) return i;
    }
    return -1;
  }

  function remove(id) {
    var index = indexOf(id);
    if (index < 0) return false;
    photos.splice(index, 1);
    return true;
  }

  /* delta: -1 左移 / +1 右移；越界时保持原位并返回 false */
  function move(id, delta) {
    var index = indexOf(id);
    if (index < 0) return false;
    var target = index + delta;
    if (target < 0 || target >= photos.length) return false;
    var moved = photos[target];
    photos[target] = photos[index];
    photos[index] = moved;
    return true;
  }

  function list() {
    return photos.slice();
  }

  /* 直接放入一张已渲染好的画布（模板照片用），并可标记为模板照片 */
  function addCanvas(canvas, isSample) {
    var thumbCanvas = scaleInto(canvas, THUMB_SIDE);
    var photo = {
      id: nextId(),
      canvas: canvas,
      filterCache: {},
      thumb: thumbCanvas.toDataURL('image/jpeg', 0.72),
      width: canvas.width,
      height: canvas.height,
      fit: 'cover',
      zoom: 1,
      focusX: null,
      focusY: null,
      sample: !!isSample
    };
    photos.push(photo);
    return photo;
  }

  function hasSamples() {
    for (var i = 0; i < photos.length; i++) {
      if (photos[i].sample) return true;
    }
    return false;
  }

  function removeSamples() {
    var before = photos.length;
    photos = photos.filter(function (photo) { return !photo.sample; });
    return before - photos.length;
  }

  function count() {
    return photos.length;
  }

  function get(id) {
    var index = indexOf(id);
    return index < 0 ? null : photos[index];
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /* 只接受文档里出现过的字段，避免写入脏数据 */
  function setAdjust(id, patch) {
    var photo = get(id);
    if (!photo || !patch) return false;

    if (patch.fit === 'cover' || patch.fit === 'contain') photo.fit = patch.fit;
    if (typeof patch.zoom === 'number' && isFinite(patch.zoom)) {
      photo.zoom = clamp(patch.zoom, CONFIG.adjust.minZoom, CONFIG.adjust.maxZoom);
    }
    if (typeof patch.focusX === 'number' && isFinite(patch.focusX)) {
      photo.focusX = clamp(patch.focusX, 0, 1);
    }
    if (typeof patch.focusY === 'number' && isFinite(patch.focusY)) {
      photo.focusY = clamp(patch.focusY, 0, 1);
    }
    return true;
  }

  function resetAdjust(id) {
    var photo = get(id);
    if (!photo) return false;
    photo.fit = 'cover';
    photo.zoom = 1;
    photo.focusX = null;
    photo.focusY = null;
    return true;
  }

  /* 替换单张：保留原位置与 id，重置贴合参数 */
  function replace(id, file) {
    if (!isImageFile(file)) {
      return Promise.resolve({ ok: false, name: (file && file.name) || '未命名文件', message: '只能选择图片或视频文件' });
    }
    return readOneFile(file).then(function (result) {
      if (!result.ok) return result;
      var index = indexOf(id);
      if (index < 0) return { ok: false, name: file.name, message: '照片已不存在' };
      result.photo.id = id;
      photos[index] = result.photo;
      return { ok: true, photo: result.photo };
    });
  }

  function clear() {
    photos = [];
  }

  global.ArchivePhotos = {
    addFiles: addFiles,
    addCanvas: addCanvas,
    hasSamples: hasSamples,
    removeSamples: removeSamples,
    remove: remove,
    move: move,
    list: list,
    count: count,
    get: get,
    indexOf: indexOf,
    setAdjust: setAdjust,
    resetAdjust: resetAdjust,
    replace: replace,
    clear: clear
  };
})(window);
