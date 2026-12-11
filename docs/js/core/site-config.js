/* ============================================================================
   SITE-CONFIG.JS — สวิตช์เปิด/ปิดเว็บทั้งเว็บชั่วคราว (ไม่กระทบแอป APK)
   วิธีปิดเว็บชั่วคราว: เปลี่ยน webEnabled จาก true เป็น false แล้วบันทึก
   ============================================================================ */
(function () {
  'use strict';

  var CONFIG = {
    webEnabled: false,
    closedTitle: 'ปิดให้บริการชั่วคราว',
    closedMessage: 'หน้าเว็บนี้ปิดให้บริการชั่วคราว กรุณาลองใหม่อีกครั้งภายหลัง'
  };

  window.GSC_SITE_CONFIG = CONFIG;

  var isApk = false;
  try {
    isApk = (typeof window.AndroidBridge !== 'undefined') ||
      (window.location && window.location.hostname === 'appassets.androidplatform.net');
  } catch (_) {}

  if (isApk || CONFIG.webEnabled !== false) {
    window.GSC_SITE_CLOSED = false;
    return;
  }

  window.GSC_SITE_CLOSED = true;

  var isHostPage = false;
  try {
    var path = (window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
    isHostPage = !/\/(player|mc)\.html?$/.test(path);
  } catch (_) {}

  var style = document.createElement('style');
  style.id = 'gsc-site-closed-style';
  style.textContent =
    'html.gsc-site-closed body > :not(#gsc-site-closed-overlay){display:none!important;}' +
    '#gsc-site-closed-overlay{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;' +
    'background:radial-gradient(circle at 50% 25%,#2a1163 0%,#12062d 55%,#070314 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;text-align:center;}' +
    '.gsc-sc-card{max-width:380px;width:100%;padding:28px 24px;border-radius:24px;background:rgba(20,9,52,0.92);border:2px solid rgba(192,156,255,0.45);box-shadow:0 22px 60px rgba(0,0,0,0.65);}' +
    '.gsc-sc-ico{font-size:2.6rem;margin-bottom:10px;user-select:none;}' +
    '.gsc-sc-title{margin:0 0 8px;font-size:1.35rem;font-weight:800;color:#fff69e;}' +
    '.gsc-sc-msg{margin:0;font-size:0.95rem;line-height:1.5;color:#d7cbff;}' +
    '.gsc-sc-owner-btn{margin-top:20px;padding:7px 14px;border-radius:999px;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.05);color:rgba(215,203,255,0.58);font-family:inherit;font-size:0.74rem;cursor:pointer;}' +
    '.gsc-sc-owner-btn:hover{color:#fff69e;border-color:rgba(255,246,158,0.4);}';
  (document.head || document.documentElement).appendChild(style);
  document.documentElement.classList.add('gsc-site-closed');

  function openOwnerGate() {
    window.GSC_SITE_CLOSED = false;
    window.GSC_OWNER_BYPASS_CLOSED = true;
    document.documentElement.classList.remove('gsc-site-closed');
    var el = document.getElementById('gsc-site-closed-overlay');
    if (el && el.parentNode) el.parentNode.removeChild(el);
    if (window.GSC && window.GSC.HostGate && typeof window.GSC.HostGate.openFromClosedSite === 'function') {
      window.GSC.HostGate.openFromClosedSite();
    }
  }

  function mountClosedScreen() {
    if (!document.body || document.getElementById('gsc-site-closed-overlay')) return;
    var wrap = document.createElement('div');
    wrap.id = 'gsc-site-closed-overlay';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    var card = document.createElement('div');
    card.className = 'gsc-sc-card';
    var ico = document.createElement('div');
    ico.className = 'gsc-sc-ico';
    ico.textContent = '🔒';
    var h1 = document.createElement('h1');
    h1.className = 'gsc-sc-title';
    h1.textContent = CONFIG.closedTitle;
    var p = document.createElement('p');
    p.className = 'gsc-sc-msg';
    p.textContent = CONFIG.closedMessage;
    card.appendChild(ico);
    card.appendChild(h1);
    card.appendChild(p);

    if (isHostPage) {
      var taps = 0;
      ico.style.cursor = 'pointer';
      ico.addEventListener('click', function () {
        taps += 1;
        if (taps >= 5) openOwnerGate();
      });
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gsc-sc-owner-btn';
      btn.textContent = 'สำหรับเจ้าของเว็บ';
      btn.addEventListener('click', openOwnerGate);
      card.appendChild(btn);
    }

    wrap.appendChild(card);
    document.body.prepend(wrap);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountClosedScreen);
  } else {
    mountClosedScreen();
  }
})();
