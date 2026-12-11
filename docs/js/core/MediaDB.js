window.GSC = window.GSC || {};
GSC.MediaDB = {
  DB_NAME: 'gang_sam_cha_party_vault_v4',
  VERSION: 3,
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((resolve) => {
      if (!('indexedDB' in window)) return resolve(null);
      try {
        const req = indexedDB.open(this.DB_NAME, this.VERSION);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('starPhotos')) db.createObjectStore('starPhotos', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('customDeckImages')) db.createObjectStore('customDeckImages', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('partyAvatars')) db.createObjectStore('partyAvatars', { keyPath: 'id' });
        };
        req.onsuccess = (ev) => { this._db = ev.target.result; resolve(this._db); };
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  },
  async put(storeName, record) {
    const db = await this.open();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  },
  async get(storeName, id) {
    const db = await this.open();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  },
  async getAll(storeName) {
    const db = await this.open();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (_) { resolve([]); }
    });
  },
  async del(storeName, id) {
    const db = await this.open();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  },
  async deleteByPrefix(storeName, prefix) {
    const list = await this.getAll(storeName);
    const targets = list.filter(item => item && typeof item.id === 'string' && item.id.startsWith(prefix));
    for (const item of targets) {
      await this.del(storeName, item.id);
    }
    return targets.length;
  }
};
