/* Pure-JS Offline ISO/IEC 18004 QR Code Generator (Byte Mode, ECC Level M, Versions 1..10) */
window.GSC = window.GSC || {};
GSC.QrGen = (function () {
  const SPECS = {
    1:  [16,  10, 1, 16, 0, 0],
    2:  [28,  16, 1, 28, 0, 0],
    3:  [44,  26, 1, 44, 0, 0],
    4:  [64,  18, 2, 32, 0, 0],
    5:  [86,  24, 2, 43, 0, 0],
    6:  [108, 16, 4, 27, 0, 0],
    7:  [124, 18, 4, 31, 0, 0],
    8:  [154, 22, 2, 38, 2, 39],
    9:  [182, 22, 3, 36, 2, 37],
    10: [216, 26, 4, 43, 1, 44]
  };
  const ALIGN = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]
  };
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];

  function gfMul(a, b) { return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]; }
  function rsGenPoly(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const nxt = new Array(poly.length + 1).fill(0);
      const f = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        nxt[j] ^= poly[j];
        nxt[j + 1] ^= gfMul(poly[j], f);
      }
      poly = nxt;
    }
    return poly;
  }
  function rsEncode(data, ecLen) {
    const gen = rsGenPoly(ecLen);
    const rem = new Array(ecLen).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.shift(); rem.push(0);
      for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
    }
    return rem;
  }
  function calcFormatBits(ecBits, maskId) {
    const data = (ecBits << 3) | maskId;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }
  function calcVersionBits(ver) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ (((rem >> 11) & 1) * 0x1f25);
    return (ver << 12) | rem;
  }
  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
    const out = [];
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }

  function encodeMatrix(text) {
    const raw = toUtf8Bytes(String(text || ''));
    let ver = 0;
    for (let v = 1; v <= 10; v++) {
      const hdr = 4 + (v <= 9 ? 8 : 16);
      if (hdr + raw.length * 8 <= SPECS[v][0] * 8) { ver = v; break; }
    }
    if (!ver) throw new Error('QR payload exceeds supported length');

    const [totalDataCw, ecCw, g1B, g1D, g2B, g2D] = SPECS[ver];
    const bits = [];
    const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    pushBits(0b0100, 4);
    pushBits(raw.length, ver <= 9 ? 8 : 16);
    for (let i = 0; i < raw.length; i++) pushBits(raw[i], 8);
    const term = Math.min(4, totalDataCw * 8 - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let val = 0;
      for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
      dataCw.push(val);
    }
    let pi = 0;
    while (dataCw.length < totalDataCw) dataCw.push(pi++ % 2 === 0 ? 0xec : 0x11);

    const blocksD = [], blocksE = [];
    let off = 0;
    for (let b = 0; b < g1B; b++) { const blk = dataCw.slice(off, off + g1D); off += g1D; blocksD.push(blk); blocksE.push(rsEncode(blk, ecCw)); }
    for (let b = 0; b < g2B; b++) { const blk = dataCw.slice(off, off + g2D); off += g2D; blocksD.push(blk); blocksE.push(rsEncode(blk, ecCw)); }

    const inter = [];
    const maxD = Math.max(...blocksD.map(b => b.length));
    for (let i = 0; i < maxD; i++) for (let b = 0; b < blocksD.length; b++) if (i < blocksD[b].length) inter.push(blocksD[b][i]);
    for (let i = 0; i < ecCw; i++) for (let b = 0; b < blocksE.length; b++) inter.push(blocksE[b][i]);

    const size = ver * 4 + 17;
    const mat = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    const setFunc = (r, c, dark) => { if (r >= 0 && r < size && c >= 0 && c < size) { mat[r][c] = dark ? 1 : 0; isFunc[r][c] = 1; } };
    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (r >= 0 && r < size && c >= 0 && c < size) {
          const d = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
          setFunc(r, c, d !== 2 && d !== 4);
        }
      }
    };
    drawFinder(0, 0); drawFinder(0, size - 7); drawFinder(size - 7, 0);
    for (let i = 0; i < size; i++) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }
    const apos = ALIGN[ver];
    for (let i = 0; i < apos.length; i++) for (let j = 0; j < apos.length; j++) {
      const r0 = apos[i], c0 = apos[j];
      if ((r0 <= 8 && c0 <= 8) || (r0 <= 8 && c0 >= size - 8) || (r0 >= size - 8 && c0 <= 8)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) setFunc(r0 + dr, c0 + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
    for (let i = 0; i < 9; i++) { if (!isFunc[8][i]) setFunc(8, i, false); if (!isFunc[i][8]) setFunc(i, 8, false); }
    for (let i = 0; i < 8; i++) { setFunc(8, size - 1 - i, false); setFunc(size - 1 - i, 8, false); }
    setFunc(size - 8, 8, true);
    if (ver >= 7) {
      const vb = calcVersionBits(ver);
      for (let i = 0; i < 18; i++) {
        const bit = ((vb >> i) & 1) === 1;
        const r = Math.floor(i / 3), c = size - 11 + (i % 3);
        setFunc(r, c, bit); setFunc(c, r, bit);
      }
    }

    const dataBits = [];
    for (let i = 0; i < inter.length; i++) for (let b = 7; b >= 0; b--) dataBits.push((inter[i] >> b) & 1);
    let bi = 0, upward = true;
    for (let col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = upward ? (size - 1 - step) : step;
        for (let dc = 0; dc >= -1; dc--) {
          const c = col + dc;
          if (!isFunc[r][c]) { mat[r][c] = bi < dataBits.length ? dataBits[bi] : 0; bi++; }
        }
      }
      upward = !upward;
    }

    const maskCond = (m, r, c) => {
      switch (m) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      }
    };
    const applyMask = (m) => {
      const g = mat.map(row => Uint8Array.from(row));
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!isFunc[r][c] && maskCond(m, r, c)) g[r][c] ^= 1;
      const fb = calcFormatBits(0b00, m);
      for (let i = 0; i < 6; i++) g[8][i] = (fb >> (14 - i)) & 1;
      g[8][7] = (fb >> 8) & 1; g[8][8] = (fb >> 7) & 1; g[7][8] = (fb >> 6) & 1;
      for (let i = 0; i < 6; i++) g[5 - i][8] = (fb >> (5 - i)) & 1;
      for (let i = 0; i < 7; i++) g[size - 1 - i][8] = (fb >> (14 - i)) & 1;
      for (let i = 0; i < 8; i++) g[8][size - 8 + i] = (fb >> (7 - i)) & 1;
      return g;
    };
    const penalty = (g) => {
      let p = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) { if (g[r][c] === g[r][c - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } }
        if (run >= 5) p += run - 2;
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) { if (g[r][c] === g[r - 1][c]) run++; else { if (run >= 5) p += run - 2; run = 1; } }
        if (run >= 5) p += run - 2;
      }
      for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
        const s = g[r][c] + g[r][c + 1] + g[r + 1][c] + g[r + 1][c + 1];
        if (s === 0 || s === 4) p += 3;
      }
      return p;
    };

    let bestG = null, bestP = 1e9;
    for (let m = 0; m < 8; m++) { const g = applyMask(m); const sc = penalty(g); if (sc < bestP) { bestP = sc; bestG = g; } }
    return bestG;
  }

  function toSvg(text, quiet = 4) {
    const grid = encodeMatrix(text);
    const n = grid.length, dim = n + quiet * 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (grid[r][c]) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${d}" fill="#0d0724"/></svg>`;
  }

  return { encodeMatrix, toSvg };
})();
