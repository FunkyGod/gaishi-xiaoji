// 构建抖音小站工程：node tools/build_douyin.mjs [--build]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'publish', 'douyin');
const build = path.join(root, 'dist', 'douyin-build');
if (!fs.existsSync(path.join(build, 'main.js')) || process.argv.includes('--build')) {
  execFileSync('npx', ['vite', 'build', '--config', 'vite.douyin.config.js'], { cwd: root, stdio: 'inherit', shell: true });
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'scenes'), { recursive: true });
fs.mkdirSync(path.join(out, 'game'), { recursive: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
fs.mkdirSync(path.join(out, '.dy'), { recursive: true });
fs.copyFileSync(path.join(build, 'main.js'), path.join(out, 'main.js'));
fs.copyFileSync(path.join(build, 'scenes', 'feed.js'), path.join(out, 'scenes', 'feed.js'));
fs.copyFileSync(path.join(build, 'scenes', 'detail.js'), path.join(out, 'scenes', 'detail.js'));
for (const f of fs.readdirSync(path.join(build, 'game'))) fs.copyFileSync(path.join(build, 'game', f), path.join(out, 'game', f));
const tpl = path.join(root, 'vendor', 'douyin');
for (const f of ['douyin-interact-bridge-sdk.js', 'pointer-coordinates.js', 'safe-layout.js']) fs.copyFileSync(path.join(tpl, f), path.join(out, f));
fs.copyFileSync(path.join(tpl, 'fonts', 'NotoSansSC-Subset.ttf'), path.join(out, 'fonts', 'NotoSansSC-Subset.ttf'));
fs.copyFileSync(path.join(tpl, 'fonts', 'OFL-NotoSansSC.txt'), path.join(out, 'fonts', 'OFL-NotoSansSC.txt'));
fs.copyFileSync(path.join(tpl, '.dy', 'dy.d.ts'), path.join(out, '.dy', 'dy.d.ts'));
fs.writeFileSync(path.join(out, 'openplay.json'), JSON.stringify({ detailEntry: 'scenes/detail.js', orientation: 'portrait', feedOrientation: 'portrait', customDetailEntryButton: true }, null, 2) + '\n');
const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
  <meta name="openplay-orientation" content="portrait">
  <meta name="theme-color" content="#163e36">
  <title>盖世小鸡 · 珍植保卫战</title>
  <style>
    html, body { margin: 0; height: 100%; width: 100%; overflow: hidden; background: linear-gradient(180deg, #39427a 0%, #d98878 48%, #2f7d4e 100%); touch-action: none; -webkit-user-select: none; user-select: none; }
    canvas#game { display: block; width: 100%; height: 100%; touch-action: none; }
  </style>
  <script src="douyin-interact-bridge-sdk.js"></script>
</head>
<body>
  <canvas id="game" aria-label="盖世小鸡 · 珍植保卫战"></canvas>
  <script type="module" src="main.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), html);
let total = 0, count = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { total += fs.statSync(p).size; count++; } } };
walk(out);
console.log(`douyin project built: ${count} files, ${(total / 1048576).toFixed(2)} MiB -> ${out}`);
