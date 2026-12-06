/*
 * 逼真冬夜飘雪背景：四层景深光学雪花 + 自然阵风湍流 + 3D 翻滚折光。
 *
 * 视觉原理（避免生硬的「米字雪花图标」感）：
 *   1) 远景微雪粉（mist）   —— 极细的冷白/暖白雪点，缓慢飘落，拉出夜空纵深；
 *   2) 中景自然雪团（clump） —— 非对称柔边雪絮（多瓣柔光叠加），模拟真实落雪在冬夜灯光下的蓬松边缘；
 *   3) 近景冰晶雪花（crystal）—— 纤细羽状六角冰晶，带 3D 翻滚透视（scaleY）与瞬时冰面微闪；
 *   4) 前景失焦光斑（bokeh） —— 镜头大光圈浅景深虚化雪团，轻柔掠过前景，营造电影感冬夜氛围。
 *
 * 性能与合规：
 *   - 所有雪花贴图仅初始化/切换黑白底时预渲染一次，每帧仅 drawImage，手机 60fps 极低开销；
 *   - 页面切后台 / 打开预览 / 输入文字时自动停帧省电；
 *   - 开启系统「减弱动态效果」时只画一帧静止雪景。
 */
(function (global) {
  'use strict';

  var els = {};
  var ctx = null;

  var flakes = [];
  var sprites = {};
  var running = false;
  var externalPaused = false;
  var isDarkMode = true;
  var rafId = 0;
  var startTime = 0;
  var lastTime = 0;
  var width = 0;
  var height = 0;
  var renderScale = 1;

  var FLAKE_COUNT = 92;
  var SWEEP_PERIOD = 13000;
  var SWEEP_ANGLE = -0.34;

  function byId(id) {
    return document.getElementById(id);
  }

  function prefersReducedMotion() {
    try {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (err) {
      return false;
    }
  }

  /* 远景微雪粉：带柔和边缘的小雪粒，避免锯齿白点 */
  function buildMistSprite(tint) {
    var size = 32;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var c = canvas.getContext('2d');
    if (!c) return null;

    var half = size / 2;
    var g = c.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0, 'rgba(' + tint + ', 0.96)');
    g.addColorStop(0.28, 'rgba(' + tint + ', 0.72)');
    g.addColorStop(0.62, 'rgba(' + tint + ', 0.18)');
    g.addColorStop(1, 'rgba(' + tint + ', 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    return canvas;
  }

  /* 中景自然雪团：由多个微偏柔光瓣组成的不规则绒雪絮，更接近实拍落雪 */
  function buildClumpSprite(tint, variantSeed) {
    var size = 56;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var c = canvas.getContext('2d');
    if (!c) return null;

    var half = size / 2;
    var lobes = variantSeed === 0
      ? [[0, 0, 0.72, 0.85], [-4.5, -2.5, 0.56, 0.55], [4.2, 2.2, 0.52, 0.50], [-1.8, 4.4, 0.48, 0.44], [2.8, -4.0, 0.46, 0.42]]
      : [[0, 0, 0.68, 0.84], [4.8, -1.8, 0.58, 0.54], [-3.8, 3.0, 0.54, 0.52], [1.6, 4.6, 0.46, 0.44], [-4.2, -3.6, 0.44, 0.40]];

    for (var i = 0; i < lobes.length; i++) {
      var lx = half + lobes[i][0];
      var ly = half + lobes[i][1];
      var lr = half * lobes[i][2];
      var la = lobes[i][3];
      var g = c.createRadialGradient(lx, ly, 0, lx, ly, lr);
      g.addColorStop(0, 'rgba(' + tint + ', ' + la + ')');
      g.addColorStop(0.42, 'rgba(' + tint + ', ' + (la * 0.52).toFixed(2) + ')');
      g.addColorStop(0.78, 'rgba(' + tint + ', ' + (la * 0.12).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(' + tint + ', 0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(lx, ly, lr, 0, Math.PI * 2);
      c.fill();
    }

    /* 中心微亮雪核 */
    var core = c.createRadialGradient(half, half, 0, half, half, half * 0.34);
    core.addColorStop(0, 'rgba(255, 255, 255, ' + (isDarkMode ? '0.92' : '0.78') + ')');
    core.addColorStop(1, 'rgba(' + tint + ', 0)');
    c.fillStyle = core;
    c.fillRect(0, 0, size, size);
    return canvas;
  }

  /* 近景纤细冰晶：锥形细主枝 + 羽状微霜侧枝 + 冰核柔光 */
  function buildCrystalSprite(tint) {
    var size = 96;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var c = canvas.getContext('2d');
    if (!c) return null;

    var half = size / 2;
    var reach = half * 0.72;

    c.save();
    c.translate(half, half);
    c.strokeStyle = 'rgba(' + tint + ', 0.88)';
    c.lineCap = 'round';

    for (var arm = 0; arm < 6; arm++) {
      c.save();
      c.rotate(arm * Math.PI / 3);

      /* 锥形细主枝（根部微粗、尖端收细，避免粗硬线条感） */
      c.lineWidth = 1.9;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -reach * 0.55);
      c.stroke();

      c.lineWidth = 1.15;
      c.beginPath();
      c.moveTo(0, -reach * 0.52);
      c.lineTo(0, -reach);
      c.stroke();

      /* 三组渐细羽状微枝 */
      var tiers = [
        { at: 0.34, len: 0.24, w: 1.25 },
        { at: 0.58, len: 0.28, w: 1.05 },
        { at: 0.78, len: 0.16, w: 0.85 }
      ];
      for (var t = 0; t < tiers.length; t++) {
        var tier = tiers[t];
        var y0 = -reach * tier.at;
        var bLen = reach * tier.len;
        c.lineWidth = tier.w;
        for (var side = -1; side <= 1; side += 2) {
          c.beginPath();
          c.moveTo(0, y0);
          c.lineTo(side * bLen * 0.74, y0 - bLen * 0.66);
          c.stroke();
        }
      }
      c.restore();
    }

    /* 极轻六角冰片中心 */
    c.fillStyle = 'rgba(' + tint + ', 0.42)';
    c.beginPath();
    for (var corner = 0; corner < 6; corner++) {
      var a = corner * Math.PI / 3 + Math.PI / 6;
      var px = Math.cos(a) * reach * 0.22;
      var py = Math.sin(a) * reach * 0.22;
      if (corner === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    c.restore();

    /* 冰晶周围的柔和冷光晕 */
    var halo = c.createRadialGradient(half, half, 0, half, half, half);
    halo.addColorStop(0, 'rgba(' + tint + ', 0.38)');
    halo.addColorStop(0.45, 'rgba(' + tint + ', 0.14)');
    halo.addColorStop(1, 'rgba(' + tint + ', 0)');
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = halo;
    c.fillRect(0, 0, size, size);

    return canvas;
  }

  /* 前景大光圈失焦雪团（Bokeh）：边缘微亮柔和、中间通透，营造实拍镜头纵深 */
  function buildBokehSprite(tint) {
    var size = 96;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var c = canvas.getContext('2d');
    if (!c) return null;

    var half = size / 2;
    var g = c.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0, 'rgba(' + tint + ', 0.36)');
    g.addColorStop(0.55, 'rgba(' + tint + ', 0.28)');
    g.addColorStop(0.76, 'rgba(' + tint + ', 0.34)');
    g.addColorStop(0.90, 'rgba(' + tint + ', 0.10)');
    g.addColorStop(1, 'rgba(' + tint + ', 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    return canvas;
  }

  function buildSprites() {
    var mainTint = isDarkMode ? '248, 251, 255' : '164, 184, 214';
    var coolTint = isDarkMode ? '218, 234, 255' : '142, 166, 202';
    var warmTint = isDarkMode ? '255, 240, 214' : '204, 174, 122';

    sprites = {
      mistCool: buildMistSprite(coolTint),
      mistWarm: buildMistSprite(warmTint),
      clumpA: buildClumpSprite(mainTint, 0),
      clumpB: buildClumpSprite(coolTint, 1),
      clumpWarm: buildClumpSprite(warmTint, 0),
      crystal: buildCrystalSprite(mainTint),
      bokeh: buildBokehSprite(warmTint),
      bokehCool: buildBokehSprite(coolTint)
    };
  }

  function resize() {
    if (!els.canvas) return;
    var dpr = global.devicePixelRatio || 1;
    if (dpr > 1.75) dpr = 1.75;
    width = global.innerWidth;
    height = global.innerHeight;
    els.canvas.width = Math.max(1, Math.round(width * dpr * renderScale));
    els.canvas.height = Math.max(1, Math.round(height * dpr * renderScale));
    els.canvas.style.width = width + 'px';
    els.canvas.style.height = height + 'px';
    ctx = els.canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr * renderScale, 0, 0, dpr * renderScale, 0, 0);
  }

  /*
   * 按真实镜头景深分布生成每一片雪：
   *   - 46% 远景微雪粉（mist）
   *   - 35% 中景自然雪团（clump）
   *   - 12% 近景 3D 翻滚冰晶（crystal）
   *   -  7% 前景大光圈失焦雪团（bokeh）
   */
  function makeFlake(spawnAnywhere) {
    var roll = Math.random();
    var kind = 'mist';
    var spriteKey = 'mistCool';
    var depth = 0.2;
    var radius = 2.4;
    var speed = 20;
    var alpha = 0.5;

    if (roll < 0.46) {
      kind = 'mist';
      depth = 0.08 + Math.random() * 0.34;
      spriteKey = Math.random() < 0.72 ? 'mistCool' : 'mistWarm';
      radius = 1.4 + depth * 4.2;
      speed = 13 + depth * 28;
      alpha = isDarkMode ? (0.32 + depth * 0.52) : (0.28 + depth * 0.40);
    } else if (roll < 0.81) {
      kind = 'clump';
      depth = 0.36 + Math.random() * 0.36;
      var cr = Math.random();
      spriteKey = cr < 0.52 ? 'clumpA' : (cr < 0.84 ? 'clumpB' : 'clumpWarm');
      radius = 3.2 + (depth - 0.3) * 8.5;
      speed = 24 + depth * 36;
      alpha = isDarkMode ? (0.48 + depth * 0.42) : (0.36 + depth * 0.34);
    } else if (roll < 0.93) {
      kind = 'crystal';
      depth = 0.68 + Math.random() * 0.24;
      spriteKey = 'crystal';
      radius = 6.5 + (depth - 0.65) * 16;
      speed = 32 + depth * 34;
      alpha = isDarkMode ? (0.58 + (depth - 0.6) * 0.7) : (0.42 + (depth - 0.6) * 0.45);
    } else {
      kind = 'bokeh';
      depth = 0.92 + Math.random() * 0.14;
      spriteKey = Math.random() < 0.55 ? 'bokehCool' : 'bokeh';
      radius = 13 + Math.random() * 12;
      speed = 54 + Math.random() * 28;
      alpha = isDarkMode ? (0.14 + Math.random() * 0.14) : (0.12 + Math.random() * 0.10);
    }

    return {
      kind: kind,
      spriteKey: spriteKey,
      x: Math.random() * width,
      y: spawnAnywhere ? Math.random() * height : -radius * 2 - Math.random() * 60,
      depth: depth,
      radius: radius,
      speed: speed,
      driftBias: (Math.random() - 0.42) * 8,
      swayAmp: 7 + depth * 22 + Math.random() * 8,
      swaySpeed: 0.45 + Math.random() * 0.95,
      curlSpeed: 0.8 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      curlPhase: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * (kind === 'crystal' ? 0.95 : 0.45),
      tumble: Math.random() * Math.PI * 2,
      tumbleSpeed: kind === 'crystal' ? (0.85 + Math.random() * 1.35) : (0.25 + Math.random() * 0.4),
      alpha: Math.min(0.95, alpha)
    };
  }

  function spawnFlakes() {
    flakes = [];
    for (var i = 0; i < FLAKE_COUNT; i++) {
      flakes.push(makeFlake(true));
    }
    /* 按景深从远到近排序绘制，层次更自然 */
    flakes.sort(function (a, b) { return a.depth - b.depth; });
  }

  /* 多频自然风场 + 间歇轻阵风，雪花成群微微斜飘而不是机械直落 */
  function windAt(now) {
    var base = Math.sin(now * 0.00024) * 14 + Math.sin(now * 0.00063) * 6;
    var gustWave = Math.max(0, Math.sin(now * 0.00017 + 0.8));
    var gust = gustWave * gustWave * gustWave * 24;
    return base + gust;
  }

  function update(delta, now) {
    var seconds = delta / 1000;
    var wind = windAt(now);

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.phase += seconds * f.swaySpeed;
      f.curlPhase += seconds * f.curlSpeed;
      f.angle += f.spin * seconds;
      f.tumble += f.tumbleSpeed * seconds;

      /* 空气浮力微扰：下落速度有轻微呼吸起伏，模拟真实雪片飘忽感 */
      var lift = Math.sin(f.curlPhase) * (f.kind === 'crystal' ? 7 : 3.5);
      f.y += Math.max(6, f.speed + lift) * seconds;

      var horizontal = wind * (0.28 + f.depth * 0.92) +
        f.driftBias +
        Math.cos(f.phase) * f.swayAmp +
        Math.sin(f.curlPhase * 1.3) * (f.swayAmp * 0.32);
      f.x += horizontal * seconds;

      var pad = f.radius * 2 + 12;
      if (f.y > height + pad) {
        f.y = -pad - Math.random() * 42;
        f.x = Math.random() * width;
      }
      if (f.x < -pad) f.x = width + pad * 0.8;
      if (f.x > width + pad) f.x = -pad * 0.8;
    }
  }

  function drawSweep(now) {
    var diagonal = Math.sqrt(width * width + height * height);
    var progress = ((now - startTime) % SWEEP_PERIOD) / SWEEP_PERIOD;
    var travel = -diagonal * 0.6 + progress * diagonal * 1.2;
    var band = width * 0.28;
    var alpha = isDarkMode ? 0.07 : 0.11;

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(SWEEP_ANGLE);

    var gradient = ctx.createLinearGradient(travel - band, 0, travel + band, 0);
    gradient.addColorStop(0, 'rgba(255, 236, 206, 0)');
    gradient.addColorStop(0.5, 'rgba(255, 236, 206, ' + alpha + ')');
    gradient.addColorStop(1, 'rgba(255, 236, 206, 0)');

    ctx.globalAlpha = 1;
    ctx.fillStyle = gradient;
    ctx.fillRect(travel - band, -diagonal, band * 2, diagonal * 2);
    ctx.restore();
  }

  function drawFlakes() {
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      var image = sprites[f.spriteKey] || sprites.mistCool;
      if (!image) continue;

      var shimmer = f.kind === 'crystal'
        ? (0.68 + 0.32 * Math.abs(Math.cos(f.tumble)))
        : (0.84 + 0.16 * Math.sin(f.phase * 1.6));

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, f.alpha * shimmer));
      ctx.translate(f.x, f.y);

      if (f.kind === 'crystal') {
        /* 3D 翻滚透视：雪花在空中轻轻倾斜翻转，反射微光 */
        ctx.rotate(f.angle);
        ctx.scale(1, 0.34 + 0.66 * Math.abs(Math.cos(f.tumble)));
      } else if (f.kind === 'clump') {
        ctx.rotate(f.angle);
      }

      ctx.drawImage(image, -f.radius, -f.radius, f.radius * 2, f.radius * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function draw(now) {
    if (!ctx || !sprites.mistCool) return;
    ctx.clearRect(0, 0, width, height);
    drawSweep(now);
    drawFlakes();
  }

  function frame(now) {
    if (!running) return;
    if (!startTime) startTime = now;
    if (!lastTime) lastTime = now;
    var delta = Math.min(64, now - lastTime);
    lastTime = now;
    update(delta, now);
    draw(now);
    rafId = global.requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    lastTime = 0;
    rafId = global.requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function renderStatic() {
    draw(startTime || 0);
  }

  function onVisibilityChange() {
    if (document.hidden || externalPaused) {
      stop();
    } else if (!prefersReducedMotion()) {
      start();
    }
  }

  function setPaused(flag) {
    externalPaused = !!flag;
    if (externalPaused) {
      stop();
    } else if (!document.hidden && !prefersReducedMotion()) {
      start();
    }
  }

  function setDark(flag) {
    var next = !!flag;
    if (next === isDarkMode && sprites.mistCool) return;
    isDarkMode = next;
    buildSprites();
    if (!running) renderStatic();
  }

  function onResize() {
    resize();
    if (!running) renderStatic();
  }

  function init() {
    els.canvas = byId('particle-layer');
    if (!els.canvas) return;

    isDarkMode = document.documentElement.classList.contains('is-dark');
    buildSprites();
    resize();
    spawnFlakes();

    if (prefersReducedMotion()) {
      renderStatic();
    } else {
      start();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    global.addEventListener('resize', onResize);
    global.addEventListener('orientationchange', onResize);
  }

  global.ArchiveParticles = {
    init: init,
    setPaused: setPaused,
    setDark: setDark
  };
})(window);
