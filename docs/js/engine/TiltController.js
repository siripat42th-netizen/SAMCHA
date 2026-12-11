window.GSC = window.GSC || {};
GSC.TiltController = {
  _startTimer: null, _watchdog: null, _webSensor: null, _onTelemetry: null, _onFallback: null,
  triggerDeg: 28, invertAxis: false, active: false, pausedByLifecycle: false,
  configure(triggerDeg, invertAxis) {
    this.triggerDeg = Number(triggerDeg) || 28;
    this.invertAxis = !!invertAxis;
    GSC.NativeBridge.configureTilt(this.triggerDeg, this.invertAxis);
  },
  bindCallbacks(onTelemetry, onFallback) {
    this._onTelemetry = onTelemetry; this._onFallback = onFallback;
    window.onNativeTilt = (relDeg, norm, calibrated, action) => {
      if (!this.active || this.pausedByLifecycle) return;
      if (action === 'UNAVAILABLE') { this.fallbackToTouch('เซนเซอร์เอียงหยุดทำงาน สลับเป็นโหมดแตะปุ่มให้อัตโนมัติ'); return; }
      if (GSC.NativeBridge.isAndroid()) this._armWatchdog(2500);
      if (this._onTelemetry) this._onTelemetry(relDeg, norm, calibrated, action);
    };
  },
  pauseForBackground() {
    this.pausedByLifecycle = true;
    if (this._watchdog) { clearTimeout(this._watchdog); this._watchdog = null; }
  },
  resumeFromBackground() {
    if (!this.active) { this.pausedByLifecycle = false; return; }
    this.pausedByLifecycle = false;
    this._armWatchdog(3200);
  },
  startDelayed(delayMs = 420) {
    this.stop(); this.active = true; this.pausedByLifecycle = false;
    this._startTimer = setTimeout(() => { if (this.active && !this.pausedByLifecycle) this._startNow(); }, delayMs);
  },
  recalibrate() {
    GSC.NativeBridge.recalibrate();
    if (this._webSensor) { this._webSensor.baseline = null; this._webSensor.samples = []; this._webSensor.locked = false; this._webSensor.lastTrig = -1e9; }
    GSC.UI.toast('รีคาลิเบรตมุมหน้าผากเรียบร้อย!');
  },
  stop() {
    this.active = false; this.pausedByLifecycle = false;
    if (this._startTimer) { clearTimeout(this._startTimer); this._startTimer = null; }
    if (this._watchdog) { clearTimeout(this._watchdog); this._watchdog = null; }
    GSC.NativeBridge.stopTilt();
    if (this._webSensor) { window.removeEventListener('devicemotion', this._webSensor.handler); this._webSensor = null; }
  },
  _armWatchdog(timeoutMs = 2500) {
    if (this._watchdog) clearTimeout(this._watchdog);
    if (!this.active || this.pausedByLifecycle || document.hidden) return;
    this._watchdog = setTimeout(() => {
      if (this.active && !this.pausedByLifecycle && !document.hidden) {
        this.fallbackToTouch('ไม่ได้รับสัญญาณจากเซนเซอร์เอียง สลับเป็นโหมดแตะปุ่มให้อัตโนมัติ');
      }
    }, timeoutMs);
  },
  fallbackToTouch(message) { this.stop(); if (this._onFallback) this._onFallback(message); },
  _startNow() {
    if (GSC.NativeBridge.isAndroid()) {
      if (GSC.NativeBridge.hasNativeTilt() && GSC.NativeBridge.startTilt()) { this._armWatchdog(2500); return; }
      this.fallbackToTouch('เซนเซอร์เอียงไม่พร้อมใช้งานบนเครื่องนี้ สลับเป็นโหมดแตะปุ่มแล้ว'); return;
    }
    const trigger = this.triggerDeg || 28, reset = Math.round(trigger * 0.4), inv = this.invertAxis ? -1 : 1;
    const attach = () => {
      const s = { baseline: null, samples: [], filtered: 0, locked: false, lastTrig: -1e9, lastNotice: 0, handler: null };
      s.handler = (ev) => {
        if (!this.active || this.pausedByLifecycle) return;
        const g = ev.accelerationIncludingGravity;
        if (!g || typeof g.x !== 'number' || typeof g.y !== 'number' || typeof g.z !== 'number') return;
        const mag = Math.sqrt(g.x*g.x + g.y*g.y + g.z*g.z); if (!Number.isFinite(mag) || mag < 1.5) return;
        this._armWatchdog(2500);
        const raw = (Math.asin(Math.max(-1, Math.min(1, g.z / mag))) * 180 / Math.PI) * inv;
        if (s.baseline === null) {
          if (Math.abs(raw) > 36) {
            s.samples = [];
            if (Date.now() - s.lastNotice >= 130) { this._onTelemetry && this._onTelemetry(raw, Math.max(-1, Math.min(1, raw/trigger)), false, 'HOLD_UPRIGHT'); s.lastNotice = Date.now(); }
            return;
          }
          s.samples.push(raw); if (s.samples.length > 24) s.samples.shift();
          if (s.samples.length >= 24) {
            const mean = s.samples.reduce((a,b) => a+b, 0) / s.samples.length;
            const sd = Math.sqrt(s.samples.reduce((a,b) => a+(b-mean)**2, 0) / s.samples.length);
            if (sd <= 5) { s.baseline = Math.max(-18, Math.min(18, mean)); s.filtered = s.baseline; this._onTelemetry && this._onTelemetry(0, 0, true, 'CALIBRATED'); }
            else if (Date.now() - s.lastNotice >= 130) { this._onTelemetry && this._onTelemetry(raw, Math.max(-1, Math.min(1, raw/trigger)), false, 'CALIBRATING'); s.lastNotice = Date.now(); }
          }
          return;
        }
        s.filtered = 0.24*raw + 0.76*s.filtered;
        const rel = s.filtered - s.baseline, now = Date.now();
        let action = 'NONE';
        if (s.locked) { if (Math.abs(rel) <= reset) s.locked = false; }
        else if (now - s.lastTrig >= 520) {
          if (rel <= -trigger) { s.locked = true; s.lastTrig = now; action = 'CORRECT'; }
          else if (rel >= trigger) { s.locked = true; s.lastTrig = now; action = 'PASS'; }
        }
        this._onTelemetry && this._onTelemetry(rel, Math.max(-1, Math.min(1, rel/trigger)), true, action);
      };
      this._webSensor = s; window.addEventListener('devicemotion', s.handler, { passive: true }); this._armWatchdog(2500);
    };
    if (typeof DeviceMotionEvent === 'undefined') { this.fallbackToTouch('อุปกรณ์นี้ไม่รองรับเซนเซอร์เอียง สลับเป็นโหมดแตะปุ่มแล้ว'); return; }
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      DeviceMotionEvent.requestPermission().then(p => (p === 'granted' ? attach() : this.fallbackToTouch('ไม่ได้รับสิทธิ์เซนเซอร์ สลับเป็นโหมดแตะปุ่มแล้ว'))).catch(() => this.fallbackToTouch('อ่านเซนเซอร์ไม่สำเร็จ สลับเป็นโหมดแตะปุ่มแล้ว'));
    } else attach();
  }
};
