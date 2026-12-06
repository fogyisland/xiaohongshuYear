/*
 * 三套「存档」版式：档案袋 / 档案卡 / 回忆录
 * 同一套照片网格引擎 + 不同外壳，便于用户切换而不用重新选图。
 * 画布固定 1080 × 1440（3:4），全部用 Canvas 2D 现绘，无任何图片资源。
 */
(function (global) {
  'use strict';

  var P = global.ArchivePoster;
  var FAMILY = P.FAMILY;
  var SERIF = P.SERIF_FAMILY || FAMILY;
  var MONO = P.MONO_FAMILY || FAMILY;

  var DOSSIER_STYLE = {
    gap: 26, border: 12, bottomExtra: 0, radius: 6, jitter: 0.03,
    get frame() { return P.tone('frameWarm'); },
    get shadowColor() { return P.tint('shadow', 0.30); }, shadowBlur: 18, shadowOffsetY: 6,
    get placeholderStroke() { return P.tint('ink', 0.35); }, get placeholderText() { return P.tint('ink', 0.55); },
    numbered: false,
    tape: true, tapeColor: 'rgba(255, 248, 230, 0.5)',
    get imageBg() { return P.tone('imageBg'); }
  };

  var CARD_STYLE = {
    gap: 20, border: 8, bottomExtra: 0, radius: 4, jitter: 0,
    get frame() { return P.tone('white'); },
    get shadowColor() { return P.tint('shadow', 0.22); }, shadowBlur: 12, shadowOffsetY: 4,
    get placeholderStroke() { return P.tint('ink', 0.35); }, get placeholderText() { return P.tint('ink', 0.6); },
    numbered: false,
    get imageBg() { return P.tone('bgCalendar'); }
  };

  var MEMOIR_STYLE = {
    gap: 30, border: 14, bottomExtra: 34, radius: 4, jitter: 0.055,
    get frame() { return P.tone('frameSoft'); },
    get shadowColor() { return P.tint('shadow', 0.30); }, shadowBlur: 20, shadowOffsetY: 8,
    get placeholderStroke() { return P.tint('ink', 0.35); }, get placeholderText() { return P.tint('ink', 0.55); },
    numbered: true, get numberColor() { return P.tone('number'); },
    tape: true, tapeColor: 'rgba(240, 225, 190, 0.55)',
    get imageBg() { return P.tone('imageBg'); }
  };

  var DOSSIER_TAGS = {
    get fill() { return P.tint('tagFill', 0.55, 0.12); }, get stroke() { return P.tint('ink', 0.45); }, get text() { return P.tone('tagText'); }
  };

  var CARD_TAGS = {
    get fill() { return P.tint('accentSoft', 0.08); }, get stroke() { return P.tint('accentSoft', 0.55); }, get text() { return P.tone('accentSoft'); }
  };

  var MEMOIR_TAGS = {
    get fill() { return P.tint('accent', 0.06); }, get stroke() { return P.tint('accent', 0.5); }, get text() { return P.tone('accentSoft'); }
  };

  /* 底部一行：左侧关键词标签 + 右侧署名；中间放不下「送给」时自动上移一层防重叠 */
  function drawFooterRow(ctx, model, options) {
    var tagsW = 0;
    if (model.keywords && model.keywords.length) {
      tagsW = P.drawKeywordTags(ctx, model.keywords, options.leftX, options.centerY, {
        fontSize: 22,
        height: 34,
        padX: 14,
        gap: 10,
        fill: options.tags.fill,
        stroke: options.tags.stroke,
        text: options.tags.text
      });
    }
    var signText = '—— 存档人 ' + P.ownerText(model) + ' · ' + model.date;
    ctx.font = '500 ' + options.signSize + 'px ' + FAMILY;
    var signW = ctx.measureText(signText).width;
    ctx.fillStyle = options.signColor;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(signText, options.rightX, options.centerY);

    if (model.gift) {
      ctx.save();
      ctx.font = '800 26px ' + FAMILY;
      var giftW = ctx.measureText('送给 ' + model.gift).width + 36;
      ctx.restore();
      var midX = (options.leftX + options.rightX) / 2;
      var leftEdge = options.leftX + tagsW + (tagsW ? 14 : 0);
      var rightEdge = options.rightX - signW - 14;
      var fitsInline = (midX - giftW / 2) >= leftEdge && (midX + giftW / 2) <= rightEdge;
      P.drawGiftLine(ctx, model, midX, fitsInline ? options.centerY : options.centerY - 48);
    }
  }

  function drawDeskBackground(ctx, W, H, seed, innerColor, outerColor) {
    var background = ctx.createRadialGradient(W * 0.5, H * 0.42, 80, W * 0.5, H * 0.5, H * 0.78);
    background.addColorStop(0, innerColor);
    background.addColorStop(1, outerColor);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, W, H);
    P.grain(ctx, 0, 0, W, H, seed + 11, 700, 'rgba(255,255,255,0.035)', 'rgba(0,0,0,0.07)');
  }

  function drawShadowedCard(ctx, x, y, w, h, radius, fillStyle, shadow) {
    ctx.save();
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur;
    ctx.shadowOffsetY = shadow.offsetY;
    P.fillRoundRect(ctx, x, y, w, h, radius, fillStyle);
    ctx.restore();
  }

  /* ---------- 档案袋 ---------- */

  function drawEnvelope(ctx, x, y, w, h, seed) {
    drawShadowedCard(ctx, x, y, w, h, 30, P.tone('kraftBase'), {
      color: 'rgba(0,0,0,0.45)', blur: 40, offsetY: 18
    });

    var kraft = ctx.createLinearGradient(0, y, 0, y + h);
    kraft.addColorStop(0, P.tone('kraftTop'));
    kraft.addColorStop(1, P.tone('kraftBottom'));
    P.fillRoundRect(ctx, x, y, w, h, 30, kraft);
    P.grain(ctx, x, y, w, h, seed + 23, 1400, P.tint('grainShade', 0.10), 'rgba(255,245,220,0.10)');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + 30, y);
    ctx.lineTo(x + w - 30, y);
    ctx.lineTo(x + w / 2, y + 230);
    ctx.closePath();
    var flap = ctx.createLinearGradient(0, y, 0, y + 230);
    flap.addColorStop(0, P.tone('flapTop'));
    flap.addColorStop(1, P.tone('flapBottom'));
    ctx.fillStyle = flap;
    ctx.fill();
    ctx.strokeStyle = P.tint('ink', 0.28, 0.16);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawTieButton(ctx, x, y, radius) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = P.tone('buttonOuter');
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = P.tone('buttonInner');
    ctx.fill();
  }

  function drawStringTie(ctx, leftX, y, rightX) {
    ctx.save();
    ctx.strokeStyle = P.tone('stringTie');
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX, y);
    ctx.quadraticCurveTo((leftX + rightX) / 2, y + 38, rightX, y);
    ctx.stroke();
    ctx.restore();
    drawTieButton(ctx, leftX, y, 17);
    drawTieButton(ctx, rightX, y, 17);
  }

  function drawLabelCard(ctx, x, y, w, h, model) {
    drawShadowedCard(ctx, x, y, w, h, 12, P.tone('labelCard'), {
      color: P.tint('shadow', 0.28), blur: 16, offsetY: 6
    });
    P.strokeRoundRect(ctx, x + 10, y + 10, w - 20, h - 20, 8, P.tint('inkDeep', 0.28), 2);

    ctx.fillStyle = P.tone('goldDeep');
    ctx.font = '700 22px ' + MONO;
    P.drawSpacedText(ctx, 'ARCHIVE · 2026', x + 40, y + 48, 4, 'left');

    ctx.font = '600 20px ' + MONO;
    ctx.fillStyle = P.tint('goldDeep', 0.85);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(P.buildSerial(model), x + w - 40, y + 48);

    var titleSize = P.fitFontSize(ctx, model.title, w - 70, 58, 30, '800', SERIF);
    ctx.fillStyle = P.tone('inkDeep');
    ctx.font = '800 ' + titleSize + 'px ' + SERIF;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title, x + w / 2, y + 112);

    ctx.fillStyle = P.tint('inkDeep', 0.35);
    ctx.fillRect(x + 40, y + 152, w - 80, 2);

    ctx.font = '500 24px ' + FAMILY;
    ctx.fillStyle = P.tone('number');
    ctx.textAlign = 'left';
    ctx.fillText('存档人：' + P.ownerText(model), x + 40, y + 188);
    ctx.textAlign = 'right';
    ctx.fillText('日期：' + model.date, x + w - 40, y + 188);
  }

  function paintDossier(ctx, W, H, model) {
    drawDeskBackground(ctx, W, H, model.seed, P.tone('deskDossierIn'), P.tone('deskDossierOut'));

    var envX = 60;
    var envY = 80;
    drawEnvelope(ctx, envX, envY, W - 120, H - 160, model.seed);
    drawStringTie(ctx, W / 2 - 210, envY + 118, W / 2 + 210);
    drawLabelCard(ctx, 140, 330, 650, 220, model);
    P.drawStamp(ctx, 868, 440, 90, {
      text: '已存档', sub: '2026', angle: -0.24, color: P.tone('accent'), alpha: 0.88,
      progress: P.stampProgress(model)
    });

    var cells = P.drawPhotoGrid(ctx, model, { x: 110, y: 580, w: W - 220, h: 550 }, DOSSIER_STYLE);

    ctx.font = '600 34px ' + FAMILY;
    ctx.fillStyle = P.tone('tagText');
    var summaryLines = P.wrapText(ctx, model.summary, W - 280, 2);
    var summaryTop = 1140 + (130 - summaryLines.length * 46) / 2;
    P.drawLines(ctx, summaryLines, W / 2, summaryTop, 46, 'center');

    drawFooterRow(ctx, model, {
      leftX: 110,
      rightX: W - 110,
      centerY: 1300,
      tags: DOSSIER_TAGS,
      signColor: P.tone('number'),
      signSize: 24
    });
    return cells;
  }

  /* ---------- 档案卡 ---------- */

  function drawRuledLines(ctx, x, y, w, bottomY, step) {
    ctx.save();
    ctx.fillStyle = P.tint('rule', 0.16);
    for (var lineY = y; lineY < bottomY; lineY += step) {
      ctx.fillRect(x, lineY, w, 2);
    }
    ctx.restore();
  }

  function paintCard(ctx, W, H, model) {
    drawDeskBackground(ctx, W, H, model.seed, P.tone('deskCardIn'), P.tone('deskCardOut'));

    var cardX = 80;
    var cardY = 110;
    var cardW = W - 160;
    var cardH = H - 220;
    drawShadowedCard(ctx, cardX, cardY, cardW, cardH, 18, P.tone('bgDossier'), {
      color: 'rgba(0,0,0,0.45)', blur: 36, offsetY: 16
    });

    ctx.save();
    P.roundRectPath(ctx, cardX, cardY, cardW, cardH, 18);
    ctx.clip();
    ctx.fillStyle = P.tone('accentSoft');
    ctx.fillRect(cardX, cardY, cardW, 92);
    ctx.restore();

    ctx.fillStyle = P.tint('onAccent', 0.94);
    ctx.font = '700 26px ' + MONO;
    P.drawSpacedText(ctx, 'ARCHIVE CARD · 2026', cardX + cardW / 2, cardY + 46, 5, 'center');

    ctx.font = '600 20px ' + MONO;
    ctx.fillStyle = P.tint('inkFaint', 0.75);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(P.buildSerial(model), cardX + cardW - 50, cardY + 128);

    var titleSize = P.fitFontSize(ctx, model.title, cardW - 330, 66, 32, '800', SERIF);
    ctx.fillStyle = P.tone('ink');
    ctx.font = '800 ' + titleSize + 'px ' + SERIF;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title, cardX + 50, cardY + 190);

    ctx.font = '500 26px ' + FAMILY;
    ctx.fillStyle = P.tone('inkSoft');
    ctx.fillText('存档人：' + P.ownerText(model), cardX + 50, cardY + 262);
    ctx.fillText('日期：' + model.date, cardX + 50, cardY + 306);

    drawRuledLines(ctx, cardX + 40, cardY + 360, cardW - 80, cardY + cardH - 40, 58);

    var cells = P.drawPhotoGrid(ctx, model, {
      x: cardX + 50, y: cardY + 350, w: cardW - 100, h: 610
    }, CARD_STYLE);

    P.drawStamp(ctx, cardX + cardW - 150, cardY + 240, 84, {
      text: '已存档', sub: '2026', angle: -0.18, color: P.tone('accent'), alpha: 0.88,
      progress: P.stampProgress(model)
    });

    ctx.font = '600 32px ' + FAMILY;
    ctx.fillStyle = P.tone('inkDeep');
    P.drawLines(ctx, P.wrapText(ctx, model.summary, cardW - 140, 2), cardX + cardW / 2, cardY + cardH - 180, 44, 'center');

    drawFooterRow(ctx, model, {
      leftX: cardX + 50,
      rightX: cardX + cardW - 50,
      centerY: cardY + cardH - 60,
      tags: CARD_TAGS,
      signColor: P.tone('inkFaint'),
      signSize: 24
    });
    return cells;
  }

  /* ---------- 回忆录 ---------- */

  /* 标题拆成「开头的数字/拉丁」+「中文」两段：前者横排，后者竖排 */
  function splitTitle(title) {
    var chars = Array.from(title);
    var head = [];
    var index = 0;
    while (index < chars.length && !/[\u3400-\u9FFF\uF900-\uFAFF]/.test(chars[index])) {
      head.push(chars[index]);
      index += 1;
    }
    return { head: head.join('').trim(), rest: chars.slice(index) };
  }

  /* 返回印章中心点应放的 y */
  function drawVerticalTitle(ctx, model, columnX, topY, availableHeight) {
    var parts = splitTitle(model.title);
    var cursorY = topY;

    if (parts.head) {
      ctx.save();
      ctx.fillStyle = P.tone('inkDeep');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 46px ' + SERIF;
      ctx.fillText(parts.head, columnX, cursorY);
      ctx.restore();
      cursorY += 72;
    }

    if (parts.rest.length) {
      var used = cursorY - topY;
      var step = Math.max(28, Math.min(56, Math.floor((availableHeight - used - 80) / parts.rest.length)));
      var size = Math.max(26, step - 10);
      ctx.save();
      ctx.fillStyle = P.tone('inkDeep');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 ' + size + 'px ' + SERIF;
      for (var i = 0; i < parts.rest.length; i++) {
        ctx.fillText(parts.rest[i], columnX, cursorY + i * step);
      }
      ctx.restore();
      cursorY += (parts.rest.length - 1) * step;
    }

    ctx.fillStyle = P.tint('inkDeep', 0.25);
    ctx.fillRect(columnX - 52, topY - 46, 2, cursorY - topY + 92);
    return cursorY + 74;
  }

  function paintMemoir(ctx, W, H, model) {
    drawDeskBackground(ctx, W, H, model.seed, P.tone('deskMemoirIn'), P.tone('deskMemoirOut'));

    var pageX = 70;
    var pageY = 70;
    var pageW = W - 140;
    var pageH = H - 140;
    drawShadowedCard(ctx, pageX, pageY, pageW, pageH, 10, P.tone('bgCard'), {
      color: 'rgba(0,0,0,0.5)', blur: 40, offsetY: 18
    });
    P.grain(ctx, pageX, pageY, pageW, pageH, model.seed + 31, 1100, P.tint('grainShade', 0.08), 'rgba(255,250,235,0.10)');

    var binding = ctx.createLinearGradient(pageX, 0, pageX + 70, 0);
    binding.addColorStop(0, P.tint('binding', 0.30));
    binding.addColorStop(1, P.tint('binding', 0));
    ctx.fillStyle = binding;
    ctx.fillRect(pageX, pageY, 70, pageH);

    [0.2, 0.5, 0.8].forEach(function (ratio) {
      var holeY = pageY + pageH * ratio;
      ctx.beginPath();
      ctx.arc(pageX + 30, holeY, 11, 0, Math.PI * 2);
      ctx.fillStyle = P.tint('binding', 0.28);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pageX + 30, holeY, 7, 0, Math.PI * 2);
      ctx.fillStyle = P.tint('shadow', 0.55);
      ctx.fill();
    });

    var columnX = pageX + pageW - 96;
    var sealY = drawVerticalTitle(ctx, model, columnX, pageY + 150, pageH - 260);
    P.drawSeal(ctx, columnX, sealY, 62, '档', P.tone('accent'), P.stampProgress(model));

    var cells = P.drawPhotoGrid(ctx, model, {
      x: pageX + 90, y: pageY + 90, w: pageW - 260, h: 900
    }, MEMOIR_STYLE);

    ctx.font = '600 34px ' + FAMILY;
    ctx.fillStyle = P.tone('tagText');
    P.drawLines(ctx, P.wrapText(ctx, model.summary, pageW - 280, 3), pageX + 110, pageY + 1030, 48, 'left');

    drawFooterRow(ctx, model, {
      leftX: pageX + 110,
      rightX: pageX + pageW - 110,
      centerY: pageY + pageH - 80,
      tags: MEMOIR_TAGS,
      signColor: P.tone('number'),
      signSize: 24
    });

    ctx.font = '600 20px ' + FAMILY;
    ctx.fillStyle = P.tint('number', 0.6);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('— ' + P.buildSerial(model) + ' —', pageX + pageW / 2, pageY + pageH - 36);
    return cells;
  }

  var PAINTERS = {
    dossier: paintDossier,
    card: paintCard,
    memoir: paintMemoir
  };

  /* 主题专属版式由 themes.js 提供；命中主题时优先于「存档」三套版式 */
  var THEME_PAINTERS = global.ArchiveThemePainters || {};

  function resolvePainter(model, templateId) {
    return THEME_PAINTERS[model.themeId] || PAINTERS[templateId] || PAINTERS.dossier;
  }

  /* 返回本次照片格子的画布坐标矩形，供页面命中测试与选中高亮 */
  function render(canvas, model, templateId) {
    var painter = resolvePainter(model, templateId);
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建画布');
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var cells = painter(ctx, canvas.width, canvas.height, model) || [];
    P.drawStickers(ctx, model.stickers);
    ctx.restore();
    return cells;
  }

  /* 按设计尺寸等比缩放绘制（用于缩略图，避免先画 1080×1440 再缩小） */
  function renderScaled(canvas, model, templateId, designWidth, designHeight) {
    var painter = resolvePainter(model, templateId);
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建画布');
    ctx.save();
    ctx.setTransform(canvas.width / designWidth, 0, 0, canvas.height / designHeight, 0, 0);
    ctx.clearRect(0, 0, designWidth, designHeight);
    var cells = painter(ctx, designWidth, designHeight, model) || [];
    P.drawStickers(ctx, model.stickers);
    ctx.restore();
    return cells;
  }

  global.ArchiveTemplates = {
    render: render,
    renderScaled: renderScaled,
    ids: Object.keys(PAINTERS),
    themeIds: Object.keys(THEME_PAINTERS)
  };
})(window);
