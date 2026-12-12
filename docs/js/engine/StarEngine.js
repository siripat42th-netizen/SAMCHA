window.GSC = window.GSC || {};
GSC.StarEngine = {
  region: 'all', selectedRegions: ['all'], revealMode: 'tiles', zoomOrigin: { x: 0.86, y: 0.12 }, queue: [], reservePool: [], idx: 0, score: 0, correctCount: 0, totalRounds: 10, locked: false,
  openedTiles: new Set(), revealStep: 1, currentImg: null, customStarPhotos: {}, _imgToken: 0, _imgCache: {},
  mgrFilter: 'all', mgrQuery: '', _pendingUploadId: null, _nextTimer: null, _autoRevealTimer: null, _finished: false, currentChoices: [],

  async loadCustomPhotos() {
    const list = await GSC.MediaDB.getAll('starPhotos'); this.customStarPhotos = {};
    list.forEach(item => { if (item && item.id && item.dataUrl) this.customStarPhotos[item.id] = item.dataUrl; });
    this.updatePhotoStatus();
  },
  hasLocalPhoto(star) {
    if (!star) return false;
    return !!(this.customStarPhotos[star.id] || (GSC.STAR_PHOTOS && GSC.STAR_PHOTOS[star.id]));
  },
  getLocalPhotoSrc(star) {
    if (!star) return null;
    return this.customStarPhotos[star.id] || (GSC.STAR_PHOTOS && GSC.STAR_PHOTOS[star.id]) || null;
  },
  updatePhotoStatus() {
    const pill = document.getElementById('star-photo-status-pill');
    if (!pill) return;
    const all = GSC.STARS || [];
    const customCount = Object.keys(this.customStarPhotos).length;
    const readyCount = all.filter(s => this.hasLocalPhoto(s)).length;
    pill.textContent = `📸 ภาพดารา-นักร้องในเครื่อง: ${readyCount}/${all.length} คน` + (customCount ? ` (เพิ่มเอง ${customCount})` : ' • โหลดออนไลน์อัตโนมัติ (ตรวจใบหน้าตรงคน)');
  },
  // Same safety net as Song/Millionaire: if the host lets time run out instead of
  // clicking a choice, PartyHostOverlay force-reveals the round for the phones after
  // HOST_GRACE_SEC.star - sync this screen too by running the normal answer/reveal
  // path. Use the room's actual majority-voted choice (same helper Millionaire/Song
  // use) rather than always "nobody picked": getMajorityChoice() maps that choice
  // index back to this game's own choice id, falling back to an id that can never
  // match a real star.id when nobody answered (legacy single-device behavior).
  _partySyncReady: false,
  _initPartySync() {
    if (this._partySyncReady) return;
    this._partySyncReady = true;
    if (GSC.EventBus) {
      GSC.EventBus.on('party:hostAutoReveal', (payload) => {
        if (!payload || payload.gameType !== 'star') return;
        if (this.locked) return;
        this.revealAnswer();
      });
    }
  },
  async openSetup() {
    GSC.SceneManager.go('star');
    this.cleanup();
    await this.loadCustomPhotos();
    this.updatePoolCountPreview();
    this.showPanel('setup');
  },
  showPanel(panel) {
    ['setup','play','done'].forEach(p => {
      const el = document.getElementById(`star-${p}-pane`);
      if (el) el.classList.toggle('hidden', panel !== p);
    });
  },
  getFilteredStars(regions) {
    const list = Array.isArray(regions) ? regions : (regions ? [regions] : this.selectedRegions);
    const active = (list && list.length) ? list : ['all'];
    const all = GSC.STARS || [];
    if (active.includes('all')) return all;
    return all.filter(s => active.includes(s.region));
  },
  updatePoolCountPreview() {
    const el = document.getElementById('star-pool-preview');
    if (!el) return;
    const pool = this.getFilteredStars(this.selectedRegions);
    const names = { all: 'รวมทั้งหมด', actor: 'ดาราไทย', singer: 'นักร้องไทย', inter: 'ซุปตาร์ต่างชาติ' };
    const tag = this.selectedRegions.includes('all') ? 'รวมทั้งหมด' : this.selectedRegions.map(r => names[r] || r).join(' + ');
    el.textContent = `⭐ กลุ่มที่เลือก: ${tag} (${pool.length.toLocaleString()} คน)`;
  },
  start(region, revealMode, isPreview = false) {
    this._initPartySync();
    this.cleanup();
    this.isPreview = !!isPreview;
    if (Array.isArray(region)) {
      this.selectedRegions = region.length ? [...region] : ['all'];
      this.region = this.selectedRegions.length === 1 ? this.selectedRegions[0] : this.selectedRegions.join('+');
    } else if (region) {
      this.selectedRegions = [region];
      this.region = region;
    }
    this.revealMode = revealMode || this.revealMode;
    this.idx = 0; this.score = 0; this.correctCount = 0; this.locked = false; this._finished = false;
    const pool = this.getFilteredStars(this.selectedRegions);
    // Prioritize local photos first if offline, otherwise smart non-repeating order with large reserve buffer
    const ordered = GSC.HistoryTracker.orderSmart('stars_global', pool, s => s.id);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      ordered.sort((a, b) => (this.hasLocalPhoto(b) ? 1 : 0) - (this.hasLocalPhoto(a) ? 1 : 0));
    }
    this.totalRounds = this.isPreview ? Math.min(1, ordered.length) : Math.min(10, ordered.length);
    this.queue = ordered.slice(0, this.totalRounds);
    this.reservePool = ordered.slice(this.totalRounds);
    GSC.AudioEngine.playFever();
    this.showPanel('play');
    this.renderStar();
  },
  // Steeper progressive reveal penalties across ALL 3 modes (tiles / zoom / pixel)
  TILE_POINTS: [100, 82, 65, 50, 38, 28, 20, 14, 10, 7, 5],
  STEP_POINTS: [100, 62, 34, 15, 5],

  potentialPoints() {
    if (this.revealMode === 'tiles') {
      const extraOpens = Math.max(0, this.openedTiles.size - 1);
      const idx = Math.min(extraOpens, this.TILE_POINTS.length - 1);
      return this.TILE_POINTS[idx];
    }
    const idx = Math.max(0, Math.min(this.revealStep - 1, this.STEP_POINTS.length - 1));
    return this.STEP_POINTS[idx];
  },

  nextStepDrop() {
    if (this.revealMode === 'tiles') {
      const cur = this.potentialPoints();
      const extraNext = Math.min(Math.max(0, this.openedTiles.size), this.TILE_POINTS.length - 1);
      return Math.max(0, cur - this.TILE_POINTS[extraNext]);
    }
    if (this.revealStep >= this.STEP_POINTS.length) return 0;
    return Math.max(0, this.STEP_POINTS[this.revealStep - 1] - this.STEP_POINTS[this.revealStep]);
  },

  // 0 = just started (most obscured), 1 = fully clear. Mirrors whichever reveal mode is
  // actually driving potentialPoints() above, so a phone showing the same photo can blur/
  // sharpen it in step with the host's own tile/zoom/pixel reveal in real time.
  revealFraction() {
    if (this.revealMode === 'tiles') {
      const opens = Math.max(0, this.openedTiles.size - 1);
      return Math.max(0, Math.min(1, opens / (this.TILE_POINTS.length - 1)));
    }
    const idx = Math.max(0, Math.min(this.revealStep - 1, this.STEP_POINTS.length - 1));
    return Math.max(0, Math.min(1, idx / (this.STEP_POINTS.length - 1)));
  },

  broadcastRevealProgress() {
    if (GSC.EventBus) {
      GSC.EventBus.emit('party:progress', {
        gameType: 'star',
        points: this.potentialPoints(),
        revealPct: this.revealFraction(),
        // Raw per-mode reveal data so a phone can mirror the EXACT visual (which tiles are
        // open; which of the 5 zoom/pixel steps) instead of only a generic 0-1 blur amount -
        // revealPct above stays as a fallback for any other mode this might run under.
        openedTiles: this.revealMode === 'tiles' ? Array.from(this.openedTiles) : undefined,
        revealStep: this.revealMode !== 'tiles' ? this.revealStep : undefined,
        zoomOrigin: this.revealMode === 'zoom' ? this.zoomOrigin : undefined
      });
    }
  },

  updateRevealButtonLabel() {
    const btnMore = document.getElementById('btn-star-step');
    if (btnMore) btnMore.classList.add('hidden');
    return;
    const isTiles = this.revealMode === 'tiles';
    const maxStep = this.STEP_POINTS.length;
    if (this.revealStep >= maxStep) {
      btnMore.disabled = true;
      btnMore.textContent = this.revealMode === 'zoom'
        ? `🔍 ซูมออกสุดแล้ว (เหลือ +${this.potentialPoints()} แต้ม)`
        : `✨ ชัดเต็มร้อยแล้ว (เหลือ +${this.potentialPoints()} แต้ม)`;
    } else {
      const drop = this.nextStepDrop();
      btnMore.disabled = false;
      btnMore.textContent = this.revealMode === 'zoom'
        ? `🔍 ซูมออกอีกนิด (-${drop} แต้ม)`
        : `✨ ลดโมเสกให้ชัดขึ้น (-${drop} แต้ม)`;
    }
  },

  updatePtsPill() {
    const el = document.getElementById('star-pts-pill');
    if (!el) return;
    const pts = this.potentialPoints();
    el.textContent = `รางวัลข้อนี้: +${pts} (เปิดอัตโนมัติ ไม่มีตัวช่วย)`;
  },

  // Strict image validator: reject SVG/logo/flag/map/tiny/banner/non-portrait irrelevant images!
  isLikelyPersonPortrait(im, url) {
    if (!im || !im.naturalWidth || !im.naturalHeight) return false;
    if (im.naturalWidth < 120 || im.naturalHeight < 120) return false;
    const ratio = im.naturalWidth / im.naturalHeight;
    // Reject extreme wide banners/logos or ultra-thin strips
    if (ratio > 1.85 || ratio < 0.42) return false;
    if (url && /(logo|icon|flag|map|coat_of_arms|signature|autograph|emblem|placeholder|default|no_image|\.svg)/i.test(url)) {
      return false;
    }
    return true;
  },

  normName(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9\u0E00-\u0E7F]/g, '');
  },

  async resolveStarImage(star, token) {
    if (!star) return null;
    if (this._imgCache[star.id]) return this._imgCache[star.id];

    const tryLoad = (url, skipStrict = false) => new Promise((res) => {
      const im = new Image();
      let done = false;
      const finish = (v) => { if (!done) { done = true; clearTimeout(guard); res(v); } };
      const guard = setTimeout(() => finish(null), 5500);
      im.onload = () => finish((skipStrict || this.isLikelyPersonPortrait(im, url)) ? im : null);
      im.onerror = () => finish(null);
      im.src = url;
    });

    if (this.customStarPhotos[star.id]) {
      const im = await tryLoad(this.customStarPhotos[star.id], true);
      if (im && token === this._imgToken) { this._imgCache[star.id] = im; return im; }
    }
    const manifestSrc = (GSC.STAR_PHOTOS && GSC.STAR_PHOTOS[star.id]) || null;
    if (manifestSrc) {
      const im = await tryLoad(manifestSrc, true);
      if (im && token === this._imgToken) { this._imgCache[star.id] = im; return im; }
    }

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      // 1. Wikipedia REST Summary (English first for international stars, Thai first for Thai stars)
      const wikiEndpoints = [];
      if (star.region === 'inter') {
        if (star.wikiEn) wikiEndpoints.push(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(star.wikiEn)}`);
        if (star.wikiTh) wikiEndpoints.push(`https://th.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(star.wikiTh)}`);
      } else {
        if (star.wikiTh) wikiEndpoints.push(`https://th.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(star.wikiTh)}`);
        if (star.wikiEn) wikiEndpoints.push(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(star.wikiEn)}`);
      }

      for (const ep of wikiEndpoints) {
        if (token !== this._imgToken) return null;
        try {
          const data = await GSC.NativeBridge.fetchJson(ep);
          if (!data || data.type === 'disambiguation') continue;
          const thumb = (data.thumbnail && data.thumbnail.source) || (data.originalimage && data.originalimage.source);
          if (thumb && !/\.svg(\?|$)/i.test(thumb)) {
            const im = await tryLoad(thumb);
            if (im && token === this._imgToken) { this._imgCache[star.id] = im; return im; }
          }
        } catch (_) {}
      }

      // 2. For singers: Deezer Artist API — verify artist name matches before accepting picture!
      if (star.region === 'singer' || star.kind === 'singer') {
        const queries = Array.from(new Set([star.enName, star.name].filter(Boolean)));
        for (const q of queries) {
          if (token !== this._imgToken) return null;
          try {
            const d = await GSC.NativeBridge.fetchJson(`https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=5`);
            const rows = (d && d.data) || [];
            const targetNorms = [this.normName(star.enName), this.normName(star.name)].filter(Boolean);
            const hit = rows.find(a => {
              if (!a || !(a.picture_xl || a.picture_big)) return false;
              const pic = a.picture_xl || a.picture_big;
              // Skip Deezer generic default grey silhouette (often contains /images/artist//)
              if (/\/artist\/\/|default/i.test(pic)) return false;
              const an = this.normName(a.name);
              return targetNorms.some(t => an === t || (t.length >= 3 && (an.includes(t) || t.includes(an))));
            });
            if (hit) {
              const im = await tryLoad(hit.picture_xl || hit.picture_big);
              if (im && token === this._imgToken) { this._imgCache[star.id] = im; return im; }
            }
          } catch (_) {}
        }
      }
    }
    return null;
  },

  // Coherent Distractors: Match Region + Origin/Kind + Gender + Closest Generation!
  pickCoherentChoices(star) {
    const all = (GSC.STARS || []).filter(x => x.id !== star.id);
    let tier1, tier2, tier3, tier4;
    if (star.region === 'inter') {
      tier1 = all.filter(x => x.region === 'inter' && x.gender === star.gender && x.kind === star.kind && x.origin === star.origin);
      tier2 = all.filter(x => x.region === 'inter' && x.gender === star.gender && x.kind === star.kind && !tier1.includes(x));
      tier3 = all.filter(x => x.region === 'inter' && x.gender === star.gender && !tier1.includes(x) && !tier2.includes(x));
      tier4 = all.filter(x => x.gender === star.gender && !tier1.includes(x) && !tier2.includes(x) && !tier3.includes(x));
    } else {
      tier1 = all.filter(x => x.region === star.region && x.gender === star.gender && x.gen === star.gen && x.sub === star.sub);
      tier2 = all.filter(x => x.region === star.region && x.gender === star.gender && x.gen === star.gen && !tier1.includes(x));
      tier3 = all.filter(x => x.region === star.region && x.gender === star.gender && !tier1.includes(x) && !tier2.includes(x));
      tier4 = all.filter(x => x.gender === star.gender && !tier1.includes(x) && !tier2.includes(x) && !tier3.includes(x));
    }

    const picked = [];
    const shuf = (arr) => [...arr].sort(() => Math.random() - 0.5);
    for (const tier of [tier1, tier2, tier3, tier4, all]) {
      for (const c of shuf(tier)) {
        if (!picked.some(p => p.id === c.id)) picked.push(c);
        if (picked.length === 3) break;
      }
      if (picked.length === 3) break;
    }
    return shuf([...picked, star]);
  },

  async openPhotoManager() {
    await this.loadCustomPhotos();
    const modal = document.getElementById('star-manager-modal');
    if (modal) modal.classList.add('open');
    this.renderPhotoManager();
  },
  closePhotoManager() {
    const modal = document.getElementById('star-manager-modal');
    if (modal) modal.classList.remove('open');
    this.updatePhotoStatus();
  },
  setManagerFilter(f) {
    this.mgrFilter = f || 'all';
    document.querySelectorAll('#star-mgr-filters .star-mgr-chip').forEach(b => b.classList.toggle('active', b.dataset.filter === this.mgrFilter));
    this.renderPhotoManager();
  },
  setManagerQuery(q) {
    this.mgrQuery = (q || '').trim().toLowerCase();
    this.renderPhotoManager();
  },
  renderPhotoManager() {
    const listEl = document.getElementById('star-mgr-list');
    const summaryEl = document.getElementById('star-mgr-summary');
    if (!listEl) return;
    const all = GSC.STARS || [];
    const readyTotal = all.filter(s => this.hasLocalPhoto(s)).length;
    const customTotal = Object.keys(this.customStarPhotos).length;
    if (summaryEl) summaryEl.textContent = `พร้อมในเครื่อง ${readyTotal}/${all.length} คน • รูปที่อัปโหลดเอง ${customTotal} คน`;

    const filtered = all.filter(s => {
      if (this.mgrFilter === 'missing' && this.hasLocalPhoto(s)) return false;
      if (this.mgrFilter === 'actor' && s.region !== 'actor') return false;
      if (this.mgrFilter === 'singer' && s.region !== 'singer') return false;
      if (this.mgrFilter === 'inter' && s.region !== 'inter') return false;
      if (this.mgrFilter === 'custom' && !this.customStarPhotos[s.id]) return false;
      if (this.mgrQuery) {
        const hay = `${s.name} ${s.enName} ${s.role}`.toLowerCase();
        if (!hay.includes(this.mgrQuery)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<div style="text-align:center;padding:18px;font-size:0.82rem;color:var(--ink-muted);">ไม่พบรายชื่อดารา-นักร้องในตัวกรองนี้</div>`;
      return;
    }

    listEl.innerHTML = filtered.map(s => {
      const isCustom = !!this.customStarPhotos[s.id];
      const src = this.getLocalPhotoSrc(s);
      const badge = isCustom
        ? `<span class="sm-badge custom">รูปที่เพิ่มเอง</span>`
        : (src ? `<span class="sm-badge ready">ภาพพร้อม</span>` : `<span class="sm-badge online">โหลดออนไลน์</span>`);
      const thumb = src
        ? `<img src="${src}" alt="${s.name}" loading="lazy" />`
        : `<span class="sm-initials">${s.region === 'inter' ? '🌍' : (s.region === 'singer' ? '🎤' : '🎬')}</span>`;
      return `<div class="star-mgr-row">
        <div class="sm-thumb">${thumb}</div>
        <div class="sm-info">
          <div class="sm-name">${s.name}</div>
          <div class="sm-sub">${s.role} ${badge}</div>
        </div>
        <div class="sm-actions">
          <button class="gbtn gbtn-blue gbtn-sm" style="min-height:32px;padding:4px 9px;font-size:0.74rem;" data-star-up="${s.id}" type="button">📷 เปลี่ยนรูป</button>
          ${isCustom ? `<button class="gbtn gbtn-danger gbtn-sm" style="min-height:32px;padding:4px 8px;font-size:0.74rem;" data-star-rst="${s.id}" type="button">↺</button>` : ''}
        </div>
      </div>`;
    }).join('');

    listEl.querySelectorAll('[data-star-up]').forEach(btn => {
      btn.onclick = () => {
        this._pendingUploadId = btn.dataset.starUp;
        const inp = document.getElementById('star-mgr-file');
        if (inp) { inp.value = ''; inp.click(); }
      };
    });
    listEl.querySelectorAll('[data-star-rst]').forEach(btn => {
      btn.onclick = () => this.resetCustomPhoto(btn.dataset.starRst);
    });
  },
  async handlePhotoFile(file) {
    const starId = this._pendingUploadId;
    this._pendingUploadId = null;
    if (!file || !starId) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = async () => {
        const maxSide = 480;
        const sc = Math.min(maxSide / img.width, maxSide / img.height, 1);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * sc));
        c.height = Math.max(1, Math.round(img.height * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const dataUrl = c.toDataURL('image/jpeg', 0.84);
        const ok = await GSC.MediaDB.put('starPhotos', { id: starId, dataUrl, updatedAt: Date.now() });
        if (ok) {
          this.customStarPhotos[starId] = dataUrl;
          delete this._imgCache[starId];
          GSC.AudioEngine.playFever();
          GSC.UI.toast('บันทึกรูปลงเครื่องเรียบร้อย!');
          this.updatePhotoStatus();
          this.renderPhotoManager();
        } else {
          GSC.UI.toast('ไม่สามารถบันทึกรูปได้ ลองใหม่อีกครั้งนะ');
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  },
  async resetCustomPhoto(starId) {
    await GSC.MediaDB.del('starPhotos', starId);
    delete this.customStarPhotos[starId];
    delete this._imgCache[starId];
    GSC.AudioEngine.playTap();
    GSC.UI.toast('คืนค่ากลับเป็นภาพดาราเดิมแล้ว');
    this.updatePhotoStatus();
    this.renderPhotoManager();
  },

  async renderStar(retryDepth = 0) {
    if (this.idx >= this.queue.length) return this.finish();
    const token = ++this._imgToken;
    let star = this.queue[this.idx];
    const _c = [5, 6, 9, 10][Math.floor(Math.random() * 4)];
    const _corners = [{ x: 0.86, y: 0.12 }, { x: 0.14, y: 0.12 }, { x: 0.86, y: 0.86 }, { x: 0.14, y: 0.86 }];
    this.zoomOrigin = _corners[Math.floor(Math.random() * _corners.length)];
    this.locked = false; this.hostChoiceIdx = -1; this.hostChoiceId = null; this.hostPickPts = 0; this.openedTiles = new Set([_c]); this.revealStep = 1; this.currentImg = null;

    document.getElementById('star-progress').textContent = this.isPreview ? '🧪 ทดลอง • รูปที่ 1 / 1' : `คนที่ ${this.idx + 1} / ${this.totalRounds}`;
    document.getElementById('star-score').textContent = this.isPreview ? '🧪 ไม่เก็บคะแนน' : `คะแนน: ${this.score}`;
    document.getElementById('star-region-pill').textContent = star.region === 'inter' ? (star.kind === 'singer' ? '🌍 นักร้องต่างชาติ' : '🌍 ดาราต่างชาติ') : (star.region === 'singer' ? '🎤 นักร้องไทย' : '🎬 ดาราไทย');
    this.updatePtsPill();

    // Reveal result bar hidden until answered (ZERO HINTS during guessing!)
    const revBox = document.getElementById('star-reveal-banner');
    if (revBox) { revBox.classList.add('hidden'); revBox.textContent = ''; }

    this.updateRevealButtonLabel();

    const choices = this.pickCoherentChoices(star);
    this.currentChoices = choices;
    const correctIdx = choices.findIndex(c => c.id === star.id);
    const grid = document.getElementById('star-choices-grid'), labels = ['A','B','C','D'];
    grid.innerHTML = choices.map((c, i) => `<button class="quiz-choice-btn" data-sid="${c.id}" type="button"><span class="qc-badge">${labels[i]}</span><span class="qc-text">${c.name}</span></button>`).join('');
    grid.querySelectorAll('.quiz-choice-btn').forEach(b => { b.onclick = () => this.answer(b.dataset.sid, b); });

    this.renderTileGrid();
    this.drawCanvas(false, 'กำลังโหลดภาพใบหน้าดารา...');

    // Load & verify real face photo! If missing/invalid, auto-swap with a reserve star so blank faces never appear!
    const img = await this.resolveStarImage(star, token);
    if (token !== this._imgToken) return;

    if (!img) {
      if (this.reservePool.length > 0 && retryDepth < 8) {
        const replacement = this.reservePool.shift();
        this.queue[this.idx] = replacement;
        return this.renderStar(retryDepth + 1);
      }
      this.drawCanvas(false, 'ไม่พบภาพใบหน้า (ต้องเชื่อมต่ออินเทอร์เน็ต หรือเพิ่มรูปในเมนูจัดการรูป)');
      return;
    }

    if (!this.isPreview) GSC.HistoryTracker.markPlayed('stars_global', star.id);
    this.currentImg = img;
    this.drawCanvas(false);
    // Broadcast to phones only once the face photo actually resolved. Emitting this earlier
    // (before the await above) meant every failed-image retry (reserve-pool swap, up to 8 times)
    // fired its own party:question for a face that was never shown, and the safety net that
    // reveals a still-open previous round before starting a new one would then flood phones with
    // phantom round_result messages and reset everyone's streak for a question nobody ever saw.
    if (GSC.EventBus) {
      GSC.EventBus.emit('party:question', {
        gameType: 'star',
        category: star.region === 'inter' ? 'ซุปตาร์ต่างชาติ' : (star.region === 'singer' ? 'นักร้องไทย' : 'ดาราไทย'),
        title: this.isPreview ? '🧪 ทดลองทายหน้าดารา (1 รูป)' : `ทายหน้าดารา คนที่ ${this.idx + 1}/${this.totalRounds}`,
        prompt: 'ดูภาพบนจอใหญ่แล้วทายว่านี่คือใคร?',
        choices: choices.map(c => c.name),
        correctIdx,
        durationSec: 12,
        isPreview: !!this.isPreview,
        imgUrl: (GSC.NativeBridge && GSC.NativeBridge.toShareableImageUrl) ? GSC.NativeBridge.toShareableImageUrl(img.src) : img.src,
        // Tells each phone which of the 3 reveal styles to mirror (tile-opening/mosaic/
        // zoom-out) - see broadcastRevealProgress() below for the matching live data.
        revealMode: this.revealMode,
        zoomOrigin: this.revealMode === 'zoom' ? this.zoomOrigin : null
      });
      // Send the starting reveal state right away so phones don't wait for the first auto-
      // reveal tick (3.2s later) before they know how obscured the photo should look.
      this.broadcastRevealProgress();
    }
    this.startAutoReveal();
    const hasOverlayTicker = !!(GSC.PartyHostOverlay && GSC.PartyHostOverlay._roundTickId);
    if (!hasOverlayTicker) {
      this._nextTimer = setTimeout(() => {
        if (!this.locked) this.revealAnswer();
      }, 12000);
    }
  },

  renderTileGrid() {
    const overlay = document.getElementById('star-tiles-overlay');
    if (this.revealMode !== 'tiles') { overlay.classList.add('hidden'); return; }
    overlay.classList.remove('hidden');
    overlay.innerHTML = Array.from({ length: 16 }, (_, i) => {
      const open = this.openedTiles.has(i);
      return `<button class="star-tile ${open ? 'open' : ''}" data-tile="${i}" type="button">${open ? '' : (i + 1)}</button>`;
    }).join('');
    /* Manual tile helper disabled — tiles open automatically on fair stage timer */
  },
  nextRevealStep() { return; /* manual helper removed */
    if (this.locked || this.revealStep >= this.STEP_POINTS.length) return;
    this.revealStep++; GSC.AudioEngine.playReveal(); GSC.NativeBridge.vibrate('tap');
    this.updatePtsPill();
    this.updateRevealButtonLabel();
    this.drawCanvas(false);
  },
  drawCanvas(fullClear = false, statusText = '') {
    const c = document.getElementById('star-canvas'); if (!c) return;
    const ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, W, H); grad.addColorStop(0, '#2a1066'); grad.addColorStop(1, '#0e052b');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    const star = this.queue[this.idx];
    if (!this.currentImg) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(W/2, H*0.36, 56, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(W/2, H*0.86, 98, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fff69e'; ctx.font = 'bold 18px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(fullClear && star ? star.name : (statusText || 'กำลังโหลดภาพใบหน้าดารา...'), W/2, H*0.58);
      return;
    }
    // Crop framing biased toward top-center (face area of portrait photos)
    const im = this.currentImg, sc = Math.max(W / im.width, H / im.height), dw = im.width * sc, dh = im.height * sc, dx = (W - dw)/2, dy = Math.min(0, (H - dh)*0.16);
    if (fullClear || this.revealMode === 'tiles') { ctx.imageSmoothingEnabled = true; ctx.drawImage(im, dx, dy, dw, dh); return; }
    if (this.revealMode === 'zoom') {
      const stepIdx = Math.min(this.revealStep - 1, 4);
      const z = [3.2, 2.4, 1.85, 1.38, 1.0][stepIdx];
      const t = stepIdx / 4;
      const orig = this.zoomOrigin || { x: 0.86, y: 0.12 };
      const fx = orig.x + (0.5 - orig.x) * t;
      const fy = orig.y + (0.42 - orig.y) * t;
      ctx.save(); ctx.translate(W * fx, H * fy); ctx.scale(z, z); ctx.translate(-W * fx, -H * fy); ctx.drawImage(im, dx, dy, dw, dh); ctx.restore(); return;
    }
    if (this.revealMode === 'pixel') {
      const res = [22, 38, 64, 118, W][Math.min(this.revealStep - 1, 4)];
      const tmp = document.createElement('canvas'); tmp.width = res; tmp.height = res;
      tmp.getContext('2d').drawImage(im, dx*(res/W), dy*(res/H), dw*(res/W), dh*(res/H));
      ctx.imageSmoothingEnabled = res >= W; ctx.drawImage(tmp, 0, 0, res, res, 0, 0, W, H);
    }
  },
  // Drive the reveal from the SAME round clock everything else uses (PartyHostOverlay's
  // live-timer-bar, the phones' own countdown) instead of a fixed-interval ticker. The old
  // version opened one tile / advanced one zoom-step every fixed 3.2s regardless of how long
  // the round's own answer window actually was - for the step-based modes (zoom/pixel, 5
  // steps) that's 4 more ticks = 12.8s to finish, and for tiles (16 tiles) it's 15 more ticks
  // = 48s - both far longer than the round's visible countdown (10s), so "time's up" routinely
  // arrived with the photo still half-hidden on both the host screen and every phone. Tying
  // reveal progress to elapsed-fraction-of-round-duration guarantees it always finishes
  // exactly when the countdown does, for whatever duration the round actually runs.
  startAutoReveal() {
    if (this._autoRevealTimer) { clearInterval(this._autoRevealTimer); this._autoRevealTimer = null; }
    this._localRevealStartAt = Date.now();
    const FALLBACK_DURATION_MS = 12000;
    this._autoRevealTimer = setInterval(() => {
      if (this.locked || !this.currentImg) {
        clearInterval(this._autoRevealTimer); this._autoRevealTimer = null; return;
      }
      const r = GSC.PartyScoring && GSC.PartyScoring.state.currentRound;
      const live = r && r.gameType === 'star' && (r.status === 'open' || r.status === 'paused');
      const startAt = live ? r.startAt : this._localRevealStartAt;
      const durationMs = live ? r.durationMs : FALLBACK_DURATION_MS;
      const elapsed = Date.now() - startAt;
      // Reach full reveal ~1s before timeout so face is clearly visible before lock
      const revealWindowMs = Math.max(1000, durationMs - 1000);
      const frac = Math.max(0, Math.min(1, elapsed / revealWindowMs));

      if (this.revealMode === 'tiles') {
        if (this.openedTiles.size >= 16) { clearInterval(this._autoRevealTimer); this._autoRevealTimer = null; return; }
        const targetOpen = Math.min(16, 1 + Math.floor(frac * 15));
        let changed = false;
        while (this.openedTiles.size < targetOpen) {
          const closed = [];
          for (let i = 0; i < 16; i++) if (!this.openedTiles.has(i)) closed.push(i);
          if (!closed.length) break;
          const pick = closed[Math.floor(Math.random() * closed.length)];
          this.openedTiles.add(pick);
          const btn = document.querySelector(`#star-tiles-overlay .star-tile[data-tile="${pick}"]`);
          if (btn) { btn.classList.add('open'); btn.textContent = ''; }
          changed = true;
        }
        if (changed) { this.updatePtsPill(); this.broadcastRevealProgress(); }
      } else {
        // Mosaic reveals 20% more & hits full clarity 1s before timeout
        const effectiveFrac = this.revealMode === 'pixel' ? Math.min(1, frac * 1.2) : frac;
        const targetStep = Math.min(this.STEP_POINTS.length, 1 + Math.floor(effectiveFrac * (this.STEP_POINTS.length - 1)));
        if (targetStep > this.revealStep) {
          this.revealStep = targetStep;
          this.updatePtsPill();
          this.drawCanvas(false);
          this.broadcastRevealProgress();
        }
        if (this.revealStep >= this.STEP_POINTS.length) { clearInterval(this._autoRevealTimer); this._autoRevealTimer = null; }
      }
    }, 200);
  },
  // Host plays along! Clicking before time runs out locks the host's answer silently
  // (capturing live tile/zoom points) and NEVER reveals the photo or answer early.
  answer(chosenId, btn) {
    if (this.locked || this.hostChoiceIdx >= 0) return;
    const cIdx = (this.currentChoices || []).findIndex(c => c.id === chosenId);
    if (cIdx < 0) return;
    this.hostChoiceIdx = cIdx;
    this.hostChoiceId = chosenId;
    this.hostPickPts = this.potentialPoints();
    if (GSC.PartyHostOverlay && typeof GSC.PartyHostOverlay.recordHostAnswer === 'function') {
      GSC.PartyHostOverlay.recordHostAnswer(cIdx);
    } else if (GSC.PartyScoring && typeof GSC.PartyScoring.submitHostAnswer === 'function') {
      GSC.PartyScoring.submitHostAnswer(cIdx);
    }
    document.querySelectorAll('#star-choices-grid .quiz-choice-btn').forEach(b => {
      b.disabled = true;
    });
    GSC.AudioEngine.playTap();
    GSC.NativeBridge.vibrate('tap');
    if (GSC.UI) GSC.UI.toast('🔒 บันทึกคำตอบพิธีกรแล้ว! รอหมดเวลาเฉลยพร้อมทุกคน');
  },
  // Called ONLY when the 12s countdown reaches 0!
  revealAnswer() {
    if (this.locked) return;
    this.locked = true;
    if (this._autoRevealTimer) { clearInterval(this._autoRevealTimer); this._autoRevealTimer = null; }
    const star = this.queue[this.idx];
    if (!star) return;
    const pickedId = this.hostChoiceId;
    const hostPicked = this.hostChoiceIdx >= 0;
    const ok = hostPicked && pickedId === star.id;
    document.getElementById('star-tiles-overlay').classList.add('hidden');
    this.drawCanvas(true);
    document.querySelectorAll('#star-choices-grid .quiz-choice-btn').forEach(b => {
      b.disabled = true;
      if (b.dataset.sid === star.id) b.classList.add('is-correct');
      else if (hostPicked && b.dataset.sid === pickedId && !ok) b.classList.add('is-wrong');
    });
    if (ok) {
      const pts = this.hostPickPts || this.potentialPoints();
      this.score += pts; this.correctCount++;
      GSC.AudioEngine.playCorrect(2); GSC.NativeBridge.vibrate('correct'); GSC.VfxEngine.floatScore(`+${pts}`, '#80ff9f'); GSC.VfxEngine.burst(36);
      if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'yellow');
    } else if (hostPicked) {
      GSC.AudioEngine.playWrong(); GSC.NativeBridge.vibrate('bomb'); GSC.VfxEngine.shake(false);
      if (GSC.MascotDirector) GSC.MascotDirector.react('shock', 'pink');
    } else {
      GSC.AudioEngine.playCorrect(2); GSC.VfxEngine.burst(24);
      if (GSC.MascotDirector) GSC.MascotDirector.react('cheer', 'yellow');
    }
    document.getElementById('star-score').textContent = this.isPreview ? '🧪 ไม่เก็บคะแนน' : `คะแนน: ${this.score}`;
    const revBox = document.getElementById('star-reveal-banner');
    if (revBox) {
      const prefix = hostPicked ? (ok ? '✅ พิธีกรตอบถูก!' : '❌ พิธีกรพลาดไปนิด!') : '✨ เฉลย!';
      revBox.textContent = `${prefix} ${star.name} (${star.enName}) — ${star.role}`;
      revBox.classList.remove('hidden');
    }
    this._nextTimer = setTimeout(() => { this._nextTimer = null; this.idx++; this.renderStar(); }, 1650);
  },
  finish() {
    if (this._finished) return;
    this._finished = true;
    GSC.AudioEngine.playFinish(); GSC.VfxEngine.burst(70); this.showPanel('done');
    if (this.isPreview) {
      document.getElementById('star-done-score').textContent = '🧪 ทดลอง';
      document.getElementById('star-done-meta').textContent = 'จบการทดลอง 1 รูป (ไม่เก็บคะแนน) • พร้อมเล่นจริงกดปุ่มด้านล่างได้เลย!';
    } else {
      document.getElementById('star-done-score').textContent = String(this.score);
      document.getElementById('star-done-meta').textContent = `ทายถูก ${this.correctCount} จาก ${this.totalRounds} คน`;
      if (GSC.App && GSC.App.recordPartyPoints) GSC.App.recordPartyPoints('ทายหน้าดารา-นักร้อง', this.score, this.correctCount);
    }
  },
  cleanup() { this._imgToken++; this._finished = false; if (this._nextTimer) { clearTimeout(this._nextTimer); this._nextTimer = null; } if (this._autoRevealTimer) { clearInterval(this._autoRevealTimer); this._autoRevealTimer = null; } }
};
