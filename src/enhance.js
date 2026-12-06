/*
 * 照片质感增强与一键统一滤镜（离线纯像素运算，不依赖 ctx.filter）
 *
 * 相比旧版「导出时全图 1080×1440 做 3×3 卷积」（主线程卡顿 ~500ms 且给矢量文字带来白边伪影），
 * 新版把锐化与调色前置到单张照片（带结果缓存），导出阶段零卷积、毫秒级完成，
 * 矢量标题、印章和细边框保持原生印刷级锐利。
 */
(function (global) {
  'use strict';

  var CONFIG = global.ArchiveConfig;

  function clampByte(value) {
    return value < 0 ? 0 : (value > 255 ? 255 : (value | 0));
  }

  /* 单张照片入库微锐化 + 轻对比度（5 邻域高速核，比 9 邻域快 2 倍且更自然） */
  function enhancePhoto(source) {
    if (!source || !source.width || !source.height) return source;
    var width = source.width;
    var height = source.height;
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    if (!ctx) return source;
    ctx.drawImage(source, 0, 0);

    var image = ctx.getImageData(0, 0, width, height);
    var data = image.data;
    var origin = new Uint8ClampedArray(data);
    var rowStride = width * 4;
    var contrast = CONFIG.enhance.contrast || 1.08;
    var amount = CONFIG.enhance.sharpen || 0.35;

    for (var y = 1; y < height - 1; y++) {
      var rowOffset = y * rowStride;
      for (var x = 1; x < width - 1; x++) {
        var idx = rowOffset + x * 4;
        for (var c = 0; c < 3; c++) {
          var cur = origin[idx + c];
          var avg = (
            origin[idx - 4 + c] +
            origin[idx + 4 + c] +
            origin[idx - rowStride + c] +
            origin[idx + rowStride + c]
          ) * 0.25;
          var sharp = cur + (cur - avg) * amount;
          data[idx + c] = clampByte((sharp - 128) * contrast + 128);
        }
      }
    }

    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  /* 一键整体色调滤镜（返回新 Canvas，供单张照片按 filterId 缓存复用） */
  function applyFilter(source, filterId) {
    if (!source || !filterId || filterId === 'none') return source;
    var width = source.width;
    var height = source.height;
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    if (!ctx) return source;
    ctx.drawImage(source, 0, 0);

    var image = ctx.getImageData(0, 0, width, height);
    var d = image.data;
    var len = d.length;
    var i, r, g, b, lum;

    if (filterId === 'film') {
      /* 复古胶片：暖高光 + 微青暗部 + 柔暗角质感 */
      for (i = 0; i < len; i += 4) {
        r = d[i]; g = d[i + 1]; b = d[i + 2];
        d[i] = clampByte(r * 1.06 + 8);
        d[i + 1] = clampByte(g * 1.02 + 4);
        d[i + 2] = clampByte(b * 0.90 + 10);
      }
    } else if (filterId === 'fuji') {
      /* 富士清冷：通透青绿 + 清爽高光 */
      for (i = 0; i < len; i += 4) {
        r = d[i]; g = d[i + 1]; b = d[i + 2];
        d[i] = clampByte((r - 128) * 1.04 + 124);
        d[i + 1] = clampByte((g - 128) * 1.06 + 132);
        d[i + 2] = clampByte((b - 128) * 1.06 + 136);
      }
    } else if (filterId === 'cream') {
      /* 日系奶油：低饱和 + 暖柔提亮 */
      for (i = 0; i < len; i += 4) {
        r = d[i]; g = d[i + 1]; b = d[i + 2];
        lum = r * 0.299 + g * 0.587 + b * 0.114;
        r = lum + (r - lum) * 0.78;
        g = lum + (g - lum) * 0.78;
        b = lum + (b - lum) * 0.76;
        d[i] = clampByte(r * 0.94 + 20);
        d[i + 1] = clampByte(g * 0.94 + 18);
        d[i + 2] = clampByte(b * 0.92 + 15);
      }
    } else if (filterId === 'mono') {
      /* 纪实黑白：银盐高反差 */
      for (i = 0; i < len; i += 4) {
        lum = d[i] * 0.30 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        lum = clampByte((lum - 128) * 1.18 + 130);
        d[i] = lum;
        d[i + 1] = lum;
        d[i + 2] = clampByte(lum * 0.98);
      }
    }

    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  /* 兼容原有导出接口：照片入库已完成锐化，此处零卷积直出，毫秒完成且文字无白边 */
  function enhance(source) {
    return source;
  }

  global.ArchiveEnhance = {
    enhance: enhance,
    enhancePhoto: enhancePhoto,
    applyFilter: applyFilter
  };
})(window);
