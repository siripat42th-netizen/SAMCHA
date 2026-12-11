window.GSC = window.GSC || {};
GSC.HazardEngine = {
  THEMES: {
    trex:   { id: 'trex',   title: 'ดึงฟันทีเร็กซ์',     sub: 'กดฟันไดโนเสาร์ทีละซี่ ห้ามโดนซี่ผุไม่งั้นงับมือขาด!', slots: 12, icon: '🦖', boomTitle: 'กร้วมมม! ทีเร็กซ์งับเต็มคำ!',       safeSfx: 'tap',  boomSfx: 'chomp', idleImg: 'images/hazard/trex_idle.webp',   boomImg: 'images/hazard/trex_boom.webp' },
    kraken: { id: 'kraken', title: 'ดึงหนวดคราเค้น',    sub: 'หมึกยักษ์ 10 หนวด โดนหนวดโกรธพ่นหมึกดำเต็มหน้า!',   slots: 10, icon: '🐙', boomTitle: 'ปู้ดดด! คราเค้นพ่นหมึกดำใส่เต็มจอ!', safeSfx: 'tap',  boomSfx: 'chomp', idleImg: 'images/hazard/kraken_idle.webp', boomImg: 'images/hazard/kraken_boom.webp' },
    bomb:   { id: 'bomb',   title: 'กดปุ่มระเบิดเวลา',   sub: 'แผงชนวน 12 ปุ่ม กดพลาดปุ่มแดงเมื่อไรระเบิดตู้ม!',   slots: 12, icon: '💣', boomTitle: 'ตู้มมม! ระเบิดลงคาโต๊ะ!',            safeSfx: 'tick', boomSfx: 'bomb',  idleImg: 'images/hazard/bomb_idle.webp',   boomImg: 'images/hazard/bomb_boom.webp' },
    wires:  { id: 'wires',  title: 'ตัดสายชนวนกู้ระเบิด', sub: 'สายไฟนีออน 8 เส้น ตัดให้ครบโดยไม่ช็อตเส้นอันตราย!', slots: 8,  icon: '✂️', boomTitle: 'เปรี๊ยะ!! ช็อตไฟแลบระเบิดคาที่!',   safeSfx: 'snip', boomSfx: 'bomb',  idleImg: 'images/hazard/wires_idle.webp',  boomImg: 'images/hazard/wires_boom.webp' },
    pirate: { id: 'pirate', title: 'จิ้มถังโจรสลัด',     sub: 'เสียบมีด 12 ช่องรอบถังไม้ โดนจุดลับโจรสลัดพุ่ง!',   slots: 12, icon: '🏴‍☠️', boomTitle: 'ปั้งงง! โจรสลัดเด้งพุ่งขึ้นฟ้า!',    safeSfx: 'tap',  boomSfx: 'boss',  idleImg: 'images/hazard/pirate_idle.webp', boomImg: 'images/hazard/pirate_boom.webp' }
  },
  WIRE_COLORS: [
    { name: 'แดง', bg: '#ef4444' }, { name: 'ฟ้า', bg: '#38bdf8' }, { name: 'เหลือง', bg: '#facc15' }, { name: 'เขียว', bg: '#22c55e' },
    { name: 'ม่วง', bg: '#a855f7' }, { name: 'ส้ม', bg: '#f97316' }, { name: 'ชมพู', bg: '#ec4899' }, { name: 'ขาว', bg: '#e2e8f0' }
  ],
  themeId: 'trex', trapsCount: 1, gimmicksOn: true, traps: new Set(), pressed: new Set(), specials: {},
  scannedSlots: new Set(), shieldedSlots: new Set(),
  turnDir: 1, turnIdx: 0, doubleRemaining: 0, shieldHolder: null, safeStreak: 0, gameOver: false,
  _tensionTimer: null, _preloaded: false, _lastTrapsKey: '',
  isActive: false, isPreview: false, roundId: '', onlinePlayerIds: [],
  lastEventMsg: '', lastVictimName: '', lastPunish: '', clearedWin: false,

  preloadArt() {
    if (this._preloaded) return;
    this._preloaded = true;
    Object.values(this.THEMES).forEach(t => {
      [t.idleImg, t.boomImg].forEach(src => { const im = new Image(); im.src = src; });
    });
  },

  syncOnlineRoster() {
    const S = GSC.PartyScoring;
    if (!S || !S.state || !S.state.players) {
      this.onlinePlayerIds = [];
      return [];
    }
    const liveMap = {};
    Object.values(S.state.players).forEach(p => {
      if (p && p.online && p.id && p.id !== 'host_player') liveMap[String(p.id)] = p;
    });
    // Preserve existing turn order, drop offline players, append newly connected players
    const kept = this.onlinePlayerIds.filter(id => !!liveMap[id]);
    Object.keys(liveMap).forEach(id => {
      if (!kept.includes(id)) kept.push(id);
    });
    this.onlinePlayerIds = kept;
    return kept.map(id => liveMap[id]);
  },

  getActiveRoster() {
    const online = this.syncOnlineRoster();
    if (online.length > 0) {
      const hostEntry = { id: 'host_player', name: '🎙️ พิธีกร', avatar: 'images/avatars/mascot_yellow.webp', isOnline: false, isHost: true };
      const remoteEntries = online.map(p => ({ id: String(p.id), name: p.name || 'ผู้เล่น', avatar: p.avatar || 'images/avatars/animal_capybara.webp', isOnline: true, isHost: false }));
      return [hostEntry, ...remoteEntries];
    }
    const local = (GSC.App && GSC.App.party && GSC.App.party.players) || [{ name: 'ผู้เล่น' }];
    return local.map((p, i) => ({ id: `local_${i}`, name: p.name || `ผู้เล่น ${i + 1}`, avatar: p.avatar || '', isOnline: false, isHost: i === 0 }));
  },

  registerOnlinePlayer(player) {
    if (!this.isActive || !player || !player.id) return;
    this.syncOnlineRoster();
    this.updateStatus();
    this.broadcastOnlineState();
  },

  getOnlinePublicState() {
    if (!this.isActive) return null;
    const cfg = this.THEMES[this.themeId] || this.THEMES.trex;
    const roster = this.getActiveRoster();
    const cur = this.getCurrentPlayer();
    const remSafe = Math.max(0, (cfg.slots - this.traps.size) - this.pressed.size);
    return {
      roundId: this.roundId,
      isPreview: !!this.isPreview,
      themeId: this.themeId,
      title: cfg.title,
      sub: cfg.sub,
      icon: cfg.icon,
      imgSrc: (this.gameOver && !this.clearedWin) ? cfg.boomImg : cfg.idleImg,
      slots: cfg.slots,
      wireColors: this.themeId === 'wires' ? this.WIRE_COLORS : null,
      pressed: [...this.pressed],
      scanned: [...this.scannedSlots],
      shielded: [...this.shieldedSlots],
      traps: this.gameOver ? [...this.traps] : [],
      gameOver: !!this.gameOver,
      clearedWin: !!this.clearedWin,
      currentTurnId: cur ? cur.id : null,
      currentTurnName: cur ? cur.name : 'ผู้เล่น',
      turnDir: this.turnDir,
      doubleRemaining: this.doubleRemaining,
      shieldHolder: this.shieldHolder,
      remSafe,
      trapsCount: this.traps.size,
      safeStreak: this.safeStreak,
      lastEventMsg: this.lastEventMsg || '',
      boomTitle: this.gameOver && !this.clearedWin ? cfg.boomTitle : '',
      victimName: this.lastVictimName || '',
      punish: this.lastPunish || '',
      participants: roster.filter(p => p.isOnline).map(p => ({ id: p.id, name: p.name, avatar: p.avatar }))
    };
  },

  broadcastOnlineState() {
    if (!this.isActive) return;
    const overlay = GSC.PartyHostOverlay;
    if (!overlay || !overlay.transport) return;
    const st = this.getOnlinePublicState();
    if (!st) return;
    overlay.transport.broadcast({
      type: 'hazard_state',
      roomCode: overlay.roomCode,
      hostSessionId: overlay.hostSessionId,
      state: st
    });
  },

  handleOnlinePress(msg, reply) {
    const pid = String(msg.playerId || '');
    const slotIdx = Number(msg.slotIdx);
    const reject = (message) => reply({ type: 'hazard_action_ack', accepted: false, message });
    if (!this.isActive || this.gameOver) return reject('รอบนี้จบแล้ว รอพิธีกรเริ่มกระดานใหม่');
    if (String(msg.roundId || '') !== this.roundId) return reject('กระดานอัปเดตแล้ว กรุณารอสักครู่');
    const cfg = this.THEMES[this.themeId];
    if (!cfg || !Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= cfg.slots) return reject('ช่องที่เลือกไม่ถูกต้อง');
    if (this.pressed.has(slotIdx)) return reject('ช่องนี้ถูกกดไปแล้ว');
    const cur = this.getCurrentPlayer();
    if (!cur || !cur.isOnline || cur.id !== pid) return reject(`ยังไม่ถึงตาของคุณ (ตอนนี้ตาของ ${cur ? cur.name : 'คนอื่น'})`);
    const btn = document.querySelector(`#haz-slots-grid .haz-slot[data-idx="${slotIdx}"]`);
    reply({ type: 'hazard_action_ack', accepted: true, slotIdx });
    this.pressSlot(slotIdx, btn, pid);
  },

  open() {
    this.preloadArt();
    this.isActive = true;
    GSC.SceneManager.go('hazard');
    this.syncSetupUI();
    this.startRound();
  },
  setTheme(id) { if (!this.THEMES[id]) return; this.themeId = id; GSC.AudioEngine.playTap(); this.syncSetupUI(); this.startRound(); },
  setTraps(n) { this.trapsCount = Math.max(1, Math.min(3, n)); GSC.AudioEngine.playTap(); this.syncSetupUI(); this.startRound(); },
  toggleGimmicks() { this.gimmicksOn = !this.gimmicksOn; GSC.AudioEngine.playTap(); this.syncSetupUI(); this.startRound(); },
  syncSetupUI() {
    document.querySelectorAll('.haz-theme-chip').forEach(b => b.classList.toggle('active', b.dataset.theme === this.themeId));
    document.querySelectorAll('.haz-trap-chip').forEach(b => b.classList.toggle('active', parseInt(b.dataset.traps,10) === this.trapsCount));
    const sw = document.getElementById('toggle-haz-gimmick'); if (sw) { sw.classList.toggle('on', this.gimmicksOn); sw.setAttribute('aria-checked', String(this.gimmicksOn)); }
  },
  getCurrentPlayer() {
    const players = this.getActiveRoster();
    return players[((this.turnIdx % players.length) + players.length) % players.length];
  },
  stopTensionLoop() {
    if (this._tensionTimer) { clearInterval(this._tensionTimer); this._tensionTimer = null; }
  },
  startRound(isPreview = false) {
    const cfg = this.THEMES[this.themeId];
    this.stopTensionLoop();
    this.isActive = true;
    this.isPreview = !!isPreview;
    this.roundId = `haz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.traps = new Set(); this.pressed = new Set(); this.specials = {};
    this.scannedSlots = new Set(); this.shieldedSlots = new Set();
    this.doubleRemaining = 0; this.shieldHolder = null; this.safeStreak = 0; this.gameOver = false;
    this.clearedWin = false; this.lastEventMsg = ''; this.lastVictimName = ''; this.lastPunish = '';
    this.syncOnlineRoster();
    document.body.classList.remove('vfx-danger');
    const actualTraps = Math.min(this.trapsCount, cfg.slots - 2);
    let indices = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      indices = GSC.HistoryTracker.shuffle(Array.from({ length: cfg.slots }, (_, i) => i));
      const key = `${this.themeId}:${indices.slice(0, actualTraps).sort((a,b) => a-b).join(',')}`;
      if (key !== this._lastTrapsKey || attempt === 5) { this._lastTrapsKey = key; break; }
    }
    for (let i = 0; i < actualTraps; i++) this.traps.add(indices[i]);
    if (this.gimmicksOn) {
      const safeSlots = indices.slice(actualTraps), types = ['DOUBLE','REVERSE','SHIELD','SCANNER'];
      for (let i = 0; i < Math.min(2, safeSlots.length); i++) this.specials[safeSlots[i]] = types[Math.floor(Math.random()*types.length)];
    }
    const resBanner = document.getElementById('haz-result-banner');
    if (resBanner) resBanner.classList.add('hidden');
    const stageCard = document.getElementById('haz-stage-card');
    if (stageCard) stageCard.classList.remove('is-bitten', 'tension-high', 'tension-critical');
    this.renderBoard(); this.updateStatus();
    this.broadcastOnlineState();
  },
  updateStatus() {
    const cfg = this.THEMES[this.themeId], cur = this.getCurrentPlayer();
    const remSafe = Math.max(0, (cfg.slots - this.traps.size) - this.pressed.size);
    const titleEl = document.getElementById('haz-title'); if (titleEl) titleEl.textContent = `${this.isPreview ? '🧪 ทดลอง • ' : ''}${cfg.icon} ${cfg.title}`;
    const subEl = document.getElementById('haz-sub'); if (subEl) subEl.textContent = this.isPreview ? '🧪 โหมดทดลองกด (ไม่เก็บคะแนน / ไม่นับสถิติโดนงับ)' : cfg.sub;
    const dirIcon = this.turnDir === 1 ? '↻' : '↺';
    const extra = this.doubleRemaining > 0 ? ' (กดเบิ้ลอีกที!)' : (this.shieldHolder === cur.name ? ' 🛡️ เกราะทอง!' : '');
    const onlineTag = cur.isOnline ? ' 📱' : '';
    const turnPill = document.getElementById('haz-turn-pill'); if (turnPill) turnPill.textContent = `${this.isPreview ? '🧪 ทดลอง • ' : ''}ตาของ: ${cur.name}${onlineTag} ${dirIcon}${extra}`;
    const countPill = document.getElementById('haz-counter-pill'); if (countPill) countPill.textContent = `เหลือปลอดภัย ${remSafe} • กับดัก ${this.traps.size}`;
    this.updateTension(remSafe);
  },
  updateTension(remSafe) {
    const stageCard = document.getElementById('haz-stage-card');
    const badge = document.getElementById('haz-tension-badge');
    if (!stageCard) return;
    if (this.gameOver) {
      this.stopTensionLoop();
      stageCard.classList.remove('tension-high', 'tension-critical');
      if (badge) badge.classList.add('hidden');
      return;
    }
    const isCritical = remSafe === 1;
    const isHigh = remSafe > 1 && remSafe <= 3;
    stageCard.classList.toggle('tension-high', isHigh);
    stageCard.classList.toggle('tension-critical', isCritical);
    if (badge) {
      if (isCritical) {
        badge.textContent = '💓 ช่องสุดท้าย! วัดใจสุดขีด!';
        badge.className = 'haz-tension-badge critical';
      } else if (isHigh) {
        badge.textContent = `⚠️ ใกล้ระเบิด! เหลือรอดแค่ ${remSafe} ช่อง`;
        badge.className = 'haz-tension-badge high';
      } else {
        badge.className = 'haz-tension-badge hidden';
      }
    }
    if (isCritical) {
      if (!this._tensionTimer) {
        GSC.AudioEngine.playWav('heartbeat', 0.72);
        GSC.NativeBridge.vibrate('tick');
        this._tensionTimer = setInterval(() => {
          if (this.gameOver) return this.stopTensionLoop();
          GSC.AudioEngine.playWav('heartbeat', 0.68);
          GSC.NativeBridge.vibrate('tick');
        }, 1150);
      }
    } else {
      this.stopTensionLoop();
      if (isHigh) GSC.AudioEngine.playWav('heartbeat', 0.42);
    }
  },
  renderCreatureArt(bitten = false) {
    const wrap = document.getElementById('haz-creature-art'); if (!wrap) return;
    const cfg = this.THEMES[this.themeId];
    const src = bitten ? cfg.boomImg : cfg.idleImg;
    wrap.innerHTML = `
      <div class="haz-art-frame ${bitten ? 'is-boom' : 'is-idle'}">
        <img class="haz-art-img" src="${src}" alt="${cfg.title}" />
        <div class="haz-art-vignette"></div>
        <span class="haz-tension-badge hidden" id="haz-tension-badge"></span>
      </div>`;
  },
  renderBoard() {
    const cfg = this.THEMES[this.themeId]; this.renderCreatureArt(false);
    const board = document.getElementById('haz-slots-grid'); if (!board) return;
    board.className = `haz-slots-grid mode-${this.themeId}`;
    board.innerHTML = Array.from({ length: cfg.slots }, (_, i) => {
      if (this.themeId === 'wires') {
        const wc = this.WIRE_COLORS[i % this.WIRE_COLORS.length];
        return `<button class="haz-slot wire-slot" data-idx="${i}" type="button" style="--wire-c:${wc.bg};"><span class="wire-line"></span><span class="wire-label">✂️ สาย${wc.name}</span></button>`;
      }
      const ico = this.themeId === 'trex' ? '🦷' : (this.themeId === 'kraken' ? '🐙' : (this.themeId === 'bomb' ? '🔴' : '🗡️'));
      return `<button class="haz-slot" data-idx="${i}" type="button"><span class="hs-ico">${ico}</span><span class="hs-num">${i + 1}</span></button>`;
    }).join('');
    board.querySelectorAll('.haz-slot').forEach(btn => { btn.onclick = () => this.pressSlot(parseInt(btn.dataset.idx, 10), btn); });
  },
  pressSlot(idx, btn) {
    if (this.gameOver || this.pressed.has(idx)) return;
    const cfg = this.THEMES[this.themeId], cur = this.getCurrentPlayer();
    const slotBtn = btn || document.querySelector(`#haz-slots-grid .haz-slot[data-idx="${idx}"]`);
    if (this.traps.has(idx)) {
      if (this.shieldHolder === cur.name) {
        this.shieldHolder = null; this.pressed.add(idx); this.shieldedSlots.add(idx); this.traps.delete(idx);
        if (slotBtn) { slotBtn.classList.add('is-shielded'); slotBtn.disabled = true; }
        GSC.AudioEngine.playFever(); GSC.VfxEngine.pulseRing('#ffd43b');
        this.lastEventMsg = `🛡️ เกราะทองช่วยชีวิต ${cur.name} ไว้ได้หวุดหวิด!`;
        GSC.UI.toast(this.lastEventMsg);
        this.advanceTurn();
        this.broadcastOnlineState();
        return;
      }
      this.gameOver = true; this.stopTensionLoop();
      if (slotBtn) slotBtn.classList.add('is-trap');
      const stageCard = document.getElementById('haz-stage-card');
      if (stageCard) {
        stageCard.classList.remove('tension-high', 'tension-critical');
        stageCard.classList.add('is-bitten');
      }
      document.body.classList.add('vfx-danger');
      this.renderCreatureArt(true); GSC.AudioEngine.playWav(cfg.boomSfx, 0.95); GSC.NativeBridge.vibrate('bomb');
      GSC.VfxEngine.shake(true); GSC.VfxEngine.pulseRing('#e81948'); if (GSC.MascotDirector) GSC.MascotDirector.react('shock', 'green');
      document.querySelectorAll('#haz-slots-grid .haz-slot').forEach(b => { b.disabled = true; if (this.traps.has(parseInt(b.dataset.idx,10))) b.classList.add('is-trap'); });
      const punish = this.isPreview ? 'ไม่มี (โหมดทดลอง)' : (GSC.HistoryTracker.pickUnseen('punishments_global', GSC.PUNISHMENTS, x => x, 1)[0] || GSC.PUNISHMENTS[0]);
      if (!this.isPreview) GSC.HistoryTracker.markPlayed('punishments_global', punish);
      this.lastVictimName = cur.name;
      this.lastPunish = punish;
      this.lastEventMsg = `${this.isPreview ? '🧪 [ทดลอง] ' : ''}${cfg.boomTitle} ผู้โชคร้าย: ${cur.name}`;
      const banner = document.getElementById('haz-result-banner');
      if (banner) {
        banner.innerHTML = `<div class="haz-boom-title">${this.isPreview ? '🧪 [ทดลอง] ' : ''}${cfg.boomTitle}</div><div class="haz-boom-victim">ผู้โชคร้าย: <b>${cur.name}</b> (รอดไป ${this.safeStreak} ตา)</div><div class="haz-punish-chip">${this.isPreview ? '🧪 โหมดทดลอง — ไม่เก็บคะแนน / ไม่นับสถิติ' : `🎯 บทลงโทษ: ${punish}`}</div>`;
        banner.classList.remove('hidden');
      }
      if (!this.isPreview && GSC.App && GSC.App.recordHazardResult) GSC.App.recordHazardResult(cur.name, this.safeStreak);
      this.broadcastOnlineState();
      return;
    }
    this.pressed.add(idx); this.safeStreak++;
    if (slotBtn) {
      slotBtn.classList.add('is-safe'); slotBtn.disabled = true;
      if (this.themeId === 'wires') {
        const wl = slotBtn.querySelector('.wire-label');
        if (wl) wl.textContent = '✓ ตัดแล้ว (รอด!)';
      }
    }
    GSC.AudioEngine.playWav(cfg.safeSfx, 0.8); GSC.NativeBridge.vibrate('tap'); GSC.VfxEngine.floatScore('รอด! +10', '#80ff9f');
    this.lastEventMsg = `✅ ${cur.name} กดช่อง #${idx + 1} รอดหวุดหวิด!`;
    const sp = this.specials[idx];
    if (sp === 'DOUBLE') { this.doubleRemaining = 1; GSC.AudioEngine.playFever(); this.lastEventMsg = `⚡ กิมมิคป่วน! ${cur.name} ต้องกดเบิ้ลต่ออีก 1 ช่องทันที!`; GSC.UI.toast(this.lastEventMsg); }
    else if (sp === 'REVERSE') { this.turnDir *= -1; GSC.AudioEngine.playReveal(); this.lastEventMsg = '🔄 กิมมิคป่วน! สลับทิศทางการวนคนเล่นทันที!'; GSC.UI.toast(this.lastEventMsg); }
    else if (sp === 'SHIELD') { this.shieldHolder = cur.name; GSC.AudioEngine.playFever(); this.lastEventMsg = `🛡️ ${cur.name} เก็บเกราะทอง! รอดตายฟรี 1 ครั้ง!`; GSC.UI.toast(this.lastEventMsg); }
    else if (sp === 'SCANNER') {
      const hs = Array.from({ length: cfg.slots }, (_, k) => k).find(k => !this.pressed.has(k) && !this.traps.has(k));
      if (hs !== undefined) {
        this.scannedSlots.add(hs);
        const el = document.querySelector(`#haz-slots-grid .haz-slot[data-idx="${hs}"]`); if (el) el.classList.add('is-scanned');
        GSC.AudioEngine.playReveal();
        this.lastEventMsg = `📡 เรดาร์สแกนเจอช่องปลอดภัย #${hs + 1} (เรืองแสงฟ้า)!`;
        GSC.UI.toast(this.lastEventMsg);
      }
    }
    const safeTotal = cfg.slots - this.traps.size;
    if (this.pressed.size >= safeTotal) {
      this.gameOver = true; this.clearedWin = true; this.stopTensionLoop();
      const stageCard = document.getElementById('haz-stage-card');
      if (stageCard) stageCard.classList.remove('tension-high', 'tension-critical');
      GSC.AudioEngine.playFinish(); GSC.VfxEngine.burst(75); if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'yellow');
      this.lastEventMsg = `🎉 เคลียร์ครบทุกช่อง! รอดครบ ${safeTotal} ช่องรวด!`;
      const banner = document.getElementById('haz-result-banner');
      if (banner) {
        banner.innerHTML = `<div class="haz-boom-title" style="color:#80ff9f;">${this.isPreview ? '🧪 [ทดลอง] ' : ''}🎉 เคลียร์ครบทุกช่อง! ดวงแข็งทั้งวง!</div><div class="haz-boom-victim">${this.isPreview ? 'จบโหมดทดลองแล้ว (ไม่เก็บคะแนน)' : `รอดครบ ${safeTotal} ช่องรวด รับโบนัส +50 แต้ม!`}</div>`;
        banner.classList.remove('hidden');
      }
      if (!this.isPreview && GSC.App && GSC.App.recordPartyPoints) GSC.App.recordPartyPoints('วัดดวงจระเข้/ระเบิด', 50, safeTotal);
      this.broadcastOnlineState();
      return;
    }
    if (this.doubleRemaining > 0) { this.doubleRemaining--; this.updateStatus(); } else this.advanceTurn();
    this.broadcastOnlineState();
  },
  advanceTurn() { this.turnIdx += this.turnDir; this.updateStatus(); },
  cleanup() {
    this.stopTensionLoop();
    document.body.classList.remove('vfx-danger');
    if (this.isActive) {
      this.isActive = false;
      const overlay = GSC.PartyHostOverlay;
      if (overlay && overlay.transport) {
        overlay.transport.broadcast({
          type: 'hazard_closed',
          roomCode: overlay.roomCode,
          hostSessionId: overlay.hostSessionId,
          message: 'พิธีกรออกจากเกมวัดดวงงับแล้ว'
        });
      }
    }
  }
};
