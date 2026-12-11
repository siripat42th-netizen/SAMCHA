window.GSC = window.GSC || {};
GSC.HistoryTracker = {
  KEY: 'gang_sam_cha_antirepeat_v5',
  _cache: null,
  _load() {
    if (this._cache) return this._cache;
    try {
      const raw = JSON.parse(localStorage.getItem(this.KEY) || 'null');
      if (raw && typeof raw === 'object') {
        this._cache = raw;
      } else {
        this._cache = { buckets: {}, last: {} };
      }
      if (!this._cache.buckets || typeof this._cache.buckets !== 'object') this._cache.buckets = {};
      if (!this._cache.last || typeof this._cache.last !== 'object') this._cache.last = {};
    } catch (_) {
      this._cache = { buckets: {}, last: {} };
    }
    return this._cache;
  },
  _save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this._cache || { buckets: {}, last: {} })); } catch (_) {}
  },
  shuffle(arr) {
    const a = Array.isArray(arr) ? arr.slice() : [];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  },
  markPlayed(bucket, id) {
    if (!bucket || id === undefined || id === null || id === '') return;
    const key = String(id);
    const data = this._load();
    if (!Array.isArray(data.buckets[bucket])) data.buckets[bucket] = [];
    if (!data.buckets[bucket].includes(key)) data.buckets[bucket].push(key);
    data.last[bucket] = key;
    this._save();
  },
  _clearPoolFromBucket(bucket, items, getId) {
    const data = this._load();
    const poolIds = new Set(items.map(it => String(getId(it))));
    if (!Array.isArray(data.buckets[bucket])) data.buckets[bucket] = [];
    data.buckets[bucket] = data.buckets[bucket].filter(id => !poolIds.has(id));
    this._save();
  },
  pickUnseen(bucket, items, getId, count = 1) {
    if (!items || !items.length) return [];
    const data = this._load();
    const seen = new Set(Array.isArray(data.buckets[bucket]) ? data.buckets[bucket] : []);
    const lastId = data.last[bucket] || null;
    let fresh = items.filter(it => !seen.has(String(getId(it))));
    const need = Math.min(count, items.length);

    if (fresh.length < need) {
      // Pool exhausted: clear only this pool's IDs and prevent immediate back-to-back repeat of lastId
      this._clearPoolFromBucket(bucket, items, getId);
      const resetPool = items.length > 1 && lastId
        ? items.filter(it => String(getId(it)) !== lastId)
        : items.slice();
      const tail = items.length > 1 && lastId
        ? items.filter(it => String(getId(it)) === lastId)
        : [];
      const freshIds = new Set(fresh.map(it => String(getId(it))));
      const refill = this.shuffle(resetPool.filter(it => !freshIds.has(String(getId(it)))));
      const combined = [...this.shuffle(fresh), ...refill, ...tail];
      return combined.slice(0, need);
    }
    return this.shuffle(fresh).slice(0, need);
  },
  orderSmart(bucket, items, getId) {
    if (!items || !items.length) return [];
    const data = this._load();
    const seen = new Set(Array.isArray(data.buckets[bucket]) ? data.buckets[bucket] : []);
    const lastId = data.last[bucket] || null;
    const fresh = items.filter(it => !seen.has(String(getId(it))));
    const old = items.filter(it => seen.has(String(getId(it))));

    if (!fresh.length) {
      // Every item in this pool has been played -> cleanly start a fresh cycle without repeating lastId first!
      this._clearPoolFromBucket(bucket, items, getId);
      const sh = this.shuffle(items);
      if (sh.length > 1 && lastId && String(getId(sh[0])) === lastId) {
        const swapIdx = 1 + Math.floor(Math.random() * (sh.length - 1));
        [sh[0], sh[swapIdx]] = [sh[swapIdx], sh[0]];
      }
      return sh;
    }

    const oldOrdered = this.shuffle(old);
    if (oldOrdered.length > 1 && lastId && String(getId(oldOrdered[0])) === lastId) {
      oldOrdered.push(oldOrdered.shift());
    }
    return [...this.shuffle(fresh), ...oldOrdered];
  },
  resetAll() {
    this._cache = { buckets: {}, last: {} };
    this._save();
  }
};
