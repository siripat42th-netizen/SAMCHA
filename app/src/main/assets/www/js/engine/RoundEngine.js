window.GSC = window.GSC || {};
GSC.PolaroidExporter = {
  exportSummary(session) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const ctx = c.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
    bg.addColorStop(0, '#130633'); bg.addColorStop(0.5, '#2c106e'); bg.addColorStop(1, '#0b0420');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1920);
    const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 6;
    rr(64, 90, 952, 1740, 46); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffbd12'; rr(240, 150, 600, 76, 38); ctx.fill();
    ctx.fillStyle = '#240b52'; ctx.font = 'bold 38px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('แก๊งสามช่า ท้าเดา • Party Box', 540, 200);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 58px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    ctx.fillText(session.titleStamp || 'สรุปปาร์ตี้คืนนี้!', 540, 325);
    ctx.fillStyle = '#fff69e'; ctx.font = 'bold 148px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif'; ctx.fillText(`${session.score}`, 540, 480);
    ctx.font = 'bold 36px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif'; ctx.fillStyle = '#e2d8ff';
    ctx.fillText(session.teamName ? `${session.teamName} • ${session.deckTitle}` : `${session.deckTitle}`, 540, 555);
    ctx.fillText(`ทายถูก ${session.correctCount}  •  ข้าม ${session.passCount}  •  คอมโบสูงสุด x${session.maxStreak}`, 540, 616);
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff69e'; ctx.font = 'bold 34px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif'; ctx.fillText('สรุปรายการรอบนี้:', 108, 725);
    (session.records || []).slice(0, 20).forEach((rec, i) => {
      const col = i % 2, row = Math.floor(i / 2), x = 108 + col * 440, y = 762 + row * 82;
      ctx.fillStyle = rec.isCorrect ? 'rgba(34,229,116,0.22)' : 'rgba(168,85,247,0.22)';
      ctx.strokeStyle = rec.isCorrect ? '#22e574' : '#a855f7'; ctx.lineWidth = 3;
      rr(x, y, 420, 64, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '600 26px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
      ctx.fillText(`${rec.isCorrect ? '✓' : '⏭'} ${rec.word.text}`.slice(0, 22), x + 18, y + 42);
    });
    ctx.textAlign = 'center'; ctx.fillStyle = '#b7a6e8'; ctx.font = '600 28px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    ctx.fillText('แก๊งสามช่า ท้าเดา v5.4.9 • Single-Device Party Box', 540, 1775);
    GSC.NativeBridge.saveImage(c.toDataURL('image/png'), `gang_sam_cha_${Date.now()}.png`);
  }
};

GSC.RoundEngine = {
  HINT_AUTO_DELAY_MS: 10000,
  session: null,
  formatClock(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  },
  start(opts) {
    const { deck, durationSec, mode, controlMode, gimmicksEnabled, roundLabel, playerLabel, isRematch, isPreview = false, onFinish } = opts;
    GSC.AudioEngine.unlockAndStartBgm();
    GSC.AssetLoader.preloadDeck(deck);
    const fullQueue = GSC.HistoryTracker.orderSmart('words_global', deck.words, w => `${deck.id}::${w.text}`);
    const queue = isPreview ? fullQueue.slice(0, 1) : fullQueue;
    const isHotPotato = !isPreview && mode === 'potato';
    const effDurationSec = isPreview ? 30 : durationSec;
    const secretFuseMs = isHotPotato ? (14 + Math.floor(Math.random() * 14)) * 1000 : null;

    this.session = {
      deck, queue, idx: 0, phase: 'calibrate',
      remainingMs: isHotPotato ? secretFuseMs : effDurationSec * 1000,
      totalMs: isHotPotato ? secretFuseMs : effDurationSec * 1000,
      isPreview: !!isPreview,
      isHotPotato, mode: isPreview ? 'classic' : mode, controlMode, gimmicksEnabled: isPreview ? false : gimmicksEnabled, wordElapsedMs: 0, hintShownForWord: false,
      score: 0, streak: 0, maxStreak: 0, bossCleared: 0, isFever: false, isBoss: false,
      activeGimmick: 'NONE', bombRemainingMs: null, records: [], timerId: null, lastTickAt: 0, flashLock: false, onFinish
    };

    GSC.SceneManager.go('game');
    GSC.NativeBridge.setOrientation('landscape');
    GSC.NativeBridge.setImmersive(true);

    document.body.classList.remove('vfx-fever', 'vfx-boss', 'vfx-danger');
    document.getElementById('pause-overlay').classList.remove('show');
    document.getElementById('boss-overlay').classList.remove('show');
    document.getElementById('flash-overlay').classList.remove('show');

    document.getElementById('hud-score').textContent = isPreview ? 'ทดลอง' : '0';
    document.getElementById('hud-round-label').textContent = isPreview ? '🧪 ทดลอง 1 คำ (ไม่เก็บคะแนน)' : (isHotPotato ? '🔥 ระเบิดส่งต่อ!' : roundLabel);
    document.getElementById('hud-category').textContent = deck.title;
    const cardCat = document.getElementById('word-card-cat-tag');
    if (cardCat) cardCat.textContent = `✦ ${deck.title}`;
    const arenaEl = document.querySelector('#scene-game .game-arena');
    if (arenaEl) arenaEl.classList.toggle('is-touch-mode', controlMode !== 'gyro');
    document.getElementById('hud-word-count').textContent = `1 / ${queue.length}`;
    document.getElementById('hud-fever').classList.add('hidden');
    document.getElementById('hud-timer-num').textContent = isHotPotato ? '💣 ??' : this.formatClock(effDurationSec * 1000);
    document.getElementById('hud-timer-num').classList.remove('urgent');
    document.getElementById('hud-timer-fill').style.width = '100%';
    document.getElementById('hud-timer-fill').classList.remove('urgent');
    document.getElementById('fever-meter-fill').style.height = '12%';
    document.getElementById('combo-rail-label').textContent = 'คอมโบ 0';
    document.getElementById('hud-player-pill').textContent = playerLabel;
    GSC.MascotDirector.setRailMascot('green');

    const ov = document.getElementById('game-overlay'); ov.classList.add('show');
    document.getElementById('overlay-countdown').classList.add('hidden');
    document.getElementById('btn-force-start').classList.remove('hidden');
    GSC.MascotDirector.showOverlayBanter(isRematch ? 'replay' : 'lobby');

    GSC.TiltController.bindCallbacks(
      (relDeg, norm, calibrated, action) => this.handleTilt(relDeg, norm, calibrated, action),
      (msg) => this.switchToTouch(msg)
    );

    if (controlMode === 'gyro') {
      document.getElementById('overlay-title').textContent = isHotPotato ? '💣 โหมดระเบิดส่งต่อ! ยกมือถือแนวนอน' : 'วางมือถือแนวนอนที่หน้าผาก!';
      document.getElementById('overlay-sub').textContent = isHotPotato ? 'ทายถูกแล้วรีบส่งเครื่องให้คนถัดไปก่อนระเบิดลับทำงาน!' : 'หันจอแนวนอนไปทางเพื่อน ถือให้นิ่ง 1 วินาที (ก้ม = ถูก / เงย = ข้าม)';
      document.getElementById('overlay-meter-wrap').classList.remove('hidden');
      document.getElementById('btn-switch-touch-now').classList.remove('hidden');
      document.getElementById('overlay-angle-text').textContent = 'กำลังปรับแนวหน้าจอและวัดมุมหน้าผาก...';
      GSC.TiltController.startDelayed(420);
    } else {
      document.getElementById('overlay-title').textContent = isHotPotato ? '💣 โหมดระเบิดส่งต่อ!' : 'เตรียมตัวให้พร้อม!';
      document.getElementById('overlay-sub').textContent = isHotPotato ? 'ทายถูกแล้วส่งเครื่องให้เพื่อนทันที ใครถืออยู่ตอนระเบิดลงโดนลงโทษ!' : 'โหมดแตะปุ่มบนจอแนวนอน กดเขียว=ถูก / ม่วง=ข้าม';
      document.getElementById('overlay-meter-wrap').classList.add('hidden');
      document.getElementById('btn-switch-touch-now').classList.add('hidden');
      this.startCountdown();
    }
  },
  switchToTouch(message) {
    if (!this.session) return;
    this.session.controlMode = 'touch';
    document.querySelector('#scene-game .game-arena')?.classList.add('is-touch-mode');
    GSC.TiltController.stop();
    document.getElementById('overlay-meter-wrap')?.classList.add('hidden');
    document.getElementById('btn-switch-touch-now')?.classList.add('hidden');
    if (message) GSC.UI.toast(message);
    if (this.session.phase === 'calibrate') this.startCountdown();
  },
  handleTilt(relDeg, norm, calibrated, action) {
    const s = this.session; if (!s || s.controlMode !== 'gyro' || s.phase === 'paused') return;
    if (s.phase === 'calibrate') {
      const pct = Math.max(8, Math.min(92, 50 + norm * 42));
      const dot = document.getElementById('tilt-meter-dot'); if (dot) dot.style.left = `${pct}%`;
      const txt = document.getElementById('overlay-angle-text');
      if (txt) {
        if (action === 'HOLD_UPRIGHT') { txt.textContent = `ยกมือถือตั้งตรงขึ้นระดับหน้าผากก่อนนะ (${Math.round(relDeg)}°)`; txt.style.color = '#fff69e'; }
        else if (calibrated) { txt.textContent = 'ตั้งศูนย์หน้าผากแนวนอนเรียบร้อย!'; txt.style.color = '#80ff9f'; }
        else { txt.textContent = 'ถือให้นิ่งสักครู่ กำลังล็อกมุมศูนย์...'; txt.style.color = '#38e8ff'; }
      }
      if (action === 'CALIBRATED') setTimeout(() => { if (this.session && this.session.phase === 'calibrate') this.startCountdown(); }, 380);
      return;
    }
    if (s.phase === 'playing') {
      const pip = document.getElementById('live-tilt-pip'); if (pip) pip.style.top = `${Math.max(10, Math.min(90, 50 - norm * 40))}%`;
      const railChar = document.getElementById('game-mascot'); if (railChar) railChar.style.transform = `rotate(${norm * 10}deg)`;
      if (action === 'CORRECT') this.answer(true);
      else if (action === 'PASS') this.answer(false);
    }
  },
  startCountdown() {
    const s = this.session; if (!s || s.phase !== 'calibrate') return;
    s.phase = 'countdown';
    document.getElementById('overlay-meter-wrap').classList.add('hidden');
    document.getElementById('btn-force-start').classList.add('hidden');
    document.getElementById('btn-switch-touch-now').classList.add('hidden');
    document.getElementById('overlay-title').textContent = 'เตรียมตัวให้พร้อม! เริ่มในอีก...';
    document.getElementById('overlay-sub').textContent = s.isHotPotato ? '💣 ระเบิดเวลาซ่อนอยู่! ทายถูกปุ๊บส่งเครื่องให้เพื่อนทันที!' : (s.mode === 'chaos' ? 'โหมด Chaos: ระวังกิมมิคพิเศษและ Boss Word x3!' : 'เพื่อน ๆ เตรียมใบ้ให้สุดเสียง!');
    const numEl = document.getElementById('overlay-countdown'); numEl.classList.remove('hidden');
    let step = 3;
    const tick = () => {
      if (!this.session || this.session.phase !== 'countdown') return;
      numEl.textContent = step > 0 ? String(step) : 'ลุย!';
      if (step > 0) GSC.MascotDirector.showOverlayBanter('countdown', 3 - step);
      else GSC.MascotDirector.showOverlayBanter('start');
      numEl.style.animation = 'none'; void numEl.offsetWidth; numEl.style.animation = 'countBurst 0.52s var(--spring)';
      GSC.VfxEngine.pulseRing(step > 0 ? '#ffbd12' : '#22e574');
      if (!this.session || this.session.phase !== 'countdown') return;
      if (step > 0) { GSC.AudioEngine.playTick(false); GSC.NativeBridge.vibrate('tick'); step--; this.session.cdTimer = setTimeout(tick, 820); }
      else { GSC.AudioEngine.playFever(); GSC.NativeBridge.vibrate('correct'); this.session.cdTimer = setTimeout(() => { if (this.session && this.session.phase === 'countdown') this.beginPlaying(); }, 440); }
    };
    tick();
  },
  beginPlaying() {
    const s = this.session; if (!s) return;
    s.phase = 'playing'; document.getElementById('game-overlay').classList.remove('show');
    this.renderCard(); this.startClock();
  },
  startClock() {
    const s = this.session; if (!s) return;
    if (s.timerId) clearInterval(s.timerId);
    s.lastTickAt = performance.now();
    let lastWhole = Math.ceil(s.remainingMs / 1000), lastBomb = 8, lastPotatoBeat = performance.now();
    s.timerId = setInterval(() => {
      if (!this.session || this.session.phase !== 'playing') return;
      const now = performance.now(); const dt = Math.min(250, now - s.lastTickAt); s.lastTickAt = now;
      if (!s.flashLock) {
        s.remainingMs = Math.max(0, s.remainingMs - dt);
        s.wordElapsedMs += dt;
        const curWord = s.queue[s.idx];
        if (curWord && curWord.hint && !s.hintShownForWord) {
          const hWrap = document.getElementById('word-hint-countdown');
          const hLbl = document.getElementById('word-hint-cd-label');
          const hFill = document.getElementById('word-hint-bar-fill');
          const hintEl = document.getElementById('game-hint-line');
          if (s.wordElapsedMs >= 10000) {
            s.hintShownForWord = true;
            if (hWrap) hWrap.classList.add('hidden');
            if (hintEl) {
              hintEl.innerHTML = `<span class="hint-sparkle">💡</span> <span>คำใบ้: ${curWord.hint}</span>`;
              hintEl.classList.remove('hidden');
              hintEl.classList.add('auto-revealed');
            }
          } else if (s.wordElapsedMs >= 5000) {
            const secLeft = Math.max(1, Math.ceil((10000 - s.wordElapsedMs) / 1000));
            const cdPct = Math.max(0, Math.min(100, ((s.wordElapsedMs - 5000) / 5000) * 100));
            if (hWrap) hWrap.classList.remove('hidden');
            if (hLbl) hLbl.textContent = `✨ คำใบ้ในอีก ${secLeft} วิ`;
            if (hFill) hFill.style.width = `${cdPct.toFixed(1)}%`;
          }
        }
      }
      const whole = Math.ceil(s.remainingMs / 1000), pct = (s.remainingMs / s.totalMs) * 100;
      const fillEl = document.getElementById('hud-timer-fill'), numEl = document.getElementById('hud-timer-num');
      if (s.isHotPotato) {
        fillEl.style.width = '100%'; fillEl.classList.add('urgent'); numEl.textContent = '💣 ??';
        const beatGap = Math.max(220, Math.round((s.remainingMs / s.totalMs) * 950));
        if (now - lastPotatoBeat >= beatGap) { lastPotatoBeat = now; GSC.AudioEngine.playTick(s.remainingMs < 5000); GSC.NativeBridge.vibrate('tick'); }
        if (s.remainingMs <= 0) { GSC.AudioEngine.playBomb(); GSC.NativeBridge.vibrate('bomb'); GSC.VfxEngine.shake(true); GSC.VfxEngine.pulseRing('#e81948'); this.finish(false, true); }
        return;
      }
      fillEl.style.width = `${pct}%`; numEl.textContent = this.formatClock(s.remainingMs);
      if (whole !== lastWhole) {
        lastWhole = whole;
        if (whole <= 10 && whole > 0) {
          fillEl.classList.add('urgent'); numEl.classList.add('urgent');
          GSC.AudioEngine.playTick(true); GSC.NativeBridge.vibrate('tick');
          if (whole === 10) { GSC.AudioEngine.setBgmMood('urgent'); GSC.MascotDirector.showGameBanter('urgent', 2400); }
          if (whole === 5) GSC.MascotDirector.showGameBanter('urgent5', 1800);
        }
      }
      if (s.activeGimmick === 'BOMB' && !s.flashLock && s.bombRemainingMs !== null) {
        s.bombRemainingMs -= dt; const bSec = Math.ceil(s.bombRemainingMs / 1000);
        document.getElementById('game-gimmick-banner').textContent = `ระเบิดเวลา! รีบตอบภายใน ${Math.max(0, bSec)} วิ`;
        if (bSec !== lastBomb && bSec > 0) { lastBomb = bSec; GSC.AudioEngine.playTick(true); }
        if (s.bombRemainingMs <= 0) this.explodeBomb();
      }
      if (s.remainingMs <= 0) this.finish(false, false);
    }, 80);
  },
  pause(fromLifecycle = false) {
    if (!this.session || this.session.phase !== 'playing') return;
    this.session.phase = 'paused';
    GSC.TiltController.pauseForBackground();
    if (!fromLifecycle) GSC.AudioEngine.playTap();
    document.getElementById('pause-overlay').classList.add('show');
  },
  resume() {
    if (!this.session || this.session.phase !== 'paused') return;
    document.getElementById('pause-overlay').classList.remove('show');
    this.session.phase = 'playing'; this.session.lastTickAt = performance.now();
    if (this.session.controlMode === 'gyro') GSC.TiltController.resumeFromBackground();
    GSC.AudioEngine.playTap();
  },
  pickGimmick(word, count) {
    const s = this.session;
    if (s.isHotPotato) return 'POTATO';
    if (!s.gimmicksEnabled) return 'NONE';
    if (count > 0 && count % 5 === 4) return 'BOSS';
    const chance = s.mode === 'chaos' ? 0.58 : 0.26;
    if (count === 0 || Math.random() > chance) return 'NONE';
    const pool = ['MIME', 'ONE_SYL', 'SFX', 'BOMB'];
    if (word.taboo && word.taboo.length >= 2) pool.push('TABOO');
    if (s.mode === 'chaos' || s.mode === 'team') pool.push('POTATO');
    return pool[Math.floor(Math.random() * pool.length)];
  },
  renderCard() {
    const s = this.session; if (!s) return;
    if (s.idx >= s.queue.length) s.idx = 0;
    const word = s.queue[s.idx];
    if (!s.isPreview) GSC.HistoryTracker.markPlayed('words_global', `${s.deck.id}::${word.text}`);
    document.getElementById('hud-word-count').textContent = `${s.idx + 1} / ${s.queue.length}`;
    const gimmick = this.pickGimmick(word, s.records.length);
    s.activeGimmick = gimmick; s.isBoss = gimmick === 'BOSS'; s.bombRemainingMs = gimmick === 'BOMB' ? 8000 : null;
    if (s.isBoss) {
      s.flashLock = true; GSC.AudioEngine.playBoss(); GSC.NativeBridge.vibrate('fever');
      GSC.VfxEngine.pulseRing('#ffbd12'); GSC.VfxEngine.burst(35);
      const bov = document.getElementById('boss-overlay'); bov.classList.add('show');
      GSC.MascotDirector.showGameBanter('boss', 2600);
      setTimeout(() => { bov.classList.remove('show'); if (this.session && this.session.phase === 'playing') this.session.flashLock = false; }, 920);
    }
    document.body.classList.toggle('vfx-boss', s.isBoss);
    document.getElementById('word-hero-card').classList.toggle('boss-mode', s.isBoss);
    document.getElementById('correct-pts-label').textContent = s.isPreview ? '(ทดลอง)' : `(+${s.isBoss ? 30 : (s.isFever ? 20 : 10)})`;
    const imgEl = document.getElementById('game-word-img');
    imgEl.src = GSC.DeckStore.resolveImage(word.customImg || word.img, 'images/ui/icon_star.webp'); imgEl.alt = word.text;
    imgEl.style.animation = 'none'; void imgEl.offsetWidth; imgEl.style.animation = 'artPop 0.24s var(--spring)';
    const wordEl = document.getElementById('game-word-text');
    wordEl.textContent = word.text;
    const wLen = (word.text || '').length;
    wordEl.classList.toggle('is-long', wLen >= 13 && wLen < 20);
    wordEl.classList.toggle('is-xlong', wLen >= 20);
    wordEl.style.animation = 'none'; void wordEl.offsetWidth; wordEl.style.animation = 'wordSwing 0.22s var(--spring)';
    const bEl = document.getElementById('game-gimmick-banner'); bEl.className = 'gimmick-tag';
    const tabooEl = document.getElementById('game-taboo-chips'); tabooEl.classList.remove('show');
    const map = {
      BOSS: { cls: 'boss', txt: 'BOSS WORD! ทายถูก x3 (+30 คะแนน)' }, MIME: { cls: 'mime', txt: 'ห้ามพูด! ทำท่าทางอย่างเดียว' },
      ONE_SYL: { cls: 'one-syl', txt: 'พูดคำใบ้ได้ทีละ 1 พยางค์!' }, SFX: { cls: 'sfx', txt: 'ฮัมเพลง / ทำเสียงประกอบเท่านั้น!' },
      BOMB: { cls: 'bomb', txt: 'ระเบิดเวลา! รีบตอบภายใน 8 วิ' }, TABOO: { cls: 'taboo', txt: 'ห้ามพูดคำต้องห้ามข้างล่างนี้!' },
      POTATO: { cls: 'potato', txt: s.isHotPotato ? '💣 ทายถูกแล้วรีบส่งเครื่องต่อทันที!' : 'ส่งมือถือให้เพื่อนข้าง ๆ ทายแทน!' }
    };
    if (map[gimmick]) { bEl.classList.add('show', map[gimmick].cls); bEl.textContent = map[gimmick].txt; }
    if (gimmick === 'TABOO' && word.taboo && word.taboo.length) {
      tabooEl.innerHTML = word.taboo.map(t => `<span class="taboo-chip">ห้ามพูด: ${t}</span>`).join(''); tabooEl.classList.add('show');
    }
    s.wordElapsedMs = 0;
    s.hintShownForWord = false;
    const hWrap = document.getElementById('word-hint-countdown');
    if (hWrap) hWrap.classList.add('hidden');
    const hintEl = document.getElementById('game-hint-line');
    if (hintEl) {
      hintEl.textContent = '';
      hintEl.classList.remove('auto-revealed');
      hintEl.classList.add('hidden');
    }
    if (gimmick !== 'NONE' && gimmick !== 'BOSS' && !s.isHotPotato) GSC.MascotDirector.showGameBanter('gimmick', 2200);
    else if (s.idx === 0 || s.idx % 3 === 0) GSC.MascotDirector.showGameBanter('word', 2000);
  },
  answer(isCorrect) {
    const s = this.session; if (!s || s.phase !== 'playing' || s.flashLock) return;
    s.flashLock = true;
    const word = s.queue[s.idx]; let pts = 0;
    if (isCorrect) {
      s.streak++; if (s.streak > s.maxStreak) s.maxStreak = s.streak;
      const feverStart = !s.isFever && s.streak >= 3; if (s.streak >= 3) s.isFever = true;
      if (s.isBoss) { pts = 30; s.bossCleared++; } else pts = s.isFever ? 20 : 10;
      s.score += pts;
      if (s.isBoss || feverStart) { GSC.AudioEngine.playFever(); GSC.NativeBridge.vibrate('fever'); if (!s.isHotPotato && s.remainingMs > 10000) GSC.AudioEngine.setBgmMood('fever'); }
      else { GSC.AudioEngine.playCorrect(s.streak); GSC.NativeBridge.vibrate('correct'); }
      GSC.VfxEngine.floatScore(`+${pts}`, s.isBoss ? '#ffd43b' : '#80ff9f');
      GSC.VfxEngine.pulseRing(s.isBoss ? '#ffbd12' : '#22e574'); GSC.VfxEngine.burst(s.isBoss ? 68 : (s.isFever ? 46 : 24));
    } else {
      s.streak = 0; s.isFever = false;
      if (!s.isHotPotato && s.remainingMs > 10000) GSC.AudioEngine.setBgmMood('play');
      GSC.AudioEngine.playPass(); GSC.NativeBridge.vibrate('pass'); GSC.VfxEngine.pulseRing('#a855f7');
    }
    s.records.push({ word, gimmick: s.activeGimmick, isCorrect, points: pts, basePoints: isCorrect ? pts : (s.isBoss ? 30 : (s.isFever ? 20 : 10)) }); s.idx++;
    document.getElementById('hud-score').textContent = s.isPreview ? 'ทดลอง' : s.score;
    const fEl = document.getElementById('hud-fever'); fEl.classList.toggle('hidden', !s.isFever || s.isPreview);
    fEl.textContent = s.streak >= 5 ? `x2 SUPER (${s.streak})` : 'x2 FEVER';
    document.body.classList.toggle('vfx-fever', s.isFever && !s.isPreview);
    document.getElementById('fever-meter-fill').style.height = `${Math.min(100, 12 + s.streak * 28)}%`;
    document.getElementById('combo-rail-label').textContent = s.isPreview ? '🧪 ทดลอง' : `คอมโบ ${s.streak}`;
    const flash = document.getElementById('flash-overlay');
    flash.className = `flash-curtain show ${!isCorrect ? 'pass' : (s.isBoss ? 'boss-correct' : 'correct')}`;
    document.getElementById('flash-text').textContent = !isCorrect ? 'ข้ามคำนี้' : (s.isPreview ? '🧪 ถูกต้อง! (ทดลอง)' : (s.isHotPotato ? 'ถูก! รีบส่งเครื่องต่อ!' : (s.isBoss ? 'BOSS เคลียร์! x3' : (s.isFever ? 'FEVER ถูกต้อง!' : 'ถูกต้อง!'))));
    document.getElementById('flash-sub').textContent = s.isPreview ? 'จบคำทดลองแล้ว (ไม่เก็บคะแนน)' : (isCorrect ? `+${pts} คะแนน (คอมโบ x${s.streak})` : 'ลุยต่อคำถัดไป!');
    GSC.MascotDirector.showGameBanter(isCorrect ? (s.isFever ? 'fever' : 'correct') : 'pass', 2200);
    setTimeout(() => {
      flash.classList.remove('show');
      if (this.session && this.session.phase === 'playing') {
        this.session.flashLock = false;
        if (this.session.isPreview) {
          this.finish(false, false);
        } else {
          this.renderCard();
        }
      }
    }, 520);
  },
  explodeBomb() {
    const s = this.session; if (!s || s.flashLock) return;
    s.flashLock = true; s.streak = 0; s.isFever = false; s.remainingMs = Math.max(0, s.remainingMs - 3000);
    s.records.push({ word: s.queue[s.idx], gimmick: 'BOMB', isCorrect: false, points: 0 }); s.idx++;
    GSC.AudioEngine.playBomb(); GSC.NativeBridge.vibrate('bomb'); GSC.VfxEngine.shake(true); GSC.VfxEngine.pulseRing('#e81948');
    document.getElementById('hud-fever').classList.add('hidden'); document.body.classList.remove('vfx-fever');
    document.getElementById('fever-meter-fill').style.height = '12%';
    const flash = document.getElementById('flash-overlay'); flash.className = 'flash-curtain show bomb';
    document.getElementById('flash-text').textContent = 'ตู้มมม! ระเบิดลง'; document.getElementById('flash-sub').textContent = 'เวลาถูกหัก -3 วินาที!';
    setTimeout(() => { flash.classList.remove('show'); if (this.session && this.session.phase === 'playing') { this.session.flashLock = false; if (this.session.remainingMs <= 0) this.finish(false, false); else this.renderCard(); } }, 600);
  },
  finish(aborted = false, potatoExploded = false) {
    const s = this.session; if (!s || s.phase === 'finished') return;
    clearInterval(s.timerId); if (s.cdTimer) clearTimeout(s.cdTimer); GSC.MascotDirector.clearGameBanter(); GSC.TiltController.stop();
    document.body.classList.remove('vfx-fever', 'vfx-boss', 'vfx-danger'); s.phase = 'finished';
    const cb = s.onFinish;
    const result = { aborted, isPreview: !!s.isPreview, potatoExploded, deckTitle: s.deck.title, records: s.records, score: s.isPreview ? 0 : s.score, maxStreak: s.maxStreak, bossCleared: s.bossCleared, correctCount: s.records.filter(r => r.isCorrect).length, passCount: s.records.filter(r => !r.isCorrect).length, timeUp: !aborted };
    this.session = null; if (cb) cb(result);
  }
};
