/* ============================================================================
   ENGINE/PARTYMAGAZINEEXPORTER.JS — 9:16 (1080x1920) Party Night Magazine Card
   Zero XP/Level • Ranked Leaderboard + Night Fun Awards + Original Trio Mascots
   ============================================================================ */
window.GSC = window.GSC || {};

GSC.PartyMagazineExporter = {
  loadImage(src) {
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  },

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  async exportCard(party, settings) {
    const W = 1080, H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 1. Rich Neon Magazine Cover Background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#1a0648');
    bg.addColorStop(0.45, '#3b0b7a');
    bg.addColorStop(0.82, '#1c0544');
    bg.addColorStop(1, '#09021c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial spotlight glow behind masthead & mascots
    const sp1 = ctx.createRadialGradient(W/2, 260, 40, W/2, 260, 560);
    sp1.addColorStop(0, 'rgba(255, 212, 59, 0.26)');
    sp1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sp1; ctx.fillRect(0, 0, W, 900);

    const sp2 = ctx.createRadialGradient(W/2, 1620, 40, W/2, 1620, 520);
    sp2.addColorStop(0, 'rgba(255, 45, 155, 0.30)');
    sp2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sp2; ctx.fillRect(0, 1100, W, 820);

    // Outer gold magazine border frame
    ctx.strokeStyle = 'rgba(255, 246, 158, 0.72)';
    ctx.lineWidth = 10;
    this.roundRect(ctx, 34, 34, W - 68, H - 68, 42);
    ctx.stroke();

    // 2. Magazine Masthead
    const now = new Date();
    const dateStr = now.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
    ctx.fillStyle = '#38e8ff';
    ctx.font = '900 32px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`✦ SPECIAL PARTY NIGHT ISSUE • ${dateStr} ✦`, W/2, 115);

    ctx.fillStyle = '#fff69e';
    ctx.font = '900 84px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    ctx.shadowColor = 'rgba(255, 31, 142, 0.75)';
    ctx.shadowBlur = 24;
    ctx.fillText('แก๊งสามช่า ท้าเดา', W/2, 212);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 38px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    ctx.fillText('🏆 สรุปอันดับศึกคืนนี้ & ฉายาประจำวง 🏆', W/2, 276);

    // Divider pill
    ctx.fillStyle = 'rgba(255, 189, 18, 0.25)';
    this.roundRect(ctx, 180, 304, W - 360, 54, 27);
    ctx.fill();
    ctx.strokeStyle = '#ffbd12'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#fff69e';
    ctx.font = '800 28px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    const gamesPlayed = (settings && settings.nightGames) || 0;
    ctx.fillText(`6 เกมปาร์ตี้ครบชุด • เล่นไปแล้ว ${gamesPlayed} รอบคืนนี้`, W/2, 341);

    // 3. Ranked Leaderboard Panel
    const players = ((party && party.players) || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0));
    const cardX = 76, cardY = 396, cardW = W - 152;
    const maxShow = Math.min(6, players.length);
    const rowH = 98;
    const boardH = 96 + maxShow * rowH + 22;

    ctx.fillStyle = 'rgba(14, 5, 38, 0.82)';
    this.roundRect(ctx, cardX, cardY, cardW, boardH, 32);
    ctx.fill();
    ctx.strokeStyle = 'rgba(196, 165, 255, 0.55)'; ctx.lineWidth = 3; ctx.stroke();

    ctx.fillStyle = '#fff69e';
    ctx.font = '900 36px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('📊 ตารางคะแนนศึกคืนนี้', cardX + 34, cardY + 62);

    const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣'];
    const pAvis = await Promise.all(
      players.slice(0, maxShow).map(p => this.loadImage(GSC.PartyStore ? GSC.PartyStore.resolveAvatar(p.avatar) : p.avatar))
    );
    for (let i = 0; i < maxShow; i++) {
      const p = players[i];
      const ry = cardY + 94 + i * rowH;
      ctx.fillStyle = i === 0 ? 'rgba(255, 189, 18, 0.24)' : 'rgba(255, 255, 255, 0.08)';
      this.roundRect(ctx, cardX + 26, ry, cardW - 52, 82, 22);
      ctx.fill();
      if (i === 0) { ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 3; ctx.stroke(); }

      ctx.font = '900 38px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(medals[i] || `${i+1}.`, cardX + 44, ry + 54);

      const avIm = pAvis[i];
      const acx = cardX + 136, acy = ry + 41, ar = 28;
      if (avIm) {
        ctx.save();
        ctx.beginPath(); ctx.arc(acx, acy, ar, 0, Math.PI * 2); ctx.clip();
        const sc = Math.max((ar * 2) / avIm.width, (ar * 2) / avIm.height);
        const dw = avIm.width * sc, dh = avIm.height * sc;
        ctx.drawImage(avIm, acx - dw / 2, acy - dh / 2, dw, dh);
        ctx.restore();
        ctx.strokeStyle = i === 0 ? '#ffd43b' : '#ffffff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(acx, acy, ar, 0, Math.PI * 2); ctx.stroke();
      }

      ctx.font = '900 34px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
      ctx.fillStyle = i === 0 ? '#fff69e' : '#ffffff';
      const dispName = (p.name || 'ผู้เล่น').slice(0, 15);
      ctx.fillText(dispName, cardX + 180, ry + 53);

      ctx.textAlign = 'right';
      ctx.fillStyle = i === 0 ? '#80ff9f' : '#38e8ff';
      ctx.font = '900 38px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
      ctx.fillText(`${(p.score || 0).toLocaleString()} แต้ม`, cardX + cardW - 48, ry + 54);
    }

    // 4. Night's Fun Awards (2x2 Grid)
    const champ = players[0] || { name: '-', score: 0 };
    const bitten = players.slice().sort((a, b) => (b.bites || 0) - (a.bites || 0))[0] || { name: '-', bites: 0 };
    const milBest = (settings && settings.nightMillionaireBest) || 0;
    const totalCorrect = (settings && settings.nightCorrect) || 0;

    const awards = [
      { title: '👑 แชมป์ปาร์ตี้คืนนี้', val: champ.name, sub: `${(champ.score || 0).toLocaleString()} แต้ม` },
      { title: '🐊 ขวัญใจจระเข้/ระเบิด', val: bitten.bites ? bitten.name : 'ยังไม่โดนงับ!', sub: `โดนไป ${bitten.bites || 0} ครั้ง` },
      { title: '💰 สถิติเศรษฐีสูงสุด', val: `${milBest.toLocaleString()} ฿`, sub: 'จากคลัง 300 คำถาม' },
      { title: '🔥 รวมทายถูกทั้งคืน', val: `${totalCorrect} ข้อ`, sub: `เล่นรวม ${gamesPlayed} รอบ` }
    ];

    const awY = cardY + boardH + 34;
    const boxW = (cardW - 24) / 2, boxH = 148;
    awards.forEach((aw, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const bx = cardX + col * (boxW + 24), by = awY + row * (boxH + 20);
      ctx.fillStyle = 'rgba(20, 8, 56, 0.88)';
      this.roundRect(ctx, bx, by, boxW, boxH, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 212, 59, 0.65)'; ctx.lineWidth = 3; ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff69e'; ctx.font = '800 26px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
      ctx.fillText(aw.title, bx + boxW/2, by + 44);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 34px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
      ctx.fillText(String(aw.val).slice(0, 15), bx + boxW/2, by + 92);
      ctx.fillStyle = '#c4b5fd'; ctx.font = '700 22px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
      ctx.fillText(aw.sub, bx + boxW/2, by + 128);
    });

    // 5. Original Gang Sam Cha Trio Mascots (Cheer + Suspect) at Bottom
    const [mGreen, mYellow, mPink] = await Promise.all([
      this.loadImage('images/mascots/green_cheer.png'),
      this.loadImage('images/mascots/yellow_cheer.png'),
      this.loadImage('images/mascots/pink_suspect.png')
    ]);
    const baseY = H - 72;
    const drawMascot = (im, cx, hTarget) => {
      if (!im) return;
      const wTarget = hTarget * (im.width / im.height);
      ctx.drawImage(im, cx - wTarget/2, baseY - hTarget, wTarget, hTarget);
    };
    drawMascot(mGreen, W * 0.24, 410);
    drawMascot(mPink, W * 0.76, 410);
    drawMascot(mYellow, W * 0.50, 455);

    // Footer pill
    ctx.fillStyle = 'rgba(9, 3, 28, 0.86)';
    this.roundRect(ctx, 210, H - 102, W - 420, 52, 26);
    ctx.fill();
    ctx.strokeStyle = '#ff5eb8'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff69e';
    ctx.font = '900 25px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif';
    ctx.fillText('แก๊งสามช่า ท้าเดา Party Box v5.4.9 • 6 เกมในเครื่องเดียว', W/2, H - 68);

    const dataUrl = canvas.toDataURL('image/png');
    GSC.NativeBridge.saveImage(dataUrl, `GangSamCha_PartyNight_${Date.now()}.png`);
    return dataUrl;
  }
};
