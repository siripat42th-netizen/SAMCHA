/* ============================================================================
   WEBSWITCH.JS — สวิตช์เปิด-ปิดเว็บไซต์ GitHub Pages ทั้งในแอป APK และบนหน้าเว็บ
   Security Hardening:
   - ใน Android APK: เก็บ Fine-Grained PAT ใน Native SharedPreferences (excluded from backup)
     และเรียก GitHub API ผ่าน Native Bridge โดยไม่ส่งค่า PAT กลับเข้า page JS
   - ใน Web Browser: เก็บ Fine-Grained PAT ใน sessionStorage เท่านั้น (หายอัตโนมัติเมื่อปิดแท็บ)
     และลบค่าตกค้างใน localStorage เสมอ เพื่อลดความเสี่ยงจาก third-party scripts
   ============================================================================ */
(function () {
  'use strict';
  window.GSC = window.GSC || {};

  const SESSION_TOKEN_KEY = 'gsc_gh_web_switch_session_token_v1';
  const LEGACY_LOCAL_KEY = 'gsc_gh_web_switch_token_v1';
  const REPO_OWNER = 'siripat42th-netizen';
  const REPO_NAME = 'SAMCHA';
  const BRANCH = 'main';
  const FILE_PATH = 'docs/js/core/site-config.js';
  const API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${FILE_PATH}`;

  function purgeLegacyLocalStorage() {
    try { localStorage.removeItem(LEGACY_LOCAL_KEY); } catch (_) {}
  }
  purgeLegacyLocalStorage();

  function hasNativeTokenBridge() {
    return typeof window.AndroidBridge !== 'undefined' &&
      typeof window.AndroidBridge.hasNativeGithubToken === 'function' &&
      typeof window.AndroidBridge.saveNativeGithubToken === 'function' &&
      typeof window.AndroidBridge.clearNativeGithubToken === 'function' &&
      typeof window.AndroidBridge.githubRequestWithStoredToken === 'function';
  }

  function hasConfiguredToken() {
    purgeLegacyLocalStorage();
    if (hasNativeTokenBridge()) {
      try { return window.AndroidBridge.hasNativeGithubToken() === true; } catch (_) { return false; }
    }
    try { return String(sessionStorage.getItem(SESSION_TOKEN_KEY) || '').trim().length >= 15; } catch (_) { return false; }
  }

  function getSessionToken() {
    if (hasNativeTokenBridge()) return '';
    try { return String(sessionStorage.getItem(SESSION_TOKEN_KEY) || '').trim(); } catch (_) { return ''; }
  }

  function saveToken(val) {
    purgeLegacyLocalStorage();
    const clean = String(val || '').trim();
    if (hasNativeTokenBridge()) {
      try {
        if (clean) return window.AndroidBridge.saveNativeGithubToken(clean) === true;
        window.AndroidBridge.clearNativeGithubToken();
        return true;
      } catch (_) {
        return false;
      }
    }
    try {
      if (clean) sessionStorage.setItem(SESSION_TOKEN_KEY, clean);
      else sessionStorage.removeItem(SESSION_TOKEN_KEY);
      return true;
    } catch (_) {
      return false;
    }
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(String(str));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const bin = atob(String(b64 || '').replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function parseNativeResponse(raw) {
    const str = String(raw || '');
    const nl = str.indexOf('\n');
    const status = nl >= 0 ? parseInt(str.slice(0, nl), 10) : 0;
    const text = nl >= 0 ? str.slice(nl + 1) : '';
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) {}
    return { ok: status >= 200 && status < 300, status, json, text };
  }

  async function ghApi(method, url, useStoredToken = false, bodyObj = null) {
    const bodyStr = bodyObj ? JSON.stringify(bodyObj) : '';

    // Native-mediated path inside APK: PAT never touches page JS when useStoredToken=true
    if (hasNativeTokenBridge()) {
      try {
        const raw = useStoredToken
          ? window.AndroidBridge.githubRequestWithStoredToken(method, url, bodyStr)
          : window.AndroidBridge.githubRequest(method, url, '', bodyStr);
        const parsed = parseNativeResponse(raw);
        if (parsed.status > 0) return parsed;
      } catch (_) {}
    }

    const token = useStoredToken ? getSessionToken() : '';
    const headers = { 'Accept': 'application/vnd.github+json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (bodyObj) headers['Content-Type'] = 'application/json';

    const res = await fetch(url, {
      method,
      headers,
      body: bodyObj ? bodyStr : undefined,
      cache: 'no-store'
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) {}
    return { ok: res.ok, status: res.status, json, text };
  }

  function parseWebEnabled(content) {
    const m = String(content || '').match(/webEnabled\s*:\s*(true|false)/);
    if (!m) return null;
    return m[1] === 'true';
  }

  const WebSwitch = {
    busy: false,
    currentEnabled: null,

    init() {
      if (this._bound) return;
      this._bound = true;

      const btnOn = document.getElementById('btn-web-enable');
      const btnOff = document.getElementById('btn-web-disable');
      const btnRef = document.getElementById('btn-web-switch-refresh');
      const btnSave = document.getElementById('btn-save-gh-token');
      const btnClear = document.getElementById('btn-clear-gh-token');
      const btnEye = document.getElementById('btn-gh-token-eye');
      const inp = document.getElementById('inp-gh-web-token');

      if (btnOn) btnOn.onclick = () => this.setWebEnabled(true);
      if (btnOff) btnOff.onclick = () => this.setWebEnabled(false);
      if (btnRef) btnRef.onclick = () => this.checkStatus(true);
      if (btnSave) btnSave.onclick = () => this.handleSaveToken(false);
      if (btnClear) btnClear.onclick = () => this.handleSaveToken(true);
      if (inp) {
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); this.handleSaveToken(false); }
        });
      }
      if (btnEye && inp) {
        btnEye.onclick = () => {
          const isPwd = inp.type === 'password';
          inp.type = isPwd ? 'text' : 'password';
          btnEye.textContent = isPwd ? '🙈' : '👁';
        };
      }

      document.querySelectorAll('.web-switch-shortcut-btn').forEach(b => {
        b.onclick = () => {
          if (GSC.AudioEngine) GSC.AudioEngine.playTap();
          this.openPanel();
        };
      });

      this.syncTokenUI();
      this.checkStatus(false);

      if (window.GSC_OWNER_BYPASS_CLOSED && GSC.UI) {
        setTimeout(() => {
          GSC.UI.toast('🔓 เข้าโหมดเจ้าของเว็บแล้ว • กดปุ่ม 🌐 ด้านบนเพื่อเปิดเว็บได้เลย');
        }, 700);
      }
    },

    openPanel() {
      if (GSC.App && typeof GSC.App.openSettings === 'function') {
        GSC.App.openSettings(false);
      }
      this.syncTokenUI();
      this.checkStatus(false);
      setTimeout(() => {
        const card = document.getElementById('web-switch-card');
        if (card && typeof card.scrollIntoView === 'function') {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 120);
    },

    syncTokenUI() {
      const configured = hasConfiguredToken();
      const isNative = hasNativeTokenBridge();
      const inp = document.getElementById('inp-gh-web-token');
      const details = document.getElementById('web-switch-key-details');
      const summary = document.getElementById('web-switch-key-summary');
      const hint = document.getElementById('web-switch-key-hint');
      if (inp && document.activeElement !== inp) {
        // Never re-populate native token back into DOM input; on web show session token only
        inp.value = isNative ? '' : getSessionToken();
        inp.placeholder = (isNative && configured)
          ? '•••••••••••••••••••• (บันทึกในระบบปลอดภัยของแอปแล้ว)'
          : 'วาง Fine-grained PAT (สิทธิ์ Contents: Read & write เฉพาะ repo นี้)...';
      }
      if (summary) {
        summary.textContent = configured
          ? (isNative ? '🔑 ตั้งค่ารหัสกุญแจในแอปแล้ว (แตะหากต้องการเปลี่ยน)' : '🔑 ตั้งค่ารหัสกุญแจสำหรับเซสชันนี้แล้ว')
          : '🔑 ใส่รหัสกุญแจ GitHub (Fine-grained PAT) เพื่อใช้งานปุ่ม';
      }
      if (hint) {
        hint.textContent = isNative
          ? 'ในแอป APK รหัสกุญแจถูกเก็บในพื้นที่ปลอดภัยของระบบ (ไม่เก็บในเว็บและไม่สำรองข้อมูลขึ้นคลาวด์) แนะนำใช้ Fine-grained PAT เฉพาะโปรเจกต์ SAMCHA'
          : 'บนเว็บเบราว์เซอร์ รหัสกุญแจจะเก็บชั่วคราวเฉพาะแท็บ/เซสชันนี้เท่านั้น (ปิดแท็บแล้วลบอัตโนมัติ) แนะนำใช้ Fine-grained PAT เฉพาะโปรเจกต์ SAMCHA';
      }
      if (details) {
        details.open = !configured;
      }
    },

    setBadge(state, label) {
      const badge = document.getElementById('web-switch-badge');
      if (badge) {
        badge.textContent = label;
        badge.className = `web-switch-badge ${state || ''}`.trim();
      }
      document.querySelectorAll('.web-switch-shortcut-btn').forEach(b => {
        b.classList.toggle('is-web-on', state === 'on');
        b.classList.toggle('is-web-off', state === 'off');
        b.title = state === 'off' ? 'เว็บปิดชั่วคราวอยู่ (แตะเพื่อเปิด-ปิด)' : 'สวิตช์เปิด-ปิดเว็บ';
      });
    },

    setStatus(msg, cls = '') {
      const el = document.getElementById('web-switch-status');
      if (!el) return;
      el.textContent = msg;
      el.className = `party-url-status ${cls}`.trim();
    },

    setButtonsDisabled(disabled) {
      ['btn-web-enable', 'btn-web-disable', 'btn-web-switch-refresh'].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.disabled = !!disabled;
      });
    },

    handleSaveToken(clear = false) {
      const inp = document.getElementById('inp-gh-web-token');
      if (clear) {
        saveToken('');
        if (inp) inp.value = '';
        this.syncTokenUI();
        this.setStatus('ลบรหัสกุญแจออกเรียบร้อยแล้ว', '');
        if (GSC.UI) GSC.UI.toast('ลบรหัสกุญแจแล้ว');
        return;
      }
      const val = inp ? inp.value.trim() : '';
      if (!val || val.length < 15) {
        this.setStatus('รหัสกุญแจไม่ถูกต้อง กรุณาวาง Fine-grained PAT จาก GitHub ให้ครบ', 'error');
        if (inp) inp.focus();
        return;
      }
      const ok = saveToken(val);
      if (!ok) {
        this.setStatus('บันทึกรหัสกุญแจไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
        return;
      }
      if (hasNativeTokenBridge() && inp) inp.value = '';
      this.syncTokenUI();
      this.setStatus(
        hasNativeTokenBridge()
          ? 'บันทึกรหัสกุญแจในระบบปลอดภัยของแอปเรียบร้อย พร้อมกดเปิด-ปิดเว็บได้เลย'
          : 'บันทึกรหัสกุญแจสำหรับเซสชันนี้เรียบร้อย (จะลบอัตโนมัติเมื่อปิดเบราว์เซอร์)',
        'ok'
      );
      if (GSC.UI) GSC.UI.toast('บันทึกรหัสกุญแจเรียบร้อย!');
      this.checkStatus(false);
    },

    async checkStatus(showToast = false) {
      if (this.busy) return;
      this.setBadge('loading', '⏳ กำลังเช็กสถานะ...');
      try {
        const useToken = hasConfiguredToken();
        const url = `${API_URL}?ref=${BRANCH}&t=${Date.now()}`;
        const res = await ghApi('GET', url, useToken);
        if (!res.ok || !res.json || !res.json.content) {
          if (res.status === 401 || res.status === 403) {
            this.setBadge('', '⚠️ เช็กสถานะไม่ได้');
            this.setStatus('รหัสกุญแจไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบรหัสกุญแจใหม่', 'error');
          } else {
            this.setBadge('', '⚠️ เช็กสถานะไม่ได้');
            this.setStatus('ไม่สามารถเชื่อมต่อ GitHub ได้ในขณะนี้ (ตรวจอินเทอร์เน็ต)', 'error');
          }
          return null;
        }
        const text = base64ToUtf8(res.json.content);
        const enabled = parseWebEnabled(text);
        this.currentEnabled = enabled;
        if (enabled === true) {
          this.setBadge('on', '🟢 เว็บเปิดใช้งานปกติ');
          this.setStatus('สถานะล่าสุดบน GitHub: เปิดเว็บใช้งานปกติ (คนทั่วไปเข้าหน้าเว็บได้)', 'ok');
        } else if (enabled === false) {
          this.setBadge('off', '🔴 ปิดเว็บชั่วคราวอยู่');
          this.setStatus('สถานะล่าสุดบน GitHub: ปิดเว็บชั่วคราว (หน้าเว็บขึ้นแจ้งปิดให้บริการ • แอป APK เล่นได้ปกติ)', 'error');
        } else {
          this.setBadge('', '⚠️ ไม่ทราบสถานะ');
        }
        if (showToast && GSC.UI) {
          GSC.UI.toast(enabled === false ? 'สถานะตอนนี้: ปิดเว็บชั่วคราวอยู่' : 'สถานะตอนนี้: เปิดเว็บใช้งานปกติ');
        }
        return { enabled, sha: res.json.sha, content: text };
      } catch (_) {
        this.setBadge('', '⚠️ ออฟไลน์');
        this.setStatus('เชื่อมต่ออินเทอร์เน็ตไม่ได้ จึงเช็กสถานะเว็บไม่ได้', 'error');
        return null;
      }
    },

    async setWebEnabled(targetEnabled, retryCount = 0) {
      if (this.busy) return;
      if (!hasConfiguredToken()) {
        const details = document.getElementById('web-switch-key-details');
        const inp = document.getElementById('inp-gh-web-token');
        if (details) details.open = true;
        if (inp) inp.focus();
        this.setStatus('กรุณาใส่รหัสกุญแจ GitHub ด้านล่างและกดบันทึกก่อนใช้งาน', 'error');
        if (GSC.UI) GSC.UI.toast('กรุณาใส่รหัสกุญแจ GitHub ก่อนใช้งาน');
        return;
      }

      this.busy = true;
      this.setButtonsDisabled(true);
      const actionLabel = targetEnabled ? 'เปิดเว็บ' : 'ปิดเว็บชั่วคราว';
      this.setBadge('loading', `⏳ กำลังสั่ง${actionLabel}...`);
      this.setStatus(`กำลังส่งคำสั่ง${actionLabel}ไปที่ GitHub...`, '');

      try {
        const getUrl = `${API_URL}?ref=${BRANCH}&t=${Date.now()}`;
        const cur = await ghApi('GET', getUrl, true);
        if (!cur.ok || !cur.json || !cur.json.sha || !cur.json.content) {
          if (cur.status === 401 || cur.status === 403) {
            this.setStatus('รหัสกุญแจ GitHub ไม่ถูกต้องหรือไม่มีสิทธิ์แก้ไฟล์ กรุณาตรวจสอบใหม่', 'error');
          } else if (cur.status === 404) {
            this.setStatus('ไม่พบไฟล์ตั้งค่าบน GitHub กรุณาอัปโหลดไฟล์ชุดใหม่ขึ้น GitHub ก่อน', 'error');
          } else {
            this.setStatus(`เชื่อมต่อ GitHub ไม่สำเร็จ (รหัส ${cur.status || 'ออฟไลน์'})`, 'error');
          }
          this.setBadge('', '⚠️ ทำรายการไม่สำเร็จ');
          return;
        }

        const oldContent = base64ToUtf8(cur.json.content);
        const already = parseWebEnabled(oldContent);
        if (already === targetEnabled) {
          this.currentEnabled = targetEnabled;
          this.setBadge(targetEnabled ? 'on' : 'off', targetEnabled ? '🟢 เว็บเปิดใช้งานปกติ' : '🔴 ปิดเว็บชั่วคราวอยู่');
          this.setStatus(targetEnabled ? 'เว็บเปิดใช้งานอยู่แล้วครับ' : 'เว็บปิดชั่วคราวอยู่แล้วครับ', targetEnabled ? 'ok' : 'error');
          if (GSC.UI) GSC.UI.toast(targetEnabled ? 'เว็บเปิดอยู่แล้ว' : 'เว็บปิดอยู่แล้ว');
          return;
        }

        const updatedContent = oldContent.replace(/webEnabled\s*:\s*(true|false)/, `webEnabled: ${targetEnabled ? 'true' : 'false'}`);
        const putRes = await ghApi('PUT', API_URL, true, {
          message: targetEnabled ? 'Enable website' : 'Disable website temporarily',
          content: utf8ToBase64(updatedContent),
          sha: cur.json.sha,
          branch: BRANCH,
          committer: {
            name: 'SAMCHA',
            email: 'siripat42th-netizen@users.noreply.github.com'
          }
        });

        if (putRes.status === 409 && retryCount < 1) {
          this.busy = false;
          this.setButtonsDisabled(false);
          return this.setWebEnabled(targetEnabled, retryCount + 1);
        }

        if (!putRes.ok) {
          if (putRes.status === 401 || putRes.status === 403) {
            this.setStatus('รหัสกุญแจไม่มีสิทธิ์เขียนไฟล์ (ต้องเปิดสิทธิ์ Contents แบบ Read and write)', 'error');
          } else {
            this.setStatus(`ส่งคำสั่งไม่สำเร็จ (รหัส ${putRes.status || 'ออฟไลน์'}) ลองกดใหม่อีกครั้ง`, 'error');
          }
          this.setBadge('', '⚠️ ทำรายการไม่สำเร็จ');
          return;
        }

        this.currentEnabled = targetEnabled;
        if (targetEnabled) {
          this.setBadge('on', '🟢 เว็บเปิดใช้งานปกติ');
          this.setStatus('สั่งเปิดเว็บเรียบร้อยแล้ว! รอประมาณ 1–2 นาทีหน้าเว็บจะเปิดใช้งานตามปกติ', 'ok');
          if (GSC.AudioEngine) GSC.AudioEngine.playCorrect(2);
          if (GSC.UI) GSC.UI.toast('🟢 เปิดเว็บแล้ว! รอประมาณ 1–2 นาที');
        } else {
          this.setBadge('off', '🔴 ปิดเว็บชั่วคราวอยู่');
          this.setStatus('สั่งปิดเว็บชั่วคราวเรียบร้อยแล้ว! รอประมาณ 1–2 นาทีหน้าเว็บจะปิดทุกหน้า (แอป APK ยังเล่นได้ปกติ)', 'error');
          if (GSC.AudioEngine) GSC.AudioEngine.playTap();
          if (GSC.UI) GSC.UI.toast('🔴 ปิดเว็บชั่วคราวแล้ว! รอประมาณ 1–2 นาที');
        }
      } catch (_) {
        this.setBadge('', '⚠️ เชื่อมต่อไม่ได้');
        this.setStatus('เชื่อมต่ออินเทอร์เน็ตไม่ได้ กรุณาเช็กสัญญาณแล้วลองใหม่', 'error');
      } finally {
        this.busy = false;
        this.setButtonsDisabled(false);
      }
    }
  };

  GSC.WebSwitch = WebSwitch;
})();
