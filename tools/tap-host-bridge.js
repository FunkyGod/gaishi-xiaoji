/*
 * TapTap Play host bridge for 《盖世小鸡 · 珍植保卫战》
 * classic script; postMessage only (__h host -> __g game); feedStore localStorage shim;
 * safe area CSS vars --tap-t/b/r/l; ready + state heartbeat.
 */
(function () {
  'use strict';
  var IN_FEED = window.parent !== window;
  var host = { inFeed: IN_FEED, mode: 'human', running: !IN_FEED, muted: false, safe: { top: 0, bottom: 0, right: 0, left: 0 }, ready: false };
  window.__TAP_PLAY__ = host;
  function send(type, payload) {
    if (!IN_FEED) return;
    try {
      var msg = { __g: 1, type: type };
      if (payload) for (var k in payload) if (Object.prototype.hasOwnProperty.call(payload, k)) msg[k] = payload[k];
      parent.postMessage(msg, '*');
    } catch (e) {}
  }
  var feedStore = {};
  if (IN_FEED) {
    try { feedStore = (JSON.parse(window.name || '{}').feedStore) || {}; } catch (e) { feedStore = {}; }
    var shim = {
      getItem: function (key) { return Object.prototype.hasOwnProperty.call(feedStore, key) ? feedStore[key] : null; },
      setItem: function (key, val) { feedStore[key] = String(val); send('store', { data: feedStore }); },
      removeItem: function (key) { delete feedStore[key]; send('store', { data: feedStore }); },
      clear: function () { feedStore = {}; send('store', { data: feedStore }); },
      key: function (i) { var keys = Object.keys(feedStore); return i >= 0 && i < keys.length ? keys[i] : null; }
    };
    try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return shim; } }); }
    catch (e) { try { window.localStorage = shim; } catch (e2) {} }
  }
  function applySafe(s) {
    s = s || {};
    host.safe = { top: Number(s.top) || 0, bottom: Number(s.bottom) || 0, right: Number(s.right) || 0, left: Number(s.left) || 0 };
    var st = document.documentElement.style;
    st.setProperty('--tap-t', host.safe.top + 'px');
    st.setProperty('--tap-b', host.safe.bottom + 'px');
    st.setProperty('--tap-r', host.safe.right + 'px');
    st.setProperty('--tap-l', host.safe.left + 'px');
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  }
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || m.__h !== 1 || (IN_FEED && e.source !== window.parent)) return;
    if (m.type === 'init') { if (m.safe) applySafe(m.safe); host.mode = m.mode || 'human'; host.muted = !!m.muted; }
    else if (m.type === 'run') host.running = !!m.on;
    else if (m.type === 'mode') host.mode = m.mode || 'human';
    else if (m.type === 'safe') applySafe(m.safe || {});
    else if (m.type === 'mute') host.muted = !!m.muted;
  });
  var readyTries = 0;
  function markReady() {
    if (host.ready) return;
    var booted = Boolean(window.__GAISHI_DEBUG__) && Boolean(document.querySelector('[data-testid="start-screen"]'));
    if (!booted && readyTries++ < 150) { setTimeout(markReady, 80); return; }
    host.ready = true;
    send('ready', { state: 'start' });
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(markReady, 0);
  else window.addEventListener('DOMContentLoaded', markReady);
  setInterval(function () {
    if (!IN_FEED || !host.ready || !host.running) return;
    var state = 'start';
    try { var s = window.__GAISHI_DEBUG__ && window.__GAISHI_DEBUG__.getState(); if (s) state = s.mode === 'menu' ? 'start' : s.mode; } catch (e) {}
    send('state', { state: state });
  }, 1000);
})();
