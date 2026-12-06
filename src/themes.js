/*
 * 主题专属版式：「我由什么构成」九宫格 / 「给自己颁个奖」奖状
 * 依赖 poster.js 提供的绘制基础件；由 templates.js 按主题路由调用。
 */
(function (global) {
  'use strict';

  var P = global.ArchivePoster;
  var FAMILY = P.FAMILY;
  var SERIF = P.SERIF_FAMILY || FAMILY;
  var MONO = P.MONO_FAMILY || FAMILY;

  /* 十二个月份留白诗意签（照片少于 11 张时，空月份不再画丑陋的虚线占位框） */
  var MONTH_MEMOS = [
    { en: 'JAN', note: '新年启程' },
    { en: 'FEB', note: '春意萌动' },
    { en: 'MAR', note: '花开微风' },
    { en: 'APR', note: '人间四月' },
    { en: 'MAY', note: '初夏微光' },
    { en: 'JUN', note: '热烈仲夏' },
    { en: 'JUL', note: '晚风蝉鸣' },
    { en: 'AUG', note: '盛夏晴空' },
    { en: 'SEP', note: '秋意渐浓' },
    { en: 'OCT', note: '十月桂香' },
    { en: 'NOV', note: '冬日暖阳' },
    { en: 'DEC', note: '留给 2027' }
  ];

  /* 九宫格：图片铺满，底部压一条词条 */
  var COMPOSE_STYLE = {
    gap: 22, border: 0, bottomExtra: 0, radius: 12, jitter: 0,
    get frame() { return P.tone('white'); },
    get shadowColor() { return P.tint('shadow', 0.26); }, shadowBlur: 16, shadowOffsetY: 8,
    get placeholderStroke() { return P.tint('ink', 0.3); }, get placeholderText() { return P.tint('ink', 0.5); },
    numbered: false,
    get imageBg() { return P.tone('imageBg'); }
  };

  /* 奖状里的照片 */
  var AWARD_STYLE = {
    gap: 24, border: 10, bottomExtra: 0, radius: 6, jitter: 0.02,
    get frame() { return P.tone('white'); },
    get shadowColor() { return P.tint('shadow', 0.28); }, shadowBlur: 18, shadowOffsetY: 8,
    get placeholderStroke() { return P.tint('ink', 0.3); }, get placeholderText() { return P.tint('ink', 0.5); },
    numbered: false,
    get imageBg() { return P.tone('imageBg'); }
  };

  /* 胶卷：黑底、齿孔、帧号 */
  var FILM_STYLE = {
    gap: 64, border: 0, bottomExtra: 0, radius: 6, jitter: 0,
    frame: '#0b0806',
    shadowColor: 'rgba(0,0,0,0.5)', shadowBlur: 10, shadowOffsetY: 4,
    placeholderStroke: 'rgba(242,230,207,0.35)', placeholderText: 'rgba(242,230,207,0.6)',
    numbered: false,
    imageBg: '#000000'
  };

  var RARITY_COLORS = { get SSR() { return P.tone('accent'); }, get SR() { return P.tone('gold'); }, get R() { return P.tone('inkSoft'); } };

  /* 称号贴纸：稀有度胶囊 + 称号，返回占用宽度 */
  function drawBadge(ctx, badge, x, centerY) {
    if (!badge || !badge.name) return 0;
    var color = RARITY_COLORS[badge.rarity] || RARITY_COLORS.R;
    var height = 42;

    ctx.save();
    ctx.font = '800 22px ' + FAMILY;
    var rarityWidth = ctx.measureText(badge.rarity).width + 26;
    ctx.font = '800 24px ' + FAMILY;
    var nameWidth = ctx.measureText(badge.name).width + 30;

    P.fillRoundRect(ctx, x, centerY - height / 2, rarityWidth, height, height / 2, color);
    ctx.fillStyle = P.tone('onAccent');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 22px ' + FAMILY;
    ctx.fillText(badge.rarity, x + rarityWidth / 2, centerY + 1);

    var nameX = x + rarityWidth + 8;
    P.fillRoundRect(ctx, nameX, centerY - height / 2, nameWidth, height, height / 2, P.tone('white'));
    P.strokeRoundRect(ctx, nameX, centerY - height / 2, nameWidth, height, height / 2, color, 2);
    ctx.fillStyle = color;
    ctx.font = '800 24px ' + FAMILY;
    ctx.fillText(badge.name, nameX + nameWidth / 2, centerY + 1);
    ctx.restore();

    return rarityWidth + 8 + nameWidth;
  }

  /* 九宫格每格底部的构成词条 */
  function drawWordStrip(ctx, cell, word) {
    if (!word) return;
    var area = cell.image || cell;
    var height = Math.max(44, Math.round(area.h * 0.2));
    ctx.save();
    ctx.fillStyle = 'rgba(20, 12, 8, 0.74)';
    ctx.fillRect(area.x, area.y + area.h - height, area.w, height);
    ctx.fillStyle = P.tone('onDark');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var size = Math.round(Math.min(height * 0.52, 34));
    ctx.font = '800 ' + size + 'px ' + FAMILY;
    ctx.fillText(word, area.x + area.w / 2, area.y + area.h - height / 2 + 1);
    ctx.restore();
  }

  /* 防重叠页脚：先量左侧称号与右侧署名宽度，若中间放不下「送给」，自动把「送给」上移一层 */
  function drawFooter(ctx, W, H, model, cells, options) {
    var cfg = options || {};
    var leftX = cfg.leftX || 60;
    var rightX = W - (cfg.rightPad || 60);
    var y = cfg.y || 1330;
    var signColor = cfg.signColor || P.tone('inkSoft');
    var serialColor = cfg.serialColor || P.tint('number', 0.6);
    var serialY = cfg.serialY || (H - 40);

    var badgeW = drawBadge(ctx, model.badge, leftX, y);
    var signText = '—— 存档人 ' + P.ownerText(model) + ' · ' + model.date;

    ctx.save();
    ctx.font = '500 24px ' + FAMILY;
    var signW = ctx.measureText(signText).width;
    ctx.fillStyle = signColor;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(signText, rightX, y);
    ctx.restore();

    if (model.gift) {
      ctx.save();
      ctx.font = '800 26px ' + FAMILY;
      var giftW = ctx.measureText('送给 ' + model.gift).width + 36;
      ctx.restore();
      var leftEdge = leftX + badgeW + (badgeW ? 16 : 0);
      var rightEdge = rightX - signW - 16;
      var midX = W / 2;
      var fitsInline = (midX - giftW / 2) >= leftEdge && (midX + giftW / 2) <= rightEdge;
      P.drawGiftLine(ctx, model, midX, fitsInline ? y : y - 54);
    }

    ctx.save();
    ctx.font = '600 20px ' + MONO;
    ctx.fillStyle = serialColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('— ' + P.buildSerial(model) + ' · ARCHIVE \'26 —', W / 2, serialY);
    ctx.restore();
    return cells;
  }

  /* 「我由什么构成」年度成分占比条（小红书高收藏率的个人说明书视觉） */
  function drawCompositionMeter(ctx, W, y, rawWords, seed) {
    var words = (rawWords || []).filter(function (w) { return !!String(w || '').trim(); }).slice(0, 5);
    if (!words.length) return false;

    var rand = P.mulberry32((seed || 2026) + words.length * 97);
    var weights = words.map(function () { return 18 + Math.floor(rand() * 24); });
    var sum = weights.reduce(function (a, b) { return a + b; }, 0);
    var percents = [];
    var used = 0;
    for (var i = 0; i < words.length; i++) {
      var p = i === words.length - 1 ? (100 - used) : Math.max(8, Math.round(weights[i] / sum * 100));
      used += p;
      percents.push(p);
    }

    var colors = [P.tone('accent'), P.tone('gold'), P.tone('treeGreen'), '#4c6e91', '#b4623c'];
    var barX = 76;
    var barW = W - 152;
    var barH = 14;

    ctx.save();
    P.roundRectPath(ctx, barX, y, barW, barH, barH / 2);
    ctx.clip();
    var cursor = barX;
    for (var s = 0; s < words.length; s++) {
      var segW = s === words.length - 1 ? (barX + barW - cursor) : Math.round(barW * percents[s] / 100);
      ctx.fillStyle = colors[s % colors.length];
      ctx.fillRect(cursor, y, segW, barH);
      cursor += segW;
    }
    ctx.restore();

    /* 成分占比文字图例 */
    var legend = words.map(function (w, idx) { return w + ' ' + percents[idx] + '%'; }).join('  ·  ');
    ctx.save();
    ctx.fillStyle = P.tone('inkSoft');
    var legSize = P.fitFontSize(ctx, legend, W - 140, 22, 16, '700', FAMILY);
    ctx.font = '700 ' + legSize + 'px ' + FAMILY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(legend, W / 2, y + 36);
    ctx.restore();
    return true;
  }

  /* ---------- 我由什么构成 ---------- */

  function paintCompose(ctx, W, H, model) {
    ctx.fillStyle = P.tone('bgCompose');
    ctx.fillRect(0, 0, W, H);
    if (P.drawPaperVignette) P.drawPaperVignette(ctx, W, H);
    P.grain(ctx, 0, 0, W, H, model.seed + 41, 1200, P.tint('grainShade', 0.07), 'rgba(255,255,255,0.10)');

    /* 岁末氛围：纸屑 + 雪点 */
    drawConfetti(ctx, 30, 30, W - 60, H - 60, model.seed + 43, 60,
      [P.tone('accent'), P.tone('gold'), P.tone('goldSoft')], 8);
    drawSnowField(ctx, 30, 30, W - 60, H - 60, model.seed + 47, 14, P.tone('snow'));

    ctx.fillStyle = P.tone('accent');
    ctx.font = '800 24px ' + FAMILY;
    P.drawSpacedText(ctx, '2026 · 年度构成', 60, 112, 4, 'left');

    var titleSize = P.fitFontSize(ctx, model.title, W - 260, 86, 44, '900', SERIF);
    ctx.fillStyle = P.tone('ink');
    ctx.font = '900 ' + titleSize + 'px ' + SERIF;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title, 60, 196);

    P.drawStamp(ctx, W - 140, 176, 86, {
      text: '已存档', sub: '2026', angle: -0.2, color: P.tone('accent'), alpha: 0.88,
      progress: P.stampProgress(model)
    });

    var hasWords = (model.composeWords || []).some(function (w) { return !!String(w || '').trim(); });
    var gridH = hasWords ? 786 : 846;
    var cells = P.drawPhotoGrid(ctx, model, { x: 60, y: 292, w: W - 120, h: gridH }, COMPOSE_STYLE);
    for (var i = 0; i < cells.length; i++) {
      drawWordStrip(ctx, cells[i], (model.composeWords || [])[i]);
    }

    if (hasWords) {
      drawCompositionMeter(ctx, W, 1102, model.composeWords, model.seed);
    }

    ctx.font = '600 32px ' + SERIF;
    ctx.fillStyle = P.tone('inkDeep');
    P.drawLines(ctx, P.wrapText(ctx, model.summary, W - 200, 2), W / 2, hasWords ? 1172 : 1170, 44, 'center');

    /* 页脚跨年小雪花 */
    drawSnowflake(ctx, W - 108, 1250, 17, P.tone('snow'), 0.45, 2.2);

    return drawFooter(ctx, W, H, model, cells);
  }

  /* ---------- 岁末装饰件（奖状等版式共用） ---------- */

  /* 纸屑：红金小碎片，撒在指定区域 */
  function drawConfetti(ctx, x, y, w, h, seed, count, colors, maxSize) {
    var random = P.mulberry32(seed);
    for (var i = 0; i < count; i++) {
      var px = x + random() * w;
      var py = y + random() * h;
      var size = 3 + random() * maxSize;
      ctx.save();
      ctx.globalAlpha = 0.35 + random() * 0.5;
      ctx.translate(px, py);
      ctx.rotate(random() * Math.PI);
      ctx.fillStyle = colors[Math.floor(random() * colors.length)];
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.restore();
    }
  }

  /* 顶部灯串：沿着一条弧线挂一排小灯泡 */
  function drawGarland(ctx, x, y, w, count, seed, warm, glow) {
    var drop = 18;

    ctx.save();
    ctx.strokeStyle = P.tint('gold', 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w / 2, y + drop * 2, x + w, y);
    ctx.stroke();
    ctx.restore();

    for (var i = 0; i < count; i++) {
      var t = count === 1 ? 0.5 : i / (count - 1);
      /* 与二次贝塞尔曲线完全一致：y + 4·drop·t·(1-t) */
      var bx = x + w * t;
      var by = y + 4 * drop * t * (1 - t) + 9;
      var radius = 7;

      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(bx, by, radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = warm;
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = P.tint('goldDeep', 0.4);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  /* 雪花：六角，用短线画 */
  function drawSnowflake(ctx, cx, cy, radius, color, alpha, weight) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = weight || 2;
    ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      var angle = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(angle) * radius, cy - Math.sin(angle) * radius);
      ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      ctx.stroke();

      /* 小枝 */
      var branchX = cx + Math.cos(angle) * radius * 0.55;
      var branchY = cy + Math.sin(angle) * radius * 0.55;
      for (var side = -1; side <= 1; side += 2) {
        var branchAngle = angle + side * Math.PI / 3;
        ctx.beginPath();
        ctx.moveTo(branchX, branchY);
        ctx.lineTo(
          branchX + Math.cos(branchAngle) * radius * 0.3,
          branchY + Math.sin(branchAngle) * radius * 0.3
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* 交叉小雪片（背景点缀） */
  function drawSnowField(ctx, x, y, w, h, seed, count, color) {
    var random = P.mulberry32(seed);
    for (var i = 0; i < count; i++) {
      drawSnowflake(
        ctx,
        x + random() * w,
        y + random() * h,
        7 + random() * 11,
        color,
        0.16 + random() * 0.22,
        1.6
      );
    }
  }

  /* 迷你圣诞树：给月历最后一格用 */
  function drawMiniTree(ctx, centerX, baseY, size) {
    var scale = size / 200;
    ctx.save();
    ctx.fillStyle = P.tone('treeGreen');
    for (var tier = 0; tier < 3; tier++) {
      var tierW = (74 - tier * 16) * scale;
      var tierH = (52 - tier * 8) * scale;
      var tierY = baseY - (10 + tier * 34) * scale;
      ctx.beginPath();
      ctx.moveTo(centerX, tierY - tierH);
      ctx.lineTo(centerX + tierW / 2, tierY);
      ctx.lineTo(centerX - tierW / 2, tierY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = P.tone('number');
    ctx.fillRect(centerX - 5 * scale, baseY - 12 * scale, 10 * scale, 14 * scale);
    ctx.fillStyle = P.tone('goldSoft');
    ctx.beginPath();
    ctx.arc(centerX, baseY - 116 * scale, 9 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ---------- 给自己颁个奖 ---------- */

  function paintAward(ctx, W, H, model) {
    ctx.fillStyle = P.tone('bgAward');
    ctx.fillRect(0, 0, W, H);
    if (P.drawPaperVignette) P.drawPaperVignette(ctx, W, H);
    P.grain(ctx, 0, 0, W, H, model.seed + 53, 1100, P.tint('grainShade', 0.07), 'rgba(255,255,255,0.12)');

    /* 岁末氛围：纸屑 + 雪点 */
    drawConfetti(ctx, 40, 40, W - 80, H - 80, model.seed + 59, 70,
      [P.tone('accent'), P.tone('gold'), P.tone('goldSoft'), P.tone('goldDeep')], 9);
    drawSnowField(ctx, 40, 40, W - 80, H - 80, model.seed + 61, 16, P.tone('snow'));

    P.strokeRoundRect(ctx, 40, 40, W - 80, H - 80, 20, P.tone('gold'), 6);
    P.strokeRoundRect(ctx, 60, 60, W - 120, H - 120, 12, P.tint('gold', 0.5), 2);

    /* 顶部灯串 */
    drawGarland(ctx, 120, 96, W - 240, 9, model.seed + 63, P.tone('goldGlow'), P.tint('goldGlow', 0.55));

    ctx.fillStyle = P.tone('gold');
    ctx.font = '800 26px ' + MONO;
    P.drawSpacedText(ctx, 'CERTIFICATE', W / 2, 210, 10, 'center');

    ctx.fillStyle = P.tone('ink');
    ctx.font = '900 92px ' + SERIF;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title || '年度奖状', W / 2, 296);

    /* 新年祝语 */
    ctx.fillStyle = P.tint('accent', 0.9);
    ctx.font = '700 30px ' + SERIF;
    ctx.fillText('敬贺 · 新岁将至', W / 2, 368);

    var award = model.awardName || '年度特别奖';
    var awardSize = P.fitFontSize(ctx, award, W - 240, 72, 38, '900', SERIF);
    ctx.fillStyle = P.tone('accent');
    ctx.font = '900 ' + awardSize + 'px ' + SERIF;
    ctx.fillText(award, W / 2, 460);

    var cells = P.drawPhotoGrid(ctx, model, { x: 150, y: 530, w: W - 300, h: 392 }, AWARD_STYLE);

    ctx.font = '600 34px ' + SERIF;
    ctx.fillStyle = P.tone('inkDeep');
    P.drawLines(ctx, P.wrapText(ctx, model.awardReason || model.summary, W - 260, 3), W / 2, 974, 48, 'center');

    ctx.font = '500 28px ' + FAMILY;
    ctx.fillStyle = P.tone('inkSoft');
    ctx.textAlign = 'left';
    ctx.fillText('授予：' + P.ownerText(model), 150, 1138);
    ctx.textAlign = 'right';
    ctx.fillText('日期：' + model.date, W - 150, 1138);

    P.drawStamp(ctx, W - 196, 1254, 84, {
      text: '已颁奖', sub: '2026', angle: -0.18, color: P.tone('accent'), alpha: 0.9,
      progress: P.stampProgress(model)
    });

    /* 印章旁的跨年小雪花 */
    drawSnowflake(ctx, 130, 1244, 18, P.tone('snow'), 0.5, 2.4);

    /* 奖状称号与送给错开排版，确保不与右侧红章和底边金线撞车 */
    drawBadge(ctx, model.badge, 120, 1302);
    if (model.gift) {
      P.drawGiftLine(ctx, model, W / 2, model.badge ? 1236 : 1302);
    }

    ctx.font = '600 20px ' + MONO;
    ctx.fillStyle = P.tint('number', 0.65);
    ctx.textAlign = 'center';
    ctx.fillText('— ' + P.buildSerial(model) + ' —', W / 2, H - 86);
    return cells;
  }

  /* ---------- 年度瞬间胶卷 ---------- */

  function drawFilmBand(ctx, x, y, w, h) {
    var holeW = 24;
    var holeH = 16;
    var step = 44;
    var count = Math.max(1, Math.floor((w - holeW) / step));
    var startX = x + (w - (count - 1) * step - holeW) / 2;

    ctx.save();
    ctx.fillStyle = '#0b0806';
    ctx.fillRect(x, y, w, h);
    for (var i = 0; i < count; i++) {
      var holeX = startX + i * step;
      P.fillRoundRect(ctx, holeX, y + 8, holeW, holeH, 4, 'rgba(242, 230, 207, 0.9)');
      P.fillRoundRect(ctx, holeX, y + h - 8 - holeH, holeW, holeH, 4, 'rgba(242, 230, 207, 0.9)');
    }
    ctx.restore();
  }

  function paintFilm(ctx, W, H, model) {
    ctx.fillStyle = '#17120e';
    ctx.fillRect(0, 0, W, H);
    P.grain(ctx, 0, 0, W, H, model.seed + 67, 900, 'rgba(255,255,255,0.04)', 'rgba(0,0,0,0.2)');

    ctx.fillStyle = '#ff8a3d';
    ctx.font = '800 24px ' + FAMILY;
    P.drawSpacedText(ctx, '2026 · 年度瞬间', 70, 112, 4, 'left');

    var titleSize = P.fitFontSize(ctx, model.title, W - 300, 84, 44, '900');
    ctx.fillStyle = P.tone('creamWarm');
    ctx.font = '900 ' + titleSize + 'px ' + FAMILY;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title, 70, 196);

    P.drawStamp(ctx, W - 150, 180, 84, {
      text: '已存档', sub: '2026', angle: -0.2, color: '#e8283f', alpha: 0.92,
      progress: P.stampProgress(model)
    });

    var zone = { x: 110, y: 330, w: W - 220, h: 820 };
    var slots = model.photos.length > 0 ? model.photos.length : 9;
    var cells = P.layoutGrid(slots, zone, FILM_STYLE.gap, 1.45, model.photos);

    /* 先按行画胶卷带，再画帧号，最后画照片 */
    var rows = [];
    for (var i = 0; i < cells.length; i++) {
      var last = rows[rows.length - 1];
      if (!last || Math.abs(last.y - cells[i].y) > 1) {
        rows.push({ y: cells[i].y, h: cells[i].h });
      }
    }
    for (var r = 0; r < rows.length; r++) {
      drawFilmBand(ctx, zone.x - 40, rows[r].y - 28, zone.w + 80, rows[r].h + 56);
    }

    /* 底片边码字样（模拟真实 35mm 胶卷印记） */
    ctx.save();
    ctx.fillStyle = 'rgba(255, 152, 74, 0.72)';
    ctx.font = '700 13px ' + MONO;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (var mRow = 0; mRow < rows.length; mRow++) {
      ctx.fillText('ARCHIVE 400 · 2026 DX', zone.x - 24, rows[mRow].y - 36);
    }
    ctx.restore();

    P.drawPhotoCells(ctx, model.photos, cells, FILM_STYLE, model.seed,
      typeof model.reveal === 'number' ? model.reveal : 1, model.filterId);

    /* 帧号画在照片之上（左上角小标签） */
    ctx.font = '700 18px ' + MONO;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (var k = 0; k < cells.length; k++) {
      var label = (12 + k) + 'A';
      var labelX = cells[k].x + 12;
      var labelY = cells[k].y + 24;
      P.fillRoundRect(ctx, labelX - 8, labelY - 15, 54, 30, 6, 'rgba(11, 8, 6, 0.78)');
      ctx.fillStyle = '#ff8a3d';
      ctx.fillText(label, labelX, labelY);
    }

    ctx.font = '600 34px ' + SERIF;
    ctx.fillStyle = P.tone('creamWarm');
    P.drawLines(ctx, P.wrapText(ctx, model.summary, W - 200, 2), W / 2, 1186, 46, 'center');

    return drawFooter(ctx, W, H, model, cells, {
      leftX: 70,
      rightPad: 70,
      y: 1330,
      signColor: 'rgba(242, 230, 207, 0.75)',
      serialColor: 'rgba(242, 230, 207, 0.48)',
      serialY: H - 40
    });
  }

  /* ---------- 写给 2027 ---------- */

  var LETTER_STYLE = {
    gap: 24, border: 10, bottomExtra: 0, radius: 3, jitter: 0.015,
    get frame() { return P.tone('white'); },
    get shadowColor() { return P.tint('shadow', 0.22); }, shadowBlur: 14, shadowOffsetY: 6,
    get placeholderStroke() { return P.tint('ink', 0.28); }, get placeholderText() { return P.tint('ink', 0.5); },
    numbered: false,
    tape: true, tapeColor: 'rgba(255, 246, 222, 0.55)',
    get imageBg() { return P.tone('imageBg'); }
  };

  function paintLetter(ctx, W, H, model) {
    ctx.fillStyle = P.tone('bgLetter');
    ctx.fillRect(0, 0, W, H);
    if (P.drawPaperVignette) P.drawPaperVignette(ctx, W, H);
    P.grain(ctx, 0, 0, W, H, model.seed + 71, 1100, P.tint('grainShade', 0.05), 'rgba(255,255,255,0.12)');

    /* 岁末氛围：纸屑 + 雪点 */
    drawConfetti(ctx, 40, 40, W - 80, H - 80, model.seed + 73, 52,
      [P.tone('accent'), P.tone('gold'), P.tone('goldSoft')], 8);
    drawSnowField(ctx, 40, 40, W - 80, H - 80, model.seed + 75, 12, P.tone('snow'));

    /* 信纸横格 */
    ctx.save();
    ctx.strokeStyle = P.tint('rule', 0.20);
    ctx.lineWidth = 1.5;
    for (var line = 0; line < 8; line++) {
      var ly = 900 + line * 54;
      ctx.beginPath();
      ctx.moveTo(140, ly);
      ctx.lineTo(W - 90, ly);
      ctx.stroke();
    }
    ctx.restore();

    /* 左侧红边线 */
    ctx.save();
    ctx.strokeStyle = P.tint('accent', 0.32);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, 96);
    ctx.lineTo(110, 1250);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = P.tone('accent');
    ctx.font = '800 24px ' + FAMILY;
    P.drawSpacedText(ctx, '2026 · 写给 2027', 140, 128, 4, 'left');

    var titleSize = P.fitFontSize(ctx, model.title, W - 380, 82, 44, '900', SERIF);
    ctx.fillStyle = P.tone('ink');
    ctx.font = '900 ' + titleSize + 'px ' + SERIF;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title, 140, 212);

    var cells = P.drawPhotoGrid(ctx, model, { x: 140, y: 300, w: W - 230, h: 520 }, LETTER_STYLE);

    ctx.font = '500 34px ' + SERIF;
    ctx.fillStyle = P.tone('inkDeep');
    P.drawLines(ctx, P.wrapText(ctx, model.summary, W - 260, 3), 140, 900, 54, 'left');

    ctx.font = '600 30px ' + SERIF;
    ctx.fillStyle = P.tone('inkSoft');
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('—— 存档人 ' + P.ownerText(model), W - 90, 1290);
    ctx.font = '500 24px ' + MONO;
    ctx.fillText(model.date, W - 90, 1330);

    P.drawStamp(ctx, W - 170, 200, 88, {
      text: '2027', sub: '已寄出', angle: 0.16, color: P.tone('accent'), alpha: 0.86,
      progress: P.stampProgress(model)
    });

    /* 邮戳旁的小雪花 */
    drawSnowflake(ctx, W - 330, 190, 18, P.tone('snow'), 0.45, 2.2);

    ctx.font = '600 20px ' + MONO;
    ctx.fillStyle = P.tint('number', 0.55);
    ctx.textAlign = 'center';
    ctx.fillText('— ' + P.buildSerial(model) + ' —', W / 2, H - 40);
    return cells;
  }

  /* ---------- 2026 月历 ---------- */

  var CALENDAR_STYLE = {
    gap: 0, border: 6, bottomExtra: 0, radius: 8, jitter: 0,
    get frame() { return P.tone('white'); },
    get shadowColor() { return P.tint('shadow', 0.18); }, shadowBlur: 10, shadowOffsetY: 4,
    get placeholderStroke() { return P.tint('ink', 0.28); }, get placeholderText() { return P.tint('ink', 0.5); },
    numbered: false,
    get imageBg() { return P.tone('imageBgSoft'); }
  };

  function paintCalendar(ctx, W, H, model) {
    ctx.fillStyle = P.tone('bgCalendar');
    ctx.fillRect(0, 0, W, H);
    if (P.drawPaperVignette) P.drawPaperVignette(ctx, W, H);
    P.grain(ctx, 0, 0, W, H, model.seed + 83, 1100, P.tint('grainShade', 0.06), 'rgba(255,255,255,0.12)');

    /* 岁末氛围：纸屑 + 雪点 */
    drawConfetti(ctx, 30, 30, W - 60, H - 60, model.seed + 85, 52,
      [P.tone('accent'), P.tone('gold'), P.tone('goldSoft')], 8);
    drawSnowField(ctx, 30, 30, W - 60, H - 60, model.seed + 87, 12, P.tone('snow'));

    ctx.fillStyle = P.tone('accent');
    ctx.font = '800 24px ' + FAMILY;
    P.drawSpacedText(ctx, 'ARCHIVE · 一年十二个月', W / 2, 116, 4, 'center');

    var titleSize = P.fitFontSize(ctx, model.title, W - 200, 84, 44, '900', SERIF);
    ctx.fillStyle = P.tone('ink');
    ctx.font = '900 ' + titleSize + 'px ' + SERIF;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title, W / 2, 206);

    /* 跨年提示 */
    ctx.fillStyle = P.tint('accent', 0.9);
    ctx.font = '700 28px ' + FAMILY;
    ctx.fillText('最后一格，留给 2027', W / 2, 264);

    var cols = 4;
    var rows = 3;
    var marginX = 60;
    var top = 320;
    var bottom = 1150;
    var gap = 16;
    var cellW = (W - marginX * 2 - gap * (cols - 1)) / cols;
    var cellH = (bottom - top - gap * (rows - 1)) / rows;
    var headerH = 42;
    var cells = [];
    var photoCount = model.photos.length;

    for (var m = 0; m < 12; m++) {
      var col = m % cols;
      var row = Math.floor(m / cols);
      var x = marginX + col * (cellW + gap);
      var y = top + row * (cellH + gap);
      var isDec = m === 11;

      P.fillRoundRect(ctx, x, y, cellW, cellH, 12, P.tone('white'));
      ctx.save();
      P.roundRectPath(ctx, x, y, cellW, cellH, 12);
      ctx.clip();
      ctx.fillStyle = isDec ? P.tone('accent') : P.tone('ink');
      ctx.fillRect(x, y, cellW, headerH);
      ctx.restore();
      P.strokeRoundRect(ctx, x, y, cellW, cellH, 12, P.tint('ink', 0.16), 1.5);

      ctx.fillStyle = P.tone('paperWarm');
      ctx.font = '800 22px ' + FAMILY;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText((m + 1) + '月', x + 14, y + headerH / 2);

      /* 12 月是跨年那一格，标上小雪花 */
      if (isDec) {
        drawSnowflake(ctx, x + cellW - 22, y + headerH / 2, 9, P.tone('pureWhite'), 0.9, 1.6);
      }

      var photoX = x + 8;
      var photoY = y + headerH + 8;
      var photoW = cellW - 16;
      var photoH = cellH - headerH - 16;

      if (m < photoCount) {
        cells.push({ index: m, x: photoX, y: photoY, w: photoW, h: photoH });
      } else if (isDec) {
        /* 12 月这一格留给 2027：画一棵迷你圣诞树 */
        drawMiniTree(ctx, photoX + photoW / 2, photoY + photoH - 16, Math.min(photoW, photoH));
      } else if (photoCount > 0) {
        /* 有照片时，未填月份自动渲染留白诗意月签，告别丑陋的虚线占位框 */
        var memo = MONTH_MEMOS[m] || { en: '2026', note: '认真生活' };
        P.fillRoundRect(ctx, photoX, photoY, photoW, photoH, 8, P.tint('imageBgSoft', 0.85));
        P.strokeRoundRect(ctx, photoX + 6, photoY + 6, photoW - 12, photoH - 12, 5, P.tint('gold', 0.28), 1);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = P.tint('goldDeep', 0.72);
        ctx.font = '700 20px ' + MONO;
        ctx.fillText(memo.en, photoX + photoW / 2, photoY + photoH * 0.36);
        ctx.fillStyle = P.tint('gold', 0.45);
        ctx.fillRect(photoX + photoW / 2 - 16, photoY + photoH * 0.5, 32, 1.5);
        ctx.fillStyle = P.tone('inkSoft');
        ctx.font = '600 22px ' + SERIF;
        ctx.fillText(memo.note, photoX + photoW / 2, photoY + photoH * 0.67);
        ctx.restore();
      } else {
        ctx.save();
        ctx.setLineDash([10, 8]);
        P.strokeRoundRect(ctx, photoX, photoY, photoW, photoH, 8, P.tint('ink', 0.22), 2);
        ctx.restore();
        if (m === 0 && photoCount === 0) {
          ctx.fillStyle = P.tint('ink', 0.5);
          ctx.font = '600 20px ' + FAMILY;
          ctx.textAlign = 'center';
          ctx.fillText('＋ 添加照片', photoX + photoW / 2, photoY + photoH / 2);
        }
      }
    }

    P.drawPhotoCells(ctx, model.photos, cells, CALENDAR_STYLE, model.seed,
      typeof model.reveal === 'number' ? model.reveal : 1, model.filterId);

    ctx.font = '600 32px ' + SERIF;
    ctx.fillStyle = P.tone('inkDeep');
    P.drawLines(ctx, P.wrapText(ctx, model.summary, W - 200, 2), W / 2, 1196, 44, 'center');

    if (model.keywords && model.keywords.length) {
      P.drawKeywordTags(ctx, model.keywords, 60, 1300, {
        fontSize: 22, height: 34, padX: 14, gap: 10,
        fill: P.tint('accent', 0.08), stroke: P.tint('accent', 0.45), text: P.tone('accentSoft')
      });
    }

    ctx.font = '500 24px ' + FAMILY;
    ctx.fillStyle = P.tone('inkSoft');
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('—— 存档人 ' + P.ownerText(model) + ' · ' + model.date, W - 60, 1300);

    ctx.font = '600 20px ' + MONO;
    ctx.fillStyle = P.tint('number', 0.55);
    ctx.textAlign = 'center';
    ctx.fillText('— ' + P.buildSerial(model) + ' —', W / 2, H - 40);
    return cells;
  }

  /* ---------- 跨年闪亮版 ---------- */

  var FESTIVE_STYLE = {
    gap: 22, border: 8, bottomExtra: 0, radius: 8, jitter: 0.02,
    get frame() { return P.tone('cream'); },
    shadowColor: 'rgba(0,0,0,0.45)', shadowBlur: 16, shadowOffsetY: 6,
    get placeholderStroke() { return P.tint('cream', 0.4); }, get placeholderText() { return P.tint('cream', 0.7); },
    numbered: false,
    get imageBg() { return P.tone('festiveImageBg'); }
  };

  function paintFestive(ctx, W, H, model) {
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, P.tone('festiveTop'));
    bg.addColorStop(0.55, P.tone('festiveMid'));
    bg.addColorStop(1, P.tone('festiveBottom'));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    /* 金箔纸屑 */
    var random = P.mulberry32(model.seed + 97);
    for (var i = 0; i < 90; i++) {
      var px = random() * W;
      var py = random() * H;
      var size = 3 + random() * 7;
      ctx.save();
      ctx.globalAlpha = 0.16 + random() * 0.4;
      ctx.translate(px, py);
      ctx.rotate(random() * Math.PI);
      ctx.fillStyle = random() > 0.45 ? P.tone('goldSoft') : P.tone('accent');
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.restore();
    }

    P.strokeRoundRect(ctx, 34, 34, W - 68, H - 68, 18, P.tone('goldSoft'), 3);
    P.strokeRoundRect(ctx, 48, 48, W - 96, H - 96, 12, P.tint('goldSoft', 0.45), 1.5);

    ctx.fillStyle = P.tone('goldSoft');
    ctx.font = '800 24px ' + MONO;
    P.drawSpacedText(ctx, 'HAPPY NEW YEAR', W / 2, 122, 8, 'center');

    var titleSize = P.fitFontSize(ctx, model.title, W - 240, 92, 46, '900', SERIF);
    ctx.fillStyle = P.tone('cream');
    ctx.font = '900 ' + titleSize + 'px ' + SERIF;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(model.title, W / 2, 214);

    ctx.fillStyle = P.tint('goldSoft', 0.85);
    ctx.font = '600 30px ' + MONO;
    ctx.textAlign = 'center';
    ctx.fillText('2026 → 2027', W / 2, 274);

    var cells = P.drawPhotoGrid(ctx, model, { x: 70, y: 330, w: W - 140, h: 688 }, FESTIVE_STYLE);

    ctx.font = '600 34px ' + SERIF;
    ctx.fillStyle = P.tone('cream');
    P.drawLines(ctx, P.wrapText(ctx, model.summary, W - 200, 2), W / 2, 1068, 46, 'center');

    if (model.keywords && model.keywords.length) {
      P.drawKeywordTags(ctx, model.keywords, 70, 1178, {
        fontSize: 22, height: 34, padX: 14, gap: 10,
        fill: P.tint('goldSoft', 0.16), stroke: P.tint('goldSoft', 0.7), text: P.tone('goldSoft')
      });
    }

    return drawFooter(ctx, W, H, model, cells, {
      leftX: 70,
      rightPad: 70,
      y: 1280,
      signColor: P.tint('cream', 0.76),
      serialColor: P.tint('goldSoft', 0.65),
      serialY: H - 76
    });
  }

  global.ArchiveThemePainters = {
    compose: paintCompose,
    award: paintAward,
    film: paintFilm,
    letter: paintLetter,
    calendar: paintCalendar,
    festive: paintFestive
  };
})(window);
