window.GSC = window.GSC || {};
GSC.NativeBridge = {
  isAndroid() { return typeof window.AndroidBridge !== 'undefined'; },
  getPartyJoinUrl(roomCode) {
    try {
      if (this.isAndroid() && typeof window.AndroidBridge.getPartyJoinUrl === 'function') {
        return String(window.AndroidBridge.getPartyJoinUrl(String(roomCode || '')) || '');
      }
    } catch (_) {}
    return '';
  },
  toShareableImageUrl(url) {
    const source = String(url || '');
    if (!source || !this.isAndroid() || typeof window.AndroidBridge.getPartyAssetUrl !== 'function') return source;
    try {
      const parsed = new URL(source, window.location.href);
      const prefix = '/assets/www/';
      if (parsed.hostname === 'appassets.androidplatform.net' && parsed.pathname.startsWith(prefix)) {
        const assetPath = decodeURIComponent(parsed.pathname.slice(prefix.length));
        return String(window.AndroidBridge.getPartyAssetUrl(assetPath) || source);
      }
    } catch (_) {}
    return source;
  },
  hasNativeTilt() { try { return this.isAndroid() && window.AndroidBridge.hasTiltSensor(); } catch (_) { return false; } },
  configureTilt(triggerDeg, inverted) {
    try { if (this.isAndroid() && typeof window.AndroidBridge.configureTilt === 'function') window.AndroidBridge.configureTilt(Number(triggerDeg) || 28, !!inverted); } catch (_) {}
  },
  setOrientation(mode) {
    if (this.isAndroid()) window.AndroidBridge.setOrientation(mode);
    else if (screen.orientation && screen.orientation.lock) screen.orientation.lock(mode === 'landscape' ? 'landscape' : 'portrait').catch(() => {});
  },
  setImmersive(enabled) { try { if (this.isAndroid()) window.AndroidBridge.setImmersive(!!enabled); } catch (_) {} },
  startTilt() { try { return this.isAndroid() && window.AndroidBridge.startTiltSensor() === true; } catch (_) { return false; } },
  stopTilt() { try { if (this.isAndroid()) window.AndroidBridge.stopTiltSensor(); } catch (_) {} },
  recalibrate() { try { if (this.isAndroid()) window.AndroidBridge.recalibrateTilt(); } catch (_) {} },
  vibrate(type) {
    if (GSC.AudioEngine && !GSC.AudioEngine.sfxEnabled) return;
    if (this.isAndroid()) { try { window.AndroidBridge.vibrate(type); } catch (_) {} }
    else if (navigator.vibrate) {
      const map = { correct: [40,30,70], pass: 60, fever: [40,25,40,25,80], bomb: [120,40,120], tick: 20, tap: 15 };
      navigator.vibrate(map[type] || 25);
    }
  },
  _fetchJsonp(url, timeoutMs = 7500) {
    return new Promise((resolve) => {
      if (typeof document === 'undefined') return resolve(null);
      const cbName = `__gsc_jsonp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const script = document.createElement('script');
      let done = false;
      const cleanup = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      };
      const timer = setTimeout(() => { cleanup(); resolve(null); }, timeoutMs);
      window[cbName] = (data) => { cleanup(); resolve(data || null); };
      script.onerror = () => { cleanup(); resolve(null); };
      const sep = url.includes('?') ? '&' : '?';
      const isDeezer = url.includes('api.deezer.com');
      script.src = isDeezer
        ? `${url}${sep}output=jsonp&callback=${cbName}`
        : `${url}${sep}callback=${cbName}`;
      script.async = true;
      document.head.appendChild(script);
    });
  },
  async fetchJson(url) {
    if (!url) return null;
    if (this.isAndroid() && typeof window.AndroidBridge.fetchJson === 'function') {
      try {
        const raw = window.AndroidBridge.fetchJson(String(url));
        if (raw && raw.trim().startsWith('{')) return JSON.parse(raw);
      } catch (_) {}
    }
    if (typeof location !== 'undefined' && (location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
      try {
        const pRes = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`);
        if (pRes && pRes.ok) return await pRes.json();
      } catch (_) {}
    }
    if (url.includes('api.deezer.com') || url.includes('itunes.apple.com')) {
      const jp = await this._fetchJsonp(url);
      if (jp) return jp;
    }
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (t) clearTimeout(t);
      if (res && res.ok) return await res.json();
    } catch (_) {}
    return null;
  },
  saveImage(dataUrl, filename) {
    if (this.isAndroid()) window.AndroidBridge.saveImageBase64(dataUrl, filename);
    else {
      const a = document.createElement('a'); a.href = dataUrl; a.download = filename; a.click();
      GSC.UI.toast('ดาวน์โหลดภาพสรุปเรียบร้อย!');
    }
  }
};

GSC.DeckStore = {
  KEY: 'gang_sam_cha_custom_decks_v1',
  IDB_PREFIX: 'idb:deckimg:',
  _imgCache: Object.create(null),
  _migratedCount: 0,
  _idbReady: false,

  getCustomDecks() { try { return JSON.parse(localStorage.getItem(this.KEY) || '[]'); } catch { return []; } },
  saveCustomDecks(list) { localStorage.setItem(this.KEY, JSON.stringify(list)); },
  getAllDecks() { return [...this.getCustomDecks(), ...(window.BUILTIN_DECKS || [])]; },
  findById(id) { return this.getAllDecks().find(d => d.id === id); },

  resolveImage(src, fallback = 'images/ui/icon_star.webp') {
    if (!src) return fallback;
    if (typeof src === 'string' && src.startsWith(this.IDB_PREFIX)) {
      const key = src.slice(this.IDB_PREFIX.length);
      return this._imgCache[key] || fallback;
    }
    return src;
  },

  async _storeImageInDB(imgKey, dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
    if (!GSC.MediaDB) return dataUrl;
    const ok = await GSC.MediaDB.put('customDeckImages', { id: imgKey, dataUrl, updatedAt: Date.now() });
    if (ok) {
      this._imgCache[imgKey] = dataUrl;
      return this.IDB_PREFIX + imgKey;
    }
    return dataUrl;
  },

  async initAndMigrate() {
    if (!GSC.MediaDB) return { migrated: 0, cached: 0 };
    const db = await GSC.MediaDB.open();
    this._idbReady = !!db;
    if (!db) return { migrated: 0, cached: 0 };

    const allImgs = await GSC.MediaDB.getAll('customDeckImages');
    this._imgCache = Object.create(null);
    allImgs.forEach(rec => {
      if (rec && rec.id && rec.dataUrl) this._imgCache[rec.id] = rec.dataUrl;
    });

    const decks = this.getCustomDecks();
    let changed = false;
    let migrated = 0;

    for (const deck of decks) {
      if (!deck || !deck.id) continue;
      if (typeof deck.coverImg === 'string' && deck.coverImg.startsWith('data:image/')) {
        const key = `${deck.id}__cover`;
        const ref = await this._storeImageInDB(key, deck.coverImg);
        if (ref !== deck.coverImg) { deck.coverImg = ref; changed = true; migrated++; }
      }
      if (Array.isArray(deck.words)) {
        for (let i = 0; i < deck.words.length; i++) {
          const w = deck.words[i];
          if (w && typeof w.customImg === 'string' && w.customImg.startsWith('data:image/')) {
            const key = `${deck.id}__w${i}_${Date.now().toString(36)}`;
            const ref = await this._storeImageInDB(key, w.customImg);
            if (ref !== w.customImg) { w.customImg = ref; changed = true; migrated++; }
          }
        }
      }
    }

    if (changed) {
      try { this.saveCustomDecks(decks); } catch (_) {}
    }
    this._migratedCount = migrated;
    return { migrated, cached: Object.keys(this._imgCache).length };
  },

  async _offloadDeckImages(deckObj) {
    const cloned = {
      ...deckObj,
      words: (deckObj.words || []).map(w => ({ ...w }))
    };
    if (this._idbReady) {
      const keepKeys = new Set();
      let firstWordRef = null;
      for (let i = 0; i < cloned.words.length; i++) {
        const w = cloned.words[i];
        if (typeof w.customImg === 'string' && w.customImg.startsWith('data:image/')) {
          const key = `${cloned.id}__w${i}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
          w.customImg = await this._storeImageInDB(key, w.customImg);
        }
        if (typeof w.customImg === 'string' && w.customImg.startsWith(this.IDB_PREFIX)) {
          keepKeys.add(w.customImg.slice(this.IDB_PREFIX.length));
          if (!firstWordRef) firstWordRef = w.customImg;
        }
      }
      if (typeof cloned.coverImg === 'string' && cloned.coverImg.startsWith('data:image/')) {
        if (firstWordRef) {
          cloned.coverImg = firstWordRef;
        } else {
          const ckey = `${cloned.id}__cover`;
          cloned.coverImg = await this._storeImageInDB(ckey, cloned.coverImg);
          keepKeys.add(ckey);
        }
      } else if (typeof cloned.coverImg === 'string' && cloned.coverImg.startsWith(this.IDB_PREFIX)) {
        keepKeys.add(cloned.coverImg.slice(this.IDB_PREFIX.length));
      }

      const prefix = `${cloned.id}__`;
      for (const k of Object.keys(this._imgCache)) {
        if (k.startsWith(prefix) && !keepKeys.has(k)) {
          await GSC.MediaDB.del('customDeckImages', k);
          delete this._imgCache[k];
        }
      }
    }
    return cloned;
  },

  async saveDeckAsync(deckObj) {
    const prepared = await this._offloadDeckImages(deckObj);
    const list = this.getCustomDecks();
    const idx = list.findIndex(d => d.id === prepared.id);
    if (idx >= 0) list[idx] = prepared;
    else list.unshift(prepared);
    this.saveCustomDecks(list);
    return prepared;
  },

  async importDeckAsync(parsed) {
    const deckObj = {
      ...parsed,
      id: `custom_${Date.now()}`,
      isCustom: true,
      coverImg: parsed.coverImg || 'images/ui/emblem-crown.webp',
      cardGrad: parsed.cardGrad || 'linear-gradient(145deg,#10b981,#0c4a6e)',
      words: Array.isArray(parsed.words) ? parsed.words : []
    };
    return await this.saveDeckAsync(deckObj);
  },

  async deleteDeckAsync(deckId) {
    const next = this.getCustomDecks().filter(x => x.id !== deckId);
    this.saveCustomDecks(next);
    if (this._idbReady && GSC.MediaDB) {
      const prefix = `${deckId}__`;
      await GSC.MediaDB.deleteByPrefix('customDeckImages', prefix);
      for (const k of Object.keys(this._imgCache)) {
        if (k.startsWith(prefix)) delete this._imgCache[k];
      }
    }
  },

  exportDeck(deckId) {
    const d = this.getCustomDecks().find(x => x.id === deckId);
    if (!d) return null;
    return {
      ...d,
      coverImg: this.resolveImage(d.coverImg, 'images/ui/emblem-crown.webp'),
      words: (d.words || []).map(w => ({
        ...w,
        customImg: w.customImg ? this.resolveImage(w.customImg, null) : null
      }))
    };
  },

  getStorageStats() {
    return {
      idbReady: this._idbReady,
      imageCount: Object.keys(this._imgCache).length,
      migratedCount: this._migratedCount
    };
  }
};

GSC.SettingsStore = {
  KEY: 'gang_sam_cha_settings_v4',
  defaults() {
    return {
      gyroTriggerDeg: 28, gyroInvert: false, sfxEnabled: true, bgmEnabled: true, cafeMode: false, stageTheme: 'auto', roomMode: false, reduceMotion: false,
      nightGames: 0, nightCorrect: 0, nightPasses: 0, nightMillionaireBest: 0, nightHazardBites: 0,
      // Only used inside the Android app: the public website address (e.g. your GitHub Pages
      // link) where player.html/mc.html actually live, since the app's own in-app address
      // isn't reachable from a guest's phone. Unused on the website itself.
      partyWebBase: ''
    };
  },
  load() {
    try { return { ...this.defaults(), ...JSON.parse(localStorage.getItem(this.KEY) || '{}') }; }
    catch { return this.defaults(); }
  },
  save(data) { try { localStorage.setItem(this.KEY, JSON.stringify(data)); } catch (_) {} }
};

GSC.PartyStore = {
  KEY: 'gang_sam_cha_party_roster_v4',
  IDB_PREFIX: 'idb:partyavi:',
  _avatarCache: Object.create(null),
  ANIMAL_AVATARS: [
    { id: 'capybara', name: 'คาปิบาร่า',  emoji: '🦫', src: 'images/avatars/animal_capybara.webp' },
    { id: 'cat',      name: 'แมวส้ม',     emoji: '🐈', src: 'images/avatars/animal_cat.webp' },
    { id: 'shiba',    name: 'หมาชิบะ',    emoji: '🐕', src: 'images/avatars/animal_shiba.webp' },
    { id: 'redpanda', name: 'แพนด้าแดง',  emoji: '🦊', src: 'images/avatars/animal_redpanda.webp' },
    { id: 'penguin',  name: 'เพนกวิน',    emoji: '🐧', src: 'images/avatars/animal_penguin.webp' },
    { id: 'elephant', name: 'ช้างไทย',    emoji: '🐘', src: 'images/avatars/animal_elephant.webp' },
    { id: 'rabbit',   name: 'กระต่ายน้อย', emoji: '🐰', src: 'images/avatars/animal_rabbit.webp' },
    { id: 'hippo',    name: 'ฮิปโปแคระ',  emoji: '🦛', src: 'images/avatars/animal_hippo.webp' }
  ],
  MASCOT_AVATARS: [
    { id: 'm_green',  name: 'เขียวจอมมั่ว',  emoji: '🟢', src: 'images/avatars/mascot_green.webp' },
    { id: 'm_yellow', name: 'เหลืองสายเดา',  emoji: '🟡', src: 'images/avatars/mascot_yellow.webp' },
    { id: 'm_pink',   name: 'ชมพูจับโป๊ะ',  emoji: '🩷', src: 'images/avatars/mascot_pink.webp' }
  ],
  LEGACY_MASCOT_MAP: {
    'images/mascots/green.png': 'images/avatars/mascot_green.webp',
    'images/mascots/green_idle.png': 'images/avatars/mascot_green.webp',
    'images/mascots/yellow.png': 'images/avatars/mascot_yellow.webp',
    'images/mascots/yellow_idle.png': 'images/avatars/mascot_yellow.webp',
    'images/mascots/pink.png': 'images/avatars/mascot_pink.webp',
    'images/mascots/pink_idle.png': 'images/avatars/mascot_pink.webp',
    'images/mascots/trio-icon.png': 'images/avatars/mascot_green.webp'
  },
  defaults() {
    return {
      activeIdx: 0,
      players: [
        { name: 'ทีมเขียวจอมมั่ว', score: 0, bites: 0, avatar: 'images/avatars/mascot_green.webp' },
        { name: 'ทีมเหลืองสายเดา', score: 0, bites: 0, avatar: 'images/avatars/mascot_yellow.webp' },
        { name: 'ทีมชมพูจับโป๊ะ', score: 0, bites: 0, avatar: 'images/avatars/mascot_pink.webp' }
      ]
    };
  },
  normalizeAvatarRef(ref) {
    if (!ref || typeof ref !== 'string') return 'images/avatars/mascot_green.webp';
    return this.LEGACY_MASCOT_MAP[ref] || ref;
  },
  resolveAvatar(ref) {
    const norm = this.normalizeAvatarRef(ref);
    if (norm.startsWith(this.IDB_PREFIX)) {
      const id = norm.slice(this.IDB_PREFIX.length);
      return this._avatarCache[id] || 'images/avatars/animal_capybara.webp';
    }
    return norm;
  },
  async initAvatars(partyData) {
    if (GSC.MediaDB) {
      const rows = await GSC.MediaDB.getAll('partyAvatars');
      rows.forEach(r => { if (r && r.id && r.dataUrl) this._avatarCache[r.id] = r.dataUrl; });
    }
    if (!partyData || !Array.isArray(partyData.players)) return;
    let dirty = false;
    for (const p of partyData.players) {
      if (!p) continue;
      if (p.avatar && this.LEGACY_MASCOT_MAP[p.avatar]) {
        p.avatar = this.LEGACY_MASCOT_MAP[p.avatar];
        dirty = true;
      } else if (p.avatar && typeof p.avatar === 'string' && p.avatar.startsWith('data:image/')) {
        const ref = await this.saveCustomAvatar(p.avatar);
        if (ref) { p.avatar = ref; dirty = true; }
      }
    }
    if (dirty) this.save(partyData);
  },
  async saveCustomAvatar(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const id = `avi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this._avatarCache[id] = dataUrl;
    if (GSC.MediaDB) {
      const ok = await GSC.MediaDB.put('partyAvatars', { id, dataUrl, updatedAt: Date.now() });
      if (ok) return this.IDB_PREFIX + id;
    }
    return dataUrl;
  },
  load() {
    try {
      const parsed = JSON.parse(localStorage.getItem(this.KEY) || 'null');
      if (parsed && Array.isArray(parsed.players) && parsed.players.length >= 2) {
        parsed.players.forEach(p => { if (p) p.avatar = this.normalizeAvatarRef(p.avatar); });
        return parsed;
      }
      return this.defaults();
    } catch { return this.defaults(); }
  },
  save(data) { try { localStorage.setItem(this.KEY, JSON.stringify(data)); } catch (_) {} },
  addPoints(data, pts, advanceTurn = true) {
    if (!data || !data.players.length) return null;
    const cur = data.players[data.activeIdx % data.players.length];
    cur.score = Math.max(0, (cur.score || 0) + (pts || 0));
    if (advanceTurn) data.activeIdx = (data.activeIdx + 1) % data.players.length;
    this.save(data);
    return cur;
  }
};

GSC.UI = {
  _t: null,
  toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._t);
    this._t = setTimeout(() => el.classList.remove('show'), 2500);
  },
  autoFitText(el, maxRem = 1.15, minRem = 0.78) {
    if (!el) return;
    const len = (el.textContent || '').trim().length;
    let size = maxRem;
    if (len > 110) size = minRem;
    else if (len > 75) size = minRem + (maxRem - minRem) * 0.3;
    else if (len > 45) size = minRem + (maxRem - minRem) * 0.65;
    el.style.fontSize = `${size.toFixed(2)}rem`;
  }
};
