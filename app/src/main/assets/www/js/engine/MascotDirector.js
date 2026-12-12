/* ============================================================================
   ENGINE/MASCOTDIRECTOR.JS — Multi-Expression & Dual-Mascot Collab Director
   Supports 2-Character Live Collab & Arguing Stages across Hub, Millionaire, จ้อจี้
   ============================================================================ */
window.GSC = window.GSC || {};

GSC.MascotDirector = {
  _timer: null,
  _reactTimer: null,
  _lastAt: 0,
  _priority: 0,
  _lastPicked: {},
  _lastCollabIdx: {},

  MOOD_BY_KIND: {
    splash: 'idle', lobby: 'idle', word: 'idle', countdown: 'suspect',
    start: 'cheer', correct: 'cheer', fever: 'cheer', victory: 'cheer',
    pass: 'suspect', gimmick: 'suspect', boss: 'suspect', urgent: 'suspect', urgent5: 'shock',
    spy: 'suspect', wrong: 'shock', bomb: 'shock', timeUp: 'shock'
  },

  getImg(speakerId, mood = 'idle') {
    const prof = (GSC.MASCOTS && GSC.MASCOTS[speakerId]) || GSC.MASCOTS.green;
    if (prof.expressions && prof.expressions[mood]) return prof.expressions[mood];
    return prof.img;
  },

  getName(speakerId) {
    return (GSC.MASCOTS && GSC.MASCOTS[speakerId] && GSC.MASCOTS[speakerId].name) || 'เดอะแก๊ง';
  },

  pickBanter(kind = 'lobby', index = null) {
    const pool = (GSC.BANTER && GSC.BANTER[kind]) || GSC.BANTER.lobby;
    if (Number.isInteger(index)) return pool[Math.max(0, Math.min(index, pool.length - 1))];
    const last = this._lastPicked[kind];
    const choices = pool.length > 1 ? pool.filter(x => x !== last) : pool;
    const chosen = choices[Math.floor(Math.random() * choices.length)];
    this._lastPicked[kind] = chosen;
    return chosen;
  },

  pickCollab(poolKey = 'hub') {
    const pool = (GSC.COLLAB_BANTERS && GSC.COLLAB_BANTERS[poolKey]) || (GSC.COLLAB_BANTERS && GSC.COLLAB_BANTERS.hub) || [];
    if (!pool.length) return null;
    const lastIdx = this._lastCollabIdx[poolKey];
    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === lastIdx) idx = (idx + 1) % pool.length;
    this._lastCollabIdx[poolKey] = idx;
    return pool[idx];
  },

  pickRandomPair(preferredFirst = null) {
    const ids = ['green', 'yellow', 'pink'];
    const first = preferredFirst && ids.includes(preferredFirst)
      ? preferredFirst
      : ids[Math.floor(Math.random() * ids.length)];
    const rest = ids.filter(x => x !== first);
    const second = rest[Math.floor(Math.random() * rest.length)];
    return [first, second];
  },

  // Renders a rich 2-mascot collab / arguing stage inside any container element
  renderCollabStage(containerId, data, opts = {}) {
    const el = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
    if (!el || !data) return;
    const idA = data.a || 'yellow';
    const idB = data.b || 'green';
    const mA = data.mA || 'idle';
    const mB = data.mB || 'suspect';
    const nameA = this.getName(idA);
    const nameB = this.getName(idB);
    const imgA = this.getImg(idA, mA);
    const imgB = this.getImg(idB, mB);
    const badge = opts.badge || '🎙️ คู่หูพิธีกรคอลแลบ';
    const compact = opts.compact ? ' is-compact' : '';

    el.innerHTML = `
      <div class="collab-stage-card${compact}">
        <div class="collab-stage-head">
          <span class="collab-badge">${badge}</span>
          <span class="collab-vs-tag">${nameA} × ${nameB}</span>
        </div>
        <div class="collab-duet-grid">
          <div class="collab-side side-a" data-speaker="${idA}">
            <img class="collab-avi" src="${imgA}" alt="${nameA}" />
            <div class="collab-bubble">
              <b class="collab-name">${nameA}</b>
              <div class="collab-line">${data.lA || ''}</div>
            </div>
          </div>
          <div class="collab-spark" aria-hidden="true">⚡</div>
          <div class="collab-side side-b" data-speaker="${idB}">
            <div class="collab-bubble">
              <b class="collab-name">${nameB}</b>
              <div class="collab-line">${data.lB || ''}</div>
            </div>
            <img class="collab-avi" src="${imgB}" alt="${nameB}" />
          </div>
        </div>
      </div>`;
  },

  triggerHubCollab() {
    const singlePool = (GSC.BANTER && GSC.BANTER.lobby && GSC.BANTER.lobby.length)
      ? GSC.BANTER.lobby
      : [{ speaker: 'yellow', text: '6 เกมพร้อมลุย! เลือกเกมที่อยากเล่นคืนนี้ได้เลย!' }];
    const last = this._lastPicked.hubSingle;
    const choices = singlePool.length > 1 ? singlePool.filter(x => x !== last) : singlePool;
    const entry = choices[Math.floor(Math.random() * choices.length)] || singlePool[0];
    this._lastPicked.hubSingle = entry;
    const speakerId = (entry.speaker && entry.speaker !== 'trio') ? entry.speaker : ['green', 'yellow', 'pink'][Math.floor(Math.random() * 3)];
    const pill = document.getElementById('hub-banter-pill');
    const img = document.getElementById('hub-banter-img');
    const nameEl = document.getElementById('hub-banter-name');
    const speechEl = document.getElementById('hub-mascot-speech');
    if (pill) pill.dataset.speaker = speakerId;
    if (img) img.src = this.getImg(speakerId, 'cheer');
    if (nameEl) nameEl.textContent = this.getName(speakerId);
    if (speechEl) speechEl.textContent = entry.text;

    const hubImgs = document.querySelectorAll('#hub-mascot img');
    if (hubImgs.length === 3) {
      const ids = ['green', 'yellow', 'pink'];
      hubImgs.forEach((im, i) => {
        const ch = ids[i];
        im.src = this.getImg(ch, ch === speakerId ? 'cheer' : 'idle');
      });
    }
  },

  applyToCapsule(pillId, imgId, nameId, textId, entry, mood = 'idle') {
    const prof = GSC.MASCOTS[entry.speaker] || GSC.MASCOTS.green;
    const pill = document.getElementById(pillId);
    const img = document.getElementById(imgId);
    const nameEl = document.getElementById(nameId);
    const textEl = document.getElementById(textId);
    if (pill) pill.dataset.speaker = prof.id;
    if (img) { img.src = this.getImg(prof.id, mood); img.alt = prof.name; }
    if (nameEl) nameEl.textContent = prof.name;
    if (textEl) textEl.textContent = entry.text;
    return prof;
  },

  setRailMascot(speakerId, mood = 'idle') {
    const prof = GSC.MASCOTS[speakerId] || GSC.MASCOTS.green;
    const railImg = document.getElementById('game-mascot-img');
    if (railImg) {
      const targetId = prof.id === 'trio' ? 'yellow' : prof.id;
      railImg.src = this.getImg(targetId, mood);
      railImg.alt = prof.name;
      railImg.dataset.mood = mood;
    }
  },

  highlightOverlayTrio(speakerId, mood = 'idle') {
    document.querySelectorAll('#overlay-mascot img').forEach(img => {
      const ch = img.dataset.char;
      if (ch) img.src = this.getImg(ch, (speakerId === 'trio' || ch === speakerId) ? mood : 'idle');
      if (speakerId === 'trio') {
        img.classList.remove('dimmed');
        img.classList.add('speaking');
      } else {
        img.classList.toggle('speaking', ch === speakerId);
        img.classList.toggle('dimmed', ch !== speakerId);
      }
    });
  },

  react(mood = 'idle', speakerId = 'pink') {
    const validMood = ['idle', 'cheer', 'shock', 'suspect'].includes(mood) ? mood : 'idle';
    const spySides = document.querySelectorAll('#spy-collab-host .collab-side');
    spySides.forEach(side => {
      const ch = side.dataset.speaker || 'pink';
      const im = side.querySelector('.collab-avi');
      if (im) im.src = this.getImg(ch, validMood);
    });

    const hubImgs = document.querySelectorAll('#hub-mascot img');
    if (hubImgs.length === 3) {
      const ids = ['green', 'yellow', 'pink'];
      hubImgs.forEach((im, i) => { im.src = this.getImg(ids[i], validMood); });
    }
    const hubBanterImg = document.getElementById('hub-banter-img');
    if (hubBanterImg && GSC.MASCOTS[speakerId]) {
      hubBanterImg.src = this.getImg(speakerId, validMood);
    }

    if (this._reactTimer) clearTimeout(this._reactTimer);
    if (validMood !== 'idle') {
      this._reactTimer = setTimeout(() => {
        spySides.forEach(side => { const ch = side.dataset.speaker || 'pink'; const im = side.querySelector('.collab-avi'); if (im) im.src = this.getImg(ch, 'suspect'); });
        if (hubImgs.length === 3) {
          const ids = ['green', 'yellow', 'pink'];
          hubImgs.forEach((im, i) => { im.src = this.getImg(ids[i], 'idle'); });
        }
      }, 2600);
    }
  },

  showSplashBanter() {
    const entry = this.pickBanter('splash');
    this.applyToCapsule('splash-banter-pill', 'splash-banter-img', 'splash-banter-name', 'splash-dialog', entry, 'idle');
  },

  showLobbyBanter() {
    const entry = this.pickBanter('lobby');
    this.applyToCapsule('lobby-banter-pill', 'lobby-banter-img', 'lobby-banter-name', 'mascot-speech', entry, 'idle');
  },

  showOverlayBanter(kind = 'lobby', index = null) {
    const entry = this.pickBanter(kind, index);
    const mood = this.MOOD_BY_KIND[kind] || 'idle';
    this.applyToCapsule('overlay-banter-pill', 'overlay-banter-img', 'overlay-banter-name', 'overlay-banter', entry, mood);
    this.highlightOverlayTrio(entry.speaker, mood);
  },

  showGameBanter(kind = 'lobby', hold = 2400) {
    const priorities = { lobby: 1, word: 1, gimmick: 2, correct: 3, pass: 3, fever: 4, boss: 4, urgent: 5, urgent5: 5, timeUp: 6 };
    const priority = priorities[kind] || 1;
    const now = Date.now();
    if (priority < 3 && now - this._lastAt < 5500) return false;
    if (priority < this._priority) return false;

    const wrap = document.getElementById('game-banter-wrap');
    if (!wrap) return false;
    const entry = this.pickBanter(kind);
    const mood = this.MOOD_BY_KIND[kind] || 'idle';
    this.applyToCapsule('game-banter-pill', 'game-banter-img', 'game-banter-name', 'game-mascot-bubble', entry, mood);
    this.setRailMascot(entry.speaker, mood);

    wrap.classList.add('show');
    if (this._timer) clearTimeout(this._timer);
    this._lastAt = now;
    this._priority = priority;
    this._timer = setTimeout(() => {
      wrap.classList.remove('show');
      this._priority = 0;
      this._timer = null;
      this.setRailMascot(entry.speaker, 'idle');
    }, hold);
    return true;
  },

  clearGameBanter() {
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    this._priority = 0;
    this._lastAt = 0;
    const wrap = document.getElementById('game-banter-wrap');
    if (wrap) wrap.classList.remove('show');
  }
};
