/*
 * 模板作品：进入页面先看到几张「已经生成好的样子」
 *
 * 模板照片来自包内图库（src/photo-*.jpg，本地预先生成、离线可用），
 * 按小红书 4 大高传播情绪母题排序（爆款构成 / 走心回忆 / 整活颁奖 / 接好运跨年），
 * 任何一张加载失败都会回退到程序化渐变，保证离线可用。
 */
(function (global) {
  'use strict';

  var P = global.ArchivePoster;

  /* 包内图库：id → 文件。尺寸已压到 4:3，长边 800px */
  var PHOTO_LIBRARY = {
    hotpot: 'photo-hotpot.jpg',
    cat: 'photo-cat.jpg',
    sea: 'photo-sea.jpg',
    coffee: 'photo-coffee.jpg',
    concert: 'photo-concert.jpg',
    lake: 'photo-mountain-lake.jpg',
    oldtown: 'photo-oldtown.jpg',
    coast: 'photo-coast.jpg',
    train: 'photo-train.jpg',
    water: 'photo-water.jpg',
    fireworks: 'photo-fireworks.jpg',
    street: 'photo-street.jpg',
    polaroid: 'photo-polaroid.jpg',
    letter: 'photo-letter.jpg',
    seasons: 'photo-seasons.jpg',
    lantern: 'photo-lantern.jpg'
  };

  var loadedImages = {};

  /* 卡片光晕色：按模板气质配的成对渐变 */
  var ACCENTS = [
    ['#ff9a5c', '#c8102e'],
    ['#f5c469', '#b8860b'],
    ['#7fb4ff', '#2a4f9e'],
    ['#8de0c4', '#1f6b4c'],
    ['#e8c06a', '#8a5a22'],
    ['#ffb3c7', '#a8325a'],
    ['#9ad0ff', '#0e5f8a'],
    ['#ffd27a', '#c0562b'],
    ['#d7b8ff', '#5b3fa8'],
    ['#7fe0d0', '#14706b'],
    ['#ffe08a', '#b3261e']
  ];

  var PALETTES = [
    ['#ffd6a5', '#fd7e14', '#3d348b'],
    ['#8ecae6', '#219ebc', '#023047'],
    ['#b7e4c7', '#40916c', '#1b4332'],
    ['#2b2d42', '#8d99ae', '#ef233c'],
    ['#f6f5f2', '#b8c0ff', '#5f5fc4'],
    ['#ff9a8b', '#ff6a88', '#590d22']
  ];

  /* 程序化兜底照片：图库加载失败时用，保证离线下也一定有图 */
  function makeFallbackPhoto(seed, width, height) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    var random = P.mulberry32(seed * 977 + 13);
    var palette = PALETTES[seed % PALETTES.length];

    var background = ctx.createLinearGradient(0, 0, width * 0.4, height);
    background.addColorStop(0, palette[0]);
    background.addColorStop(0.55, palette[1]);
    background.addColorStop(1, palette[2]);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    for (var i = 0; i < 4; i++) {
      var radius = (0.18 + random() * 0.42) * width;
      var x = random() * width;
      var y = random() * height * 0.85;
      var glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, 'rgba(255,255,255,0.38)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    var horizon = height * (0.56 + random() * 0.18);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, horizon, width, height - horizon);

    for (var n = 0; n < width * height / 900; n++) {
      ctx.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(random() * width, random() * height, 2, 2);
    }

    var vignette = ctx.createRadialGradient(width / 2, height / 2, width * 0.22, width / 2, height / 2, width * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    return canvas;
  }

  var previewCache = null;

  /* 供「我要变」无照片时复用的 4 张示例图（只创建一次，避免每帧分配 4 张大画布） */
  function getPreviewPhotos() {
    if (previewCache) return previewCache;
    var sample = SAMPLES[0];
    var ids = (sample && sample.photos) || [];
    previewCache = [];
    for (var i = 0; i < 4; i++) {
      var id = ids[i % ids.length];
      var img = loadedImages[id];
      if (img && img.naturalWidth) {
        previewCache.push({ canvas: img, width: img.naturalWidth, height: img.naturalHeight });
      } else {
        var fallback = makeFallbackPhoto((sample ? sample.seed : 3) + i, 360, 480);
        previewCache.push({ canvas: fallback, width: fallback.width, height: fallback.height });
      }
    }
    return previewCache;
  }

  /* 预加载包内图库；任何一张失败都只是缺这张，不影响其它 */
  function loadLibrary() {
    var ids = Object.keys(PHOTO_LIBRARY);
    if (!ids.length) return Promise.resolve();

    var tasks = ids.map(function (id) {
      return new Promise(function (resolve) {
        var image = new Image();
        image.onload = function () {
          loadedImages[id] = image;
          resolve();
        };
        image.onerror = function () {
          console.warn('[samples] 图库缺失，回退程序化照片：' + PHOTO_LIBRARY[id]);
          resolve();
        };
        image.src = './' + PHOTO_LIBRARY[id];
      });
    });

    return Promise.all(tasks).then(function () {
      previewCache = null;
    });
  }

  /* 把图库里的一张画成指定尺寸的画布（铺满裁切）；没有就回退 */
  function makeLibraryPhoto(photoId, width, height, fallbackSeed) {
    var image = loadedImages[photoId];
    if (!image) return makeFallbackPhoto(fallbackSeed, width, height);

    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    if (!ctx) return makeFallbackPhoto(fallbackSeed, width, height);

    var sourceRatio = image.width / image.height;
    var targetRatio = width / height;
    var sx = 0;
    var sy = 0;
    var sw = image.width;
    var sh = image.height;

    if (sourceRatio > targetRatio) {
      sw = image.height * targetRatio;
      sx = (image.width - sw) / 2;
    } else {
      sh = image.width / targetRatio;
      sy = (image.height - sh) / 2;
    }

    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
    return canvas;
  }

  function buildPhotosFor(sample) {
    var photos = [];
    var ids = sample.photos || [];
    var landscape = sample.landscape === true;

    for (var i = 0; i < sample.photoCount; i++) {
      var id = ids.length ? ids[i % ids.length] : '';
      var size = landscape
        ? { w: 1200, h: 900 }
        : (i % 3 === 2 ? { w: 1200, h: 900 } : { w: 900, h: 1200 });
      photos.push(makeLibraryPhoto(id, size.w, size.h, sample.seed + i));
    }
    return photos;
  }

  function buildPhotos(count, seedBase) {
    var photos = [];
    for (var i = 0; i < count; i++) {
      var landscape = i % 3 === 2;
      photos.push(makeFallbackPhoto(seedBase + i, landscape ? 1200 : 900, landscape ? 900 : 1200));
    }
    return photos;
  }

  /* 模板角标：对齐小红书 4 大爆款情绪母题（爆款 / 走心 / 整活 / 接好运） */
  var SAMPLE_TAGS = {
    compose: '🔥 爆款',
    memoir: '😭 走心',
    award: '😆 整活',
    festive: '🍀 接好运',
    film: '🎞️ 氛围感',
    archive: '📁 经典',
    card: '🗂️ 极简',
    weekend: '☕ 轻松',
    journey: '✈️ 旅行',
    letter: '✉️ 寄给未来',
    calendar: '📅 仪式感'
  };

  var SAMPLES = [
    {
      id: 'compose',
      name: '我由什么构成',
      themeId: 'compose',
      templateId: 'dossier',
      title: '我由什么构成？',
      summary: '这一年，我由这些闪光瞬间构成。',
      owner: '小红薯',
      date: '2026.12.06',
      keywords: ['旅行', '朋友'],
      composeWords: ['海', '火锅', '猫', '音乐', '咖啡', '书'],
      awardName: '',
      awardReason: '',
      badgeWord: '人间清醒存档员',
      badge: { name: '人间清醒存档员', rarity: 'SSR', story: '' },
      gift: '小满',
      photoCount: 6,
      seed: 3,
      photos: ['sea', 'hotpot', 'cat', 'concert', 'coffee', 'water']
    },
    {
      id: 'memoir',
      name: '年末回忆录',
      themeId: 'archive',
      templateId: 'memoir',
      title: '谢谢 2026 的自己',
      summary: '日子很普通，但我很认真地在发光。',
      owner: '小红薯',
      date: '2026.12.06',
      keywords: ['成长', '治愈'],
      composeWords: [],
      awardName: '',
      awardReason: '',
      badgeWord: '',
      badge: null,
      gift: '',
      photoCount: 5,
      seed: 43,
      photos: ['letter', 'polaroid', 'seasons', 'coffee', 'cat']
    },
    {
      id: 'award',
      name: '给自己颁个奖',
      themeId: 'award',
      templateId: 'dossier',
      title: '年度奖状',
      summary: '',
      owner: '小红薯',
      date: '2026.12.06',
      keywords: [],
      composeWords: [],
      awardName: '年度最能扛事奖',
      awardReason: '在很多个想放弃的瞬间，还是稳稳扛过来了。',
      badgeWord: '食色性也',
      badge: { name: '食色性也', rarity: 'SR', story: '' },
      gift: '',
      photoCount: 4,
      seed: 11,
      photos: ['hotpot', 'coffee', 'fireworks', 'cat']
    },
    {
      id: 'festive',
      name: '跨年好运签',
      themeId: 'festive',
      templateId: 'dossier',
      title: '2026 跨年存档',
      summary: '愿 2027 红火又闪耀，所念皆如愿。',
      owner: '小红薯',
      date: '2026.12.06',
      keywords: ['热爱', '家人'],
      composeWords: [],
      awardName: '',
      awardReason: '',
      badgeWord: '一往无前',
      badge: { name: '一往无前', rarity: 'SSR', story: '' },
      gift: '',
      photoCount: 6,
      seed: 97,
      photos: ['fireworks', 'lantern', 'concert', 'sea', 'hotpot', 'polaroid']
    },
    {
      id: 'film',
      name: '年度瞬间胶卷',
      themeId: 'film',
      templateId: 'dossier',
      title: '2026 年度瞬间',
      summary: '这一年的每一帧，都值得反复看。',
      owner: '小红薯',
      date: '2026.12.06',
      keywords: [],
      composeWords: [],
      awardName: '',
      awardReason: '',
      badgeWord: '一往无前',
      badge: { name: '一往无前', rarity: 'R', story: '' },
      gift: '',
      photoCount: 6,
      seed: 19,
      photos: ['street', 'sea', 'concert', 'coast', 'oldtown', 'train']
    },
    {
      id: 'archive',
      name: '年度存档袋',
      themeId: 'archive',
      templateId: 'dossier',
      title: '2026 年度存档',
      summary: '这一年，值得被存档。',
      owner: '小红薯',
      date: '2026.12.06',
      keywords: ['成长', '治愈'],
      composeWords: [],
      awardName: '',
      awardReason: '',
      badgeWord: '温故知新',
      badge: { name: '温故知新', rarity: 'SR', story: '' },
      gift: '小满',
      photoCount: 3,
      seed: 27,
      photos: ['polaroid', 'letter', 'lake']
    },
    {
      id: 'card', name: '高光档案卡', themeId: 'archive', templateId: 'card',
      title: '把高光收好', summary: '有些瞬间，值得反复翻看。', owner: '小红薯', date: '2026.12.06',
      keywords: ['突破', '收获'], composeWords: [], awardName: '', awardReason: '',
      badgeWord: '', badge: null, gift: '', photoCount: 2, seed: 34, photos: ['fireworks', 'lake']
    },
    {
      id: 'weekend', name: '周末拼贴', themeId: 'compose', templateId: 'dossier',
      title: '周末由什么构成？', summary: '把喜欢的瞬间，都存进档案袋。', owner: '小红薯', date: '2026.12.06',
      keywords: [], composeWords: ['散步', '咖啡', '野餐', '电影'], awardName: '', awardReason: '',
      badgeWord: '', badge: null, gift: '', photoCount: 4, seed: 51, photos: ['coffee', 'street', 'water', 'cat']
    },
    {
      id: 'journey', name: '旅途胶片', themeId: 'film', templateId: 'dossier',
      title: '在路上的 2026', summary: '愿下一程有新风景，也有继续出发的勇气。', owner: '小红薯', date: '2026.12.06',
      keywords: [], composeWords: [], awardName: '', awardReason: '',
      badgeWord: '', badge: null, gift: '', photoCount: 8, seed: 63, photos: ['lake', 'oldtown', 'coast', 'train', 'sea', 'lantern', 'street', 'seasons']
    },
    {
      id: 'letter', name: '写给 2027', themeId: 'letter', templateId: 'dossier',
      title: '致 2027 的我', summary: '这一年，谢谢你撑住了。', owner: '小红薯', date: '2026.12.06',
      keywords: [], composeWords: [], awardName: '', awardReason: '',
      badgeWord: '', badge: null, gift: '', photoCount: 5, seed: 71, photos: ['letter', 'polaroid', 'lantern', 'coffee', 'lake']
    },
    {
      id: 'calendar', name: '我的 2026 月历', themeId: 'calendar', templateId: 'dossier',
      title: '2026 月历', summary: '十二个月，都被认真过了一遍。', owner: '小红薯', date: '2026.12.06',
      keywords: ['坚持', '治愈'], composeWords: [], awardName: '', awardReason: '',
      badgeWord: '', badge: null, gift: '', photoCount: 9, seed: 83, photos: ['seasons', 'lake', 'coast', 'sea', 'oldtown', 'street', 'fireworks', 'lantern', 'polaroid']
    }
  ];

  /* 模板称号的典故从成语库里取，保证与词条一致 */
  function resolveBadge(sample) {
    if (!sample.badge) return;
    var pool = global.ArchiveIdioms || [];
    for (var i = 0; i < pool.length; i++) {
      if (pool[i].w === sample.badgeWord) {
        sample.badge.story = pool[i].s;
        return;
      }
    }
  }

  SAMPLES.forEach(resolveBadge);

  /* 把模板渲染成缩略图（直接喂原图给 renderScaled，省掉 50+ 个百万像素中间画布） */
  function renderThumb(sample, width) {
    var Templates = global.ArchiveTemplates;
    var ids = sample.photos || [];
    var photos = [];
    for (var i = 0; i < sample.photoCount; i++) {
      var id = ids.length ? ids[i % ids.length] : '';
      var img = loadedImages[id];
      if (img && img.naturalWidth) {
        photos.push({ canvas: img, width: img.naturalWidth, height: img.naturalHeight });
      } else {
        var fb = makeFallbackPhoto(sample.seed + i, 240, 320);
        photos.push({ canvas: fb, width: fb.width, height: fb.height });
      }
    }
    var model = {
      themeId: sample.themeId,
      photos: photos,
      title: sample.title,
      summary: sample.summary,
      owner: sample.owner,
      date: sample.date,
      keywords: sample.keywords,
      composeWords: sample.composeWords,
      awardName: sample.awardName,
      awardReason: sample.awardReason,
      badge: sample.badge,
      gift: sample.gift,
      seed: 2026
    };

    var thumb = document.createElement('canvas');
    thumb.width = width;
    thumb.height = Math.round(width * 4 / 3);
    Templates.renderScaled(thumb, model, sample.templateId, 1080, 1440);
    return thumb;
  }

  /* 在页面上渲染模板条：缩略图延后渲染，避免挡住首屏 */
  function renderStrip(container, onSelect) {
    container.textContent = '';

    SAMPLES.forEach(function (sample, index) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'sample-card';
      card.setAttribute('data-sample', sample.id);
      card.setAttribute('aria-label', '载入模板：' + sample.name);

      var accent = ACCENTS[index % ACCENTS.length];
      card.style.setProperty('--accent-a', accent[0]);
      card.style.setProperty('--accent-b', accent[1]);

      var frame = document.createElement('div');
      frame.className = 'sample-frame';
      card.appendChild(frame);

      var tag = SAMPLE_TAGS[sample.id];
      if (tag) {
        var badge = document.createElement('span');
        badge.className = 'sample-badge';
        badge.textContent = tag;
        frame.appendChild(badge);
      }

      card.addEventListener('click', function () {
        onSelect(sample.id);
      });

      container.appendChild(card);

      setTimeout(function () {
        var thumb = renderThumb(sample, 248);
        thumb.className = 'sample-thumb';
        frame.appendChild(thumb);
      }, 40 + index * 70);
    });

    syncDots(container);
  }

  /* 只重画模板缩略图，不重建卡片：切换黑白模式时用 */
  function refreshThumbs(container) {
    if (!container) return;
    var cards = container.children;

    for (var i = 0; i < cards.length; i++) {
      var sample = SAMPLES[i];
      var frame = cards[i].querySelector('.sample-frame');
      if (!sample || !frame) continue;

      var old = frame.querySelectorAll('.sample-thumb');
      for (var k = 0; k < old.length; k++) {
        frame.removeChild(old[k]);
      }

      var thumb = renderThumb(sample, 248);
      thumb.className = 'sample-thumb';
      frame.appendChild(thumb);
    }
  }

  /* 圆点指示当前看到第几张模板 */
  function syncDots(container) {
    var dots = document.getElementById('sample-dots');
    if (!dots) return;

    dots.textContent = '';
    SAMPLES.forEach(function () {
      var dot = document.createElement('span');
      dot.className = 'sample-dot';
      dots.appendChild(dot);
    });

    function update() {
      var cards = container.children;
      var base = container.getBoundingClientRect().left;
      var atEnd = container.scrollLeft >= container.scrollWidth - container.clientWidth - 1;
      var index = 0;
      var best = Infinity;
      for (var i = 0; i < cards.length; i++) {
        var distance = Math.abs(cards[i].getBoundingClientRect().left - base);
        if (distance < best) {
          best = distance;
          index = i;
        }
      }
      if (atEnd) index = cards.length - 1;
      for (var j = 0; j < dots.children.length; j++) {
        dots.children[j].classList.toggle('is-active', j === index);
      }
    }

    if (!container.dataset.dotsBound) {
      container.addEventListener('scroll', update);
      window.addEventListener('resize', update);
      container.dataset.dotsBound = 'true';
    }
    update();
  }

  global.ArchiveSamples = {
    list: SAMPLES,
    library: PHOTO_LIBRARY,
    loadLibrary: loadLibrary,
    makePhoto: makeFallbackPhoto,
    buildPhotos: buildPhotos,
    buildPhotosFor: buildPhotosFor,
    getPreviewPhotos: getPreviewPhotos,
    renderThumb: renderThumb,
    renderStrip: renderStrip,
    refreshThumbs: refreshThumbs,
    syncDots: syncDots
  };
})(window);
