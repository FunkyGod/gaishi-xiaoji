/**
 * AudioEngine — 纯 WebAudio 程序化音效与轻快农场 BGM（零外部资源）。
 *
 * 用法：
 *   const audio = new AudioEngine();
 *   audio.unlock();           // 首次用户手势后调用
 *   audio.play('peck');
 *   audio.startBgm();
 *
 * 所有方法都做了防呆：无 window / 无 AudioContext / 上下文被挂起时不会抛错。
 */

const STORAGE_KEY = 'gaishi-muted';

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 五声音阶（C 大调宫调式）上的欢快农场旋律（MIDI 音高，0 表示休止）
const BGM_MELODY = [
  72, 76, 79, 76, 74, 79, 76, 0,
  72, 76, 79, 84, 81, 79, 76, 0,
  74, 77, 81, 79, 76, 74, 72, 0,
  76, 79, 84, 79, 76, 74, 72, 0,
  79, 81, 84, 81, 79, 76, 74, 76,
  79, 76, 74, 72, 74, 76, 79, 0,
  84, 81, 79, 76, 74, 76, 79, 76,
  74, 72, 74, 76, 72, 0, 0, 0,
];

// 低音走向（每 4 拍一个音，配合 16 分音符网格）
const BGM_BASS = [
  48, 48, 53, 53, 55, 55, 48, 48,
  48, 48, 53, 53, 55, 55, 48, 48,
  50, 50, 55, 55, 57, 57, 50, 50,
  48, 48, 53, 53, 55, 55, 48, 48,
];

const BGM_TEMPO = 116; // BPM
const BGM_STEP = 60 / BGM_TEMPO / 2; // 八分音符步长

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.bgmBus = null;
    this.noiseBuffer = null;

    // 读取本地静音记忆
    let muted = false;
    try {
      if (typeof localStorage !== 'undefined') {
        muted = localStorage.getItem(STORAGE_KEY) === '1' ||
          localStorage.getItem(STORAGE_KEY) === 'true';
      }
    } catch (_) { /* 隐私模式等 */ }
    this.muted = !!muted;

    this._bgmPlaying = false;
    this._bgmPaused = false;
    this._bgmTimer = null;
    this._bgmStep = 0;
    this._bgmNextTime = 0;
    this._lastPlayAt = {};
  }

  /* ------------------------------------------------------------------ */
  /* 上下文与音量                                                        */
  /* ------------------------------------------------------------------ */

  /** 创建或恢复 AudioContext（必须在用户手势中首次调用）。 */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = (typeof window !== 'undefined')
          ? (window.AudioContext || window.webkitAudioContext)
          : (typeof AudioContext !== 'undefined' ? AudioContext : null);
        if (!AC) return false;
        this.ctx = new AC();
        this._buildGraph();
      }
      if (this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      // 解锁后如果 BGM 处于“想播放”状态且没被暂停，则恢复调度
      if (this._bgmPlaying && !this._bgmPaused && !this.muted) {
        this._startScheduler();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;

    // 轻微压缩器，防止叠加音效削波
    let out = this.master;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 20;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.18;
      this.master.connect(comp);
      comp.connect(ctx.destination);
    } else {
      this.master.connect(ctx.destination);
    }

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    this.bgmBus = ctx.createGain();
    this.bgmBus.gain.value = 0.34; // 低音量背景乐，不刺耳
    this.bgmBus.connect(this.master);

    // 预生成 1 秒白噪声
    try {
      const len = Math.floor(ctx.sampleRate * 1.0);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    } catch (_) {
      this.noiseBuffer = null;
    }
  }

  _now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  _applyMute() {
    if (!this.ctx || !this.master) return;
    try {
      const t = this.ctx.currentTime;
      const g = this.master.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.02);
    } catch (_) {}
  }

  /** 设置静音并持久化。 */
  setMuted(v) {
    this.muted = !!v;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      }
    } catch (_) {}
    this._applyMute();
    if (this.muted) {
      this._stopScheduler();
    } else if (this._bgmPlaying && !this._bgmPaused) {
      this._startScheduler();
    }
    return this.muted;
  }

  /** 切换静音，返回切换后的 muted 状态。 */
  toggleMute() {
    return this.setMuted(!this.muted);
  }

  /* ------------------------------------------------------------------ */
  /* 合成基础                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * 播放一个带包络的振荡器音符。
   * @param {object} o { type, freq, freqEnd, time, dur, vol, attack, release, pan, bus, detune }
   */
  _tone(o) {
    if (!this.ctx || !this.sfxBus) return;
    try {
      const ctx = this.ctx;
      const t0 = (o.time != null ? o.time : ctx.currentTime);
      const dur = o.dur != null ? o.dur : 0.15;
      const vol = o.vol != null ? o.vol : 0.2;
      const attack = o.attack != null ? o.attack : 0.006;
      const release = o.release != null ? o.release : Math.min(dur * 0.6, 0.12);

      const osc = ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, o.freq), t0);
      if (o.freqEnd != null) {
        const end = Math.max(20, o.freqEnd);
        if (o.expo) {
          osc.frequency.exponentialRampToValueAtTime(end, t0 + dur);
        } else {
          osc.frequency.linearRampToValueAtTime(end, t0 + dur);
        }
      }
      if (o.detune) osc.detune.setValueAtTime(o.detune, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.max(0.002, attack));
      g.gain.setValueAtTime(Math.max(0.0002, vol), Math.max(t0 + attack, t0 + dur - release));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      let node = g;
      if (o.pan && typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, o.pan));
        g.connect(p);
        node = p;
      }
      osc.connect(g);
      node.connect(o.bus || this.sfxBus);

      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
      osc.onended = () => {
        try { osc.disconnect(); g.disconnect(); if (node !== g) node.disconnect(); } catch (_) {}
      };
    } catch (_) {}
  }

  /** 播放一段滤波噪声。 */
  _noise(o) {
    if (!this.ctx || !this.noiseBuffer || !this.sfxBus) return;
    try {
      const ctx = this.ctx;
      const t0 = (o.time != null ? o.time : ctx.currentTime);
      const dur = o.dur != null ? o.dur : 0.12;
      const vol = o.vol != null ? o.vol : 0.2;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filt = ctx.createBiquadFilter();
      filt.type = o.filter || 'bandpass';
      filt.frequency.setValueAtTime(o.freq || 1200, t0);
      if (o.freqEnd != null) {
        filt.frequency.exponentialRampToValueAtTime(Math.max(30, o.freqEnd), t0 + dur);
      }
      filt.Q.value = o.q != null ? o.q : 0.9;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + (o.attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(filt);
      filt.connect(g);
      g.connect(o.bus || this.sfxBus);
      src.start(t0);
      src.stop(t0 + dur + 0.03);
      src.onended = () => {
        try { src.disconnect(); filt.disconnect(); g.disconnect(); } catch (_) {}
      };
    } catch (_) {}
  }

  /* ------------------------------------------------------------------ */
  /* 音效                                                                */
  /* ------------------------------------------------------------------ */

  /**
   * 播放指定音效。
   * @param {string} name
   * @param {object} [opts]
   */
  play(name, opts = {}) {
    if (!this.ctx) return;
    if (this.muted) return;
    try {
      if (this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      // 轻微节流，避免同一帧重复触发叠音
      const now = this._now();
      const minGap = (name === 'peck' || name === 'hit') ? 0.028 : 0.012;
      if (this._lastPlayAt[name] != null && now - this._lastPlayAt[name] < minGap) return;
      this._lastPlayAt[name] = now;

      const t = now + 0.001;
      const o = opts || {};
      switch (name) {
        case 'peck': {
          // 清脆啄击：短促木质敲击 + 高频气流
          this._tone({ type: 'triangle', freq: 620, freqEnd: 260, time: t, dur: 0.075, vol: 0.32, expo: true });
          this._tone({ type: 'square', freq: 1250, freqEnd: 700, time: t, dur: 0.035, vol: 0.06, expo: true });
          this._noise({ freq: 3200, freqEnd: 1400, time: t, dur: 0.05, vol: 0.12, filter: 'bandpass', q: 1.4 });
          break;
        }
        case 'hit': {
          // 命中虫体：闷响 + 清脆弹跳
          this._tone({ type: 'sine', freq: 190, freqEnd: 80, time: t, dur: 0.11, vol: 0.36, expo: true });
          this._tone({ type: 'triangle', freq: 880, freqEnd: 520, time: t, dur: 0.06, vol: 0.12, expo: true });
          this._noise({ freq: 1800, freqEnd: 600, time: t, dur: 0.07, vol: 0.1, filter: 'lowpass', q: 0.7 });
          break;
        }
        case 'kill': {
          // 消灭虫：上扬双音“啵嘤”
          this._tone({ type: 'sine', freq: 520, freqEnd: 1040, time: t, dur: 0.09, vol: 0.24, expo: true });
          this._tone({ type: 'triangle', freq: 780, freqEnd: 1560, time: t + 0.055, dur: 0.13, vol: 0.2, expo: true });
          this._noise({ freq: 2400, freqEnd: 5200, time: t, dur: 0.1, vol: 0.08, filter: 'highpass', q: 0.8 });
          break;
        }
        case 'combo': {
          // 连击提示：随连击数升高的上行琶音
          const combo = Math.max(1, Math.floor(o.combo || o.count || 1));
          const base = 66 + Math.min(combo, 12) * 2; // 逐级升高，最高到 +24 半音
          const notes = [0, 4, 7, 12];
          const n = Math.min(4, 2 + Math.floor(combo / 3));
          for (let i = 0; i < n; i++) {
            this._tone({
              type: i === n - 1 ? 'triangle' : 'sine',
              freq: midiToFreq(base + notes[i]),
              time: t + i * 0.045,
              dur: 0.12 + i * 0.02,
              vol: 0.16 + Math.min(0.08, combo * 0.006),
              attack: 0.004,
            });
          }
          break;
        }
        case 'eliteWarn': {
          // 精英来袭：警报双脉冲
          for (let i = 0; i < 2; i++) {
            const tt = t + i * 0.16;
            this._tone({ type: 'sawtooth', freq: 440, time: tt, dur: 0.13, vol: 0.16, attack: 0.008 });
            this._tone({ type: 'square', freq: 466, time: tt, dur: 0.13, vol: 0.07, attack: 0.008 });
          }
          break;
        }
        case 'furyReady': {
          // 功夫值满：闪亮三连音 + 高频泛音
          const seq = [72, 76, 79, 84];
          seq.forEach((m, i) => {
            this._tone({
              type: 'triangle',
              freq: midiToFreq(m),
              time: t + i * 0.06,
              dur: 0.2,
              vol: 0.2,
            });
            this._tone({
              type: 'sine',
              freq: midiToFreq(m + 12),
              time: t + i * 0.06,
              dur: 0.16,
              vol: 0.07,
            });
          });
          this._noise({ freq: 5200, freqEnd: 8000, time: t, dur: 0.28, vol: 0.05, filter: 'highpass' });
          break;
        }
        case 'fury': {
          // 金翅旋风：呼啸扫过 + 低音冲击
          this._noise({ freq: 500, freqEnd: 3800, time: t, dur: 0.42, vol: 0.26, filter: 'bandpass', q: 1.1, attack: 0.06 });
          this._noise({ freq: 3600, freqEnd: 700, time: t + 0.18, dur: 0.38, vol: 0.18, filter: 'bandpass', q: 0.9 });
          this._tone({ type: 'sine', freq: 130, freqEnd: 52, time: t, dur: 0.5, vol: 0.34, expo: true, attack: 0.02 });
          [72, 76, 79, 84, 88].forEach((m, i) => {
            this._tone({
              type: 'triangle',
              freq: midiToFreq(m),
              time: t + 0.08 + i * 0.05,
              dur: 0.22,
              vol: 0.13,
            });
          });
          break;
        }
        case 'plantHit': {
          // 植物受击：低沉木头“咚”+ 叶片沙沙
          this._tone({ type: 'sine', freq: 240, freqEnd: 110, time: t, dur: 0.16, vol: 0.32, expo: true });
          this._tone({ type: 'square', freq: 150, freqEnd: 95, time: t, dur: 0.1, vol: 0.08, expo: true });
          this._noise({ freq: 2600, freqEnd: 900, time: t, dur: 0.16, vol: 0.1, filter: 'bandpass', q: 0.8 });
          break;
        }
        case 'plantWither': {
          // 植物枯萎：下行叹息
          this._tone({ type: 'sawtooth', freq: 392, freqEnd: 130, time: t, dur: 0.55, vol: 0.16, expo: true, attack: 0.02 });
          this._tone({ type: 'sine', freq: 294, freqEnd: 98, time: t + 0.05, dur: 0.6, vol: 0.14, expo: true });
          this._noise({ freq: 1400, freqEnd: 300, time: t, dur: 0.5, vol: 0.08, filter: 'lowpass', q: 0.6 });
          break;
        }
        case 'tick': {
          // 倒计时滴答：短促木鱼
          this._tone({ type: 'triangle', freq: 1100, freqEnd: 900, time: t, dur: 0.05, vol: 0.2, expo: true });
          this._tone({ type: 'sine', freq: 2200, time: t, dur: 0.03, vol: 0.05 });
          break;
        }
        case 'click': {
          // UI 点击
          this._tone({ type: 'triangle', freq: 780, freqEnd: 1120, time: t, dur: 0.06, vol: 0.2, expo: true });
          break;
        }
        case 'resultWin': {
          // 胜利号角：欢快大调琶音
          const notes = [72, 76, 79, 84, 88];
          notes.forEach((m, i) => {
            const tt = t + i * 0.085;
            this._tone({ type: 'triangle', freq: midiToFreq(m), time: tt, dur: 0.28, vol: 0.24 });
            this._tone({ type: 'square', freq: midiToFreq(m - 12), time: tt, dur: 0.2, vol: 0.06 });
          });
          // 收尾和弦
          [72, 76, 79, 84].forEach((m) => {
            this._tone({ type: 'triangle', freq: midiToFreq(m), time: t + 0.46, dur: 0.7, vol: 0.15, attack: 0.02 });
          });
          break;
        }
        case 'resultLose': {
          // 失败：低沉下行小调
          const notes = [67, 63, 60, 55];
          notes.forEach((m, i) => {
            const tt = t + i * 0.16;
            this._tone({ type: 'triangle', freq: midiToFreq(m), time: tt, dur: 0.3, vol: 0.22 });
            this._tone({ type: 'sine', freq: midiToFreq(m - 12), time: tt, dur: 0.32, vol: 0.12 });
          });
          this._tone({ type: 'sawtooth', freq: 110, freqEnd: 60, time: t + 0.5, dur: 0.7, vol: 0.1, expo: true, attack: 0.04 });
          break;
        }
        case 'grow': {
          // 植物阶段提升：轻柔上扬的三连音
          const seq = [72, 76, 79];
          seq.forEach((m, i) => {
            this._tone({
              type: 'sine',
              freq: midiToFreq(m),
              time: t + i * 0.085,
              dur: 0.24,
              vol: 0.15,
              attack: 0.02,
            });
            this._tone({
              type: 'triangle',
              freq: midiToFreq(m - 12),
              time: t + i * 0.085,
              dur: 0.2,
              vol: 0.07,
              attack: 0.02,
            });
          });
          this._noise({ freq: 4200, freqEnd: 6800, time: t + 0.05, dur: 0.3, vol: 0.035, filter: 'highpass', q: 0.7 });
          break;
        }
        case 'bloom': {
          // 盛放 / 完美守护：更明亮的一小段琶音
          const seq = [72, 76, 79, 84, 88, 91];
          seq.forEach((m, i) => {
            const tt = t + i * 0.065;
            this._tone({ type: 'triangle', freq: midiToFreq(m), time: tt, dur: 0.3, vol: 0.19, attack: 0.012 });
            this._tone({ type: 'sine', freq: midiToFreq(m + 12), time: tt, dur: 0.24, vol: 0.07, attack: 0.012 });
          });
          [84, 88, 91, 96].forEach((m) => {
            this._tone({ type: 'sine', freq: midiToFreq(m), time: t + 0.4, dur: 0.65, vol: 0.1, attack: 0.03 });
          });
          this._noise({ freq: 5600, freqEnd: 9000, time: t + 0.1, dur: 0.45, vol: 0.05, filter: 'highpass', q: 0.7 });
          break;
        }
        default:
          break;
      }
    } catch (_) {
      /* 音效失败不应影响游戏 */
    }
  }

  /* ------------------------------------------------------------------ */
  /* 背景音乐（轻快农场循环）                                            */
  /* ------------------------------------------------------------------ */

  _bgmNote(midi, time, dur, vol, type = 'triangle') {
    if (!this.ctx || !this.bgmBus) return;
    this._tone({
      type,
      freq: midiToFreq(midi),
      time,
      dur,
      vol,
      attack: 0.015,
      release: Math.min(dur * 0.5, 0.12),
      bus: this.bgmBus,
    });
  }

  _scheduleStep(step, time) {
    const idx = step % BGM_MELODY.length;
    const mel = BGM_MELODY[idx];
    if (mel > 0) {
      // 主旋律：三角波 + 轻铃音泛音
      this._bgmNote(mel, time, BGM_STEP * 1.7, 0.2, 'triangle');
      this._bgmNote(mel + 12, time, BGM_STEP * 0.9, 0.035, 'sine');
    }
    // 低音：每 4 步一个
    if (step % 4 === 0) {
      const bassIdx = Math.floor(step / 4) % BGM_BASS.length;
      const bass = BGM_BASS[bassIdx];
      this._bgmNote(bass, time, BGM_STEP * 3.4, 0.16, 'sine');
    }
    // 轻打点：奇数步沙锤，偶数步柔和“咚”
    if (step % 2 === 1) {
      this._noise({ freq: 6500, time, dur: 0.035, vol: 0.028, filter: 'highpass', q: 0.7, bus: this.bgmBus });
    } else {
      this._tone({ type: 'sine', freq: 120, freqEnd: 70, time, dur: 0.07, vol: 0.08, expo: true, bus: this.bgmBus });
    }
  }

  _startScheduler() {
    if (!this.ctx || this._bgmTimer != null) return;
    // 若长时间没调度，重置时间基准
    const now = this.ctx.currentTime;
    if (this._bgmNextTime < now || this._bgmNextTime > now + 0.5) {
      this._bgmNextTime = now + 0.06;
    }
    this._bgmTimer = setInterval(() => {
      try {
        if (!this.ctx || !this._bgmPlaying || this._bgmPaused || this.muted) return;
        const ahead = 0.14;
        while (this._bgmNextTime < this.ctx.currentTime + ahead) {
          this._scheduleStep(this._bgmStep, this._bgmNextTime);
          this._bgmStep++;
          this._bgmNextTime += BGM_STEP;
        }
      } catch (_) {}
    }, 40);
  }

  _stopScheduler() {
    if (this._bgmTimer != null) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
  }

  /** 开始循环 BGM（若上下文未解锁，会在 unlock 后自动开始）。 */
  startBgm() {
    this._bgmPlaying = true;
    this._bgmPaused = false;
    this._bgmStep = 0;
    if (!this.ctx) return; // unlock 后自动启动
    if (this.ctx.state === 'suspended') {
      try {
        const p = this.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
    this._bgmNextTime = this.ctx.currentTime + 0.06;
    if (!this.muted) this._startScheduler();
  }

  /** 停止 BGM 并清空调度。 */
  stopBgm() {
    this._bgmPlaying = false;
    this._bgmPaused = false;
    this._stopScheduler();
  }

  /** 暂停 BGM（保留“正在播放”标记，可 resume）。 */
  pauseBgm() {
    if (!this._bgmPlaying) return;
    this._bgmPaused = true;
    this._stopScheduler();
  }

  /** 恢复 BGM。 */
  resumeBgm() {
    if (!this._bgmPlaying) return;
    this._bgmPaused = false;
    if (!this.ctx) return;
    this._bgmNextTime = this.ctx.currentTime + 0.06;
    if (!this.muted) this._startScheduler();
  }

  /** 当前是否静音。 */
  isMuted() {
    return this.muted;
  }

  /** 当前是否正在播放 BGM。 */
  isBgmPlaying() {
    return this._bgmPlaying && !this._bgmPaused;
  }

  /** 释放资源（页面卸载时可选调用）。 */
  dispose() {
    this._stopScheduler();
    this._bgmPlaying = false;
    try {
      if (this.ctx && typeof this.ctx.close === 'function') {
        const p = this.ctx.close();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (_) {}
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.bgmBus = null;
    this.noiseBuffer = null;
  }
}

export default AudioEngine;
