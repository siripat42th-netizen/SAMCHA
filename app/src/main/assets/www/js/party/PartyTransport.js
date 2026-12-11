/* Dual-Channel Real-Time Transport: PeerJS WebRTC + BroadcastChannel with Deduplication & Heartbeat */
window.GSC = window.GSC || {};
GSC.PartyTransport = (function () {
  const PEERJS_VERSION = '1.5.4';
  // Optional SRI hash (sha384-...) when verified against exact peerjs@1.5.4 artifact;
  // local js/vendor/peerjs.min.js is attempted first if bundled offline.
  const PEERJS_SRI = '';
  const PEER_SOURCES = [
    { url: 'js/vendor/peerjs.min.js', local: true },
    { url: `https://unpkg.com/peerjs@${PEERJS_VERSION}/dist/peerjs.min.js`, integrity: PEERJS_SRI },
    { url: `https://cdn.jsdelivr.net/npm/peerjs@${PEERJS_VERSION}/dist/peerjs.min.js`, integrity: PEERJS_SRI }
  ];
  let _peerLoadPromise = null;

  function loadPeerJs() {
    if (typeof window.Peer !== 'undefined') return Promise.resolve(true);
    if (_peerLoadPromise) return _peerLoadPromise;
    _peerLoadPromise = new Promise((resolve) => {
      let idx = 0;
      const tryNext = () => {
        if (idx >= PEER_SOURCES.length) return resolve(false);
        const entry = PEER_SOURCES[idx++];
        const s = document.createElement('script');
        s.src = entry.url;
        if (!entry.local) {
          s.crossOrigin = 'anonymous';
          s.referrerPolicy = 'no-referrer';
          if (entry.integrity) s.integrity = entry.integrity;
        }
        s.async = true;
        const guard = setTimeout(() => { s.onload = s.onerror = null; tryNext(); }, entry.local ? 1500 : 5500);
        s.onload = () => { clearTimeout(guard); resolve(typeof window.Peer !== 'undefined'); };
        s.onerror = () => { clearTimeout(guard); tryNext(); };
        document.head.appendChild(s);
      };
      tryNext();
    });
    return _peerLoadPromise;
  }

  function randomString(len, alphabet) {
    const out = [];
    if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint8Array(len);
      window.crypto.getRandomValues(buf);
      for (let i = 0; i < len; i++) out.push(alphabet[buf[i] % alphabet.length]);
      return out.join('');
    }
    for (let i = 0; i < len; i++) out.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
    return out.join('');
  }

  function makeRoomCode() {
    return randomString(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  }

  function makeToken(len = 24) {
    return randomString(len, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  }

  function makeMsgId() {
    return `m_${Date.now().toString(36)}_${randomString(6, 'abcdefghijklmnopqrstuvwxyz0123456789')}`;
  }

  function createDeduper(maxEntries = 600, ttlMs = 90000) {
    const seen = new Map();
    return function isDuplicate(msg) {
      if (!msg || typeof msg !== 'object') return true;
      const id = msg.msgId;
      if (!id || typeof id !== 'string') return false;
      const now = Date.now();
      if (seen.has(id)) return true;
      seen.set(id, now);
      if (seen.size > maxEntries) {
        for (const [k, ts] of seen.entries()) {
          if (now - ts > ttlMs || seen.size > maxEntries * 0.8) seen.delete(k);
          else break;
        }
      }
      return false;
    };
  }

  function peerIdForRoom(code) {
    return `samcha-party-${String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
  }

  function createHost(roomCode, handlers = {}) {
    const code = String(roomCode || makeRoomCode()).toUpperCase();
    const conns = new Map();
    const playerToConn = new Map();
    const isDuplicate = createDeduper();
    let peer = null;
    let bc = null;
    let onlineReady = false;
    let destroyed = false;
    let unavailableRetries = 0;
    const MAX_UNAVAILABLE_RETRIES = 4;

    const emitStatus = (status, detail) => {
      if (handlers.onStatus) handlers.onStatus(status, detail);
    };

    const handleIncoming = (msg, replyFn, connRef = null) => {
      if (destroyed || !msg || typeof msg !== 'object') return;
      if (isDuplicate(msg)) return;
      if (msg.playerId && connRef) playerToConn.set(msg.playerId, connRef);
      const wrappedReply = (payload) => {
        if (!payload || typeof payload !== 'object') return;
        replyFn({ ...payload, msgId: payload.msgId || makeMsgId() });
      };
      if (handlers.onMessage) handlers.onMessage(msg, wrappedReply, connRef);
    };

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(`gsc_party_${code}`);
        bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || msg._from === 'host') return;
          handleIncoming(msg, (payload) => {
            try { bc.postMessage({ ...payload, _from: 'host', _to: msg.playerId || null }); } catch (_) {}
          }, null);
        };
      } catch (err) {
        console.warn('[PartyTransport] BroadcastChannel unavailable:', err);
      }
    }

    const startPeer = async () => {
      emitStatus('connecting', 'กำลังเปิดห้องออนไลน์...');
      const ok = await loadPeerJs();
      if (destroyed) return;
      if (!ok || typeof window.Peer === 'undefined') {
        emitStatus('local', 'โหมดทดสอบในเครื่อง (ไม่พบอินเทอร์เน็ต)');
        return;
      }
      try {
        if (peer) { try { peer.destroy(); } catch (_) {} }
        peer = new window.Peer(peerIdForRoom(code), {
          debug: 0,
          config: {
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' }
            ]
          }
        });
        // Capture THIS instance so every handler below can tell whether it is still the
        // current peer (vs. a stale instance superseded by a later startPeer() retry) before
        // acting on the shared `peer` variable - otherwise a late event from an old, already-
        // superseded instance could call .reconnect()/etc. on whatever peer is current now.
        const p = peer;
        p.on('open', () => {
          if (destroyed || p !== peer) return;
          unavailableRetries = 0;
          onlineReady = true;
          emitStatus('online', 'พร้อมให้สแกนคิวอาร์โค้ดแล้ว');
        });
        p.on('connection', (conn) => {
          if (p !== peer) return;
          conns.set(conn.peer, conn);
          conn.on('data', (data) => {
            handleIncoming(data, (payload) => {
              try { if (conn.open) conn.send(payload); } catch (_) {}
            }, conn);
          });
          conn.on('close', () => {
            conns.delete(conn.peer);
            for (const [pid, c] of playerToConn.entries()) {
              if (c === conn) {
                playerToConn.delete(pid);
                if (handlers.onDisconnect) handlers.onDisconnect(pid);
              }
            }
          });
        });
        p.on('error', (err) => {
          if (destroyed || p !== peer) return;
          if (err && err.type === 'unavailable-id') {
            // A same-code host refresh often leaves the old PeerJS ID briefly reserved on the
            // broker. Retry the SAME room code a few times before giving up and rotating to a
            // new one, so a quick page refresh doesn't strand an already-displayed/scanned QR.
            if (unavailableRetries < MAX_UNAVAILABLE_RETRIES) {
              unavailableRetries++;
              emitStatus('retry', `กำลังเชื่อมต่อรหัสห้องเดิมใหม่... (${unavailableRetries}/${MAX_UNAVAILABLE_RETRIES})`);
              setTimeout(() => { if (!destroyed) startPeer(); }, 1500 * unavailableRetries);
            } else {
              emitStatus('retry', 'รหัสห้องซ้ำ กำลังเปลี่ยนรหัส...');
              if (handlers.onRoomConflict) handlers.onRoomConflict();
            }
          } else {
            emitStatus('local', 'โหมดทดสอบในเครื่อง');
          }
        });
        p.on('disconnected', () => {
          // Only reconnect if `p` is still the live peer - a stale/superseded instance must
          // never reach into whatever peer is current and call .reconnect() on it.
          if (!destroyed && p === peer && !p.destroyed) {
            try { p.reconnect(); } catch (_) {}
          }
        });
      } catch (err) {
        console.warn('[PartyTransport] Host Peer init error:', err);
        emitStatus('local', 'โหมดทดสอบในเครื่อง');
      }
    };
    startPeer();

    const broadcast = (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const stamped = { ...payload, msgId: payload.msgId || makeMsgId() };
      if (bc) {
        try { bc.postMessage({ ...stamped, _from: 'host' }); } catch (_) {}
      }
      conns.forEach((conn) => {
        try { if (conn.open) conn.send(stamped); } catch (_) {}
      });
    };

    const sendTo = (playerId, payload) => {
      if (!payload || typeof payload !== 'object') return;
      const stamped = { ...payload, msgId: payload.msgId || makeMsgId() };
      if (bc) {
        try { bc.postMessage({ ...stamped, _from: 'host', _to: playerId }); } catch (_) {}
      }
      const conn = playerToConn.get(playerId);
      if (conn && conn.open) {
        try { conn.send(stamped); } catch (_) {}
      }
    };

    const onUnload = () => {
      try { broadcast({ type: 'host_closed', roomCode: code }); } catch (_) {}
      // Proactively release this room's PeerJS id on the broker instead of waiting for it to
      // time the connection out, so a page refresh can re-claim the SAME room code immediately.
      if (peer) { try { peer.destroy(); } catch (_) {} }
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);

    return {
      roomCode: code,
      isOnline: () => onlineReady,
      broadcast,
      sendTo,
      destroy() {
        destroyed = true;
        window.removeEventListener('beforeunload', onUnload);
        window.removeEventListener('pagehide', onUnload);
        try { broadcast({ type: 'host_closed', roomCode: code }); } catch (_) {}
        if (bc) { try { bc.close(); } catch (_) {} }
        conns.forEach(c => { try { c.close(); } catch (_) {} });
        conns.clear();
        playerToConn.clear();
        if (peer) { try { peer.destroy(); } catch (_) {} }
      }
    };
  }

  function createClient(roomCode, playerId, handlers = {}) {
    const code = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const isDuplicate = createDeduper();
    let peer = null;
    let conn = null;
    let bc = null;
    let connectedVia = null;
    let destroyed = false;
    let reconnectTimer = null;
    let watchdogTimer = null;
    let lastHostSeenAt = 0;

    const emitStatus = (status, detail) => {
      if (handlers.onStatus) handlers.onStatus(status, detail);
    };

    const onHostPacket = (msg, via) => {
      if (destroyed || !msg || typeof msg !== 'object') return;
      if (isDuplicate(msg)) return;
      lastHostSeenAt = Date.now();
      if (!connectedVia) {
        connectedVia = via;
        emitStatus('connected', 'พบสัญญาณห้องเกมแล้ว');
      }
      if (handlers.onMessage) handlers.onMessage(msg);
    };

    if (typeof BroadcastChannel !== 'undefined' && code) {
      try {
        bc = new BroadcastChannel(`gsc_party_${code}`);
        bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || msg._from !== 'host') return;
          if (msg._to && msg._to !== playerId) return;
          onHostPacket(msg, 'bc');
        };
      } catch (err) {
        console.warn('[PartyTransport] Client BroadcastChannel error:', err);
      }
    }

    const sendRaw = (payload) => {
      if (destroyed || !payload || typeof payload !== 'object') return false;
      const enriched = {
        ...payload,
        playerId,
        roomCode: code,
        msgId: payload.msgId || makeMsgId()
      };
      let sent = false;
      if (conn && conn.open) {
        try { conn.send(enriched); sent = true; } catch (_) {}
      }
      if (bc) {
        try { bc.postMessage({ ...enriched, _from: 'client' }); sent = true; } catch (_) {}
      }
      return sent;
    };

    const scheduleReconnect = () => {
      if (destroyed || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!destroyed && (!conn || !conn.open)) connectPeer();
      }, 2800);
    };

    const connectPeer = async () => {
      if (destroyed || !code) return;
      emitStatus('connecting', 'กำลังตรวจสอบห้องกับหน้าจอพิธีกร...');
      // Probe local BroadcastChannel immediately
      if (bc) sendRaw({ type: 'hello' });

      const ok = await loadPeerJs();
      if (destroyed) return;
      if (!ok || typeof window.Peer === 'undefined') {
        if (!connectedVia) {
          setTimeout(() => {
            if (!connectedVia && !destroyed) emitStatus('offline', 'พิธีกรยังไม่ได้เปิดเกม หรือไม่พบสัญญาณเน็ต');
          }, 1600);
        }
        return;
      }
      try {
        if (peer) { try { peer.destroy(); } catch (_) {} }
        peer = new window.Peer(undefined, {
          debug: 0,
          config: {
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' }
            ]
          }
        });
        peer.on('open', () => {
          if (destroyed) return;
          conn = peer.connect(peerIdForRoom(code), { reliable: true });
          conn.on('open', () => {
            if (destroyed) return;
            connectedVia = 'peer';
            lastHostSeenAt = Date.now();
            sendRaw({ type: 'hello' });
            if (handlers.onOpen) handlers.onOpen();
          });
          conn.on('data', (data) => onHostPacket(data, 'peer'));
          conn.on('close', () => {
            if (destroyed) return;
            if (connectedVia === 'peer') connectedVia = null;
            emitStatus('reconnecting', 'พิธีกรปิดห้องหรือสัญญาณขาดชั่วคราว...');
            if (handlers.onHostLost) handlers.onHostLost('conn_closed');
            scheduleReconnect();
          });
          conn.on('error', () => {
            if (!destroyed) scheduleReconnect();
          });
        });
        peer.on('error', () => {
          if (destroyed) return;
          if (!connectedVia) {
            if (bc) sendRaw({ type: 'hello' });
            emitStatus('waiting_host', 'พิธีกรยังไม่ได้เปิดเกม กรุณารอให้พิธีกรเปิดห้องก่อน');
            if (handlers.onHostLost) handlers.onHostLost('peer_unavailable');
            scheduleReconnect();
          }
        });
      } catch (err) {
        console.warn('[PartyTransport] Client Peer error:', err);
        scheduleReconnect();
      }
    };

    // Host heartbeat watchdog (detects silent host tab close within ~8.5s)
    watchdogTimer = setInterval(() => {
      if (destroyed) return;
      if (lastHostSeenAt > 0 && (Date.now() - lastHostSeenAt) > 8500) {
        lastHostSeenAt = 0;
        connectedVia = null;
        emitStatus('reconnecting', 'ขาดการติดต่อกับพิธีกร กำลังรอสัญญาณกลับ...');
        if (handlers.onHostLost) handlers.onHostLost('heartbeat_timeout');
        scheduleReconnect();
      }
    }, 2000);

    const onVis = () => {
      if (document.visibilityState === 'visible' && !destroyed) {
        if (!conn || !conn.open) connectPeer();
        else sendRaw({ type: 'hello' });
      }
    };
    const onUnload = () => {
      try { sendRaw({ type: 'bye' }); } catch (_) {}
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);

    connectPeer();

    return {
      send: sendRaw,
      reconnect: connectPeer,
      destroy() {
        destroyed = true;
        clearTimeout(reconnectTimer);
        clearInterval(watchdogTimer);
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('beforeunload', onUnload);
        window.removeEventListener('pagehide', onUnload);
        try { sendRaw({ type: 'bye' }); } catch (_) {}
        if (bc) { try { bc.close(); } catch (_) {} }
        if (conn) { try { conn.close(); } catch (_) {} }
        if (peer) { try { peer.destroy(); } catch (_) {} }
      }
    };
  }

  return { makeRoomCode, makeToken, makeMsgId, createHost, createClient };
})();
