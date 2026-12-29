/**
 * 构建 TapTap 开发者平台 H5 包（仅此包启用可选激励视频入口）。
 * 产出：publish/taptap-platform/gaishi-xiaoji/ 与 publish/taptap-platform/gaishi-xiaoji-h5.zip
 * 不修改主版本 dist/、release/ 冻结包或其他平台包。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist-taptap');
const commonArtDir = path.join(root, 'publish', 'common', 'art');
const platformDir = path.join(root, 'publish', 'taptap-platform');
const outDir = path.join(platformDir, 'gaishi-xiaoji');

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32', ...opts });
  if (res.status !== 0) throw new Error(`${cmd} ${args.join(' ')} exited with ${res.status}`);
}

// 1) 独立 Vite 构建
run('npx', ['vite', 'build', '--config', 'vite.taptap.config.js']);

// 2) 压缩美术资源（复用已生成的 WebP；缺失时重新生成）
if (!fs.existsSync(path.join(commonArtDir, 'key-art.webp')) || !fs.existsSync(path.join(commonArtDir, 'app-icon.webp'))) {
  run('python', ['tools/compress_art.py']);
}

// 3) 整理产物目录
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'art'), { recursive: true });
for (const name of ['art', 'assets']) {
  const src = path.join(distDir, name);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.join(outDir, name), { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const from = path.join(src, entry);
    const to = path.join(outDir, name, entry);
    if (fs.statSync(from).isFile()) {
      if (name === 'art' && entry.endsWith('.png')) continue;
      fs.copyFileSync(from, to);
    }
  }
}
for (const entry of fs.readdirSync(distDir)) {
  if (entry === 'art' || entry === 'assets') continue;
  const from = path.join(distDir, entry);
  const to = path.join(outDir, entry);
  if (fs.statSync(from).isFile()) fs.copyFileSync(from, to);
}
for (const name of ['key-art.webp', 'app-icon.webp']) {
  fs.copyFileSync(path.join(commonArtDir, name), path.join(outDir, 'art', name));
}

// 4) 资源引用替换为 WebP（与既有 H5 包一致）
const textExt = new Set(['.html', '.js', '.css']);
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (textExt.has(path.extname(entry.name))) {
      let text = fs.readFileSync(full, 'utf8');
      const next = text
        .replace(/art\/key-art\.png/g, 'art/key-art.webp')
        .replace(/art\/app-icon\.png/g, 'art/app-icon.webp');
      if (next !== text) fs.writeFileSync(full, next);
    }
  }
}
walk(outDir);

// 5) 仅此渠道包注入可选激励视频脚本（宿主自动注入 window.tap）
fs.copyFileSync(path.join(root, 'src', 'taptap-ad.js'), path.join(outDir, 'taptap-ad.js'));
const indexPath = path.join(outDir, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
if (!html.includes('taptap-ad.js')) {
  const marker = '<script type="module"';
  const pos = html.indexOf(marker);
  if (pos < 0) throw new Error('module script tag not found in index.html');
  html = html.slice(0, pos) + '<script src="./taptap-ad.js" defer></script>\n    ' + html.slice(pos);
  fs.writeFileSync(indexPath, html);
}

// 6) 打包 zip 并输出清单
run('python', ['tools/package_taptap_h5.py']);
