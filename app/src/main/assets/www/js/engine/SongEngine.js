window.GSC = window.GSC || {};
GSC.SongEngine = {
  HOOK_SEC_TH: 3,
  HOOK_SEC_EN: 3,
  HOOK_SEC_KR: 3,
  HOOK_SEC: 3,
  REVEAL_SEC: 7,
  lang: 'all', selectedLangs: ['all'], era: 'all', selectedEras: ['all'], playMode: 'quiz', queue: [], idx: 0, score: 0, correctCount: 0, streak: 0, totalRounds: 10,
  listenRound: 1, hostListenRound: 1,
  locked: false, used5050: false, artistRevealed: false, usedHelpThisQ: false, localTracks: [],
  _previewCache: {}, _playToken: 0, _nextTimer: null, _revealInterval: null,

  getHookSec(song) {
    if (song && (song.cat === 'th_string' || song.cat === 'th_lukthung' || song.lang === 'th')) return this.HOOK_SEC_TH;
    if (song && song.lang === 'kr') return this.HOOK_SEC_KR;
    return this.HOOK_SEC_EN;
  },

  setAudioStatus(msg) {
    const el = document.getElementById('song-q-audio-status');
    if (el) el.textContent = msg;
  },

  // Same safety net as Millionaire/Star: if the host lets time run out instead of
  // clicking a choice, PartyHostOverlay force-reveals the round for the phones after
  // HOST_GRACE_SEC.song - sync this screen too by running the normal answer/reveal
  // path. Nobody actually taps this screen in real party play (everyone answers on
  // their own phone), so rather than always treating a timeout as "nobody picked"
  // (-1, counted wrong), fall back to whichever choice the room's phones actually
  // picked most - same majority-vote logic as Millionaire, where getting this right
  // matters far more (a wrong fallback there ends the whole climb).
  _partySyncReady: false,
  _initPartySync() {
    if (this._partySyncReady) return;
    this._partySyncReady = true;
    if (GSC.EventBus) {
      GSC.EventBus.on('party:hostAutoReveal', (payload) => {
        if (!payload || payload.gameType !== 'song') return;
        if (this.locked) return;
        this.revealQuiz();
      });
    }
  },

  syncLifelineButtons() {
    const b50 = document.getElementById('btn-song-5050');
    const bArt = document.getElementById('btn-song-artist');
    if (b50) {
      b50.disabled = !!this.used5050 || this.locked;
      b50.textContent = this.used5050 ? '✂️ 50:50 (ใช้แล้ว)' : '✂️ 50:50 (1/1)';
    }
    if (bArt) {
      bArt.disabled = !!this.artistRevealed || this.locked;
      bArt.textContent = this.artistRevealed ? '🎤 เปิดศิลปิน (ใช้แล้ว)' : '🎤 เปิดชื่อศิลปิน (1/1)';
    }
  },

  cleanQueryText(s) {
    return String(s || '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\b(?:ft\.|feat\.|x|&)\b/gi, ' ')
      .replace(/[?!.,/'":\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  },

  normMatch(s) {
    return this.cleanQueryText(s).toLowerCase().replace(/\s+/g, '');
  },

  // Strict Title + Artist verification so preview audio NEVER mismatches the song answer!
  scoreTrackMatch(song, candTitle, candArtist) {
    const sT = this.normMatch(song.title);
    const sA = this.normMatch(song.artist);
    const cT = this.normMatch(candTitle);
    const cA = this.normMatch(candArtist);
    if (!cT || !sT) return 0;

    let titleScore = 0;
    if (cT === sT) titleScore = 60;
    else if (cT.includes(sT) || sT.includes(cT)) titleScore = 44;
    else {
      const sWords = this.cleanQueryText(song.title).toLowerCase().split(' ').filter(w => w.length >= 2);
      const cWords = this.cleanQueryText(candTitle).toLowerCase().split(' ').filter(w => w.length >= 2);
      const hits = sWords.filter(w => cWords.some(cw => cw === w || cw.includes(w) || w.includes(cw))).length;
      if (sWords.length && hits / sWords.length >= 0.6) titleScore = 32;
    }
    if (titleScore === 0) return 0; // Reject if title doesn't match at all!

    // Check artist match (handle Thai/English dual artist names inside parentheses e.g. "โลโซ (LOSO)")
    let artistScore = 0;
    const rawArtistParts = String(song.artist || '')
      .split(/[()&,/]|ft\.|feat\./i)
      .map(p => this.normMatch(p))
      .filter(p => p.length >= 2);
    if (cA && (cA === sA || cA.includes(sA) || sA.includes(cA))) {
      artistScore = 40;
    } else if (cA && rawArtistParts.some(p => cA.includes(p) || p.includes(cA))) {
      artistScore = 35;
    }

    // Require strong combined confidence: exact title (60) OR matched title + matched artist (>= 65)
    return titleScore + artistScore;
  },

  updatePoolCountPreview() {
    const el = document.getElementById('song-pool-preview');
    if (!el) return;
    const langs = (Array.isArray(this.selectedLangs) && this.selectedLangs.length) ? this.selectedLangs : [this.lang || 'all'];
    const eras = (Array.isArray(this.selectedEras) && this.selectedEras.length) ? this.selectedEras : [this.era || 'all'];
    const pool = this.getFilteredPool(langs, eras);
    const catNames = { all: 'ทุกแนว', th_string: 'ไทยสตริง', th_lukthung: 'ลูกทุ่ง/อีสาน', en: 'อังกฤษ', kr: 'เกาหลี' };
    const eraNames = { all: 'ทุกยุค', '80s-90s': '80s–90s', '2000s': '2000s', '2010s': '2010s', '2020s': '2020s' };
    const cTag = langs.includes('all') ? 'ทุกแนว' : langs.map(c => catNames[c] || c).join(' + ');
    const eTag = eras.includes('all') ? 'ทุกยุค' : eras.map(e => eraNames[e] || e).join(' + ');
    el.textContent = `🎵 ${cTag} (${eTag}): ${pool.length.toLocaleString()} เพลง • รอบ 1 ได้เต็ม / รอบ 2 คะแนนลด`;
  },

  getFilteredPool(cats, eras) {
    const all = GSC.SONGS || [];
    const catList = Array.isArray(cats) ? cats : [cats || 'all'];
    const eraList = Array.isArray(eras) ? eras : [eras || 'all'];
    const anyCat = !catList.length || catList.includes('all');
    const anyEra = !eraList.length || eraList.includes('all');
    return all.filter(s => {
      const okCat = anyCat || catList.some(c => s.cat === c || (c === 'th_all' && s.lang === 'th') || s.lang === c);
      const okEra = anyEra || eraList.includes(s.eraGroup);
      return okCat && okEra;
    });
  },

  async initLocalTracks() {
    this.localTracks = await GSC.MediaDB.getAll('tracks');
    const el = document.getElementById('song-local-count');
    if (el) el.textContent = `${this.localTracks.length} เพลงในเครื่อง`;
    this.updatePoolCountPreview();
  },

  async importLocalMp3(files) {
    if (!files || !files.length) return;
    let added = 0;
    for (const file of Array.from(files)) {
      try {
        const ab = await file.arrayBuffer();
        const hookSec = await GSC.AudioEngine.detectHookStartSec(ab, this.REVEAL_SEC);
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const rec = {
          id: `mp3_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,
          title: cleanTitle || 'เพลงไม่ระบุชื่อ',
          artist: 'เพลย์ลิสต์ในเครื่อง',
          hookSec,
          blob: new Blob([ab], { type: file.type || 'audio/mpeg' })
        };
        await GSC.MediaDB.put('tracks', rec);
        this.localTracks.push(rec);
        added++;
      } catch (_) {}
    }
    this.initLocalTracks();
    if (added > 0) {
      GSC.AudioEngine.playFever();
      GSC.UI.toast(`นำเข้า ${added} เพลง + หาท่อนฮุคอัตโนมัติแล้ว!`);
    }
  },

  openSetup() {
    GSC.SceneManager.go('song');
    this.cleanup();
    this.initLocalTracks();
    this.showPanel('setup');
    this.updatePoolCountPreview();
  },

  showPanel(panel) {
    ['setup','quiz','hum','done'].forEach(p => {
      const el = document.getElementById(`song-${p}-pane`);
      if (el) el.classList.toggle('hidden', panel !== p);
    });
  },

  start(lang, playMode, era, isPreview = false) {
    this._initPartySync();
    this.cleanup();
    this.isPreview = !!isPreview;
    if (Array.isArray(lang)) {
      this.selectedLangs = lang.length ? [...lang] : ['all'];
      this.lang = this.selectedLangs.join('+');
    } else if (lang && lang !== 'local') {
      this.selectedLangs = [lang];
      this.lang = lang;
    }
    if (Array.isArray(era)) {
      this.selectedEras = era.length ? [...era] : ['all'];
      this.era = this.selectedEras.join('+');
    } else if (era) {
      this.selectedEras = [era];
      this.era = era;
    }
    this.playMode = playMode || this.playMode || 'quiz';
    this.idx = 0; this.score = 0; this.correctCount = 0; this.streak = 0; this.locked = false;
    this.listenRound = 1; this.hostListenRound = 1;
    this.used5050 = false;
    this.artistRevealed = false;
    this.usedHelpThisQ = false;

    const pool = this.getFilteredPool(this.selectedLangs, this.selectedEras);
    if (!pool.length) return GSC.UI.toast('ไม่มีเพลงในหมวดและยุคที่เลือก ลองเลือกแนวหรือยุคเพิ่มนะ!');
    this.queue = GSC.HistoryTracker.orderSmart(`songs_${this.lang}_${this.era}`, pool, s => s.id).slice(0, Math.min(10, pool.length));

    // Double-check every queued song has choices[answerIdx] === title!
    this.queue.forEach(s => {
      if (!Array.isArray(s.choices) || s.choices[s.answerIdx] !== s.title) {
        const fixed = (s.choices || []).filter(c => c !== s.title).slice(0, 3);
        fixed.push(s.title);
        s.choices = GSC.HistoryTracker.shuffle(fixed);
        s.answerIdx = s.choices.indexOf(s.title);
      }
    });

    if (this.isPreview && this.queue.length > 1) this.queue = this.queue.slice(0, 1);
    this.totalRounds = this.queue.length;
    GSC.AudioEngine.playFever();
    if (this.playMode === 'hum') { this.showPanel('hum'); this.renderHum(); } else { this.showPanel('quiz'); this.renderQuiz(); }
  },

  async fetchVocalPreview(song) {
    if (!song) return null;
    const key = song.id || `${song.title}|${song.artist}`;
    if (key in this._previewCache) return this._previewCache[key];
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

    const cleanTitle = this.cleanQueryText(song.title);
    const cleanArtist = this.cleanQueryText(song.artist);
    const countries = song.lang === 'kr' ? ['KR', 'US', 'TH'] : (song.lang === 'en' ? ['US', 'TH'] : ['TH', 'US']);
    const queries = Array.from(new Set([
      `${cleanTitle} ${cleanArtist}`.trim(),
      cleanTitle
    ].filter(Boolean)));

    let bestUrl = null;
    let bestScore = 0;

    // 1. Deezer Search with strict title+artist scoring
    for (const q of queries) {
      try {
        const data = await GSC.NativeBridge.fetchJson(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=8`);
        const rows = (data && data.data) || [];
        for (const r of rows) {
          if (!r || !r.preview) continue;
          const sc = this.scoreTrackMatch(song, r.title || r.title_short || '', (r.artist && r.artist.name) || '');
          if (sc > bestScore) { bestScore = sc; bestUrl = r.preview; }
        }
        if (bestScore >= 80) break;
      } catch (_) {}
    }

    // 2. iTunes Search with strict title+artist scoring if not high-confidence yet
    if (bestScore < 80) {
      for (const q of queries) {
        for (const country of countries) {
          try {
            const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=8&country=${country}`;
            const data = await GSC.NativeBridge.fetchJson(url);
            const rows = (data && data.results) || [];
            for (const r of rows) {
              if (!r || !r.previewUrl) continue;
              const sc = this.scoreTrackMatch(song, r.trackName || '', r.artistName || '');
              if (sc > bestScore) { bestScore = sc; bestUrl = r.previewUrl; }
            }
            if (bestScore >= 80) break;
          } catch (_) {}
        }
        if (bestScore >= 80) break;
      }
    }

    // Only accept verified matches (score >= 60: exact title OR matching title + matching artist)
    const verified = bestScore >= 60 ? bestUrl : null;
    this._previewCache[key] = verified;
    return verified;
  },

  async playHookClip(song, clipSec, statusCb = null, isReveal = false) {
    if (!song) return;
    const setStatus = statusCb || ((m) => this.setAudioStatus(m));
    const token = ++this._playToken;
    GSC.AudioEngine.stopRemotePreview();
    GSC.AudioEngine.stopLocalTrack();

    const labelPlay = isReveal ? `🎶 เฉลยท่อนฮุค ${clipSec} วิ: "${song.title}"` : `🎤 กำลังเล่นเสียงนักร้องจริง (${clipSec} วินาที)...`;
    const labelDone = isReveal ? `✅ จบท่อนเฉลย ${clipSec} วิแล้ว!` : `⏹ จบท่อนฮุค ${clipSec} วิแล้ว — กดฟังซ้ำหรือตอบเลย!`;

    if (song.blob) {
      setStatus(labelPlay);
      GSC.AudioEngine.playLocalTrack(
        song.blob,
        song.hookSec || 20,
        clipSec,
        () => { if (token === this._playToken) setStatus(labelPlay); },
        () => { if (token === this._playToken) setStatus(labelDone); }
      );
      return;
    }

    const emitPartySongAudio = (src, isPreTrimmed) => {
      if (!GSC.EventBus) return;
      const r = GSC.PartyScoring && GSC.PartyScoring.state && GSC.PartyScoring.state.currentRound;
      GSC.EventBus.emit('party:songAudio', {
        roundId: r ? r.id : '',
        playId: token,
        src: src || null,
        isPreTrimmed: !!isPreTrimmed,
        clipSec: Number(clipSec) || 3,
        isReveal: !!isReveal,
        motif: Array.isArray(song.motif) ? song.motif : null,
        title: isReveal ? (song.title || '') : '',
        artist: isReveal ? (song.artist || '') : ''
      });
    };

    const bundledSrc = GSC.SONG_HOOKS && GSC.SONG_HOOKS[song.id];
    if (bundledSrc) {
      setStatus(labelPlay);
      emitPartySongAudio(bundledSrc, true);
      GSC.AudioEngine.playHookClip(
        bundledSrc,
        true,
        () => { if (token === this._playToken) setStatus(labelPlay); },
        () => { if (token === this._playToken) setStatus(labelDone); },
        () => {
          if (token !== this._playToken) return;
          this._playOnlineFallback(song, token, setStatus, clipSec, isReveal, labelPlay, labelDone);
        },
        clipSec
      );
      return;
    }

    await this._playOnlineFallback(song, token, setStatus, clipSec, isReveal, labelPlay, labelDone);
  },

  async _playOnlineFallback(song, token, setStatus, clipSec, isReveal, labelPlay, labelDone) {
    setStatus(isReveal ? `🎶 กำลังเปิดเฉลยท่อนฮุค ${clipSec} วิ...` : `⏳ กำลังตรวจและโหลดเสียงร้องจริง (${clipSec} วิ)...`);
    const previewUrl = await this.fetchVocalPreview(song);
    if (token !== this._playToken) return;
    if (!isReveal && this.locked) return;

    const emitOnlineAudio = (src) => {
      if (!GSC.EventBus) return;
      const r = GSC.PartyScoring && GSC.PartyScoring.state && GSC.PartyScoring.state.currentRound;
      GSC.EventBus.emit('party:songAudio', {
        roundId: r ? r.id : '',
        playId: token,
        src: src || null,
        isPreTrimmed: false,
        clipSec: Number(clipSec) || 3,
        isReveal: !!isReveal,
        motif: Array.isArray(song.motif) ? song.motif : null,
        title: isReveal ? (song.title || '') : '',
        artist: isReveal ? (song.artist || '') : ''
      });
    };
    if (previewUrl) {
      emitOnlineAudio(previewUrl);
      GSC.AudioEngine.playRemotePreview(
        previewUrl,
        clipSec,
        () => { if (token === this._playToken) setStatus(labelPlay); },
        () => { if (token === this._playToken) setStatus(labelDone); },
        () => {
          if (token !== this._playToken) return;
          setStatus(isReveal ? `🎹 เฉลยทำนองเพลง "${song.title}" (โหมดออฟไลน์)` : '🎹 เล่นทำนองสำรอง (โหมดออฟไลน์)');
          if (song.motif) GSC.AudioEngine.playMotif(song.motif);
        }
      );
    } else {
      emitOnlineAudio(null);
      setStatus(isReveal ? `🎹 เฉลยทำนองเพลง "${song.title}" (ไม่พบพรีวิวที่ตรงเป๊ะ)` : '🎹 เล่นทำนองสำรอง (กันเสียงไม่ตรงเพลง)');
      if (song.motif) GSC.AudioEngine.playMotif(song.motif);
    }
  },

  playHook5s(song, statusCb = null) {
    return this.playHookClip(song, this.getHookSec(song), statusCb, false);
  },

  hideRevealBar() {
    if (this._revealInterval) { clearInterval(this._revealInterval); this._revealInterval = null; }
    const bar = document.getElementById('song-reveal-bar');
    if (bar) bar.classList.add('hidden');
  },

  renderQuiz() {
    this.hideRevealBar();
    if (this._nextTimer) { clearTimeout(this._nextTimer); this._nextTimer = null; }
    if (this.idx >= this.queue.length) return this.finish();
    const s = this.queue[this.idx];
    if (!this.isPreview) GSC.HistoryTracker.markPlayed(s.lang === 'local' ? 'songs_local' : 'songs_global', s.id);
    const clipSec = this.getHookSec(s);
    this.locked = false;
    this.hostChoiceIdx = -1;
    this.listenRound = 1;
    this.hostListenRound = 1;
    this.usedHelpThisQ = false;
    document.getElementById('song-q-progress').textContent = this.isPreview ? '🧪 ทดลอง • เพลงที่ 1 / 1' : `เพลงที่ ${this.idx + 1} / ${this.totalRounds}`;
    document.getElementById('song-q-score').textContent = this.isPreview ? '🧪 ไม่เก็บคะแนน' : `คะแนน: ${this.score}`;
    const catLabels = {
      th_string: '🇹🇭 เพลงไทยสตริง (ฮุค 3 วิ)',
      th_lukthung: '🤠 ลูกทุ่ง/อีสาน/เพื่อชีวิต (ฮุค 3 วิ)',
      en: '🌍 เพลงอังกฤษ (ฮุค 3 วิ)',
      kr: '🇰🇷 เพลงเกาหลี (ฮุค 3 วิ)',
      local: '🎧 MP3 ส่วนตัว'
    };
    const langTag = catLabels[s.cat] || '🎵 เพลงฮิต';
    document.getElementById('song-q-meta').textContent = `${langTag} • ${s.genre} • ยุค ${s.era}`;
    const clueEl = document.getElementById('song-q-clue'); clueEl.textContent = s.clue; GSC.UI.autoFitText(clueEl, 1.04, 0.84);
    const artEl = document.getElementById('song-q-artist-hint');
    artEl.textContent = this.artistRevealed ? 'ศิลปิน: ??? (ใช้สิทธิ์เปิดชื่อศิลปินไปแล้ว)' : 'ศิลปิน: ??? (เปิดได้ 1 ครั้ง/รอบ)';
    artEl.classList.remove('revealed');
    const replayBtn = document.getElementById('btn-song-replay');
    if (replayBtn) { replayBtn.disabled = false; replayBtn.textContent = `🔊 ฟังท่อนฮุค ${clipSec} วิอีกครั้ง`; }
    this.syncLifelineButtons();
    this.updateListenRoundPill();
    if (GSC.EventBus) {
      GSC.EventBus.emit('party:question', {
        gameType: 'song',
        category: langTag,
        title: this.isPreview ? '🧪 ทดลองทายชื่อเพลง (1 เพลง)' : `ทายชื่อเพลง เพลงที่ ${this.idx + 1}/${this.totalRounds}`,
        prompt: s.clue || 'ฟังท่อนฮุคจากจอใหญ่แล้วทายชื่อเพลง!',
        choices: s.choices,
        correctIdx: s.answerIdx,
        durationSec: 15,
        listenRound: 1,
        isPreview: !!this.isPreview
      });
      GSC.EventBus.emit('party:progress', { gameType: 'song', points: 1000, listenRound: 1 });
    }
    const grid = document.getElementById('song-choices-grid'), labels = ['A','B','C','D'];
    grid.innerHTML = s.choices.map((ch, i) => `<button class="quiz-choice-btn" data-idx="${i}" type="button"><span class="qc-badge">${labels[i]}</span><span class="qc-text">${ch}</span></button>`).join('');
    grid.querySelectorAll('.quiz-choice-btn').forEach(btn => { btn.onclick = () => this.answerQuiz(parseInt(btn.dataset.idx, 10), btn); });
    this.playHook5s(s);
    // Auto-replay the hook clip once at the 7s mark so players get a second
    // listen without needing the host to click anything (answers still lock
    // at 15s and the host overlay auto-reveals at 20s via HOST_GRACE_SEC).
    if (this._autoReplayTimer) clearTimeout(this._autoReplayTimer);
    const roundIdxAtSchedule = this.idx;
    this._autoReplayTimer = setTimeout(() => {
      if (this.locked || this.idx !== roundIdxAtSchedule) return;
      this.listenRound = 2;
      this.updateListenRoundPill();
      if (GSC.EventBus) {
        GSC.EventBus.emit('party:progress', { gameType: 'song', points: 550, listenRound: 2 });
      }
      this.replayCue();
    }, 7000);
    const hasOverlayTicker = !!(GSC.PartyHostOverlay && GSC.PartyHostOverlay._roundTickId);
    if (!hasOverlayTicker) {
      this._nextTimer = setTimeout(() => {
        if (!this.locked && this.idx === roundIdxAtSchedule) this.revealQuiz();
      }, 15000);
    }
  },

  replayCue() {
    const s = this.queue[this.idx]; if (!s || this.locked) return;
    this.playHook5s(s);
  },

  playHumHook() {
    const s = this.queue[this.idx]; if (!s) return;
    this.playHook5s(s, (m) => {
      const el = document.getElementById('song-hum-audio-status');
      if (el) el.textContent = m;
    });
  },

  use5050() {
    if (this.used5050 || this.locked) return;
    const s = this.queue[this.idx];
    this.used5050 = true;
    this.usedHelpThisQ = true;
    this.syncLifelineButtons();
    GSC.AudioEngine.playReveal();
    GSC.UI.toast('ใช้สิทธิ์ 50:50 แล้ว (ใช้ได้ 1 ครั้งต่อรอบ)');
    const wrongs = Array.from(document.querySelectorAll('#song-choices-grid .quiz-choice-btn')).filter(b => parseInt(b.dataset.idx,10) !== s.answerIdx);
    GSC.HistoryTracker.shuffle(wrongs).slice(0, 2).forEach(b => { b.disabled = true; b.classList.add('eliminated'); });
  },

  revealArtist() {
    if (this.artistRevealed || this.locked) return;
    const s = this.queue[this.idx];
    this.artistRevealed = true;
    this.usedHelpThisQ = true;
    this.syncLifelineButtons();
    GSC.AudioEngine.playReveal();
    GSC.UI.toast('ใช้สิทธิ์เปิดชื่อศิลปินแล้ว (ใช้ได้ 1 ครั้งต่อรอบ)');
    const artEl = document.getElementById('song-q-artist-hint'); artEl.textContent = `🎤 ศิลปิน: ${s.artist}`; artEl.classList.add('revealed');
  },

  // Host plays along! Clicking before time runs out locks the host's answer silently
  // and NEVER reveals the song name or stops the countdown early.
  updateListenRoundPill() {
    const el = document.getElementById('song-q-round-pill');
    if (!el) return;
    if (this.listenRound === 1) {
      el.textContent = '🎧 รอบที่ 1 • ตอบไวได้คะแนนเต็ม (+30 / สูงสุด 1,000)';
      el.classList.remove('is-round2');
    } else {
      el.textContent = '🔁 รอบที่ 2 • ฟังซ้ำแล้ว คะแนนลด (+15 / สูงสุด 550)';
      el.classList.add('is-round2');
    }
  },

  answerQuiz(chosenIdx, btn) {
    if (this.locked || this.hostChoiceIdx >= 0) return;
    if (typeof chosenIdx !== 'number' || chosenIdx < 0) return;
    this.hostChoiceIdx = chosenIdx;
    this.hostListenRound = this.listenRound || 1;
    if (GSC.PartyHostOverlay && typeof GSC.PartyHostOverlay.recordHostAnswer === 'function') {
      GSC.PartyHostOverlay.recordHostAnswer(chosenIdx);
    } else if (GSC.PartyScoring && typeof GSC.PartyScoring.submitHostAnswer === 'function') {
      GSC.PartyScoring.submitHostAnswer(chosenIdx);
    }
    document.querySelectorAll('#song-choices-grid .quiz-choice-btn').forEach(b => {
      b.disabled = true;
    });
    GSC.AudioEngine.playTap();
    GSC.NativeBridge.vibrate('tap');
    if (GSC.UI) GSC.UI.toast('🔒 บันทึกคำตอบพิธีกรแล้ว! รอหมดเวลาเฉลยพร้อมทุกคน');
  },

  // Called ONLY when the 15s countdown reaches 0!
  revealQuiz() {
    if (this.locked) return;
    this.locked = true;
    this.syncLifelineButtons();
    const replayBtn = document.getElementById('btn-song-replay');
    if (replayBtn) replayBtn.disabled = true;

    const s = this.queue[this.idx];
    if (!s) return;
    const chosenIdx = this.hostChoiceIdx;
    const hostPicked = chosenIdx >= 0;
    const ok = hostPicked && chosenIdx === s.answerIdx;
    document.querySelectorAll('#song-choices-grid .quiz-choice-btn').forEach(b => {
      const bi = parseInt(b.dataset.idx, 10);
      b.disabled = true;
      if (bi === s.answerIdx) b.classList.add('is-correct');
      else if (hostPicked && bi === chosenIdx && !ok) b.classList.add('is-wrong');
    });
    if (ok) {
      this.streak++; this.correctCount++;
      const isR1 = this.hostListenRound === 1;
      const pts = isR1 ? (this.usedHelpThisQ ? 20 : 30) : (this.usedHelpThisQ ? 10 : 15);
      this.score += pts;
      GSC.AudioEngine.playCorrect(this.streak); GSC.NativeBridge.vibrate('correct'); GSC.VfxEngine.floatScore(`+${pts} (${isR1 ? 'รอบ 1!' : 'รอบ 2'})`, isR1 ? '#80ff9f' : '#ffd43b'); GSC.VfxEngine.burst(28);
      if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'yellow');
    } else if (hostPicked) {
      this.streak = 0; GSC.AudioEngine.playWrong(); if (GSC.MascotDirector) GSC.MascotDirector.react('shock', 'green'); GSC.NativeBridge.vibrate('bomb'); GSC.VfxEngine.shake(false);
    } else {
      GSC.AudioEngine.playCorrect(2); GSC.VfxEngine.burst(22);
      if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'yellow');
    }
    document.getElementById('song-q-score').textContent = this.isPreview ? '🧪 ไม่เก็บคะแนน' : `คะแนน: ${this.score}`;
    const artEl = document.getElementById('song-q-artist-hint');
    artEl.textContent = `✅ เฉลย: ${s.title} — ${s.artist} (ยุค ${s.era})`;
    artEl.classList.add('revealed');

    // Play 7-second Reveal Hook Audio + Live Countdown Bar + Skip Next Button!
    const revealSec = this.REVEAL_SEC;
    this.playHookClip(s, revealSec, null, true);

    const bar = document.getElementById('song-reveal-bar');
    const txt = document.getElementById('song-reveal-countdown');
    const fill = document.getElementById('song-reveal-fill');
    if (bar) bar.classList.remove('hidden');
    let remain = revealSec;
    if (txt) txt.textContent = `🎶 เฉลยท่อนฮุค 7 วิ (${remain}s)...`;
    if (fill) fill.style.width = '100%';

    if (this._revealInterval) clearInterval(this._revealInterval);
    const startedAt = Date.now();
    this._revealInterval = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      const left = Math.max(0, Math.ceil(revealSec - elapsed));
      const pct = Math.max(0, Math.min(100, ((revealSec - elapsed) / revealSec) * 100));
      if (txt) txt.textContent = left > 0 ? `🎶 เฉลยท่อนฮุค 7 วิ (${left}s)...` : '✅ จบท่อนเฉลยแล้ว!';
      if (fill) fill.style.width = `${pct.toFixed(1)}%`;
      if (elapsed >= revealSec) {
        clearInterval(this._revealInterval);
        this._revealInterval = null;
      }
    }, 120);

    if (this._nextTimer) clearTimeout(this._nextTimer);
    this._nextTimer = setTimeout(() => {
      this.skipRevealAndNext();
    }, revealSec * 1000 + 350);
  },

  skipRevealAndNext() {
    this._playToken++;
    this.hideRevealBar();
    if (this._nextTimer) { clearTimeout(this._nextTimer); this._nextTimer = null; }
    GSC.AudioEngine.stopLocalTrack();
    GSC.AudioEngine.stopRemotePreview();
    if (GSC.EventBus) GSC.EventBus.emit('party:songAudioStop');
    this.idx++;
    this.renderQuiz();
  },

  renderHum() {
    if (this.idx >= this.queue.length) return this.finish();
    this._playToken++;
    GSC.AudioEngine.stopLocalTrack();
    GSC.AudioEngine.stopRemotePreview();
    const s = this.queue[this.idx];
    if (!this.isPreview) GSC.HistoryTracker.markPlayed(s.lang === 'local' ? 'songs_local' : 'songs_global', s.id);
    const clipSec = this.getHookSec(s);
    document.getElementById('song-hum-progress').textContent = `โจทย์ที่ ${this.idx + 1} / ${this.totalRounds}`;
    document.getElementById('song-hum-score').textContent = `คะแนน: ${this.score}`;
    document.getElementById('song-hum-title').textContent = s.title;
    document.getElementById('song-hum-artist').textContent = `ศิลปิน: ${s.artist} (${s.genre} • ${s.era})`;
    document.getElementById('song-hum-rule').textContent = s.humRule;
    const hBtn = document.getElementById('btn-song-hum-hook');
    if (hBtn) hBtn.textContent = `🔊 แอบฟังท่อนฮุค ${clipSec} วิ`;
    const st = document.getElementById('song-hum-audio-status');
    if (st) st.textContent = `กดแอบฟังท่อนฮุค ${clipSec} วิเพื่อจำทำนองก่อนฮัมได้`;
    document.getElementById('song-hum-card').classList.remove('secret-hidden');
  },

  answerHum(ok) {
    this._playToken++;
    GSC.AudioEngine.stopLocalTrack();
    GSC.AudioEngine.stopRemotePreview();
    if (ok) { this.score += 20; this.correctCount++; GSC.AudioEngine.playCorrect(2); GSC.NativeBridge.vibrate('correct'); GSC.VfxEngine.floatScore('+20', '#80ff9f'); GSC.VfxEngine.burst(24); }
    else { GSC.AudioEngine.playPass(); GSC.NativeBridge.vibrate('pass'); }
    this.idx++; this.renderHum();
  },

  finish() {
    this.cleanup();
    GSC.AudioEngine.playFinish(); GSC.VfxEngine.burst(65); this.showPanel('done');
    if (this.isPreview) {
      document.getElementById('song-done-score').textContent = '🧪 ทดลอง';
      document.getElementById('song-done-meta').textContent = 'จบการทดลอง 1 เพลง (ไม่เก็บคะแนน) • พร้อมเล่นจริงกดปุ่มด้านล่างได้เลย!';
    } else {
      document.getElementById('song-done-score').textContent = String(this.score);
      document.getElementById('song-done-meta').textContent = `ทายถูก ${this.correctCount} จาก ${this.totalRounds} เพลง`;
      if (GSC.App && GSC.App.recordPartyPoints) GSC.App.recordPartyPoints('ทายชื่อเพลง', this.score, this.correctCount);
    }
  },

  cleanup() {
    this._playToken++;
    this.hideRevealBar();
    if (this._autoReplayTimer) { clearTimeout(this._autoReplayTimer); this._autoReplayTimer = null; }
    if (this._nextTimer) { clearTimeout(this._nextTimer); this._nextTimer = null; }
    GSC.AudioEngine.stopLocalTrack();
    GSC.AudioEngine.stopRemotePreview();
    if (GSC.EventBus) GSC.EventBus.emit('party:songAudioStop');
  }
};
