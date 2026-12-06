// tools/build.mjs
//
// 一键产出可上传的小工具 zip：
//   1) 清空 dist/，把 src/ 静态资源拷贝过去，并将 index.html 引用的 23 个经典脚本
//      按声明顺序合并为单个 dist/app.bundle.js（零依赖、ES2017 经典脚本，减少冷启动 IO）
//   2) 用 Python（pack.py）打 zip —— 强制 POSIX 分隔符，PowerShell 的 Compress-Archive 会写 "\" 被拒
//   3) 跑 validate.mjs 校验（本地规范 + 官方能力清单 + CSS Chrome 61 兼容 + 活动硬性要求）
//
// 用法：node tools/build.mjs [--with-test]

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, copyFileSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const ZIP = join(ROOT, 'archive-2026-xhs-tool.zip');

function step(index, total, message) {
  console.log(`\n[${index}/${total}] ${message}`);
}

function buildDist() {
  if (existsSync(DIST)) rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  const htmlPath = join(SRC, 'index.html');
  if (!existsSync(htmlPath)) throw new Error('src/ 下缺少 index.html');
  const html = readFileSync(htmlPath, 'utf8');

  /* 按 index.html 声明顺序提取脚本并合并为单个经典脚本 app.bundle.js */
  const scriptRe = /<script\s+src="\.\/([^"]+\.js)"><\/script>/g;
  const scriptFiles = [];
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    scriptFiles.push(match[1]);
  }
  if (!scriptFiles.length) throw new Error('index.html 未引用任何脚本');

  const bundledSet = new Set(scriptFiles);
  const chunks = scriptFiles.map((name) => {
    const content = readFileSync(join(SRC, name), 'utf8');
    return `/* === ${name} === */\n${content.trim()}\n`;
  });
  writeFileSync(join(DIST, 'app.bundle.js'), chunks.join('\n;\n'), 'utf8');
  console.log(`  bundled ${scriptFiles.length} scripts → app.bundle.js`);

  let firstReplaced = false;
  const outHtml = html.replace(/\s*<script\s+src="\.\/[^"]+\.js"><\/script>/g, () => {
    if (!firstReplaced) {
      firstReplaced = true;
      return '\n  <script src="./app.bundle.js"></script>';
    }
    return '';
  });
  writeFileSync(join(DIST, 'index.html'), outHtml, 'utf8');
  console.log('  wrote index.html (single bundle script)');

  const entries = readdirSync(SRC, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name === 'index.html' || bundledSet.has(entry.name)) continue;
    copyFileSync(join(SRC, entry.name), join(DIST, entry.name));
    console.log(`  copied ${entry.name}`);
  }
}

function main() {
  const withTest = process.argv.includes('--with-test');

  step(1, withTest ? 4 : 3, 'src/ → dist/（脚本单文件合并）');
  buildDist();

  step(2, withTest ? 4 : 3, 'dist/ → zip（Python zipfile，POSIX 路径）');
  execFileSync('python', [join(HERE, 'pack.py'), DIST, ZIP], { stdio: 'inherit' });

  step(3, withTest ? 4 : 3, '校验产物');
  try {
    execFileSync(process.execPath, [join(HERE, 'validate.mjs')], { stdio: 'inherit' });
  } catch (err) {
    console.error('\n❌ 校验未通过，禁止上传。修完再重新打包。');
    process.exit(1);
  }

  if (withTest) {
    step(4, 4, '浏览器自测（需要 puppeteer-core + Chrome/Edge）');
    try {
      execFileSync(process.execPath, [join(HERE, 'shot.mjs')], { stdio: 'inherit' });
    } catch (err) {
      console.error('\n❌ 自测未通过，禁止上传。');
      process.exit(1);
    }
  }

  const sizeKb = statSync(ZIP).size / 1024;
  console.log(`\n✅ 可上传：${ZIP}（${sizeKb.toFixed(1)} KB）`);
}

try {
  main();
} catch (err) {
  console.error('\n❌ 构建失败：', err.message || err);
  process.exit(1);
}
