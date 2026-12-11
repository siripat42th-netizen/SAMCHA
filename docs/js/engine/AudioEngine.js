window.GSC = window.GSC || {};
GSC.AudioEngine = {
  ctx: null, sfxEnabled: true, bgmEnabled: true, bgmMood: 'lobby', _unlocked: false,
  _bgmEl: null, _bgmSrc: '', _mp3Audio: null, _remoteAudio: null,
  HOOK_DURATION_TH: 3,
  HOOK_DURATION_EN: 5,
  HOOK_DURATION_SEC: 5,
  REVEAL_DURATION_SEC: 7,
  BGM_MAP: { lobby: 'audio/bgm_lobby.wav', play: 'audio/bgm_gameplay.wav', fever: 'audio/bgm_gameplay.wav', urgent: 'audio/bgm_gameplay.wav', millionaire: 'audio/bgm_millionaire.wav' },
  SFX_MAP: {
    tap: 'audio/sfx_tap.wav', correct: 'audio/sfx_correct.wav', pass: 'audio/sfx_pass.wav', fever: 'audio/sfx_fever.wav',
    boss: 'audio/sfx_boss.wav', bomb: 'audio/sfx_bomb.wav', tick: 'audio/sfx_tick.wav', wrong: 'audio/sfx_wrong.wav',
    reveal: 'audio/sfx_reveal.wav', buzzer: 'audio/sfx_buzzer.wav', victory: 'audio/sfx_victory.wav',
    chomp: 'audio/sfx_chomp.wav', snip: 'audio/sfx_snip.wav', heartbeat: 'audio/sfx_heartbeat.wav'
  },
  ensureCtx() {
    if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC(); }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  },
  unlockAndStartBgm() {
    this._unlocked = true;
    this.ensureCtx();
    if (!this._bgmEl) { this._bgmEl = new Audio(); this._bgmEl.loop = true; this._bgmEl.volume = 0.34; }
    if (this.bgmEnabled) this.startBgm();
  },
  setBgmMood(mood) { this.bgmMood = mood || 'lobby'; if (this._unlocked && this.bgmEnabled) this.startBgm(); },
  setBgmEnabled(enabled) { this.bgmEnabled = !!enabled; if (!this.bgmEnabled) this.stopBgm(); else if (this._unlocked) this.startBgm(); },
  setSfxEnabled(enabled) { this.sfxEnabled = !!enabled; },
  startBgm() {
    if (!this.bgmEnabled || !this._unlocked || !this._bgmEl || document.hidden) return;
    const src = this.BGM_MAP[this.bgmMood] || this.BGM_MAP.lobby;
    if (this._bgmSrc !== src) { this._bgmSrc = src; this._bgmEl.src = src; }
    this._bgmEl.playbackRate = this.bgmMood === 'urgent' ? 1.18 : (this.bgmMood === 'fever' ? 1.1 : 1.0);
    this._bgmEl.volume = this.bgmMood === 'millionaire' ? 0.30 : 0.34;
    this._bgmEl.play().catch(() => {});
  },
  stopBgm() { if (this._bgmEl) { try { this._bgmEl.pause(); } catch (_) {} } },
  pauseAllForBackground() { this.stopBgm(); this.stopLocalTrack(); this.stopRemotePreview(); },
  resumeFromBackground() { if (this._unlocked && this.bgmEnabled) this.startBgm(); },
  playWav(key, vol = 0.78, rate = 1.0) {
    if (!this.sfxEnabled) return;
    const src = this.SFX_MAP[key]; if (!src) return;
    try { const a = new Audio(src); a.volume = Math.min(1, Math.max(0.05, vol)); a.playbackRate = rate; a.play().catch(() => {}); } catch (_) {}
  },
  playMotif(notes) {
    if (!this.sfxEnabled || !Array.isArray(notes)) return;
    const ctx = this.ensureCtx(); if (!ctx) return;
    notes.forEach((freq, i) => {
      if (!freq) return;
      const t0 = ctx.currentTime + i * 0.21;
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.19);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + 0.21);
    });
  },
  playLocalTrack(blob, startSec = 0, durationSec = 5, onStart = null, onEnd = null) {
    const clipSec = Math.max(1, Math.min(15, Number(durationSec) || this.HOOK_DURATION_SEC));
    this.stopRemotePreview();
    this.stopLocalTrack();
    if (!blob) return;
    this.stopBgm();
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    a.volume = 0.96;
    const rec = { el: a, url, timer: null, started: false, finished: false, startPos: 0 };
    this._mp3Audio = rec;

    const finishClip = () => {
      if (rec.finished || this._mp3Audio !== rec) return;
      rec.finished = true;
      this.stopLocalTrack();
      if (onEnd) onEnd();
    };
    const armCountdown = () => {
      if (rec.started || this._mp3Audio !== rec) return;
      rec.started = true;
      rec.startPos = Number.isFinite(a.currentTime) ? a.currentTime : rec.startPos;
      if (onStart) onStart();
      rec.timer = setTimeout(finishClip, clipSec * 1000 + 80);
    };
    a.onplaying = armCountdown;
    a.onended = finishClip;
    a.ontimeupdate = () => {
      if (rec.started && this._mp3Audio === rec && (a.currentTime - rec.startPos) >= clipSec - 0.04) {
        finishClip();
      }
    };
    a.onloadedmetadata = () => {
      if (this._mp3Audio !== rec) return;
      const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 10;
      const safeStart = Math.max(0, Math.min(startSec, Math.max(0, dur - clipSec)));
      rec.startPos = safeStart;
      try { a.currentTime = safeStart; } catch (_) {}
      a.play().catch(() => {
        if (this._mp3Audio === rec) this.stopLocalTrack();
      });
    };
  },
  stopLocalTrack() {
    if (this._mp3Audio) {
      try { clearTimeout(this._mp3Audio.timer); } catch (_) {}
      try {
        this._mp3Audio.el.onplaying = null;
        this._mp3Audio.el.ontimeupdate = null;
        this._mp3Audio.el.onended = null;
        this._mp3Audio.el.pause();
      } catch (_) {}
      try { URL.revokeObjectURL(this._mp3Audio.url); } catch (_) {}
      this._mp3Audio = null;
    }
  },
  playHookClip(url, isPreTrimmed = true, onStart = null, onEnd = null, onError = null, durationSec = 5) {
    const clipSec = Math.max(1, Math.min(15, Number(durationSec) || this.HOOK_DURATION_SEC));
    this.stopRemotePreview();
    this.stopLocalTrack();
    if (!url) { if (onError) onError(); return; }
    this.stopBgm();
    const a = new Audio();
    a.preload = 'auto';
    a.volume = 0.96;
    const rec = { el: a, timer: null, loadGuard: null, started: false, finished: false, startPos: 0, sought: false };
    this._remoteAudio = rec;

    const fail = () => {
      if (rec.finished) return;
      rec.finished = true;
      if (this._remoteAudio === rec) this.stopRemotePreview();
      if (onError) onError();
    };
    const finishClip = () => {
      if (rec.finished || this._remoteAudio !== rec) return;
      rec.finished = true;
      this.stopRemotePreview();
      if (onEnd) onEnd();
    };
    const armCountdown = () => {
      if (rec.started || rec.finished || this._remoteAudio !== rec) return;
      clearTimeout(rec.loadGuard);
      rec.started = true;
      rec.startPos = Number.isFinite(a.currentTime) ? a.currentTime : rec.startPos;
      if (onStart) onStart();
      rec.timer = setTimeout(finishClip, clipSec * 1000 + 80);
    };

    rec.loadGuard = setTimeout(fail, isPreTrimmed ? 5000 : 9500);
    a.onerror = fail;
    a.onended = finishClip;
    a.onplaying = armCountdown;
    a.ontimeupdate = () => {
      if (rec.started && this._remoteAudio === rec && (a.currentTime - rec.startPos) >= clipSec - 0.04) {
        finishClip();
      }
    };
    a.onloadedmetadata = () => {
      if (this._remoteAudio !== rec || rec.finished) return;
      if (isPreTrimmed) {
        rec.startPos = 0;
        a.play().catch(fail);
      } else {
        const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 30;
        const hookStart = dur > clipSec + 4 ? Math.min(Math.max(0, dur - clipSec - 1), Math.min(10, Math.floor(dur * 0.30))) : 0;
        rec.startPos = hookStart;
        if (hookStart > 0 && !rec.sought) {
          rec.sought = true;
          a.onseeked = () => {
            a.onseeked = null;
            if (this._remoteAudio !== rec || rec.finished) return;
            a.play().catch(fail);
          };
          try { a.currentTime = hookStart; } catch (_) { a.play().catch(fail); }
        } else {
          a.play().catch(fail);
        }
      }
    };
    a.src = url;
    try { a.load(); } catch (_) {}
  },
  playRemotePreview(url, durationSec = 5, onStart = null, onEnd = null, onError = null) {
    this.playHookClip(url, false, onStart, onEnd, onError, durationSec);
  },
  stopRemotePreview() {
    if (this._remoteAudio) {
      try { clearTimeout(this._remoteAudio.timer); } catch (_) {}
      try { clearTimeout(this._remoteAudio.loadGuard); } catch (_) {}
      try {
        const el = this._remoteAudio.el;
        el.onplaying = null;
        el.ontimeupdate = null;
        el.onended = null;
        el.onseeked = null;
        el.onerror = null;
        el.pause();
        el.src = '';
      } catch (_) {}
      this._remoteAudio = null;
    }
  },
  async detectHookStartSec(arrayBuffer, clipSec = 5) {
    const targetSec = Math.max(1, Math.min(15, Number(clipSec) || this.HOOK_DURATION_SEC));
    try {
      const ctx = this.ensureCtx(); if (!ctx) return 30;
      const audioBuf = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const ch = audioBuf.getChannelData(0); const sr = audioBuf.sampleRate;
      const totalSec = Math.floor(audioBuf.duration);
      if (totalSec <= targetSec + 2) return 0;
      const startScan = Math.floor(totalSec * 0.15);
      const endScan = Math.max(startScan + 1, Math.floor(totalSec * 0.80) - targetSec);
      let bestSec = startScan, bestEnergy = -1;
      for (let sec = startScan; sec <= endScan; sec += 2) {
        const s0 = sec * sr, s1 = Math.min(ch.length, (sec + targetSec) * sr);
        let sum = 0; const step = Math.max(1, Math.floor((s1 - s0) / 1200));
        for (let i = s0; i < s1; i += step) sum += ch[i] * ch[i];
        if (sum > bestEnergy) { bestEnergy = sum; bestSec = sec; }
      }
      return bestSec;
    } catch (_) { return 30; }
  },
  getBeatEnergy(nowMs = performance.now()) {
    const playing = this.bgmEnabled && this._unlocked && this._bgmEl && !this._bgmEl.paused && !document.hidden;
    const bpmMap = { lobby: 108, play: 126, fever: 138, urgent: 152, millionaire: 96 };
    const bpm = bpmMap[this.bgmMood] || 112;
    const rate = (this._bgmEl && this._bgmEl.playbackRate) || 1.0;
    const periodMs = 60000 / (bpm * rate);
    const phase = (nowMs % periodMs) / periodMs;
    const pulse = Math.pow(Math.max(0, 1 - phase * 1.45), 2.2);
    const base = playing ? (0.28 + 0.72 * pulse) : (0.14 + 0.16 * Math.sin(nowMs * 0.002));
    return {
      energy: Math.min(1, Math.max(0, base)),
      beatHit: playing && phase < 0.14,
      playing,
      mood: this.bgmMood
    };
  },
  playTap() { this.playWav('tap', 0.65); },
  playGiggle() { this.playWav('reveal', 0.72, 1.08); },
  playCorrect(streak=1) { this.playWav('correct', 0.82, Math.min(1.28, 0.96 + streak * 0.04)); },
  playFever() { this.playWav('fever', 0.85); },
  playBoss() { this.playWav('boss', 0.88); },
  playPass() { this.playWav('pass', 0.72); },
  playTick(urgent=false) { this.playWav('tick', urgent ? 0.82 : 0.52, urgent ? 1.25 : 1.0); },
  playBomb() { this.playWav('bomb', 0.92); },
  playWrong() { this.playWav('wrong', 0.85); },
  playReveal() { this.playWav('reveal', 0.78); },
  playBuzzer() { this.playWav('buzzer', 0.82); },
  playFinish() { this.playWav('victory', 0.88); },
  playChomp() { this.playWav('chomp', 0.95); },
  playSnip() { this.playWav('snip', 0.82); },
  playHeartbeat() { this.playWav('heartbeat', 0.76); }
};
