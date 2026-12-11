/* ============================================================================
   ENGINE/VFXENGINE.JS — 60fps Audio-Reactive Stage Lighting, Motes & Confetti
   ============================================================================ */
window.GSC = window.GSC || {};
GSC.VfxEngine = {
  canvas: null, ctx: null, w: 0, h: 0, ambient: [], confetti: [], rings: [],
  running: false, reducedMotion: false, climaxMode: false,

  init() {
    this.canvas = document.getElementById('vfx-canvas'); if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    const sysReduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const userReduce = !!(GSC.App && GSC.App.settings && GSC.App.settings.reduceMotion);
    this.reducedMotion = sysReduce || userReduce;
    this.resize(); window.addEventListener('resize', () => this.resize());
    const colors = ['#fff69e', '#38e8ff', '#ff70db', '#a855f7', '#ffffff'];
    for (let i = 0; i < 28; i++) {
      this.ambient.push({
        x: Math.random()*this.w, y: Math.random()*this.h,
        r: 1.4+Math.random()*2.6, vx: (Math.random()-0.5)*0.28, vy: -0.22-Math.random()*0.44,
        a: 0.25+Math.random()*0.55, phase: Math.random()*Math.PI*2, color: colors[i%colors.length]
      });
    }
    this.setReducedMotion(this.reducedMotion);
  },

  setReducedMotion(enabled) {
    this.reducedMotion = !!enabled;
    document.body.classList.toggle('reduce-motion', this.reducedMotion);
    if (this.reducedMotion) {
      this.running = false;
      if (this.ctx) this.ctx.clearRect(0, 0, this.w, this.h);
    } else if (!this.running && this.ctx) {
      this.running = true;
      requestAnimationFrame((t) => this.loop(t));
    }
  },

  setClimax(on) {
    this.climaxMode = !!on;
  },

  resize() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  shake(heavy = false) {
    if (this.reducedMotion) return;
    const cls = heavy ? 'screen-shake-heavy' : 'screen-shake';
    document.body.classList.remove('screen-shake', 'screen-shake-heavy');
    void document.body.offsetWidth;
    document.body.classList.add(cls);
    setTimeout(() => document.body.classList.remove(cls), heavy ? 520 : 320);
  },

  floatScore(text, color = '#fff69e') {
    const el = document.createElement('div'); el.className = 'float-score-pop'; el.textContent = text; el.style.color = color;
    document.body.appendChild(el); setTimeout(() => el.remove(), 950);
  },

  pulseRing(color = '#22e574') {
    if (this.reducedMotion) return;
    this.rings.push({ x: this.w*0.5, y: this.h*0.5, r: 36, maxR: Math.max(this.w, this.h)*0.62, alpha: 0.85, color });
  },

  burst(count = 45) {
    if (this.reducedMotion) return;
    const colors = ['#fff69e', '#ff4fd8', '#38e8ff', '#22e574', '#a855f7', '#ff9900'];
    for (let i = 0; i < count; i++) {
      this.confetti.push({ x: this.w*(0.16+Math.random()*0.68), y: this.h*0.34, vx: (Math.random()-0.5)*14, vy: -Math.random()*12-3, size: 6+Math.random()*8, color: colors[i%colors.length], rot: Math.random()*Math.PI*2, vrot: (Math.random()-0.5)*0.26, life: 1 });
    }
  },

  drawAudioReactiveStage(ctx, t) {
    const beat = (GSC.AudioEngine && GSC.AudioEngine.getBeatEnergy)
      ? GSC.AudioEngine.getBeatEnergy(t)
      : { energy: 0.25, playing: false, mood: 'lobby' };
    const isUrgent = this.climaxMode || document.body.classList.contains('vfx-danger') || document.body.classList.contains('vfx-climax') || beat.mood === 'urgent';
    const isFever = document.body.classList.contains('vfx-fever') || beat.mood === 'fever';
    const e = beat.energy;

    // Sweeping dual stage spotlight cones synced to BGM beat
    const swayL = Math.sin(t * (isUrgent ? 0.0032 : 0.0012)) * this.w * 0.24;
    const swayR = Math.cos(t * (isUrgent ? 0.0029 : 0.0011)) * this.w * 0.24;
    const alphaCone = (isUrgent ? 0.16 : 0.09) + e * (isUrgent ? 0.14 : 0.08);

    const colL = isUrgent ? `rgba(255, 42, 95, ${alphaCone.toFixed(3)})` : (isFever ? `rgba(255, 212, 59, ${alphaCone.toFixed(3)})` : `rgba(56, 232, 255, ${alphaCone.toFixed(3)})`);
    const colR = isUrgent ? `rgba(255, 196, 36, ${alphaCone.toFixed(3)})` : (isFever ? `rgba(255, 65, 210, ${alphaCone.toFixed(3)})` : `rgba(186, 85, 255, ${alphaCone.toFixed(3)})`);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Left spotlight cone
    const gL = ctx.createLinearGradient(0, 0, this.w * 0.45 + swayL, this.h * 0.85);
    gL.addColorStop(0, colL);
    gL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gL;
    ctx.beginPath();
    ctx.moveTo(this.w * 0.06, -10);
    ctx.lineTo(this.w * 0.22 + swayL, this.h * 0.92);
    ctx.lineTo(this.w * 0.62 + swayL, this.h * 0.92);
    ctx.closePath();
    ctx.fill();

    // Right spotlight cone
    const gR = ctx.createLinearGradient(this.w, 0, this.w * 0.55 + swayR, this.h * 0.85);
    gR.addColorStop(0, colR);
    gR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gR;
    ctx.beginPath();
    ctx.moveTo(this.w * 0.94, -10);
    ctx.lineTo(this.w * 0.38 + swayR, this.h * 0.92);
    ctx.lineTo(this.w * 0.78 + swayR, this.h * 0.92);
    ctx.closePath();
    ctx.fill();

    // Red-gold climax perimeter pulse during final 10s or Millionaire 1M step
    if (isUrgent) {
      const pulseA = 0.12 + e * 0.22;
      const radG = ctx.createRadialGradient(this.w/2, this.h/2, Math.min(this.w, this.h)*0.22, this.w/2, this.h/2, Math.max(this.w, this.h)*0.68);
      radG.addColorStop(0, 'rgba(0,0,0,0)');
      radG.addColorStop(0.7, `rgba(255, 185, 20, ${(pulseA * 0.45).toFixed(3)})`);
      radG.addColorStop(1, `rgba(255, 25, 78, ${pulseA.toFixed(3)})`);
      ctx.fillStyle = radG;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    ctx.restore();
    return e;
  },

  loop(t) {
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx; ctx.clearRect(0, 0, this.w, this.h);
    const beatEnergy = this.drawAudioReactiveStage(ctx, t);

    for (let i = 0; i < this.ambient.length; i++) {
      const m = this.ambient[i]; m.x += m.vx; m.y += m.vy * (1 + beatEnergy * 0.65);
      if (m.y < -10) { m.y = this.h+10; m.x = Math.random()*this.w; }
      if (m.x < -10) m.x = this.w+10; if (m.x > this.w+10) m.x = -10;
      ctx.save(); ctx.globalAlpha = m.a * (0.45 + 0.55 * Math.sin(t*0.0025 + m.phase)) * (0.85 + beatEnergy * 0.4);
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * (0.9 + beatEnergy * 0.35), 0, Math.PI*2); ctx.fill(); ctx.restore();
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.r += (r.maxR - r.r)*0.12 + 8; r.alpha -= 0.032;
      if (r.alpha <= 0) { this.rings.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = r.alpha; ctx.strokeStyle = r.color; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI*2); ctx.stroke(); ctx.restore();
    }
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const p = this.confetti[i]; p.x += p.vx; p.y += p.vy; p.vy += 0.42; p.rot += p.vrot; p.life -= 0.017;
      if (p.life <= 0) { this.confetti.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = Math.max(0, p.life); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color; ctx.fillRect(-p.size/2, -p.size/2, p.size, p.size*0.62); ctx.restore();
    }
    requestAnimationFrame((nt) => this.loop(nt));
  }
};
