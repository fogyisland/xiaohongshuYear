// tools/validate.mjs
//
// 校验构建产物是否同时满足：
//   A. 本地规范（D:\小红书\vibecomos\.claude\skills\minitool-zip-builder 的 4 份 reference）
//   B. 官方《能力清单》2026-12-04 版的新增约束（ES2017 / Chrome 61 基线、容器 Storage 不得回退）
//   C. 「年度存档小工具大赏」的硬性参赛要求（内置发笔记按钮 + 主话题 + 唯一子方向话题）
//
// 用法：node tools/validate.mjs

import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(HERE, '..');
const DIST = join(ROOT, 'dist');
const ZIP = join(ROOT, 'archive-2026-xhs-tool.zip');

const MAIN_TOPIC_ID = '6b09503e000000002200f665';
const SUB_TOPIC_IDS = [
  '6b0cf892000000002200cea6', // #我的2026存档
  '6590e8f7000000003f02c66d', // #我的年度瞬间
  '6b0cf8c9000000002200cf35', // #存档我的春夏秋冬
  '6770997c0000000004021147', // #2026值得奖奖
  '6b0cf8f0000000002200cf78', // #一百种方式存档2026
  '6b0cf90a0000000021038033'  // #2026结算时刻
];

const ALLOWED_EXT = new Set([
  '.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg',
  '.woff', '.woff2', '.json', '.mp3', '.m4a', '.aac', '.wav', '.mp4'
]);

// 官方 §3.2 列出的 miniTool API 全集
const BRIDGE_ALLOWLIST = new Set([
  'postNote', 'saveImageToPhotosAlbum', 'writeTempFile', 'getLaunchOptions',
  'setStorage', 'getStorage', 'getStorageInfo', 'removeStorage', 'clearStorage',
  'saveFile', 'writeFile', 'appendFile', 'readFile', 'readDir', 'statFile', 'unlink',
  'mkdir', 'getFileStorageInfo', 'interactionOpenApi', 'rewardAuthor',
  'setCloseRetentionEnabled', 'getWindowInfo', 'getLocation', 'vibrateShort',
  'vibrateLong', 'startGyroscope', 'stopGyroscope', 'onGyroscopeChange',
  'offGyroscopeChange', 'share', 'addCloudStorage', 'updateCloudStorage',
  'queryCloudStorage', 'removeCloudStorage', 'submitScore', 'getRankList',
  'getMyRank', 'saveMediaToPhotosAlbum', 'setKeepScreenOn'
]);

const BANNED_APIS = [
  { re: /\bfetch\s*\(/, name: 'fetch()' },
  { re: /XMLHttpRequest/, name: 'XMLHttpRequest' },
  { re: /new\s+WebSocket\s*\(/, name: 'WebSocket' },
  { re: /new\s+EventSource\s*\(/, name: 'EventSource' },
  { re: /new\s+RTCPeerConnection\s*\(/, name: 'RTCPeerConnection' },
  { re: /navigator\.geolocation/, name: 'navigator.geolocation' },
  { re: /navigator\.clipboard/, name: 'navigator.clipboard' },
  { re: /execCommand\s*\(/, name: 'document.execCommand' },
  { re: /navigator\.(bluetooth|usb|hid|serial)/, name: '硬件连接 API' },
  { re: /new\s+(Accelerometer|Gyroscope|Magnetometer)\s*\(/, name: '传感器 API' },
  { re: /devicemotion|deviceorientation/i, name: 'DeviceMotion/Orientation' },
  { re: /navigator\.getBattery/, name: 'navigator.getBattery' },
  { re: /navigator\.connection/, name: 'navigator.connection' },
  { re: /navigator\.credentials/, name: 'navigator.credentials' },
  { re: /navigator\.locks/, name: 'navigator.locks' },
  { re: /enumerateDevices|getDisplayMedia/, name: '媒体设备枚举 / 屏幕共享' },
  { re: /navigator\.storage\.persist/, name: 'storage.persist' },
  { re: /serviceWorker/, name: 'Service Worker' },
  { re: /new\s+(Shared)?Worker\s*\(/, name: 'Worker' },
  { re: /\beval\s*\(/, name: 'eval()' },
  { re: /new\s+Function\s*\(/, name: 'new Function()' },
  { re: /WebAssembly/, name: 'WebAssembly' },
  { re: /window\.open\s*\(/, name: 'window.open()' },
  { re: /window\.prompt\s*\(/, name: 'window.prompt()' },
  { re: /requestFullscreen/, name: 'requestFullscreen()' },
  { re: /localStorage|sessionStorage|indexedDB|document\.cookie|caches\./, name: '浏览器存储（官方要求统一走容器 Storage）' },
  { re: /location\.(href|assign|replace)/, name: '跳转站外 URL' },
  { re: /\.postMessage\s*\(/, name: '自行 postMessage 到 bridge' },
  { re: /importScripts\s*\(/, name: 'importScripts' }
];

const ES2018_PLUS = [
  { re: /\?\.[A-Za-z_$[(]/, name: '可选链 ?.' },
  { re: /\?\?/, name: '空值合并 ??' },
  { re: /\?\?=|\|\|=|&&=/, name: '逻辑赋值运算符' },
  { re: /\.\.\./, name: '展开运算符（对象展开为 ES2018）' },
  { re: /catch\s*\{/, name: '可选 catch 绑定' },
  { re: /\.flatMap?\s*\(/, name: 'Array.prototype.flat/flatMap' },
  { re: /Object\.fromEntries/, name: 'Object.fromEntries' },
  { re: /\.replaceAll\s*\(/, name: 'String.prototype.replaceAll' },
  { re: /\.matchAll\s*\(/, name: 'String.prototype.matchAll' },
  { re: /allSettled/, name: 'Promise.allSettled' },
  { re: /globalThis/, name: 'globalThis' },
  { re: /\.trim(Start|End)\s*\(/, name: 'String.prototype.trimStart/trimEnd' },
  { re: /\.at\s*\(\s*-?\d/, name: 'Array.prototype.at' },
  { re: /BigInt/, name: 'BigInt' }
];

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: detail || '' });
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function findHits(cleaned, patterns) {
  return patterns
    .filter((p) => p.re.test(cleaned))
    .map((p) => p.name);
}

/* ---------- A. 目录与入口 ---------- */

async function inspectStructure() {
  if (!existsSync(DIST)) {
    check('dist/ 存在', false, '先跑 node tools/build.mjs');
    return [];
  }
  const files = await walk(DIST);
  const names = files.map((f) => f.slice(DIST.length + 1).replace(/\\/g, '/'));
  const htmlFiles = names.filter((n) => extname(n) === '.html');

  check('入口 index.html 在 dist 根目录', names.includes('index.html'), names.join(', '));
  check('有且只有一个 .html', htmlFiles.length === 1, htmlFiles.join(', '));

  const badExt = names.filter((n) => !ALLOWED_EXT.has(extname(n).toLowerCase()));
  check('仅含官方允许的文件类型', badExt.length === 0, badExt.join(', ') || 'clean');

  const junk = names.filter((n) => /\.map$|\.DS_Store$|node_modules|vite\.config|webpack\.config/.test(n));
  check('无构建垃圾文件（.map / node_modules / 构建配置）', junk.length === 0, junk.join(', ') || 'none');
  return files;
}

/* ---------- B. index.html ---------- */

async function inspectHtml(files) {
  const htmlPath = join(DIST, 'index.html');
  if (!existsSync(htmlPath)) return;
  const html = await readFile(htmlPath, 'utf8');

  check('doctype + lang="zh-CN" + charset UTF-8',
    /<!doctype html>/i.test(html) && /lang="zh-CN"/i.test(html) && /charset="UTF-8"/i.test(html),
    '三项均需存在');

  const viewport = (html.match(/<meta[^>]+name="viewport"[^>]*content="([^"]+)"/i) || [])[1] || '';
  check('viewport 含 device-width + initial-scale + viewport-fit=cover',
    /width=device-width/.test(viewport) && /initial-scale=1(\.0)?/.test(viewport) && /viewport-fit=cover/.test(viewport),
    viewport);

  const inlineScripts = html.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi) || [];
  check('无内联 <script>', inlineScripts.length === 0, inlineScripts.length ? inlineScripts.join(' | ').slice(0, 120) : 'none');

  const inlineHandlers = html.match(/\son[a-z]+\s*=\s*["'][^"']*["']/gi) || [];
  check('无行内事件（onclick= 等）', inlineHandlers.length === 0, inlineHandlers.join(', ') || 'none');

  check('无 javascript: URI', !/javascript:/i.test(html), 'none');
  check('无 type="module" 脚本', !/type\s*=\s*["']module["']/i.test(html), 'none');
  check('无 modulepreload', !/rel\s*=\s*["']modulepreload["']/i.test(html), 'none');
  check('无 <base href>', !/<base\b/i.test(html), 'none');
  check('无 <iframe> / <object>', !/<(iframe|object)\b/i.test(html), 'none');
  check('无自建 CSP <meta>', !/<meta[^>]+http-equiv\s*=\s*["']Content-Security-Policy/i.test(html), 'none');
  check('无 <form> 提交', !/<form\b/i.test(html), 'none');
  check('无 a[download] / target="_blank"', !/<a[^>]+download/i.test(html) && !/target\s*=\s*["']_blank["']/i.test(html), 'none');

  const refs = [...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  const external = refs.filter((u) => /^(https?:)?\/\//i.test(u));
  check('index.html 无外部 http(s) 资源引用', external.length === 0, external.join(', ') || 'none');

  const missing = refs
    .filter((u) => !/^(data:|blob:)/i.test(u))
    .filter((u) => !existsSync(join(DIST, u.replace(/^\.\//, ''))));
  check('index.html 引用的包内文件都存在', missing.length === 0, missing.join(', ') || 'none');

  check('存在 <input type="file">（选图入口）', /<input[^>]+type="file"/i.test(html), '需要系统选择器选图');
  check('脚本全部外置且为经典脚本',
    (html.match(/<script[^>]+src=/gi) || []).length > 0,
    (html.match(/<script[^>]+src="([^"]+)"/gi) || []).join(', '));

  /* 背景音乐：必须是包内音频，且有开关 */
  const audioTag = (html.match(/<audio[^>]*>/i) || [])[0] || '';
  const audioSrc = (audioTag.match(/\bsrc\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
  check('背景音乐为包内音频文件',
    /<audio\b/i.test(audioTag) && /\.(mp3|m4a|aac|wav|mp4)$/i.test(audioSrc) &&
    !/^(https?:)?\/\//i.test(audioSrc),
    audioSrc || 'missing');
  check('背景音乐有开关按钮', /id="btn-music"/.test(html), 'btn-music');
}

/* ---------- C. 脚本 ---------- */

async function inspectScripts(files) {
  const scripts = files.filter((f) => extname(f) === '.js');
  check('至少有一个外置脚本', scripts.length > 0, scripts.map((f) => f.slice(DIST.length + 1)).join(', '));

  const bannedHits = [];
  const esHits = [];
  const bridgeCalls = new Set();
  const syntaxErrors = [];
  const moduleSyntax = [];

  for (const file of scripts) {
    const rel = file.slice(DIST.length + 1).replace(/\\/g, '/');
    const raw = await readFile(file, 'utf8');
    const cleaned = stripComments(raw);

    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      syntaxErrors.push(`${rel}: ${String(err.stderr || err.message).split('\n')[0]}`);
    }

    if (/^\s*(import|export)\s/m.test(cleaned)) moduleSyntax.push(rel);
    findHits(cleaned, BANNED_APIS).forEach((name) => bannedHits.push(`${rel} → ${name}`));
    findHits(cleaned, ES2018_PLUS).forEach((name) => esHits.push(`${rel} → ${name}`));

    for (const match of cleaned.matchAll(/miniTool\.([A-Za-z_$][\w$]*)/g)) {
      bridgeCalls.add(match[1]);
    }
  }

  check('JS 语法检查通过（node --check）', syntaxErrors.length === 0, syntaxErrors.join(' | ') || 'clean');
  check('无 import / export（经典脚本）', moduleSyntax.length === 0, moduleSyntax.join(', ') || 'clean');
  check('未使用被禁 Web API', bannedHits.length === 0, bannedHits.join(' | ') || 'clean');
  check('语法基线 ES2017（无 ES2018+ 语法）', esHits.length === 0, esHits.join(' | ') || 'clean');

  const unknownBridge = [...bridgeCalls].filter((name) => !BRIDGE_ALLOWLIST.has(name));
  check('只调用官方列出的 miniTool API', unknownBridge.length === 0,
    unknownBridge.length ? unknownBridge.join(', ') : [...bridgeCalls].join(', ') || 'none');

  const allScriptText = (await Promise.all(scripts.map((file) => readFile(file, 'utf8')))).join('\n');
  check('postNote 携带 tags 字段', /tags:\s*CONFIG\.tags/.test(allScriptText), 'tags: CONFIG.tags');
  check('postNote 走 image_resources 图文', /image_resources/.test(allScriptText), 'mediaInfo.image_resources');
  check('未使用 window.xhs.AI（内测加白能力）', !/xhs\.AI/.test(allScriptText), 'none');
}

/* ---------- D. 样式 ---------- */

const CSS_CHROME61_BANNED = [
  { re: /(?:^|[^-\w])gap\s*:/m, name: 'flex/grid gap（Chrome 84+）' },
  { re: /:has\s*\(/, name: ':has() 选择器（Chrome 105+）' },
  { re: /(?:^|[^-\w])inset\s*:/m, name: 'inset（Chrome 87+）' },
  { re: /aspect-ratio\s*:/, name: 'aspect-ratio（Chrome 88+）' },
  { re: /\bclamp\s*\(/, name: 'clamp()（Chrome 79+）' },
  { re: /jump-(?:start|end|none|both)/, name: 'steps() jump-*（Chrome 77+）' },
  { re: /accent-color\s*:/, name: 'accent-color（Chrome 93+）' }
];

async function inspectStyles(files) {
  const styles = files.filter((f) => extname(f) === '.css');
  const problems = [];
  const compatHits = [];
  for (const file of styles) {
    const rel = file.slice(DIST.length + 1).replace(/\\/g, '/');
    const css = await readFile(file, 'utf8');
    const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
    if (/url\(\s*["']?(https?:)?\/\//i.test(cleaned)) problems.push(`${rel} → 外部 url()`);
    if (/@import/i.test(cleaned)) problems.push(`${rel} → @import`);
    if (/@font-face/i.test(cleaned)) problems.push(`${rel} → @font-face（须包内字体）`);
    findHits(cleaned, CSS_CHROME61_BANNED).forEach((name) => compatHits.push(`${rel} → ${name}`));
  }
  check('CSS 无外部资源 / @import / 外链字体', problems.length === 0, problems.join(' | ') || 'clean');
  check('CSS 兼容 Chrome 61 基线（无 gap / :has / inset / clamp 等）', compatHits.length === 0, compatHits.join(' | ') || 'clean');
}

/* ---------- E. zip 产物 ---------- */

function readZipInfo() {
  const out = execFileSync('python', [join(HERE, 'zipinfo.py'), ZIP], { encoding: 'utf8' });
  return JSON.parse(out);
}

async function inspectZip(files) {
  if (!existsSync(ZIP)) {
    check('zip 已生成', false, '先跑 node tools/build.mjs');
    return;
  }
  let info;
  try {
    info = readZipInfo();
  } catch (err) {
    check('zip 可解析', false, String(err.message || err));
    return;
  }

  const names = info.entries.filter((e) => !e.isDir).map((e) => e.name);
  check('zip entry 使用 POSIX 分隔符', names.every((n) => !n.includes('\\')), names.join(', '));
  check('zip entry 无绝对路径 / ..', names.every((n) => !n.startsWith('/') && !n.split('/').includes('..')), 'none');
  check('index.html 位于 zip 根目录', names.filter((n) => n === 'index.html').length === 1, names.join(', '));
  check('zip 内无嵌套 index.html', names.filter((n) => n.endsWith('index.html')).length === 1, 'none');

  const junk = names.filter((n) => /\.map$|\.DS_Store$|node_modules|vite\.config|webpack\.config/.test(n));
  check('zip 内无构建垃圾', junk.length === 0, junk.join(', ') || 'none');

  const badExt = names.filter((n) => !ALLOWED_EXT.has(extname(n).toLowerCase()));
  check('zip 内文件类型全部合规', badExt.length === 0, badExt.join(', ') || 'clean');

  const distNames = files.map((f) => f.slice(DIST.length + 1).replace(/\\/g, '/')).sort();
  check('zip 内容与 dist 一致（无遗漏 / 残留）',
    JSON.stringify([...names].sort()) === JSON.stringify(distNames),
    `zip ${names.length} 项 / dist ${distNames.length} 项`);

  const audioEntries = names.filter((n) => /\.(mp3|m4a|aac|wav)$/i.test(n));
  check('包内含背景音乐文件', audioEntries.length > 0, audioEntries.join(', ') || 'none');

  const mb = info.zipSize / 1024 / 1024;
  check('zip 体积 ≤ 10 MB（硬上限）', mb <= 10, `${mb.toFixed(3)} MB`);
  check('zip 体积 ≤ 2 MB（建议值）', mb <= 2, `${mb.toFixed(3)} MB`);
}

/* ---------- F. 活动硬性要求 ---------- */

function createEvalWindow() {
  const noop = () => {};
  const stubEl = {
    addEventListener: noop, removeEventListener: noop,
    setAttribute: noop, removeAttribute: noop, getAttribute: () => '',
    querySelector: () => null, querySelectorAll: () => [],
    appendChild: noop, removeChild: noop,
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    style: { setProperty: noop },
    getContext: () => null
  };
  const win = {
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: noop,
    location: { hash: '', search: '', origin: '', pathname: '' },
    document: {
      readyState: 'loading',
      hidden: false,
      documentElement: stubEl,
      body: stubEl,
      addEventListener: noop,
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => stubEl
    }
  };
  win.window = win;
  return win;
}

async function loadRuntimeContext() {
  const context = createEvalWindow();
  vm.createContext(context);
  const bundlePath = join(DIST, 'app.bundle.js');
  if (existsSync(bundlePath)) {
    vm.runInContext(await readFile(bundlePath, 'utf8'), context);
    return context;
  }
  for (const file of ['config.js', 'idioms.js', 'poster.js', 'themes.js', 'templates.js']) {
    const path = join(DIST, file);
    if (existsSync(path)) {
      vm.runInContext(await readFile(path, 'utf8'), context);
    }
  }
  return context;
}

async function inspectEventRequirements() {
  const context = await loadRuntimeContext();
  const config = context.window.ArchiveConfig;
  if (!config) {
    check('config 模块存在', false, '缺少 ArchiveConfig');
    return;
  }

  check('主话题 ID 正确（#年度存档小工具大赏）',
    config && config.topics && config.topics.main.id === MAIN_TOPIC_ID,
    config && config.topics ? config.topics.main.id : 'missing');

  const tags = (config && config.tags) || '';
  const tagList = tags.split(',').filter(Boolean);
  const subTags = tagList.filter((id) => SUB_TOPIC_IDS.includes(id));
  check('tags 含且仅含 1 个子方向话题', subTags.length === 1, `子话题 ${subTags.length} 个：${subTags.join(', ') || '无'}`);
  check('tags = 主话题 + 子话题（英文逗号分隔）',
    tags === MAIN_TOPIC_ID + ',' + (subTags[0] || ''), tags);
  check('作品方向为 #我的2026存档',
    config && config.topics && config.topics.sub.id === SUB_TOPIC_IDS[0],
    config && config.topics ? config.topics.sub.name : 'missing');
}

/* ---------- G. 版式完整性（自己加版式时的保护） ---------- */

async function inspectTemplates() {
  const context = await loadRuntimeContext();
  const config = context.window.ArchiveConfig;
  if (!config || !context.window.ArchiveTemplates) {
    check('版式模块齐全（config / poster / templates）', false, '缺少核心模块');
    return;
  }

  const painters = (context.window.ArchiveTemplates && context.window.ArchiveTemplates.ids) || [];
  const declared = (config.templates || []).map((template) => template.id);
  const missing = declared.filter((id) => painters.indexOf(id) < 0);

  check('每个声明的版式都有对应绘制函数', missing.length === 0,
    missing.length ? `缺少绘制函数：${missing.join(', ')}` : `${declared.length} 套：${declared.join(' / ')}`);
  check('至少 2 套版式可切换', declared.length >= 2, `${declared.length} 套`);

  const keywords = config.keywords || [];
  const copyStyles = config.copyStyles || [];
  check('关键词池与文案语气已配置',
    keywords.length >= 3 && config.keywordMax >= 1 && copyStyles.length >= 3 &&
    copyStyles.every((style) => new Set(style.titles).size >= 2 && new Set(style.summaries).size >= 2 &&
      style.titles.every((line) => line.length > 0 && line.length <= config.limits.titleMax) &&
      style.summaries.every((line) => line.length > 0 && line.length <= config.limits.summaryMax)),
    `关键词 ${keywords.length} 个 / 文案语气 ${copyStyles.length} 种 / 上限 ${config.keywordMax}`);

  check('标题风格已配置且不超长',
    copyStyles.length >= 3 && copyStyles.every((style) => new Set(style.titles).size >= 2 &&
      style.titles.every((line) => line.length > 0 && line.length <= config.limits.titleMax)),
    `标题风格 ${copyStyles.length} 种：${copyStyles.map((style) => style.name).join(' / ')}`);

  const themePainters = (context.window.ArchiveTemplates && context.window.ArchiveTemplates.themeIds) || [];
  const themeIds = (config.themes || []).map((theme) => theme.id);
  const missingThemes = themeIds.filter((id) => id !== 'archive' && themePainters.indexOf(id) < 0);
  check('每个主题都有专属版式（archive 复用三套存档版式）',
    themeIds.length >= 2 && missingThemes.length === 0,
    missingThemes.length ? `缺少版式：${missingThemes.join(', ')}` : `${themeIds.length} 个主题：${themeIds.join(' / ')}`);

  const idioms = context.window.ArchiveIdioms || [];
  const words = idioms.map((item) => item.w);
  const uniqueWords = new Set(words);
  const missingStory = idioms.filter((item) => !item.s).length;
  check('称号词库 300 条且不重复、每条都有典故',
    idioms.length === 300 && uniqueWords.size === 300 && missingStory === 0,
    `${idioms.length} 条 / 去重后 ${uniqueWords.size} 条 / 缺典故 ${missingStory} 条`);

  check('称号稀有度权重已配置',
    !!config.badgeRarityWeights && config.badgeRarityWeights.SSR > 0 && config.badgeRarityWeights.R > 0,
    JSON.stringify(config.badgeRarityWeights || {}));
}

/* ---------- 汇总 ---------- */

function report() {
  let passed = 0;
  let failed = 0;
  console.log('\n=== 小红书小工具产物校验 ===\n');
  for (const item of checks) {
    console.log(`${item.ok ? '✅' : '❌'} ${item.name}`);
    console.log(`    → ${item.detail}`);
    if (item.ok) passed += 1;
    else failed += 1;
  }
  console.log(`\n${passed} 通过 / ${failed} 未通过（共 ${checks.length} 项）`);
  return failed;
}

async function main() {
  const files = await inspectStructure();
  if (files.length) {
    await inspectHtml(files);
    await inspectScripts(files);
    await inspectStyles(files);
  }
  await inspectZip(files);
  await inspectEventRequirements();
  await inspectTemplates();
  process.exit(report() === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('校验脚本异常：', err);
  process.exit(1);
});
