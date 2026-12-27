import { GameSimulation } from '../game/simulation.js';
import { GameWorld } from '../game/world.js';
import { Overlay } from './overlay.js';
import { pointerToCanvasUV } from './lib/pointer-coordinates.js';
import { createFeed } from './feed.js';

const canvas = document.getElementById('game');
const ready = dy.deferFeedReady();
if (typeof dy.setPreferredFramesPerSecond === 'function') dy.setPreferredFramesPerSecond(60);

const sim = new GameSimulation();
const world = new GameWorld(canvas);
world.setQualityLevel(1);
const overlay = new Overlay(world.renderer, canvas);
world.renderer.autoClear = false;

const shared = { world, sim, overlay };
window.__GAISHI_DY_DEBUG__ = { getState: () => ({ mode: sim.mode, timeLeft: sim.timeLeft, score: sim.score, fury: sim.fury, chicken: { x: sim.chicken.x, z: sim.chicken.z }, activeName, wanted, loading, W: overlay.W, H: overlay.H }), detail: () => (detailScene && detailScene.debug ? detailScene.debug() : null), setTime: (t) => sim.setTime(t), start: () => sim.start(), addFury: (n) => sim.setFury(sim.fury + n), activateFury: () => sim.activateFury() };
let snapshot = null;
let safeSub = null;
let wanted = 'feed';
let activeName = 'feed';
let detailScene = null;
let detailPromise = null;
let entering = false;
let paused = true;
let disposed = false;
let readySent = false;
let frameId = null;
let last = performance.now();
let loading = true;
let fontLoaded = false;
let clock = 0;

function requestDetail() {
  if (entering) return;
  entering = true;
  Promise.resolve(typeof dy.enterDetail === 'function' ? dy.enterDetail() : null).catch((err) => console.warn('[douyin] enterDetail failed', err)).finally(() => { entering = false; });
}
const feed = createFeed(shared, requestDetail);

function loadDetail() {
  if (detailScene) return Promise.resolve(detailScene);
  if (!detailPromise) {
    detailPromise = import('./scenes/detail.js').then((mod) => {
      detailScene = mod.createDetail(shared);
      if (wanted === 'detail' && !disposed) { activeName = 'detail'; detailScene.layout(snapshot); }
      return detailScene;
    }).catch((err) => { detailPromise = null; console.warn('[douyin] detail load failed', err); return null; });
  }
  return detailPromise;
}
function active() { return activeName === 'detail' && detailScene ? detailScene : feed; }
function layout() {
  const w = Math.max(1, window.innerWidth || 1);
  const h = Math.max(1, window.innerHeight || 1);
  world.resize();
  overlay.resize(w, h, window.devicePixelRatio || 1);
  if (!loading) active().layout(snapshot);
}
function syncScene() {
  if (wanted === 'feed') { activeName = 'feed'; feed.layout(snapshot); return; }
  if (detailScene) { activeName = 'detail'; detailScene.layout(snapshot); return; }
  loadDetail();
}
function loadFont() {
  if (fontLoaded) return; fontLoaded = true;
  try {
    const path = 'fonts/NotoSansSC-Subset.ttf';
    const family = typeof dy.loadFont === 'function' ? dy.loadFont(path) : null;
    if (family) { overlay.setFont(family); return; }
    if (typeof FontFace === 'function' && document.fonts) {
      const face = new FontFace('GaishiUI', 'url(' + path + ')');
      face.load().then((f) => { document.fonts.add(f); overlay.setFont(f.family || 'GaishiUI'); }).catch(() => {});
    }
  } catch { /* ignore */ }
}
function drawLoading() {
  const w = overlay.W, h = overlay.H, ctx = overlay.ctx;
  ctx.setTransform(overlay.canvas.width / w, 0, 0, overlay.canvas.height / h, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#39427a'); g.addColorStop(0.55, '#d98878'); g.addColorStop(1, '#1f5d3f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff9e9'; ctx.font = `900 ${Math.min(52, w * 0.14)}px ${overlay.fontFamily}`;
  ctx.fillText('盖世小鸡', w / 2, h * 0.42);
  ctx.fillStyle = '#ffe9b8'; ctx.font = `700 ${Math.min(18, w * 0.05)}px ${overlay.fontFamily}`;
  ctx.fillText('珍植保卫战', w / 2, h * 0.42 + Math.min(46, w * 0.13));
  ctx.fillStyle = '#cfe9e2'; ctx.font = `600 ${Math.min(13, w * 0.038)}px ${overlay.fontFamily}`;
  ctx.fillText('正在准备黄昏农场…', w / 2, h * 0.58);
  overlay.end();
}
function scheduleFrame() { if (!paused && frameId === null) frameId = requestAnimationFrame(frame); }

function frame(now) {
  frameId = null;
  if (paused || disposed) return;
  const dt = Math.max(0, Math.min(0.12, (now - last) / 1000));
  last = now; clock += dt;
  if (loading) {
    overlay.resize(Math.max(1, window.innerWidth || 1), Math.max(1, window.innerHeight || 1), window.devicePixelRatio || 1);
    drawLoading(); world.renderer.clear(); overlay.render(); scheduleFrame(); return;
  }
  const isDetail = activeName === 'detail' && detailScene;
  if (isDetail && sim.mode === 'playing') sim.update(dt);
  const events = sim.takeEvents();
  world.processEvents(events);
  world.sync(sim, dt, clock);
  world.renderer.clear();
  world.render();
  if (isDetail) {
    detailScene.update(dt, events, now);
    detailScene.drawHud(now);
  } else {
    feed.update(dt, events, now);
    feed.drawHud(now);
  }
  overlay.render();
  if (!readySent && activeName === wanted) {
    readySent = true;
    try { if (typeof ready === 'function') ready(); } catch { /* ignore */ }
    setTimeout(() => { loadFont(); loadDetail(); }, 0);
  }
  scheduleFrame();
}

let feedPid = null;
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  canvas.addEventListener(type, (event) => {
    if (paused || loading) return;
    const uv = pointerToCanvasUV(event, canvas);
    if (!uv) return;
    const x = uv.x * overlay.W, y = uv.y * overlay.H;
    const pid = event.pointerId ?? 0;
    if (activeName === 'feed' && wanted === 'feed') {
      if (type === 'pointerdown') { feedPid = pid; feed.pointerDown(x, y, pid); }
      else if (type === 'pointermove' && feedPid === pid) feed.pointerMove(x, y, pid);
      else if ((type === 'pointerup' || type === 'pointercancel') && feedPid === pid) {
        feedPid = null;
        if (type === 'pointercancel') feed.pointerCancel(); else feed.pointerUp(x, y, pid);
      }
      return;
    }
    if (activeName === 'detail' && detailScene) {
      if (type === 'pointerdown') detailScene.pointerDown(x, y, pid, event);
      else if (type === 'pointermove') detailScene.pointerMove(x, y, pid, event);
      else if (type === 'pointerup') detailScene.pointerUp(x, y, pid, event);
      else detailScene.pointerCancel();
    }
  });
}

if (typeof dy.watchSafeArea === 'function') {
  safeSub = dy.watchSafeArea((next) => { snapshot = next; console.log('[dbg-safe]', JSON.stringify(next && next.safeArea), 'loading', loading); if (!loading) layout(); });
}
if (typeof dy.onLifecycleChange === 'function') {
  dy.onLifecycleChange((state) => {
    const wasPaused = paused;
    paused = !state.visible;
    const next = state.scene === 'detail' ? 'detail' : 'feed';
    const changed = next !== wanted;
    if (changed) {
      if (wanted === 'detail' && next === 'feed' && sim.mode === 'playing') sim.pause();
      wanted = next;
    }
    if (paused) { if (frameId !== null) cancelAnimationFrame(frameId); frameId = null; return; }
    if (wasPaused) last = performance.now();
    if (changed || activeName !== wanted) syncScene();
    scheduleFrame();
  });
}
window.addEventListener('resize', () => {
  if (safeSub && safeSub.supportsChanges && typeof dy.refreshSafeArea === 'function') snapshot = dy.refreshSafeArea();
  if (!loading) layout();
});
function dispose() {
  if (disposed) return; disposed = true;
  if (frameId !== null) cancelAnimationFrame(frameId); frameId = null;
  if (safeSub && safeSub.unsubscribe) safeSub.unsubscribe();
  overlay.dispose(); world.renderer.dispose();
  try { if (typeof dy.disposePlatform === 'function') dy.disposePlatform({ sceneOnly: false }); } catch { /* ignore */ }
}
window.addEventListener('pagehide', (event) => { if (event && event.persisted) return; dispose(); });
window.addEventListener('pageshow', (event) => { if (!event || !event.persisted || disposed) return; paused = false; last = performance.now(); scheduleFrame(); });

(async () => {
  layout();
  overlay.resize(Math.max(1, window.innerWidth || 1), Math.max(1, window.innerHeight || 1), window.devicePixelRatio || 1);
  loading = false;
  layout();
  syncScene();
  last = performance.now();
  paused = false;
  scheduleFrame();
})();
