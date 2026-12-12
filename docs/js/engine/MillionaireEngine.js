window.GSC = window.GSC || {};
GSC.MillionaireEngine = {
  LADDERS: {
    5: [20000, 80000, 250000, 500000, 1000000],
    10: [5000, 10000, 20000, 40000, 80000, 150000, 250000, 400000, 650000, 1000000],
    15: [1000, 2000, 3000, 5000, 10000, 20000, 40000, 80000, 120000, 180000, 250000, 400000, 550000, 750000, 1000000]
  },
  LADDER: [5000, 10000, 20000, 40000, 80000, 150000, 250000, 400000, 650000, 1000000],
  TOTAL_QUESTIONS: 10,
  mode: 'classic', selectedCat: 'all', step: 0, currentQ: null, locked: false,
  correctCount: 0, earnedPrize: 0, hostChoiceIdx: -1,
  lifelines: { f50: false, gang: false, swap: false }, _finished: false,
  eliminatedSet: new Set(),
  hostPair: ['yellow', 'green'],
  hotseatSurvivors: [], hotseatTurnIdx: 0, _timers: [],

  _schedule(fn, ms) {
    const id = setTimeout(() => { this._timers = this._timers.filter(t => t !== id); fn(); }, ms);
    this._timers.push(id);
    return id;
  },
  _clearTimers() { this._timers.forEach(id => clearTimeout(id)); this._timers = []; },

  _partySyncReady: false,
  _initPartySync() {
    if (this._partySyncReady) return;
    this._partySyncReady = true;
    if (GSC.EventBus) {
      GSC.EventBus.on('party:hostAutoReveal', (payload) => {
        if (!payload || payload.gameType !== 'millionaire') return;
        if (this.locked || !this.currentQ) return;
        this.revealQuestion();
      });
    }
  },

  openSetup() {
    GSC.SceneManager.go('millionaire');
    this.cleanup();
    const all = GSC.MILLIONAIRE_QUESTIONS || [];
    const el = document.getElementById('mil-bank-count');
    if (el) el.textContent = `${all.length.toLocaleString()} คำถาม`;
    const catSel = document.getElementById('mil-cat-select');
    if (catSel && !catSel.dataset.ready) {
      const counts = {};
      all.forEach(q => { counts[q.cat] = (counts[q.cat] || 0) + 1; });
      const cats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
      catSel.innerHTML = `<option value="all">🌟 รวมทุกหมวด (${all.length.toLocaleString()} ข้อ)</option>` +
        cats.map(c => `<option value="${c}">${c} (${counts[c]} ข้อ)</option>`).join('');
      catSel.dataset.ready = '1';
    }
    if (catSel) catSel.value = this.selectedCat;
    this.syncQuestionCountUI();
    this.showPanel('setup');
  },

  setQuestionCount(count) {
    const n = [5, 10, 15].includes(Number(count)) ? Number(count) : 10;
    this.TOTAL_QUESTIONS = n;
    this.LADDER = this.LADDERS[n] || this.LADDERS[10];
    this.syncQuestionCountUI();
  },

  syncQuestionCountUI() {
    document.querySelectorAll('#mil-count-seg .mil-count-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.qcount, 10) === this.TOTAL_QUESTIONS);
    });
    const startBtn = document.getElementById('btn-mil-classic');
    if (startBtn) startBtn.textContent = `👑 เริ่มเกมเศรษฐี ${this.TOTAL_QUESTIONS} ข้อ (ชิงล้าน)`;
  },

  setCategory(cat) { this.selectedCat = cat || 'all'; },

  showPanel(panel) {
    ['setup','play','done'].forEach(p => {
      const el = document.getElementById(`mil-${p}-pane`);
      if (el) el.classList.toggle('hidden', panel !== p);
    });
  },

  start(mode = 'classic', isPreview = false) {
    this._initPartySync();
    this._clearTimers();
    this.isPreview = !!isPreview;
    this.mode = mode; this.step = 0; this.locked = false;
    this.correctCount = 0; this.earnedPrize = 0; this.hostChoiceIdx = -1;
    this.lifelines = { f50: false, gang: false, swap: false }; this._finished = false;
    this.eliminatedSet = new Set();
    if (GSC.PartyScoring) {
      GSC.PartyScoring.resetEliminations();
      GSC.PartyScoring.endMillionaireClimb();
    }
    this.hotseatSurvivors = (mode === 'hotseat' && GSC.App && GSC.App.party) ? GSC.App.party.players.map(p => ({ ...p })) : [];
    this.hotseatTurnIdx = 0;
    document.body.classList.remove('vfx-climax');
    GSC.AudioEngine.playBoss();
    this.showPanel('play');
    this.loadQuestion();
  },

  pickQuestionForStep(step) {
    const ratio = step / Math.max(1, this.LADDER.length);
    const diff = ratio < 0.4 ? 1 : (ratio < 0.7 ? 2 : 3);
    const all = GSC.MILLIONAIRE_QUESTIONS || [];
    const catPool = this.selectedCat === 'all' ? all : all.filter(q => q.cat === this.selectedCat);
    let pool = catPool.filter(q => q.diff === diff);
    if (!pool.length) pool = catPool.length ? catPool : all;
    return GSC.HistoryTracker.pickUnseen('mil_global', pool, q => q.id, 1)[0] || pool[Math.floor(Math.random()*pool.length)];
  },

  syncLifelines() {
    const b50 = document.getElementById('btn-mil-5050');
    const bGang = document.getElementById('btn-mil-gang');
    const bSwap = document.getElementById('btn-mil-swap');
    if (b50) b50.disabled = !this.lifelines.f50 || this.locked;
    if (bGang) bGang.disabled = !this.lifelines.gang || this.locked;
    if (bSwap) bSwap.disabled = !this.lifelines.swap || this.locked;
  },

  getSafePrize() { return this.earnedPrize || 0; },

  renderHostStage(poolKey = 'mil_idle', customData = null, badge = null) {
    if (!GSC.MascotDirector) return;
    const data = customData || GSC.MascotDirector.pickCollab(poolKey);
    if (!data) return;
    this.hostPair = [data.a, data.b];
    const total = this.LADDER.length;
    const stageBadge = badge || (this.step >= total - 2 ? '🔥 พิธีกรคู่หูช่วงชิงล้าน!' : `🎙️ พิธีกรคอลแลบ • ข้อ ${this.step + 1}/${total}`);
    GSC.MascotDirector.renderCollabStage('mil-host-stage', data, { badge: stageBadge, compact: true });
  },

  pokeHostCollab() {
    if (this.locked) return;
    GSC.AudioEngine.playGiggle();
    this.renderHostStage('mil_idle');
  },

  loadQuestion() {
    const total = this.isPreview ? 1 : this.LADDER.length;
    if (this.step >= total) return this.finish(true, this.earnedPrize);
    const q = this.pickQuestionForStep(this.step); this.currentQ = q; this.locked = false;
    this.hostChoiceIdx = -1;
    this.eliminatedSet = new Set();
    if (!this.isPreview) GSC.HistoryTracker.markPlayed('mil_global', q.id);

    const isClimax = !this.isPreview && this.step >= total - 2;
    document.body.classList.toggle('vfx-climax', isClimax);
    if (GSC.VfxEngine && GSC.VfxEngine.setClimax) GSC.VfxEngine.setClimax(isClimax);

    document.getElementById('mil-step-badge').textContent = this.isPreview ? '🧪 ทดลอง • ข้อ 1 / 1' : `ข้อ ${this.step + 1} / ${total}`;
    document.getElementById('mil-cat-badge').textContent = q.cat;
    document.getElementById('mil-prize-now').textContent = this.isPreview ? '🧪 โหมดทดลอง' : `${this.LADDER[this.step].toLocaleString()} ฿`;
    document.getElementById('mil-safe-info').textContent = this.isPreview ? 'ทดลองตอบ 1 ข้อ (ไม่เก็บคะแนน)' : `สะสมถูก: ${this.correctCount} ข้อ (${this.earnedPrize.toLocaleString()} ฿)`;

    const hs = document.getElementById('mil-hotseat-banner');
    if (hs) hs.classList.add('hidden');

    const qEl = document.getElementById('mil-question-text');
    qEl.textContent = q.q;
    GSC.UI.autoFitText(qEl, 1.12, 0.86);

    const hBox = document.getElementById('mil-helper-box');
    if (hBox) hBox.classList.add('hidden');
    const factBox = document.getElementById('mil-fact-box');
    if (factBox) factBox.classList.add('hidden');

    this.syncLifelines();
    const grid = document.getElementById('mil-choices-grid'), labels = ['A','B','C','D'];
    grid.innerHTML = q.o.map((opt, i) =>
      `<button class="mil-choice-btn stagger-pop" style="--stagger-i:${i};" data-idx="${i}" type="button"><span class="mc-letter">${labels[i]}</span><span class="mc-text">${opt}</span></button>`
    ).join('');
    grid.querySelectorAll('.mil-choice-btn').forEach(btn => {
      btn.onclick = () => this.selectChoice(parseInt(btn.dataset.idx, 10), btn);
    });

    this.renderHostStage('mil_idle');
    if (GSC.EventBus) {
      GSC.EventBus.emit('party:question', {
        gameType: 'millionaire',
        category: q.cat,
        title: this.isPreview ? '🧪 ทดลองเกมเศรษฐี (1 ข้อ)' : `เกมเศรษฐี ข้อ ${this.step + 1}/${total}`,
        prompt: q.q,
        choices: q.o,
        correctIdx: q.a,
        durationSec: 15,
        isPreview: !!this.isPreview
      });
    }
    // Fallback timer ONLY if PartyHostOverlay is somehow unavailable
    const hasOverlayTicker = !!(GSC.PartyHostOverlay && GSC.PartyHostOverlay._roundTickId);
    if (!hasOverlayTicker) {
      this._schedule(() => {
        if (!this.locked && this.currentQ === q) this.revealQuestion();
      }, 15000);
    }
  },

  use5050() { return; },
  useAskGang() { return; },
  useSwap() { return; },

  // Host plays along! Clicking before time runs out locks the host's answer silently
  // and NEVER reveals the answer early.
  selectChoice(idx, btn) {
    if (this.locked || !this.currentQ || this.hostChoiceIdx >= 0) return;
    if (typeof idx !== 'number' || idx < 0) return;
    this.hostChoiceIdx = idx;
    if (GSC.PartyHostOverlay && typeof GSC.PartyHostOverlay.recordHostAnswer === 'function') {
      GSC.PartyHostOverlay.recordHostAnswer(idx);
    } else if (GSC.PartyScoring && typeof GSC.PartyScoring.submitHostAnswer === 'function') {
      GSC.PartyScoring.submitHostAnswer(idx);
    }
    document.querySelectorAll('#mil-choices-grid .mil-choice-btn').forEach(b => {
      b.disabled = true;
    });
    GSC.AudioEngine.playTap();
    GSC.NativeBridge.vibrate('tap');
    this.renderHostStage('mil_lock', null, '🔒 พิธีกรส่งคำตอบแล้ว! รอหมดเวลาเฉลย...');
    if (GSC.UI) GSC.UI.toast('🔒 บันทึกคำตอบพิธีกรแล้ว! รอหมดเวลาเฉลยพร้อมทุกคน');
  },

  // Called ONLY when the 15s round countdown finishes!
  revealQuestion() {
    if (this.locked || !this.currentQ) return;
    this.locked = true;
    this.syncLifelines();

    const correctIdx = this.currentQ.a;
    const picked = this.hostChoiceIdx;
    const hostCorrect = picked === correctIdx;
    const r = GSC.PartyScoring && GSC.PartyScoring.state.currentRound;
    const summary = r && r._revealSummary ? r._revealSummary : null;
    const correctCountRoom = summary && typeof summary.correctTotal === 'number' ? summary.correctTotal : 0;

    document.querySelectorAll('#mil-choices-grid .mil-choice-btn').forEach(b => {
      const bi = parseInt(b.dataset.idx, 10);
      b.disabled = true;
      b.classList.remove('is-locked');
      if (bi === correctIdx) b.classList.add('is-correct');
      else if (bi === picked && picked >= 0 && !hostCorrect) b.classList.add('is-wrong');
    });

    const factBox = document.getElementById('mil-fact-box');
    if (factBox && this.currentQ.fact) {
      factBox.textContent = `💡 ${this.currentQ.fact}`;
      factBox.classList.remove('hidden');
    }

    if (hostCorrect) {
      this.correctCount++;
      this.earnedPrize = this.LADDER[Math.min(this.correctCount - 1, this.LADDER.length - 1)];
      GSC.AudioEngine.playCorrect(this.step >= 7 ? 5 : 2);
      GSC.NativeBridge.vibrate('correct');
      GSC.VfxEngine.floatScore(`${this.LADDER[this.step].toLocaleString()} ฿!`, '#ffd43b');
      GSC.VfxEngine.burst(this.step === this.LADDER.length - 1 ? 90 : 30);
      this.renderHostStage('mil_correct', null, `🎉 พิธีกรตอบถูก! (รวมทั้งห้องถูก ${correctCountRoom} คน)`);
      if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'yellow');
    } else if (picked >= 0) {
      GSC.AudioEngine.playWrong();
      GSC.NativeBridge.vibrate('pass');
      this.renderHostStage('mil_wrong', null, `✨ เฉลยแล้ว! (ทั้งห้องตอบถูก ${correctCountRoom} คน) • ไปข้อถัดไป`);
      if (GSC.MascotDirector) GSC.MascotDirector.react('shock', 'pink');
    } else {
      GSC.AudioEngine.playCorrect(2);
      GSC.VfxEngine.burst(25);
      this.renderHostStage('mil_correct', null, `✨ เฉลยข้อ ${this.step + 1}/${this.LADDER.length} • ตอบถูก ${correctCountRoom} คน`);
      if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'yellow');
    }

    const safeEl = document.getElementById('mil-safe-info');
    if (safeEl) safeEl.textContent = `สะสมถูก: ${this.correctCount} ข้อ (${this.earnedPrize.toLocaleString()} ฿)`;

    // Always advance smoothly to the next question — zero elimination!
    const delayMs = this.currentQ.fact ? 2100 : 1450;
    this.step++;
    if (this.mode === 'hotseat' && this.hotseatSurvivors.length) {
      this.hotseatTurnIdx = (this.hotseatTurnIdx + 1) % this.hotseatSurvivors.length;
    }
    this._schedule(() => this.loadQuestion(), delayMs);
  },

  finish(won, prize, winnerName = null) {
    if (this._finished) return;
    this._finished = true;
    document.body.classList.remove('vfx-climax');
    if (GSC.VfxEngine && GSC.VfxEngine.setClimax) GSC.VfxEngine.setClimax(false);
    GSC.AudioEngine.playFinish();
    if (prize >= 10000) GSC.VfxEngine.burst(80);
    this.showPanel('done');
    const total = this.isPreview ? 1 : this.LADDER.length;
    if (this.isPreview) {
      document.getElementById('mil-done-title').textContent = '🧪 จบการทดลอง 1 ข้อแล้ว!';
      document.getElementById('mil-done-prize').textContent = 'ไม่เก็บคะแนน';
      document.getElementById('mil-done-meta').textContent = `โหมดทดลอง 1 ข้อเสร็จเรียบร้อย • กดปุ่มด้านล่างเพื่อกลับไปเริ่มแข่งจริง ${this.TOTAL_QUESTIONS} ข้อได้เลย!`;
    } else {
      document.getElementById('mil-done-title').textContent = prize >= 1000000
        ? '👑 มหาเศรษฐี 1,000,000 บาท!'
        : `🏆 จบครบทั้ง ${total} ข้อแล้ว!`;
      document.getElementById('mil-done-prize').textContent = `${Number(prize || 0).toLocaleString()} บาท`;
      document.getElementById('mil-done-meta').textContent = `เล่นครบ ${this.step} จาก ${total} ข้อ • พิธีกรตอบถูก ${this.correctCount} ข้อ (ไม่มีใครตกรอบ!)`;
      if (GSC.App && GSC.App.recordPartyPoints) {
        GSC.App.recordPartyPoints('เกมเศรษฐี', Math.round((prize || 0)/1000) + this.correctCount*15, this.correctCount, prize || 0);
      }
    }
    if (GSC.PartyScoring) GSC.PartyScoring.endMillionaireClimb();
  },

  cleanup() {
    this._clearTimers();
    if (GSC.PartyScoring) GSC.PartyScoring.endMillionaireClimb();
    this.hostChoiceIdx = -1;
    this.locked = false; this._finished = false;
    document.body.classList.remove('vfx-climax');
    if (GSC.VfxEngine && GSC.VfxEngine.setClimax) GSC.VfxEngine.setClimax(false);
  }
};
