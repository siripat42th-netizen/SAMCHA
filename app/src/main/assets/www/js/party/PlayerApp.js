/* Mobile Player Client — Host-Ready Handshake Gate, Safe DOM Rendering & Disconnect Guard */
(function () {
  if (window.GSC_SITE_CLOSED) return;
  const PROFILE_KEY = 'gang_sam_cha_player_profile_v6';
  const AVATARS = [
    { name: 'คาปิบาร่า', src: 'images/avatars/animal_capybara.webp' },
    { name: 'แมวส้ม', src: 'images/avatars/animal_cat.webp' },
    { name: 'หมาชิบะ', src: 'images/avatars/animal_shiba.webp' },
    { name: 'แพนด้าแดง', src: 'images/avatars/animal_redpanda.webp' },
    { name: 'เพนกวิน', src: 'images/avatars/animal_penguin.webp' },
    { name: 'ช้างไทย', src: 'images/avatars/animal_elephant.webp' },
    { name: 'กระต่าย', src: 'images/avatars/animal_rabbit.webp' },
    { name: 'ฮิปโป', src: 'images/avatars/animal_hippo.webp' }
  ];
  const ALLOWED_AVATARS = new Set([
    ...AVATARS.map(a => a.src),
    'images/avatars/mascot_green.webp',
    'images/avatars/mascot_yellow.webp',
    'images/avatars/mascot_pink.webp'
  ]);

  const sanitizeAvatar = (src) => ALLOWED_AVATARS.has(src) ? src : AVATARS[0].src;
  const isValidPlayerId = (pid) => typeof pid === 'string' && /^[a-zA-Z0-9_-]{4,48}$/.test(pid);

  const loadProfile = () => {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch { return {}; }
  };
  const saveProfile = (p) => {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (_) {}
  };

  const urlParams = new URLSearchParams(window.location.search);
  const saved = loadProfile();
  const initialPid = isValidPlayerId(saved.playerId)
    ? saved.playerId
    : (`pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);

  const state = {
    playerId: initialPid,
    roomCode: (urlParams.get('room') || saved.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6),
    name: String(saved.name || '').slice(0, 20),
    table: String(saved.table || '').slice(0, 14),
    avatar: sanitizeAvatar(saved.avatar),
    hostReady: false,
    hostSessionId: '',
    joined: false,
    autoRejoinPending: false,
    score: 0,
    rank: '-',
    currentRound: null,
    pickedIdx: -1,
    answerConfirmed: false,
    timerId: null,
    heartbeatId: null,
    probeTimerId: null,
    roundEndLocal: 0,
    revealBeatTimerId: null,
    paused: false,
    // Which of Star's 3 reveal styles the current round is using ('tiles' | 'zoom' | 'pixel'),
    // the tile indices already opened so repeats from a resent round_progress are ignored, and
    // the preloaded Image() the pixel-mode canvas draws from.
    revealMode: null,
    openedTileSet: null,
    pixelImg: null,
    currentRevealStep: 1,
    currentRevealPct: 0,
    spy: { publicState: null, privateCard: null, pendingAction: false, actionNote: '', submittedRoundId: '', votedRoundId: '' },
    hazard: { state: null, pending: false },
    songAudio: {
      userMuted: (() => { try { return localStorage.getItem('gsc_player_user_muted_v1') === '1'; } catch (_) { return false; } })(),
      hostMuted: false,
      lastPayload: null,
      el: null,
      ctx: null,
      stopTimer: null,
      loadGuard: null,
      unlocked: false
    }
  };
  let client = null;

  const $ = (id) => document.getElementById(id);

  // Mirrors StarEngine.drawCanvas()'s own 'pixel' mode exactly: downsample the photo onto a
  // tiny offscreen canvas at the step's resolution, then blow it back up onto the visible
  // canvas with smoothing off so it reads as big flat mosaic blocks, not a CSS blur.
  const PIXEL_RES_STEPS = [22, 38, 64, 118];
  const WAIT_MASCOTS = ['images/mascots/green_idle.png', 'images/mascots/yellow_idle.png', 'images/mascots/pink_idle.png'];
  const MASCOT_COLORS = ['green', 'yellow', 'pink'];
  const pickRandomMascot = (mood = 'idle') => {
    const c = MASCOT_COLORS[Math.floor(Math.random() * MASCOT_COLORS.length)];
    return `images/mascots/${c}_${mood}.png`;
  };
  const randomizeWaitMascot = () => {
    const img = $('p-wait-mascot');
    if (!img) return;
    const cur = img.getAttribute('src') || '';
    const pool = WAIT_MASCOTS.filter(m => m !== cur);
    img.src = (pool.length ? pool : WAIT_MASCOTS)[Math.floor(Math.random() * (pool.length ? pool.length : WAIT_MASCOTS.length))];
  };
  const applyZoomStep = (photoImg, step, origin) => {
    const zoomScales = [3.2, 2.4, 1.85, 1.38, 1.0];
    const stepIdx = Math.max(0, Math.min(4, (Number(step) || 1) - 1));
    const t = stepIdx / 4;
    const orig = (origin && typeof origin.x === 'number' && typeof origin.y === 'number') ? origin : { x: 0.86, y: 0.12 };
    const fx = orig.x + (0.5 - orig.x) * t;
    const fy = orig.y + (0.42 - orig.y) * t;
    photoImg.style.setProperty('--p-reveal-blur', '0px');
    photoImg.style.setProperty('--p-reveal-scale', zoomScales[stepIdx].toFixed(3));
    photoImg.style.transformOrigin = `${(fx * 100).toFixed(1)}% ${(fy * 100).toFixed(1)}%`;
  };
  const drawPixelCanvas = (step) => {
    const canvas = $('p-q-pixel-canvas');
    const img = state.pixelImg;
    if (!canvas || !img || !img.complete || !img.naturalWidth) return;
    const W = canvas.width = canvas.clientWidth || 320;
    const H = canvas.height = canvas.clientHeight || 240;
    const idx = Math.max(1, Math.min(step, 5));
    const res = idx >= 5 ? W : PIXEL_RES_STEPS[idx - 1];
    const sc = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
    const dx = (W - dw) / 2, dy = Math.min(0, (H - dh) * 0.16);
    const tmp = document.createElement('canvas');
    tmp.width = res; tmp.height = res;
    tmp.getContext('2d').drawImage(img, dx * (res / W), dy * (res / H), dw * (res / W), dh * (res / H));
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = res >= W;
    ctx.drawImage(tmp, 0, 0, res, res, 0, 0, W, H);
  };
  const showScreen = (name) => {
    if (name !== 'play' && name !== 'result' && typeof stopSongAudio === 'function') {
      stopSongAudio();
    }
    ['join', 'wait', 'play', 'result', 'spy', 'hazard'].forEach(s => {
      $(`scr-${s}`).classList.toggle('hidden', s !== name);
    });
    $('p-topbar').classList.toggle('hidden', name === 'join');
    if (name === 'wait') randomizeWaitMascot();
  };

  const setConnBar = (text, cls = 'warn') => {
    const el = $('p-conn-bar');
    el.textContent = text;
    el.className = `p-conn-bar ${cls}`;
  };

  const setJoinEnabled = (enabled) => {
    const btn = $('btn-join');
    if (btn) btn.disabled = !enabled;
  };

  // ==================== SONG AUDIO PLAYER ON USER PHONE ====================
  const ensurePlayerAudioEl = () => {
    if (!state.songAudio.el) {
      const a = new Audio();
      a.preload = 'auto';
      a.setAttribute('playsinline', '');
      a.volume = 1.0;
      state.songAudio.el = a;
    }
    return state.songAudio.el;
  };

  const unlockPlayerAudio = () => {
    if (state.songAudio.unlocked) return;
    state.songAudio.unlocked = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!state.songAudio.ctx) state.songAudio.ctx = new AC();
        if (state.songAudio.ctx.state === 'suspended') state.songAudio.ctx.resume().catch(() => {});
      }
    } catch (_) {}
    try {
      const a = ensurePlayerAudioEl();
      const silentWav = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      if (!a.src) a.src = silentWav;
      a.muted = true;
      const p = a.play();
      const effectiveMuted = !!(state.songAudio.hostMuted || state.songAudio.userMuted);
      if (p && typeof p.then === 'function') {
        p.then(() => {
          a.pause();
          a.muted = effectiveMuted;
        }).catch(() => {
          a.muted = effectiveMuted;
        });
      } else {
        a.pause();
        a.muted = effectiveMuted;
      }
    } catch (_) {}
  };

  const isEffectiveMuted = () => !!(state.songAudio.hostMuted || state.songAudio.userMuted);

  const stopSongAudio = () => {
    const sa = state.songAudio;
    if (sa.stopTimer) { clearTimeout(sa.stopTimer); sa.stopTimer = null; }
    if (sa.loadGuard) { clearTimeout(sa.loadGuard); sa.loadGuard = null; }
    if (sa.el) {
      try {
        sa.el.onloadedmetadata = null;
        sa.el.onseeked = null;
        sa.el.onplaying = null;
        sa.el.ontimeupdate = null;
        sa.el.onended = null;
        sa.el.onerror = null;
        sa.el.pause();
      } catch (_) {}
    }
  };

  const syncMuteButtonsUI = () => {
    const hostMuted = !!state.songAudio.hostMuted;
    const userMuted = !!state.songAudio.userMuted;
    const topBtn = $('btn-p-top-mute');
    if (topBtn) {
      topBtn.disabled = hostMuted;
      topBtn.classList.toggle('host-locked', hostMuted);
      topBtn.classList.toggle('is-muted', !hostMuted && userMuted);
      topBtn.textContent = hostMuted ? '🔇 ล็อก' : (userMuted ? '🔇 ปิดเสียง' : '🔊');
      topBtn.title = hostMuted ? 'พิธีกรปิดเสียงเครื่องผู้เล่นอยู่' : (userMuted ? 'ปิดเสียงอยู่ แตะเพื่อเปิด' : 'เปิดเสียงอยู่ แตะเพื่อปิด');
    }
    ['btn-p-song-mute', 'btn-p-res-mute'].forEach(id => {
      const b = $(id);
      if (!b) return;
      b.disabled = hostMuted;
      b.classList.toggle('host-locked', hostMuted);
      b.textContent = hostMuted ? '🔇🔒' : (userMuted ? '🔇' : '🔊');
      b.title = hostMuted ? 'พิธีกรปิดเสียงอยู่' : (userMuted ? 'แตะเพื่อเปิดเสียง' : 'แตะเพื่อปิดเสียง');
    });
    ['btn-p-song-play', 'btn-p-res-play'].forEach(id => {
      const b = $(id);
      if (!b) return;
      b.disabled = hostMuted;
    });
    ['p-song-audio-bar', 'p-res-audio-bar'].forEach(id => {
      const bar = $(id);
      if (bar) bar.classList.toggle('host-muted', hostMuted);
    });
  };

  const setSongAudioUi = (text, needsTap = false, isReveal = false) => {
    const bar = isReveal ? $('p-res-audio-bar') : $('p-song-audio-bar');
    const stEl = isReveal ? $('p-res-audio-status') : $('p-song-audio-status');
    if (bar) {
      bar.classList.remove('hidden');
      bar.classList.toggle('needs-tap', !!needsTap && !state.songAudio.hostMuted);
      bar.classList.toggle('host-muted', !!state.songAudio.hostMuted);
    }
    if (stEl) stEl.textContent = text;
    syncMuteButtonsUI();
  };

  const applyHostAudioPolicy = (muted) => {
    const nextMuted = !!muted;
    const prevMuted = !!state.songAudio.hostMuted;
    state.songAudio.hostMuted = nextMuted;
    if (nextMuted) {
      stopSongAudio();
      state.songAudio.lastPayload = null;
      const playBar = $('p-song-audio-bar');
      const resBar = $('p-res-audio-bar');
      if (playBar && !playBar.classList.contains('hidden')) {
        setSongAudioUi('🔇 พิธีกรปิดเสียงเครื่องผู้เล่นอยู่ (เปิดเองไม่ได้)', false, false);
      }
      if (resBar && !resBar.classList.contains('hidden')) {
        setSongAudioUi('🔇 พิธีกรปิดเสียงเครื่องผู้เล่นอยู่ (เปิดเองไม่ได้)', false, true);
      }
    } else if (prevMuted) {
      const playBar = $('p-song-audio-bar');
      const resBar = $('p-res-audio-bar');
      const msg = state.songAudio.userMuted
        ? '🔇 คุณปิดเสียงไว้ (แตะ 🔊 เพื่อเปิด)'
        : '🔊 พิธีกรเปิดเสียงแล้ว รอเพลงท่อนถัดไป...';
      if (playBar && !playBar.classList.contains('hidden')) setSongAudioUi(msg, false, false);
      if (resBar && !resBar.classList.contains('hidden')) setSongAudioUi(msg, false, true);
    }
    syncMuteButtonsUI();
  };

  const toggleUserMute = () => {
    // STRICT RULE: if Host muted players, player CANNOT unmute!
    if (state.songAudio.hostMuted) {
      syncMuteButtonsUI();
      return;
    }
    state.songAudio.userMuted = !state.songAudio.userMuted;
    try {
      localStorage.setItem('gsc_player_user_muted_v1', state.songAudio.userMuted ? '1' : '0');
    } catch (_) {}
    if (state.songAudio.userMuted) {
      stopSongAudio();
      const isResVisible = $('scr-result') && !$('scr-result').classList.contains('hidden');
      const playBar = $('p-song-audio-bar');
      const resBar = $('p-res-audio-bar');
      if (playBar && !playBar.classList.contains('hidden')) {
        setSongAudioUi('🔇 ปิดเสียงบนมือถือแล้ว (แตะ 🔊 เพื่อเปิด)', false, false);
      }
      if (isResVisible && resBar && !resBar.classList.contains('hidden')) {
        setSongAudioUi('🔇 ปิดเสียงบนมือถือแล้ว (แตะ 🔊 เพื่อเปิด)', false, true);
      }
    } else {
      unlockPlayerAudio();
      const playBar = $('p-song-audio-bar');
      const resBar = $('p-res-audio-bar');
      if (state.songAudio.lastPayload && ((playBar && !playBar.classList.contains('hidden')) || (resBar && !resBar.classList.contains('hidden')))) {
        playSongAudio(state.songAudio.lastPayload, true);
      }
    }
    syncMuteButtonsUI();
  };

  const playPlayerMotif = (notes) => {
    if (isEffectiveMuted() || !Array.isArray(notes) || !notes.length) return false;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!state.songAudio.ctx) state.songAudio.ctx = new AC();
      const ctx = state.songAudio.ctx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      notes.forEach((freq, i) => {
        const t0 = ctx.currentTime + i * 0.21;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(Number(freq) || 440, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.exponentialRampToValueAtTime(0.24, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.19);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      });
      return true;
    } catch (_) {
      return false;
    }
  };

  const playSongAudio = (payload, fromUserTap = false) => {
    if (!payload) return;
    const isReveal = !!payload.isReveal;
    if (state.songAudio.hostMuted) {
      stopSongAudio();
      state.songAudio.lastPayload = null;
      setSongAudioUi('🔇 พิธีกรปิดเสียงเครื่องผู้เล่นอยู่ (เปิดเองไม่ได้)', false, isReveal);
      return;
    }
    state.songAudio.lastPayload = payload;
    const clipSec = Math.max(1, Math.min(15, Number(payload.clipSec) || 3));
    if (fromUserTap) {
      state.songAudio.userMuted = false;
      try { localStorage.setItem('gsc_player_user_muted_v1', '0'); } catch (_) {}
      unlockPlayerAudio();
    }
    if (state.songAudio.userMuted) {
      setSongAudioUi('🔇 ปิดเสียงบนมือถืออยู่ (แตะ 🔊 เพื่อเปิด)', false, isReveal);
      return;
    }
    stopSongAudio();

    const playingLabel = isReveal
      ? `🎶 กำลังเล่นท่อนเฉลย ${clipSec} วิ${payload.title ? `: ${payload.title}` : ''}`
      : `🔊 กำลังเล่นท่อนฮุค ${clipSec} วิ บนเครื่องของคุณ...`;
    const doneLabel = isReveal ? '✅ จบท่อนเฉลยแล้ว (แตะฟังซ้ำได้)' : '⏹ จบท่อนฮุคแล้ว — แตะฟังซ้ำหรือกดตอบเลย!';

    if (!payload.src) {
      if (payload.motif && playPlayerMotif(payload.motif)) {
        setSongAudioUi(isReveal ? '🎹 กำลังเล่นทำนองเฉลย...' : '🎹 กำลังเล่นทำนองทายเพลง...', false, isReveal);
      } else {
        setSongAudioUi('🔊 แตะปุ่ม "ฟังเสียง" เพื่อเปิดเสียงเพลง', true, isReveal);
      }
      return;
    }

    const a = ensurePlayerAudioEl();
    a.muted = false;
    a.volume = 1.0;
    let finished = false;
    let startPos = 0;
    let sought = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      stopSongAudio();
      setSongAudioUi(doneLabel, false, isReveal);
    };

    const onPlayBlockedOrError = (err) => {
      if (finished) return;
      const isAutoplayBlock = err && (err.name === 'NotAllowedError' || /user gesture|not allowed|interact/i.test(String(err.message || '')));
      if (isAutoplayBlock) {
        stopSongAudio();
        setSongAudioUi('🔇 แตะ "🔊 ฟังเสียง" เพื่อเปิดเสียงเพลงบนเครื่องนี้', true, isReveal);
      } else {
        stopSongAudio();
        if (payload.motif && playPlayerMotif(payload.motif)) {
          setSongAudioUi('🎹 เล่นทำนองสำรองบนมือถือ', false, isReveal);
        } else {
          setSongAudioUi('⚠️ โหลดเสียงเพลงไม่สำเร็จ (แตะลองอีกครั้ง)', true, isReveal);
        }
      }
    };

    const tryStartPlay = () => {
      try {
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(onPlayBlockedOrError);
      } catch (err) {
        onPlayBlockedOrError(err);
      }
    };

    setSongAudioUi('⏳ กำลังโหลดเสียงเพลง...', false, isReveal);
    state.songAudio.loadGuard = setTimeout(() => {
      if (!finished && a.paused) onPlayBlockedOrError(new Error('timeout'));
    }, 9000);

    a.onplaying = () => {
      if (finished) return;
      if (state.songAudio.loadGuard) { clearTimeout(state.songAudio.loadGuard); state.songAudio.loadGuard = null; }
      setSongAudioUi(playingLabel, false, isReveal);
      if (state.songAudio.stopTimer) clearTimeout(state.songAudio.stopTimer);
      state.songAudio.stopTimer = setTimeout(finish, Math.round(clipSec * 1000) + 180);
    };
    a.ontimeupdate = () => {
      if (!finished && a.currentTime - startPos >= clipSec) finish();
    };
    a.onended = finish;
    a.onerror = () => onPlayBlockedOrError(new Error('audio_error'));
    a.onloadedmetadata = () => {
      if (finished) return;
      if (payload.isPreTrimmed) {
        startPos = 0;
        tryStartPlay();
      } else {
        const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 30;
        const hookStart = dur > clipSec + 4 ? Math.min(Math.max(0, dur - clipSec - 1), Math.min(10, Math.floor(dur * 0.30))) : 0;
        startPos = hookStart;
        if (hookStart > 0 && !sought) {
          sought = true;
          a.onseeked = () => {
            a.onseeked = null;
            if (!finished) tryStartPlay();
          };
          try { a.currentTime = hookStart; } catch (_) { tryStartPlay(); }
        } else {
          tryStartPlay();
        }
      }
    };
    a.src = payload.src;
    try { a.load(); } catch (_) {}
  };

  // ==================== HAZARD ONLINE (จระเข้ / วัดดวงงับ) ====================
  const renderHazardScreen = () => {
    const h = state.hazard && state.hazard.state;
    if (!h) return;
    showScreen('hazard');
    updateTopbar();

    $('p-haz-title').textContent = `${h.isPreview ? '🧪 ทดลอง • ' : ''}${h.icon || '🦖'} ${h.title || 'วัดดวงงับ'}`;
    $('p-haz-counter').textContent = `รอดอีก ${h.remSafe} • กับดัก ${h.trapsCount}`;
    const img = $('p-haz-img');
    if (img && h.imgSrc) img.src = h.imgSrc;
    const artWrap = $('p-haz-art-wrap');
    if (artWrap) artWrap.classList.toggle('is-boom', !!(h.gameOver && !h.clearedWin));

    const isMyTurn = !h.gameOver && h.currentTurnId === state.playerId;
    const turnEl = $('p-haz-turn');
    turnEl.classList.toggle('my-turn', isMyTurn);
    if (h.gameOver) {
      turnEl.textContent = h.clearedWin ? '🎉 รอบนี้รอดครบทุกช่อง!' : `💥 ${h.boomTitle || 'โดนกับดักแล้ว!'}`;
    } else if (isMyTurn) {
      const extra = h.doubleRemaining > 0 ? ' (⚡ กดเบิ้ลอีก 1 ช่อง!)' : '';
      turnEl.textContent = `🎯 ถึงตาคุณแล้ว! เลือกกด 1 ช่องด้านล่าง${extra}`;
    } else {
      turnEl.textContent = `⏳ รอตาของ: ${h.currentTurnName || 'เพื่อน'} ${h.turnDir === -1 ? '↺' : '↻'}`;
    }

    const evEl = $('p-haz-event');
    if (h.lastEventMsg) {
      evEl.textContent = h.lastEventMsg;
      evEl.classList.remove('hidden');
    } else {
      evEl.classList.add('hidden');
    }

    const resEl = $('p-haz-result');
    if (h.gameOver) {
      resEl.classList.remove('hidden');
      resEl.classList.toggle('win', !!h.clearedWin);
      const prevSuffix = h.isPreview ? ' • 🧪 โหมดทดลอง (ไม่เก็บคะแนน)' : '';
      if (h.clearedWin) {
        resEl.textContent = `🎉 เคลียร์ครบทุกช่อง! ดวงแข็งทั้งวง!${prevSuffix} (รอพิธีกรกดเริ่มรอบใหม่)`;
      } else {
        resEl.textContent = `💥 ผู้โชคร้าย: ${h.victimName || '-'} • 🎯 บทลงโทษ: ${h.punish || '-'}${prevSuffix} (รอพิธีกรกดเริ่มรอบใหม่)`;
      }
    } else {
      resEl.classList.add('hidden');
    }

    const pressedSet = new Set(Array.isArray(h.pressed) ? h.pressed : []);
    const scannedSet = new Set(Array.isArray(h.scanned) ? h.scanned : []);
    const shieldedSet = new Set(Array.isArray(h.shielded) ? h.shielded : []);
    const trapSet = new Set(Array.isArray(h.traps) ? h.traps : []);
    const grid = $('p-haz-grid');
    grid.className = `p-haz-grid mode-${h.themeId || 'trex'}`;
    grid.innerHTML = '';

    const totalSlots = Math.max(4, Number(h.slots) || 12);
    const ico = h.themeId === 'trex' ? '🦷' : (h.themeId === 'kraken' ? '🐙' : (h.themeId === 'bomb' ? '🔴' : '🗡️'));
    for (let i = 0; i < totalSlots; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isPressed = pressedSet.has(i);
      const isTrap = h.gameOver && trapSet.has(i);
      const isShielded = shieldedSet.has(i);
      const isScanned = !isPressed && scannedSet.has(i);
      btn.className = `p-haz-slot${h.themeId === 'wires' ? ' wire-slot' : ''}${isPressed && !isShielded ? ' is-safe' : ''}${isShielded ? ' is-shielded' : ''}${isTrap ? ' is-trap' : ''}${isScanned ? ' is-scanned' : ''}`;
      btn.disabled = !isMyTurn || isPressed || !!state.hazard.pending || !!h.gameOver;

      if (h.themeId === 'wires' && Array.isArray(h.wireColors)) {
        const wc = h.wireColors[i % h.wireColors.length] || { name: `#${i + 1}`, bg: '#fff' };
        btn.style.setProperty('--wire-c', wc.bg);
        const dot = document.createElement('span');
        dot.className = 'p-haz-wire-dot';
        const lbl = document.createElement('span');
        lbl.textContent = isTrap ? '💥 ช็อต!' : (isPressed ? '✓ ตัดแล้ว' : `✂️ สาย${wc.name}`);
        btn.append(dot, lbl);
      } else {
        const ic = document.createElement('span');
        ic.textContent = isTrap ? '💥' : (isShielded ? '🛡️' : (isPressed ? '✓' : ico));
        const nm = document.createElement('span');
        nm.style.fontSize = '0.74rem';
        nm.textContent = `#${i + 1}`;
        btn.append(ic, nm);
      }

      btn.onclick = () => {
        if (!client || !isMyTurn || isPressed || state.hazard.pending || h.gameOver) return;
        state.hazard.pending = true;
        if (navigator.vibrate) navigator.vibrate(25);
        renderHazardScreen();
        client.send({ type: 'hazard_press', roundId: h.roundId, slotIdx: i });
      };
      grid.appendChild(btn);
    }
  };


  const updateTopbar = () => {
    $('p-top-avi').src = sanitizeAvatar(state.avatar);
    $('p-top-name').textContent = state.name + (state.table ? ` (${state.table})` : '');
    $('p-top-score').textContent = `${Number(state.score || 0).toLocaleString()} แต้ม`;
    $('p-top-rank').textContent = state.rank ? `อันดับ ${state.rank}` : 'พร้อมแข่ง';
  };

  const renderAvatars = () => {
    const wrap = $('p-avatar-grid');
    wrap.innerHTML = '';
    AVATARS.forEach(a => {
      const btn = document.createElement('button');
      btn.className = `p-avi-btn ${state.avatar === a.src ? 'selected' : ''}`;
      btn.type = 'button';

      const img = document.createElement('img');
      img.src = a.src;
      img.alt = a.name;

      const span = document.createElement('span');
      span.textContent = a.name;

      btn.appendChild(img);
      btn.appendChild(span);
      btn.onclick = () => {
        state.avatar = a.src;
        renderAvatars();
      };
      wrap.appendChild(btn);
    });
  };

  const stopTimer = () => {
    if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
  };

  const stopHeartbeat = () => {
    if (state.heartbeatId) { clearInterval(state.heartbeatId); state.heartbeatId = null; }
  };

  const startHeartbeat = () => {
    stopHeartbeat();
    state.heartbeatId = setInterval(() => {
      if (!client || !state.hostReady) return;
      if (document.visibilityState === 'visible') {
        client.send({ type: 'heartbeat' });
      }
    }, 4000);
  };

  const lockAnswerButtons = (disabledAll = true) => {
    document.querySelectorAll('#p-answers .p-ans-btn').forEach((btn, idx) => {
      btn.disabled = !!disabledAll;
      if (state.pickedIdx >= 0) {
        btn.classList.toggle('picked', idx === state.pickedIdx);
        btn.classList.toggle('dimmed', idx !== state.pickedIdx);
      } else {
        btn.classList.remove('picked', 'dimmed');
      }
    });
  };

  const onHostUnavailable = (reasonText = 'พิธีกรยังไม่ได้เปิดเกม กรุณารอให้พิธีกรเปิดห้องก่อน') => {
    state.hostReady = false;
    state.joined = false;
    setJoinEnabled(false);
    setConnBar(reasonText, 'warn');

    const playScr = $('scr-play');
    if (playScr && !playScr.classList.contains('hidden')) {
      lockAnswerButtons(true);
      const note = $('p-locked-note');
      note.textContent = '⚠️ ขาดการเชื่อมต่อกับหน้าจอพิธีกร รอสัญญาณกลับมาก่อนตอบ...';
      note.classList.remove('hidden');
    }
  };

  const startLocalTimer = (durationMs, remainingMs, paused = false) => {
    stopTimer();
    state.paused = paused;
    state.roundEndLocal = Date.now() + Math.max(0, remainingMs);
    const total = Math.max(1000, durationMs || 20000);

    const draw = () => {
      const rem = Math.max(0, state.roundEndLocal - Date.now());
      const sec = Math.ceil(rem / 1000);
      const pct = Math.max(0, Math.min(100, (rem / total) * 100));
      $('p-timer-sec').textContent = state.paused ? 'หยุดเวลา' : `${sec} วิ`;
      const fill = $('p-timer-fill');
      fill.style.width = `${pct}%`;
      fill.classList.toggle('urgent', sec <= 5);
      if (rem <= 0 && !state.paused) {
        stopTimer();
        lockAnswerButtons(true);
        $('p-locked-note').textContent = '⏱ หมดเวลาแล้ว! รอพิธีกรเฉลยบนจอใหญ่...';
        $('p-locked-note').classList.remove('hidden');
      }
    };
    draw();
    if (!paused) state.timerId = setInterval(draw, 180);
  };

  const openRound = (round) => {
    if (!state.hostReady || !state.joined) return;
    if (state.revealBeatTimerId) { clearTimeout(state.revealBeatTimerId); state.revealBeatTimerId = null; }
    state.currentRound = round;
    state.pickedIdx = typeof round.alreadyChoice === 'number' ? round.alreadyChoice : -1;
    state.answerConfirmed = state.pickedIdx >= 0;
    // Millionaire only: once a player answers one question wrong (or misses it), they're out
    // for the rest of THIS climb - the host keeps presenting questions for everyone else, so
    // an eliminated phone needs its own "you're out, keep watching" screen instead of more
    // answer buttons it can't use anyway (the server would reject the answer either way).
    state.eliminated = false;

    stopSongAudio();
    const songBar = $('p-song-audio-bar');
    const resAudioBar = $('p-res-audio-bar');
    if (resAudioBar) resAudioBar.classList.add('hidden');
    if (songBar) {
      if (round.gameType === 'song') {
        if (state.songAudio.hostMuted) {
          setSongAudioUi('🔇 พิธีกรปิดเสียงเครื่องผู้เล่นอยู่ (เปิดเองไม่ได้)', false, false);
        } else if (state.songAudio.userMuted) {
          setSongAudioUi('🔇 ปิดเสียงบนมือถืออยู่ (แตะ 🔊 เพื่อเปิด)', false, false);
        } else {
          setSongAudioUi('⏳ รอเสียงเพลงจากจอใหญ่...', false, false);
        }
      } else {
        songBar.classList.add('hidden');
      }
    }
    const multTag = (!round.isPreview && round.multiplier > 1) ? ` ⚡ x${round.multiplier}` : '';
    const prevTag = round.isPreview ? '🧪 [ทดลอง • ไม่เก็บคะแนน] ' : '';
    $('p-q-title').textContent = `${prevTag}${round.title || 'คำถามสด'}${multTag}`;
    $('p-q-prompt').textContent = round.prompt || 'เลือกคำตอบที่ถูกต้องบนจอใหญ่!';
    // Live "answer now for X points" indicator (Star's graduated reveal) - hidden until the
    // first round_progress message arrives for this round; most games never send one.
    const livePtsEl = $('p-live-points');
    if (round.gameType === 'song') {
      const lr = (round.revealState && round.revealState.listenRound) || round.listenRound || 1;
      livePtsEl.innerHTML = lr === 2
        ? '🔁 รอบที่ 2 • ตอบตอนนี้ได้สูงสุด <span id="p-live-points-val">550</span> แต้ม'
        : '🎧 รอบที่ 1 • ตอบตอนนี้ได้เต็มสูงสุด <span id="p-live-points-val">1,000</span> แต้ม';
      livePtsEl.classList.remove('hidden');
    } else {
      livePtsEl.innerHTML = 'ตอบตอนนี้ได้ <span id="p-live-points-val">100</span> แต้ม';
      livePtsEl.classList.add('hidden');
    }

    // Star's live photo reveal: shows the same face the host's big screen has, gradually
    // becoming clear in step with round_progress messages (below) - in whichever of the 3
    // styles the host picked (round.revealMode): tiles opening one by one, a mosaic of
    // blocks getting finer, or a zoomed-in crop pulling back out. Any other game simply
    // never sets round.imgUrl, so all of this stays hidden.
    const photoWrap = $('p-q-photo-wrap');
    const photoImg = $('p-q-photo');
    const tilesOverlay = $('p-q-tiles');
    const pixelCanvas = $('p-q-pixel-canvas');
    const nametag = $('p-q-nametag');
    nametag.classList.remove('open');
    nametag.innerHTML = '';
    tilesOverlay.classList.add('hidden');
    tilesOverlay.innerHTML = '';
    pixelCanvas.classList.add('hidden');
    photoImg.classList.remove('hidden');
    const revealSnapshot = (round.revealState && typeof round.revealState === 'object') ? round.revealState : {};
    state.openedTileSet = new Set(Array.isArray(revealSnapshot.openedTiles) ? revealSnapshot.openedTiles : []);
    state.currentRevealStep = Math.max(1, Math.min(5, Number(revealSnapshot.revealStep) || 1));
    state.currentRevealPct = Math.max(0, Math.min(1, Number(revealSnapshot.revealPct) || 0));
    state.zoomOrigin = revealSnapshot.zoomOrigin || round.zoomOrigin || { x: 0.86, y: 0.12 };
    state.pixelImg = null;

    if (round.imgUrl) {
      const mode = (round.revealMode === 'tiles' || round.revealMode === 'pixel') ? round.revealMode : 'zoom';
      state.revealMode = mode;
      photoWrap.classList.remove('hidden');
      photoImg.src = round.imgUrl;

      if (mode === 'tiles') {
        // The host always draws this mode's photo at full clarity and covers it with 16
        // physical tiles instead (see StarEngine.drawCanvas) - mirror that exactly: no
        // blur/zoom on the image itself, just the covering grid opening over time.
        photoImg.style.setProperty('--p-reveal-blur', '0px');
        photoImg.style.setProperty('--p-reveal-scale', '1');
        tilesOverlay.classList.remove('hidden');
        tilesOverlay.innerHTML = Array.from({ length: 16 }, (_, i) => {
          const isOpen = state.openedTileSet.has(i);
          return `<div class="p-q-tile${isOpen ? ' open' : ''}" data-tile="${i}">${isOpen ? '' : (i + 1)}</div>`;
        }).join('');
      } else if (mode === 'pixel') {
        photoImg.classList.add('hidden');
        pixelCanvas.classList.remove('hidden');
        const img = new Image();
        // No crossOrigin here on purpose: this canvas only ever draws the image (never reads
        // its pixels back with getImageData/toDataURL), so CORS access isn't needed - and
        // requesting it anyway would make the image fail to load entirely on any real photo
        // host that doesn't send CORS headers (most don't), leaving the mosaic blank all
        // round. If the image still fails for some other reason, fall back to the plain
        // blurred <img> rather than showing nothing.
        img.onload = () => { if (state.pixelImg === img) drawPixelCanvas(state.currentRevealStep); };
        img.onerror = () => {
          if (state.pixelImg !== img) return;
          state.revealMode = 'zoom';
          pixelCanvas.classList.add('hidden');
          photoImg.classList.remove('hidden');
          applyZoomStep(photoImg, state.currentRevealStep, state.zoomOrigin);
        };
        img.src = round.imgUrl;
        state.pixelImg = img;
      } else {
        applyZoomStep(photoImg, state.currentRevealStep, state.zoomOrigin);
      }
    } else {
      state.revealMode = null;
      photoWrap.classList.add('hidden');
      photoImg.removeAttribute('src');
    }

    const labels = ['A', 'B', 'C', 'D'];
    const ansWrap = $('p-answers');
    ansWrap.innerHTML = '';

    (round.choices || []).forEach((txt, i) => {
      const btn = document.createElement('button');
      btn.className = `p-ans-btn c${i % 4}`;
      btn.dataset.idx = String(i);
      btn.type = 'button';

      const badge = document.createElement('span');
      badge.className = 'p-ans-letter';
      badge.textContent = labels[i] || '';

      const span = document.createElement('span');
      span.textContent = String(txt || '');

      btn.appendChild(badge);
      btn.appendChild(span);
      ansWrap.appendChild(btn);
    });

    $('p-locked-note').classList.add('hidden');
    if (state.eliminated) {
      lockAnswerButtons(true);
      $('p-locked-note').textContent = '😢 คุณตกรอบแล้ว ดูการแข่งขันต่อบนจอใหญ่นะ!';
      $('p-locked-note').classList.remove('hidden');
    } else if (state.pickedIdx >= 0) {
      lockAnswerButtons(true);
      $('p-locked-note').textContent = '🔒 ส่งคำตอบแล้ว! รอพิธีกรเฉลยบนจอใหญ่...';
      $('p-locked-note').classList.remove('hidden');
    } else {
      ansWrap.querySelectorAll('.p-ans-btn').forEach(btn => {
        btn.onclick = () => {
          if (!state.hostReady || !state.joined || state.pickedIdx >= 0 || state.paused || state.eliminated) return;
          const idx = parseInt(btn.dataset.idx, 10);
          state.pickedIdx = idx;
          state.answerConfirmed = false;
          lockAnswerButtons(true);
          $('p-locked-note').textContent = '⏳ กำลังส่งคำตอบไปยังจอใหญ่...';
          $('p-locked-note').classList.remove('hidden');
          if (navigator.vibrate) navigator.vibrate(25);
          if (client) client.send({ type: 'answer', roundId: round.id, choiceIdx: idx });
        };
      });
    }

    showScreen('play');
    startLocalTimer(round.durationMs, round.remainingMs, round.status === 'paused');
    // The pixel canvas can't size itself (clientWidth/Height) until its section is actually
    // visible, which only just happened via showScreen() above - redraw once the layout has
    // settled so the very first frame isn't blank instead of maximally blocky.
    if (state.revealMode === 'pixel') requestAnimationFrame(() => drawPixelCanvas(state.currentRevealStep));
  };

  const finishShowResult = (msg) => {
    const me = msg.me || {};
    state.score = typeof me.totalScore === 'number' ? me.totalScore : state.score;
    state.rank = me.rank || state.rank;
    updateTopbar();

    const ok = !!me.isCorrect;
    // Millionaire only: me.eliminated means this specific reveal is the one that knocked this
    // player out of the climb (set by PartyScoring.revealCurrentRound) - say so plainly
    // instead of the normal "ตอบผิด" wording, since here it also means no more questions.
    const justEliminated = false;
    $('p-res-mascot').src = pickRandomMascot(ok ? 'cheer' : 'shock');
    $('p-res-title').textContent = ok
      ? '🎉 ตอบถูกต้อง!'
      : (justEliminated ? '💥 ตกรอบแล้ว!' : (me.answered ? '😅 พลาดไปนิดเดียว!' : '⏱ ไม่ได้ส่งคำตอบข้อนี้'));
    $('p-res-title').style.color = ok ? '#80ff9f' : '#ff859d';
    const isPrev = !!(msg.isPreview || me.isPreview || (state.currentRound && state.currentRound.isPreview));
    $('p-res-gain').textContent = isPrev
      ? '🧪 ทดลอง (ไม่เก็บคะแนน)'
      : (ok ? `+${Number(me.points || 0).toLocaleString()} แต้ม` : '+0 แต้ม');
    $('p-res-answer').textContent = `เฉลยที่ถูกต้อง: ${msg.correctText || '-'}`;

    const bd = me.breakdown || {};
    const bdWrap = $('p-breakdown');
    bdWrap.innerHTML = '';
    if (!isPrev) {
      const baseLbl = bd.listenRound ? `ฐานถูก (รอบ ${bd.listenRound})` : 'ฐานถูก';
      [
        { label: baseLbl, val: `+${Number(bd.base || 0)}` },
        { label: 'โบนัสความเร็ว', val: `+${Number(bd.speed || 0)}` },
        { label: `คอมโบ ${me.streak ? `x${me.streak}` : ''}`, val: `+${Number(bd.streakBonus || 0)}` }
      ].forEach(item => {
        const box = document.createElement('div');
        box.className = 'p-bd-box';
        box.appendChild(document.createTextNode(item.label));
        const b = document.createElement('b');
        b.textContent = item.val;
        box.appendChild(b);
        bdWrap.appendChild(box);
      });
    }

    const resBar = $('p-res-audio-bar');
    if (resBar && !(state.currentRound && state.currentRound.gameType === 'song')) resBar.classList.add('hidden');
    $('p-res-rank-line').textContent = isPrev
      ? `โหมดทดลอง • คะแนนสะสมของคุณยังเท่าเดิม (${state.score.toLocaleString()} แต้ม)`
      : `คะแนนสะสม ${state.score.toLocaleString()} แต้ม • ตอนนี้อยู่อันดับ ${state.rank}`;
    showScreen('result');
  };

  // Star rounds (the only ones carrying an imgUrl) get a short "reveal beat" on THIS photo
  // before jumping to the separate score screen: snap the photo to fully clear + zoomed all
  // the way out, slide the name-tag plate up over it, hold a moment, then continue into the
  // normal result flow - instead of the photo just vanishing and the name only showing up
  // later as plain text.
  const showResult = (msg) => {
    stopTimer();
    const photoRound = state.currentRound && state.currentRound.imgUrl;
    if (!photoRound) { finishShowResult(msg); return; }

    const photoImg = $('p-q-photo');
    const nametag = $('p-q-nametag');
    photoImg.style.setProperty('--p-reveal-blur', '0px');
    photoImg.style.setProperty('--p-reveal-scale', '1');
    photoImg.style.transformOrigin = '50% 42%';
    if (state.revealMode === 'tiles') {
      $('p-q-tiles').querySelectorAll('.p-q-tile').forEach(el => el.classList.add('open'));
    } else if (state.revealMode === 'pixel') {
      drawPixelCanvas(5);
    }
    const me = msg.me || {};
    const ok = !!me.isCorrect;
    nametag.innerHTML = '';
    const nameLine = document.createElement('div');
    nameLine.textContent = `${ok ? '✅' : '🔎'} ${msg.correctText || ''}`;
    nametag.appendChild(nameLine);
    const sub = document.createElement('span');
    sub.textContent = 'เฉลยแล้ว!';
    nametag.appendChild(sub);
    nametag.classList.add('open');
    $('p-locked-note').textContent = '🎉 เฉลยแล้ว! ดูคะแนนกันต่อ...';
    $('p-locked-note').classList.remove('hidden');
    if (state.revealBeatTimerId) clearTimeout(state.revealBeatTimerId);
    state.revealBeatTimerId = setTimeout(() => finishShowResult(msg), 1300);
  };

  const showAwards = (msg) => {
    stopTimer();
    $('p-res-mascot').src = pickRandomMascot('cheer');
    $('p-res-title').textContent = '🏆 ประกาศผลผู้ชนะแล้ว!';
    $('p-res-title').style.color = '#fff69e';
    $('p-res-gain').textContent = `${state.score.toLocaleString()} แต้ม`;
    const topTxt = (msg.top3 || []).map((t, i) => `${i + 1}. ${t.name} (${Number(t.score || 0).toLocaleString()})`).join(' • ');
    $('p-res-answer').textContent = topTxt || 'ดูผลรางวัลบนจอใหญ่ได้เลย!';
    $('p-breakdown').innerHTML = '';
    $('p-res-rank-line').textContent = `คุณจบการแข่งขันที่อันดับ ${state.rank}`;
    showScreen('result');
  };

  const renderSpyScreen = () => {
    const spy = state.spy || (state.spy = { publicState: null, privateCard: null, pendingAction: false, actionNote: '' });
    const pub = spy.publicState || {};
    const card = spy.privateCard;
    showScreen('spy');
    updateTopbar();
    const spyPhaseLbl = pub.phase === 'lobby' ? 'รอเริ่มเกม' : (pub.phase === 'questions' ? 'ช่วงถามคำถาม' : (pub.phase === 'vote' ? 'ลงคะแนน' : 'สรุปผล'));
    $('p-spy-phase').textContent = pub.isPreview ? `🧪 ทดลอง • ${spyPhaseLbl}` : spyPhaseLbl;
    if (card && card.isSpy) $('p-spy-role').innerHTML = '<img class="spy-cat-emo" src="images/ui/spy_cat_06.webp" alt="" /> คุณคือสายลับ!';
    else $('p-spy-role').textContent = card ? `🎭 ${card.roleTitle || 'พลเมือง'}` : 'กำลังรอพิธีกรแจกบทบาท…';
    $('p-spy-location').textContent = card && !card.isSpy && card.location ? `${card.location.icon || '📍'} ${card.location.name}` : (card && card.isSpy ? 'สถานที่ลับคือความลับ — จับคำใบ้จากเพื่อนให้ได้' : '');

    const participants = Array.isArray(pub.participants) ? pub.participants : [];
    const askedIds = Array.isArray(pub.askedIds) ? pub.askedIds : [];
    const hasAsked = askedIds.includes(state.playerId) || spy.submittedRoundId === pub.roundId;
    const isMyTurn = pub.phase === 'questions' && pub.currentTurnId === state.playerId && !hasAsked;
    const hasVoted = (Array.isArray(pub.hasVotedIds) && pub.hasVotedIds.includes(state.playerId)) || spy.votedRoundId === pub.roundId;
    const questionBox = $('p-spy-question-box');
    const voteBox = $('p-spy-vote-box');
    const resultBox = $('p-spy-result');
    const status = $('p-spy-status');

    if (pub.phase === 'lobby') {
      status.textContent = `เข้าห้องแล้ว ${participants.length} คน • รอพิธีกรเริ่มเกม (จำกัด ${pub.maxPlayers || 8} คน)`;
    } else if (pub.phase === 'questions') {
      status.textContent = isMyTurn
        ? `🎤 ถึงตาคุณแล้ว! พิมพ์คำถาม 1 ข้อแล้วกดส่งต่อ (${askedIds.length}/${pub.totalTurns || participants.length})`
        : `กำลังถึงคิว ${pub.currentTurnName || 'ผู้เล่นคนถัดไป'} • ถามแล้ว ${askedIds.length}/${pub.totalTurns || participants.length} คน`;
    } else if (pub.phase === 'vote') {
      status.textContent = `🗳️ ทุกคนลงคะแนนบนหน้านี้ • ส่งแล้ว ${pub.votesReceived || 0}/${pub.totalVotes || participants.length} คน`;
    } else if (pub.phase === 'result') {
      status.textContent = 'ประกาศผลจ้อจี้รอบนี้แล้ว';
    } else {
      status.textContent = spy.actionNote || 'เชื่อมต่อเกมจ้อจี้';
    }
    if (spy.actionNote && pub.phase !== 'lobby' && pub.phase !== 'result') status.textContent = spy.actionNote;

    const feed = $('p-spy-feed');
    feed.innerHTML = '';
    const history = Array.isArray(pub.history) ? pub.history : [];
    if (!history.length) {
      const empty = document.createElement('div'); empty.className = 'p-spy-empty'; empty.textContent = 'ยังไม่มีคำถาม — รอผู้เล่นคนแรกเริ่มถาม'; feed.appendChild(empty);
    } else {
      history.forEach((item, idx) => {
        const row = document.createElement('div'); row.className = 'p-spy-feed-row';
        const name = document.createElement('b'); name.textContent = `${idx + 1}. ${item.playerName || 'ผู้เล่น'}`;
        const q = document.createElement('span'); q.textContent = item.question || '';
        row.append(name, q); feed.appendChild(row);
      });
    }

    questionBox.classList.toggle('hidden', !isMyTurn);
    voteBox.classList.toggle('hidden', pub.phase !== 'vote');
    resultBox.classList.toggle('hidden', pub.phase !== 'result');
    if (isMyTurn) {
      $('btn-spy-submit-question').disabled = !!spy.pendingAction;
      $('btn-spy-submit-question').textContent = spy.pendingAction ? 'กำลังส่งคำถาม…' : 'ส่งคำถาม & ส่งต่อ ▶';
    }

    const voteGrid = $('p-spy-vote-grid');
    voteGrid.innerHTML = '';
    if (pub.phase === 'vote') {
      if (hasVoted) {
        $('p-spy-vote-note').textContent = '🔒 ส่งคะแนนโหวตแล้ว รอผู้เล่นคนอื่นลงคะแนน';
      } else {
        $('p-spy-vote-note').textContent = spy.pendingAction ? 'กำลังส่งคะแนนโหวต…' : 'เลือกผู้ต้องสงสัยได้ 1 คน และเปลี่ยนคะแนนไม่ได้';
        participants.filter(p => p.id !== state.playerId).forEach(p => {
          const btn = document.createElement('button'); btn.className = 'p-spy-vote-btn'; btn.type = 'button';
          btn.disabled = !!spy.pendingAction;
          const img = document.createElement('img'); img.src = sanitizeAvatar(p.avatar); img.alt = '';
          const name = document.createElement('span'); name.textContent = p.name || 'ผู้เล่น';
          btn.append(img, name);
          btn.onclick = () => {
            if (!client || spy.pendingAction || hasVoted) return;
            spy.pendingAction = true; spy.votedRoundId = pub.roundId; spy.actionNote = 'กำลังส่งคะแนนโหวต…'; renderSpyScreen();
            client.send({ type: 'spy_vote', roundId: pub.roundId, targetId: p.id });
          };
          voteGrid.appendChild(btn);
        });
      }
    }

    if (pub.phase === 'result' && pub.result) {
      resultBox.innerHTML = '';
      const title = document.createElement('b');
      const winTxt = pub.result.winner === 'civilian' ? '🏆 ฝ่ายชาวบ้านชนะ!' : '🕵️ ฝ่ายสายลับชนะ!';
      title.textContent = pub.isPreview ? `🧪 จบทดลอง (ไม่เก็บคะแนน) • ${winTxt}` : winTxt;
      const reason = document.createElement('div'); reason.textContent = pub.result.reason || '';
      const place = document.createElement('div');
      const loc = pub.result.location || {};
      place.textContent = `สถานที่ลับ: ${loc.icon || '📍'} ${loc.name || '-'}`;
      const roles = document.createElement('div'); roles.style.marginTop = '8px';
      (pub.result.roles || []).forEach(p => {
        const line = document.createElement('div');
        line.textContent = `${p.name}: ${p.isSpy ? '🕵️ สายลับ' : `🎭 ${p.roleTitle || 'พลเมือง'}`}`;
        roles.appendChild(line);
      });
      resultBox.append(title, reason, place, roles);
    }
  };

  const applySpyPublicState = (publicState) => {
    if (!publicState || typeof publicState !== 'object') return;
    const previousRoundId = state.spy.publicState && state.spy.publicState.roundId;
    if (previousRoundId && previousRoundId !== publicState.roundId) {
      state.spy.privateCard = null;
      state.spy.submittedRoundId = '';
      state.spy.votedRoundId = '';
    }
    state.spy.publicState = publicState;
    state.spy.pendingAction = false;
    state.spy.actionNote = '';
    if ((publicState.askedIds || []).includes(state.playerId)) state.spy.submittedRoundId = publicState.roundId;
    else if (state.spy.submittedRoundId !== publicState.roundId) state.spy.submittedRoundId = '';
    if ((publicState.hasVotedIds || []).includes(state.playerId)) state.spy.votedRoundId = publicState.roundId;
    else if (state.spy.votedRoundId !== publicState.roundId) state.spy.votedRoundId = '';
    renderSpyScreen();
  };

  const sendJoin = () => {
    if (!client || !state.hostReady) return;
    client.send({
      type: 'join',
      name: state.name,
      table: state.table,
      avatar: state.avatar
    });
  };

  const probeRoom = (code) => {
    const cleanCode = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (state.probeTimerId) { clearTimeout(state.probeTimerId); state.probeTimerId = null; }
    state.roomCode = cleanCode;
    state.hostReady = false;
    state.hostSessionId = '';
    state.joined = false;
    setJoinEnabled(false);

    if (client) { client.destroy(); client = null; }
    if (cleanCode.length < 4) {
      setConnBar('กรอกรหัสห้อง 4 หลักจากจอใหญ่เพื่อเข้าร่วมเกม', 'warn');
      return;
    }

    setConnBar(`กำลังตรวจสอบห้อง ${cleanCode} กับหน้าจอพิธีกร...`, 'warn');
    state.probeTimerId = setTimeout(() => {
      if (!state.hostReady) {
        onHostUnavailable('พิธีกรยังไม่ได้เปิดเกม กรุณารอให้พิธีกรเปิดห้องก่อน');
      }
    }, 4500);

    client = GSC.PartyTransport.createClient(cleanCode, state.playerId, {
      onStatus: (st, detail) => {
        if (!state.hostReady && (st === 'waiting_host' || st === 'offline' || st === 'reconnecting')) {
          onHostUnavailable('พิธีกรยังไม่ได้เปิดเกม กรุณารอให้พิธีกรเปิดห้องก่อน');
        } else if (!state.hostReady) {
          setConnBar(detail || 'กำลังตรวจสอบห้องกับหน้าจอพิธีกร...', 'warn');
        }
      },
      onOpen: () => {
        if (client) client.send({ type: 'hello' });
      },
      onHostLost: () => {
        onHostUnavailable('พิธีกรปิดห้องหรือสัญญาณขาดชั่วคราว กำลังรอพิธีกร...');
      },
      onMessage: (msg) => {
        if (!msg || !msg.type) return;

        if (msg.type === 'host_closed' || msg.type === 'room_closed') {
          onHostUnavailable(msg.message || 'พิธีกรปิดห้องแล้ว กรุณารอพิธีกรเปิดห้องใหม่');
          showScreen('join');
          return;
        }

        if (msg.type === 'host_ready' || msg.type === 'host_heartbeat') {
          if (msg.roomCode && String(msg.roomCode).toUpperCase() !== state.roomCode) return;
          const prevSession = state.hostSessionId;
          state.hostReady = true;
          state.hostSessionId = String(msg.hostSessionId || '');
          if (typeof msg.playerAudioMuted === 'boolean') applyHostAudioPolicy(msg.playerAudioMuted);
          setJoinEnabled(true);
          startHeartbeat();

          if (!state.joined || (prevSession && prevSession !== state.hostSessionId)) {
            setConnBar(`พิธีกรเปิดห้อง ${state.roomCode} แล้ว — กดเข้าร่วมได้เลย!`, 'ok');
            if ((state.autoRejoinPending || state.joined) && state.name) {
              sendJoin();
            }
          } else {
            setConnBar(`เชื่อมต่อห้อง ${state.roomCode} สำเร็จ`, 'ok');
            // Re-enable answer buttons only if the round is CURRENTLY open on the host
            // (msg.roundStatus is live) AND this player's own local timer hasn't run out yet.
            // state.currentRound.status is a one-time snapshot taken at round_start and never
            // updates again, so it must never be used alone to decide this. Also never for an
            // eliminated player (Millionaire) - they have no answer to re-enable; the periodic
            // heartbeat would otherwise silently undo the "ตกรอบแล้ว" lock between questions.
            if (state.currentRound && msg.roundStatus === 'open' && state.pickedIdx < 0 && !state.paused
                && !state.eliminated && Date.now() < state.roundEndLocal) {
              lockAnswerButtons(false);
              $('p-locked-note').classList.add('hidden');
            }
          }
          return;
        }

        if (msg.type === 'join_rejected') {
          setConnBar(msg.message || 'ไม่สามารถเข้าห้องได้ กรุณาตรวจสอบข้อมูล', 'warn');
          return;
        }

        if (msg.type === 'joined') {
          if (!state.hostReady) return;
          state.joined = true;
          state.autoRejoinPending = true;
          state.hostSessionId = String(msg.hostSessionId || state.hostSessionId);
          state.score = msg.player ? msg.player.score : 0;
          state.rank = msg.rank || 1;
          if (typeof msg.playerAudioMuted === 'boolean') applyHostAudioPolicy(msg.playerAudioMuted);
          updateTopbar();
          syncMuteButtonsUI();
          setConnBar(`เชื่อมต่อห้อง ${state.roomCode} สำเร็จ`, 'ok');
          if (msg.spySnapshot && msg.spySnapshot.publicState) {
            applySpyPublicState(msg.spySnapshot.publicState);
            if (msg.spySnapshot.privateCard) state.spy.privateCard = msg.spySnapshot.privateCard;
            renderSpyScreen();
          } else if (msg.hazardSnapshot) {
            state.hazard = { state: msg.hazardSnapshot, pending: false };
            renderHazardScreen();
          } else if (msg.activeRound) {
            openRound(msg.activeRound);
            if (msg.songAudio) playSongAudio(msg.songAudio, false);
          } else showScreen('wait');
          return;
        }

        if (!state.hostReady || !state.joined) return;

        if (msg.type === 'spy_closed') {
          state.spy = { publicState: null, privateCard: null, pendingAction: false, actionNote: '', submittedRoundId: '', votedRoundId: '' };
          $('p-wait-title').textContent = 'Host ปิดรอบจ้อจี้แล้ว';
          $('p-wait-sub').textContent = msg.message || 'รอ Host เปิดห้องเกมรอบใหม่';
          showScreen('wait');
          return;
        }

        if (msg.type === 'spy_state' && msg.state) {
          applySpyPublicState(msg.state);
          return;
        }
        if (msg.type === 'spy_private' && msg.card) {
          state.spy.privateCard = msg.card;
          renderSpyScreen();
          return;
        }
        if (msg.type === 'spy_action_ack') {
          state.spy.pendingAction = false;
          state.spy.actionNote = msg.message || (msg.accepted ? 'บันทึกแล้ว' : 'ไม่สามารถส่งรายการนี้ได้');
          if (msg.accepted && msg.action === 'question') {
            state.spy.submittedRoundId = (state.spy.publicState || {}).roundId || '';
            $('p-spy-question').value = '';
            state.spy.actionNote = 'ส่งคำถามแล้ว ระบบส่งต่อให้คนถัดไป';
          } else if (msg.accepted && msg.action === 'vote') {
            state.spy.votedRoundId = (state.spy.publicState || {}).roundId || '';
          } else if (!msg.accepted && msg.action === 'question') {
            state.spy.submittedRoundId = '';
          } else if (!msg.accepted && msg.action === 'vote') {
            state.spy.votedRoundId = '';
          }
          renderSpyScreen();
          return;
        }

        if (msg.type === 'hazard_state' && msg.state) {
          const prevOver = state.hazard.state && state.hazard.state.gameOver;
          state.hazard.state = msg.state;
          state.hazard.pending = false;
          if (!prevOver && msg.state.gameOver && !msg.state.clearedWin && navigator.vibrate) {
            navigator.vibrate([120, 60, 180]);
          }
          renderHazardScreen();
          return;
        }
        if (msg.type === 'hazard_closed') {
          state.hazard = { state: null, pending: false };
          $('p-wait-title').textContent = 'Host ปิดเกมวัดดวงงับแล้ว';
          $('p-wait-sub').textContent = msg.message || 'รอ Host เปิดเกมถัดไปบนจอใหญ่';
          showScreen('wait');
          return;
        }
        if (msg.type === 'hazard_action_ack') {
          state.hazard.pending = false;
          if (!msg.accepted && msg.message) {
            const evEl = $('p-haz-event');
            if (evEl) { evEl.textContent = msg.message; evEl.classList.remove('hidden'); }
          }
          if (state.hazard.state) renderHazardScreen();
          return;
        }

        if (msg.type === 'player_audio_policy') {
          applyHostAudioPolicy(!!msg.muted);
          return;
        }
        if (msg.type === 'song_audio') {
          playSongAudio(msg, false);
          return;
        }
        if (msg.type === 'song_audio_stop') {
          stopSongAudio();
          return;
        }

        if (msg.type === 'round_start' && msg.round) {
          openRound(msg.round);
        } else if (msg.type === 'round_pause' && state.currentRound && msg.roundId === state.currentRound.id) {
          startLocalTimer(state.currentRound.durationMs, msg.remainingMs, !!msg.paused);
          if (!msg.paused && state.pickedIdx < 0 && !state.eliminated) lockAnswerButtons(false);
        } else if (msg.type === 'answer_ack') {
          if (msg.accepted) {
            state.answerConfirmed = true;
            $('p-locked-note').textContent = '🔒 ล็อกคำตอบเรียบร้อย! รอพิธีกรเฉลยบนจอใหญ่...';
            $('p-locked-note').classList.remove('hidden');
          } else if (msg.reason === 'time_up' || msg.reason === 'round_closed') {
            $('p-locked-note').textContent = '⏱ หมดเวลาพอดี ส่งไม่ทันข้อนี้!';
            $('p-locked-note').classList.remove('hidden');
          } else if (msg.reason === 'already_answered' && typeof msg.choiceIdx === 'number') {
            state.pickedIdx = msg.choiceIdx;
            state.answerConfirmed = true;
            lockAnswerButtons(true);
            $('p-locked-note').textContent = '🔒 ล็อกคำตอบเรียบร้อย! รอพิธีกรเฉลยบนจอใหญ่...';
            $('p-locked-note').classList.remove('hidden');
          }
        } else if (msg.type === 'round_progress' && state.currentRound && msg.roundId === state.currentRound.id) {
          if (state.pickedIdx < 0 && typeof msg.points === 'number') {
            const el = $('p-live-points');
            if (state.currentRound.gameType === 'song' && (msg.listenRound === 1 || msg.listenRound === 2)) {
              el.innerHTML = msg.listenRound === 2
                ? '🔁 รอบที่ 2 • ตอบตอนนี้ได้สูงสุด <span id="p-live-points-val">550</span> แต้ม'
                : '🎧 รอบที่ 1 • ตอบตอนนี้ได้เต็มสูงสุด <span id="p-live-points-val">1,000</span> แต้ม';
            } else if ($('p-live-points-val')) {
              $('p-live-points-val').textContent = String(msg.points);
            }
            el.classList.remove('hidden');
            el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
          }
          if (state.pickedIdx < 0 && state.currentRound.imgUrl) {
            if (msg.zoomOrigin && typeof msg.zoomOrigin.x === 'number') state.zoomOrigin = msg.zoomOrigin;
            if (typeof msg.revealStep === 'number') state.currentRevealStep = Math.max(1, Math.min(5, msg.revealStep));
            if (typeof msg.revealPct === 'number') state.currentRevealPct = Math.max(0, Math.min(1, msg.revealPct));
            state.currentRound.revealState = {
              points: typeof msg.points === 'number' ? msg.points : (state.currentRound.revealState?.points || 0),
              zoomOrigin: state.zoomOrigin,
              revealPct: state.currentRevealPct,
              openedTiles: Array.isArray(msg.openedTiles) ? [...msg.openedTiles] : (state.currentRound.revealState?.openedTiles || []),
              revealStep: state.currentRevealStep
            };
            if (state.revealMode === 'tiles' && Array.isArray(msg.openedTiles)) {
              msg.openedTiles.forEach(i => {
                if (state.openedTileSet.has(i)) return;
                state.openedTileSet.add(i);
                const el = $('p-q-tiles').querySelector(`[data-tile="${i}"]`);
                if (el) el.classList.add('open');
              });
            } else if (state.revealMode === 'pixel' && typeof msg.revealStep === 'number') {
              drawPixelCanvas(state.currentRevealStep);
            } else if (state.revealMode === 'zoom') {
              applyZoomStep($('p-q-photo'), state.currentRevealStep, state.zoomOrigin);
            }
          }
        } else if (msg.type === 'round_result') {
          showResult(msg);
        } else if (msg.type === 'awards') {
          showAwards(msg);
        } else if (msg.type === 'scores_reset') {
          state.score = 0;
          state.rank = '-';
          updateTopbar();
          $('p-wait-title').textContent = 'เริ่มรอบการแข่งขันใหม่แล้ว!';
          showScreen('wait');
        }
      }
    });
  };

  const handleJoinClick = () => {
    const code = $('inp-room').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const name = $('inp-name').value.trim();
    const table = $('inp-table').value.trim();
    if (!code || code.length < 4) {
      setConnBar('กรุณากรอกรหัสห้อง 4 หลักจากจอใหญ่', 'warn');
      return;
    }
    if (!name) {
      setConnBar('กรุณากรอกชื่อเล่นของคุณก่อนเข้าห้อง', 'warn');
      return;
    }
    if (!state.hostReady || state.roomCode !== code) {
      state.name = name.slice(0, 20);
      state.table = table.slice(0, 14);
      state.autoRejoinPending = true;
      probeRoom(code);
      return;
    }

    state.name = name.slice(0, 20);
    state.table = table.slice(0, 14);
    state.autoRejoinPending = true;
    saveProfile({
      playerId: state.playerId,
      roomCode: state.roomCode,
      name: state.name,
      table: state.table,
      avatar: state.avatar
    });
    updateTopbar();
    setConnBar('กำลังยืนยันการเข้าห้องกับพิธีกร...', 'warn');
    sendJoin();
  };

  // Init form & strict host-ready gate
  $('inp-room').value = state.roomCode;
  $('inp-name').value = state.name;
  $('inp-table').value = state.table;
  renderAvatars();
  setJoinEnabled(false);

  $('inp-room').addEventListener('input', (e) => {
    const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    e.target.value = val;
    if (val !== state.roomCode) {
      state.autoRejoinPending = false;
      probeRoom(val);
    }
  });

  $('btn-spy-submit-question').onclick = () => {
    const spy = state.spy;
    const pub = spy.publicState || {};
    const question = $('p-spy-question').value.trim();
    if (!client || !question || spy.pendingAction || pub.phase !== 'questions' || pub.currentTurnId !== state.playerId) return;
    spy.pendingAction = true; spy.submittedRoundId = pub.roundId; spy.actionNote = 'กำลังส่งคำถาม…'; renderSpyScreen();
    client.send({ type: 'spy_question', roundId: pub.roundId, question });
  };

  window.addEventListener('pointerdown', unlockPlayerAudio, { passive: true, once: true });
  if ($('btn-p-song-play')) {
    $('btn-p-song-play').onclick = () => {
      if (state.songAudio.hostMuted) { syncMuteButtonsUI(); return; }
      if (state.songAudio.lastPayload) playSongAudio(state.songAudio.lastPayload, true);
    };
  }
  if ($('btn-p-res-play')) {
    $('btn-p-res-play').onclick = () => {
      if (state.songAudio.hostMuted) { syncMuteButtonsUI(); return; }
      if (state.songAudio.lastPayload) playSongAudio(state.songAudio.lastPayload, true);
    };
  }
  ['btn-p-top-mute', 'btn-p-song-mute', 'btn-p-res-mute'].forEach(id => {
    const b = $(id);
    if (b) b.onclick = () => toggleUserMute();
  });
  syncMuteButtonsUI();
  $('btn-join').onclick = () => { unlockPlayerAudio(); handleJoinClick(); };
  $('btn-edit-profile').onclick = () => {
    state.joined = false;
    state.autoRejoinPending = false;
    randomizeWaitMascot();
  showScreen('join');
  };

  if (state.roomCode.length >= 4) {
    // Only auto-rejoin after host_ready confirms the room is actually open!
    state.autoRejoinPending = Boolean(state.name);
    probeRoom(state.roomCode);
  } else {
    setConnBar('กรอกรหัสห้อง 4 หลักจากจอใหญ่เพื่อเข้าร่วมเกม', 'warn');
  }
})();
