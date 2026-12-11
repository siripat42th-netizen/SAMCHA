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

  var style = document.createElement('style');
  style.id = 'gsc-site-closed-style';
  style.textContent =
    'html.gsc-site-closed body > :not(#gsc-site-closed-overlay){display:none!important;}' +
    '#gsc-site-closed-overlay{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;' +
    'background:radial-gradient(circle at 50% 25%,#2a1163 0%,#12062d 55%,#070314 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;text-align:center;}' +
    '.gsc-sc-card{max-width:380px;width:100%;padding:28px 24px;border-radius:24px;background:rgba(20,9,52,0.92);border:2px solid rgba(192,156,255,0.45);box-shadow:0 22px 60px rgba(0,0,0,0.65);}' +
    '.gsc-sc-ico{font-size:2.6rem;margin-bottom:10px;}' +
    '.gsc-sc-title{margin:0 0 8px;font-size:1.35rem;font-weight:800;color:#fff69e;}' +
    '.gsc-sc-msg{margin:0;font-size:0.95rem;line-height:1.5;color:#d7cbff;}';
  (document.head || document.documentElement).appendChild(style);
  document.documentElement.classList.add('gsc-site-closed');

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
    wrap.appendChild(card);
    document.body.prepend(wrap);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountClosedScreen);
  } else {
    mountClosedScreen();
  }
})();
