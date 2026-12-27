// 构建 TapTap Play 社区版适配包：node tools/build_taptap_play.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const out = path.join(root, 'publish', 'taptap-play');
fs.mkdirSync(out, { recursive: true });
for (const e of fs.readdirSync(out)) { try { fs.rmSync(path.join(out, e), { recursive: true, force: true }); } catch (err) { console.warn('clean skip', e, err.code); } }
fs.mkdirSync(path.join(out, 'locales'), { recursive: true });
fs.cpSync(dist, out, { recursive: true });
const commonArt = path.join(root, 'publish', 'common', 'art');
fs.mkdirSync(path.join(out, 'art'), { recursive: true });
fs.copyFileSync(path.join(commonArt, 'key-art.webp'), path.join(out, 'art', 'key-art.webp'));
fs.copyFileSync(path.join(commonArt, 'app-icon.webp'), path.join(out, 'art', 'app-icon.webp'));
fs.rmSync(path.join(out, 'art', 'key-art.png'), { force: true });
fs.rmSync(path.join(out, 'art', 'app-icon.png'), { force: true });
fs.copyFileSync(path.join(root, 'tools', 'tap-host-bridge.js'), path.join(out, 'tap-host-bridge.js'));
fs.copyFileSync(path.join(root, 'publish', 'materials', 'cover-600x800.webp'), path.join(out, 'cover.webp'));
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = html.replaceAll('art/key-art.png', 'art/key-art.webp').replaceAll('art/app-icon.png', 'art/app-icon.webp');
let css = fs.readFileSync(path.join(out, 'assets', 'index-Dq2I_KFZ.css'), 'utf8');
fs.writeFileSync(path.join(out, 'assets', 'index-Dq2I_KFZ.css'), css.replaceAll('art/app-icon.png', 'art/app-icon.webp'));
const inject = `<style id="tap-play-safe">
:root{--tap-t:0px;--tap-b:0px;--tap-r:0px;--tap-l:0px}
:root{--safe-top:calc(env(safe-area-inset-top,0px) + var(--tap-t));--safe-bottom:calc(env(safe-area-inset-bottom,0px) + var(--tap-b))}
#app{padding-left:var(--tap-l);padding-right:var(--tap-r)}
.topbar{top:calc(10px + var(--tap-t))}
.fury-wrap{bottom:calc(22px + var(--tap-b))}
.sound-btn{bottom:calc(22px + var(--tap-b))}
.start-content{padding-top:calc(var(--tap-t));padding-bottom:calc(var(--tap-b))}
.result-card,.pause-card{max-height:calc(100dvh - 24px - var(--tap-t) - var(--tap-b));overflow:auto}
</style>
<script src="./tap-host-bridge.js"></script>
`;
html = html.replace(/\s*<link rel="manifest"[^>]*>/g, '');
html = html.replace('</head>', inject + '</head>');
fs.writeFileSync(path.join(out, 'index.html'), html);
const game = {
  title: '盖世小鸡 · 珍植保卫战',
  slug: 'gaishi-xiaoji',
  desc: '60 秒竖屏 3D 农场守护：拖动功夫小鸡自动啄虫，守住五株珍植，蓄满功夫放金翅旋风！',
  category: 'casual',
  tags: ['消除', '守护', '休闲', '3D'],
  howto: [
    '按住并拖动屏幕：小鸡跟着手指移动，靠近虫子会自动啄击',
    '虫子会落地后爬向五株珍植并啃咬，及时赶去救下它们',
    '啄虫积攒功夫值，蓄满后点右下角「功夫」放金翅旋风',
    '60 秒结束时少受伤的珍植更盛放；最后一株有根脉守护保底',
  ],
  hint: '拖动小鸡自动啄虫，满槽放旋风',
  inputs: ['drag', 'tap', 'mouse', 'keyboard'],
  platforms: ['mobile', 'desktop'],
  orientation: 'portrait',
  cover: 'cover.webp',
  poster: '#163e36',
  mark: '🐤',
  ai: false,
  devModel: 'undisclosed',
};
fs.writeFileSync(path.join(out, 'game.json'), JSON.stringify(game, null, 2) + '\n');
const langs = {
  'zh-CN': { title: game.title, desc: game.desc, howto: game.howto, hint: game.hint, tags: game.tags },
  'zh-TW': { title: '蓋世小雞 · 珍植保衛戰', desc: '60 秒直屏 3D 農場守護小遊戲：拖動功夫小雞自動啄蟲，守住五株珍植，蓄滿功夫放金翅旋風！', hint: '拖動小雞自動啄蟲，滿槽放旋風' },
  en: { title: 'Kung Fu Chick', desc: 'A 60-second portrait 3D farm defense game: drag the kung-fu chick to peck bugs, protect five rare plants, and unleash a golden whirlwind!', hint: 'Drag to peck bugs, unleash the whirlwind' },
  ja: { title: 'カンフーひよこ · 珍種植物を守れ', desc: '60秒の縦画面3Dファーム防衛ゲーム。ひよこをドラッグして虫をつつき、5株の珍しい植物を守り、満タンで旋風を放とう！', hint: 'ドラッグで虫をつつく、満タンで旋風' },
  ko: { title: '쿵푸 병아리 · 진귀 식물 지키기', desc: '60초 세로형 3D 농장 수호 게임. 병아리를 드래그해 벌레를 쪼고 다섯 그루의 진귀한 식물을 지키며 회오리를 발동하세요!', hint: '드래그로 벌레를 쪼고 회오리 발동' },
  es: { title: 'Pollito Kung Fu', desc: 'Juego 3D vertical de 60 segundos: arrastra al pollito para picotear insectos, protege cinco plantas raras y desata un torbellino dorado.', hint: 'Arrastra para picotear y lanza el torbellino' },
  fr: { title: 'Poussin Kung Fu', desc: 'Jeu 3D vertical de 60 secondes : glissez le poussin pour picorer les insectes, protégez cinq plantes rares et déclenchez une tornade dorée.', hint: 'Glissez pour picorer, lancez la tornade' },
  de: { title: 'Kung-Fu-Küken', desc: '60-Sekunden-3D-Spiel im Hochformat: Ziehe das Küken zum Picken, schütze fünf seltene Pflanzen und entfessle einen goldenen Wirbelwind.', hint: 'Ziehen zum Picken, Wirbelwind entfesseln' },
  'pt-BR': { title: 'Pintinho Kung Fu', desc: 'Jogo 3D vertical de 60 segundos: arraste o pintinho para bicar insetos, proteja cinco plantas raras e solte um redemoinho dourado.', hint: 'Arraste para bicar e solte o redemoinho' },
  ru: { title: 'Кунг-фу цыплёнок', desc: 'Вертикальная 3D-игра на 60 секунд: веди цыплёнка, клюй жуков, защищай пять редких растений и выпускай золотой вихрь.', hint: 'Тяни, чтобы клевать; запусти вихрь' },
  id: { title: 'Anak Ayam Kung Fu', desc: 'Game 3D potret 60 detik: seret anak ayam untuk mematuk serangga, lindungi lima tanaman langka, dan lepaskan pusaran emas.', hint: 'Seret untuk mematuk, lepaskan pusaran' },
  th: { title: 'ลูกเจี๊ยบกังฟู', desc: 'เกม 3D แนวตั้ง 60 วินาที: ลากลูกเจี๊ยบจิกแมลง ปกป้องพืชหายากห้าต้น และปล่อยพายุหมุนทองคำ', hint: 'ลากเพื่อจิก ปล่อยพายุหมุน' },
  vi: { title: 'Gà Con Kung Fu', desc: 'Game 3D dọc 60 giây: kéo chú gà con mổ côn trùng, bảo vệ năm cây quý và tung cơn lốc vàng.', hint: 'Kéo để mổ, tung cơn lốc' },
  ar: { title: 'كتكوت الكونغ فو', desc: 'لعبة ثلاثية الأبعاد عمودية لمدة 60 ثانية: اسحب الكتكوت لينقر الحشرات واحمِ خمس نباتات نادرة وأطلق إعصارًا ذهبيًا.', hint: 'اسحب للنقر وأطلق الإعصار' },
};
for (const [lang, m] of Object.entries(langs)) {
  const pack = { _meta: { title: m.title, desc: m.desc, howto: m.howto || game.howto, hint: m.hint, ...(m.tags ? { tags: m.tags } : {}) }, ui: { retryLevel: lang === 'en' ? 'Play again' : '再来一局', levelProgress: '得分 {score}', statusProgress: '得分 {score}' } };
  fs.writeFileSync(path.join(out, 'locales', `${lang}.json`), JSON.stringify(pack, null, 2) + '\n');
}
let size = 0, count = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { size += fs.statSync(p).size; count++; } } };
walk(out);
console.log(`taptap-play built: ${count} files, ${size} B (${(size / 1048576).toFixed(2)} MiB) -> ${out}`);
