/* Party Competition Scoring Engine v2 — Avatar Allowlist, Schema v2 Round Persistence, Idempotent Scoring & Table Tie-Breaker */
window.GSC = window.GSC || {};
GSC.PartyScoring = {
  STORAGE_KEY: 'gang_sam_cha_live_party_state_v6',
  SCHEMA_VERSION: 2,
  BASE_POINTS: 800,
  SPEED_MAX: 200,
  STREAK_STEP: 50,
  STREAK_MAX: 150,
  TABLE_TOP_N: 3,
  PLAYER_ONLINE_TTL_MS: 14000,

  ALLOWED_AVATARS: [
    'images/avatars/animal_capybara.webp',
    'images/avatars/animal_cat.webp',
    'images/avatars/animal_shiba.webp',
    'images/avatars/animal_redpanda.webp',
    'images/avatars/animal_penguin.webp',
    'images/avatars/animal_elephant.webp',
    'images/avatars/animal_rabbit.webp',
    'images/avatars/animal_hippo.webp',
    'images/avatars/mascot_green.webp',
    'images/avatars/mascot_yellow.webp',
    'images/avatars/mascot_pink.webp'
  ],

  state: {
    schemaVersion: 2,
    roomCode: '',
    rankingMode: 'individual', // 'individual' | 'table'
    finalMultiplier: false,
    questionDurationSec: 20,
    players: {},
    currentRound: null,
    roundHistory: [],
    // Millionaire-only: playerIds who answered wrong (or didn't answer) a past question in
    // the CURRENT climb and are out for the rest of it - reset by MillionaireEngine.start().
    // Every other game ignores this entirely.
    eliminated: {},
    millionaireParticipants: [],
    millionaireClimbActive: false
  },

  init(roomCode) {
    this.load();
    if (roomCode && (!this.state.roomCode || this.state.roomCode !== roomCode)) {
      this.state.roomCode = roomCode;
    }
    if (!this.state.players || typeof this.state.players !== 'object') {
      this.state.players = {};
    }
    this.save();
  },

  isValidPlayerId(pid) {
    return typeof pid === 'string' && /^[a-zA-Z0-9_-]{4,48}$/.test(pid);
  },

  sanitizeAvatar(src) {
    const clean = String(src || '').trim();
    return this.ALLOWED_AVATARS.includes(clean) ? clean : 'images/avatars/animal_capybara.webp';
  },

  sanitizeName(str, fallback = 'ผู้ร่วมงาน') {
    const clean = String(str || '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 20);
    return clean || fallback;
  },

  sanitizeTable(str) {
    return String(str || '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 14);
  },

  migrateAndNormalizeRound(rawRound) {
    if (!rawRound || typeof rawRound !== 'object') return null;
    if (!rawRound.id || !Array.isArray(rawRound.choices) || rawRound.choices.length < 2) return null;
    const cIdx = Number(rawRound.correctIdx);
    if (!Number.isInteger(cIdx) || cIdx < 0 || cIdx >= rawRound.choices.length) return null;
    const status = ['open', 'paused', 'revealed'].includes(rawRound.status) ? rawRound.status : 'revealed';
    const durMs = Math.max(5000, Math.min(120000, Number(rawRound.durationMs) || 20000));
    const startAt = Number(rawRound.startAt) || Date.now();
    const endAt = Number(rawRound.endAt) || (startAt + durMs);
    const answers = {};
    if (rawRound.answers && typeof rawRound.answers === 'object') {
      Object.keys(rawRound.answers).forEach(pid => {
        if (!this.isValidPlayerId(pid)) return;
        const a = rawRound.answers[pid];
        if (!a || typeof a !== 'object') return;
        const ci = Number(a.choiceIdx);
        if (Number.isInteger(ci) && ci >= 0 && ci < rawRound.choices.length) {
          answers[pid] = {
            choiceIdx: ci,
            submittedAt: Number(a.submittedAt) || startAt,
            elapsedMs: Math.max(0, Math.min(durMs, Number(a.elapsedMs) || 0))
          };
        }
      });
    }
    return {
      id: String(rawRound.id),
      gameType: String(rawRound.gameType || 'quiz'),
      category: String(rawRound.category || ''),
      title: String(rawRound.title || 'คำถามสดหน้าเวที'),
      prompt: String(rawRound.prompt || ''),
      choices: rawRound.choices.slice(0, 4).map(c => String(c || '')),
      correctIdx: cIdx,
      startAt,
      durationMs: durMs,
      endAt,
      pausedAt: rawRound.pausedAt ? Number(rawRound.pausedAt) : null,
      multiplier: Number(rawRound.multiplier) === 1.5 ? 1.5 : 1,
      status,
      answers,
      imgUrl: (typeof rawRound.imgUrl === 'string' && /^(https?:|data:image\/)/i.test(rawRound.imgUrl)) ? rawRound.imgUrl : null,
      revealMode: ['tiles', 'zoom', 'pixel'].includes(rawRound.revealMode) ? rawRound.revealMode : null,
      revealTimeline: Array.isArray(rawRound.revealTimeline) ? rawRound.revealTimeline.slice(-80).map(x => ({
        atMs: Number(x && x.atMs) || startAt,
        points: Math.max(0, Math.min(100, Number(x && x.points) || 0))
      })) : [],
      revealState: (rawRound.revealState && typeof rawRound.revealState === 'object') ? {
        points: Math.max(0, Math.min(100, Number(rawRound.revealState.points) || 0)),
        revealPct: Math.max(0, Math.min(1, Number(rawRound.revealState.revealPct) || 0)),
        openedTiles: Array.isArray(rawRound.revealState.openedTiles)
          ? [...new Set(rawRound.revealState.openedTiles.map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < 16))]
          : [],
        revealStep: Math.max(1, Math.min(5, Number(rawRound.revealState.revealStep) || 1))
      } : null,
      participantIds: Array.isArray(rawRound.participantIds)
        ? [...new Set(rawRound.participantIds.filter(pid => this.isValidPlayerId(pid)))]
        : [],
      isPreview: !!rawRound.isPreview,
      _revealSummary: (status === 'revealed' && rawRound._revealSummary) ? rawRound._revealSummary : null
    };
  },

  load() {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      this.state.schemaVersion = this.SCHEMA_VERSION;
      this.state.roomCode = String(parsed.roomCode || this.state.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      this.state.rankingMode = parsed.rankingMode === 'table' ? 'table' : 'individual';
      this.state.finalMultiplier = !!parsed.finalMultiplier;
      this.state.questionDurationSec = Math.max(8, Math.min(60, Number(parsed.questionDurationSec) || 20));

      const cleanPlayers = {};
      if (parsed.players && typeof parsed.players === 'object') {
        Object.keys(parsed.players).forEach(pid => {
          if (!this.isValidPlayerId(pid)) return;
          const p = parsed.players[pid];
          if (!p || typeof p !== 'object') return;
          cleanPlayers[pid] = {
            id: pid,
            name: this.sanitizeName(p.name, 'ผู้ร่วมงาน'),
            avatar: this.sanitizeAvatar(p.avatar),
            table: this.sanitizeTable(p.table),
            score: Math.max(0, Number(p.score) || 0),
            streak: Math.max(0, Number(p.streak) || 0),
            maxStreak: Math.max(0, Number(p.maxStreak) || 0),
            correctCount: Math.max(0, Number(p.correctCount) || 0),
            answeredCount: Math.max(0, Number(p.answeredCount) || 0),
            totalResponseMs: Math.max(0, Number(p.totalResponseMs) || 0),
            fastestMs: (p.fastestMs !== null && p.fastestMs !== undefined) ? Math.max(0, Number(p.fastestMs)) : null,
            joinedAt: Number(p.joinedAt) || Date.now(),
            lastSeen: Number(p.lastSeen) || 0,
            online: false // Mark offline until heartbeat/reconnect confirms live presence
          };
        });
      }
      this.state.players = cleanPlayers;
      this.state.currentRound = this.migrateAndNormalizeRound(parsed.currentRound);
      this.state.roundHistory = Array.isArray(parsed.roundHistory) ? parsed.roundHistory.slice(-60) : [];
      const cleanEliminated = {};
      if (parsed.eliminated && typeof parsed.eliminated === 'object') {
        Object.keys(parsed.eliminated).forEach(pid => {
          if (this.isValidPlayerId(pid) && parsed.eliminated[pid]) cleanEliminated[pid] = true;
        });
      }
      this.state.eliminated = cleanEliminated;
      this.state.millionaireParticipants = Array.isArray(parsed.millionaireParticipants)
        ? [...new Set(parsed.millionaireParticipants.filter(pid => this.isValidPlayerId(pid)))]
        : [];
      this.state.millionaireClimbActive = !!parsed.millionaireClimbActive;
    } catch (err) {
      console.warn('[PartyScoring] Failed to load saved state:', err);
    }
  },

  save() {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify({
        schemaVersion: this.SCHEMA_VERSION,
        roomCode: this.state.roomCode,
        rankingMode: this.state.rankingMode,
        finalMultiplier: this.state.finalMultiplier,
        questionDurationSec: this.state.questionDurationSec,
        players: this.state.players,
        currentRound: this.state.currentRound,
        roundHistory: this.state.roundHistory.slice(-60),
        eliminated: this.state.eliminated,
        millionaireParticipants: this.state.millionaireParticipants,
        millionaireClimbActive: this.state.millionaireClimbActive
      }));
    } catch (err) {
      console.warn('[PartyScoring] Failed to save state:', err);
    }
  },

  registerPlayer({ playerId, name, avatar, table }) {
    if (!this.isValidPlayerId(playerId)) return null;
    const pid = playerId;
    const existing = this.state.players[pid];
    const cleanName = this.sanitizeName(name, existing ? existing.name : 'ผู้ร่วมงาน');
    const cleanTable = this.sanitizeTable(table);
    const cleanAvatar = this.sanitizeAvatar(avatar || (existing && existing.avatar));

    if (existing) {
      existing.name = cleanName;
      existing.avatar = cleanAvatar;
      existing.table = cleanTable;
      existing.online = true;
      existing.lastSeen = Date.now();
    } else {
      this.state.players[pid] = {
        id: pid,
        name: cleanName,
        avatar: cleanAvatar,
        table: cleanTable,
        score: 0,
        streak: 0,
        maxStreak: 0,
        correctCount: 0,
        answeredCount: 0,
        totalResponseMs: 0,
        fastestMs: null,
        joinedAt: Date.now(),
        lastSeen: Date.now(),
        online: true
      };
    }
    // A player who joins after the Millionaire climb has started belongs to that climb too.
    // Old/offline IDs from previous parties are deliberately not added automatically.
    if (this.state.millionaireClimbActive) {
      if (!Array.isArray(this.state.millionaireParticipants)) this.state.millionaireParticipants = [];
      if (!this.state.millionaireParticipants.includes(pid)) this.state.millionaireParticipants.push(pid);
      const activeRound = this.state.currentRound;
      if (activeRound && activeRound.gameType === 'millionaire' && (activeRound.status === 'open' || activeRound.status === 'paused')) {
        if (!Array.isArray(activeRound.participantIds)) activeRound.participantIds = [];
        if (!activeRound.participantIds.includes(pid)) activeRound.participantIds.push(pid);
      }
    }
    this.save();
    return this.state.players[pid];
  },

  touchPlayer(playerId) {
    if (!this.isValidPlayerId(playerId)) return false;
    const p = this.state.players[playerId];
    if (!p) return false;
    p.lastSeen = Date.now();
    p.online = true;
    return true;
  },

  markOffline(playerId) {
    if (this.state.players[playerId]) {
      this.state.players[playerId].online = false;
      this.save();
    }
  },

  pruneOfflinePlayers(ttlMs = null) {
    const limit = ttlMs || this.PLAYER_ONLINE_TTL_MS;
    const now = Date.now();
    let changed = false;
    Object.values(this.state.players).forEach(p => {
      if (p.id === 'host_player') return;
      if (p.online && (now - (p.lastSeen || 0)) > limit) {
        p.online = false;
        changed = true;
      }
    });
    if (changed) this.save();
    return changed;
  },

  startRound({ gameType, title, prompt, choices, correctIdx, durationSec, category, multiplierOverride, imgUrl, revealMode, zoomOrigin = null, listenRound = null, isPreview = false }) {
    if (!Array.isArray(choices) || choices.length < 2) {
      console.warn('[PartyScoring] Invalid choices array for startRound');
      return null;
    }
    const cleanChoices = choices.slice(0, 4).map(c => String(c || '').trim());
    const cIdx = Number(correctIdx);
    if (!Number.isInteger(cIdx) || cIdx < 0 || cIdx >= cleanChoices.length) {
      console.warn('[PartyScoring] Invalid correctIdx for startRound:', correctIdx);
      return null;
    }
    const durSec = Math.max(8, Math.min(60, Number(durationSec || this.state.questionDurationSec) || 20));
    const now = Date.now();
    const mult = Number(multiplierOverride) === 1.5 ? 1.5 : (this.state.finalMultiplier ? 1.5 : 1);
    // Only forward a URL we can trust phones to just <img src> directly: a plain http(s) link
    // (Wikipedia/Wikimedia/Deezer thumbnails, or the game's own bundled assets) or a data: URI
    // (a host-uploaded custom photo, embedded as base64 - no separate fetch needed). Anything
    // else (blob:, javascript:, etc.) is dropped rather than relayed to every phone.
    const safeImgUrl = (typeof imgUrl === 'string' && /^(https?:|data:image\/)/i.test(imgUrl)) ? imgUrl : null;
    const round = {
      id: `r_${now}_${Math.random().toString(36).slice(2, 6)}`,
      gameType: String(gameType || 'quiz'),
      category: String(category || ''),
      title: String(title || 'คำถามสดหน้าเวที'),
      prompt: String(prompt || ''),
      choices: cleanChoices,
      correctIdx: cIdx,
      imgUrl: safeImgUrl,
      // Which of Star's 3 reveal styles the phone should mirror (tiles/zoom/pixel) - null
      // for any other game, which never sets this.
      revealMode: ['tiles', 'zoom', 'pixel'].includes(revealMode) ? revealMode : null,
      zoomOrigin: (zoomOrigin && typeof zoomOrigin.x === 'number' && typeof zoomOrigin.y === 'number') ? { x: zoomOrigin.x, y: zoomOrigin.y } : null,
      listenRound: listenRound === 2 ? 2 : (listenRound === 1 ? 1 : null),
      startAt: now,
      durationMs: durSec * 1000,
      endAt: now + durSec * 1000,
      pausedAt: null,
      multiplier: mult,
      status: 'open',
      isPreview: !!isPreview,
      answers: {},
      // Timeline of "if you answer right now, this is what it's worth" snapshots, pushed by
      // recordRevealProgress() for games with a graduated live reveal (e.g. Star's mosaic/
      // zoom steps). Empty for games that don't call it - those keep the default time-based
      // scoring formula untouched.
      revealTimeline: [],
      revealState: null,
      participantIds: (String(gameType || 'quiz') === 'millionaire' && this.state.millionaireClimbActive)
        ? [...new Set(this.state.millionaireParticipants.filter(pid => this.isValidPlayerId(pid)))]
        : [],
      _revealSummary: null
    };
    this.state.currentRound = round;
    this.save();
    return round;
  },

  pauseRound() {
    const r = this.state.currentRound;
    if (!r || r.status !== 'open') return null;
    r.status = 'paused';
    r.pausedAt = Date.now();
    this.save();
    return r;
  },

  resumeRound() {
    const r = this.state.currentRound;
    if (!r || r.status !== 'paused') return null;
    const pausedDur = Math.max(0, Date.now() - (r.pausedAt || Date.now()));
    r.startAt += pausedDur;
    r.endAt += pausedDur;
    r.pausedAt = null;
    r.status = 'open';
    this.save();
    return r;
  },

  // Called whenever a game with a graduated live reveal (currently: Star's tile/zoom steps)
  // advances a step on the host's screen. Records "answer right now and this is what it's
  // worth" so submitAnswer() can snapshot the value each player actually saw at the moment
  // they answered, instead of a flat time-based formula.
  recordRevealProgress(points, progress = {}) {
    const r = this.state.currentRound;
    if (!r || r.status !== 'open') return null;
    const maxPts = r.gameType === 'song' ? 1000 : 100;
    const pts = Math.max(0, Math.min(maxPts, Math.round(Number(points) || 0)));
    if (progress.listenRound === 1 || progress.listenRound === 2) r.listenRound = progress.listenRound;
    if (progress.zoomOrigin && typeof progress.zoomOrigin.x === 'number') r.zoomOrigin = { x: progress.zoomOrigin.x, y: progress.zoomOrigin.y };
    if (r.gameType !== 'song') {
      if (!Array.isArray(r.revealTimeline)) r.revealTimeline = [];
      r.revealTimeline.push({ atMs: Date.now(), points: pts });
    }
    r.revealState = {
      points: pts,
      listenRound: r.listenRound || null,
      zoomOrigin: r.zoomOrigin || null,
      revealPct: Math.max(0, Math.min(1, Number(progress.revealPct) || 0)),
      openedTiles: Array.isArray(progress.openedTiles)
        ? [...new Set(progress.openedTiles.map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < 16))]
        : (r.revealState && Array.isArray(r.revealState.openedTiles) ? r.revealState.openedTiles : []),
      revealStep: Math.max(1, Math.min(5, Number(progress.revealStep) || (r.revealState && r.revealState.revealStep) || 1))
    };
    this.save();
    return pts;
  },

  // Used by Song/Star/Millionaire's party:hostAutoReveal listeners: when nobody taps a
  // choice ON THE BIG SCREEN itself before the round's grace window closes (the normal case
  // in party play, since every player answers on their OWN phone instead), this settles what
  // the big screen's own local tally/game-state should treat as "the room's answer" - the
  // choice index with the most phone submissions this round. Returns -1 (matching "nobody
  // answered") when the current round has no answers at all, which is exactly what happens
  // in plain single-device play with no phones connected, so that mode's behavior is
  // unchanged from before the Party layer existed.
  // Millionaire-only elimination tracking: a player who answers wrong (or doesn't answer at
  // all) is out for the rest of THIS climb, even though the host's own ladder/step keeps
  // advancing for everyone else (see MillionaireEngine.selectChoice). Every other game never
  // calls these, so state.eliminated simply stays empty for them.
  resetEliminations() {
    this.state.eliminated = {};
    this.save();
  },
  beginMillionaireClimb() {
    this.state.millionaireClimbActive = true;
    this.state.millionaireParticipants = Object.values(this.state.players)
      .filter(p => p && p.online && !this.state.eliminated[p.id])
      .map(p => p.id);
    this.save();
    return [...this.state.millionaireParticipants];
  },
  endMillionaireClimb() {
    this.state.millionaireClimbActive = false;
    this.state.millionaireParticipants = [];
    this.save();
  },
  isEliminated(playerId) {
    // Elimination removed: nobody ever dies in Millionaire or any game.
    return false;
  },

  ensureHostPlayer() {
    const existing = this.state.players['host_player'];
    return this.registerPlayer({
      playerId: 'host_player',
      name: (existing && existing.name) ? existing.name : '🎙️ พิธีกร',
      avatar: (existing && existing.avatar) ? existing.avatar : 'images/avatars/mascot_yellow.webp',
      table: (existing && existing.table) ? existing.table : 'พิธีกร'
    });
  },

  submitHostAnswer(choiceIdx) {
    const r = this.state.currentRound;
    if (!r || r.status !== 'open') return { accepted: false, reason: 'round_closed' };
    this.ensureHostPlayer();
    return this.submitAnswer('host_player', r.id, choiceIdx);
  },

  getMajorityChoice() {
    const r = this.state.currentRound;
    if (!r || !r.answers) return -1;
    let majorityIdx = -1, bestCount = 0;
    const tally = new Map();
    Object.values(r.answers).forEach(a => {
      if (typeof a.choiceIdx !== 'number') return;
      const c = (tally.get(a.choiceIdx) || 0) + 1;
      tally.set(a.choiceIdx, c);
      if (c > bestCount) { bestCount = c; majorityIdx = a.choiceIdx; }
    });
    return majorityIdx;
  },

  submitAnswer(playerId, roundId, choiceIdx) {
    if (!this.isValidPlayerId(playerId)) return { accepted: false, reason: 'invalid_player' };
    const r = this.state.currentRound;
    const p = this.state.players[playerId];
    if (!p) return { accepted: false, reason: 'unknown_player' };
    if (!r || r.id !== roundId) return { accepted: false, reason: 'stale_round' };
    if (r.gameType === 'millionaire' && this.isEliminated(playerId)) {
      return { accepted: false, reason: 'eliminated' };
    }

    const ci = Number(choiceIdx);
    if (!Number.isInteger(ci) || ci < 0 || ci >= r.choices.length) {
      return { accepted: false, reason: 'invalid_choice' };
    }

    // Idempotent duplicate handling: if same player already answered this round
    if (r.answers[playerId]) {
      const prev = r.answers[playerId];
      if (prev.choiceIdx === ci) {
        return {
          accepted: true,
          duplicate: true,
          choiceIdx: prev.choiceIdx,
          elapsedMs: prev.elapsedMs,
          answeredCount: Object.keys(r.answers).length,
          totalPlayers: Object.keys(this.state.players).length
        };
      }
      return { accepted: false, reason: 'already_answered', choiceIdx: prev.choiceIdx };
    }

    if (r.status !== 'open') return { accepted: false, reason: 'round_closed' };
    const now = Date.now();
    if (now > r.endAt + 350) return { accepted: false, reason: 'time_up' };

    const elapsedMs = Math.max(0, Math.min(r.durationMs, now - r.startAt));
    // If this round has a live reveal timeline (Star), snapshot whatever "answer right now
    // for X points" value was current at the moment this player actually answered - not
    // what it is by the time the round gets revealed.
    let pointsAtAnswer = null;
    if (Array.isArray(r.revealTimeline) && r.revealTimeline.length) {
      for (let i = r.revealTimeline.length - 1; i >= 0; i--) {
        if (r.revealTimeline[i].atMs <= now) { pointsAtAnswer = r.revealTimeline[i].points; break; }
      }
      if (pointsAtAnswer === null) pointsAtAnswer = r.revealTimeline[0].points;
    }
    const listenRoundAtAnswer = r.gameType === 'song' ? (r.listenRound === 2 || elapsedMs >= 7000 ? 2 : 1) : null;
    r.answers[playerId] = { choiceIdx: ci, submittedAt: now, elapsedMs, pointsAtAnswer, listenRoundAtAnswer };
    if (r.gameType === 'millionaire') {
      if (!Array.isArray(r.participantIds)) r.participantIds = [];
      if (!r.participantIds.includes(playerId)) r.participantIds.push(playerId);
      if (this.state.millionaireClimbActive) {
        if (!Array.isArray(this.state.millionaireParticipants)) this.state.millionaireParticipants = [];
        if (!this.state.millionaireParticipants.includes(playerId)) this.state.millionaireParticipants.push(playerId);
      }
    }
    p.lastSeen = now;
    p.online = true;
    this.save();

    return {
      accepted: true,
      choiceIdx: ci,
      elapsedMs,
      answeredCount: Object.keys(r.answers).length,
      totalPlayers: Object.keys(this.state.players).length
    };
  },

  calculatePoints(isCorrect, elapsedMs, durationMs, newStreak, multiplier = 1) {
    if (!isCorrect) return { total: 0, base: 0, speed: 0, streakBonus: 0, multiplier };
    const safeDur = Math.max(1000, Number(durationMs) || 20000);
    const remaining = Math.max(0, safeDur - Math.max(0, Number(elapsedMs) || 0));
    const ratio = Math.max(0, Math.min(1, remaining / safeDur));
    const base = this.BASE_POINTS;
    const speed = Math.round(this.SPEED_MAX * ratio);
    const streakBonus = newStreak >= 3 ? Math.min(this.STREAK_MAX, (newStreak - 2) * this.STREAK_STEP) : 0;
    const mult = Number(multiplier) === 1.5 ? 1.5 : 1;
    const total = Math.round((base + speed + streakBonus) * mult);
    return { total, base, speed, streakBonus, multiplier: mult };
  },

  revealCurrentRound(overrideCorrectIdx = null) {
    const r = this.state.currentRound;
    if (!r) return null;
    // Idempotent guard: never calculate/add points twice for the same round!
    if (r.status === 'revealed') {
      return r._revealSummary || null;
    }

    if (overrideCorrectIdx !== null && overrideCorrectIdx !== undefined) {
      const ov = Number(overrideCorrectIdx);
      if (Number.isInteger(ov) && ov >= 0 && ov < r.choices.length) {
        r.correctIdx = ov;
      }
    }
    r.status = 'revealed';

    const perPlayer = {};
    const choiceCounts = new Array(r.choices.length).fill(0);

    const isPreviewRound = !!r.isPreview;
    Object.values(this.state.players).forEach(p => {
      const ans = r.answers[p.id];
      if (!ans) {
        if (!isPreviewRound) p.streak = 0;
        perPlayer[p.id] = {
          answered: false,
          isCorrect: false,
          isPreview: isPreviewRound,
          choiceIdx: -1,
          points: 0,
          breakdown: { total: 0, base: 0, speed: 0, streakBonus: 0, multiplier: r.multiplier },
          streak: isPreviewRound ? (p.streak || 0) : 0,
          totalScore: p.score
        };
        return;
      }
      if (ans.choiceIdx >= 0 && ans.choiceIdx < choiceCounts.length) choiceCounts[ans.choiceIdx]++;
      const isCorrect = ans.choiceIdx === r.correctIdx;

      if (isPreviewRound) {
        perPlayer[p.id] = {
          answered: true,
          isCorrect,
          isPreview: true,
          choiceIdx: ans.choiceIdx,
          elapsedMs: ans.elapsedMs,
          points: 0,
          breakdown: { total: 0, base: 0, speed: 0, streakBonus: 0, multiplier: 1 },
          streak: p.streak || 0,
          totalScore: p.score
        };
        return;
      }

      p.answeredCount = (p.answeredCount || 0) + 1;

      if (isCorrect) {
        p.streak = (p.streak || 0) + 1;
        if (p.streak > (p.maxStreak || 0)) p.maxStreak = p.streak;
        p.correctCount = (p.correctCount || 0) + 1;
        p.totalResponseMs = (p.totalResponseMs || 0) + ans.elapsedMs;
        if (p.fastestMs === null || ans.elapsedMs < p.fastestMs) p.fastestMs = ans.elapsedMs;
      } else {
        p.streak = 0;
      }

      const breakdown = (ans.pointsAtAnswer !== null && ans.pointsAtAnswer !== undefined)
        ? (() => {
            const mult = Number(r.multiplier) === 1.5 ? 1.5 : 1;
            const total = isCorrect ? Math.round(ans.pointsAtAnswer * mult) : 0;
            return { total, base: isCorrect ? ans.pointsAtAnswer : 0, speed: 0, streakBonus: 0, multiplier: mult, tileDecay: true };
          })()
        : (r.gameType === 'song'
          ? (() => {
              if (!isCorrect) return { total: 0, base: 0, speed: 0, streakBonus: 0, multiplier: Number(r.multiplier) === 1.5 ? 1.5 : 1, listenRound: ans.listenRoundAtAnswer || 1 };
              const lr = (ans.listenRoundAtAnswer === 2 || ans.elapsedMs >= 7000) ? 2 : 1;
              const mult = Number(r.multiplier) === 1.5 ? 1.5 : 1;
              const streakBonus = p.streak >= 3 ? Math.min(this.STREAK_MAX, (p.streak - 2) * this.STREAK_STEP) : 0;
              let base, speed;
              if (lr === 1) {
                const ratio1 = Math.max(0, Math.min(1, (7000 - Math.min(7000, ans.elapsedMs)) / 7000));
                base = 800; speed = Math.round(200 * ratio1);
              } else {
                const win2 = Math.max(1000, (r.durationMs || 15000) - 7000);
                const ratio2 = Math.max(0, Math.min(1, (win2 - Math.max(0, ans.elapsedMs - 7000)) / win2));
                base = 450; speed = Math.round(100 * ratio2);
              }
              const total = Math.round((base + speed + streakBonus) * mult);
              return { total, base, speed, streakBonus, multiplier: mult, listenRound: lr };
            })()
          : this.calculatePoints(isCorrect, ans.elapsedMs, r.durationMs, p.streak, r.multiplier));
      p.score = Math.max(0, (p.score || 0) + breakdown.total);
      perPlayer[p.id] = {
        answered: true,
        isCorrect,
        isPreview: false,
        choiceIdx: ans.choiceIdx,
        elapsedMs: ans.elapsedMs,
        points: breakdown.total,
        breakdown,
        streak: p.streak,
        totalScore: p.score
      };
    });

    const leaderboard = this.getLeaderboard();
    const rankMap = {};
    leaderboard.forEach((row, idx) => { rankMap[row.id] = idx + 1; });
    Object.keys(perPlayer).forEach(pid => { perPlayer[pid].rank = rankMap[pid] || leaderboard.length; });

    // Elimination system completely removed: nobody is ever eliminated.
    this.state.eliminated = {};
    const allPlayersEliminated = false;
    const correctTotal = Object.values(perPlayer).filter(x => x && x.isCorrect).length;
    const survivorTotal = Object.keys(perPlayer).length;
    const summary = {
      allPlayersEliminated,
      isPreview: isPreviewRound,
      correctTotal,
      survivorTotal,
      roundId: r.id,
      gameType: r.gameType,
      correctIdx: r.correctIdx,
      correctText: r.choices[r.correctIdx] || '',
      choiceCounts,
      answeredTotal: Object.keys(r.answers).length,
      perPlayer,
      leaderboard: leaderboard.slice(0, 10),
      tableLeaderboard: this.getTableLeaderboard().slice(0, 10)
    };
    r._revealSummary = summary;
    if (!isPreviewRound) {
      this.state.roundHistory.push({
        id: r.id,
        gameType: r.gameType,
        prompt: r.prompt,
        correctIdx: r.correctIdx,
        answeredTotal: summary.answeredTotal,
        at: Date.now()
      });
    }
    this.save();
    return summary;
  },

  getAvgResponseMs(p) {
    if (!p || !p.correctCount) return 999999;
    return Math.round((p.totalResponseMs || 0) / p.correctCount);
  },

  getLeaderboard() {
    const list = Object.values(this.state.players).map(p => ({
      id: p.id,
      name: p.name,
      avatar: this.sanitizeAvatar(p.avatar),
      table: p.table || '',
      score: Number(p.score) || 0,
      streak: Number(p.streak) || 0,
      maxStreak: Number(p.maxStreak) || 0,
      correctCount: Number(p.correctCount) || 0,
      answeredCount: Number(p.answeredCount) || 0,
      avgResponseMs: this.getAvgResponseMs(p),
      fastestMs: p.fastestMs,
      joinedAt: p.joinedAt || 0,
      online: !!p.online,
      hasAnsweredCurrent: !!(this.state.currentRound && this.state.currentRound.answers[p.id])
    }));
    // Tiebreak order when scores are equal: more correct answers, then faster average
    // response, then the single fastest correct answer of the game, and only as a last
    // resort (everything above dead-even) whoever joined the room first.
    list.sort((a, b) => (b.score - a.score) || (b.correctCount - a.correctCount) || (a.avgResponseMs - b.avgResponseMs)
      || ((a.fastestMs === null ? 999999 : a.fastestMs) - (b.fastestMs === null ? 999999 : b.fastestMs))
      || (a.joinedAt - b.joinedAt));
    return list;
  },

  getTableLeaderboard() {
    const groups = {};
    this.getLeaderboard().forEach(p => {
      const tbl = p.table || 'โต๊ะรวม';
      if (!groups[tbl]) groups[tbl] = [];
      groups[tbl].push(p);
    });
    const rows = Object.keys(groups).map(tbl => {
      const members = groups[tbl];
      const topMembers = members.slice(0, this.TABLE_TOP_N);
      const score = topMembers.reduce((s, m) => s + m.score, 0);
      const correctCount = topMembers.reduce((s, m) => s + m.correctCount, 0);
      const validSpeed = topMembers.filter(m => m.correctCount > 0);
      const avgResponseMs = validSpeed.length
        ? Math.round(validSpeed.reduce((s, m) => s + m.avgResponseMs, 0) / validSpeed.length)
        : 999999;
      const fastestMsValues = topMembers.map(m => m.fastestMs).filter(v => v !== null && v !== undefined);
      const fastestMs = fastestMsValues.length ? Math.min(...fastestMsValues) : null;
      return {
        id: `tbl_${tbl}`,
        name: tbl,
        avatar: topMembers[0] ? this.sanitizeAvatar(topMembers[0].avatar) : 'images/avatars/mascot_yellow.webp',
        memberCount: members.length,
        countedMembers: topMembers.length,
        score,
        correctCount,
        avgResponseMs,
        fastestMs
      };
    });
    // Same tiebreak order as the individual leaderboard: speed, then fastest single answer,
    // then (as a final, stable fallback) table name so repeated renders don't reshuffle ties.
    rows.sort((a, b) => (b.score - a.score) || (b.correctCount - a.correctCount) || (a.avgResponseMs - b.avgResponseMs)
      || ((a.fastestMs === null ? 999999 : a.fastestMs) - (b.fastestMs === null ? 999999 : b.fastestMs))
      || a.name.localeCompare(b.name));
    return rows;
  },

  getSpecialAwards() {
    const board = this.getLeaderboard();
    const tableBoard = this.getTableLeaderboard();
    const isTable = this.state.rankingMode === 'table';

    const eligibleFast = board.filter(p => p.correctCount >= 2 && p.avgResponseMs < 999999);
    const fastest = eligibleFast.length
      ? [...eligibleFast].sort((a, b) => a.avgResponseMs - b.avgResponseMs)[0]
      : (board.find(p => p.fastestMs !== null) || null);
    const bestStreak = board.length
      ? [...board].sort((a, b) => (b.maxStreak - a.maxStreak) || (b.score - a.score))[0]
      : null;

    // With the fastest-single-answer + join-order tiebreaks added to the sort above, the
    // board itself always has a definite #1 - this flag just tells the UI whether that #1
    // was separated from #2 by real performance or only by who joined/answered first.
    const tiedIndividual = board.length >= 2 &&
      board[0].score > 0 &&
      board[0].score === board[1].score &&
      board[0].correctCount === board[1].correctCount &&
      board[0].avgResponseMs === board[1].avgResponseMs &&
      board[0].fastestMs === board[1].fastestMs;

    const tiedTable = tableBoard.length >= 2 &&
      tableBoard[0].score > 0 &&
      tableBoard[0].score === tableBoard[1].score &&
      tableBoard[0].correctCount === tableBoard[1].correctCount &&
      tableBoard[0].avgResponseMs === tableBoard[1].avgResponseMs &&
      tableBoard[0].fastestMs === tableBoard[1].fastestMs;

    return {
      rankingMode: this.state.rankingMode,
      top3: board.slice(0, 3),
      top3Tables: tableBoard.slice(0, 3),
      fastest: fastest && fastest.correctCount > 0 ? fastest : null,
      bestStreak: bestStreak && bestStreak.maxStreak >= 2 ? bestStreak : null,
      tiedForFirst: isTable ? tiedTable : tiedIndividual
    };
  },

  resetScoresOnly() {
    Object.values(this.state.players).forEach(p => {
      p.score = 0;
      p.streak = 0;
      p.maxStreak = 0;
      p.correctCount = 0;
      p.answeredCount = 0;
      p.totalResponseMs = 0;
      p.fastestMs = null;
    });
    this.state.currentRound = null;
    this.state.roundHistory = [];
    this.save();
  },

  resetAll() {
    this.state.players = {};
    this.state.currentRound = null;
    this.state.roundHistory = [];
    this.save();
  }
};
