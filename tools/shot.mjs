// tools/shot.mjs
//
// 开发自测（产物不进 zip）：起本地静态服务 → 无头 Chrome 走完整链路 → 导出海报 PNG 与页面截图。
// 覆盖：选图 / 排序 / 删除 / 文字 / 三套版式 / 保存相册 / 带话题发笔记 / 低版本降级 / 无桥接环境。
//
// 依赖（仅开发侧）：puppeteer-core + 本机 Chrome/Edge。
//   PUPPETEER_CORE=/path/to/puppeteer-core  CHROME_PATH=/path/to/chrome  可覆盖默认值。
//
// 用法：node tools/shot.mjs

import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SHOTS = join(ROOT, 'shots');
const PORT = 8137;
const PAGE_URL = `http://127.0.0.1:${PORT}/index.html`;

const EXPECTED_TAGS = '6b09503e000000002200f665,6b0cf892000000002200cea6';
const MOCK_FILE_PATH = 'xhsfile://tmp/mock-poster.jpg';

const results = [];
function expect(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` → ${detail}` : ''}`);
}

function loadPuppeteer() {
  const candidates = [
    process.env.PUPPETEER_CORE,
    'D:/小红书/vibecomos/node_modules/puppeteer-core',
    'puppeteer-core'
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (err) {
      // 继续尝试下一个候选路径
    }
  }
  return null;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ].filter(Boolean);
  return candidates.find((path) => existsSync(path)) || null;
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(HERE, 'serve.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let settled = false;
    child.stdout.on('data', (chunk) => {
      if (!settled && String(chunk).includes('ready')) {
        settled = true;
        resolve(child);
      }
    });
    child.stderr.on('data', (chunk) => console.error('[serve]', String(chunk).trim()));
    child.on('exit', (code) => {
      if (!settled) reject(new Error(`静态服务退出（code ${code}）`));
    });
  });
}

function mockBridgeSource(buildVersion, rejectTags, seedStorage) {
  return `
    window.__bridgeLog = [];
    window.__mockStorage = ${JSON.stringify(seedStorage || {})};
    (function () {
      var log = function (name, payload) { window.__bridgeLog.push({ name: name, payload: payload }); };
      var ok = function (extra) { return Object.assign({ errMsg: 'ok' }, extra || {}); };
      window.xhs = {
        launchOptions: { miniToolEnv: { buildVersion: ${buildVersion} } },
        miniTool: {
          getLaunchOptions: function () {
            log('getLaunchOptions', null);
            return Promise.resolve({ miniToolEnv: { buildVersion: ${buildVersion} } });
          },
          getStorage: function (options) {
            log('getStorage', { key: options.key });
            var data = window.__mockStorage[options.key];
            return Promise.resolve({ errMsg: 'getStorage:ok', data: typeof data === 'string' ? data : '' });
          },
          setStorage: function (options) {
            log('setStorage', { key: options.key, data: options.data });
            window.__mockStorage[options.key] = options.data;
            return Promise.resolve({ errMsg: 'setStorage:ok' });
          },
          getWindowInfo: function () {
            log('getWindowInfo', null);
            return Promise.resolve({
              pixelRatio: 3, windowWidth: 390, windowHeight: 844,
              safeArea: { left: 0, top: 47, right: 390, bottom: 844, width: 390, height: 797 },
              gestureArea: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
              menuButtons: {
                capsule: { left: 300, top: 51, right: 380, bottom: 87, width: 80, height: 36 },
                back: null, me: null, share: null
              }
            });
          },
          writeTempFile: function (options) {
            log('writeTempFile', { length: String(options.data || '').length, head: String(options.data || '').slice(0, 32) });
            return Promise.resolve({ errMsg: 'writeTempFile:ok', filePath: '${MOCK_FILE_PATH}' });
          },
          saveImageToPhotosAlbum: function (options) { log('saveImageToPhotosAlbum', options); return Promise.resolve(ok()); },
          postNote: function (options) {
            log('postNote', options);
            if (${rejectTags ? 'true' : 'false'} && options.tags) {
              return Promise.reject({ errMsg: 'postNote:fail invalid param tags' });
            }
            return Promise.resolve(ok());
          },
          vibrateShort: function (options) { log('vibrateShort', options); return Promise.resolve(ok()); }
        }
      };
    })();
  `;
}

async function openPage(browser, mockBuildVersion, rejectTags, seedStorage) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  // 自测里会触发 <input type="file">，直接取消系统选择器，避免挂起
  page.on('filechooser', (chooser) => {
    if (typeof chooser.cancel === 'function') chooser.cancel().catch(() => {});
  });

  const source = mockBuildVersion === null
    ? 'window.__bridgeLog = [];'
    : mockBridgeSource(mockBuildVersion, rejectTags === true, seedStorage);
  await page.evaluateOnNewDocument(source);
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#poster');
  return { page, errors };
}

function uploadSamples(page, count, startIndex) {
  return page.evaluate(async (total, offset) => {
    const dataTransfer = new DataTransfer();
    for (let i = 0; i < total; i += 1) {
      const index = offset + i;
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1200;
      const context = canvas.getContext('2d');
      context.fillStyle = `hsl(${(index * 40) % 360}, 62%, 52%)`;
      context.fillRect(0, 0, 900, 1200);
      context.fillStyle = 'rgba(255,255,255,0.92)';
      context.font = 'bold 320px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(index + 1), 450, 600);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      dataTransfer.items.add(new File([blob], `sample-${index + 1}.jpg`, { type: 'image/jpeg' }));
    }
    const input = document.getElementById('file');
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, count, startIndex);
}

function waitForThumbCount(page, count) {
  return page.waitForFunction(
    (expected) => document.querySelectorAll('#thumbs .thumb').length === expected,
    { timeout: 20000 },
    count
  );
}

function settle(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* 等入场动效播完（结构变化会触发 520ms 的照片入场 + 落章动效） */
function waitForMotionEnd(page) {
  return page
    .waitForFunction(() => !window.ArchiveMotion.isAnimating(), { timeout: 8000 })
    .catch(() => {});
}

/* 页面顶部有吸顶海报：先把元素滚到可点击的位置再点，避免点到海报上 */
async function clickSafe(page, selector) {
  /* 目标在未选中的 Tab 或折起来的面板里：先切到对应 Tab / 展开面板，否则点不到 */
  await page.evaluate((target) => {
    const element = document.querySelector(target);
    if (!element) return;
    const tabbed = element.closest('.panel[data-tab].is-tab-hidden');
    if (tabbed) {
      const tabId = tabbed.getAttribute('data-tab');
      const tabBtn = document.querySelector('#studio-tabs .studio-tab[data-tab="' + tabId + '"]');
      if (tabBtn) tabBtn.click();
    }
    const moded = element.closest('.panel[data-style-panel].is-mode-hidden');
    if (moded) {
      const modeId = moded.getAttribute('data-style-panel');
      const modeBtn = document.querySelector('#style-mode-switch .style-mode-btn[data-style-mode="' + modeId + '"]');
      if (modeBtn) modeBtn.click();
    }
    if (element.closest('.panel-fold')) return;
    const panel = element.closest('.panel.is-collapsed');
    if (panel) {
      const toggle = panel.querySelector('.panel-fold');
      if (toggle) toggle.click();
    }
    element.scrollIntoView({ block: 'center' });
  }, selector);
  await settle(150);

  /* 元素被吸顶海报盖住时，滚到海报下方再点 */
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const covered = await page.evaluate((target) => {
      const element = document.querySelector(target);
      if (!element) return false;
      const stage = document.querySelector('.stage');

      /* 元素本身就在吸顶海报里（放大、调整条）：只要让海报吸顶，往外挪反而会被底部栏盖住 */
      if (stage && !stage.hidden && stage.contains(element)) {
        window.scrollTo(0, document.body.scrollHeight);
        return false;
      }

      const rect = element.getBoundingClientRect();
      const actions = document.getElementById('actions');
      const stickyBar = document.getElementById('workbench-sticky') || stage;
      const stageBottom = stickyBar && !stickyBar.hidden ? stickyBar.getBoundingClientRect().bottom : 0;
      const barTop = actions && !actions.hidden ? actions.getBoundingClientRect().top : window.innerHeight;
      const safeTop = stageBottom + 20;
      const safeBottom = Math.min(window.innerHeight - 24, barTop - 12);

      if (rect.height > safeBottom - safeTop) {
        /* 元素比可用区域还高，退回滚到视口顶部（只能放弃命中测试） */
        window.scrollBy(0, rect.top - safeTop);
        return true;
      }
      if (rect.top < safeTop || rect.bottom > safeBottom) {
        window.scrollBy(0, rect.top - safeTop);
        return true;
      }
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (hit === element || element.contains(hit)) return false;
      window.scrollBy(0, rect.top - safeTop);
      return true;
    }, selector);
    if (!covered) break;
    await settle(120);
  }

  await page.click(selector);
}

async function completeAllTabs(page) {
  for (const tab of ['style', 'text', 'decor']) {
    const done = await page.evaluate(() => window.ArchiveApp && window.ArchiveApp.allStepsDone());
    if (done) break;
    await page.evaluate((t) => {
      const btn = document.querySelector(`#studio-tabs .studio-tab[data-tab="${t}"]`);
      if (btn) btn.click();
    }, tab);
    await settle(120);
  }
}

async function generatePoster(page) {
  await completeAllTabs(page);
  await page.click('#btn-generate');
  await page.waitForSelector('#result-actions', { visible: true });
}

async function dumpPoster(page, name) {
  const dataUrl = await page.evaluate(() => document.getElementById('poster').toDataURL('image/png'));
  writeFileSync(join(SHOTS, name), Buffer.from(dataUrl.split(',')[1], 'base64'));
}

async function shotPage(page, name) {
  await page.screenshot({ path: join(SHOTS, name) });
}

function thumbOrder(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('#thumbs .thumb-img'))
    .map((img) => img.src));
}

function bridgeLog(page) {
  return page.evaluate(() => window.__bridgeLog || []);
}

/* 直接赋值并派发 input 事件（与真实输入等价，且不受移动端模拟下全选行为影响） */
function setInput(page, selector, value) {
  return page.evaluate((target, text) => {
    const input = document.querySelector(target);
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, selector, value);
}

async function dumpAllTemplates(page, suffix) {
  for (const templateId of ['dossier', 'card', 'memoir']) {
    await clickSafe(page, `#style-chips .chip[data-option="archive:${templateId}"]`);
    await settle(200);
    await waitForMotionEnd(page);
    await settle(120);
    await dumpPoster(page, `poster-${templateId}-${suffix}.png`);
  }
  await clickSafe(page, '#style-chips .chip[data-option="archive:dossier"]');
  await settle(200);
  await waitForMotionEnd(page);
}

/* ---------- 场景 1：完整链路（客户端 9.56） ---------- */

async function scenarioFullFlow(browser) {
  console.log('\n--- 场景 1：完整链路（模拟客户端 9.56） ---');
  const { page, errors } = await openPage(browser, 9560001);

  await settle(400);
  await shotPage(page, '01-empty.png');
  const emptyOrder = await thumbOrder(page);
  expect('初始无照片时按钮禁用',
    await page.evaluate(() => document.getElementById('btn-post').disabled && document.getElementById('btn-save').disabled),
    '发笔记 / 保存相册应不可点');

  await uploadSamples(page, 9, 0);
  await waitForThumbCount(page, 9);
  await waitForMotionEnd(page);
  await settle(150);
  await dumpPoster(page, 'poster-compose-9.png');
  await shotPage(page, '02-nine-photos.png');
  expect('9 张照片入库', emptyOrder.length === 0 && (await thumbOrder(page)).length === 9, '9 / 9');

  const before = await thumbOrder(page);
  await clickSafe(page, '#thumbs .thumb:nth-child(1) .thumb-btn-right');
  await settle(250);
  const after = await thumbOrder(page);
  expect('右移调整顺序', after[0] === before[1] && after[1] === before[0], `首两张已交换`);

  await clickSafe(page, '#thumbs .thumb:nth-child(9) .thumb-btn-remove');
  await waitForThumbCount(page, 8);
  await settle(250);
  expect('删除单张', (await thumbOrder(page)).length === 8, '8 / 9');

  await uploadSamples(page, 1, 20);
  await waitForThumbCount(page, 9);
  await waitForMotionEnd(page);
  await settle(150);

  const posterBefore = await page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.5));
  await setInput(page, '#in-owner', '阿薯');
  await settle(300);
  const posterAfter = await page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.5));
  expect('修改文字后海报实时重绘', posterBefore !== posterAfter, '画布内容已变化');

  await dumpAllTemplates(page, '9');

  await generatePoster(page);
  await clickSafe(page, '#btn-save');
  await page.waitForFunction(() => window.__bridgeLog.some((e) => e.name === 'saveImageToPhotosAlbum'), { timeout: 10000 });
  const saveEntry = (await bridgeLog(page)).find((e) => e.name === 'saveImageToPhotosAlbum');
  expect('保存相册走 writeTempFile 换 filePath',
    saveEntry && saveEntry.payload.filePath === MOCK_FILE_PATH,
    saveEntry ? saveEntry.payload.filePath : 'missing');

  await clickSafe(page, '#btn-post');
  await page.waitForFunction(() => window.__bridgeLog.some((e) => e.name === 'postNote'), { timeout: 10000 });
  const postEntry = (await bridgeLog(page)).find((e) => e.name === 'postNote');
  const options = postEntry ? postEntry.payload : {};

  expect('postNote.tags = 主话题 + #我的2026存档', options.tags === EXPECTED_TAGS, options.tags);
  expect('postNote.title ≤ 20 字', Array.from(options.title || '').length <= 20, options.title);
  expect('postNote.content ≤ 1000 字', Array.from(options.content || '').length <= 1000,
    String(options.content || '').replace(/\n/g, ' / '));
  expect('postNote 带 1 张图文（filePath）',
    !!options.mediaInfo && options.mediaInfo.image_resources.length === 1 &&
    options.mediaInfo.image_resources[0].url === MOCK_FILE_PATH,
    options.mediaInfo ? options.mediaInfo.image_resources[0].url : 'missing');
  expect('postNote.pageType = photo_publish', options.pageType === 'photo_publish', options.pageType);
  expect('postNote 未传文档未声明字段',
    JSON.stringify(Object.keys(options).sort()) === JSON.stringify(['content', 'mediaInfo', 'pageType', 'tags', 'title']),
    Object.keys(options).join(', '));

  const log = await bridgeLog(page);
  expect('点击触发振动反馈', log.some((e) => e.name === 'vibrateShort'), `vibrateShort × ${log.filter((e) => e.name === 'vibrateShort').length}`);
  expect('读取窗口信息做胶囊避让',
    log.some((e) => e.name === 'getWindowInfo') &&
    await page.evaluate(() => document.documentElement.style.getPropertyValue('--content-top') === '95px'),
    await page.evaluate(() => document.documentElement.style.getPropertyValue('--content-top')));

  expect('全程无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 2：少量照片版式 ---------- */

async function scenarioLayouts(browser) {
  console.log('\n--- 场景 2：1 / 4 张照片的版式 ---');
  for (const count of [1, 4]) {
    const { page, errors } = await openPage(browser, 9560001);
    await uploadSamples(page, count, 0);
    await waitForThumbCount(page, count);
    await waitForMotionEnd(page);
    await settle(150);
    await dumpAllTemplates(page, String(count));
    expect(`${count} 张照片渲染无报错`, errors.length === 0, errors.join(' | ') || 'none');
    await page.close();
  }
}

/* ---------- 场景 3：低版本客户端降级 ---------- */

async function scenarioLowVersion(browser) {
  console.log('\n--- 场景 3：客户端 9.42 降级 ---');
  const { page, errors } = await openPage(browser, 9420001);

  await uploadSamples(page, 2, 0);
  await waitForThumbCount(page, 2);
  await settle(300);
  await generatePoster(page);
  await clickSafe(page, '#btn-post');
  await page.waitForFunction(() => window.__bridgeLog.some((e) => e.name === 'postNote'), { timeout: 10000 });

  const log = await bridgeLog(page);
  const options = (log.find((e) => e.name === 'postNote') || {}).payload || {};

  expect('低版本不传 pageType（9.43+ 才支持）', options.pageType === undefined, String(options.pageType));
  expect('低版本不调用 getWindowInfo（9.49+）', !log.some((e) => e.name === 'getWindowInfo'), '未调用');
  expect('低版本不调用 vibrateShort（9.50+）', !log.some((e) => e.name === 'vibrateShort'), '未调用');
  expect('低版本仍可发笔记并带话题', options.tags === EXPECTED_TAGS, options.tags);
  expect('低版本无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 4：未注入桥接（普通浏览器） ---------- */

async function scenarioNoBridge(browser) {
  console.log('\n--- 场景 4：未注入 window.xhs ---');
  const { page, errors } = await openPage(browser, null);

  await uploadSamples(page, 2, 0);
  await waitForThumbCount(page, 2);
  await settle(300);
  await generatePoster(page);
  await clickSafe(page, '#btn-post');
  await settle(500);

  const toastText = await page.evaluate(() => document.getElementById('toast').textContent);
  expect('无桥接时提示而不是报错', /未注入/.test(toastText), toastText);
  expect('无桥接时无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 5：客户端拒收 tags 字段 ---------- */

async function scenarioTagsRejected(browser) {
  console.log('\n--- 场景 5：客户端拒收 tags 字段 ---');
  const { page, errors } = await openPage(browser, 9560001, true);

  await uploadSamples(page, 2, 0);
  await waitForThumbCount(page, 2);
  await settle(300);
  await generatePoster(page);
  await clickSafe(page, '#btn-post');
  await page.waitForFunction(
    () => window.__bridgeLog.filter((e) => e.name === 'postNote').length >= 2,
    { timeout: 10000 }
  );

  const posts = (await bridgeLog(page)).filter((e) => e.name === 'postNote');
  const toastText = await page.evaluate(() => document.getElementById('toast').textContent);

  expect('tags 被拒后自动去掉 tags 重试',
    posts.length === 2 && posts[0].payload.tags === EXPECTED_TAGS && posts[1].payload.tags === undefined,
    `第 1 次带 tags，第 2 次不带`);
  expect('重试仍带图文与正文话题',
    !!posts[1] && posts[1].payload.mediaInfo.image_resources.length === 1 &&
    /#年度存档小工具大赏/.test(posts[1].payload.content),
    posts[1] ? posts[1].payload.mediaInfo.image_resources[0].url : 'missing');
  expect('提示用户手动补话题', /手动添加/.test(toastText), toastText);
  expect('兜底路径无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 6：满长度文案 ---------- */

async function scenarioLongText(browser) {
  console.log('\n--- 场景 6：标题 / 一句话满长度 ---');
  const { page, errors } = await openPage(browser, 9560001);

  await uploadSamples(page, 4, 0);
  await waitForThumbCount(page, 4);
  await waitForMotionEnd(page);
  await settle(150);

  await setInput(page, '#in-title', '我的二零二六年度存档');
  await setInput(page, '#in-summary', '这一年走过很多路也遇见很多人，把喜欢的瞬间都存进档案袋里，明年继续。');
  await setInput(page, '#in-owner', '一只爱拍照的薯');
  await settle(400);

  await dumpAllTemplates(page, 'longtext');
  expect('满长度文案渲染无报错', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 7：年度关键词 + 换一句 ---------- */

async function scenarioKeywords(browser) {
  console.log('\n--- 场景 7：年度关键词 + 换一句 ---');
  const { page, errors } = await openPage(browser, 9560001);

  await clickSafe(page, '#style-chips .chip[data-option="archive:dossier"]');
  await uploadSamples(page, 4, 0);
  await waitForThumbCount(page, 4);
  await waitForMotionEnd(page);
  await settle(150);

  const total = await page.evaluate(() => document.querySelectorAll('#keywords .chip').length);
  expect('关键词池已渲染', total >= 3, `${total} 个`);

  await clickSafe(page, '#keywords .chip:nth-child(1)');
  await clickSafe(page, '#keywords .chip:nth-child(3)');
  await clickSafe(page, '#keywords .chip:nth-child(5)');
  await settle(300);

  const picked = await page.evaluate(() => ({
    active: document.querySelectorAll('#keywords .chip.is-active').length,
    disabled: document.querySelectorAll('#keywords .chip[disabled]').length,
    total: document.querySelectorAll('#keywords .chip').length,
    count: document.getElementById('keyword-count').textContent
  }));
  expect('最多选 3 个，其余禁用',
    picked.active === 3 && picked.disabled === picked.total - 3 && picked.count === '3 / 3',
    `已选 ${picked.active} / 禁用 ${picked.disabled} / 计数 ${picked.count}`);

  expect('语气用圆钮，点一下直接换上文案', await page.evaluate(() => {
    const tones = Array.from(document.querySelectorAll('#copy-tones .tone-dot'));
    return tones.length >= 3 &&
      tones.every((tone) => tone.getAttribute('role') === 'radio' && tone.textContent.length > 0) &&
      !document.getElementById('copy-style') &&
      document.querySelectorAll('#panel-text select').length === 0;
  }), '没有下拉框，只有圆钮');

  await clickSafe(page, '#copy-tones .tone-dot[data-tone="countdown"]');
  const copyAfter = await page.$eval('#in-title', (input) => input.value);
  const copySummary = await page.$eval('#in-summary', (input) => input.value);
  expect('点一个圆钮就换上标题和一句话',
    await page.evaluate(() => {
      const style = window.ArchiveConfig.copyStyles.find((item) => item.id === 'countdown');
      return style.titles.includes(document.getElementById('in-title').value) &&
        style.summaries.includes(document.getElementById('in-summary').value);
    }),
    `${copyAfter} / ${copySummary}`);

  for (const toneId of ['year', 'warm', 'hope', 'healing', 'warm', 'warm']) {
    const summaryBefore = await page.$eval('#in-summary', (input) => input.value);
    await clickSafe(page, `#copy-tones .tone-dot[data-tone="${toneId}"]`);
    expect(`点圆钮换文案（${toneId}）`, summaryBefore !== await page.$eval('#in-summary', (input) => input.value) &&
      await page.evaluate((id) => {
        const summary = document.getElementById('in-summary').value;
        const style = window.ArchiveConfig.copyStyles.find((item) => item.id === id);
        return style.summaries.includes(summary) &&
          document.querySelector('#copy-tones .tone-dot.is-active').dataset.tone === id;
      }, toneId));
  }
  const chosenSummary = await page.$eval('#in-summary', (input) => input.value);
  await clickSafe(page, '#style-chips .chip[data-option=film]');
  expect('切换玩法保留用户选中的文案', await page.$eval('#in-summary', (input) => input.value) === chosenSummary);
  await clickSafe(page, '#style-chips .chip[data-option="archive:dossier"]');

  await clickSafe(page, '#keywords .chip:nth-child(1)');
  await settle(200);
  const afterToggle = await page.evaluate(() => document.querySelectorAll('#keywords .chip.is-active').length);
  expect('再次点击可取消选择', afterToggle === 2, `${afterToggle} 个`);

  await clickSafe(page, '#keywords .chip:nth-child(1)');
  await settle(300);
  await dumpAllTemplates(page, 'keywords');
  expect('关键词海报渲染无报错', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 8：照片贴合调整 ---------- */

async function scenarioAdjust(browser) {
  console.log('\n--- 场景 8：照片贴合调整 ---');
  const { page, errors } = await openPage(browser, 9560001);

  await uploadSamples(page, 4, 0);
  await waitForThumbCount(page, 4);
  await waitForMotionEnd(page);
  await settle(150);

  const readPhoto = () => page.evaluate(() => {
    const photo = window.ArchivePhotos.list()[0];
    return { id: photo.id, fit: photo.fit, zoom: photo.zoom, focusX: photo.focusX, focusY: photo.focusY, width: photo.width };
  });
  const posterHash = () => page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.4).length);

  await clickSafe(page, '#thumbs .thumb:nth-child(1) .thumb-img');
  await settle(300);
  const adjustVisible = await page.evaluate(() => ({
    bar: !document.getElementById('adjust').hidden,
    highlight: !document.getElementById('cell-highlight').hidden,
    stage: document.querySelector('.stage').classList.contains('is-adjusting'),
    title: document.getElementById('adjust-title').textContent
  }));
  expect('点击缩略图进入调整态',
    adjustVisible.bar && adjustVisible.highlight && adjustVisible.stage,
    adjustVisible.title);
  await shotPage(page, '04-adjust-mode.png');

  const before = await posterHash();
  const box = await page.evaluate(() => {
    const rect = document.getElementById('cell-highlight').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 20, { steps: 6 });
  await page.mouse.up();
  await settle(300);

  const afterDrag = await readPhoto();
  expect('海报上拖动改变裁切位置',
    typeof afterDrag.focusX === 'number' && typeof afterDrag.focusY === 'number' &&
    (afterDrag.focusX !== 0.5 || afterDrag.focusY !== 0.5) && (await posterHash()) !== before,
    `focusX=${afterDrag.focusX.toFixed(2)} focusY=${afterDrag.focusY.toFixed(2)}`);

  await page.evaluate(() => {
    const slider = document.getElementById('in-zoom');
    slider.value = '1.6';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(300);
  const afterZoom = await readPhoto();
  const zoomText = await page.evaluate(() => document.getElementById('zoom-value').textContent);
  expect('滑杆缩放生效', Math.abs(afterZoom.zoom - 1.6) < 0.01 && zoomText === '1.6×', `${afterZoom.zoom} / ${zoomText}`);

  await clickSafe(page, '#btn-fit');
  await settle(300);
  const afterFit = await readPhoto();
  const fitLabel = await page.evaluate(() => document.getElementById('btn-fit').textContent);
  expect('完整显示开关生效', afterFit.fit === 'contain' && fitLabel === '铺满裁切', `${afterFit.fit} / ${fitLabel}`);
  await dumpPoster(page, 'poster-dossier-contain.png');

  const oldThumb = await page.evaluate(() => document.querySelector('#thumbs .thumb-img').src);
  await clickSafe(page, '#btn-replace');
  await uploadSamples(page, 1, 30);
  await waitForThumbCount(page, 4);
  await settle(400);
  const afterReplace = await readPhoto();
  const newThumb = await page.evaluate(() => document.querySelector('#thumbs .thumb-img').src);
  expect('替换单张保留位置与 id',
    afterReplace.id === afterDrag.id && newThumb !== oldThumb,
    'id 不变，缩略图已更新');

  await clickSafe(page, '#btn-reset');
  await settle(300);
  const afterReset = await readPhoto();
  expect('重置恢复默认贴合',
    afterReset.fit === 'cover' && afterReset.zoom === 1 && afterReset.focusX === null && afterReset.focusY === null,
    JSON.stringify({ fit: afterReset.fit, zoom: afterReset.zoom, focusX: afterReset.focusX }));

  await clickSafe(page, '#btn-done');
  await settle(250);
  const afterDone = await page.evaluate(() => ({
    bar: !document.getElementById('adjust').hidden,
    highlight: !document.getElementById('cell-highlight').hidden
  }));
  expect('完成后退回调整态', !afterDone.bar && !afterDone.highlight, JSON.stringify(afterDone));

  await dumpAllTemplates(page, 'adjusted');
  expect('调整链路无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 9：预览 / 底部按钮 / 编辑态 ---------- */

async function scenarioUiStates(browser) {
  console.log('\n--- 场景 9：预览、底部按钮与编辑态 ---');
  const { page, errors } = await openPage(browser, 9560001);
  await settle(300);

  const emptyState = await page.evaluate(() => ({
    generateDisabled: document.getElementById('btn-generate').disabled,
    stepNextVisible: !!document.getElementById('btn-step-next').offsetParent,
    addVisible: !!document.getElementById('btn-add').offsetParent,
    noShareUi: !document.getElementById('panel-share') && !document.getElementById('btn-share') && !document.getElementById('share-modal')
  }));
  expect('无照片时总生成按钮禁用、无分享码入口且照片页只保留选图',
    emptyState.generateDisabled && emptyState.stepNextVisible && emptyState.addVisible && emptyState.noShareUi,
    JSON.stringify(emptyState));

  await uploadSamples(page, 2, 0);
  await waitForThumbCount(page, 2);
  await settle(300);
  const step1State = await page.evaluate(() => ({
    generateDisabled: document.getElementById('btn-generate').disabled,
    stageHiddenOnPhotos: document.querySelector('.stage').hidden,
    progress: window.ArchiveApp.getProgress(),
    postVisible: !!document.getElementById('btn-post').offsetParent
  }));
  expect('第 1 页选图后仅展示图片不生成预览，总按钮仍保持禁用',
    step1State.generateDisabled && step1State.stageHiddenOnPhotos && step1State.progress === 1 && !step1State.postVisible,
    JSON.stringify(step1State));

  await clickSafe(page, '#btn-step-next');
  await settle(150);
  const step2State = await page.evaluate(() => ({
    disabled: document.getElementById('btn-generate').disabled,
    stageShownOnStyle: !document.querySelector('.stage').hidden,
    tab: window.ArchiveApp.getTab()
  }));
  const step2Disabled = step2State.disabled;
  expect('点下一步进入第 2 页「风格」后展开实时海报预览',
    step2State.tab === 'style' && step2State.stageShownOnStyle,
    JSON.stringify(step2State));
  await clickSafe(page, '#btn-step-next');
  await settle(150);
  const step3Disabled = await page.$eval('#btn-generate', (b) => b.disabled);
  await clickSafe(page, '#btn-step-next');
  await settle(150);
  const step4State = await page.evaluate(() => ({
    generateDisabled: document.getElementById('btn-generate').disabled,
    stepNextHidden: document.getElementById('btn-step-next').hidden,
    progress: window.ArchiveApp.getProgress()
  }));
  expect('走完 4 页前总按钮始终禁用，完成第 4 页后立刻激活',
    step2Disabled && step3Disabled && !step4State.generateDisabled && step4State.stepNextHidden && step4State.progress === 4,
    JSON.stringify({ step2Disabled, step3Disabled, ...step4State }));

  await clickSafe(page, '#btn-zoom');
  await settle(300);
  const zoomState = await page.evaluate(() => ({
    open: !document.getElementById('zoom-modal').hidden,
    src: document.getElementById('zoom-img').getAttribute('src') || ''
  }));
  expect('放大预览弹出大图', zoomState.open && zoomState.src.indexOf('data:image/jpeg') === 0, zoomState.src.slice(0, 22));
  await clickSafe(page, '#btn-zoom-close');
  await settle(200);
  expect('关闭预览', await page.evaluate(() => document.getElementById('zoom-modal').hidden), '已隐藏');

  await generatePoster(page);
  expect('生成后显示海报、保存和发布操作', await page.evaluate(() => (
    document.getElementById('zoom-img').src.indexOf('data:image/jpeg') === 0 &&
    !!document.getElementById('btn-save').offsetParent && !!document.getElementById('btn-post').offsetParent
  )));
  await page.keyboard.press('Escape');

  await clickSafe(page, '#studio-tabs .studio-tab[data-tab="text"]');
  await settle(150);
  await page.focus('#in-title');
  await settle(200);
  const editingOn = await page.evaluate(() => document.body.classList.contains('is-editing'));
  await page.evaluate(() => document.activeElement.blur());
  await settle(200);
  const editingOff = await page.evaluate(() => document.body.classList.contains('is-editing'));
  expect('输入时收起底部栏、失焦后恢复', editingOn && !editingOff, `${editingOn} → ${editingOff}`);

  await page.evaluate(() => window.scrollTo(0, 600));
  await settle(300);
  const stickyTop = await page.evaluate(() => document.getElementById('workbench-sticky').getBoundingClientRect().top);
  expect('工作台与海报吸顶跟随滚动', stickyTop >= 0 && stickyTop <= 140, `top=${Math.round(stickyTop)}`);

  await shotPage(page, '03-scrolled-sticky.png');
  expect('界面状态无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 10：入场动效与导出保护 ---------- */

async function scenarioMotion(browser) {
  console.log('\n--- 场景 10：入场动效与导出保护 ---');
  const { page, errors } = await openPage(browser, 9560001);

  await uploadSamples(page, 6, 0);
  await settle(90);
  const animating = await page.evaluate(() => window.ArchiveMotion.isAnimating());
  expect('加图后播放入场动效', animating, 'isAnimating = true');

  // 动效播放中途导出：必须先跳到最终帧
  await generatePoster(page);
  await clickSafe(page, '#btn-save');
  await page.waitForFunction(() => window.__bridgeLog.some((e) => e.name === 'saveImageToPhotosAlbum'), { timeout: 10000 });
  const exported = (await bridgeLog(page)).find((e) => e.name === 'writeTempFile');

  await waitForMotionEnd(page);
  await settle(150);
  const settled = await page.evaluate(() => {
    const poster = document.getElementById('poster');
    const enhanced = window.ArchiveEnhance.enhance(poster);
    const probe = document.createElement('canvas');
    probe.width = 48;
    probe.height = 48;
    const pctx = probe.getContext('2d');
    pctx.fillStyle = '#506070';
    pctx.fillRect(0, 0, 48, 48);
    pctx.fillStyle = '#c89060';
    pctx.fillRect(12, 12, 24, 24);
    const sharpProbe = window.ArchiveEnhance.enhancePhoto(probe);
    return {
      animating: window.ArchiveMotion.isAnimating(),
      length: enhanced.toDataURL('image/jpeg', 0.92).length,
      probeChanged: probe.toDataURL('image/png') !== sharpProbe.toDataURL('image/png'),
      snapshot: poster.toDataURL('image/jpeg', 0.6)
    };
  });

  expect('动效结束后停在最终帧', settled.animating === false, 'isAnimating = false');
  expect('导出用的是最终帧而非中途画面',
    !!exported && exported.payload.length === settled.length,
    `导出 ${exported ? exported.payload.length : '?'} 字节 / 最终帧 ${settled.length} 字节`);
  expect('单张照片入库前置对比度 + 锐化增强（导出零文字白边）', settled.probeChanged,
    settled.probeChanged ? 'enhancePhoto 已生效' : '未变化');

  // 最终帧必须与「即时重绘」的结果完全一致（动效不能改变成品）
  const currentTitle = await page.evaluate(() => document.getElementById('in-title').value);
  await setInput(page, '#in-title', currentTitle);
  await settle(250);
  const rerendered = await page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.6));
  expect('最终帧与即时重绘一致', rerendered === settled.snapshot, '两次渲染逐字节相同');

  expect('动效链路无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 11：玩法（主题 / 构成词 / 奖项 / 抽签 / 称号） ---------- */

async function scenarioPlay(browser) {
  console.log('\n--- 场景 11：玩法与抽签 ---');
  const { page, errors } = await openPage(browser, 9560001);

  const initial = await page.evaluate(() => ({
    theme: document.querySelector('#style-chips .chip.is-active').dataset.option,
    composeVisible: !document.getElementById('panel-compose').hidden,
    awardVisible: !document.getElementById('panel-award').hidden,
    title: document.getElementById('in-title').value
  }));
  expect('默认主题为「我由什么构成」（无图时先隐藏空构成词面板）',
    initial.theme === 'compose' && !initial.composeVisible && !initial.awardVisible,
    `主题 ${initial.theme} / 标题「${initial.title}」`);

  await uploadSamples(page, 4, 0);
  await waitForThumbCount(page, 4);
  await waitForMotionEnd(page);
  await settle(150);

  const wordState = await page.evaluate(() => ({
    visible: !document.getElementById('panel-compose').hidden,
    count: document.querySelectorAll('#words .word-input').length
  }));
  expect('加图后展开构成词面板，每张照片一个输入框', wordState.visible && wordState.count === 4, `${wordState.count} 个`);

  await clickSafe(page, '#btn-words-random');
  await settle(300);
  const isRolling = await page.evaluate(() => document.getElementById('btn-words-random').classList.contains('is-rolling'));
  expect('抽签时按钮进入滚动态', isRolling, 'is-rolling');
  await page.waitForFunction(() => !document.getElementById('btn-words-random').classList.contains('is-rolling'), { timeout: 8000 });
  const words = await page.evaluate(() => Array.from(document.querySelectorAll('#words .word-input')).map((input) => input.value));
  expect('随机填满构成词', words.length === 4 && words.every((word) => !!word), words.join(' / '));

  await setInput(page, '#words .word-input[data-index="0"]', '火锅');
  await settle(250);
  const firstWord = await page.evaluate(() => document.querySelector('#words .word-input[data-index="0"]').value);
  expect('可手动改单个构成词', firstWord === '火锅', firstWord);

  await clickSafe(page, '#style-chips .chip[data-option=award]');
  await waitForMotionEnd(page);
  const awardState = await page.evaluate(() => ({
    awardVisible: !document.getElementById('panel-award').hidden,
    composeVisible: !document.getElementById('panel-compose').hidden,
    title: document.getElementById('in-title').value
  }));
  expect('切到颁奖主题：面板与标题联动',
    awardState.awardVisible && !awardState.composeVisible && awardState.title === '年度奖状',
    JSON.stringify(awardState));

  await clickSafe(page, '#btn-award-lottery');
  await page.waitForFunction(() => !document.getElementById('btn-award-lottery').classList.contains('is-rolling'), { timeout: 8000 });
  const awardName = await page.evaluate(() => document.getElementById('in-award').value);
  expect('抽一个奖', awardName.length > 0, awardName);

  await clickSafe(page, '#btn-reason-random');
  await page.waitForFunction(() => !document.getElementById('btn-reason-random').classList.contains('is-rolling'), { timeout: 8000 });
  const reason = await page.evaluate(() => document.getElementById('in-reason').value);
  expect('随机获奖理由', reason.length > 0, reason);

  await waitForMotionEnd(page);
  await settle(150);
  await dumpPoster(page, 'poster-award.png');

  await clickSafe(page, '#btn-badge');
  await page.waitForFunction(() => !document.getElementById('btn-badge').classList.contains('is-rolling'), { timeout: 8000 });
  const badge = await page.evaluate(() => ({
    name: document.getElementById('badge-name').textContent,
    rarity: document.getElementById('badge-rarity').textContent
  }));
  expect('抽到称号与稀有度',
    badge.name.length > 0 && ['SSR', 'SR', 'R'].indexOf(badge.rarity) >= 0,
    `${badge.rarity} · ${badge.name}`);

  await clickSafe(page, '#style-chips .chip[data-option=compose]');
  await waitForMotionEnd(page);
  await settle(150);
  await dumpPoster(page, 'poster-compose-words.png');

  await clickSafe(page, '#style-chips .chip[data-option=film]');
  await waitForMotionEnd(page);
  await settle(150);
  await dumpPoster(page, 'poster-film.png');

  for (const themeId of ['letter', 'calendar', 'festive']) {
    await clickSafe(page, `#style-chips .chip[data-option="${themeId}"]`);
    await waitForMotionEnd(page);
    await settle(200);
    await dumpPoster(page, `poster-${themeId}.png`);
  }
  expect('新增三套风格渲染无报错',
    errors.length === 0 && await page.evaluate(() => {
      const canvas = document.getElementById('poster');
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let i = 0; i < data.length; i += 4000) {
        if (data[i] + data[i + 1] + data[i + 2] > 30) painted++;
      }
      return painted > 100;
    }),
    errors.join(' | ') || 'none');
  await clickSafe(page, '#style-chips .chip[data-option="archive:dossier"]');
  await waitForMotionEnd(page);
  await settle(150);

  await generatePoster(page);
  await clickSafe(page, '#btn-post');
  await page.waitForFunction(() => window.__bridgeLog.some((e) => e.name === 'postNote'), { timeout: 10000 });
  const note = (await bridgeLog(page)).find((e) => e.name === 'postNote').payload;
  expect('笔记正文带称号与话题',
    /抽到称号：/.test(note.content) && note.tags === EXPECTED_TAGS,
    note.content.replace(/\n/g, ' / '));

  expect('玩法链路无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 12：称号图鉴与容器存储 ---------- */

async function scenarioCollection(browser) {
  console.log('\n--- 场景 12：称号图鉴与容器存储 ---');
  const { page, errors } = await openPage(browser, 9560001);

  await uploadSamples(page, 2, 0);
  await waitForThumbCount(page, 2);
  await waitForMotionEnd(page);
  await settle(200);

  const before = await page.evaluate(() => document.getElementById('collection-count').textContent);
  await clickSafe(page, '#btn-badge');
  await page.waitForFunction(() => !document.getElementById('btn-badge').classList.contains('is-rolling'), { timeout: 8000 });
  await settle(500);

  const after = await page.evaluate(() => ({
    count: document.getElementById('collection-count').textContent,
    name: document.getElementById('badge-name').textContent,
    story: document.getElementById('badge-story').textContent,
    rarity: document.getElementById('badge-rarity').textContent,
    hint: document.getElementById('collection-hint').textContent
  }));
  expect('抽称号后图鉴 +1', before === '已收集 0 / 300' && after.count === '已收集 1 / 300', `${before} → ${after.count}`);
  expect('称号带典故', after.name.length > 0 && after.story.length > 0, `${after.rarity} · ${after.name}：${after.story}`);
  expect('提示图鉴已持久化', /保存在本机/.test(after.hint), after.hint);
  await shotPage(page, '05-badge.png');

  const writes = (await bridgeLog(page)).filter((entry) => entry.name === 'setStorage' && entry.payload && entry.payload.key === 'badge_collection_v1');
  expect('写入容器 Storage', writes.length >= 1 && writes[0].payload.key === 'badge_collection_v1', `setStorage × ${writes.length}`);

  await clickSafe(page, '#btn-collection');
  await settle(300);
  const modal = await page.evaluate(() => ({
    open: !document.getElementById('collection-modal').hidden,
    items: document.querySelectorAll('#collection-list .collection-item').length,
    firstWord: (document.querySelector('#collection-list .collection-word') || {}).textContent || '',
    firstStory: (document.querySelector('#collection-list .collection-story') || {}).textContent || ''
  }));
  expect('图鉴弹层列出已收集称号',
    modal.open && modal.items === 1 && modal.firstWord === after.name && modal.firstStory === after.story,
    `${modal.firstWord} / ${modal.firstStory}`);
  await shotPage(page, '06-collection.png');

  await clickSafe(page, '#btn-collection-close');
  await settle(200);
  expect('关闭图鉴', await page.evaluate(() => document.getElementById('collection-modal').hidden), '已隐藏');
  expect('图鉴链路无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();

  /* 重新进入：图鉴应从容器存储恢复 */
  const seed = { badge_collection_v1: writes[writes.length - 1].payload.data };
  const second = await openPage(browser, 9560001, false, seed);
  await settle(600);
  const restored = await second.page.evaluate(() => document.getElementById('collection-count').textContent);
  expect('重新进入后图鉴仍在', restored === '已收集 1 / 300', restored);
  expect('恢复链路无脚本错误', second.errors.length === 0, second.errors.join(' | ') || 'none');
  await second.page.close();
}

/* ---------- 场景 13：首屏样例 ---------- */

async function scenarioSamples(browser) {
  console.log('\n--- 场景 13：首屏样例 ---');
  const { page, errors } = await openPage(browser, 9560001);
  await settle(1600);

  await page.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });

  /* 头图压扁：首屏只留一个选图入口（照片卡片），头图里不再放按钮。
     必须在展开模板区之前量，否则模板卡片会把照片卡片顶到首屏外 */
  const firstScreen = await page.evaluate(() => {
    const hero = document.querySelector('.hero').getBoundingClientRect();
    const photos = document.getElementById('panel-photos').getBoundingClientRect();
    const hint = document.getElementById('hint-next');
    const serial = document.getElementById('hero-serial');
    const stamp = document.querySelector('.hero-stamp');
    return {
      heroHeight: Math.round(hero.height),
      /* 用文档坐标判断「不滚动能不能看到」，不受当前滚动位置影响 */
      photosTop: Math.round(photos.top + window.scrollY),
      addBottom: Math.round(document.getElementById('btn-add').getBoundingClientRect().bottom + window.scrollY),
      viewport: window.innerHeight,
      hintHidden: hint.hidden,
      hintText: hint.textContent,
      heroButtons: document.querySelectorAll('.hero button').length,
      serial: serial ? serial.textContent : '',
      stampBleed: Math.round(stamp.getBoundingClientRect().right - hero.right)
    };
  });
  expect('头图压矮，选照片按钮不用滚动就能点到，头图里只剩音乐与模式两个按钮',
    firstScreen.heroHeight <= 300 && firstScreen.addBottom <= firstScreen.viewport &&
    firstScreen.heroButtons === 2,
    JSON.stringify(firstScreen));
  expect('初始态不显示重复的引导红字',
    firstScreen.hintHidden && firstScreen.hintText === '',
    firstScreen.hintText || '已隐藏');
  expect('封面带档案编号，印章压在卡片边缘做成骑缝章',
    /^ARCHIVE NO\. 2026-\d{4}-\d{2}$/.test(firstScreen.serial) && firstScreen.stampBleed > 0,
    `${firstScreen.serial} / 印章出界 ${firstScreen.stampBleed}px`);

  /* 校验第 1 页仅展示照片面板，模板已归入第 2 页「风格」 */
  const tab1OnlyPhotos = await page.evaluate(() => {
    const visiblePanels = Array.from(document.querySelectorAll('.panel[data-tab]'))
      .filter((p) => !p.hidden && !p.classList.contains('is-tab-hidden'))
      .map((p) => p.id);
    return {
      visiblePanels,
      samplesTab: document.getElementById('panel-samples').getAttribute('data-tab')
    };
  });
  expect('第 1 页（照片）仅保留添加照片，模板归入第 2 页（风格）',
    tab1OnlyPhotos.visiblePanels.length === 1 &&
    tab1OnlyPhotos.visiblePanels[0] === 'panel-photos' &&
    tab1OnlyPhotos.samplesTab === 'style',
    JSON.stringify(tab1OnlyPhotos));

  /* 模板默认展开、「我要变」默认折成一行 */
  const foldState = () => page.evaluate(() => {
    const read = (panelId, bodyId, toggleId, actionId) => ({
      collapsed: document.getElementById(panelId).classList.contains('is-collapsed'),
      bodyShown: getComputedStyle(document.getElementById(bodyId)).display !== 'none',
      expanded: document.getElementById(toggleId).getAttribute('aria-expanded'),
      action: document.getElementById(actionId).textContent
    });
    return {
      samples: read('panel-samples', 'samples-body', 'btn-samples-toggle', 'samples-fold-action'),
      theme: read('panel-theme', 'theme-body', 'btn-theme-toggle', 'theme-fold-action'),
      themeFoldText: document.getElementById('theme-fold-text').textContent,
      sparkles: document.querySelectorAll('#panel-theme .sparkle-burst i').length
    };
  });

  const folded = await foldState();
  expect('模板默认展开，「我要变」初始折成一行',
    !folded.samples.collapsed && folded.samples.expanded === 'true' &&
    folded.samples.action === '收起' &&
    folded.theme.collapsed && !folded.theme.bodyShown && folded.theme.expanded === 'false' &&
    folded.theme.action === '展开',
    JSON.stringify(folded));
  expect('折起时「我要变」仍说清当前风格，并备好展开的小惊喜',
    folded.themeFoldText.indexOf('当前：') === 0 && folded.sparkles === 6,
    `${folded.themeFoldText} / 星星 ${folded.sparkles}`);

  /* 切到第 2 页「风格」：顶部二选一双栏切换，默认只展示「灵感模板」，点右侧切换到「自由/随机」 */
  await clickSafe(page, '#studio-tabs .studio-tab[data-tab="style"]');
  await settle(350);
  const styleDefault = await page.evaluate(() => ({
    switchShown: !document.getElementById('style-mode-switch').classList.contains('is-tab-hidden'),
    samplesShown: !document.getElementById('panel-samples').classList.contains('is-mode-hidden'),
    themeHidden: document.getElementById('panel-theme').classList.contains('is-mode-hidden'),
    nudgeVisible: getComputedStyle(document.getElementById('style-mode-nudge')).display !== 'none'
  }));
  expect('切到「风格」页签展示二选一分段开关，默认仅展开灵感模板且右侧带轻提醒',
    styleDefault.switchShown && styleDefault.samplesShown && styleDefault.themeHidden && styleDefault.nudgeVisible,
    JSON.stringify(styleDefault));

  await clickSafe(page, '#btn-jump-custom');
  await settle(350);
  const customModeState = await page.evaluate(() => ({
    samplesHidden: document.getElementById('panel-samples').classList.contains('is-mode-hidden'),
    themeShown: !document.getElementById('panel-theme').classList.contains('is-mode-hidden') &&
      !document.getElementById('panel-theme').classList.contains('is-collapsed'),
    nudgeGone: getComputedStyle(document.getElementById('style-mode-nudge')).display === 'none'
  }));
  expect('点底部快捷切链/右侧开关可互斥切到「自由/随机」，自动展开且收起提醒点',
    customModeState.samplesHidden && customModeState.themeShown && customModeState.nudgeGone,
    JSON.stringify(customModeState));

  await clickSafe(page, '#btn-theme-toggle');
  await settle(250);
  const themeClosed = await foldState();
  expect('在自由模式内仍可手动收起「自由换风格」',
    themeClosed.theme.collapsed && !themeClosed.theme.bodyShown && themeClosed.theme.action === '展开',
    JSON.stringify(themeClosed.theme));

  await clickSafe(page, '#btn-mode-templates');
  await settle(300);
  const backToTemplates = await page.evaluate(() => ({
    samplesShown: !document.getElementById('panel-samples').classList.contains('is-mode-hidden'),
    themeHidden: document.getElementById('panel-theme').classList.contains('is-mode-hidden')
  }));
  expect('点左侧开关互斥切回「灵感模板」',
    backToTemplates.samplesShown && backToTemplates.themeHidden,
    JSON.stringify(backToTemplates));

  await clickSafe(page, '#btn-samples-toggle');
  await settle(300);
  const samplesClosed = await foldState();
  expect('点一下收起模板',
    samplesClosed.samples.collapsed && !samplesClosed.samples.bodyShown &&
    samplesClosed.samples.expanded === 'false' && samplesClosed.samples.action === '展开',
    JSON.stringify(samplesClosed.samples));

  await clickSafe(page, '#btn-samples-toggle');
  await settle(400);
  const samplesOpen = await foldState();
  expect('再点一下展开模板',
    !samplesOpen.samples.collapsed && samplesOpen.samples.bodyShown &&
    samplesOpen.samples.expanded === 'true' && samplesOpen.samples.action === '收起',
    JSON.stringify(samplesOpen.samples));

  /* 首屏行动入口、档案编号、骑缝章与小红书卖点 */
  const badges = await page.evaluate(() => ({
    count: document.querySelectorAll('#samples .sample-badge').length,
    first: (document.querySelector('#samples .sample-badge') || {}).textContent || '',
    fold: (document.querySelector('#panel-samples .panel-fold-text') || {}).textContent || ''
  }));
  expect('模板卡片带推荐角标，折叠行标明 3:4 笔记比例',
    badges.count === 11 && badges.first.indexOf('爆款') >= 0 && badges.fold.indexOf('3:4') >= 0,
    JSON.stringify(badges));

  const sampleLayout = await page.$eval('#samples', (strip) => ({
    cards: strip.children.length,
    scrollable: strip.scrollWidth > strip.clientWidth,
    overflowX: getComputedStyle(strip).overflowX,
    scrollbarHidden: getComputedStyle(strip).scrollbarWidth === 'none',
    dots: document.querySelectorAll('#sample-dots .sample-dot').length
  }));
  expect('样例横向滑动且隐藏滚动条',
    sampleLayout.cards === 11 && sampleLayout.scrollable && sampleLayout.overflowX === 'auto' &&
    sampleLayout.scrollbarHidden && sampleLayout.dots === 11,
    JSON.stringify(sampleLayout));

  /* 鼠标拖动模板条 */
  /* 先把模板条滚到「吸顶海报下方、底部按钮上方」的空档，保证鼠标落点不被遮挡 */
  await page.evaluate(() => {
    const strip = document.getElementById('samples');
    const stage = document.querySelector('.stage');
    const actions = document.getElementById('actions');
    const stageBottom = stage && !stage.hidden ? stage.getBoundingClientRect().bottom : 0;
    const barTop = actions && !actions.hidden ? actions.getBoundingClientRect().top : window.innerHeight;
    const rect = strip.getBoundingClientRect();
    const free = barTop - stageBottom;
    const offset = rect.height <= free ? Math.max(8, (free - rect.height) / 2) : 8;
    window.scrollBy(0, rect.top - (stageBottom + offset));
  });
  await settle(300);

  const stripBox = await page.$eval('#samples', (strip) => {
    const rect = strip.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  const hitTarget = await page.evaluate((box) => {
    const element = document.elementFromPoint(
      Math.round(box.x + box.width - 40),
      Math.round(box.y + box.height / 2)
    );
    return element ? (element.closest('#samples') ? 'strip' : (element.id || element.className)) : 'null';
  }, stripBox);
  expect('模板条滚动到可拖动的位置', hitTarget === 'strip', hitTarget);

  const themeBeforeDrag = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  await page.mouse.move(stripBox.x + stripBox.width - 40, stripBox.y + stripBox.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 12; step += 1) {
    await page.mouse.move(stripBox.x + stripBox.width - 40 - step * 28, stripBox.y + stripBox.height / 2);
  }
  await page.mouse.up();
  await settle(400);
  const draggedScroll = await page.$eval('#samples', (strip) => strip.scrollLeft);
  expect('鼠标可拖动模板条',
    draggedScroll > 50,
    `scrollLeft = ${draggedScroll}`);
  expect('拖动结束不会误载入模板',
    await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option) === themeBeforeDrag,
    themeBeforeDrag);

  /* 拖动后单击仍能正常载入 */
  await page.mouse.click(stripBox.x + 60, stripBox.y + stripBox.height / 2);
  await settle(600);
  expect('拖动后单击仍可载入模板',
    await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option) !== themeBeforeDrag,
    await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option));

  await page.$eval('#samples', (strip) => { strip.scrollLeft = 0; });
  await settle(300);
  await page.$eval('#samples', (strip) => { strip.scrollLeft = strip.scrollWidth; });
  await settle(300);
  expect('滑动到末尾时圆点指示最后一张',
    await page.$eval('#sample-dots .sample-dot:last-child', (dot) => dot.classList.contains('is-active')));
  await page.$eval('#samples', (strip) => { strip.scrollLeft = 0; });
  await settle(300);
  await clickSafe(page, '#samples [data-sample="memoir"]');
  expect('新增模板载入对应版式',
    await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option) === 'archive:memoir',
    await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option));
  expect('默认黑底暗房模式', await page.$eval('html', (root) => root.classList.contains('is-dark')));

  /* 模式按钮用图标表示当前模式：黑底是月亮，白底是太阳，按钮里不写文字 */
  const modeIcons = () => page.evaluate(() => ({
    moon: getComputedStyle(document.querySelector('#btn-color-mode .icon-moon')).display,
    sun: getComputedStyle(document.querySelector('#btn-color-mode .icon-sun')).display,
    text: document.getElementById('btn-color-mode').textContent.trim()
  }));
  const darkIcons = await modeIcons();
  expect('黑底模式下模式按钮显示月亮图标且无文字',
    darkIcons.moon !== 'none' && darkIcons.sun === 'none' && darkIcons.text === '',
    JSON.stringify(darkIcons));

  await clickSafe(page, '#btn-color-mode');
  expect('可切到暖冬白底', await page.$eval('html', (root) => !root.classList.contains('is-dark')));
  const lightIcons = await modeIcons();
  expect('白底模式下模式按钮显示太阳图标且无文字',
    lightIcons.sun !== 'none' && lightIcons.moon === 'none' && lightIcons.text === '',
    JSON.stringify(lightIcons));

  await clickSafe(page, '#btn-color-mode');
  expect('可切回黑底暗房模式', await page.$eval('html', (root) => root.classList.contains('is-dark')));

  /* 海报本身也要跟着黑白走：取左上角一小块的平均亮度 */
  const posterTone = () => page.evaluate(() => {
    const read = (canvas) => {
      const data = canvas.getContext('2d').getImageData(0, 0, 24, 24).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
      }
      return Math.round(sum / (data.length / 4));
    };
    return {
      poster: read(document.getElementById('poster')),
      thumb: read(document.querySelector('#samples .sample-thumb'))
    };
  });

  /* 用底色是纸色的「构成」版式来量，回忆录的桌面本身在两种模式下都偏暗 */
  await clickSafe(page, '#style-chips .chip[data-option="compose"]');
  await settle(900);
  const darkTone = await posterTone();
  expect('黑底模式下海报与模板缩略图都是深色',
    darkTone.poster < 90 && darkTone.thumb < 90, JSON.stringify(darkTone));

  await clickSafe(page, '#btn-color-mode');
  await settle(900);
  const lightTone = await posterTone();
  expect('切到白底后海报与模板缩略图都变暖纸亮色',
    lightTone.poster > 150 && lightTone.thumb > 150, JSON.stringify(lightTone));

  await clickSafe(page, '#btn-color-mode');
  await settle(900);
  const backTone = await posterTone();
  expect('切回黑底后海报与模板缩略图恢复深色',
    backTone.poster < 90 && backTone.thumb < 90, JSON.stringify(backTone));

  await clickSafe(page, '#style-chips .chip[data-option="archive:memoir"]');
  await settle(600);

  const musicAsset = await page.evaluate(() => {
    const audio = document.getElementById('bgm');
    return {
      src: audio.getAttribute('src'),
      loop: audio.loop,
      preload: audio.getAttribute('preload')
    };
  });
  const VALID_TRACKS = [
    './golden-snake.mp3',
    './clouds-chasing-moon.mp3',
    './jasmine-flower.mp3',
    './jingle-bells.mp3',
    './merry-christmas.mp3',
    './happy-new-year.mp3'
  ];
  expect('背景音乐随机选 1 首包内和弦音频并支持顺序轮播',
    VALID_TRACKS.includes(musicAsset.src) && musicAsset.loop === false,
    `${musicAsset.src} / loop=${musicAsset.loop}`);

  /* 音乐按钮：图标表示「现在有没有声音」，按钮里不写文字 */
  const musicState = () => page.evaluate(() => ({
    pressed: document.getElementById('btn-music').getAttribute('aria-pressed'),
    label: document.getElementById('btn-music').getAttribute('aria-label'),
    paused: document.getElementById('bgm').paused,
    onIcon: getComputedStyle(document.querySelector('#btn-music .icon-sound-on')).display,
    offIcon: getComputedStyle(document.querySelector('#btn-music .icon-sound-off')).display,
    text: document.getElementById('btn-music').textContent.trim()
  }));

  const musicDefault = await musicState();
  expect('背景音乐默认开启，按钮显示有声音的图标',
    !musicDefault.paused && musicDefault.pressed === 'true' &&
    musicDefault.onIcon !== 'none' && musicDefault.offIcon === 'none' && musicDefault.text === '',
    JSON.stringify(musicDefault));

  await clickSafe(page, '#btn-music');
  await settle(400);
  const musicOff = await musicState();
  expect('点喇叭按钮关闭音乐并换成静音图标',
    musicOff.paused && musicOff.pressed === 'false' &&
    musicOff.offIcon !== 'none' && musicOff.onIcon === 'none',
    JSON.stringify(musicOff));

  await clickSafe(page, '#btn-music');
  await settle(400);
  const musicOn = await musicState();
  expect('再点一次重新开始播放',
    !musicOn.paused && musicOn.pressed === 'true' && musicOn.onIcon !== 'none',
    JSON.stringify(musicOn));

  const festive = await page.evaluate(() => ({
    grain: !!document.getElementById('grain-layer').style.backgroundImage,
    grainOpacity: getComputedStyle(document.getElementById('grain-layer')).opacity,
    bulbs: document.querySelectorAll('.garland i').length,
    tree: !!document.querySelector('.festive-tree'),
    hill: !!document.querySelector('.snow-hill'),
    snowLayer: !!document.getElementById('particle-layer'),
    hangItems: document.querySelectorAll('.festive-hang .hang').length,
    bells: document.querySelectorAll('.festive-hang .bell').length,
    baubles: document.querySelectorAll('.festive-hang .bauble').length,
    bulbAnimation: getComputedStyle(document.querySelector('.garland i')).animationName,
    treeAnimation: getComputedStyle(document.querySelector('.festive-tree')).animationName,
    hangAnimation: getComputedStyle(document.querySelector('.festive-hang .hang')).animationName,
    bellAnimation: getComputedStyle(document.querySelector('.festive-hang .bell')).animationName
  }));
  expect('跨年布景含灯串、圣诞树与雪地',
    festive.grain && festive.bulbs === 9 && festive.tree && festive.hill && festive.snowLayer &&
    festive.bulbAnimation === 'bulb-twinkle' &&
    festive.treeAnimation === 'tree-sway',
    JSON.stringify(festive));
  expect('封面顶部挂着铃铛、彩球与星星并轻轻摆动',
    festive.hangItems === 5 && festive.bells === 2 && festive.baubles === 3 &&
    festive.hangAnimation === 'hang-swing' && festive.bellAnimation === 'bell-ring',
    JSON.stringify(festive));

  /* 动态粒子背景 */
  const particlePixels = () => page.evaluate(() => {
    const canvas = document.getElementById('particle-layer');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let lit = 0;
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 2) lit += 1;
      sum += data[i];
    }
    return { lit, sum };
  });
  const particleLayer = await page.evaluate(() => {
    const canvas = document.getElementById('particle-layer');
    const style = getComputedStyle(canvas);
    return {
      exists: !!canvas,
      pointerEvents: style.pointerEvents,
      zIndex: style.zIndex,
      sized: canvas.width > 0 && canvas.height > 0
    };
  });
  const particleFrame1 = await particlePixels();
  await settle(600);
  const particleFrame2 = await particlePixels();
  expect('动态粒子背景已绘制且持续变化',
    particleLayer.exists && particleLayer.pointerEvents === 'none' && particleLayer.sized &&
    particleFrame1.lit > 200 && particleFrame1.sum !== particleFrame2.sum,
    JSON.stringify({ ...particleLayer, lit: particleFrame1.lit, changed: particleFrame1.sum !== particleFrame2.sum }));

  /* 开启「减弱动态效果」时粒子应静止 */
  const reducedPage = await browser.newPage();
  await reducedPage.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });
  await reducedPage.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await reducedPage.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
  await reducedPage.waitForSelector('#particle-layer');
  await settle(700);
  const reducedFrame1 = await reducedPage.evaluate(() => {
    const canvas = document.getElementById('particle-layer');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i];
    return sum;
  });
  await settle(800);
  const reducedFrame2 = await reducedPage.evaluate(() => {
    const canvas = document.getElementById('particle-layer');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i];
    return sum;
  });
  expect('减弱动态效果时粒子保持静止',
    reducedFrame1 > 0 && reducedFrame1 === reducedFrame2,
    `${reducedFrame1} → ${reducedFrame2}`);
  await reducedPage.close();

  /* 风格选择区：先切到「风格 → 自由/随机」，再确保展开 */
  await page.evaluate(() => {
    const tab = document.querySelector('#studio-tabs .studio-tab[data-tab="style"]');
    if (tab) tab.click();
    const customBtn = document.getElementById('btn-mode-custom');
    if (customBtn) customBtn.click();
    const panel = document.getElementById('panel-theme');
    if (panel.classList.contains('is-collapsed')) {
      document.getElementById('btn-theme-toggle').click();
    }
  });
  await settle(500);
  const stylePicker = await page.evaluate(() => {
    const chips = Array.from(document.querySelectorAll('#style-chips .chip'));
    const canvas = document.getElementById('style-preview');
    const bounds = canvas.getBoundingClientRect();
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 2) painted += 1;
    }
    return {
      chips: chips.length,
      active: chips.filter((chip) => chip.classList.contains('is-active')).length,
      checked: chips.filter((chip) => chip.getAttribute('aria-checked') === 'true').length,
      radio: chips.every((chip) => chip.getAttribute('role') === 'radio'),
      named: chips.every((chip) => (chip.textContent || '').length > 0),
      minTouch: Math.min.apply(null, chips.map((chip) => chip.getBoundingClientRect().height)),
      previewPainted: painted,
      previewSize: { w: Math.round(bounds.width), h: Math.round(bounds.height) },
      name: document.getElementById('style-name').textContent,
      desc: document.getElementById('style-desc').textContent,
      hasRandom: !!document.getElementById('btn-style-random')
    };
  });
  expect('风格区先给成品预览再给清楚的选项',
    stylePicker.chips === 9 && stylePicker.active === 1 && stylePicker.checked === 1 &&
    stylePicker.radio && stylePicker.named && stylePicker.minTouch >= 40 &&
    stylePicker.previewPainted > 1000 && stylePicker.hasRandom &&
    stylePicker.name.length > 0 && stylePicker.desc.length > 0,
    JSON.stringify(stylePicker));

  /* 版式不再单独成面板 */
  expect('外观选择只有一处，没有独立的版式面板',
    await page.evaluate(() => !document.getElementById('panel-templates') &&
      document.querySelectorAll('#style-chips .chip[data-option^="archive:"]').length === 3),
    '三套存档版式已并入风格列表');

  /* 「往海报上放字」只归到一个面板里，且没有重复的控件 */
  expect('关键词与称号并入文字面板',
    await page.evaluate(() => {
      const text = document.getElementById('panel-text');
      return !!text &&
        text.contains(document.getElementById('panel-keywords')) &&
        text.contains(document.getElementById('panel-badge')) &&
        text.contains(document.getElementById('in-title')) &&
        text.contains(document.getElementById('in-summary'));
    }),
    '主文案 / 海报标签 / 年度称号 / 落款同属一个面板');

  expect('标题和一句话共用一套语气圆钮',
    await page.evaluate(() => document.querySelectorAll('#copy-tones .tone-dot').length >= 3 &&
      document.querySelectorAll('#btn-copy').length === 1 &&
      !document.getElementById('copy-style') &&
      !document.getElementById('title-style') &&
      !document.getElementById('summary-style') &&
      !document.getElementById('btn-title') &&
      !document.getElementById('btn-idea')),
    '不再有两套「选风格 + 换一个」，也没有下拉框');

  /* 关键词只在海报真会印的风格下出现；称号恒定可抽 */
  const tagVisibility = await page.evaluate(() => {
    const read = () => ({
      keywords: !document.getElementById('panel-keywords').hidden,
      badge: !document.getElementById('panel-badge').hidden,
      hint: document.getElementById('collection-hint').textContent
    });
    const result = {};
    for (const id of ['archive:dossier', 'compose', 'calendar', 'festive']) {
      document.querySelector(`#style-chips .chip[data-option="${id}"]`).click();
      result[id] = read();
    }
    return result;
  });
  expect('关键词只在会印它的风格出现，称号始终可抽',
    tagVisibility['archive:dossier'].keywords && !tagVisibility['archive:dossier'].hint.includes('印在海报上') &&
    !tagVisibility['compose'].keywords && tagVisibility['compose'].badge &&
    tagVisibility['calendar'].keywords && tagVisibility['calendar'].badge &&
    tagVisibility['festive'].keywords && tagVisibility['festive'].badge,
    JSON.stringify(tagVisibility));

  /* 随机换一种要像抽奖：滚动多套再落定 */
  const spinBefore = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  await clickSafe(page, '#btn-style-random');
  await settle(250);
  const spinningNow = await page.$eval('#style-preview', (node) => node.classList.contains('is-rolling'));
  const spinSeen = await page.evaluate(async () => {
    const seen = [];
    const timer = setInterval(() => {
      const value = document.querySelector('#style-chips .chip.is-active').dataset.option;
      if (seen[seen.length - 1] !== value) seen.push(value);
    }, 50);
    await new Promise((resolve) => setTimeout(resolve, 2400));
    clearInterval(timer);
    return seen;
  });
  expect('随机换一种会滚动多套再落定',
    spinningNow && spinSeen.length >= 5 &&
    await page.$eval('#style-preview', (node) => !node.classList.contains('is-rolling')) &&
    await page.$eval('#btn-style-random', (button) => !button.disabled),
    `滚动中=${spinningNow} / 经过 ${spinSeen.length} 套`);
  expect('落定后风格与预览一致',
    await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option) === spinSeen[spinSeen.length - 1],
    await page.$eval('#style-name', (node) => node.textContent));
  expect('滚动确实换了风格', spinSeen[spinSeen.length - 1] !== spinBefore,
    `${spinBefore} → ${spinSeen[spinSeen.length - 1]}`);

  await clickSafe(page, '#style-chips .chip[data-option="archive:dossier"]');
  await settle(250);

  /* 点选项切风格 */
  await clickSafe(page, '#style-chips .chip[data-option="calendar"]');
  await settle(300);
  expect('点选项可切换风格',
    await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option) === 'calendar',
    await page.$eval('#style-name', (node) => node.textContent));

  /* 随机换一种：等转盘真正落定再读结果（转盘要转 1.6 秒） */
  const beforeRandom = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  await clickSafe(page, '#btn-style-random');
  await page.waitForFunction(
    () => !document.getElementById('style-preview').classList.contains('is-rolling'),
    { timeout: 8000 }
  );
  await settle(200);
  const afterRandom = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  expect('随机换一种会切到别的风格',
    beforeRandom !== afterRandom,
    `${beforeRandom} → ${afterRandom}`);

  /* 预览会跟着风格变 */
  expect('预览随当前风格重绘',
    await page.evaluate(() => {
      const canvas = document.getElementById('style-preview');
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 2) painted += 1;
      }
      return painted > 1000;
    }),
    '预览不是空白');

  await clickSafe(page, '#style-chips .chip[data-option="archive:dossier"]');
  await settle(250);

  await clickSafe(page, '#btn-theme-auto');
  expect('自动轮播开启后按钮状态变化',
    await page.$eval('#btn-theme-auto', (button) => button.getAttribute('aria-pressed') === 'true'));
  const autoStart = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  const autoMoved = await page
    .waitForFunction((before) => document.querySelector('#style-chips .chip.is-active').dataset.option !== before, { timeout: 8000 }, autoStart)
    .then(() => page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option))
    .catch(() => autoStart);
  expect('自动轮播可切换风格', autoStart !== autoMoved, `${autoStart} → ${autoMoved}`);
  await clickSafe(page, '#btn-theme-auto');
  const autoStopped = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  await settle(3200);
  expect('停止轮播后风格不再变化',
    autoStopped === await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option),
    autoStopped);

  await clickSafe(page, '#studio-tabs .studio-tab[data-tab="style"]');
  await clickSafe(page, '#btn-mode-templates');
  await settle(200);

  const strip = await page.evaluate(() => ({
    cards: document.querySelectorAll('#samples .sample-card').length,
    thumbs: document.querySelectorAll('#samples .sample-thumb').length,
    visible: !document.getElementById('panel-samples').hidden &&
      !document.getElementById('panel-samples').classList.contains('is-tab-hidden') &&
      !document.getElementById('panel-samples').classList.contains('is-mode-hidden'),
    hint: document.getElementById('hint-next').textContent
  }));
  expect('第 2 页「风格」展示样例缩略图',
    strip.cards >= 4 && strip.thumbs >= 4 && strip.visible,
    `${strip.cards} 张样例 / 已渲染 ${strip.thumbs} 张`);
  expect('模板卡片不显示任何昵称或点赞数',
    await page.evaluate(() => document.querySelectorAll('#samples .sample-avatar').length === 0 &&
      document.querySelectorAll('#samples .sample-author').length === 0 &&
      document.querySelectorAll('#samples .sample-likes').length === 0 &&
      document.querySelectorAll('#samples .sample-name').length === 0),
    '只保留成品图，不出现像真实用户的文字');
  expect('模板卡片仍有可读的标签',
    await page.evaluate(() => {
      const card = document.querySelector('#samples .sample-card');
      return !!card && (card.getAttribute('aria-label') || '').indexOf('载入模板') === 0;
    }),
    'aria-label 保留模板名称');
  expect('底部给出下一步分步引导',
    await page.$eval('#btn-step-next', (btn) => !btn.hidden && btn.textContent.trim().length > 0),
    await page.$eval('#btn-step-next', (btn) => btn.textContent.trim()));
  await shotPage(page, '07-samples-entry.png');

  await page.evaluate(() => {
    document.querySelector('#samples .sample-card[data-sample="award"]').click();
  });
  await waitForMotionEnd(page);
  await settle(300);
  const loaded = await page.evaluate(() => ({
    theme: document.querySelector('#style-chips .chip.is-active').dataset.option,
    activeCard: document.querySelector('#samples .sample-card[data-sample="award"]').classList.contains('is-active'),
    photos: window.ArchivePhotos.count(),
    samples: window.ArchivePhotos.hasSamples(),
    award: document.getElementById('in-award').value,
    title: document.getElementById('in-title').value
  }));
  expect('点模板仅预览和套用风格文案，不向相册注入假示例照',
    loaded.theme === 'award' && loaded.activeCard && loaded.photos === 0 && !loaded.samples,
    `${loaded.theme} / 照片 ${loaded.photos} 张 / 奖项「${loaded.award}」`);
  expect('模板同步填充文字与奖项', loaded.award.length > 0 && loaded.title.length > 0, `${loaded.title} / ${loaded.award}`);
  await shotPage(page, '08-sample-loaded.png');

  await uploadSamples(page, 2, 40);
  await waitForThumbCount(page, 2);
  await settle(300);
  const replaced = await page.evaluate(() => ({
    samples: window.ArchivePhotos.hasSamples(),
    panelVisible: !document.getElementById('panel-samples').hidden,
    hint: document.getElementById('hint-next').textContent
  }));
  expect('上传自己照片后风格页仍保留模板入口，且不含示例照',
    !replaced.samples && replaced.panelVisible,
    `提示：${replaced.hint}`);
  await page.evaluate(() => {
    document.querySelector('#samples .sample-card[data-sample="film"]').click();
  });
  await waitForMotionEnd(page);
  await settle(250);
  const keptReal = await page.evaluate(() => ({
    theme: document.querySelector('#style-chips .chip.is-active').dataset.option,
    count: window.ArchivePhotos.count(),
    samples: window.ArchivePhotos.hasSamples()
  }));
  expect('已有自己照片时点模板，套用风格并保留用户照片',
    keptReal.theme === 'film' && keptReal.count === 2 && !keptReal.samples,
    JSON.stringify(keptReal));
  expect('样例链路无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 14：贴纸与页面精简校验 ---------- */

async function scenarioStickersAndShare(browser) {
  console.log('\n--- 场景 14：贴纸与无分享码精简校验 ---');
  const { page, errors } = await openPage(browser, 9560001);

  expect('页面不再展示生成模板分享码、链接与导入入口', await page.evaluate(() => (
    !document.getElementById('panel-share') &&
    !document.getElementById('btn-share') &&
    !document.getElementById('share-modal') &&
    !document.querySelector('.shared-entry')
  )));

  await uploadSamples(page, 3, 0);
  await waitForThumbCount(page, 3);
  await waitForMotionEnd(page);
  await settle(200);

  const before = await page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.5).length);
  await clickSafe(page, '#sticker-choices .chip-sticker:nth-child(1)');
  await settle(400);
  const stickerState = await page.evaluate(() => ({
    count: document.getElementById('sticker-count').textContent,
    items: document.querySelectorAll('#sticker-list .sticker-item').length,
    stickers: window.ArchiveStickers.list().length
  }));
  expect('点一下加贴纸', stickerState.items === 1 && stickerState.stickers === 1, stickerState.count);
  const after = await page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.5).length);
  expect('贴纸画进了海报', before !== after, `${before} → ${after}`);
  await shotPage(page, '09-stickers.png');

  const box = await page.evaluate(() => {
    const sticker = window.ArchiveStickers.list()[0];
    const rect = document.getElementById('poster').getBoundingClientRect();
    const scale = rect.width / 1080;
    return { x: rect.left + sticker.x * scale, y: rect.top + sticker.y * scale, sx: sticker.x, sy: sticker.y };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 30, { steps: 5 });
  await page.mouse.up();
  await settle(300);
  const moved = await page.evaluate(() => window.ArchiveStickers.list()[0]);
  expect('海报上可拖动贴纸',
    moved.x !== box.sx || moved.y !== box.sy,
    `(${box.sx},${box.sy}) → (${moved.x},${moved.y})`);

  await clickSafe(page, '#sticker-list .sticker-remove');
  await settle(300);
  expect('可删除贴纸', await page.evaluate(() => window.ArchiveStickers.list().length) === 0, '已清空');

  /* 静默保留草稿编码能力（ArchiveShare.encode/decode），确保草稿与历史链接兼容 */
  const encodedLink = await page.evaluate(() => {
    const code = window.ArchiveShare.encode({
      themeId: 'compose', templateId: 'dossier', title: '我由什么构成？', summary: '',
      composeWords: ['火锅'], keywords: [], stickers: []
    });
    return window.location.origin + window.location.pathname + '#s=' + code;
  });
  const recipient = await browser.newPage();
  try {
    await recipient.goto(encodedLink, { waitUntil: 'domcontentloaded' });
    await uploadSamples(recipient, 1, 0);
    await waitForThumbCount(recipient, 1);
    expect('保留底层状态编解码能力（草稿/直链兼容）', await recipient.evaluate(() => (
      document.querySelector('#words .word-input').value === '火锅' &&
      document.getElementById('in-summary').value === ''
    )));
  } finally {
    await recipient.close();
  }

  expect('贴纸与分享链路无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

/* ---------- 场景 15：顶级优化新增能力（4 Tab / 滤镜 / 矢量贴纸缩放旋转 / 双图签文卡） ---------- */

async function scenarioUpgrades(browser) {
  console.log('\n--- 场景 15：4 Tab 工作台、胶片滤镜、矢量贴纸与双图签文卡 ---');
  const { page, errors } = await openPage(browser, 9560001);
  await uploadSamples(page, 4, 0);
  await waitForThumbCount(page, 4);
  await waitForMotionEnd(page);
  await settle(200);

  /* 4 Tab 工作台：选图后自动显示，切换 Tab 只展示对应面板 */
  const tabInit = await page.evaluate(() => ({
    shown: !document.getElementById('studio-tabs').hidden,
    count: document.querySelectorAll('#studio-tabs .studio-tab').length
  }));
  expect('选图后展示 4 Tab 紧凑工作台', tabInit.shown && tabInit.count === 4, JSON.stringify(tabInit));

  await clickSafe(page, '#studio-tabs .studio-tab[data-tab="decor"]');
  await settle(200);
  const beforeFilter = await page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.6));
  await clickSafe(page, '#filter-choices .chip[data-filter="mono"]');
  await settle(300);
  const afterFilter = await page.evaluate(() => document.getElementById('poster').toDataURL('image/jpeg', 0.6));
  expect('一键胶片色调滤镜实时生效', beforeFilter !== afterFilter, 'mono 滤镜已重绘海报');

  /* 面板不放切歌控件：进页随机起播，曲终自动按顺序轮播全部 6 首并循环 */
  const musicCycle = await page.evaluate(() => {
    const audio = document.getElementById('bgm');
    const seen = [audio.getAttribute('src')];
    for (let i = 0; i < 6; i += 1) {
      audio.dispatchEvent(new Event('ended'));
      seen.push(audio.getAttribute('src'));
    }
    return {
      noPickerUi: !document.getElementById('music-tracks'),
      seen
    };
  });
  expect('不占面板空间，进页随机起播并按顺序轮播 6 首欢快和弦配乐',
    musicCycle.noPickerUi &&
    new Set(musicCycle.seen.slice(0, 6)).size === 6 &&
    musicCycle.seen[0] === musicCycle.seen[6],
    musicCycle.seen.join(' → '));

  /* 矢量贴纸添加 + 缩放/旋转 */
  await clickSafe(page, '#sticker-choices .chip-sticker-vec[data-sticker-emoji="V:2026"]');
  await settle(200);
  await clickSafe(page, '#sticker-list .sticker-tool[data-sticker-action="bigger"]');
  await clickSafe(page, '#sticker-list .sticker-tool[data-sticker-action="rotate"]');
  await settle(200);
  const vecSticker = await page.evaluate(() => window.ArchiveStickers.list()[0] || null);
  expect('矢量贴纸支持缩放与旋转',
    !!vecSticker && vecSticker.emoji === 'V:2026' && vecSticker.scale > 1 && vecSticker.rotate > 0,
    JSON.stringify(vecSticker));

  /* 头部动态岁末时间刻度 + 一键盲盒出片 */
  const headerMeta = await page.evaluate(() => ({
    countdown: (document.getElementById('hero-countdown') || {}).textContent || '',
    fillWidth: (document.getElementById('hero-year-fill') || {}).style.width || ''
  }));
  expect('头部展示动态 2026 岁末进度与倒计时',
    headerMeta.countdown.indexOf('2026') >= 0 && /%/.test(headerMeta.fillWidth),
    JSON.stringify(headerMeta));

  const styleBeforeBlind = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  await clickSafe(page, '#btn-blindbox');
  await waitForMotionEnd(page);
  await settle(250);
  const styleAfterBlind = await page.$eval('#style-chips .chip.is-active', (chip) => chip.dataset.option);
  expect('一键盲盒出片联动切换风格与称号',
    styleAfterBlind !== styleBeforeBlind &&
    await page.$eval('#badge-name', (el) => el.textContent !== '点右边抽一个'),
    `${styleBeforeBlind} → ${styleAfterBlind}`);

  /* 填写送给好友 + 走完 4 页解锁总生成按钮 + 成品弹窗默认开启 P2 称号签文卡双图连发 */
  await setInput(page, '#in-gift', '小满');
  await settle(200);
  await completeAllTabs(page);
  await clickSafe(page, '#btn-generate');
  await settle(300);
  const dualState = await page.evaluate(() => ({
    shown: !document.getElementById('dual-card-bar').hidden,
    defaultOn: document.getElementById('btn-dual-card').getAttribute('aria-pressed') === 'true'
  }));
  expect('有称号时成品弹窗默认附赠 P2 签文卡', dualState.shown && dualState.defaultOn, JSON.stringify(dualState));
  await clickSafe(page, '#btn-preview-p2');
  await settle(200);
  await shotPage(page, '10-badge-card-p2.png');
  await clickSafe(page, '#btn-post');
  await settle(400);
  const postEntry = (await bridgeLog(page)).filter((entry) => entry.name === 'postNote').pop();
  const images = postEntry && postEntry.payload && postEntry.payload.mediaInfo && postEntry.payload.mediaInfo.image_resources;
  const noteText = (postEntry && postEntry.payload && postEntry.payload.content) || '';
  expect('双图模式 postNote 携带 2 张图且正文含 @好友 交卷引导',
    Array.isArray(images) && images.length === 2 && noteText.indexOf('@小满') >= 0,
    `${images ? images.length : 0} 张 / @好友=${noteText.indexOf('@小满') >= 0}`);
  expect('新增能力链路无脚本错误', errors.length === 0, errors.join(' | ') || 'none');
  await page.close();
}

async function main() {
  const puppeteer = loadPuppeteer();
  if (!puppeteer) {
    console.error('未找到 puppeteer-core。设置 PUPPETEER_CORE 指向已安装的 puppeteer-core 目录后重试。');
    process.exit(2);
  }
  const chromePath = findChrome();
  if (!chromePath) {
    console.error('未找到 Chrome / Edge。设置 CHROME_PATH 后重试。');
    process.exit(2);
  }

  mkdirSync(SHOTS, { recursive: true });
  const server = await startServer();
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      /* 背景音乐默认开启，自测需要浏览器放行自动播放 */
      '--autoplay-policy=no-user-gesture-required'
    ]
  });

  try {
    await scenarioFullFlow(browser);
    await scenarioLayouts(browser);
    await scenarioLowVersion(browser);
    await scenarioNoBridge(browser);
    await scenarioTagsRejected(browser);
    await scenarioLongText(browser);
    await scenarioKeywords(browser);
    await scenarioAdjust(browser);
    await scenarioUiStates(browser);
    await scenarioMotion(browser);
    await scenarioPlay(browser);
    await scenarioCollection(browser);
    await scenarioSamples(browser);
    await scenarioStickersAndShare(browser);
    await scenarioUpgrades(browser);
  } finally {
    await browser.close();
    server.kill();
  }

  const failed = results.filter((item) => !item.ok).length;
  console.log(`\n=== 自测结果：${results.length - failed} 通过 / ${failed} 未通过 ===`);
  console.log(`海报与截图已导出到 ${SHOTS}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('自测脚本异常：', err);
  process.exit(1);
});
