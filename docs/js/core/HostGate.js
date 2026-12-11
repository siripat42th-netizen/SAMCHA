/* ============================================================================
   HOSTGATE.JS — Web Host Password Gate (Bypassed automatically inside Android APK)
   SECURITY BOUNDARY NOTE:
   - This client-side SHA-256 PIN gate + lockout is a UX deterrence gate only for
     static GitHub Pages hosting. Because static files have no backend, determined
     users with DevTools/View Source can bypass client-side checks.
   - For strict cryptographic authorization, place the host page behind server-side
     access control (e.g., Cloudflare Access / Workers).
   ============================================================================ */
(function () {
  'use strict';
  window.GSC = window.GSC || {};

  const SALT = 'SAMCHA_HOST_GATE_v5::';
  const TARGET_HASH = 'b1bfd394814ecbe5c7fe49edcd9d561af3edc437701ea2d5ed2a59d3b992bb69';
  const MAX_FAILS = 10;
  const COOLDOWN_MS = 48 * 60 * 60 * 1000;
  const LOCK_STORAGE_KEY = 'gsc_host_gate_state_v1';

  function isAndroidApk() {
    try {
      if (typeof window.AndroidBridge !== 'undefined') return true;
      if (window.location && window.location.hostname === 'appassets.androidplatform.net') return true;
    } catch (_) {}
    return false;
  }

  function loadLockState() {
    try {
      const raw = localStorage.getItem(LOCK_STORAGE_KEY);
      if (!raw) return { failCount: 0, lockUntil: 0 };
      const parsed = JSON.parse(raw);
      return {
        failCount: Math.max(0, Number(parsed.failCount) || 0),
        lockUntil: Math.max(0, Number(parsed.lockUntil) || 0)
      };
    } catch (_) {
      return { failCount: 0, lockUntil: 0 };
    }
  }

  function saveLockState(fc, lu) {
    try {
      if (!fc && !lu) {
        localStorage.removeItem(LOCK_STORAGE_KEY);
      } else {
        localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify({ failCount: fc, lockUntil: lu }));
      }
    } catch (_) {}
  }

  function formatRemaining(ms) {
    const totalSec = Math.max(1, Math.ceil(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const parts = [];
    if (hrs > 0) parts.push(`${hrs} ชม.`);
    if (mins > 0 || hrs > 0) parts.push(`${mins} นาที`);
    parts.push(`${secs} วินาที`);
    return parts.join(' ');
  }

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(String(str));
    }
    const out = [];
    const s = unescape(encodeURIComponent(String(str)));
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xff);
    return new Uint8Array(out);
  }

  function rotr(n, x) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256Hex(str) {
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];

    const bytes = toUtf8Bytes(str);
    const bitLen = bytes.length * 8;
    const rem = (bytes.length + 1) % 64;
    const padZeros = rem <= 56 ? (56 - rem) : (120 - rem);
    const padded = new Uint8Array(bytes.length + 1 + padZeros + 8);
    padded.set(bytes, 0);
    padded[bytes.length] = 0x80;

    const hi = Math.floor(bitLen / 0x100000000);
    const lo = bitLen >>> 0;
    const lenPos = padded.length - 8;
    padded[lenPos] = (hi >>> 24) & 0xff;
    padded[lenPos + 1] = (hi >>> 16) & 0xff;
    padded[lenPos + 2] = (hi >>> 8) & 0xff;
    padded[lenPos + 3] = hi & 0xff;
    padded[lenPos + 4] = (lo >>> 24) & 0xff;
    padded[lenPos + 5] = (lo >>> 16) & 0xff;
    padded[lenPos + 6] = (lo >>> 8) & 0xff;
    padded[lenPos + 7] = lo & 0xff;

    const w = new Uint32Array(64);
    for (let offset = 0; offset < padded.length; offset += 64) {
      for (let i = 0; i < 16; i++) {
        const j = offset + i * 4;
        w[i] = ((padded[j] << 24) | (padded[j + 1] << 16) | (padded[j + 2] << 8) | padded[j + 3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
        const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = H[0], b = H[1], c = H[2], d = H[3];
      let e = H[4], f = H[5], g = H[6], h = H[7];

      for (let i = 0; i < 64; i++) {
        const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        const ch = (e & f) ^ ((~e) & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }

    let hex = '';
    for (let i = 0; i < 8; i++) {
      hex += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
    }
    return hex;
  }

  let unlocked = isAndroidApk();
  const callbacks = [];
  const initState = loadLockState();
  let failCount = initState.failCount;
  let lockUntil = initState.lockUntil;
  let cooldownTimer = null;
  let guardObserver = null;
  let uiBound = false;

  function flushCallbacks() {
    while (callbacks.length) {
      const fn = callbacks.shift();
      try { fn(); } catch (err) { console.error('[HostGate] Callback error:', err); }
    }
  }

  function removeOverlayEl() {
    const el = document.getElementById('host-gate-overlay');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function unlockHost() {
    if (unlocked) return;
    unlocked = true;
    failCount = 0;
    lockUntil = 0;
    saveLockState(0, 0);
    if (cooldownTimer) { clearInterval(cooldownTimer); cooldownTimer = null; }
    if (guardObserver) { guardObserver.disconnect(); guardObserver = null; }
    document.documentElement.classList.remove('host-locked');
    const overlay = document.getElementById('host-gate-overlay');
    if (overlay) {
      overlay.classList.add('unlocking');
      setTimeout(removeOverlayEl, 260);
    }
    flushCallbacks();
  }

  function verifyPin(rawInput) {
    const clean = String(rawInput || '').trim();
    if (!clean) return false;
    return sha256Hex(SALT + clean) === TARGET_HASH;
  }

  function setupGateUI() {
    if (window.GSC_SITE_CLOSED) return;
    if (unlocked) {
      document.documentElement.classList.remove('host-locked');
      removeOverlayEl();
      flushCallbacks();
      return;
    }

    document.documentElement.classList.add('host-locked');
    const overlay = document.getElementById('host-gate-overlay');
    const card = document.getElementById('host-gate-card');
    const form = document.getElementById('host-gate-form');
    const input = document.getElementById('host-gate-input');
    const errEl = document.getElementById('host-gate-err');
    const submitBtn = document.getElementById('host-gate-submit');
    const eyeBtn = document.getElementById('host-gate-eye');

    if (!overlay || !form || !input) return;
    if (uiBound) {
      if (Date.now() >= lockUntil) setTimeout(() => { try { input.focus(); } catch (_) {} }, 60);
      return;
    }
    uiBound = true;

    const showErr = (msg, shouldShake) => {
      if (errEl) {
        errEl.textContent = msg;
        errEl.classList.add('show');
      }
      if (shouldShake && card) {
        card.classList.remove('shake');
        void card.offsetWidth;
        card.classList.add('shake');
      }
    };

    const clearErr = () => {
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.remove('show');
      }
    };

    const runCooldown = (untilTs, shakeOnce) => {
      lockUntil = untilTs;
      saveLockState(failCount, lockUntil);
      if (submitBtn) submitBtn.disabled = true;
      input.disabled = true;
      if (cooldownTimer) { clearInterval(cooldownTimer); cooldownTimer = null; }

      const tick = (doShake) => {
        const remainMs = lockUntil - Date.now();
        if (remainMs <= 0) {
          if (cooldownTimer) { clearInterval(cooldownTimer); cooldownTimer = null; }
          failCount = 0;
          lockUntil = 0;
          saveLockState(0, 0);
          if (submitBtn) submitBtn.disabled = false;
          input.disabled = false;
          clearErr();
          input.focus();
          return;
        }
        showErr(`กรอกรหัสผิดครบ ${MAX_FAILS} ครั้ง ล็อกชั่วคราว เหลือ ${formatRemaining(remainMs)}`, doShake);
      };

      tick(!!shakeOnce);
      cooldownTimer = setInterval(() => tick(false), 1000);
    };

    if (eyeBtn) {
      eyeBtn.addEventListener('click', () => {
        const isPwd = input.type === 'password';
        input.type = isPwd ? 'text' : 'password';
        eyeBtn.textContent = isPwd ? '🙈' : '👁';
        eyeBtn.setAttribute('aria-label', isPwd ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน');
        input.focus();
      });
    }

    input.addEventListener('input', () => {
      if (errEl && errEl.classList.contains('show') && Date.now() >= lockUntil) clearErr();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (Date.now() < lockUntil) return;
      const val = input.value.trim();
      if (!val) {
        showErr('กรุณากรอกรหัสผ่าน', true);
        input.focus();
        return;
      }
      if (verifyPin(val)) {
        input.value = '';
        unlockHost();
      } else {
        failCount += 1;
        input.value = '';
        if (failCount >= MAX_FAILS) {
          runCooldown(Date.now() + COOLDOWN_MS, true);
        } else {
          saveLockState(failCount, 0);
          const left = MAX_FAILS - failCount;
          showErr(`รหัสผ่านไม่ถูกต้อง (เหลือโอกาสอีก ${left} ครั้ง)`, true);
          input.focus();
        }
      }
    });

    // Resume existing 48-hour lockout if user reloaded the page
    if (lockUntil > Date.now()) {
      runCooldown(lockUntil, false);
    } else if (lockUntil > 0) {
      failCount = 0;
      lockUntil = 0;
      saveLockState(0, 0);
    }

    // Guard against accidental removal of lock class while still locked
    guardObserver = new MutationObserver(() => {
      if (unlocked) return;
      if (!document.documentElement.classList.contains('host-locked')) {
        document.documentElement.classList.add('host-locked');
      }
      if (!document.getElementById('host-gate-overlay') && overlay && document.body) {
        document.body.prepend(overlay);
      }
    });
    guardObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    if (document.body) {
      guardObserver.observe(document.body, { childList: true });
    }

    if (Date.now() >= lockUntil) {
      setTimeout(() => { try { input.focus(); } catch (_) {} }, 60);
    }
  }

  GSC.HostGate = {
    isAndroidApk,
    isUnlocked() { return unlocked; },
    verifyPin,
    openFromClosedSite() {
      setupGateUI();
    },
    whenUnlocked(fn) {
      if (typeof fn !== 'function') return;
      if (unlocked && !window.GSC_SITE_CLOSED) {
        fn();
      } else {
        callbacks.push(fn);
      }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupGateUI);
  } else {
    setupGateUI();
  }
})();
