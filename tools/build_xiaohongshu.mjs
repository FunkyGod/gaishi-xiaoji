// 构建小红书小工具离线包：node tools/build_xiaohongshu.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'publish', 'xiaohongshu');
const build = path.join(root, 'dist', 'xhs-build');
const VER = '1.0.0';
if (!fs.existsSync(path.join(build, 'app.js')) || process.argv.includes('--build')) {
  execFileSync('npx', ['vite', 'build', '--config', 'vite.xhs.config.js'], { cwd: root, stdio: 'inherit', shell: true });
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
fs.mkdirSync(path.join(out, 'art'), { recursive: true });
let js = fs.readFileSync(path.join(build, 'app.js'), 'utf8');
js = js.replaceAll('typeof fetch', 'typeof __xhsNoNet').replaceAll('fetch(', '__xhsNoNet(');
js = js.replaceAll('XMLHttpRequest', '__xhsNoXHR');
fs.writeFileSync(path.join(out, 'assets', 'app.js'), js);
const cssFile = fs.readdirSync(path.join(build, 'assets')).find((f) => f.endsWith('.css'));
let css = fs.readFileSync(path.join(build, 'assets', cssFile), 'utf8');
// Chrome 61 fallbacks: expand inset shorthand; add 100vh before dvh; replace absolute art paths
css = css.replace(/inset:\s*([^;]+);/g, (m, v) => `top:${v};right:${v};bottom:${v};left:${v};`);
css = css.replace(/height:\s*([^;]*?)dvh/g, 'height:$1vh;height:$1dvh');
css = css.replace(/min-height:\s*([^;]*?)dvh/g, 'min-height:$1vh;min-height:$1dvh');
css = css.replaceAll('/art/app-icon.png', 'art/app-icon.webp').replaceAll('../art/app-icon.png', 'art/app-icon.webp').replaceAll('art/app-icon.png', 'art/app-icon.webp');
fs.writeFileSync(path.join(out, 'assets', 'app.css'), css);
fs.copyFileSync(path.join(root, 'publish', 'common', 'art', 'key-art.webp'), path.join(out, 'art', 'key-art.webp'));
fs.copyFileSync(path.join(root, 'publish', 'common', 'art', 'app-icon.webp'), path.join(out, 'art', 'app-icon.webp'));
// data.js: offline stubs
fs.writeFileSync(path.join(out, 'data.js'),
  'window.__xhsNoNet=function(){return Promise.reject(new Error("offline"));};\n' +
  'window.__xhsNoXHR=function(){throw new Error("offline");};\n');
// index.html
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html
  .replace(/\s*<script type="module"[^>]*><\/script>/g, '')
  .replace(/\s*<link rel="icon"[^>]*>/g, '')
  .replace(/\s*<link rel="apple-touch-icon"[^>]*>/g, '')
  .replaceAll('src="/art/key-art.png"', 'src="./art/key-art.webp"')
  .replaceAll('href="/art/app-icon.png"', 'href="./art/app-icon.webp"')
  .replace('<body>', `<body>
    <div id="boot-splash" aria-label="正在加载盖世小鸡">
      <div class="boot-card">
        <div class="boot-title">盖世小鸡</div>
        <div class="boot-sub">珍植保卫战</div>
        <div class="boot-tip">拖动小鸡自动啄虫 · 60 秒守护五株珍植</div>
        <div class="boot-loading">正在准备农场…</div>
      </div>
    </div>`)
  .replace('</head>', '    <link rel="icon" href="data:," />\n    <link rel="stylesheet" href="./assets/app.css" />\n  </head>')
  .replace('</body>', '    <script src="./data.js"></script>\n    <script src="./assets/app.js"></script>\n  </body>');
fs.writeFileSync(path.join(out, 'index.html'), html);
// boot splash css
const bootCss = `
#boot-splash{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:linear-gradient(180deg,#3a4f9c 0%,#e98a8a 52%,#2f7d4e 100%);transition:opacity .35s ease;padding:24px;text-align:center}
#boot-splash.hide{opacity:0;pointer-events:none}
#boot-splash .boot-card{background:rgba(16,62,54,.86);border:2px solid rgba(255,222,150,.75);border-radius:22px;padding:28px 22px;max-width:320px;box-shadow:0 18px 40px rgba(0,0,0,.35)}
#boot-splash .boot-title{font-size:40px;font-weight:900;color:#fff9e9;letter-spacing:4px;text-shadow:0 3px 0 #103e36}
#boot-splash .boot-sub{margin-top:8px;display:inline-block;background:#c43e2c;color:#fff3da;border:1px solid #ffde96;border-radius:999px;padding:5px 16px;font-size:16px;font-weight:700}
#boot-splash .boot-tip{margin-top:16px;color:#ffe9b8;font-size:13px;line-height:1.7}
#boot-splash .boot-loading{margin-top:10px;color:#b9e4d3;font-size:12px}
`;
fs.writeFileSync(path.join(out, 'assets', 'app.css'), css + bootCss);
// zip
function crc32(buf){let c=0xffffffff;for(let i=0;i<buf.length;i++){c^=buf[i];for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);}return (c^0xffffffff)>>>0;}
function makeZip(entries){const chunks=[],central=[];let offset=0;for(const {name,data} of entries){const nb=Buffer.from(name,'utf8');const content=Buffer.isBuffer(data)?data:Buffer.from(data,'utf8');const comp=zlib.deflateRawSync(content,{level:9});const crc=crc32(content);const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(comp.length,18);local.writeUInt32LE(content.length,22);local.writeUInt16LE(nb.length,26);chunks.push(local,nb,comp);central.push({nb,crc,csize:comp.length,usize:content.length,offset});offset+=30+nb.length+comp.length;}const cc=[];let cs=0;for(const e of central){const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(0x031e,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x0800,8);c.writeUInt16LE(8,10);c.writeUInt32LE(e.crc,16);c.writeUInt32LE(e.csize,20);c.writeUInt32LE(e.usize,24);c.writeUInt16LE(e.nb.length,28);c.writeUInt32LE(e.offset,42);cc.push(c,e.nb);cs+=46+e.nb.length;}const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(central.length,8);end.writeUInt16LE(central.length,10);end.writeUInt32LE(cs,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,...cc,end]);}
function zipDir(dir){const entries=[];const walk=(d,rel)=>{for(const name of fs.readdirSync(d).sort()){const f=path.join(d,name);const r=rel?`${rel}/${name}`:name;if(fs.statSync(f).isDirectory())walk(f,r);else entries.push({name:r,data:fs.readFileSync(f)});}};walk(dir,'');return makeZip(entries);}
const zipPath = path.join(root, 'publish', `gaishi-xiaoji-xhs-${VER}.zip`);
fs.writeFileSync(zipPath, zipDir(out));
let size=0,count=0;const walk=(d)=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else{size+=fs.statSync(p).size;count++;}}};walk(out);
console.log(`xiaohongshu built: ${count} files, ${(size/1048576).toFixed(2)} MiB dir, zip ${(fs.statSync(zipPath).size/1048576).toFixed(2)} MiB -> ${zipPath}`);
