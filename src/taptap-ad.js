/*
 * TapTap 开发者平台 H5 · 可选激励视频入口（仅此渠道包加载）
 * - 官方接入依据：taptap-cli development docs ads / tap.createRewardedVideoAd
 *   - 宿主在页面加载阶段自动注入全局 window.tap，无需引入外部 SDK
 *   - 激励视频必须由玩家主动点击观看；仅 onClose 回调 isEnded === true 时发奖
 *   - 加载/展示失败、提前退出、无 SDK 均静默降级，不阻断主玩法
 * - 广告配置来自 taptap-cli development template ad-manager（app 1222025 / space 1065042 / portrait）
 * - 奖励：每日 1 次「开局护盾」，完整观看后进入下一局，抵挡一次虫咬；不影响正常游玩与免费内容
 */
(function () {
  'use strict';

  var AD_CONFIG = Object.freeze({
    appId: '1222025',
    spaceId: '1065042',
    orientation: 'portrait',
  });
  var DAY_KEY = 'gaishi-taptap-ad-shield-date';
  var PENDING_KEY = 'gaishi-taptap-ad-shield-pending';

  function hasSdk() {
    return (
      typeof window.tap !== 'undefined' &&
      window.tap &&
      typeof window.tap.createRewardedVideoAd === 'function'
    );
  }

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      if (value === null || value === undefined) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, String(value));
    } catch (err) {
      /* storage unavailable: degrade to in-memory state */
    }
  }

  function todayKey() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function adErrorCode(err) {
    if (!err) return 0;
    var raw = err.errCode !== undefined ? err.errCode : err.errno;
    var n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  if (!hasSdk()) {
    // 无 TapTap SDK（普通浏览器 / 非 TapTap 容器）时不展示任何广告入口
    window.__GAISHI_AD_STATUS__ = { enabled: false, reason: 'no-sdk' };
    return;
  }

  window.__GAISHI_AD_STATUS__ = { enabled: true, config: AD_CONFIG };

  var state = {
    claimedToday: storageGet(DAY_KEY) === todayKey(),
    pending: storageGet(PENDING_KEY) === '1',
    busy: false,
    ready: false,
  };

  var rewarded = null;
  var closeHandlerInstalled = false;
  var pendingResolve = null;
  var pendingReject = null;
  var showing = false;

  function createRewarded() {
    if (rewarded) return rewarded;
    rewarded = window.tap.createRewardedVideoAd({
      adUnitId: AD_CONFIG.spaceId,
      orientation: AD_CONFIG.orientation,
    });
    return rewarded;
  }

  function settle(result) {
    var resolve = pendingResolve;
    pendingResolve = null;
    pendingReject = null;
    if (resolve) resolve(Boolean(result && result.isEnded));
  }

  function failPending(err) {
    var reject = pendingReject;
    pendingResolve = null;
    pendingReject = null;
    if (reject) reject(err);
  }

  function installHandlers(ad) {
    if (closeHandlerInstalled) return;
    closeHandlerInstalled = true;
    ad.onClose(function (result) {
      settle(result);
    });
    if (typeof ad.onError === 'function') {
      ad.onError(function (err) {
        failPending(err);
      });
    }
  }

  function showRewarded() {
    if (showing) return Promise.reject(new Error('rewarded ad is already showing'));
    showing = true;
    var ad;
    try {
      ad = createRewarded();
    } catch (err) {
      showing = false;
      return Promise.reject(err);
    }
    return Promise.resolve()
      .then(function () {
        return ad.load();
      })
      .then(function () {
        installHandlers(ad);
        return new Promise(function (resolve, reject) {
          pendingResolve = resolve;
          pendingReject = reject;
          Promise.resolve()
            .then(function () {
              return ad.show();
            })
            .catch(function (err) {
              if (pendingReject === reject) {
                pendingResolve = null;
                pendingReject = null;
              }
              reject(err);
            });
        });
      })
      .then(
        function (ended) {
          showing = false;
          return ended;
        },
        function (err) {
          showing = false;
          throw err;
        }
      );
  }

  function whenBridge(callback, attempt) {
    var tries = attempt || 0;
    if (window.__GAISHI_REWARD_BRIDGE__) {
      callback(window.__GAISHI_REWARD_BRIDGE__);
      return;
    }
    if (tries > 250) return;
    setTimeout(function () {
      whenBridge(callback, tries + 1);
    }, 20);
  }

  function refreshUi() {
    if (!state.ready || !state.ui) return;
    var today = todayKey();
    if (state.claimedToday && storageGet(DAY_KEY) !== today) {
      state.claimedToday = false;
    }
    var btn = state.ui.btn;
    var label = state.ui.label;
    var note = state.ui.note;

    if (state.busy) {
      btn.disabled = true;
      label.textContent = '正在加载视频…';
      note.textContent = '完整观看后护盾才会生效';
      return;
    }
    if (state.pending) {
      btn.disabled = true;
      label.textContent = '今日护盾已就绪';
      note.textContent = '开始守护后自动生效，可抵挡一次虫咬';
      return;
    }
    if (state.claimedToday) {
      btn.disabled = true;
      label.textContent = '今日护盾已领取';
      note.textContent = '明天再来，每日 1 次自愿观看';
      return;
    }
    btn.disabled = false;
    label.textContent = '看视频领今日护盾';
    note.textContent = '自愿观看 · 每日 1 次 · 完整观看后生效';
  }

  function setStatus(text, isError) {
    if (!state.ui || !state.ui.note) return;
    state.ui.note.textContent = text;
    state.ui.note.classList.toggle('is-error', !!isError);
  }

  function grantReward(bridge) {
    state.claimedToday = true;
    state.pending = true;
    storageSet(DAY_KEY, todayKey());
    storageSet(PENDING_KEY, '1');
    var result = bridge.grantShield(1);
    window.__GAISHI_AD_STATUS__.rewarded = {
      date: todayKey(),
      pending: true,
      pendingTotal: result,
    };
    refreshUi();
  }

  function handleClick() {
    if (state.busy || state.pending || state.claimedToday) return;
    ensureBridge(function (bridge) {
      if (state.busy || state.pending || state.claimedToday) return;
      state.busy = true;
      refreshUi();
      setStatus('正在加载激励视频…', false);
      showRewarded().then(
        function (ended) {
          state.busy = false;
          if (ended) {
            grantReward(bridge);
            setStatus('奖励已发放：开局护盾已就绪！', false);
            try {
              if (window.__GAISHI_DEBUG__ && typeof window.__GAISHI_DEBUG__.start === 'function') {
                /* 仅通知，不自动开始；玩家仍自行点击「开始守护」 */
              }
            } catch (err) {
              /* noop */
            }
          } else {
            refreshUi();
            setStatus('未完整观看，未获得护盾；不影响正常游玩', true);
          }
        },
        function (err) {
          state.busy = false;
          refreshUi();
          var code = adErrorCode(err);
          if (code === 1004) setStatus('暂时没有可播放的视频，稍后再试', true);
          else setStatus('视频暂不可用，不影响正常游玩', true);
        }
      );
    });
  }

  function ensureBridge(callback) {
    whenBridge(function (bridge) {
      if (state.pending && typeof bridge.grantShield === 'function') {
        // 页面刷新后把未使用的护盾重新挂到下一局
        if (!bridge.getShieldPending()) bridge.grantShield(1);
      }
      callback(bridge);
    });
  }

  function injectStyle() {
    var css = [
      '.taptap-ad-wrap{display:flex;flex-direction:column;align-items:center;gap:3px;width:100%;}',
      '.taptap-ad-btn{box-sizing:border-box;width:100%;min-height:44px;display:flex;align-items:center;justify-content:center;gap:7px;padding:6px 12px;border-radius:14px;border:1px solid rgba(255,226,155,.5);background:rgba(9,46,37,.82);color:#ffeabf;font-family:inherit;font-size:13px;font-weight:800;letter-spacing:.03em;line-height:1.2;cursor:pointer;touch-action:manipulation;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);transition:transform .12s ease,background .2s ease,opacity .2s ease;}',
      '.taptap-ad-btn:active:not(:disabled){transform:scale(.985);}',
      '.taptap-ad-btn:disabled{opacity:.78;cursor:default;}',
      '.taptap-ad-btn svg{width:17px;height:17px;flex:0 0 auto;}',
      '.taptap-ad-tag{flex:0 0 auto;padding:1px 5px;border-radius:6px;background:rgba(255,226,155,.18);color:#ffe27a;font-size:9px;font-weight:800;letter-spacing:.06em;}',
      '.taptap-ad-note{min-height:12px;font-size:9.5px;line-height:1.25;letter-spacing:.02em;color:rgba(255,247,228,.75);text-align:center;text-shadow:0 1px 3px rgba(0,0,0,.45);}',
      '.taptap-ad-note.is-error{color:#ffd1c2;}',
      '@media (max-height:720px){.taptap-ad-btn{min-height:40px;font-size:12px;}.taptap-ad-note{font-size:9px;}}',
    ].join('');
    var style = document.createElement('style');
    style.id = 'taptap-ad-style';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function mountUi() {
    var startBottom = document.querySelector('#start-screen .start-bottom');
    if (!startBottom || document.getElementById('taptap-ad-wrap')) return;
    injectStyle();

    var wrap = document.createElement('div');
    wrap.id = 'taptap-ad-wrap';
    wrap.className = 'taptap-ad-wrap';
    wrap.dataset.testid = 'taptap-ad-wrap';

    var btn = document.createElement('button');
    btn.id = 'taptap-ad-button';
    btn.type = 'button';
    btn.className = 'taptap-ad-btn';
    btn.dataset.testid = 'taptap-ad-button';
    btn.setAttribute('aria-label', '自愿观看激励视频，领取今日护盾');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3l7 2.8v5.4c0 4.4-2.9 7.9-7 9.8-4.1-1.9-7-5.4-7-9.8V5.8L12 3z" fill="currentColor" opacity=".9"/><path d="M8.6 12.2l2.3 2.3 4.5-4.7" stroke="#0b3a2e" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<span class="taptap-ad-label">看视频领今日护盾</span>' +
      '<span class="taptap-ad-tag">自愿</span>';
    var label = btn.querySelector('.taptap-ad-label');

    var note = document.createElement('div');
    note.className = 'taptap-ad-note';
    note.dataset.testid = 'taptap-ad-note';
    note.textContent = '自愿观看 · 每日 1 次 · 完整观看后生效';

    wrap.appendChild(btn);
    wrap.appendChild(note);

    var startFoot = startBottom.querySelector('.start-foot');
    if (startFoot) {
      // H5 带广告入口时隐藏底部提示语，给 320×568 小屏留出空间
      startFoot.style.display = 'none';
      startBottom.insertBefore(wrap, startFoot);
    } else {
      startBottom.appendChild(wrap);
    }

    state.ui = { wrap: wrap, btn: btn, label: label, note: note };
    state.ready = true;

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      handleClick();
    });

    window.addEventListener('gaishi:run-start', function (ev) {
      var shield = ev && ev.detail ? Number(ev.detail.shield) || 0 : 0;
      if (shield > 0 && state.pending) {
        // 护盾已转入本局，清除页面级待生效标记，避免刷新后重复发放
        state.pending = false;
        storageSet(PENDING_KEY, null);
        if (window.__GAISHI_AD_STATUS__) {
          window.__GAISHI_AD_STATUS__.pending = false;
          window.__GAISHI_AD_STATUS__.active = true;
        }
      }
      refreshUi();
    });

    window.addEventListener('gaishi:shield-block', function (ev) {
      var remaining = ev && ev.detail ? Number(ev.detail.remaining) || 0 : 0;
      if (remaining <= 0) {
        if (window.__GAISHI_AD_STATUS__) {
          window.__GAISHI_AD_STATUS__.active = false;
          window.__GAISHI_AD_STATUS__.consumed = true;
        }
        refreshUi();
      }
    });

    refreshUi();
    ensureBridge(function () {
      refreshUi();
    });
  }

  function init() {
    if (state.pending) {
      ensureBridge(function () {
        refreshUi();
      });
    }
    mountUi();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
