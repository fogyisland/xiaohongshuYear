/*
 * 海报绘制基础件（Canvas 2D）
 * 只依赖包内能力：Canvas 2D + 系统字体，不加载任何外部图片 / 字体。
 * 语法基线 ES2017（不用可选链、空值合并、对象展开）。
 */
(function (global) {
  'use strict';

  var FAMILY = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  var SERIF_FAMILY = '"Songti SC", "STSong", "Noto Serif CJK SC", Georgia, "Times New Roman", serif';
  var MONO_FAMILY = '"SF Mono", Menlo, Consolas, "Courier New", monospace';
  var NO_LINE_START = '，。！？、；：）」』】》〉…—·,.!?;:)]}';

  var grainPatternCache = {};

  /* 每种数量可选的网格形状 [列, 行]；渲染时按「裁切损失最小」自动挑一个 */
  var GRID_SHAPES = {
    1: [[1, 1]],
    2: [[2, 1], [1, 2]],
    3: [[3, 1], [1, 3]],
    4: [[2, 2]],
    5: [[3, 2], [2, 3]],
    6: [[3, 2], [2, 3]],
    7: [[4, 2], [3, 3]],
    8: [[4, 2], [3, 3]],
    9: [[3, 3]]
  };

  /* 固定种子的伪随机，保证每次重绘的纸纹与倾斜角度一致（不闪烁） */
  function mulberry32(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function roundRectPath(ctx, x, y, w, h, radius) {
    var r = Math.max(0, Math.min(radius, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, radius, fillStyle) {
    ctx.save();
    ctx.fillStyle = fillStyle;
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.fill();
    ctx.restore();
  }

  function strokeRoundRect(ctx, x, y, w, h, radius, strokeStyle, lineWidth) {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.stroke();
    ctx.restore();
  }

  /*
   * 计算照片在目标框内的实际绘制矩形。
   * fit=cover 铺满（可溢出，由 focus 决定露哪一侧）；fit=contain 完整显示（留白居中）。
   * focus 为 0~1 归一化位置：0 = 贴左/上边缘，1 = 贴右/下边缘，0.5 = 居中。
   */
  function computeDrawRect(source, x, y, w, h, options) {
    var settings = options || {};
    var fit = settings.fit === 'contain' ? 'contain' : 'cover';
    var zoom = typeof settings.zoom === 'number' ? settings.zoom : 1;
    var focusX = typeof settings.focusX === 'number' ? settings.focusX : 0.5;
    var focusY = typeof settings.focusY === 'number' ? settings.focusY : 0.5;

    var base = fit === 'contain'
      ? Math.min(w / source.width, h / source.height)
      : Math.max(w / source.width, h / source.height);
    var drawW = source.width * base * zoom;
    var drawH = source.height * base * zoom;

    return {
      x: drawW > w ? x - (drawW - w) * focusX : x + (w - drawW) / 2,
      y: drawH > h ? y - (drawH - h) * focusY : y + (h - drawH) / 2,
      w: drawW,
      h: drawH
    };
  }

  function drawImageFit(ctx, source, x, y, w, h, options) {
    if (!source.width || !source.height) return;
    var rect = computeDrawRect(source, x, y, w, h, options);
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h);
  }

  /* 竖图放进横框要裁上下时，默认偏向保留上部（人像主体通常在上半） */
  function autoFocusY(photo, cell) {
    var cellAspect = cell.w / cell.h;
    var photoAspect = photo.width / photo.height;
    return photoAspect < cellAspect ? 0.4 : 0.5;
  }

  function resolveFocus(photo, cell) {
    return {
      x: typeof photo.focusX === 'number' ? photo.focusX : 0.5,
      y: typeof photo.focusY === 'number' ? photo.focusY : autoFocusY(photo, cell)
    };
  }

  /* 中文友好的折行：逐字测量，行首不放标点，超出 maxLines 时截断加省略号 */
  function wrapText(ctx, text, maxWidth, maxLines) {
    var paragraphs = String(text == null ? '' : text).split('\n');
    var lines = [];

    for (var p = 0; p < paragraphs.length; p++) {
      var chars = Array.from(paragraphs[p]);
      var current = '';
      for (var i = 0; i < chars.length; i++) {
        var ch = chars[i];
        var candidate = current + ch;
        if (current && ctx.measureText(candidate).width > maxWidth) {
          if (NO_LINE_START.indexOf(ch) >= 0) {
            current = candidate;
            continue;
          }
          lines.push(current);
          current = ch;
        } else {
          current = candidate;
        }
      }
      if (current) lines.push(current);
    }

    if (lines.length <= maxLines) return lines;

    var kept = lines.slice(0, maxLines);
    var last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) {
      last = last.slice(0, -1);
    }
    kept[maxLines - 1] = last + '…';
    return kept;
  }

  /* top 为文本块顶部；每行垂直居中于自己的行盒 */
  function drawLines(ctx, lines, x, top, lineHeight, align) {
    ctx.save();
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], x, top + lineHeight * (i + 0.5));
    }
    ctx.restore();
  }

  /* 字号自适应：从 baseSize 逐步缩小，直到宽度不超过 maxWidth */
  function fitFontSize(ctx, text, maxWidth, baseSize, minSize, weight, family) {
    var fontFace = family || FAMILY;
    var size = baseSize;
    while (size > minSize) {
      ctx.font = weight + ' ' + size + 'px ' + fontFace;
      if (ctx.measureText(text).width <= maxWidth) break;
      size -= 2;
    }
    ctx.font = weight + ' ' + size + 'px ' + fontFace;
    return size;
  }

  /* 带字间距的文本（Canvas 无 letterSpacing 时的兼容写法） */
  function drawSpacedText(ctx, text, x, y, spacing, align) {
    var chars = Array.from(String(text));
    var widths = chars.map(function (ch) { return ctx.measureText(ch).width; });
    var total = widths.reduce(function (sum, width) { return sum + width; }, 0);
    total += spacing * Math.max(0, chars.length - 1);

    var cursor = x;
    if (align === 'center') cursor = x - total / 2;
    else if (align === 'right') cursor = x - total;

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cursor, y);
      cursor += widths[i] + spacing;
    }
    ctx.restore();
  }

  /* 入场缓动：先快后慢 */
  function easeOut(progress) {
    var rest = 1 - progress;
    return 1 - rest * rest * rest;
  }

  /* 圆形「已存档」印章；progress < 1 时呈现「从大到小盖下去」的过程 */
  function drawStamp(ctx, centerX, centerY, radius, options) {
    var color = options.color || tone('accent');
    var progress = typeof options.progress === 'number' ? Math.max(0, Math.min(1, options.progress)) : 1;
    var scale = 1 + (1 - easeOut(progress)) * 0.55;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(options.angle || 0);
    ctx.scale(scale, scale);
    ctx.globalAlpha = (options.alpha == null ? 0.9 : options.alpha) * Math.min(1, progress * 1.5);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    ctx.lineWidth = radius * 0.09;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = radius * 0.035;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + Math.round(radius * 0.44) + 'px ' + SERIF_FAMILY;
    ctx.fillText(options.text, 0, -radius * 0.08);
    if (options.sub) {
      ctx.font = '700 ' + Math.round(radius * 0.21) + 'px ' + MONO_FAMILY;
      ctx.fillText(options.sub, 0, radius * 0.4);
    }

    /* 印泥微斑驳肌理：极轻的确定性缺口，去掉电子矢量感 */
    var speckRand = mulberry32(Math.round(centerX * 13 + centerY * 7 + radius));
    ctx.fillStyle = isDarkPoster ? 'rgba(18, 16, 16, 0.34)' : 'rgba(247, 240, 224, 0.42)';
    for (var s = 0; s < 26; s++) {
      var ang = speckRand() * Math.PI * 2;
      var dist = (0.25 + speckRand() * 0.8) * radius;
      var sz = 1.4 + speckRand() * 2.4;
      ctx.fillRect(Math.cos(ang) * dist, Math.sin(ang) * dist, sz, sz);
    }
    ctx.restore();
  }

  /* 方形小印章 */
  function drawSeal(ctx, centerX, centerY, size, char, color, progress) {
    var value = typeof progress === 'number' ? Math.max(0, Math.min(1, progress)) : 1;
    var scale = 1 + (1 - easeOut(value)) * 0.55;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(-0.06);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, value * 1.5);
    fillRoundRect(ctx, -size / 2, -size / 2, size, size, size * 0.16, color || tone('accent'));
    ctx.fillStyle = tone('onAccent');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + Math.round(size * 0.62) + 'px ' + FAMILY;
    ctx.fillText(char, 0, size * 0.02);
    ctx.restore();
  }

  /* 纸纹颗粒：预生成 180×180 离屏瓦片 Pattern，1 次 fillRect 替代 1400 次逐点绘制 */
  function getGrainTile(seed, density, darkColor, lightColor) {
    var key = String(seed % 7) + '|' + Math.round(density / 200) + '|' + darkColor + '|' + lightColor;
    if (grainPatternCache[key]) return grainPatternCache[key];

    var size = 180;
    var tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    var tctx = tile.getContext('2d');
    if (tctx) {
      var random = mulberry32(seed);
      var dots = Math.max(36, Math.round(density * 0.08));
      for (var i = 0; i < dots; i++) {
        var dotSize = 1 + random() * 2.2;
        tctx.fillStyle = random() > 0.5 ? darkColor : lightColor;
        tctx.fillRect(random() * size, random() * size, dotSize, dotSize);
      }
    }
    grainPatternCache[key] = tile;
    return tile;
  }

  function grain(ctx, x, y, w, h, seed, count, darkColor, lightColor) {
    var tile = getGrainTile(seed || 2026, count || 1000, darkColor, lightColor);
    var pattern = ctx.createPattern(tile, 'repeat');
    if (!pattern) return;
    ctx.save();
    ctx.fillStyle = pattern;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  /* 按给定形状在 zone 内排格子：整体居中、限制长宽比、最后一行不满时居中 */
  function buildCells(count, shape, zone, gap, maxAspect) {
    var cols = shape[0];
    var rows = shape[1];
    var cellW = (zone.w - gap * (cols - 1)) / cols;
    var cellH = (zone.h - gap * (rows - 1)) / rows;

    if (cellH > cellW * maxAspect) cellH = cellW * maxAspect;
    if (cellW > cellH * maxAspect) cellW = cellH * maxAspect;

    var totalW = cellW * cols + gap * (cols - 1);
    var totalH = cellH * rows + gap * (rows - 1);
    var originX = zone.x + (zone.w - totalW) / 2;
    var originY = zone.y + (zone.h - totalH) / 2;

    var cells = [];
    for (var i = 0; i < count; i++) {
      var col = i % cols;
      var row = Math.floor(i / cols);
      var isLastRow = row === rows - 1;
      var inLastRow = isLastRow ? count - row * cols : cols;
      var rowOffset = isLastRow ? ((cols - inLastRow) * (cellW + gap)) / 2 : 0;
      cells.push({
        index: i,
        x: originX + col * (cellW + gap) + rowOffset,
        y: originY + row * (cellH + gap),
        w: cellW,
        h: cellH
      });
    }
    return { cells: cells, area: totalW * totalH, zoneArea: zone.w * zone.h };
  }

  /* 裁切损失：格子长宽比与照片长宽比的对数差，越小越贴合 */
  function cropPenalty(cells, photos) {
    var penalty = 0;
    for (var i = 0; i < cells.length; i++) {
      var photo = photos[i];
      if (!photo || !photo.width || !photo.height) continue;
      penalty += Math.abs(Math.log((cells[i].w / cells[i].h) / (photo.width / photo.height)));
    }
    return penalty;
  }

  /* 在候选形状里挑「最贴合照片方向」且尽量占满版面的那一个 */
  function layoutGrid(count, zone, gap, maxAspect, photos) {
    var shapes = GRID_SHAPES[count] || [[3, Math.ceil(count / 3)]];
    var best = null;

    for (var s = 0; s < shapes.length; s++) {
      var built = buildCells(count, shapes[s], zone, gap, maxAspect);
      var score = cropPenalty(built.cells, photos || []) - 0.2 * (built.area / built.zoneArea);
      if (!best || score < best.score) best = { score: score, cells: built.cells };
    }
    return best ? best.cells : [];
  }

  /* 半透明和纸胶带：带微锯齿撕边与柔和反光 */
  function drawTape(ctx, centerX, centerY, width, height, angle, color) {
    var hw = width / 2;
    var hh = height / 2;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    var teeth = 4;
    var step = height / teeth;
    for (var r = 0; r < teeth; r++) {
      ctx.lineTo(hw - (r % 2 === 0 ? 4 : 0), -hh + step * (r + 0.5));
      ctx.lineTo(hw, -hh + step * (r + 1));
    }
    ctx.lineTo(-hw, hh);
    for (var l = teeth - 1; l >= 0; l--) {
      ctx.lineTo(-hw + (l % 2 === 0 ? 4 : 0), -hh + step * (l + 0.5));
      ctx.lineTo(-hw, -hh + step * l);
    }
    ctx.closePath();
    ctx.fillStyle = color || tint('tagFill', 0.55, 0.16);
    ctx.fill();
    ctx.strokeStyle = tint('shadow', 0.16);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  /* 关键词小标签，从 x 向右排，返回总宽度 */
  function drawKeywordTags(ctx, keywords, x, centerY, options) {
    var fontSize = options.fontSize || 22;
    var padX = options.padX || 14;
    var height = options.height || 34;
    var gap = options.gap || 10;
    var cursor = x;

    ctx.save();
    ctx.font = '600 ' + fontSize + 'px ' + FAMILY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = options.text;

    for (var i = 0; i < keywords.length; i++) {
      var width = ctx.measureText(keywords[i]).width + padX * 2;
      fillRoundRect(ctx, cursor, centerY - height / 2, width, height, height / 2, options.fill);
      strokeRoundRect(ctx, cursor, centerY - height / 2, width, height, height / 2, options.stroke, 1.5);
      ctx.fillStyle = options.text;
      ctx.fillText(keywords[i], cursor + width / 2, centerY + 1);
      cursor += width + gap;
    }
    ctx.restore();
    return Math.max(0, cursor - x - gap);
  }

  /* 存档编号：NO.2026-月日-照片数（确定性，不随重绘变化） */
  function buildSerial(model) {
    var digits = String(model.date || '').replace(/\D/g, '');
    var day = digits.length >= 4 ? digits.slice(-4) : '0000';
    var count = model.photos.length;
    return 'NO.2026-' + day + '-' + (count < 10 ? '0' + count : String(count));
  }

  function drawPlaceholder(ctx, x, y, w, h, style, showHint) {
    ctx.save();
    ctx.setLineDash([12, 9]);
    strokeRoundRect(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(0, style.radius - 2), style.placeholderStroke, 3);
    ctx.restore();
    if (!showHint) return;
    ctx.save();
    ctx.fillStyle = style.placeholderText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 ' + Math.max(18, Math.round(Math.min(w, h) * 0.13)) + 'px ' + FAMILY;
    ctx.fillText('＋ 添加照片', x + w / 2, y + h / 2);
    ctx.restore();
  }

  /* 取当前滤镜下的照片源（按 photo.filterCache 惰性缓存，切换滤镜无重复像素计算） */
  function resolvePhotoSource(photo, filterId) {
    if (!photo || !photo.canvas) return null;
    if (!filterId || filterId === 'none') return photo.canvas;
    var Enhance = global.ArchiveEnhance;
    if (!Enhance || !Enhance.applyFilter) return photo.canvas;
    if (!photo.filterCache) photo.filterCache = {};
    if (!photo.filterCache[filterId]) {
      photo.filterCache[filterId] = Enhance.applyFilter(photo.canvas, filterId);
    }
    return photo.filterCache[filterId];
  }

  function drawPhotoCard(ctx, cell, photo, angle, style, index, reveal, filterId) {
    var frameX = -cell.w / 2;
    var frameY = -cell.h / 2;
    var border = style.border;
    var extra = style.bottomExtra || 0;
    var imageX = frameX + border;
    var imageY = frameY + border;
    var imageW = cell.w - border * 2;
    var imageH = cell.h - border * 2 - extra;

    /* 记录未旋转的照片区（画布坐标），供页面命中测试、拖动与选中高亮使用 */
    cell.image = { x: cell.x + border, y: cell.y + border, w: imageW, h: imageH };

    ctx.save();
    ctx.translate(cell.x + cell.w / 2, cell.y + cell.h / 2);
    ctx.rotate(angle);

    /* 入场：淡入 + 从下方浮起 + 轻微放大到位 */
    if (reveal < 1) {
      var eased = easeOut(reveal);
      ctx.globalAlpha = Math.max(0, Math.min(1, eased));
      ctx.translate(0, (1 - eased) * 26);
      ctx.scale(0.94 + 0.06 * eased, 0.94 + 0.06 * eased);
    }

    ctx.save();
    ctx.shadowColor = style.shadowColor;
    ctx.shadowBlur = style.shadowBlur;
    ctx.shadowOffsetY = style.shadowOffsetY;
    fillRoundRect(ctx, frameX, frameY, cell.w, cell.h, style.radius, style.frame);
    ctx.restore();

    if (photo) {
      var focus = resolveFocus(photo, cell);
      var source = resolvePhotoSource(photo, filterId) || photo.canvas;
      ctx.save();
      roundRectPath(ctx, imageX, imageY, imageW, imageH, Math.max(0, style.radius - border));
      ctx.clip();
      ctx.fillStyle = style.imageBg || tone('imageBgSoft');
      ctx.fillRect(imageX, imageY, imageW, imageH);
      drawImageFit(ctx, source, imageX, imageY, imageW, imageH, {
        fit: photo.fit,
        zoom: photo.zoom,
        focusX: focus.x,
        focusY: focus.y
      });
      ctx.restore();
      strokeRoundRect(ctx, imageX, imageY, imageW, imageH, Math.max(0, style.radius - border), 'rgba(0,0,0,0.10)', 2);
    } else {
      drawPlaceholder(ctx, imageX, imageY, imageW, imageH, style, index === 0);
    }

    if (style.tape && cell.w * cell.h >= 60000) {
      drawTape(ctx, 0, frameY + 3, Math.min(120, cell.w * 0.36), 26, style.tapeAngle || -0.04, style.tapeColor);
    }

    if (style.numbered) {
      ctx.save();
      ctx.fillStyle = style.numberColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.max(16, Math.round(extra * 0.55)) + 'px ' + MONO_FAMILY;
      var label = index + 1 < 10 ? '0' + (index + 1) : String(index + 1);
      ctx.fillText(label, 0, frameY + cell.h - extra / 2 - border / 2);
      ctx.restore();
    }

    ctx.restore();
  }

  /*
   * 逐格错峰入场：把总进度 reveal（0..1）映射成每格自己的进度。
   * 前半段时间用于错峰，后半段每格各自完成入场。
   */
  function cellReveal(reveal, index, total) {
    if (reveal >= 1) return 1;
    if (total <= 1) return Math.max(0, Math.min(1, reveal));
    var stagger = 0.5 / (total - 1);
    var span = 1 - stagger * (total - 1);
    return Math.max(0, Math.min(1, (reveal - index * stagger) / span));
  }

  /*
   * 照片区统一绘制：按数量与照片方向排网格，逐格画「相框 + 照片 / 占位」。
   * 没有任何照片时画 9 个占位格，首格提示「＋ 添加照片」。
   * model.reveal（0..1）驱动入场动效，缺省为 1（静态）。
   * 返回本次的格子矩形（画布坐标），供页面做命中测试与选中高亮。
   */
  function drawPhotoGrid(ctx, model, zone, style) {
    var count = model.photos.length;
    var slots = count > 0 ? count : 9;
    var cells = layoutGrid(slots, zone, style.gap, style.maxAspect || 1.45, model.photos);
    drawPhotoCells(ctx, model.photos, cells, style, model.seed,
      typeof model.reveal === 'number' ? model.reveal : 1, model.filterId);
    return cells;
  }

  /* 只画不排：给需要先画底（胶卷带等）再画照片的版式用 */
  function drawPhotoCells(ctx, photos, cells, style, seed, reveal, filterId) {
    var random = mulberry32((seed || 0) + 7);
    for (var i = 0; i < cells.length; i++) {
      var angle = style.jitter ? (random() * 2 - 1) * style.jitter : 0;
      drawPhotoCard(ctx, cells[i], photos[i] || null, angle, style, i, cellReveal(reveal, i, cells.length), filterId);
    }
  }

  /* 复古车票撕票风「送给 XXX」联名标签（双侧半圆缺口 + 岁末同行小字） */
  function drawGiftLine(ctx, model, centerX, centerY) {
    var name = model.gift;
    if (!name) return;
    var text = 'TO ' + name + ' · 2027 一起';
    ctx.save();
    ctx.font = '800 22px ' + FAMILY;
    var width = ctx.measureText(text).width;
    var boxW = width + 40;
    var boxH = 42;
    var left = centerX - boxW / 2;
    var top = centerY - boxH / 2;

    fillRoundRect(ctx, left, top, boxW, boxH, 8, tone('accent'));
    strokeRoundRect(ctx, left + 4, top + 4, boxW - 8, boxH - 8, 5, 'rgba(255,248,238,0.45)', 1.2);

    /* 车票双侧撕口凹槽 */
    ctx.fillStyle = isDarkPoster ? '#121010' : tone('bgCompose');
    ctx.beginPath();
    ctx.arc(left, centerY, 6, 0, Math.PI * 2);
    ctx.arc(left + boxW, centerY, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tone('onAccent');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, centerX, centerY + 1);
    ctx.restore();
  }

  /* 暖冬纸缘微暗角：让白天模式下的纸张海报更有精装书页质感 */
  function drawPaperVignette(ctx, W, H) {
    if (isDarkPoster) return;
    ctx.save();
    var grad = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.34, W * 0.5, H * 0.5, H * 0.72);
    grad.addColorStop(0, 'rgba(255, 250, 238, 0)');
    grad.addColorStop(1, 'rgba(124, 82, 34, 0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /* 存档人兜底文案 */
  function ownerText(model) {
    return model.owner || '匿名小红薯';
  }

  /* 印章落下的进度（1 = 已落定）；页面播放入场动效时传入 0..1 */
  function stampProgress(model) {
    return typeof model.stamp === 'number' ? model.stamp : 1;
  }

  /* 小红书风贴纸：支持手绘矢量徽章 + emoji，支持缩放与旋转，画在最上层 */
  function drawVectorBadgeSticker(ctx, token, size) {
    var half = size * 0.56;
    if (token === 'V:2026') {
      fillRoundRect(ctx, -half * 1.35, -half * 0.62, half * 2.7, half * 1.24, half * 0.62, tone('accent'));
      strokeRoundRect(ctx, -half * 1.35 + 4, -half * 0.62 + 4, half * 2.7 - 8, half * 1.24 - 8, half * 0.56, 'rgba(255,248,238,0.65)', 2);
      ctx.fillStyle = '#fff8ee';
      ctx.font = '900 ' + Math.round(size * 0.46) + 'px ' + SERIF_FAMILY;
      ctx.fillText('2026', 0, 2);
      return true;
    }
    if (token === 'V:NICE') {
      fillRoundRect(ctx, -half * 1.28, -half * 0.62, half * 2.56, half * 1.24, 14, tone('gold'));
      ctx.fillStyle = '#2b1c12';
      ctx.font = '900 ' + Math.round(size * 0.42) + 'px ' + MONO_FAMILY;
      ctx.fillText('NICE!', 0, 2);
      return true;
    }
    if (token === 'V:STAR') {
      ctx.fillStyle = tone('goldSoft');
      ctx.beginPath();
      for (var p = 0; p < 8; p++) {
        var r = p % 2 === 0 ? half : half * 0.34;
        var a = p * Math.PI / 4 - Math.PI / 2;
        if (p === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      return true;
    }
    if (token === 'V:TAPE') {
      drawTape(ctx, 0, 0, size * 1.7, size * 0.52, -0.08, 'rgba(236, 197, 122, 0.72)');
      ctx.fillStyle = '#3b2416';
      ctx.font = '700 ' + Math.round(size * 0.24) + 'px ' + MONO_FAMILY;
      ctx.fillText('ARCHIVE', 0, 1);
      return true;
    }
    return false;
  }

  function drawStickers(ctx, stickers) {
    if (!stickers || !stickers.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < stickers.length; i++) {
      var sticker = stickers[i];
      var size = Math.round((sticker.size || 76) * (sticker.scale || 1));
      ctx.save();
      ctx.translate(sticker.x, sticker.y);
      if (sticker.rotate) ctx.rotate(sticker.rotate);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      if (!drawVectorBadgeSticker(ctx, sticker.emoji, size)) {
        ctx.font = size + 'px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
        ctx.fillText(sticker.emoji, 0, 0);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /*
   * 海报调色板：白底模式沿用米白纸张配色，黑底模式整体换成深色。
   * 页面切换黑白时调用 setDark()，下次绘制立即生效。
   *
   * 两套调色板键名完全一致，画师只写键名，不写死颜色，
   * 这样黑底模式下背景、描边、文字、标签能一起翻面，不会出现「黑底上写黑字」。
   */
  var LIGHT_PALETTE = {
    /* 文字 */
    ink: '#2b1c12',
    inkDeep: '#3b2416',
    inkSoft: '#6f5643',
    inkFaint: '#6b5a4a',
    number: '#6b4a2f',
    tagText: '#4a2c17',
    tagTextRed: '#a8322a',
    onAccent: '#fff8ee',
    onDark: '#fff8ee',

    /* 主题色 */
    accent: '#bd1830',
    accentSoft: '#a4282e',
    gold: '#c28d2e',
    goldSoft: '#e4b85e',
    goldDeep: '#8f602c',
    goldGlow: '#ffd27a',
    snow: '#7e9cb8',
    treeGreen: '#1e694a',

    /* 纸面与相框：画廊纯白棉纸 + 清透珍珠白层次 */
    white: '#ffffff',
    pureWhite: '#ffffff',
    cream: '#faf8f3',
    creamWarm: '#f0ede6',
    paperWarm: '#fcfbf9',
    frame: '#ffffff',
    frameWarm: '#faf9f6',
    frameSoft: '#ffffff',
    imageBg: '#eceae4',
    imageBgSoft: '#e5e2db',
    labelCard: '#f4f2ed',
    tagFill: '#ffffff',

    /* 各版式底色：画廊云母白与柔和象牙棉纸，干净高级不发黄 */
    bgCompose: '#f9f8f5',
    bgAward: '#fbfaf7',
    bgLetter: '#fcfbf8',
    bgCalendar: '#f7f6f3',
    bgDossier: '#f9f8f5',
    bgCard: '#f6f5f1',
    festiveTop: '#0e2a22',
    festiveMid: '#164032',
    festiveBottom: '#0b201a',
    festiveImageBg: '#14362c',

    /* 桌面（档案袋 / 档案卡 / 回忆录的衬底） */
    deskDossierIn: '#3d261c',
    deskDossierOut: '#190f0a',
    deskCardIn: '#2f4a40',
    deskCardOut: '#131f1a',
    deskMemoirIn: '#3a2a1e',
    deskMemoirOut: '#150d09',

    /* 档案袋本体：牛皮纸 + 绕线纽扣 */
    kraftBase: '#d8b47a',
    kraftTop: '#e2c089',
    kraftBottom: '#c69c61',
    flapTop: '#d6ae75',
    flapBottom: '#b98b4f',
    stringTie: '#5d3a1c',
    buttonOuter: '#7a4f2a',
    buttonInner: '#9d6f40',

    /* 质感：阴影、颗粒、横格、装订线 */
    shadow: '#3c230a',
    grainShade: '#5a3c19',
    rule: '#4a6482',
    binding: '#3c2814'
  };

  var DARK_PALETTE = {
    /* 文字：黑底上统一换成暖白系 */
    ink: '#f6eee2',
    inkDeep: '#eadccb',
    inkSoft: '#c8b6a4',
    inkFaint: '#a3907f',
    number: '#c8b6a4',
    tagText: '#e4d6c4',
    tagTextRed: '#f27486',
    onAccent: '#fff8ee',
    onDark: '#f6eee2',

    /* 主题色：高级朱砂红 + 香槟金，去掉廉价粉感 */
    accent: '#e63950',
    accentSoft: '#ef6074',
    gold: '#e9c067',
    goldSoft: '#f3d18b',
    goldDeep: '#c79a4a',
    goldGlow: '#ffd68c',
    snow: '#b4cde6',
    treeGreen: '#2f8f68',

    /* 纸面与相框：相框收成深色，让照片直接融进黑底 */
    white: '#2b2724',
    pureWhite: '#ffffff',
    cream: '#f6eee2',
    creamWarm: '#e4d6c4',
    paperWarm: '#2b2623',
    frame: '#2e2926',
    frameWarm: '#35302c',
    frameSoft: '#3a3430',
    imageBg: '#1c1917',
    imageBgSoft: '#211e1b',
    labelCard: '#1d1a17',
    tagFill: '#ffffff',

    /* 各版式底色：全部落到近黑；跨年版保留标志性的深祖母绿金箔 */
    bgCompose: '#121010',
    bgAward: '#141110',
    bgLetter: '#131110',
    bgCalendar: '#121010',
    bgDossier: '#141110',
    bgCard: '#161312',
    festiveTop: '#0a221b',
    festiveMid: '#13382c',
    festiveBottom: '#071712',
    festiveImageBg: '#0f2b22',

    /* 桌面：黑底模式下统一成黑胡桃 */
    deskDossierIn: '#171412',
    deskDossierOut: '#070605',
    deskCardIn: '#141211',
    deskCardOut: '#070605',
    deskMemoirIn: '#161311',
    deskMemoirOut: '#070605',

    /* 档案袋本体：黑底模式下换成黑色皮面 + 金色绕线 */
    kraftBase: '#241f1c',
    kraftTop: '#2e2824',
    kraftBottom: '#1f1b18',
    flapTop: '#38312c',
    flapBottom: '#26211e',
    stringTie: '#b08a55',
    buttonOuter: '#8a6a45',
    buttonInner: '#c79a4a',

    /* 质感 */
    shadow: '#000000',
    grainShade: '#000000',
    rule: '#7896be',
    binding: '#ffffff'
  };

  var isDarkPoster = false;

  function setDark(flag) {
    isDarkPoster = !!flag;
  }

  function isDark() {
    return isDarkPoster;
  }

  /* 取色：深色模式下返回深色版，键缺失时回退到白底版 */
  function tone(key) {
    var palette = isDarkPoster ? DARK_PALETTE : LIGHT_PALETTE;
    return palette[key] !== undefined ? palette[key] : LIGHT_PALETTE[key];
  }

  function hexToRgb(hex) {
    var value = String(hex).replace('#', '');
    if (value.length === 3) {
      value = value.charAt(0) + value.charAt(0) + value.charAt(1) + value.charAt(1) + value.charAt(2) + value.charAt(2);
    }
    var num = parseInt(value, 16);
    if (isNaN(num)) return { r: 0, g: 0, b: 0 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  /*
   * 带透明度的取色：tint('ink', 0.3) 得到当前模式下墨色的 30% 透明度版本。
   * darkAlpha 可选：黑底模式下想用另一档透明度时传第三个参数。
   */
  function tint(key, alpha, darkAlpha) {
    var rgb = hexToRgb(tone(key));
    var value = (isDarkPoster && typeof darkAlpha === 'number') ? darkAlpha : alpha;
    return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + value + ')';
  }

  /*
   * 附赠 P2：2026 岁末判词 + 2027 好运上上签鉴定卡（1080×1440）
   * 专为小红书评论区「晒稀有度 + 接 2027 好运」传播场景打造
   */
  function renderBadgeCard(canvas, model) {
    var ctx = canvas.getContext('2d');
    if (!ctx || !model || !model.badge || !model.badge.name) return false;
    var W = canvas.width;
    var H = canvas.height;
    var badge = model.badge;
    var rarity = badge.rarity || 'R';
    var rarityColor = rarity === 'SSR'
      ? tone('accent')
      : (rarity === 'SR' ? tone('gold') : tone('inkSoft'));

    /* 确定性模拟稀有度占比，增强炫耀欲与评论区晒单动力 */
    var hash = 0;
    for (var i = 0; i < badge.name.length; i++) hash = (hash * 31 + badge.name.charCodeAt(i)) & 0xffff;
    var rateText = rarity === 'SSR'
      ? ('全网仅 ' + (0.8 + (hash % 18) / 10).toFixed(1) + '% 小红薯抽中 · 隐藏金签')
      : (rarity === 'SR'
        ? ('全网仅 ' + (6.2 + (hash % 55) / 10).toFixed(1) + '% 小红薯抽中 · 稀有签')
        : '2026 专属年度纪念签');

    var blessings = [
      '2027 上上签 · 顺遂热烈，所念皆如愿',
      '2027 好运签 · 钱包鼓鼓，日子发光',
      '2027 锦鲤签 · 万事胜意，自由且开心',
      '2027 平安签 · 爱与被爱，岁岁常欢愉'
    ];
    var blessing = blessings[hash % blessings.length];

    ctx.save();
    ctx.fillStyle = tone('bgAward');
    ctx.fillRect(0, 0, W, H);
    drawPaperVignette(ctx, W, H);
    grain(ctx, 0, 0, W, H, (model.seed || 2026) + 131, 1100, tint('grainShade', 0.07), 'rgba(255,255,255,0.10)');

    /* 馆藏双金线框 */
    strokeRoundRect(ctx, 48, 48, W - 96, H - 96, 24, tone('gold'), 5);
    strokeRoundRect(ctx, 68, 68, W - 136, H - 136, 16, tint('gold', 0.45), 2);

    ctx.fillStyle = tone('gold');
    ctx.font = '700 24px ' + MONO_FAMILY;
    drawSpacedText(ctx, 'ARCHIVE FORTUNE · 2026 → 2027', W / 2, 154, 5, 'center');

    ctx.fillStyle = tone('inkSoft');
    ctx.font = '600 32px ' + SERIF_FAMILY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('2026 岁末年度判词 · 鉴定卡', W / 2, 222);

    /* 稀有度大徽章 */
    fillRoundRect(ctx, W / 2 - 110, 290, 220, 72, 36, rarityColor);
    ctx.fillStyle = tone('onAccent');
    ctx.font = '900 36px ' + MONO_FAMILY;
    ctx.fillText(rarity, W / 2, 328);

    /* 模拟稀有度百分比说明 */
    ctx.fillStyle = rarityColor;
    ctx.font = '700 24px ' + FAMILY;
    ctx.fillText(rateText, W / 2, 404);

    /* 成语大字（衬线排版） */
    var nameSize = fitFontSize(ctx, badge.name, W - 220, 124, 64, '900', SERIF_FAMILY);
    ctx.fillStyle = tone('ink');
    ctx.font = '900 ' + nameSize + 'px ' + SERIF_FAMILY;
    ctx.fillText(badge.name, W / 2, 536);

    /* 分隔金线 */
    ctx.fillStyle = tint('gold', 0.55);
    ctx.fillRect(W / 2 - 140, 636, 280, 3);

    /* 典故释义 */
    var story = badge.story || '这一年的每一刻，都值得被认真收藏。';
    ctx.fillStyle = tone('inkDeep');
    ctx.font = '600 36px ' + SERIF_FAMILY;
    var storyLines = wrapText(ctx, '「' + story + '」', W - 240, 3);
    drawLines(ctx, storyLines, W / 2, 692, 58, 'center');

    /* 2027 接好运灵签条 */
    fillRoundRect(ctx, 130, 886, W - 260, 78, 39, tint('accent', 0.12, 0.2));
    strokeRoundRect(ctx, 130, 886, W - 260, 78, 39, tint('accent', 0.5), 2);
    ctx.fillStyle = tone('accent');
    ctx.font = '800 30px ' + SERIF_FAMILY;
    ctx.fillText('🍀 ' + blessing, W / 2, 926);

    /* 鉴定印章 */
    drawStamp(ctx, W / 2, 1110, 88, {
      text: '接好运', sub: '2027', angle: -0.14, color: rarityColor, alpha: 0.9, progress: 1
    });

    ctx.fillStyle = tone('inkSoft');
    ctx.font = '500 25px ' + FAMILY;
    ctx.textAlign = 'center';
    ctx.fillText('存档人 ' + ownerText(model) + ' · ' + (model.date || ''), W / 2, 1266);

    ctx.fillStyle = tint('number', 0.65);
    ctx.font = '600 20px ' + MONO_FAMILY;
    ctx.fillText('— ' + buildSerial(model) + ' · ARCHIVE \'26 —', W / 2, 1326);
    ctx.restore();
    return true;
  }

  global.ArchivePoster = {
    FAMILY: FAMILY,
    SERIF_FAMILY: SERIF_FAMILY,
    MONO_FAMILY: MONO_FAMILY,
    tone: tone,
    tint: tint,
    setDark: setDark,
    isDark: isDark,
    ownerText: ownerText,
    stampProgress: stampProgress,
    mulberry32: mulberry32,
    roundRectPath: roundRectPath,
    fillRoundRect: fillRoundRect,
    strokeRoundRect: strokeRoundRect,
    computeDrawRect: computeDrawRect,
    drawImageFit: drawImageFit,
    resolveFocus: resolveFocus,
    wrapText: wrapText,
    drawLines: drawLines,
    fitFontSize: fitFontSize,
    drawSpacedText: drawSpacedText,
    drawStamp: drawStamp,
    drawSeal: drawSeal,
    drawTape: drawTape,
    drawKeywordTags: drawKeywordTags,
    buildSerial: buildSerial,
    grain: grain,
    drawPaperVignette: drawPaperVignette,
    layoutGrid: layoutGrid,
    drawPhotoGrid: drawPhotoGrid,
    drawPhotoCells: drawPhotoCells,
    drawGiftLine: drawGiftLine,
    drawStickers: drawStickers,
    renderBadgeCard: renderBadgeCard
  };
})(window);
