/* Non-Destructive Live Party Dashboard, Giant QR, 15-Question Event Show & Authorized MC Remote Receiver */
window.GSC = window.GSC || {};
GSC.PartyHostOverlay = {
  SHOW_STORAGE_KEY: 'gang_sam_cha_party_show_v2',
  SESSION_STORAGE_KEY: 'gang_sam_cha_host_session_v2',
  PLAYER_AUDIO_MUTE_KEY: 'gang_sam_cha_host_player_audio_muted_v1',
  playerAudioMuted: false,
  ALLOWED_PLAYER_MSGS: ['hello', 'handshake_req', 'join', 'answer', 'heartbeat', 'bye', 'ping', 'spy_question', 'spy_vote', 'hazard_press'],
  ALLOWED_MC_MSGS: ['mc_auth', 'mc_sync_req', 'mc_cmd'],
  ALLOWED_MC_ACTIONS: ['toggle_qr', 'start_show', 'next_q', 'toggle_pause', 'reveal', 'toggle_mult', 'open_awards', 'close_modals', 'reset_scores'],

  transport: null,
  roomCode: '',
  hostSessionId: '',
  mcToken: '',
  isOpen: false,
  _btnLockUntil: 0,
  _hostCmdLockUntil: 0,
  _lastCmdId: '',
  _resetStep: 0,
  _roundTickId: null,
  // How long the host gets, after a round's own answer window closes, before the system
  // reveals it for them automatically (so phones never sit waiting on a round the host
  // forgot to reveal). Keyed by gameType; falls back to 20s for anything unlisted.
  // In real party play nobody taps the big screen's own choice buttons at all - every
  // player answers on their own phone instead - so this grace is never actually used to
  // "wait for a click"; it only exists as a tiny buffer before the system settles the round
  // from the phones' own answers (see each engine's party:hostAutoReveal listener). Star's
  // reveal animation now always finishes exactly at its own round duration (see StarEngine's
  // startAutoReveal), so a long grace here would just leave "กำลังเฉลย..." hanging on screen
  // with nothing left to wait for.
  HOST_GRACE_SEC: { song: 0, star: 0, millionaire: 0 },
  _heartbeatId: null,
  _presenceId: null,
  showQueue: [],
  showIdx: -1,
  showActive: false,

  init() {
    if (document.getElementById('gsc-party-drawer')) return;
    const saved = (() => { try { return JSON.parse(localStorage.getItem(GSC.PartyScoring.STORAGE_KEY) || '{}'); } catch { return {}; } })();
    this.roomCode = (saved && saved.roomCode) ? saved.roomCode : GSC.PartyTransport.makeRoomCode();
    this.initHostSessionCredentials(false);
    GSC.PartyScoring.init(this.roomCode);

    try {
      this.playerAudioMuted = localStorage.getItem(this.PLAYER_AUDIO_MUTE_KEY) === '1';
    } catch (_) {
      this.playerAudioMuted = false;
    }
    this.injectUI();
    this.bindEvents();
    this.syncPlayerAudioMuteUI();
    this.connectHost(this.roomCode);
    this.restoreSavedState();
    this.renderBoard();
    this.startHostLoops();

    if (GSC.EventBus) {
      GSC.EventBus.on('party:question', (payload) => {
        if (this.showActive) return;
        if (!payload || !Array.isArray(payload.choices) || payload.choices.length < 2) return;
        // Safety net: never silently drop a still-open round's answers when a new one starts.
        // Silent: the host didn't actually answer this one, so no fanfare for it.
        const prevR = GSC.PartyScoring.state.currentRound;
        if (prevR && (prevR.status === 'open' || prevR.status === 'paused')) this.revealLiveQuestion(null, true);
        this.launchLiveQuestion(payload);
      });
      GSC.EventBus.on('party:reveal', (payload) => {
        if (this.showActive) return;
        const r = GSC.PartyScoring.state.currentRound;
        if (r && r.status !== 'revealed') this.revealLiveQuestion(payload ? payload.correctIdx : null);
      });
      // Games with a graduated live reveal (currently: Star's tile/zoom steps) report each
      // step here so phones can show "answer right now for X points" ticking down live, and
      // so PartyScoring can snapshot what each player's answer was actually worth.
      GSC.EventBus.on('party:progress', (payload) => {
        if (this.showActive || !payload) return;
        const r = GSC.PartyScoring.state.currentRound;
        if (!r || r.status !== 'open' || r.gameType !== payload.gameType) return;
        const pts = GSC.PartyScoring.recordRevealProgress(payload.points, payload);
        if (pts === null) return;
        if (this.transport) {
          this.transport.broadcast({
            type: 'round_progress',
            roomCode: this.roomCode,
            hostSessionId: this.hostSessionId,
            roundId: r.id,
            points: pts,
            // 0 (just started, most obscured) to 1 (fully clear) - lets a phone showing the
            // same photo (see round.imgUrl) blur/sharpen it in step with the host's own
            // tile/zoom/pixel reveal, whichever mode the host is using.
            revealPct: (typeof payload.revealPct === 'number') ? Math.max(0, Math.min(1, payload.revealPct)) : undefined,
            // Raw per-mode data (see round.revealMode) so the phone can mirror the exact
            // visual instead of approximating from revealPct alone: which tile indices are
            // open (tiles mode), or which of the 5 zoom/pixel steps is current.
            openedTiles: Array.isArray(payload.openedTiles) ? payload.openedTiles : undefined,
            revealStep: (typeof payload.revealStep === 'number') ? payload.revealStep : undefined,
            zoomOrigin: payload.zoomOrigin || undefined,
            listenRound: (payload.listenRound === 1 || payload.listenRound === 2) ? payload.listenRound : undefined
          });
        }
      });
      // Safety net: if the host backs out of a live-question game (Star/Millionaire/Song)
      // without answering on the main screen, the phones would otherwise sit locked on an
      // unrevealed round forever. Reveal whatever is still open the moment the scene changes.
      // Silent: this is the host walking away, not a real answer reveal, so no sound/VFX.
      GSC.EventBus.on('party:songAudio', (payload) => {
        if (this.showActive || !payload) return;
        this._lastSongAudio = { ...payload, at: Date.now() };
        if (!this.transport) return;
        if (this.playerAudioMuted) {
          this.transport.broadcast({
            type: 'player_audio_policy',
            roomCode: this.roomCode,
            hostSessionId: this.hostSessionId,
            muted: true
          });
          return;
        }
        this.transport.broadcast({
          type: 'song_audio',
          roomCode: this.roomCode,
          hostSessionId: this.hostSessionId,
          ...payload
        });
      });
      GSC.EventBus.on('party:songAudioStop', () => {
        this._lastSongAudio = null;
        if (this.transport) {
          this.transport.broadcast({
            type: 'song_audio_stop',
            roomCode: this.roomCode,
            hostSessionId: this.hostSessionId
          });
        }
      });
      GSC.EventBus.on('scene:change', (ev) => {
        if (this.showActive) return;
        const r = GSC.PartyScoring.state.currentRound;
        if (r && (r.status === 'open' || r.status === 'paused')) this.revealLiveQuestion(null, true);
        if (!ev || ev.to !== 'song') {
          this._lastSongAudio = null;
          if (this.transport) {
            this.transport.broadcast({ type: 'song_audio_stop', roomCode: this.roomCode, hostSessionId: this.hostSessionId });
          }
        }
      });
    }
  },

  initHostSessionCredentials(forceRotate = false) {
    try {
      if (!forceRotate) {
        const raw = sessionStorage.getItem(this.SESSION_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.hostSessionId && parsed.mcToken) {
            this.hostSessionId = parsed.hostSessionId;
            this.mcToken = parsed.mcToken;
            return;
          }
        }
      }
    } catch (_) {}
    this.hostSessionId = `hs_${Date.now().toString(36)}_${GSC.PartyTransport.makeToken(10)}`;
    this.mcToken = `mc_${GSC.PartyTransport.makeToken(24)}`;
    try {
      sessionStorage.setItem(this.SESSION_STORAGE_KEY, JSON.stringify({
        hostSessionId: this.hostSessionId,
        mcToken: this.mcToken
      }));
    } catch (_) {}
  },

  constantTimeEquals(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  },

  saveShowState() {
    try {
      localStorage.setItem(this.SHOW_STORAGE_KEY, JSON.stringify({
        showActive: !!this.showActive,
        showIdx: Number(this.showIdx),
        showQueue: Array.isArray(this.showQueue) ? this.showQueue : []
      }));
    } catch (err) {
      console.warn('[PartyHostOverlay] Failed to save show state:', err);
    }
  },

  restoreSavedState() {
    const S = GSC.PartyScoring;
    // Sync multiplier button visual state
    const multBtn = document.getElementById('gpd-btn-mult');
    if (multBtn) {
      const on = !!S.state.finalMultiplier;
      multBtn.classList.toggle('active-mult', on);
      multBtn.textContent = on ? '⚡ คูณ x1.5 (เปิดอยู่)' : '⚡ รอบชิง x1.5';
    }

    // Restore saved 15-question party show queue/index
    try {
      const raw = localStorage.getItem(this.SHOW_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.showQueue) && parsed.showQueue.length > 0) {
          this.showQueue = parsed.showQueue;
          this.showIdx = Math.max(-1, Math.min(this.showQueue.length - 1, Number(parsed.showIdx)));
          this.showActive = !!parsed.showActive && this.showIdx >= 0;
        }
      }
    } catch (err) {
      console.warn('[PartyHostOverlay] Failed to restore show state:', err);
    }

    const r = S.state.currentRound;
    if (this.showActive && this.showIdx >= 0 && this.showQueue[this.showIdx]) {
      this.renderRestoredShowQuestion(this.showQueue[this.showIdx], r);
    } else if (r && r.status === 'open') {
      const remain = r.endAt - Date.now();
      if (remain > 0) this.startRoundTicker();
      else this.revealLiveQuestion();
    }
  },

  renderRestoredShowQuestion(q, r) {
    const total = this.showQueue.length;
    document.getElementById('gsc-show-modal')?.classList.add('open');
    document.getElementById('gpm-show-step').textContent = `ข้อ ${this.showIdx + 1} / ${total}`;
    document.getElementById('gpm-show-phase').textContent = q.phase || '';
    document.getElementById('gpm-show-prompt').textContent = q.prompt || '';
    document.getElementById('gpm-show-fact').classList.add('hidden');

    const media = document.getElementById('gpm-show-media');
    media.innerHTML = '';
    if (q.image) {
      media.classList.remove('hidden');
      const img = document.createElement('img');
      img.src = q.image;
      img.alt = '';
      media.appendChild(img);
    } else {
      media.classList.add('hidden');
    }

    this.renderShowChoicesDOM(q.choices || []);
    this.updateShowCounter();

    if (!r) return;
    if (r.status === 'revealed') {
      const summary = r._revealSummary;
      if (summary) this.applyRevealToShowUI(summary, q);
    } else if (r.status === 'paused') {
      const remain = Math.max(0, r.endAt - (r.pausedAt || Date.now()));
      const sec = Math.ceil(remain / 1000);
      const pct = Math.max(0, Math.min(100, (remain / r.durationMs) * 100));
      document.getElementById('gpm-show-timer').textContent = `⏱ ${sec} วิ (หยุด)`;
      document.getElementById('gpm-show-timer-fill').style.width = `${pct}%`;
      document.getElementById('gpd-btn-pause').textContent = '▶ เดินเวลาต่อ';
      document.getElementById('gpm-show-pause').textContent = '▶ เดินเวลาต่อ';
    } else if (r.status === 'open') {
      const remain = r.endAt - Date.now();
      if (remain > 0) this.startRoundTicker();
      else this.revealLiveQuestion();
    }
  },

  startHostLoops() {
    if (this._heartbeatId) clearInterval(this._heartbeatId);
    if (this._presenceId) clearInterval(this._presenceId);

    this._heartbeatId = setInterval(() => {
      if (!this.transport) return;
      const r = GSC.PartyScoring.state.currentRound;
      this.transport.broadcast({
        type: 'host_heartbeat',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        serverNow: Date.now(),
        roundStatus: r ? r.status : 'idle'
      });
    }, 2500);

    this._presenceId = setInterval(() => {
      const changed = GSC.PartyScoring.pruneOfflinePlayers();
      if (changed) {
        this.renderBoard();
        this.pushMcSync();
      }
    }, 3000);

    if (!this._unloadBound) {
      this._unloadBound = true;
      const notifyClosed = () => {
        if (this.transport) {
          this.transport.broadcast({
            type: 'host_closed',
            roomCode: this.roomCode,
            hostSessionId: this.hostSessionId,
            message: 'พิธีกรปิดห้องแล้ว กรุณารอพิธีกรเปิดห้องใหม่'
          });
        }
      };
      window.addEventListener('beforeunload', notifyClosed);
      window.addEventListener('pagehide', notifyClosed);
    }
  },

  guardClick() {
    const now = Date.now();
    if (now < this._btnLockUntil) return false;
    this._btnLockUntil = now + 650;
    return true;
  },

  getJoinUrl(page = 'player.html') {
    // An explicitly saved GitHub Pages URL always wins. This supports APK users who
    // intentionally want guests to join from any network, not only the host's LAN.
    const settings = (GSC.App && GSC.App.settings) || (GSC.SettingsStore && GSC.SettingsStore.load()) || {};
    const configuredBase = String(settings.partyWebBase || '').trim().replace(/\/$/, '');
    if (configuredBase) {
      let baseUrl;
      try { baseUrl = new URL(configuredBase); } catch (_) { return ''; }
      if (!['https:', 'http:'].includes(baseUrl.protocol) || !baseUrl.hostname) return '';
      const dir = `${baseUrl.origin}${baseUrl.pathname.replace(/\/$/, '')}/`;
      if (page === 'mc.html') {
        return `${dir}mc.html#room=${encodeURIComponent(this.roomCode)}&token=${encodeURIComponent(this.mcToken)}`;
      }
      return `${dir}${page}?room=${encodeURIComponent(this.roomCode)}`;
    }

    // Without a configured public URL, Android guests use the companion HTTP server
    // served by the APK over the same Wi-Fi; browser hosts use the current site folder.
    if (page === 'player.html' && GSC.NativeBridge && GSC.NativeBridge.isAndroid()) {
      return GSC.NativeBridge.getPartyJoinUrl(this.roomCode);
    }
    const base = window.location.href.split('?')[0].split('#')[0];
    const dir = base.endsWith('/') ? base : base.slice(0, base.lastIndexOf('/') + 1);
    if (page === 'mc.html') {
      return `${dir}mc.html#room=${encodeURIComponent(this.roomCode)}&token=${encodeURIComponent(this.mcToken)}`;
    }
    return `${dir}${page}?room=${encodeURIComponent(this.roomCode)}`;
  },

  connectHost(code) {
    if (this.transport) this.transport.destroy();
    this.roomCode = code;
    GSC.PartyScoring.state.roomCode = code;
    GSC.PartyScoring.save();
    this.refreshQrVisuals();

    this.transport = GSC.PartyTransport.createHost(code, {
      onStatus: (status, detail) => {
        const el = document.getElementById('gpd-status-pill');
        if (el) {
          el.textContent = detail || status;
          el.style.color = status === 'online' ? '#80ff9f' : '#ffd43b';
        }
      },
      onRoomConflict: () => {
        const nextCode = GSC.PartyTransport.makeRoomCode();
        this.connectHost(nextCode);
      },
      onDisconnect: (pid) => {
        GSC.PartyScoring.markOffline(pid);
        this.renderBoard();
        if (GSC.SpyEngine && GSC.SpyEngine.onlineInviteActive) GSC.SpyEngine.updateOnlineLobbyUI();
      },
      onMessage: (msg, reply) => this.handleMessage(msg, reply)
    });
  },

  buildHandshakePayload() {
    const S = GSC.PartyScoring;
    const r = S.state.currentRound;
    return {
      type: 'host_ready',
      roomCode: this.roomCode,
      hostSessionId: this.hostSessionId,
      serverNow: Date.now(),
      rankingMode: S.state.rankingMode,
      finalMultiplier: S.state.finalMultiplier,
      playerAudioMuted: !!this.playerAudioMuted,
      roundStatus: r ? r.status : 'idle'
    };
  },

  handleMessage(msg, reply) {
    if (!msg || typeof msg.type !== 'string') return;
    const S = GSC.PartyScoring;

    // 1. MC Controller Role Messages — strictly require valid per-session mcToken!
    if (this.ALLOWED_MC_MSGS.includes(msg.type)) {
      if (!this.constantTimeEquals(msg.token, this.mcToken)) {
        console.warn('[PartyHostOverlay] Rejected unauthorized MC message:', msg.type);
        reply({
          type: 'mc_error',
          reason: 'unauthorized',
          message: 'ไม่มีสิทธิ์ควบคุม: กรุณาเปิดจากปุ่ม "เปิดจอพิธีกรแยก" บนจอหลัก'
        });
        return;
      }

      if (msg.type === 'mc_auth' || msg.type === 'mc_sync_req') {
        reply(this.buildHandshakePayload());
        this.pushMcSync(reply);
        return;
      }

      if (msg.type === 'mc_cmd') {
        const action = String(msg.action || '');
        if (!this.ALLOWED_MC_ACTIONS.includes(action)) {
          console.warn('[PartyHostOverlay] Rejected unknown mc_cmd action:', action);
          return;
        }
        if (msg.cmdId && msg.cmdId === this._lastCmdId) return;
        const now = Date.now();
        if (now < this._hostCmdLockUntil) return;
        this._hostCmdLockUntil = now + 450;
        if (msg.cmdId) this._lastCmdId = msg.cmdId;

        switch (action) {
          case 'toggle_qr': this.toggleQrModal(); break;
          case 'start_show': this.startPartyShow(); break;
          case 'next_q': this.nextShowQuestion(); break;
          case 'toggle_pause': this.togglePauseRound(); break;
          case 'reveal': this.revealLiveQuestion(); break;
          case 'toggle_mult': this.toggleFinalMultiplier(); break;
          case 'open_awards': this.openAwardsModal(); break;
          case 'close_modals': this.closeAllModals(); break;
          case 'reset_scores': this.confirmResetScores(); break;
        }
        this.pushMcSync(reply);
      }
      return;
    }

    // 2. Player Role Messages — strictly allowlisted!
    if (!this.ALLOWED_PLAYER_MSGS.includes(msg.type)) {
      console.warn('[PartyHostOverlay] Rejected disallowed message type:', msg.type);
      return;
    }

    if (msg.roomCode && String(msg.roomCode).toUpperCase() !== this.roomCode) {
      reply({ type: 'room_closed', reason: 'room_mismatch', message: 'รหัสห้องไม่ตรงกับห้องปัจจุบัน' });
      return;
    }

    if (msg.type === 'hello' || msg.type === 'handshake_req' || msg.type === 'ping') {
      if (msg.playerId && S.isValidPlayerId(msg.playerId)) {
        S.touchPlayer(msg.playerId);
      }
      reply(this.buildHandshakePayload());
      return;
    }

    if (msg.type === 'heartbeat') {
      if (msg.playerId && S.isValidPlayerId(msg.playerId)) {
        const known = S.touchPlayer(msg.playerId);
        reply({
          ...this.buildHandshakePayload(),
          knownPlayer: known
        });
      }
      return;
    }

    if (msg.type === 'bye') {
      if (msg.playerId && S.isValidPlayerId(msg.playerId)) {
        S.markOffline(msg.playerId);
        if (GSC.SpyEngine && GSC.SpyEngine.onlineInviteActive) GSC.SpyEngine.updateOnlineLobbyUI();
        if (GSC.HazardEngine && GSC.HazardEngine.isActive) { GSC.HazardEngine.syncOnlineRoster(); GSC.HazardEngine.updateStatus(); GSC.HazardEngine.broadcastOnlineState(); }
        this.renderBoard();
        this.pushMcSync();
      }
      return;
    }

    if (msg.type === 'join') {
      if (!S.isValidPlayerId(msg.playerId)) {
        reply({ type: 'join_rejected', reason: 'invalid_player_id', message: 'รหัสผู้เล่นไม่ถูกต้อง กรุณารีเฟรชหน้าเว็บ' });
        return;
      }
      const cleanName = S.sanitizeName(msg.name, '');
      if (!cleanName) {
        reply({ type: 'join_rejected', reason: 'empty_name', message: 'กรุณากรอกชื่อเล่นก่อนเข้าห้อง' });
        return;
      }
      const spyEngine = GSC.SpyEngine;
      if (spyEngine && spyEngine.onlineInviteActive && !spyEngine.canAcceptOnlineJoin(msg.playerId)) {
        reply({
          type: 'join_rejected',
          reason: 'spy_room_full',
          message: spyEngine.getOnlineJoinRejectMessage()
        });
        return;
      }

      const player = S.registerPlayer({
        playerId: msg.playerId,
        name: cleanName,
        avatar: msg.avatar,
        table: msg.table
      });
      if (!player) return;

      const hazEngine = GSC.HazardEngine;
      if (spyEngine && spyEngine.onlineInviteActive) spyEngine.registerOnlinePlayer(player);
      else if (spyEngine && GSC.SceneManager && GSC.SceneManager.current === 'spy' && typeof spyEngine.syncConnectedRoomLobby === 'function') {
        spyEngine.syncConnectedRoomLobby();
      }
      if (hazEngine && hazEngine.isActive) hazEngine.registerOnlinePlayer(player);
      const board = S.getLeaderboard();
      const rank = board.findIndex(x => x.id === player.id) + 1;
      const r = S.state.currentRound;
      const spySnapshot = (spyEngine && spyEngine.onlineInviteActive) ? spyEngine.getOnlineJoinSnapshot(player.id) : null;
      const hazardSnapshot = (hazEngine && hazEngine.isActive) ? hazEngine.getOnlinePublicState() : null;
      const activeSongAudio = (!this.playerAudioMuted && r && r.gameType === 'song' && r.status === 'open' && this._lastSongAudio && this._lastSongAudio.roundId === r.id)
        ? this._lastSongAudio
        : null;
      reply({
        type: 'joined',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        player,
        rank: rank || board.length,
        totalPlayers: board.length,
        playerAudioMuted: !!this.playerAudioMuted,
        activeRound: (r && (r.status === 'open' || r.status === 'paused')) ? this.publicRoundPayload(r, player.id) : null,
        spySnapshot,
        hazardSnapshot,
        songAudio: activeSongAudio
      });
      if (spySnapshot && spyEngine) spyEngine.broadcastOnlineState();
      if (hazardSnapshot && hazEngine) hazEngine.broadcastOnlineState();
      this.renderBoard();
      this.pushMcSync();
      return;
    }

    if (msg.type === 'spy_question') {
      if (GSC.SpyEngine && typeof GSC.SpyEngine.handleOnlineQuestion === 'function') {
        GSC.SpyEngine.handleOnlineQuestion(msg, reply);
      } else reply({ type: 'spy_action_ack', action: 'question', accepted: false, message: 'เกมสปายยังไม่พร้อม' });
      return;
    }

    if (msg.type === 'spy_vote') {
      if (GSC.SpyEngine && typeof GSC.SpyEngine.handleOnlineVote === 'function') {
        GSC.SpyEngine.handleOnlineVote(msg, reply);
      } else reply({ type: 'spy_action_ack', action: 'vote', accepted: false, message: 'เกมสปายยังไม่พร้อม' });
      return;
    }

    if (msg.type === 'hazard_press') {
      if (GSC.HazardEngine && typeof GSC.HazardEngine.handleOnlinePress === 'function') {
        GSC.HazardEngine.handleOnlinePress(msg, reply);
      } else reply({ type: 'hazard_action_ack', accepted: false, message: 'เกมวัดดวงงับยังไม่พร้อม' });
      return;
    }

    if (msg.type === 'answer') {
      if (!S.isValidPlayerId(msg.playerId)) {
        reply({ type: 'answer_ack', accepted: false, reason: 'invalid_player' });
        return;
      }
      const res = S.submitAnswer(msg.playerId, msg.roundId, msg.choiceIdx);
      reply({
        type: 'answer_ack',
        hostSessionId: this.hostSessionId,
        roundId: msg.roundId,
        ...res
      });
      if (res.accepted && !res.duplicate) {
        this.renderBoard();
        this.updateShowCounter();
        this.pushMcSync();
      }
    }
  },

  publicRoundPayload(r, playerId = null) {
    const now = Date.now();
    const remainMs = r.status === 'paused'
      ? Math.max(0, r.endAt - (r.pausedAt || now))
      : Math.max(0, r.endAt - now);
    return {
      id: r.id,
      hostSessionId: this.hostSessionId,
      gameType: r.gameType,
      category: r.category,
      title: r.title,
      prompt: r.prompt,
      choices: r.choices,
      imgUrl: r.imgUrl || null,
      revealMode: r.revealMode || null,
      zoomOrigin: r.zoomOrigin || null,
      listenRound: r.listenRound || null,
      // Snapshot the live reveal state so phones joining mid-question render the same
      // tile/mosaic/zoom frame the host is currently showing.
      revealState: r.revealState ? {
        points: r.revealState.points,
        listenRound: r.revealState.listenRound || null,
        zoomOrigin: r.revealState.zoomOrigin || null,
        revealPct: r.revealState.revealPct,
        openedTiles: Array.isArray(r.revealState.openedTiles) ? [...r.revealState.openedTiles] : [],
        revealStep: r.revealState.revealStep
      } : null,
      isPreview: !!r.isPreview,
      durationMs: r.durationMs,
      remainingMs: remainMs,
      status: r.status,
      multiplier: r.multiplier,
      alreadyChoice: (playerId && r.answers[playerId]) ? r.answers[playerId].choiceIdx : -1,
      // Millionaire only: every playerId who is out of the current climb (wrong or missing
      // answer on some past question) - sent as a full list rather than a single per-player
      // flag because this same payload goes out as ONE broadcast to every phone at once (see
      // launchLiveQuestion), not as individual messages, so each phone checks whether its own
      // id is in here. Covers both a fresh round_start and a rejoining phone's activeRound.
      eliminatedIds: undefined
    };
  },

  pushMcSync(directReply = null) {
    const S = GSC.PartyScoring;
    const r = S.state.currentRound;
    const payload = {
      type: 'mc_state',
      roomCode: this.roomCode,
      hostSessionId: this.hostSessionId,
      playerCount: Object.keys(S.state.players).length,
      answeredCount: r ? Object.keys(r.answers).length : 0,
      roundStatus: r ? r.status : 'idle',
      roundTitle: r ? r.title : 'พร้อมเริ่มเกม',
      showActive: this.showActive,
      showStep: this.showIdx + 1,
      showTotal: this.showQueue.length,
      finalMultiplier: S.state.finalMultiplier,
      rankingMode: S.state.rankingMode,
      leaderboard: S.getLeaderboard().slice(0, 10),
      tableLeaderboard: S.getTableLeaderboard().slice(0, 10)
    };
    if (directReply) directReply(payload);
    else if (this.transport) this.transport.broadcast(payload);
  },

  injectUI() {
    const host = document.createElement('div');
    host.id = 'gsc-party-root';
    host.innerHTML = `
      <!-- Live-round countdown: visible on the HOST's own screen (not just the phones) for
           Song/Star/Millionaire. Outside the 15-question Show (which has its own fullscreen
           timer), nothing ever showed the host a visible countdown, so the auto-reveal at
           time's up looked like nothing was happening until it suddenly did. Styled as a
           game-show countdown clock (ring + big digit, glowing and pulsing as it runs out)
           rather than a plain progress bar. -->
      <style>
        @keyframes gscLiveTimerPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.1); }
        }
        .gsc-live-timer-ring-wrap.gsc-urgent {
          animation: gscLiveTimerPulse 0.5s ease-in-out infinite;
        }
        .gsc-live-timer-ring-wrap.gsc-urgent #gsc-live-timer-num {
          color: #ffe2ea !important;
        }
      </style>
      <div class="gsc-live-timer hidden" id="gsc-live-timer" style="position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:9000;pointer-events:none;display:flex;flex-direction:column;align-items:center;">
        <div class="gsc-live-timer-ring-wrap" id="gsc-live-timer-ring-wrap" style="position:relative;width:104px;height:104px;filter:drop-shadow(0 6px 20px rgba(0,0,0,0.5));">
          <svg viewBox="0 0 100 100" style="width:100%;height:100%;transform:rotate(-90deg);">
            <circle cx="50" cy="50" r="44" fill="rgba(10,4,28,0.78)" stroke="rgba(255,255,255,0.14)" stroke-width="7"></circle>
            <circle id="gsc-live-timer-ring" cx="50" cy="50" r="44" fill="none" stroke="#38e8ff" stroke-width="7" stroke-linecap="round" stroke-dasharray="276.46" stroke-dashoffset="0" style="transition:stroke-dashoffset 0.15s linear, stroke 0.25s ease;"></circle>
          </svg>
          <div id="gsc-live-timer-num" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:2.15rem;color:#fff69e;text-shadow:0 2px 8px rgba(0,0,0,0.55);transition:color 0.25s ease;">--</div>
        </div>
        <div id="gsc-live-timer-label" style="margin-top:3px;text-align:center;font-weight:900;font-size:0.74rem;letter-spacing:0.03em;color:#fff69e;background:rgba(20,8,50,0.82);padding:3px 15px;border-radius:999px;border:1px solid rgba(255,255,255,0.2);">⏱ เวลานับถอยหลัง</div>
      </div>

      <button class="gsc-party-fab" id="gsc-party-fab" type="button" title="เปิดแถบคะแนนงานเลี้ยงและคิวอาร์โค้ด (ลากย้ายซ้าย-ขวาได้)">
        <img class="gsc-party-fab-avi" src="images/avatars/mascot_green.webp" alt="ปาร์ตี้ QR" draggable="false" />
        <span class="gsc-party-fab-count" id="gsc-party-fab-count">0</span>
      </button>

      <aside class="gsc-party-drawer" id="gsc-party-drawer" aria-label="กระดานคะแนนงานเลี้ยง">
        <div class="gpd-head">
          <div class="gpd-title">🏆 ปาร์ตี้สด &amp; พิธีกร</div>
          <button class="gpd-close" id="gpd-close-btn" type="button" aria-label="พับเก็บแถบคะแนน">✕</button>
        </div>

        <div class="gpd-qr-strip">
          <div class="gpd-qr-mini" id="gpd-qr-mini" title="คลิกเพื่อขยายเต็มจอให้ทุกโต๊ะสแกน"></div>
          <div class="gpd-room-meta">
            <div style="font-size:0.72rem;color:#c4b5fd;">รหัสห้องเข้าเกม</div>
            <div class="gpd-room-code" id="gpd-room-code">----</div>
            <div class="gpd-status-pill" id="gpd-status-pill">กำลังเปิดห้อง...</div>
          </div>
        </div>

        <div class="gpd-stat-row">
          <div class="gpd-stat-chip" id="gpd-player-count">ผู้เล่น 0 คน</div>
          <div class="gpd-stat-chip" id="gpd-answer-count">ตอบแล้ว 0/0</div>
        </div>

        <div class="gpd-tabs">
          <button class="gpd-tab active" id="gpd-tab-ind" type="button">👤 แข่งเดี่ยว</button>
          <button class="gpd-tab" id="gpd-tab-tbl" type="button">🪑 แข่งตามโต๊ะ</button>
        </div>

        <div class="gpd-board" id="gpd-board"></div>

        <div class="gpd-controls">
          <button class="gpd-btn gold" id="gpd-btn-show" type="button">🎬 เริ่มแข่งงานเลี้ยง 15 ข้อ</button>
          <button class="gpd-btn" id="gpd-btn-show-preview" type="button">🧪 ทดลองงานเลี้ยง 1 ข้อ (ไม่เก็บคะแนน)</button>
          <button class="gpd-btn blue" id="gpd-btn-player-mute" type="button">🔊 เสียงเครื่องผู้เล่น: เปิดอยู่</button>
          <div class="gpd-btn-grid">
            <button class="gpd-btn blue" id="gpd-btn-qr" type="button">📱 เปิด QR ใหญ่</button>
            <button class="gpd-btn green" id="gpd-btn-reveal" type="button">✨ เฉลยข้อนี้</button>
            <button class="gpd-btn" id="gpd-btn-pause" type="button">⏸ หยุดเวลา</button>
            <button class="gpd-btn pink" id="gpd-btn-mult" type="button">⚡ รอบชิง x1.5</button>
          </div>
          <div class="gpd-btn-grid">
            <button class="gpd-btn gold" id="gpd-btn-awards" type="button">🏅 ประกาศรางวัล</button>
            <button class="gpd-btn danger" id="gpd-btn-reset" type="button">↺ เริ่มงานใหม่</button>
          </div>
          <div class="gpd-btn-grid">
            <button class="gpd-btn" id="gpd-btn-mc-link" type="button" style="font-size:0.72rem;">🎙️ เปิดจอพิธีกรแยก</button>
            <button class="gpd-btn" id="gpd-btn-test-player" type="button" style="font-size:0.72rem;">📲 เปิดจอมือถือจำลอง</button>
          </div>
        </div>
      </aside>

      <!-- Giant QR Modal -->
      <div class="gsc-party-modal" id="gsc-qr-modal">
        <div class="gpm-card">
          <div style="font-size:1.4rem;font-weight:900;color:#fff69e;">📱 สแกนคิวอาร์โค้ดเพื่อเข้าร่วมแข่งขัน!</div>
          <div class="gpm-qr-big" id="gpm-qr-big"></div>
          <div style="font-size:0.95rem;color:#e2d8ff;">รหัสห้องเข้าเกม</div>
          <div class="gpm-room-giant" id="gpm-room-giant">----</div>
          <div class="gpm-url-box" id="gpm-url-box"></div>
          <div style="font-weight:800;color:#80ff9f;" id="gpm-qr-joined-count">เข้าห้องแล้ว 0 คน</div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button class="gpd-btn gold" id="gpm-qr-start-show" type="button" style="padding:11px 22px;font-size:0.95rem;">🎬 เริ่มแข่งงานเลี้ยง 15 ข้อ</button>
            <button class="gpd-btn" id="gpm-qr-close" type="button" style="padding:11px 22px;font-size:0.95rem;">ปิดหน้าต่าง</button>
          </div>
        </div>
      </div>

      <!-- 15-Question Party Show Modal -->
      <div class="gsc-party-modal" id="gsc-show-modal">
        <div class="gpm-card gpm-show-card">
          <div class="gpm-show-top">
            <span class="gpm-show-badge" id="gpm-show-step">ข้อ 1 / 15</span>
            <span class="gpm-show-badge" id="gpm-show-phase">ช่วงที่ 1: ทายคำ</span>
            <span class="gpm-show-badge" id="gpm-show-answered" style="background:rgba(22,214,84,0.25);border-color:#80ff9f;color:#80ff9f;">ตอบแล้ว 0 / 0 คน</span>
            <span class="gpm-show-badge" id="gpm-show-timer" style="min-width:86px;">⏱ 20 วิ</span>
          </div>
          <div class="gpm-timer-track"><div class="gpm-timer-fill" id="gpm-show-timer-fill"></div></div>
          <div class="gpm-show-media hidden" id="gpm-show-media"></div>
          <div class="gpm-show-prompt" id="gpm-show-prompt">กำลังเตรียมคำถาม...</div>
          <div class="gpm-choices" id="gpm-show-choices"></div>
          <div id="gpm-show-fact" class="hidden" style="padding:10px 14px;border-radius:14px;background:rgba(255,212,59,0.16);border:1.5px solid #ffd43b;color:#fff69e;font-weight:700;"></div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:4px;">
            <button class="gpd-btn" id="gpm-show-pause" type="button" style="padding:10px 16px;font-size:0.9rem;">⏸ หยุดเวลา</button>
            <button class="gpd-btn green" id="gpm-show-reveal" type="button" style="padding:10px 18px;font-size:0.9rem;">✨ เฉลยคำตอบ</button>
            <button class="gpd-btn gold" id="gpm-show-next" type="button" style="padding:10px 20px;font-size:0.9rem;">▶ ข้อถัดไป</button>
            <button class="gpd-btn danger" id="gpm-show-exit" type="button" style="padding:10px 16px;font-size:0.9rem;">ออกจากโหมดแข่ง</button>
          </div>
        </div>
      </div>

      <!-- Awards Podium Modal -->
      <div class="gsc-party-modal" id="gsc-awards-modal">
        <div class="gpm-card">
          <div style="font-size:1.6rem;font-weight:900;color:#fff69e;">🏆 ประกาศผลผู้ชนะงานเลี้ยงคืนนี้!</div>
          <div id="gpm-awards-tie" class="hidden" style="padding:8px 12px;border-radius:12px;background:rgba(232,25,72,0.28);border:1.5px solid #ff859d;color:#fff69e;font-weight:800;">
            ⚡ คะแนนอันดับ 1 เท่ากันเป๊ะ! กดปุ่มเปิดคำถามตัดสินหน้าเวทีได้เลย
          </div>
          <div class="gpm-podium-grid" id="gpm-podium-grid"></div>
          <div class="gpm-awards-special" id="gpm-awards-special"></div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:6px;">
            <button class="gpd-btn pink hidden" id="gpm-tiebreak-btn" type="button" style="padding:10px 18px;font-size:0.92rem;">⚡ เปิดคำถามตัดสินอันดับ 1</button>
            <button class="gpd-btn gold" id="gpm-awards-close" type="button" style="padding:10px 22px;font-size:0.92rem;">ปิดหน้าประกาศรางวัล</button>
          </div>
        </div>
      </div>

      <!-- 2-Step Reset Confirmation Modal -->
      <div class="gsc-party-modal" id="gsc-reset-modal">
        <div class="gpm-card" style="max-width:460px;">
          <div style="font-size:1.25rem;font-weight:900;color:#ff859d;">⚠️ ยืนยันการล้างคะแนนเริ่มรอบใหม่</div>
          <div id="gpm-reset-msg" style="font-size:0.92rem;color:#e2d8ff;line-height:1.5;">
            เลือกว่าต้องการล้างเฉพาะคะแนน (เก็บรายชื่อผู้เล่นไว้) หรือล้างทั้งหมดเพื่อเริ่มงานใหม่
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button class="gpd-btn gold" id="gpm-reset-scores-btn" type="button" style="padding:11px;">↺ ล้างเฉพาะคะแนน (เก็บผู้เล่นเดิมไว้)</button>
            <button class="gpd-btn danger" id="gpm-reset-all-btn" type="button" style="padding:11px;">🗑 ล้างทั้งรายชื่อและคะแนน เริ่มห้องใหม่</button>
            <button class="gpd-btn" id="gpm-reset-cancel-btn" type="button" style="padding:10px;">ยกเลิก</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(host);
  },

  bindEvents() {
    const drawer = document.getElementById('gsc-party-drawer');
    const fab = document.getElementById('gsc-party-fab');
    const setOpen = (v) => {
      this.isOpen = !!v;
      drawer.classList.toggle('open', this.isOpen);
      fab.classList.toggle('is-open', this.isOpen);
    };
    (() => {
      let dragging = false, moved = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
      const savedSide = localStorage.getItem('gsc_party_fab_side_v1') || 'right';
      const savedTop = parseFloat(localStorage.getItem('gsc_party_fab_top_v1'));
      const applySnap = (side, topPx) => {
        const h = fab.offsetHeight || 52;
        const clampedTop = Number.isFinite(topPx) ? Math.max(66, Math.min(window.innerHeight - h - 78, topPx)) : Math.round(window.innerHeight * 0.5 - h / 2);
        fab.style.top = clampedTop + 'px';
        fab.style.transform = 'none';
        if (side === 'left') { fab.style.left = '8px'; fab.style.right = 'auto'; }
        else { fab.style.right = '8px'; fab.style.left = 'auto'; }
        fab.dataset.side = side;
      };
      applySnap(savedSide, savedTop);
      window.addEventListener('resize', () => applySnap(fab.dataset.side || 'right', parseFloat(fab.style.top)));
      const onDown = (e) => {
        dragging = true; moved = false;
        const pt = e.touches ? e.touches[0] : e;
        startX = pt.clientX; startY = pt.clientY;
        const rect = fab.getBoundingClientRect();
        origLeft = rect.left; origTop = rect.top;
        fab.classList.add('is-dragging');
      };
      const onMove = (e) => {
        if (!dragging) return;
        const pt = e.touches ? e.touches[0] : e;
        const dx = pt.clientX - startX, dy = pt.clientY - startY;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
        if (!moved) return;
        if (e.cancelable) e.preventDefault();
        const w = fab.offsetWidth || 52, h = fab.offsetHeight || 52;
        const nx = Math.max(6, Math.min(window.innerWidth - w - 6, origLeft + dx));
        const ny = Math.max(62, Math.min(window.innerHeight - h - 74, origTop + dy));
        fab.style.left = nx + 'px'; fab.style.right = 'auto'; fab.style.top = ny + 'px'; fab.style.transform = 'none';
      };
      const onUp = () => {
        if (!dragging) return;
        dragging = false; fab.classList.remove('is-dragging');
        if (moved) {
          const rect = fab.getBoundingClientRect();
          const side = (rect.left + rect.width / 2) < (window.innerWidth / 2) ? 'left' : 'right';
          applySnap(side, rect.top);
          try { localStorage.setItem('gsc_party_fab_side_v1', side); localStorage.setItem('gsc_party_fab_top_v1', String(Math.round(rect.top))); } catch (_) {}
        }
      };
      fab.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      fab.onclick = (e) => { if (moved) { e.preventDefault(); moved = false; return; } setOpen(true); };
    })();
    document.getElementById('gpd-close-btn').onclick = () => setOpen(false);
    document.getElementById('gpd-qr-mini').onclick = () => this.toggleQrModal(true);
    document.getElementById('gpd-btn-qr').onclick = () => this.toggleQrModal(true);
    document.getElementById('gpm-qr-close').onclick = () => this.toggleQrModal(false);
    document.getElementById('gpm-qr-start-show').onclick = () => { this.toggleQrModal(false); this.startPartyShow(); };

    document.getElementById('gpd-tab-ind').onclick = () => {
      GSC.PartyScoring.state.rankingMode = 'individual';
      GSC.PartyScoring.save();
      this.renderBoard();
      this.pushMcSync();
    };
    document.getElementById('gpd-tab-tbl').onclick = () => {
      GSC.PartyScoring.state.rankingMode = 'table';
      GSC.PartyScoring.save();
      this.renderBoard();
      this.pushMcSync();
    };

    document.getElementById('gpd-btn-show').onclick = () => { if (this.guardClick()) this.startPartyShow(); };
    document.getElementById('gpd-btn-show-preview').onclick = () => { if (this.guardClick()) this.startPartyShowPreview(); };
    const pmBtn = document.getElementById('gpd-btn-player-mute');
    if (pmBtn) pmBtn.onclick = () => { if (this.guardClick()) this.togglePlayerAudioMute(); };
    const songPmBtn = document.getElementById('btn-song-player-mute');
    if (songPmBtn) songPmBtn.onclick = () => { if (this.guardClick()) this.togglePlayerAudioMute(); };
    const songSetupSwitch = document.getElementById('toggle-song-player-audio');
    if (songSetupSwitch) songSetupSwitch.onclick = () => { if (this.guardClick()) this.togglePlayerAudioMute(); };
    document.getElementById('gpd-btn-reveal').onclick = () => { if (this.guardClick()) this.revealLiveQuestion(); };
    document.getElementById('gpd-btn-pause').onclick = () => { if (this.guardClick()) this.togglePauseRound(); };
    document.getElementById('gpd-btn-mult').onclick = () => { if (this.guardClick()) this.toggleFinalMultiplier(); };
    document.getElementById('gpd-btn-awards').onclick = () => { if (this.guardClick()) this.openAwardsModal(); };
    document.getElementById('gpd-btn-reset').onclick = () => this.openResetModal();
    document.getElementById('gpd-btn-mc-link').onclick = () => window.open(this.getJoinUrl('mc.html'), '_blank', 'noopener');
    document.getElementById('gpd-btn-test-player').onclick = () => window.open(this.getJoinUrl('player.html'), '_blank', 'noopener');

    document.getElementById('gpm-show-pause').onclick = () => { if (this.guardClick()) this.togglePauseRound(); };
    document.getElementById('gpm-show-reveal').onclick = () => { if (this.guardClick()) this.revealLiveQuestion(); };
    document.getElementById('gpm-show-next').onclick = () => { if (this.guardClick()) this.nextShowQuestion(); };
    document.getElementById('gpm-show-exit').onclick = () => { this.stopPartyShow(); };

    document.getElementById('gpm-awards-close').onclick = () => document.getElementById('gsc-awards-modal').classList.remove('open');
    document.getElementById('gpm-tiebreak-btn').onclick = () => {
      document.getElementById('gsc-awards-modal').classList.remove('open');
      this.launchTiebreaker();
    };

    document.getElementById('gpm-reset-cancel-btn').onclick = () => {
      this._resetStep = 0;
      document.getElementById('gsc-reset-modal').classList.remove('open');
    };
    document.getElementById('gpm-reset-scores-btn').onclick = () => {
      if (this._resetStep !== 1) {
        this._resetStep = 1;
        document.getElementById('gpm-reset-scores-btn').textContent = '✅ กดอีกครั้งเพื่อยืนยันล้างเฉพาะคะแนน';
        return;
      }
      this.confirmResetScores();
      document.getElementById('gsc-reset-modal').classList.remove('open');
    };
    document.getElementById('gpm-reset-all-btn').onclick = () => {
      if (this._resetStep !== 2) {
        this._resetStep = 2;
        document.getElementById('gpm-reset-all-btn').textContent = '✅ กดอีกครั้งเพื่อยืนยันล้างทั้งหมด';
        return;
      }
      this.confirmResetAll();
      document.getElementById('gsc-reset-modal').classList.remove('open');
    };
  },

  refreshQrVisuals() {
    const url = this.getJoinUrl('player.html');
    let qrError = false;
    const svg = url ? (() => { try { return GSC.QrGen.toSvg(url, 4); } catch (_) { qrError = true; return ''; } })() : '';
    const unavailable = qrError
      ? '<div class="gpd-qr-unavailable">URL ยาวเกินกว่าจะสร้าง QR ได้ กรุณาใช้ URL GitHub Pages ที่สั้นลง</div>'
      : '<div class="gpd-qr-unavailable">ยังสร้าง QR ไม่ได้ ตรวจ URL ในหน้าตั้งค่า หรือเชื่อมต่อ Wi-Fi แล้วลองใหม่</div>';
    const visual = svg || unavailable;
    const mini = document.getElementById('gpd-qr-mini');
    const big = document.getElementById('gpm-qr-big');
    if (mini) mini.innerHTML = visual;
    if (big) big.innerHTML = visual;
    const rc = document.getElementById('gpd-room-code');
    const rg = document.getElementById('gpm-room-giant');
    const ub = document.getElementById('gpm-url-box');
    if (rc) rc.textContent = this.roomCode;
    if (rg) rg.textContent = this.roomCode;
    if (ub) ub.textContent = url || 'ลิงก์ Player ยังไม่พร้อม — ตรวจ URL ในหน้าตั้งค่า หรือเชื่อม Wi-Fi แล้วลองใหม่';
    const partyShowBtn = document.getElementById('gpm-qr-start-show');
    if (partyShowBtn) partyShowBtn.classList.toggle('hidden', !!(GSC.SpyEngine && GSC.SpyEngine.onlineInviteActive));
  },

  toggleQrModal(force = null) {
    const m = document.getElementById('gsc-qr-modal');
    if (!m) return;
    const next = force === null ? !m.classList.contains('open') : !!force;
    if (next) this.refreshQrVisuals();
    m.classList.toggle('open', next);
  },

  closeAllModals() {
    ['gsc-qr-modal', 'gsc-show-modal', 'gsc-awards-modal', 'gsc-reset-modal'].forEach(id => {
      document.getElementById(id)?.classList.remove('open');
    });
    this.showActive = false;
    this.saveShowState();
  },

  openResetModal() {
    this._resetStep = 0;
    document.getElementById('gpm-reset-scores-btn').textContent = '↺ ล้างเฉพาะคะแนน (เก็บผู้เล่นเดิมไว้)';
    document.getElementById('gpm-reset-all-btn').textContent = '🗑 ล้างทั้งรายชื่อและคะแนน เริ่มห้องใหม่';
    document.getElementById('gsc-reset-modal').classList.add('open');
  },

  confirmResetScores() {
    GSC.PartyScoring.resetScoresOnly();
    this._resetStep = 0;
    this.stopPartyShow();
    if (this.transport) {
      this.transport.broadcast({
        type: 'scores_reset',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        message: 'พิธีกรเริ่มรอบการแข่งขันใหม่แล้ว!'
      });
    }
    this.renderBoard();
    this.pushMcSync();
    if (GSC.UI) GSC.UI.toast('ล้างคะแนนเรียบร้อย พร้อมเริ่มรอบใหม่!');
  },

  confirmResetAll() {
    GSC.PartyScoring.resetAll();
    this._resetStep = 0;
    this.stopPartyShow();
    const newCode = GSC.PartyTransport.makeRoomCode();
    if (this.transport) {
      this.transport.broadcast({
        type: 'room_closed',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        message: 'เริ่มห้องงานเลี้ยงใหม่แล้ว กรุณาสแกนคิวอาร์โค้ดใหม่'
      });
    }
    this.initHostSessionCredentials(true);
    this.connectHost(newCode);
    this.renderBoard();
    if (GSC.UI) GSC.UI.toast(`เปิดห้องใหม่รหัส ${newCode} เรียบร้อย!`);
  },

  syncPlayerAudioMuteUI() {
    const muted = !!this.playerAudioMuted;
    const drawerBtn = document.getElementById('gpd-btn-player-mute');
    if (drawerBtn) {
      drawerBtn.textContent = muted ? '🔇 เสียงเครื่องผู้เล่น: ปิดอยู่ (ผู้เล่นเปิดไม่ได้)' : '🔊 เสียงเครื่องผู้เล่น: เปิดอยู่';
      drawerBtn.classList.toggle('danger', muted);
      drawerBtn.classList.toggle('blue', !muted);
    }
    const songBtn = document.getElementById('btn-song-player-mute');
    if (songBtn) {
      songBtn.textContent = muted ? '🔇 ปิดเสียงผู้เล่นอยู่' : '🔊 เสียงผู้เล่น: เปิด';
      songBtn.classList.toggle('gbtn-danger', muted);
      songBtn.classList.toggle('gbtn-blue', !muted);
    }
    const sw = document.getElementById('toggle-song-player-audio');
    if (sw) {
      sw.classList.toggle('on', !muted);
      sw.setAttribute('aria-checked', String(!muted));
    }
  },

  setPlayerAudioMuted(muted) {
    this.playerAudioMuted = !!muted;
    try {
      localStorage.setItem(this.PLAYER_AUDIO_MUTE_KEY, this.playerAudioMuted ? '1' : '0');
    } catch (_) {}
    this.syncPlayerAudioMuteUI();
    if (this.transport) {
      this.transport.broadcast({
        type: 'player_audio_policy',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        muted: this.playerAudioMuted
      });
      if (this.playerAudioMuted) {
        this.transport.broadcast({
          type: 'song_audio_stop',
          roomCode: this.roomCode,
          hostSessionId: this.hostSessionId
        });
      } else if (this._lastSongAudio && (Date.now() - (this._lastSongAudio.at || 0)) < 15000) {
        const r = GSC.PartyScoring && GSC.PartyScoring.state.currentRound;
        if (r && r.gameType === 'song' && this._lastSongAudio.roundId === r.id) {
          this.transport.broadcast({
            type: 'song_audio',
            roomCode: this.roomCode,
            hostSessionId: this.hostSessionId,
            ...this._lastSongAudio
          });
        }
      }
    }
    if (GSC.AudioEngine) GSC.AudioEngine.playTap();
    if (GSC.UI) {
      GSC.UI.toast(this.playerAudioMuted
        ? '🔇 ปิดเสียงเครื่องผู้เล่นทุกคนแล้ว (ผู้เล่นจะเปิดเองไม่ได้)'
        : '🔊 เปิดอนุญาตเสียงเครื่องผู้เล่นแล้ว');
    }
  },

  togglePlayerAudioMute() {
    this.setPlayerAudioMuted(!this.playerAudioMuted);
  },

  toggleFinalMultiplier() {
    GSC.PartyScoring.state.finalMultiplier = !GSC.PartyScoring.state.finalMultiplier;
    GSC.PartyScoring.save();
    const on = GSC.PartyScoring.state.finalMultiplier;
    const btn = document.getElementById('gpd-btn-mult');
    if (btn) {
      btn.classList.toggle('active-mult', on);
      btn.textContent = on ? '⚡ คูณ x1.5 (เปิดอยู่)' : '⚡ รอบชิง x1.5';
    }
    if (GSC.UI) GSC.UI.toast(on ? 'เปิดโหมดคูณคะแนน 1.5 เท่าสำหรับข้อถัดไป!' : 'กลับสู่คะแนนปกติ 1 เท่า');
    this.pushMcSync();
  },

  launchLiveQuestion(payload) {
    const r = GSC.PartyScoring.startRound({
      gameType: payload.gameType || 'quiz',
      category: payload.category || '',
      title: payload.title || 'คำถามสดหน้าเวที',
      prompt: payload.prompt || '',
      choices: payload.choices || [],
      correctIdx: payload.correctIdx,
      durationSec: payload.durationSec || 20,
      multiplierOverride: payload.multiplierOverride || null,
      imgUrl: payload.imgUrl || null,
      revealMode: payload.revealMode || null,
      zoomOrigin: payload.zoomOrigin || null,
      listenRound: payload.listenRound || null,
      isPreview: !!payload.isPreview
    });
    if (!r) return null;
    if (this.transport) {
      this.transport.broadcast({
        type: 'round_start',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        round: this.publicRoundPayload(r)
      });
    }
    this.startRoundTicker();
    this.renderBoard();
    this.pushMcSync();
    return r;
  },

  recordHostAnswer(choiceIdx) {
    const res = GSC.PartyScoring ? GSC.PartyScoring.submitHostAnswer(choiceIdx) : null;
    if (res && res.accepted) {
      this.renderBoard();
      this.updateShowCounter();
      this.pushMcSync();
    }
    return res;
  },

  startRoundTicker() {
    if (this._roundTickId) clearInterval(this._roundTickId);
    const liveBar = document.getElementById('gsc-live-timer');
    if (liveBar && !this.showActive) liveBar.classList.remove('hidden');
    this._lastUrgentTickSec = null;
    const LIVE_RING_CIRC = 276.46;
    this._roundTickId = setInterval(() => {
      const r = GSC.PartyScoring.state.currentRound;
      if (!r || r.status === 'revealed') {
        clearInterval(this._roundTickId);
        this._roundTickId = null;
        if (liveBar) liveBar.classList.add('hidden');
        return;
      }
      if (r.status === 'paused') return;
      const remain = Math.max(0, r.endAt - Date.now());
      const sec = Math.ceil(remain / 1000);
      const pct = Math.max(0, Math.min(100, (remain / r.durationMs) * 100));
      const tEl = document.getElementById('gpm-show-timer');
      const fEl = document.getElementById('gpm-show-timer-fill');
      if (tEl) tEl.textContent = `⏱ ${sec} วิ`;
      if (fEl) {
        fEl.style.width = `${pct}%`;
        fEl.classList.toggle('urgent', sec <= 5);
      }
      // Same countdown, shown on the host's own screen too (outside Show mode, which
      // already has the fullscreen timer above) - so Song/Star/Millionaire visibly tick
      // down instead of just silently auto-revealing once time's up. Styled as a game-show
      // clock: a draining ring + big digit that glows red and pulses for the last 5 seconds,
      // with a ticking sound cue once per second during that stretch for real tension.
      if (!this.showActive) {
        const ring = document.getElementById('gsc-live-timer-ring');
        const numEl = document.getElementById('gsc-live-timer-num');
        const labelEl = document.getElementById('gsc-live-timer-label');
        const wrapEl = document.getElementById('gsc-live-timer-ring-wrap');
        const urgent = remain > 0 && sec <= 5;
        if (ring) {
          ring.setAttribute('stroke-dashoffset', String(LIVE_RING_CIRC * (1 - pct / 100)));
          ring.setAttribute('stroke', urgent ? '#ff1f5e' : (sec <= 10 ? '#ffd43b' : '#38e8ff'));
        }
        if (numEl) numEl.textContent = remain > 0 ? String(sec) : '⏳';
        if (wrapEl) wrapEl.classList.toggle('gsc-urgent', urgent);
        if (labelEl) labelEl.textContent = remain > 0 ? '⏱ เวลานับถอยหลัง' : '⏳ กำลังเฉลย...';
        if (urgent && sec !== this._lastUrgentTickSec) {
          this._lastUrgentTickSec = sec;
          if (GSC.AudioEngine && GSC.AudioEngine.playTick) GSC.AudioEngine.playTick(true);
        } else if (sec > 5) {
          this._lastUrgentTickSec = null;
        }
      }
      if (remain <= 0 && this.showActive) {
        this.revealLiveQuestion(null, false, true);
        return;
      }
      // Outside the 15-question Show, nothing used to force a reveal: once the answer
      // window closed, a round the host forgot to reveal just sat "open" forever. Give the
      // host a per-game grace window after time's up, then reveal it for them automatically
      // - a normal, non-silent reveal, since players did answer and deserve to see the result.
      if (remain <= 0) {
        const g = this.HOST_GRACE_SEC[r.gameType];
        const graceMs = (typeof g === 'number' ? g : 0) * 1000;
        if (Date.now() - r.endAt >= graceMs) this.revealLiveQuestion(null, false, true);
      }
    }, 180);
  },

  togglePauseRound() {
    const r = GSC.PartyScoring.state.currentRound;
    if (!r || r.status === 'revealed') return;
    let updated = null;
    if (r.status === 'open') updated = GSC.PartyScoring.pauseRound();
    else if (r.status === 'paused') updated = GSC.PartyScoring.resumeRound();
    if (!updated) return;

    const paused = updated.status === 'paused';
    const lbl = paused ? '▶ เดินเวลาต่อ' : '⏸ หยุดเวลา';
    const b1 = document.getElementById('gpd-btn-pause');
    const b2 = document.getElementById('gpm-show-pause');
    if (b1) b1.textContent = lbl;
    if (b2) b2.textContent = lbl;
    if (this.transport) {
      this.transport.broadcast({
        type: 'round_pause',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        roundId: updated.id,
        paused,
        remainingMs: this.publicRoundPayload(updated).remainingMs
      });
    }
    this.pushMcSync();
  },

  applyRevealToShowUI(summary, q) {
    const totalAns = Math.max(1, summary.answeredTotal);
    document.querySelectorAll('#gpm-show-choices .gpm-choice').forEach((el, idx) => {
      el.classList.toggle('is-correct', idx === summary.correctIdx);
      el.classList.toggle('is-dim', idx !== summary.correctIdx);
      const pct = Math.round(((summary.choiceCounts[idx] || 0) / totalAns) * 100);
      const pctEl = el.querySelector('.gpm-choice-pct');
      if (pctEl) pctEl.textContent = `${summary.choiceCounts[idx] || 0} คน (${pct}%)`;
    });
    const factEl = document.getElementById('gpm-show-fact');
    if (factEl) {
      factEl.textContent = q && q.fact ? `💡 เฉลย: ${summary.correctText} — ${q.fact}` : `✅ เฉลยที่ถูกต้อง: ${summary.correctText}`;
      factEl.classList.remove('hidden');
    }
    const nextBtn = document.getElementById('gpm-show-next');
    if (nextBtn) nextBtn.textContent = (this.showIdx >= this.showQueue.length - 1) ? '🏆 ประกาศผลผู้ชนะ!' : '▶ ข้อถัดไป';
  },

  isRoundTimeRemaining() {
    const r = GSC.PartyScoring && GSC.PartyScoring.state.currentRound;
    if (!r || r.status === 'revealed') return false;
    if (r.status === 'paused') return true;
    return Date.now() < (r.endAt - 60);
  },

  revealLiveQuestion(overrideCorrectIdx = null, silent = false, forceAllowEarly = false) {
    const r = GSC.PartyScoring.state.currentRound;
    if (!r) return;
    // STRICT NO-EARLY-REVEAL RULE: never reveal while countdown time is still remaining!
    if (!silent && !forceAllowEarly && this.isRoundTimeRemaining()) {
      if (GSC.UI) GSC.UI.toast('⏳ ยังไม่หมดเวลา! ระบบจะเฉลยอัตโนมัติเมื่อหมดเวลา');
      return;
    }
    const wasAlreadyRevealed = r.status === 'revealed';
    const summary = GSC.PartyScoring.revealCurrentRound(overrideCorrectIdx);
    if (!summary) return;
    if (this._roundTickId) { clearInterval(this._roundTickId); this._roundTickId = null; }
    const liveBar = document.getElementById('gsc-live-timer');
    if (liveBar) liveBar.classList.add('hidden');
    const liveWrap = document.getElementById('gsc-live-timer-ring-wrap');
    if (liveWrap) liveWrap.classList.remove('gsc-urgent');
    this._lastUrgentTickSec = null;

    if (!wasAlreadyRevealed) {
      // silent: used by the "host abandoned/backed out of this question" safety nets -
      // phones still need their round_result (so scores/boards stay correct and buttons
      // unlock), but nobody actually answered it on the big screen, so no celebration.
      if (!silent) {
        if (GSC.AudioEngine) GSC.AudioEngine.playCorrect(3);
        if (GSC.VfxEngine) GSC.VfxEngine.burst(35);
        // The host's own screen only updates itself when the host personally clicks an
        // answer. If time ran out and this reveal came from the grace-timeout instead,
        // tell the live-question engine (Song/Star/Millionaire) to sync its own UI too -
        // show the correct answer, lock input and auto-advance - so the host's big screen
        // never sits frozen waiting for a click that isn't coming.
        if (GSC.EventBus) GSC.EventBus.emit('party:hostAutoReveal', { gameType: r.gameType, correctIdx: summary.correctIdx });
      }

      if (this.transport) {
        Object.keys(summary.perPlayer).forEach(pid => {
          if (pid === 'host_player') return;
          this.transport.sendTo(pid, {
            type: 'round_result',
            roomCode: this.roomCode,
            hostSessionId: this.hostSessionId,
            roundId: summary.roundId,
            isPreview: !!summary.isPreview,
            correctIdx: summary.correctIdx,
            correctText: summary.correctText,
            me: summary.perPlayer[pid],
            top3: summary.leaderboard.slice(0, 3)
          });
        });
      }
    }

    if (this.showActive) {
      this.applyRevealToShowUI(summary, this.showQueue[this.showIdx]);
    }

    this.renderBoard();
    this.pushMcSync();
  },

  buildPartyShowQueue() {
    const queue = [];
    const shuf = (arr) => [...arr].sort(() => Math.random() - 0.5);

    const decks = window.BUILTIN_DECKS || [];
    const allWords = [];
    decks.forEach(d => (d.words || []).forEach(w => { if (w.img && w.text) allWords.push({ ...w, deckTitle: d.title, deckId: d.id }); }));
    const pickedWords = shuf(allWords).slice(0, 5);
    pickedWords.forEach((w, idx) => {
      const sameDeck = allWords.filter(x => x.deckId === w.deckId && x.text !== w.text);
      const others = allWords.filter(x => x.text !== w.text);
      const distractors = shuf(sameDeck.length >= 3 ? sameDeck : others).slice(0, 3).map(x => x.text);
      const opts = shuf([w.text, ...distractors]);
      queue.push({
        phase: 'ช่วงที่ 1: เกมทายคำจากภาพ',
        gameType: 'word',
        category: w.deckTitle,
        title: `ทายคำจากภาพ ข้อ ${idx + 1}/5`,
        prompt: `หมวด "${w.deckTitle}" — ภาพนี้คือคำว่าอะไร?`,
        image: w.img,
        choices: opts,
        correctIdx: opts.indexOf(w.text),
        durationSec: 18,
        multiplier: 1
      });
    });

    const stars = shuf(GSC.STARS || []).slice(0, 5);
    stars.forEach((st, idx) => {
      const choices = GSC.StarEngine ? GSC.StarEngine.pickCoherentChoices(st) : [st];
      const names = choices.map(c => c.name);
      queue.push({
        phase: 'ช่วงที่ 2: เกมทายหน้าดารา',
        gameType: 'star',
        category: st.region === 'inter' ? 'ซุปตาร์ต่างชาติ' : (st.region === 'singer' ? 'นักร้องไทย' : 'ดาราไทย'),
        title: `ทายหน้าดารา-นักร้อง ข้อ ${idx + 1}/5`,
        prompt: `คนดังในภาพนี้คือใคร? (${st.role || 'คนดัง'})`,
        starId: st.id,
        starRole: st.role || 'คนดัง',
        choices: names,
        correctIdx: choices.findIndex(c => c.id === st.id),
        durationSec: 12,
        multiplier: 1
      });
    });

    const mils = shuf(GSC.MILLIONAIRE_QUESTIONS || []).slice(0, 5);
    mils.forEach((q, idx) => {
      const isFinal = idx === 4;
      queue.push({
        phase: isFinal ? '🔥 ข้อตัดสินชิงแชมป์ (คูณ 1.5 เท่า!)' : 'ช่วงที่ 3: เกมเศรษฐีรอบชิง',
        gameType: 'millionaire',
        category: q.cat,
        title: isFinal ? '👑 ข้อสุดท้ายชิงแชมป์ (x1.5)' : `เกมเศรษฐี ข้อ ${idx + 1}/5`,
        prompt: q.q,
        choices: q.o,
        correctIdx: q.a,
        fact: q.fact || '',
        durationSec: 15,
        multiplier: isFinal ? 1.5 : 1
      });
    });

    return queue;
  },

  startPartyShow() {
    this.showQueue = this.buildPartyShowQueue();
    this.showIdx = -1;
    this.showActive = true;
    this.saveShowState();
    document.getElementById('gsc-show-modal').classList.add('open');
    this.nextShowQuestion();
  },

  startPartyShowPreview() {
    const sample = this.buildPartyShowQueue().slice(0, 1);
    if (!sample.length) return;
    sample[0].isPreview = true;
    sample[0].phase = '🧪 ทดลอง 1 ข้อ (ไม่เก็บคะแนน)';
    sample[0].title = '🧪 ทดลองตอบคำถาม 1 ข้อ (ไม่เก็บคะแนน)';
    sample[0].durationSec = 12;
    this.showQueue = sample;
    this.showIdx = -1;
    this.showActive = true;
    this.saveShowState();
    document.getElementById('gsc-show-modal').classList.add('open');
    this.nextShowQuestion();
  },

  stopPartyShow() {
    this.showActive = false;
    this.showIdx = -1;
    this.showQueue = [];
    this.saveShowState();
    if (this._roundTickId) { clearInterval(this._roundTickId); this._roundTickId = null; }
    document.getElementById('gsc-show-modal')?.classList.remove('open');
  },

  renderShowChoicesDOM(choices) {
    const wrap = document.getElementById('gpm-show-choices');
    if (!wrap) return;
    this._hostShowChoiceIdx = -1;
    wrap.innerHTML = '';
    const labels = ['A', 'B', 'C', 'D'];
    choices.forEach((txt, i) => {
      const row = document.createElement('div');
      row.className = 'gpm-choice';
      row.dataset.cidx = String(i);
      row.style.cursor = 'pointer';

      const badge = document.createElement('span');
      badge.className = 'gpm-letter';
      badge.textContent = labels[i] || '';

      const labelSpan = document.createElement('span');
      labelSpan.textContent = String(txt || '');

      const pctSpan = document.createElement('span');
      pctSpan.className = 'gpm-choice-pct';

      row.appendChild(badge);
      row.appendChild(labelSpan);
      row.appendChild(pctSpan);
      row.onclick = () => {
        const r = GSC.PartyScoring && GSC.PartyScoring.state.currentRound;
        if (!r || r.status !== 'open' || this._hostShowChoiceIdx >= 0) return;
        const res = GSC.PartyScoring.submitHostAnswer(i);
        if (res && res.accepted) {
          this._hostShowChoiceIdx = i;
          if (GSC.AudioEngine) GSC.AudioEngine.playTap();
          if (GSC.UI) GSC.UI.toast('🔒 บันทึกคำตอบพิธีกรแล้ว! รอหมดเวลาเฉลยพร้อมทุกคน');
          this.renderBoard();
          this.updateShowCounter();
          this.pushMcSync();
        }
      };
      wrap.appendChild(row);
    });
  },

  async nextShowQuestion() {
    if (!this.showActive) return;
    if (this.showIdx + 1 >= this.showQueue.length) {
      const wasPreview = this.showQueue.length === 1 && !!this.showQueue[0].isPreview;
      this.stopPartyShow();
      if (wasPreview) {
        if (GSC.UI) GSC.UI.toast('🧪 จบข้อทดลองแล้ว (ไม่เก็บคะแนน) พร้อมเริ่มแข่งจริงได้เลย!');
      } else {
        this.openAwardsModal();
      }
      return;
    }
    this.showIdx++;
    this.saveShowState();
    const q = this.showQueue[this.showIdx];
    const total = this.showQueue.length;
    document.getElementById('gpm-show-step').textContent = `ข้อ ${this.showIdx + 1} / ${total}`;
    document.getElementById('gpm-show-phase').textContent = q.phase;
    document.getElementById('gpm-show-prompt').textContent = q.prompt;
    document.getElementById('gpm-show-fact').classList.add('hidden');
    document.getElementById('gpm-show-pause').textContent = '⏸ หยุดเวลา';
    document.getElementById('gpm-show-next').textContent = (this.showIdx >= total - 1) ? '🏆 จบและประกาศผล' : '▶ ข้อถัดไป';

    const media = document.getElementById('gpm-show-media');
    media.innerHTML = '';
    const starObj = q.starId ? (GSC.STARS || []).find(s => s.id === q.starId) : null;
    if (q.image) {
      media.classList.remove('hidden');
      const imgEl = document.createElement('img');
      imgEl.src = q.image;
      imgEl.alt = '';
      media.appendChild(imgEl);
    } else if (starObj && GSC.StarEngine) {
      media.classList.remove('hidden');
      const loadingDiv = document.createElement('div');
      loadingDiv.style.cssText = 'padding:18px;color:#fff69e;font-weight:800;';
      loadingDiv.textContent = 'กำลังโหลดภาพใบหน้าดารา...';
      media.appendChild(loadingDiv);

      const img = await GSC.StarEngine.resolveStarImage(starObj, ++GSC.StarEngine._imgToken);
      // The host (drawer button) or MC (remote command) can advance the show again while this
      // await was pending. If that happened, `q` is now stale — bail out entirely instead of
      // re-rendering choices/launching a live round for a question that is no longer current.
      if (!this.showActive || this.showQueue[this.showIdx] !== q) return;
      if (img) {
        media.innerHTML = '';
        const imgEl = document.createElement('img');
        imgEl.src = img.src;
        imgEl.alt = 'ภาพดารา';
        media.appendChild(imgEl);
      } else {
        media.innerHTML = '';
        const hintDiv = document.createElement('div');
        hintDiv.style.cssText = 'padding:16px 22px;border-radius:16px;background:rgba(255,255,255,0.08);color:#fff69e;font-weight:800;';
        hintDiv.textContent = `🎭 ใบ้บทบาท: ${starObj.role || q.starRole || ''}`;
        media.appendChild(hintDiv);
      }
    } else {
      media.classList.add('hidden');
    }

    this.renderShowChoicesDOM(q.choices || []);

    this.launchLiveQuestion({
      gameType: q.gameType,
      category: q.category,
      title: q.title,
      prompt: q.prompt,
      choices: q.choices,
      correctIdx: q.correctIdx,
      durationSec: q.durationSec,
      multiplierOverride: q.multiplier,
      isPreview: !!q.isPreview
    });
    this.updateShowCounter();
  },

  launchTiebreaker() {
    const all = GSC.MILLIONAIRE_QUESTIONS || [];
    const pick = all[Math.floor(Math.random() * all.length)];
    if (!pick) return;
    const isTable = GSC.PartyScoring.state.rankingMode === 'table';
    this.showQueue = [{
      phase: isTable ? '⚡ คำถามตัดสินแชมป์ประจำโต๊ะ!' : '⚡ คำถามตัดสินแชมป์อันดับ 1!',
      gameType: 'millionaire',
      category: pick.cat,
      title: isTable ? '⚡ คำถามตัดสินทีมอันดับ 1' : '⚡ คำถามตัดสินชิงแชมป์',
      prompt: pick.q,
      choices: pick.o,
      correctIdx: pick.a,
      fact: pick.fact || '',
      durationSec: 15,
      multiplier: 1
    }];
    this.showIdx = -1;
    this.showActive = true;
    this.saveShowState();
    document.getElementById('gsc-show-modal').classList.add('open');
    this.nextShowQuestion();
  },

  updateShowCounter() {
    const r = GSC.PartyScoring.state.currentRound;
    const total = Object.keys(GSC.PartyScoring.state.players).length;
    const answered = r ? Object.keys(r.answers).length : 0;
    const el = document.getElementById('gpm-show-answered');
    if (el) el.textContent = `ตอบแล้ว ${answered} / ${total} คน`;
  },

  openAwardsModal() {
    const awards = GSC.PartyScoring.getSpecialAwards();
    const isTable = awards.rankingMode === 'table';
    const top3 = isTable ? awards.top3Tables : awards.top3;

    if (GSC.AudioEngine) GSC.AudioEngine.playFinish();
    if (GSC.VfxEngine) GSC.VfxEngine.burst(110);

    const podGrid = document.getElementById('gpm-podium-grid');
    podGrid.innerHTML = '';
    const medals = ['🥇 อันดับ 1', '🥈 อันดับ 2', '🥉 อันดับ 3'];
    const order = top3.length >= 2 ? [1, 0, 2] : [0];

    order.forEach(idx => {
      const p = top3[idx];
      const col = document.createElement('div');
      col.className = `gpm-pod-col ${idx === 0 ? 'p1' : ''}`;
      if (!p) {
        const empty = document.createElement('div');
        empty.style.color = '#a998db';
        empty.textContent = 'ยังไม่มีผู้เข้าอันดับ';
        col.appendChild(empty);
        podGrid.appendChild(col);
        return;
      }
      const medalDiv = document.createElement('div');
      medalDiv.style.cssText = 'font-weight:900;color:#fff69e;';
      medalDiv.textContent = medals[idx];

      const img = document.createElement('img');
      img.src = GSC.PartyScoring.sanitizeAvatar(p.avatar);
      img.alt = '';

      const nameDiv = document.createElement('div');
      nameDiv.style.cssText = 'font-weight:900;font-size:1.05rem;';
      nameDiv.textContent = p.name;

      const scoreDiv = document.createElement('div');
      scoreDiv.style.cssText = 'font-size:1.25rem;font-weight:900;color:#80ff9f;';
      scoreDiv.textContent = `${Number(p.score || 0).toLocaleString()} แต้ม`;

      const metaDiv = document.createElement('div');
      metaDiv.style.cssText = 'font-size:0.78rem;color:#c4b5fd;';
      const speedTxt = p.avgResponseMs < 999999 ? ` • เฉลี่ย ${(p.avgResponseMs / 1000).toFixed(1)} วิ` : '';
      metaDiv.textContent = isTable
        ? `นับ Top ${p.countedMembers}/${p.memberCount} คน • ถูก ${p.correctCount} ข้อ${speedTxt}`
        : `ถูก ${p.correctCount} ข้อ${speedTxt}`;

      col.appendChild(medalDiv);
      col.appendChild(img);
      col.appendChild(nameDiv);
      col.appendChild(scoreDiv);
      col.appendChild(metaDiv);
      podGrid.appendChild(col);
    });

    const specWrap = document.getElementById('gpm-awards-special');
    specWrap.innerHTML = '';

    const card1 = document.createElement('div');
    card1.className = 'gpm-award-card';
    const b1 = document.createElement('b');
    b1.textContent = '⚡ รางวัลตอบไวสายฟ้า';
    card1.appendChild(b1);
    card1.appendChild(document.createElement('br'));
    const s1 = document.createElement('span');
    s1.textContent = awards.fastest
      ? `${awards.fastest.name} (เฉลี่ย ${(awards.fastest.avgResponseMs / 1000).toFixed(2)} วิ)`
      : 'รอข้อมูลการตอบถูก';
    card1.appendChild(s1);

    const card2 = document.createElement('div');
    card2.className = 'gpm-award-card';
    const b2 = document.createElement('b');
    b2.textContent = '🔥 รางวัลตอบถูกต่อเนื่องสูงสุด';
    card2.appendChild(b2);
    card2.appendChild(document.createElement('br'));
    const s2 = document.createElement('span');
    s2.textContent = awards.bestStreak
      ? `${awards.bestStreak.name} (${awards.bestStreak.maxStreak} ข้อติด)`
      : 'รอสถิติตอบถูกติดกัน';
    card2.appendChild(s2);

    specWrap.appendChild(card1);
    specWrap.appendChild(card2);

    const tieBanner = document.getElementById('gpm-awards-tie');
    if (tieBanner) {
      tieBanner.textContent = isTable
        ? '⚡ คะแนนทีมอันดับ 1 เท่ากันเป๊ะ! กดปุ่มเปิดคำถามตัดสินหน้าเวทีได้เลย'
        : '⚡ คะแนนอันดับ 1 เท่ากันเป๊ะ! กดปุ่มเปิดคำถามตัดสินหน้าเวทีได้เลย';
      tieBanner.classList.toggle('hidden', !awards.tiedForFirst);
    }
    document.getElementById('gpm-tiebreak-btn').classList.toggle('hidden', !awards.tiedForFirst);
    document.getElementById('gsc-awards-modal').classList.add('open');

    if (this.transport) {
      this.transport.broadcast({
        type: 'awards',
        roomCode: this.roomCode,
        hostSessionId: this.hostSessionId,
        rankingMode: awards.rankingMode,
        top3: top3.map(x => ({ name: x.name, score: x.score, avatar: GSC.PartyScoring.sanitizeAvatar(x.avatar) })),
        fastest: awards.fastest ? awards.fastest.name : null,
        bestStreak: awards.bestStreak ? awards.bestStreak.name : null
      });
    }
  },

  renderBoard() {
    const S = GSC.PartyScoring;
    const isTable = S.state.rankingMode === 'table';
    document.getElementById('gpd-tab-ind')?.classList.toggle('active', !isTable);
    document.getElementById('gpd-tab-tbl')?.classList.toggle('active', isTable);

    const playersArr = Object.values(S.state.players);
    const totalPlayers = playersArr.length;
    const onlinePlayers = playersArr.filter(p => p.online).length;
    const r = S.state.currentRound;
    const answered = r ? Object.keys(r.answers).length : 0;

    const fabC = document.getElementById('gsc-party-fab-count');
    if (fabC) fabC.textContent = String(totalPlayers);
    const pc = document.getElementById('gpd-player-count');
    if (pc) pc.textContent = totalPlayers > 0 ? `ผู้เล่น ${onlinePlayers}/${totalPlayers} คน` : 'ผู้เล่น 0 คน';
    const ac = document.getElementById('gpd-answer-count');
    if (ac) ac.textContent = `ตอบแล้ว ${answered}/${totalPlayers}`;
    const qrc = document.getElementById('gpm-qr-joined-count');
    if (qrc) qrc.textContent = `เข้าห้องแล้ว ${totalPlayers} คน (ออนไลน์ ${onlinePlayers} คน)`;

    const listEl = document.getElementById('gpd-board');
    if (!listEl) return;
    listEl.innerHTML = '';

    const rows = isTable ? S.getTableLeaderboard().slice(0, 10) : S.getLeaderboard().slice(0, 10);
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'text-align:center;padding:18px 8px;font-size:0.8rem;color:#c4b5fd;line-height:1.5;';
      empty.appendChild(document.createTextNode('ยังไม่มีผู้เล่นสแกนเข้าห้อง'));
      empty.appendChild(document.createElement('br'));
      empty.appendChild(document.createTextNode('กด '));
      const b = document.createElement('b');
      b.textContent = 'เปิด QR ใหญ่';
      empty.appendChild(b);
      empty.appendChild(document.createTextNode(' ให้แขกสแกนได้เลย!'));
      listEl.appendChild(empty);
      return;
    }

    rows.forEach((row, i) => {
      const div = document.createElement('div');
      div.className = `gpd-row ${i < 3 ? `rank-${i + 1}` : ''}`;

      const rankSpan = document.createElement('span');
      rankSpan.className = 'gpd-rank';
      rankSpan.textContent = String(i + 1);

      const avi = document.createElement('img');
      avi.className = 'gpd-avi';
      avi.src = S.sanitizeAvatar(row.avatar);
      avi.alt = '';

      const nameCol = document.createElement('div');
      nameCol.className = 'gpd-name-col';

      const nameDiv = document.createElement('div');
      nameDiv.className = 'gpd-name';
      nameDiv.textContent = row.name;

      const subDiv = document.createElement('div');
      subDiv.className = 'gpd-sub';
      if (isTable) {
        subDiv.textContent = `นับ Top ${row.countedMembers}/${row.memberCount} คน`;
      } else {
        const tblPrefix = row.table ? `โต๊ะ ${row.table} • ` : '';
        const streakSuffix = row.streak >= 3 ? ` 🔥x${row.streak}` : '';
        subDiv.textContent = `${tblPrefix}ถูก ${row.correctCount} ข้อ${streakSuffix}`;
      }

      nameCol.appendChild(nameDiv);
      nameCol.appendChild(subDiv);

      div.appendChild(rankSpan);
      div.appendChild(avi);
      div.appendChild(nameCol);

      if (!isTable && row.hasAnsweredCurrent) {
        const dot = document.createElement('span');
        dot.className = 'gpd-done-dot';
        dot.title = 'ตอบแล้ว';
        div.appendChild(dot);
      }

      const ptsSpan = document.createElement('span');
      ptsSpan.className = 'gpd-pts';
      ptsSpan.textContent = Number(row.score || 0).toLocaleString();
      div.appendChild(ptsSpan);

      listEl.appendChild(div);
    });
  }
};

window.addEventListener('DOMContentLoaded', () => {
  const startOverlay = () => {
    setTimeout(() => { try { GSC.PartyHostOverlay.init(); } catch (err) { console.error('[PartyHostOverlay] Init error:', err); } }, 350);
  };
  if (window.GSC && GSC.HostGate && typeof GSC.HostGate.whenUnlocked === 'function') {
    GSC.HostGate.whenUnlocked(startOverlay);
  } else {
    startOverlay();
  }
});
