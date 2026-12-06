/*
 * 纸纹颗粒：用小尺寸 Canvas 现场生成噪点，转成 data URI 铺在整页上。
 * 不引入任何外部图片资源，噪点只在本机内存里生成一次。
 */
(function (global) {
  'use strict';

  var SIZE = 72;

  function buildNoiseDataUrl() {
    var canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;

    var ctx = canvas.getContext('2d');
    if (!ctx) return '';

    var image = ctx.createImageData(SIZE, SIZE);
    var data = image.data;
    var seed = 20261205;

    for (var i = 0; i < data.length; i += 4) {
      /* 线性同余伪随机，保证每次生成的纹路一致 */
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      var value = (seed >> 16) & 0xff;
      var dark = value < 128;
      data[i] = dark ? 60 : 255;
      data[i + 1] = dark ? 44 : 250;
      data[i + 2] = dark ? 28 : 240;
      data[i + 3] = dark ? 16 : 10;
    }

    ctx.putImageData(image, 0, 0);
    try {
      return canvas.toDataURL('image/png');
    } catch (err) {
      console.warn('[grain] 生成纸纹失败', err);
      return '';
    }
  }

  function init() {
    var layer = document.getElementById('grain-layer');
    if (!layer) return;
    var url = buildNoiseDataUrl();
    if (!url) return;
    layer.style.backgroundImage = 'url(' + url + ')';
  }

  global.ArchiveGrain = {
    init: init
  };
})(window);
