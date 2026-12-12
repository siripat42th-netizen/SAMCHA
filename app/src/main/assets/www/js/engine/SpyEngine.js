/* ============================================================================
   ENGINE/SPYENGINE.JS — Game #6 จ้อจี้ (จับโป๊ะสายลับ)
   36 Locations × 8 Unique Roles • Hold-to-Peek 0.8s Curtain • Location Checklist
   จ้อจี้ Mechanics: Q&A Timer, Vote Accusation, Spy Location Guess!
   ============================================================================ */
window.GSC = window.GSC || {};

GSC.SpyEngine = {
  HOLD_MS: 800,
  spyCount: 1,
  roundMinutes: 5,
  selectedPack: 'all',
  players: [],
  activePool: [],
  location: null,
  crossedLocations: new Set(),
  peekIdx: 0,
  peekRevealed: false,
  remainSec: 300,
  timerPaused: false,
  _timer: null,
  _holdRaf: null,
  _holdStart: 0,
  _holding: false,
  _caughtSpyName: null,
  onlineInviteActive: false,
  onlineMaxPlayers: 8,
  onlinePlayerIds: [],
  onlineRound: null,
  hostJoinsOnline: false,
  isPreview: false,

  openSetup() {
    GSC.SceneManager.go('spy');
    this.cleanup();
    const sw = document.getElementById('toggle-spy-host-play');
    if (sw) {
      this.hostJoinsOnline = sw.classList.contains('on');
    }
    this.resetOnlineSession();
    this.syncConnectedRoomLobby();
    this.syncSetupUI();
    this.showPanel('setup');
    this.renderCollabHost();
    if (GSC.MascotDirector) GSC.MascotDirector.react('suspect', 'pink');
  },

  syncConnectedRoomLobby() {
    const overlay = GSC.PartyHostOverlay;
    const S = GSC.PartyScoring;
    if (!overlay || !overlay.transport || !S || !S.state || !S.state.players) return false;
    const online = Object.values(S.state.players).filter(p => p && p.online && p.id && p.id !== 'host_player');
    if (!online.length) return false;
    const maxSel = document.getElementById('spy-online-max');
    this.onlineMaxPlayers = Math.max(3, Math.min(8, parseInt(maxSel && maxSel.value, 10) || 8));
    this.onlineInviteActive = true;
    this.onlinePlayerIds = online.slice(0, this.onlineMaxPlayers).map(p => String(p.id));
    this.onlineRound = { phase: 'lobby', id: `spy_${Date.now().toString(36)}` };
    this.broadcastOnlineState();
    return true;
  },

  renderCollabHost(custom = null) {
    if (!GSC.MascotDirector) return;
    const data = custom || GSC.MascotDirector.pickCollab('spy_host');
    GSC.MascotDirector.renderCollabStage('spy-collab-host', data, { badge: '<img class="spy-cat-emo" src="images/ui/spy_cat_02.webp" alt="" /> คู่หูพิธีกรจ้อจี้', compact: true });
  },

  showPanel(panel) {
    ['setup', 'peek', 'discuss', 'vote', 'spyguess', 'done'].forEach(p => {
      const el = document.getElementById(`spy-${p}-pane`);
      if (el) el.classList.toggle('hidden', panel !== p);
    });
    const onlinePane = document.getElementById('spy-online-pane');
    if (onlinePane) onlinePane.classList.toggle('hidden', panel !== 'online');
  },

  getRoster() {
    const base = (GSC.App && GSC.App.party && Array.isArray(GSC.App.party.players)) ? GSC.App.party.players : [];
    const list = base.map(p => ({ name: p.name, avatar: GSC.PartyStore.resolveAvatar(p.avatar) }));
    while (list.length < 3) {
      const idx = list.length + 1;
      const avis = ['images/avatars/mascot_green.webp', 'images/avatars/mascot_yellow.webp', 'images/avatars/mascot_pink.webp'];
      list.push({ name: `ผู้เล่นคนที่ ${idx}`, avatar: avis[(idx - 1) % 3] });
    }
    return list.slice(0, 8);
  },

  getPackLocations(pack) {
    const all = GSC.SPYFALL_LOCATIONS || [];
    return pack === 'all' ? all : all.filter(l => l.pack === pack);
  },

  syncSetupUI() {
    const roster = this.getRoster();
    const maxSpies = roster.length >= 6 ? 2 : 1;
    if (this.spyCount > maxSpies) this.spyCount = maxSpies;
    const countEl = document.getElementById('spy-roster-preview');
    if (countEl) {
      countEl.innerHTML = roster.map(p => `<span class="spy-chip-avi"><img src="${p.avatar}" alt="" />${p.name}</span>`).join('');
    }
    document.querySelectorAll('#spy-count-seg .seg-tab').forEach(b => {
      const v = parseInt(b.dataset.spies, 10);
      b.disabled = v > maxSpies;
      b.classList.toggle('active', v === this.spyCount);
    });
    document.querySelectorAll('#spy-time-seg .seg-tab').forEach(b => {
      const m = parseInt(b.dataset.mins, 10);
      b.classList.toggle('active', m === this.roundMinutes);
    });
    const packSel = document.getElementById('spy-cat-select');
    if (packSel && !packSel.dataset.ready) {
      const all = GSC.SPYFALL_LOCATIONS || [];
      packSel.innerHTML = [
        `<option value="all">🌟 รวมทุกสถานที่จ้อจี้ (${all.length} สถานที่)</option>`,
        `<option value="thai">🇹🇭 สถานที่ฮิตเมืองไทย (${all.filter(l=>l.pack==='thai').length} สถานที่)</option>`,
        `<option value="classic">🏙️ อาชีพ & สถานที่ประจำวัน (${all.filter(l=>l.pack==='classic').length} สถานที่)</option>`,
        `<option value="fun">🎢 ท่องเที่ยว ปาร์ตี้ & แฟนตาซี (${all.filter(l=>l.pack==='fun').length} สถานที่)</option>`
      ].join('');
      packSel.dataset.ready = '1';
    }
    if (packSel) packSel.value = this.selectedPack;
  },

  setSpyCount(n) {
    this.spyCount = Math.max(1, Math.min(2, n));
    GSC.AudioEngine.playTap();
    this.syncSetupUI();
  },

  setRoundMinutes(m) {
    this.roundMinutes = [3, 5, 10].includes(Number(m)) ? Number(m) : 5;
    GSC.AudioEngine.playTap();
    this.syncSetupUI();
  },

  setCategory(pack) {
    this.selectedPack = pack || 'all';
  },

  start(isPreview = false) {
    this.isPreview = !!isPreview;
    // If 3+ players are already connected online via QR, launch จ้อจี้ Online directly so
    // every player gets their private role/location card on their own phone!
    const overlay = GSC.PartyHostOverlay;
    const S = GSC.PartyScoring;
    if (overlay && overlay.transport && S && S.state && S.state.players) {
      const online = Object.values(S.state.players).filter(p => p && p.online && p.id && p.id !== 'host_player');
      if (online.length + (this.hostJoinsOnline ? 1 : 0) >= 3) {
        if (!this.onlineInviteActive) {
          const maxSel = document.getElementById('spy-online-max');
          this.onlineMaxPlayers = Math.max(3, Math.min(8, parseInt(maxSel && maxSel.value, 10) || 8));
          this.onlineInviteActive = true;
          this.onlineRound = { phase: 'lobby', id: `spy_${Date.now().toString(36)}` };
        }
        this.onlinePlayerIds = online.slice(0, this.onlineMaxPlayers).map(p => String(p.id));
        if (this.onlineRound && this.onlineRound.phase === 'lobby') {
          return this.startOnline();
        }
      }
    }
    const roster = this.getRoster();
    this.activePool = this.getPackLocations(this.selectedPack);
    if (!this.activePool.length) this.activePool = GSC.SPYFALL_LOCATIONS || [];
    const loc = GSC.HistoryTracker.pickUnseen('spyfall_loc', this.activePool, l => l.id, 1)[0] || this.activePool[0];
    if (!this.isPreview) GSC.HistoryTracker.markPlayed('spyfall_loc', loc.id);

    this.location = loc;
    this.crossedLocations = new Set();
    this._caughtSpyName = null;

    const indices = roster.map((_, i) => i).sort(() => Math.random() - 0.5);
    const actualSpies = Math.min(this.spyCount, roster.length >= 6 ? 2 : 1);
    const spySet = new Set(indices.slice(0, actualSpies));
    const shuffledRoles = [...(loc.roles || [])].sort(() => Math.random() - 0.5);
    let roleCursor = 0;

    this.players = roster.map((p, i) => {
      const isSpy = spySet.has(i);
      const roleTitle = isSpy ? 'สายลับ (SPY)' : (shuffledRoles[roleCursor++ % shuffledRoles.length] || 'ผู้มาเยือน');
      return { id: i, name: p.name, avatar: p.avatar, isSpy, roleTitle, alive: true };
    });

    this.peekIdx = 0;
    this.peekRevealed = false;
    this.remainSec = this.roundMinutes * 60;
    this.timerPaused = false;
    GSC.AudioEngine.playBoss();
    this.showPanel('peek');
    this.renderPeekScreen();
  },

  renderPeekScreen() {
    this.cancelHold();
    const p = this.players[this.peekIdx];
    if (!p) return this.startDiscussion();
    this.peekRevealed = false;
    document.getElementById('spy-peek-progress').textContent = `ส่งเครื่องให้คนที่ ${this.peekIdx + 1} / ${this.players.length}`;
    document.getElementById('spy-peek-cat').innerHTML = `<img class="spy-cat-emo" src="images/ui/spy_cat_06.webp" alt="" /> จ้อจี้ • ${this.activePool.length} สถานที่`;
    document.getElementById('spy-peek-player').textContent = p.name;
    const avi = document.getElementById('spy-peek-avi');
    if (avi) avi.src = p.avatar;

    const curtain = document.getElementById('spy-curtain');
    const card = document.getElementById('spy-secret-card');
    const btnNext = document.getElementById('btn-spy-peek-next');
    const ring = document.getElementById('spy-hold-ring-fg');
    const hint = document.getElementById('spy-hold-label');

    curtain.classList.remove('unlocked', 'holding');
    card.classList.add('hidden');
    btnNext.classList.add('hidden');
    if (ring) ring.style.strokeDashoffset = '283';
    if (hint) hint.textContent = 'กดค้างไว้ 0.8 วิ เพื่อดูสถานที่ & บทบาท';
  },

  startHold(ev) {
    if (ev && ev.cancelable) ev.preventDefault();
    if (this.peekRevealed || this._holding) return;
    this._holding = true;
    this._holdStart = performance.now();
    const curtain = document.getElementById('spy-curtain');
    const hint = document.getElementById('spy-hold-label');
    const ring = document.getElementById('spy-hold-ring-fg');
    if (curtain) curtain.classList.add('holding');
    if (hint) hint.textContent = 'กำลังปลดล็อกการ์ดลับ... อย่าปล่อยนิ้ว!';
    GSC.NativeBridge.vibrate('tap');

    const step = (now) => {
      if (!this._holding) return;
      const ratio = Math.min(1, (now - this._holdStart) / this.HOLD_MS);
      if (ring) ring.style.strokeDashoffset = String(Math.round(283 * (1 - ratio)));
      if (ratio >= 1) {
        this._holding = false;
        this._holdRaf = null;
        this.unlockPeekWord();
        return;
      }
      this._holdRaf = requestAnimationFrame(step);
    };
    this._holdRaf = requestAnimationFrame(step);
  },

  cancelHold() {
    if (!this._holding && !this._holdRaf) return;
    this._holding = false;
    if (this._holdRaf) { cancelAnimationFrame(this._holdRaf); this._holdRaf = null; }
    if (!this.peekRevealed) {
      const curtain = document.getElementById('spy-curtain');
      const ring = document.getElementById('spy-hold-ring-fg');
      const hint = document.getElementById('spy-hold-label');
      if (curtain) curtain.classList.remove('holding');
      if (ring) ring.style.strokeDashoffset = '283';
      if (hint) hint.textContent = 'กดค้างไว้ 0.8 วิ เพื่อดูสถานที่ & บทบาท';
    }
  },

  unlockPeekWord() {
    const p = this.players[this.peekIdx];
    if (!p) return;
    this.peekRevealed = true;
    GSC.AudioEngine.playReveal();
    GSC.NativeBridge.vibrate('correct');

    const curtain = document.getElementById('spy-curtain');
    const card = document.getElementById('spy-secret-card');
    const wordEl = document.getElementById('spy-secret-word');
    const roleEl = document.getElementById('spy-secret-role');
    const noteEl = document.getElementById('spy-secret-note');
    const btnNext = document.getElementById('btn-spy-peek-next');

    if (curtain) curtain.classList.add('unlocked');
    if (p.isSpy) {
      wordEl.textContent = '🕵️ คุณคือสายลับ (SPY)!';
      wordEl.style.color = '#ff80e5';
      if (roleEl) roleEl.textContent = 'สถานที่: ??? (ไม่ทราบ)';
      noteEl.textContent = 'ตีเนียนตอบคำถามให้รอด! ฟังคำใบ้จากเพื่อนแล้วเดาสถานที่ให้ถูกเพื่อชนะทันที!';
    } else {
      wordEl.textContent = `${this.location.icon} ${this.location.name}`;
      wordEl.style.color = '#80ff9f';
      if (roleEl) roleEl.textContent = `🎭 บทบาทของคุณ: ${p.roleTitle}`;
      noteEl.textContent = 'ถาม-ตอบแบบอ้อม ๆ เพื่อจับโป๊ะสายลับ แต่อย่าใบ้ตรงเกินไปเดี๋ยวสายลับรู้สถานที่!';
    }
    GSC.UI.autoFitText(wordEl, 1.55, 1.05);

    if (card) card.classList.remove('hidden');
    if (btnNext) {
      btnNext.textContent = this.peekIdx + 1 < this.players.length
        ? '🔒 ซ่อนการ์ด & ส่งให้คนต่อไป ▶'
        : '🔒 ซ่อนการ์ด & เริ่มเกมจ้อจี้!';
      btnNext.classList.remove('hidden');
    }
  },

  nextPeek() {
    GSC.AudioEngine.playTap();
    this.peekIdx++;
    if (this.peekIdx >= this.players.length) this.startDiscussion();
    else this.renderPeekScreen();
  },

  startDiscussion() {
    this.stopTimer();
    this.showPanel('discuss');
    const starter = this.players[Math.floor(Math.random() * this.players.length)];
    document.getElementById('spy-round-pill').innerHTML = `<img class="spy-cat-emo" src="images/ui/spy_cat_03.webp" alt="" /> จ้อจี้ • ${this.players.length} คน (สายลับ ${this.players.filter(p=>p.isSpy).length})`;
    document.getElementById('spy-starter-banner').textContent = `🎤 คนเปิดคำถามแรก: ${starter.name} — เลือกถามเพื่อนคนไหนก็ได้ 1 คำถาม แล้วคนที่ตอบจะได้ถามคนถัดไป!`;
    this.showRandomSampleQuestion();
    this.renderLocationChecklist();
    this.renderCollabHost();

    this.timerPaused = false;
    this.updateTimerUI();
    this._timer = setInterval(() => {
      if (this.timerPaused) return;
      this.remainSec = Math.max(0, this.remainSec - 1);
      this.updateTimerUI();
      if (this.remainSec <= 10 && this.remainSec > 0) GSC.AudioEngine.playTick(true);
      if (this.remainSec === 0) {
        this.stopTimer();
        GSC.AudioEngine.playBuzzer();
        GSC.UI.toast('⏰ หมดเวลาจ้อจี้แล้ว! ต้องโหวตจับสายลับทันที!');
      }
    }, 1000);
  },

  togglePauseTimer() {
    this.timerPaused = !this.timerPaused;
    GSC.AudioEngine.playTap();
    const b = document.getElementById('btn-spy-pause');
    if (b) b.textContent = this.timerPaused ? '▶ เดินเวลาต่อ' : '⏸ พักเวลา';
  },

  showRandomSampleQuestion() {
    const qs = GSC.SPYFALL_QUESTIONS || [];
    const el = document.getElementById('spy-sample-q');
    if (!el || !qs.length) return;
    const pick = qs[Math.floor(Math.random() * qs.length)];
    el.textContent = `💡 ตัวอย่างคำถามจ้อจี้: "${pick}"`;
  },

  renderLocationChecklist() {
    const grid = document.getElementById('spy-loc-checklist');
    if (!grid) return;
    grid.innerHTML = this.activePool.map(loc => {
      const crossed = this.crossedLocations.has(loc.id);
      return `<button class="spy-loc-chip ${crossed ? 'crossed' : ''}" data-locid="${loc.id}" type="button">${loc.icon} ${loc.name}</button>`;
    }).join('');
    grid.querySelectorAll('.spy-loc-chip').forEach(btn => {
      btn.onclick = () => {
        const lid = btn.dataset.locid;
        if (this.crossedLocations.has(lid)) this.crossedLocations.delete(lid);
        else this.crossedLocations.add(lid);
        btn.classList.toggle('crossed', this.crossedLocations.has(lid));
        GSC.AudioEngine.playTap();
      };
    });
  },

  updateTimerUI() {
    const el = document.getElementById('spy-discuss-timer');
    if (!el) return;
    const m = Math.floor(this.remainSec / 60), s = this.remainSec % 60;
    el.textContent = `${m}:${String(s).padStart(2, '0')}`;
    el.classList.toggle('urgent', this.remainSec <= 30);
  },

  stopTimer() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  },

  openVote() {
    this.timerPaused = true;
    GSC.AudioEngine.playTap();
    this.showPanel('vote');
    const grid = document.getElementById('spy-vote-grid');
    grid.innerHTML = this.players.map(p => `
      <button class="spy-vote-card" data-pid="${p.id}" type="button">
        <img src="${p.avatar}" alt="${p.name}" />
        <b>${p.name}</b>
        <small>แตะเพื่อโหวตชี้ตัวสายลับ</small>
      </button>`).join('');
    grid.querySelectorAll('.spy-vote-card').forEach(btn => {
      btn.onclick = () => this.castVoteOut(parseInt(btn.dataset.pid, 10));
    });
  },

  backToDiscuss() {
    GSC.AudioEngine.playTap();
    this.timerPaused = false;
    const b = document.getElementById('btn-spy-pause');
    if (b) b.textContent = '⏸ พักเวลา';
    this.showPanel('discuss');
  },

  castVoteOut(pid) {
    const target = this.players.find(p => p.id === pid);
    if (!target) return;

    if (target.isSpy) {
      // จ้อจี้ rule: Caught spy gets ONE final chance to guess the location!
      this._caughtSpyName = target.name;
      GSC.AudioEngine.playCorrect(3);
      GSC.VfxEngine.burst(38);
      this.renderCollabHost({
        a: 'pink', b: 'green', mA: 'cheer', mB: 'shock',
        lA: `จับตัว ${target.name} ได้แล้ว!! แต่ตามกติกาจ้อจี้ สายลับได้สิทธิ์ทายสถานที่ 1 ครั้งสุดท้าย!`,
        lB: `เห้ยยย ลุ้นตัวโก่ง! ถ้า ${target.name} ทายถูกพลิกชนะเลยนะ!`
      });
      this.openSpyGuess(true);
    } else {
      // Civilians accused an innocent player -> Spy wins immediately!
      GSC.AudioEngine.playWrong();
      GSC.VfxEngine.shake(true);
      this.finish('spy', `😱 ชาวบ้านโหวตผิดตัว! ${target.name} เป็นผู้บริสุทธิ์ (${target.roleTitle}) — สายลับเนียนชนะทันที!`);
    }
  },

  openSpyGuess(fromCaught = false) {
    this.stopTimer();
    GSC.AudioEngine.playBoss();
    this.showPanel('spyguess');
    const title = document.getElementById('spy-guess-title');
    const sub = document.getElementById('spy-guess-sub');
    const cancelBtn = document.getElementById('btn-spy-guess-cancel');
    if (fromCaught) {
      title.textContent = `🎯 โอกาสสุดท้ายของสายลับ (${this._caughtSpyName})!`;
      sub.textContent = 'คุณโดนจับโป๊ะแล้ว! แต่ถ้าเดาได้ว่าเพื่อน ๆ อยู่ที่สถานที่ใด คุณจะพลิกกลับมาชนะทันที!';
      if (cancelBtn) cancelBtn.classList.add('hidden');
    } else {
      title.textContent = '🎯 สายลับเปิดหน้าทายสถานที่!';
      sub.textContent = 'สายลับเลือก 1 สถานที่ที่คิดว่าเป็นคำลับของรอบนี้ (ทายถูกชนะเลย / ทายผิดชาวบ้านชนะทันที!)';
      if (cancelBtn) cancelBtn.classList.remove('hidden');
    }
    const grid = document.getElementById('spy-guess-grid');
    grid.innerHTML = this.activePool.map(loc =>
      `<button class="spy-loc-pick-btn" data-locid="${loc.id}" type="button"><span>${loc.icon}</span><b>${loc.name}</b></button>`
    ).join('');
    grid.querySelectorAll('.spy-loc-pick-btn').forEach(btn => {
      btn.onclick = () => this.submitSpyGuess(btn.dataset.locid);
    });
  },

  submitSpyGuess(locId) {
    const picked = this.activePool.find(l => l.id === locId);
    const ok = locId === this.location.id;
    if (ok) {
      GSC.AudioEngine.playBoss();
      GSC.VfxEngine.burst(75);
      this.finish('spy', `🎯 สายลับทายสถานที่ "${this.location.name}" ถูกต้องเป๊ะ! พลิกคว้าชัยชนะแบบสุดแสบ!`);
    } else {
      GSC.AudioEngine.playCorrect(4);
      GSC.VfxEngine.burst(75);
      this.finish('civilian', `💥 สายลับทายผิดเป็น "${picked ? picked.name : '?'}"! ชาวบ้านปกป้องความลับสำเร็จ!`);
    }
  },

  finish(winner, reasonText) {
    this.stopTimer();
    this.showPanel('done');
    GSC.AudioEngine.playFinish();
    GSC.VfxEngine.burst(85);

    const spies = this.players.filter(p => p.isSpy);
    const titleEl = document.getElementById('spy-done-title');
    const metaEl = document.getElementById('spy-done-meta');
    const wordsEl = document.getElementById('spy-done-words');
    const listEl = document.getElementById('spy-done-roles');

    if (winner === 'civilian') {
      titleEl.innerHTML = '<img class="spy-cat-emo lg" src="images/ui/spy_cat_09.webp" alt="" /> ฝ่ายชาวบ้านชนะจ้อจี้!';
      metaEl.textContent = `${reasonText} • ชาวบ้านรับ +80 แต้มเข้าศึกคืนนี้!`;
      if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'pink');
    } else {
      titleEl.innerHTML = '<img class="spy-cat-emo lg" src="images/ui/spy_cat_06.webp" alt="" /> ฝ่ายสายลับชนะจ้อจี้!';
      metaEl.textContent = `${reasonText} • สายลับ (${spies.map(s=>s.name).join(', ')}) รับ +100 แต้ม!`;
      if (GSC.MascotDirector) GSC.MascotDirector.react('shock', 'pink');
    }

    wordsEl.innerHTML = `<div>📍 สถานที่ลับรอบนี้: <b style="color:#80ff9f;">${this.location.icon} ${this.location.name}</b></div><div>🕵️ สายลับ: <b style="color:#ff80e5;">${spies.map(s=>s.name).join(', ')}</b></div>`;
    listEl.innerHTML = this.players.map(p => {
      const tag = p.isSpy ? '🕵️ สายลับ (SPY)' : `🎭 ${p.roleTitle}`;
      const cls = p.isSpy ? 'spy' : 'civ';
      return `<div class="spy-role-row ${cls}"><span>${p.name}</span><b>${tag}</b></div>`;
    }).join('');

    if (this.isPreview) {
      titleEl.textContent = `🧪 จบทดลอง (ไม่เก็บคะแนน) • ${titleEl.textContent}`;
      metaEl.textContent = `${reasonText} • โหมดทดลองไม่บันทึกแต้มเข้าศึกคืนนี้`;
    }
    if (!this.isPreview && GSC.App && GSC.App.recordPartyPoints) {
      const bonus = winner === 'civilian' ? 80 : 100;
      const party = GSC.App.party;
      if (party && Array.isArray(party.players)) {
        this.players.forEach(sp => {
          const wonThis = (winner === 'civilian' && !sp.isSpy) || (winner === 'spy' && sp.isSpy);
          if (wonThis) {
            const mp = party.players.find(x => x.name === sp.name);
            if (mp) mp.score = (mp.score || 0) + bonus;
          }
        });
        GSC.PartyStore.save(party);
        GSC.App.settings.nightGames = (GSC.App.settings.nightGames || 0) + 1;
        GSC.SettingsStore.save(GSC.App.settings);
        GSC.App.updateHubRosterBanner();
        GSC.App.renderParty();
      }
    }
  },

  resetOnlineSession() {
    // Tell connected guests to leave the old จ้อจี้ screen and clear their private card.
    const overlay = GSC.PartyHostOverlay;
    if (this.onlineInviteActive && overlay && overlay.transport) {
      this.onlinePlayerIds.forEach(pid => overlay.transport.sendTo(pid, {
        type: 'spy_closed', roomCode: overlay.roomCode,
        hostSessionId: overlay.hostSessionId,
        message: 'พิธีกรกลับสู่หน้าตั้งค่าจ้อจี้แล้ว'
      }));
    }
    this.onlineInviteActive = false;
    this.onlineMaxPlayers = 8;
    this.onlinePlayerIds = [];
    this.onlineRound = null;
    const maxSel = document.getElementById('spy-online-max');
    if (maxSel) maxSel.value = '8';
    const forceVote = document.getElementById('btn-spy-online-force-vote');
    if (forceVote) forceVote.classList.remove('hidden');
    if (GSC.PartyHostOverlay && GSC.PartyHostOverlay.refreshQrVisuals) GSC.PartyHostOverlay.refreshQrVisuals();
    this.updateOnlineLobbyUI();
  },

  openOnlineInvite() {
    const overlay = GSC.PartyHostOverlay;
    if (!overlay) {
      GSC.UI.toast('ระบบห้องออนไลน์ยังไม่พร้อม กรุณาปิดแล้วเปิดเกมใหม่');
      return false;
    }
    if (!overlay.transport && typeof overlay.init === 'function') {
      try { overlay.init(); } catch (err) { console.warn('[SpyEngine] Party room init failed', err); }
    }
    if (!overlay.transport) {
      GSC.UI.toast('ยังเปิดห้องออนไลน์ไม่ได้ กรุณาตรวจการเชื่อมต่ออินเทอร์เน็ต');
      return false;
    }
    const maxSel = document.getElementById('spy-online-max');
    this.onlineMaxPlayers = Math.max(3, Math.min(8, parseInt(maxSel && maxSel.value, 10) || 8));
    this.onlineInviteActive = true;
    // Players who are already connected to this room can enter the fresh จ้อจี้ lobby
    // without scanning again. The configured capacity is still enforced.
    this.onlinePlayerIds = Object.values((GSC.PartyScoring && GSC.PartyScoring.state.players) || {})
      .filter(p => p && p.online && p.id && p.id !== 'host_player')
      .slice(0, this.onlineMaxPlayers)
      .map(p => String(p.id));
    this.onlineRound = { phase: 'lobby', id: `spy_${Date.now().toString(36)}` };
    this.updateOnlineLobbyUI();
    overlay.refreshQrVisuals();
    overlay.toggleQrModal(true);
    this.broadcastOnlineState();
    GSC.UI.toast(`เปิดห้องจ้อจี้แล้ว • จำกัด ${this.onlineMaxPlayers} คน`);
    return true;
  },

  canAcceptOnlineJoin(playerId) {
    if (!this.onlineInviteActive) return true;
    const pid = String(playerId || '');
    if (this.onlinePlayerIds.includes(pid)) return true;
    if (!this.onlineRound || this.onlineRound.phase !== 'lobby') return false;
    const onlineCount = this.onlinePlayerIds.filter(id => GSC.PartyScoring.state.players[id] && GSC.PartyScoring.state.players[id].online).length;
    return onlineCount < this.onlineMaxPlayers;
  },

  getOnlineJoinRejectMessage() {
    if (this.onlineRound && this.onlineRound.phase !== 'lobby') return 'เกมจ้อจี้เริ่มแล้ว ปิดรับผู้เล่นใหม่ในรอบนี้';
    return `ห้องจ้อจี้เต็มแล้ว (${this.onlinePlayerIds.length}/${this.onlineMaxPlayers} คน) รอรอบถัดไปนะ`;
  },

  registerOnlinePlayer(player) {
    if (!player || !player.id || !this.onlineInviteActive || !this.onlineRound || this.onlineRound.phase !== 'lobby') return false;
    const pid = String(player.id);
    const onlineCount = this.onlinePlayerIds.filter(id => GSC.PartyScoring.state.players[id] && GSC.PartyScoring.state.players[id].online).length;
    if (!this.onlinePlayerIds.includes(pid) && onlineCount < this.onlineMaxPlayers) this.onlinePlayerIds.push(pid);
    this.updateOnlineLobbyUI();
    return this.onlinePlayerIds.includes(pid);
  },

  updateOnlineLobbyUI() {
    const meta = document.getElementById('spy-online-lobby-meta');
    const roster = document.getElementById('spy-online-roster');
    const start = document.getElementById('btn-spy-start-online');
    const activeIds = this.onlinePlayerIds.filter(pid => pid !== 'host_player' && GSC.PartyScoring && GSC.PartyScoring.state.players[pid] && GSC.PartyScoring.state.players[pid].online);
    const count = activeIds.length + (this.hostJoinsOnline ? 1 : 0);
    const maxSpies = count >= 6 ? 2 : 1;
    if (this.spyCount > maxSpies) this.spyCount = maxSpies;
    document.querySelectorAll('#spy-count-seg .seg-tab').forEach(btn => {
      const v = parseInt(btn.dataset.spies, 10);
      btn.disabled = v > maxSpies;
      btn.classList.toggle('active', v === this.spyCount);
    });
    const maxSel = document.getElementById('spy-online-max');
    if (maxSel) maxSel.disabled = !!(this.onlineInviteActive && this.onlineRound && this.onlineRound.phase === 'lobby');
    if (meta) {
      meta.textContent = this.onlineInviteActive
        ? `เปิดรับผู้เล่นแล้ว ${count}/${this.onlineMaxPlayers} คน • ต้องมีอย่างน้อย 3 คน`
        : 'ยังไม่ได้เปิดรับผู้เล่น';
    }
    if (roster) {
      roster.innerHTML = '';
      if (!count) {
        const empty = document.createElement('span'); empty.className = 'spy-online-empty';
        empty.textContent = 'รายชื่อผู้เล่นจะปรากฏที่นี่หลังสแกน QR'; roster.appendChild(empty);
      } else {
        let num = 1;
        if (this.hostJoinsOnline) {
          const chip = document.createElement('span'); chip.className = 'spy-online-player';
          const img = document.createElement('img'); img.src = 'images/avatars/mascot_yellow.webp'; img.alt = '';
          const label = document.createElement('span'); label.textContent = `${num++}. 🎙️ พิธีกร`;
          chip.append(img, label); roster.appendChild(chip);
        }
        activeIds.forEach((pid) => {
          const p = GSC.PartyScoring && GSC.PartyScoring.state.players[pid];
          if (!p) return;
          const chip = document.createElement('span'); chip.className = 'spy-online-player';
          const img = document.createElement('img'); img.src = p.avatar || 'images/avatars/animal_capybara.webp'; img.alt = '';
          const label = document.createElement('span'); label.textContent = `${num++}. ${p.name}`;
          chip.append(img, label); roster.appendChild(chip);
        });
      }
    }
    if (start) start.disabled = !(this.onlineInviteActive && count >= 3 && (!this.onlineRound || this.onlineRound.phase === 'lobby'));
  },

  getOnlinePrivateCard(playerId) {
    if (!this.onlineRound || !Array.isArray(this.onlineRound.players)) return null;
    const p = this.onlineRound.players.find(x => x.id === playerId);
    if (!p) return null;
    return {
      roundId: this.onlineRound.id,
      isSpy: !!p.isSpy,
      roleTitle: p.isSpy ? 'สายลับ (SPY)' : p.roleTitle,
      location: p.isSpy ? null : { id: this.location.id, name: this.location.name, icon: this.location.icon }
    };
  },

  getOnlinePublicState() {
    const r = this.onlineRound;
    if (!r) return null;
    const current = r.players ? r.players.find(p => p.id === r.currentTurnId) : null;
    const result = r.result ? {
      winner: r.result.winner,
      reason: r.result.reason,
      location: r.result.location,
      votes: r.result.votes,
      roles: r.result.roles
    } : null;
    return {
      roundId: r.id,
      isPreview: !!r.isPreview,
      phase: r.phase,
      maxPlayers: this.onlineMaxPlayers,
      participants: (r.players || this.onlinePlayerIds.map(pid => GSC.PartyScoring.state.players[pid]).filter(Boolean)).map(p => ({
        id: p.id, name: p.name, avatar: p.avatar
      })),
      currentTurnId: r.currentTurnId || null,
      currentTurnName: current ? current.name : '',
      turnNumber: (r.history || []).length + 1,
      totalTurns: (r.players || []).length,
      askedIds: r.askedIds ? [...r.askedIds] : [],
      history: (r.history || []).map(h => ({ ...h })),
      votesReceived: r.votes ? Object.keys(r.votes).length : 0,
      totalVotes: (r.players || []).length,
      hasVotedIds: r.votes ? Object.keys(r.votes) : [],
      result
    };
  },

  getOnlineJoinSnapshot(playerId) {
    if (!this.onlineInviteActive || !this.onlineRound) return null;
    return {
      publicState: this.getOnlinePublicState(),
      privateCard: this.getOnlinePrivateCard(playerId)
    };
  },

  broadcastOnlineState() {
    if (!this.onlineInviteActive || !this.onlineRound) return;
    const overlay = GSC.PartyHostOverlay;
    if (overlay && overlay.transport) {
      const payload = {
        type: 'spy_state',
        roomCode: overlay.roomCode,
        hostSessionId: overlay.hostSessionId,
        state: this.getOnlinePublicState()
      };
      this.onlinePlayerIds.forEach(pid => overlay.transport.sendTo(pid, payload));
    }
    this.renderOnlineHostUI();
    this.updateOnlineLobbyUI();
  },

  startOnline(isPreview = false) {
    this.isPreview = !!isPreview;
    if (!this.onlineInviteActive || !GSC.PartyHostOverlay || !GSC.PartyHostOverlay.transport) {
      GSC.UI.toast('เปิดห้องและเชิญผู้เล่นก่อนเริ่มเกม'); return false;
    }
    if (this.onlineRound && this.onlineRound.phase !== 'lobby') {
      GSC.UI.toast('เกมจ้อจี้รอบนี้เริ่มไปแล้ว'); return false;
    }
    const S = GSC.PartyScoring;
    const remoteParticipants = this.onlinePlayerIds
      .filter(pid => pid !== 'host_player')
      .map(pid => S.state.players[pid])
      .filter(p => p && p.online);
    const participants = (this.hostJoinsOnline
      ? [{ id: 'host_player', name: '🎙️ พิธีกร', avatar: 'images/avatars/mascot_yellow.webp', online: true }, ...remoteParticipants]
      : remoteParticipants
    ).slice(0, this.onlineMaxPlayers);
    if (this.isPreview) {
      if (participants.length < 2) {
        participants.push({ id: 'preview_bot_1', name: '🤖 บอททดลอง', avatar: 'images/avatars/mascot_green.webp', online: true });
      }
      if (participants.length < 3) {
        participants.push({ id: 'preview_bot_2', name: '🤖 บอททดลอง 2', avatar: 'images/avatars/mascot_pink.webp', online: true });
      }
    } else if (participants.length < 3) {
      GSC.UI.toast('ต้องมีผู้เล่นออนไลน์อย่างน้อย 3 คนก่อนเริ่ม'); return false;
    }
    this.activePool = this.getPackLocations(this.selectedPack);
    if (!this.activePool.length) this.activePool = GSC.SPYFALL_LOCATIONS || [];
    const loc = GSC.HistoryTracker.pickUnseen('spyfall_loc', this.activePool, l => l.id, 1)[0] || this.activePool[0];
    if (!this.isPreview) GSC.HistoryTracker.markPlayed('spyfall_loc', loc.id);
    this.location = loc;
    const shuffledIndices = participants.map((_, i) => i).sort(() => Math.random() - 0.5);
    const onlineSpyCount = Math.min(this.spyCount, participants.length >= 6 ? 2 : 1);
    const spyIds = new Set(shuffledIndices.slice(0, onlineSpyCount));
    const shuffledRoles = [...(loc.roles || [])].sort(() => Math.random() - 0.5);
    let roleCursor = 0;
    const players = participants.map((p, i) => {
      const isSpy = spyIds.has(i);
      return {
        id: p.id, name: p.name, avatar: p.avatar, isSpy,
        roleTitle: isSpy ? 'สายลับ (SPY)' : (shuffledRoles[roleCursor++ % Math.max(1, shuffledRoles.length)] || 'ผู้มาเยือน'),
        alive: true
      };
    });
    const first = players[Math.floor(Math.random() * players.length)];
    this.players = players;
    const humanFirst = this.isPreview ? (players.find(p => !String(p.id).startsWith('preview_bot_')) || first) : first;
    this.onlineRound = {
      id: `spy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      isPreview: !!this.isPreview,
      phase: 'questions', players, currentTurnId: humanFirst.id,
      history: [], askedIds: [], votes: {}, result: null
    };
    this._caughtSpyName = null;
    GSC.AudioEngine.playBoss();
    this.showPanel('online');
    this.broadcastOnlineState();
    const overlay = GSC.PartyHostOverlay;
    players.forEach(p => {
      if (p.id === 'host_player' || String(p.id).startsWith('preview_bot_')) return;
      const privateCard = this.getOnlinePrivateCard(p.id);
      if (overlay.transport && privateCard) {
        overlay.transport.sendTo(p.id, {
          type: 'spy_private', roomCode: overlay.roomCode,
          hostSessionId: overlay.hostSessionId, card: privateCard
        });
      }
    });
    GSC.UI.toast(`เริ่มจ้อจี้ออนไลน์แล้ว • ${players.length} คน • มีสายลับ ${onlineSpyCount} คน`);
    return true;
  },

  renderOnlineHostUI() {
    const r = this.onlineRound;
    if (!r) return;
    const phase = document.getElementById('spy-online-host-phase');
    const progress = document.getElementById('spy-online-host-progress');
    const current = document.getElementById('spy-online-host-current');
    const status = document.getElementById('spy-online-host-status');
    const feed = document.getElementById('spy-online-host-feed');
    const result = document.getElementById('spy-online-host-result');
    const force = document.getElementById('btn-spy-online-force-vote');
    const endVote = document.getElementById('btn-spy-online-end-vote');
    const asked = r.askedIds ? r.askedIds.length : 0;
    const phTxt = r.phase === 'questions' ? '🗣️ ช่วงถามคำถาม' : (r.phase === 'vote' ? '🗳️ ช่วงลงคะแนน' : '🏁 สรุปผล');
    if (phase) phase.textContent = r.isPreview ? `🧪 ทดลอง • ${phTxt}` : phTxt;
    if (progress) progress.textContent = r.phase === 'questions' ? `${asked} / ${r.players.length} คำถาม` : `${r.votes ? Object.keys(r.votes).length : 0} / ${r.players.length} โหวต`;
    if (current) {
      const p = r.players.find(x => x.id === r.currentTurnId);
      current.textContent = r.phase === 'questions' ? (p ? `🎤 ถึงคิว ${p.name} ถามคำถาม 1 ข้อ` : 'ทุกคนถามครบแล้ว') : (r.phase === 'vote' ? '🗳️ ทุกคนเลือกผู้ต้องสงสัยบนหน้า Player' : '🏆 จบรอบจ้อจี้');
    }
    if (status) {
      status.textContent = r.phase === 'questions'
        ? `ผู้เล่นแต่ละคนถามได้ 1 ครั้งเท่านั้น • ส่งแล้ว ${asked}/${r.players.length} คน • ครบแล้วระบบเปิดโหวตอัตโนมัติ`
        : (r.phase === 'vote' ? `รอคะแนนจากผู้เล่น ${r.players.length - Object.keys(r.votes || {}).length} คน` : (r.result ? r.result.reason : 'จบเกม'));
    }
    if (feed) {
      feed.innerHTML = '';
      if (!r.history.length) {
        const empty = document.createElement('div'); empty.className = 'spy-online-feed-row'; empty.textContent = 'ยังไม่มีคำถามจากผู้เล่น'; feed.appendChild(empty);
      } else {
        r.history.forEach((h, idx) => {
          const row = document.createElement('div'); row.className = 'spy-online-feed-row';
          const label = document.createElement('b'); label.textContent = `${idx + 1}. ${h.playerName}`;
          const q = document.createElement('span'); q.textContent = h.question;
          row.append(label, q); feed.appendChild(row);
        });
      }
    }
    if (force) force.classList.toggle('hidden', r.phase !== 'questions');
    if (endVote) {
      endVote.classList.toggle('hidden', r.phase !== 'vote');
      const votesReceived = r.votes ? Object.keys(r.votes).length : 0;
      endVote.disabled = votesReceived === 0;
      endVote.textContent = votesReceived === 0
        ? '🏁 รอคะแนนโหวตอย่างน้อย 1 คน'
        : `🏁 ปิดโหวต & ประกาศผล (${votesReceived}/${r.players.length} คะแนน)`;
    }
    if (result) {
      result.classList.toggle('hidden', !r.result);
      if (r.result) {
        const roles = r.result.roles.map(p => `${p.name}: ${p.isSpy ? '🕵️ สายลับ' : `🎭 ${p.roleTitle}`}`).join(' • ');
        result.textContent = `${r.result.reason} • สถานที่ลับ: ${r.result.location.icon} ${r.result.location.name} • ${roles}`;
      }
    }

    // Host participation panel (peek private card / ask on host's turn / vote on host screen)
    const hostPanel = document.getElementById('spy-host-play-panel');
    const hostInRound = Array.isArray(r.players) && r.players.some(p => p.id === 'host_player');
    if (hostPanel) {
      hostPanel.classList.toggle('hidden', !hostInRound);
      if (hostInRound) {
        const hostQBox = document.getElementById('spy-host-q-box');
        const hostVBox = document.getElementById('spy-host-vote-box');
        const hostVGrid = document.getElementById('spy-host-vote-grid');
        const isHostTurn = r.phase === 'questions' && r.currentTurnId === 'host_player' && !(r.askedIds || []).includes('host_player');
        const hostVoted = !!(r.votes && r.votes['host_player']);
        if (hostQBox) hostQBox.classList.toggle('hidden', !isHostTurn);
        if (hostVBox) hostVBox.classList.toggle('hidden', r.phase !== 'vote');
        if (hostVGrid && r.phase === 'vote') {
          hostVGrid.innerHTML = '';
          if (hostVoted) {
            const doneNote = document.createElement('div');
            doneNote.style.cssText = 'font-size:0.84rem;color:#80ff9f;font-weight:800;text-align:center;padding:6px;';
            doneNote.textContent = '🔒 พิธีกรส่งคะแนนโหวตแล้ว รอเพื่อนโหวตให้ครบ';
            hostVGrid.appendChild(doneNote);
          } else {
            r.players.filter(p => p.id !== 'host_player').forEach(p => {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'gbtn gbtn-purple gbtn-sm';
              b.textContent = `โหวต ${p.name}`;
              b.onclick = () => this.submitHostOnlineVote(p.id);
              hostVGrid.appendChild(b);
            });
          }
        }
      }
    }
  },

  toggleHostJoinsOnline() {
    this.hostJoinsOnline = !this.hostJoinsOnline;
    const sw = document.getElementById('toggle-spy-host-play');
    if (sw) {
      sw.classList.toggle('on', this.hostJoinsOnline);
      sw.setAttribute('aria-checked', String(this.hostJoinsOnline));
    }
    GSC.AudioEngine.playTap();
    this.updateOnlineLobbyUI();
  },

  setHostRolePeekVisible(show) {
    const box = document.getElementById('spy-host-peek-reveal');
    if (!box) return;
    if (!show) {
      box.classList.add('hidden');
      box.textContent = '';
      return;
    }
    const card = this.getOnlinePrivateCard('host_player');
    if (!card) return;
    box.textContent = card.isSpy
      ? '🕵️ คุณคือสายลับ (SPY)! สถานที่: ??? (ตีเนียนจับคำใบ้จากเพื่อน)'
      : `📍 สถานที่: ${card.location.icon} ${card.location.name} • 🎭 บทบาท: ${card.roleTitle}`;
    box.classList.remove('hidden');
  },

  submitHostOnlineQuestion() {
    const inp = document.getElementById('spy-host-q-input');
    const q = inp ? inp.value.trim() : '';
    if (!q || !this.onlineRound) return;
    this.handleOnlineQuestion({ playerId: 'host_player', roundId: this.onlineRound.id, question: q }, (ack) => {
      if (ack && ack.accepted) {
        if (inp) inp.value = '';
        GSC.AudioEngine.playTap();
      } else if (ack && ack.message) {
        GSC.UI.toast(ack.message);
      }
    });
  },

  submitHostOnlineVote(targetId) {
    if (!this.onlineRound || !targetId) return;
    this.handleOnlineVote({ playerId: 'host_player', roundId: this.onlineRound.id, targetId }, (ack) => {
      if (ack && ack.accepted) {
        GSC.AudioEngine.playTap();
        GSC.UI.toast('🔒 พิธีกรส่งคะแนนโหวตแล้ว');
      } else if (ack && ack.message) {
        GSC.UI.toast(ack.message);
      }
    });
  },

  handleOnlineQuestion(msg, reply) {
    const r = this.onlineRound;
    const pid = String(msg.playerId || '');
    const reject = (message) => reply({ type: 'spy_action_ack', action: 'question', accepted: false, message });
    if (!r || r.phase !== 'questions') return reject('ช่วงถามคำถามปิดแล้ว');
    if (String(msg.roundId || '') !== r.id) return reject('รอบเกมไม่ตรงกัน กรุณารอซิงก์ข้อมูล');
    if (!r.players.some(p => p.id === pid)) return reject('คุณไม่อยู่ในรายชื่อผู้เล่นรอบนี้');
    if (r.currentTurnId !== pid) return reject('ยังไม่ถึงคิวของคุณ');
    if (r.askedIds.includes(pid)) return reject('คุณใช้สิทธิ์ถามคำถามในรอบนี้แล้ว');
    const question = String(msg.question || '').replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
    if (!question) return reject('กรุณาพิมพ์คำถามก่อนส่งต่อ');
    const player = r.players.find(p => p.id === pid);
    r.askedIds.push(pid);
    r.history.push({ playerId: pid, playerName: player.name, question, order: r.history.length + 1 });
    reply({ type: 'spy_action_ack', action: 'question', accepted: true, message: 'ส่งคำถามแล้ว ระบบส่งต่อให้คนถัดไป' });
    const next = r.players.find(p => !r.askedIds.includes(p.id) && !String(p.id).startsWith('preview_bot_'));
    r.currentTurnId = next ? next.id : null;
    if (!next) r.phase = 'vote';
    this.broadcastOnlineState();
  },

  startOnlineVote(force = false) {
    const r = this.onlineRound;
    if (!r || r.phase !== 'questions') return false;
    if (!force && r.askedIds.length < r.players.length) return false;
    r.phase = 'vote';
    r.currentTurnId = null;
    r.votes = {};
    GSC.AudioEngine.playTap();
    this.broadcastOnlineState();
    GSC.UI.toast('เปิดหน้าโหวตบนมือถือผู้เล่นแล้ว');
    return true;
  },

  handleOnlineVote(msg, reply) {
    const r = this.onlineRound;
    const pid = String(msg.playerId || '');
    const targetId = String(msg.targetId || '');
    const reject = (message) => reply({ type: 'spy_action_ack', action: 'vote', accepted: false, message });
    if (!r || r.phase !== 'vote') return reject('ยังไม่เปิดช่วงโหวต');
    if (String(msg.roundId || '') !== r.id) return reject('รอบเกมไม่ตรงกัน กรุณารอซิงก์ข้อมูล');
    if (!r.players.some(p => p.id === pid)) return reject('คุณไม่อยู่ในรายชื่อผู้เล่นรอบนี้');
    if (!r.players.some(p => p.id === targetId) || targetId === pid) return reject('เลือกผู้ต้องสงสัยที่ถูกต้อง (ห้ามโหวตตัวเอง)');
    if (r.votes[pid]) return reject('คุณส่งคะแนนโหวตไปแล้ว เปลี่ยนไม่ได้');
    r.votes[pid] = targetId;
    reply({ type: 'spy_action_ack', action: 'vote', accepted: true, message: 'บันทึกคะแนนโหวตแล้ว' });
    const humanVoters = r.players.filter(p => !String(p.id).startsWith('preview_bot_')).length;
    if (Object.keys(r.votes).length >= Math.max(1, humanVoters)) this.finishOnlineVote(true);
    else this.broadcastOnlineState();
  },

  finishOnlineVote(force = false) {
    const r = this.onlineRound;
    if (!r || r.phase !== 'vote') return false;
    const votesReceived = Object.keys(r.votes || {}).length;
    if (votesReceived === 0) {
      GSC.UI.toast('ยังไม่มีคะแนนโหวต จึงยังประกาศผลไม่ได้');
      return false;
    }
    if (!force && votesReceived < r.players.length) return false;
    const tally = {};
    Object.values(r.votes).forEach(id => { tally[id] = (tally[id] || 0) + 1; });
    const max = Math.max(0, ...Object.values(tally));
    const topIds = Object.keys(tally).filter(id => tally[id] === max);
    const spyIds = r.players.filter(p => p.isSpy).map(p => p.id);
    const topAreOnlySpies = topIds.length > 0 && topIds.every(id => spyIds.includes(id)) && spyIds.every(id => topIds.includes(id));
    const picked = topIds.length === 1 ? r.players.find(p => p.id === topIds[0]) : null;
    const civilianWins = topAreOnlySpies;
    const winner = civilianWins ? 'civilian' : 'spy';
    let reason;
    if (civilianWins) reason = `ผู้เล่นโหวตระบุสายลับได้ครบ ${spyIds.length} คน! ฝ่ายชาวบ้านชนะ`;
    else if (!picked) reason = 'คะแนนเสมอกันหรือโหวตระบุสายลับได้ไม่ครบ — ฝ่ายสายลับชนะ!';
    else if (!picked.isSpy) reason = `ผู้เล่นโหวต ${picked.name} ซึ่งเป็นผู้บริสุทธิ์ — สายลับชนะ!`;
    else reason = 'โหวตจับสายลับได้ไม่ครบทุกคน — ฝ่ายสายลับชนะ!';
    const votes = r.players.map(p => ({ id: p.id, name: p.name, count: tally[p.id] || 0 }));
    const roles = r.players.map(p => ({ id: p.id, name: p.name, isSpy: !!p.isSpy, roleTitle: p.roleTitle }));
    r.result = {
      winner, reason,
      location: { id: this.location.id, name: this.location.name, icon: this.location.icon },
      target: picked ? { id: picked.id, name: picked.name } : null,
      votes, roles
    };
    r.phase = 'result';
    this.broadcastOnlineState();
    GSC.AudioEngine.playFinish();
    if (winner === 'civilian') GSC.VfxEngine.burst(60); else GSC.VfxEngine.shake(true);
    return true;
  },

  startPreview() {
    const overlay = GSC.PartyHostOverlay;
    const S = GSC.PartyScoring;
    const online = (overlay && overlay.transport && S && S.state && S.state.players)
      ? Object.values(S.state.players).filter(p => p && p.online && p.id && p.id !== 'host_player')
      : [];
    if (online.length >= 1) {
      this.onlineMaxPlayers = 8;
      this.onlineInviteActive = true;
      this.onlinePlayerIds = online.slice(0, this.onlineMaxPlayers).map(p => String(p.id));
      this.onlineRound = { phase: 'lobby', id: `spy_prev_${Date.now().toString(36)}` };
      return this.startOnline(true);
    }
    return this.start(true);
  },

  cleanup() {
    this.stopTimer();
    this.cancelHold();
    if (GSC.SceneManager && GSC.SceneManager.current === 'spy' && this.onlineInviteActive) {
      this.resetOnlineSession();
    }
  }
};
