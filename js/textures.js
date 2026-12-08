// Prosedürel dokular (harici görsel yok)
import * as THREE from 'three';

export const BALL_COLORS = {
  1: '#f2b705', 2: '#1b3c9e', 3: '#c8211c', 4: '#4a2779', 5: '#e8620f',
  6: '#0f6b37', 7: '#6e1a1f', 8: '#121212',
};
export const ballColor = id => id === 0 ? '#f4f1e8' : BALL_COLORS[id > 8 ? id - 8 : id];

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
// küçük deterministik rastgele
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function ballTexture(id) {
  const [c, g] = cv(1024, 512);
  const base = id === 0 ? '#f4f1e8' : (id >= 9 ? '#f4f1e8' : ballColor(id));
  g.fillStyle = base; g.fillRect(0, 0, 1024, 512);
  if (id >= 9) {
    g.fillStyle = ballColor(id);
    g.fillRect(0, 256 - 92, 1024, 184);
  }
  if (id === 0) {
    // spin görünsün diye kırmızı noktalar (TV topu gibi)
    g.fillStyle = '#c0262a';
    for (const u of [0, 256, 512, 768]) { g.beginPath(); g.arc(u + 128, 256, 16, 0, Math.PI * 2); g.fill(); }
    g.fillRect(0, 0, 1024, 9); g.fillRect(0, 503, 1024, 9);
  } else {
    for (const u of [256, 768]) {
      g.fillStyle = '#f7f4ec';
      g.beginPath(); g.arc(u, 256, 62, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#141414';
      g.font = `bold ${id >= 10 ? 66 : 78}px "Barlow", "Arial Black", Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(id), u, 260);
      if (id === 6 || id === 9) { g.fillRect(u - 22, 300, 44, 6); }
    }
  }
  return tex(c);
}

// Nötr çuha dokusu: renk malzeme rengiyle verilir (çuha rengi seçilebilsin)
export function clothTexture() {
  const [c, g] = cv(512, 512);
  g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512), d = img.data, r = rng(7);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 30;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Çuha üzerindeki cep delikleri için alfa haritası
export function holeAlpha(ox, oz, pockets) {
  const W = 2048, H = Math.round(2048 * oz / ox);
  const [c, g] = cv(W, H);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#000';
  for (const p of pockets) {
    const u = (p.hx + ox) / (2 * ox) * W;
    const v = (oz - p.hy) / (2 * oz) * H;  // table y -> plane +v aşağı
    g.beginPath(); g.arc(u, v, p.hr / (2 * ox) * W, 0, Math.PI * 2); g.fill();
  }
  const t = tex(c, false); t.flipY = true;
  return t;
}

export function woodTexture(seed = 3, base = [88, 38, 22]) {
  const [c, g] = cv(1024, 256);
  const r = rng(seed);
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 140; i++) {
    const y = r() * 256, amp = 2 + r() * 6, k = 0.004 + r() * 0.01, ph = r() * 6;
    const dark = r() < 0.6;
    g.strokeStyle = dark ? `rgba(30,10,4,${0.08 + r() * 0.18})` : `rgba(160,90,50,${0.05 + r() * 0.1})`;
    g.lineWidth = 0.6 + r() * 2.4;
    g.beginPath();
    for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y + Math.sin(x * k + ph) * amp);
    g.stroke();
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function floorTexture() {
  const [c, g] = cv(1024, 1024);
  const r = rng(11);
  const pw = 128;
  for (let x = 0; x < 1024; x += pw) {
    let y = -r() * 600;
    while (y < 1024) {
      const len = 300 + r() * 500, s = 0.75 + r() * 0.3;
      g.fillStyle = `rgb(${66 * s | 0},${40 * s | 0},${24 * s | 0})`;
      g.fillRect(x, y, pw, len);
      for (let i = 0; i < 14; i++) {
        g.strokeStyle = `rgba(20,10,4,${0.1 + r() * 0.2})`; g.lineWidth = 1 + r() * 2;
        const xx = x + r() * pw; g.beginPath(); g.moveTo(xx, y); g.lineTo(xx + (r() - 0.5) * 8, y + len); g.stroke();
      }
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, y, pw, 3); g.fillRect(x, y, 2, len);
      y += len;
    }
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function wallTexture() {
  const [c, g] = cv(512, 512);
  g.fillStyle = '#2a1a1c'; g.fillRect(0, 0, 512, 512);
  // damask benzeri desen
  g.strokeStyle = 'rgba(150,110,70,0.16)'; g.lineWidth = 3;
  for (let y = 0; y < 512; y += 128) for (let x = 0; x < 512; x += 128) {
    const ox = (y / 128) % 2 ? 64 : 0;
    g.beginPath(); g.ellipse(x + ox + 64, y + 64, 26, 44, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(x + ox + 64, y + 14); g.lineTo(x + ox + 64, y + 114); g.stroke();
    g.beginPath(); g.arc(x + ox + 64, y + 64, 8, 0, Math.PI * 2); g.stroke();
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function radialTexture(inner = 'rgba(0,0,0,0.85)', outer = 'rgba(0,0,0,0)', size = 128) {
  const [c, g] = cv(size, size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner); gr.addColorStop(0.45, inner.replace(/[\d.]+\)$/, m => (parseFloat(m) * 0.6) + ')')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return tex(c, false);
}

export function pictureTexture(seed) {
  const [c, g] = cv(256, 320);
  const r = rng(seed);
  g.fillStyle = '#1b1512'; g.fillRect(0, 0, 256, 320);
  const hues = [[176, 60, 40], [40, 90, 70], [200, 160, 90], [30, 60, 110]];
  for (let i = 0; i < 9; i++) {
    const h = hues[Math.floor(r() * hues.length)];
    g.fillStyle = `rgba(${h},${0.5 + r() * 0.4})`;
    g.beginPath(); g.arc(30 + r() * 196, 40 + r() * 240, 10 + r() * 50, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = 'rgba(230,210,170,0.35)'; g.lineWidth = 2;
  for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(r() * 256, 0); g.lineTo(r() * 256, 320); g.stroke(); }
  return tex(c);
}

export function scoreboardTexture() {
  const [c, g] = cv(512, 256);
  g.fillStyle = '#101a14'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = 'rgba(235,230,215,0.8)';
  g.font = '28px "Barlow Condensed", Arial, sans-serif';
  g.fillText('BİLARDO SALONU', 24, 46);
  g.font = '20px "Barlow Condensed", Arial, sans-serif';
  const rows = ['8-TOP  •  9-TOP  •  3-BANT', 'Saatlik masa ücreti tahtada', 'Lütfen istekayı tebeşirleyin'];
  rows.forEach((t, i) => g.fillText(t, 24, 100 + i * 40));
  g.strokeStyle = 'rgba(235,230,215,0.25)'; g.lineWidth = 2; g.strokeRect(8, 8, 496, 240);
  return tex(c);
}

// ---- modern salon dokuları ----
export function concreteTexture(seed = 5, base = 74, joints = true) {
  const [c, g] = cv(1024, 1024);
  const r = rng(seed);
  g.fillStyle = `rgb(${base},${base - 2},${base - 5})`; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 1800; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 4 + r() * 40, a = r() * 0.022;
    const dark = r() < 0.5;
    g.fillStyle = dark ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.6})`;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  const img = g.getImageData(0, 0, 1024, 1024), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  if (joints) {
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 512); g.lineTo(1024, 512); g.moveTo(512, 0); g.lineTo(512, 1024); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.45)';
    for (const x of [128, 384, 640, 896]) for (const y of [128, 384, 640, 896]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function slatTexture() {
  const [c, g] = cv(512, 512);
  const r = rng(17);
  g.fillStyle = '#0d0b0a'; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    const s = 0.8 + r() * 0.25;
    g.fillStyle = `rgb(${92 * s | 0},${58 * s | 0},${36 * s | 0})`; g.fillRect(x + 4, 0, 24, 512);
    for (let i = 0; i < 8; i++) { g.fillStyle = `rgba(30,15,8,${0.15 + r() * 0.2})`; g.fillRect(x + 4 + r() * 22, 0, 1 + r() * 2, 512); }
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function neonTexture(text, color = '#7fe3ff') {
  const [c, g] = cv(1024, 256);
  g.clearRect(0, 0, 1024, 256);
  g.font = '600 150px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 40; g.fillStyle = color;
  g.fillText(text, 512, 132); g.shadowBlur = 16; g.fillText(text, 512, 132);
  g.shadowBlur = 0; g.fillStyle = '#ffffff'; g.globalAlpha = 0.85; g.fillText(text, 512, 132);
  return tex(c);
}

export function screenTexture(lines) {
  const [c, g] = cv(768, 432);
  const gr = g.createLinearGradient(0, 0, 0, 432); gr.addColorStop(0, '#0d1520'); gr.addColorStop(1, '#070a10');
  g.fillStyle = gr; g.fillRect(0, 0, 768, 432);
  g.fillStyle = '#7fe3ff'; g.font = '600 46px "Barlow Condensed", Arial, sans-serif'; g.fillText(lines[0], 40, 80);
  g.fillStyle = 'rgba(220,235,255,0.8)'; g.font = '30px "Barlow Condensed", Arial, sans-serif';
  lines.slice(1).forEach((t, i) => g.fillText(t, 40, 150 + i * 56));
  g.fillStyle = 'rgba(127,227,255,0.25)'; g.fillRect(40, 100, 688, 3);
  return tex(c);
}

// ---- ortam dokuları ----
export function carpetTexture() {
  const [c, g] = cv(512, 512); const r = rng(23);
  g.fillStyle = '#0d0b24'; g.fillRect(0, 0, 512, 512);
  const cols = ['#e0338f', '#2bd4e8', '#f5c542', '#7b4dff', '#28d07a'];
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = cols[Math.floor(r() * cols.length)]; g.lineWidth = 3 + r() * 3; g.globalAlpha = 0.42;
    const x = r() * 512, y = r() * 512, s = 10 + r() * 22, k = r();
    g.beginPath();
    if (k < 0.33) g.arc(x, y, s, 0, Math.PI * 2);
    else if (k < 0.66) { g.moveTo(x, y - s); g.lineTo(x + s, y + s); g.lineTo(x - s, y + s); g.closePath(); }
    else { g.moveTo(x - s, y); for (let j = 0; j < 4; j++) g.lineTo(x - s + (j + 1) * s / 2, y + (j % 2 ? -1 : 1) * s / 3); }
    g.stroke();
  }
  g.globalAlpha = 1;
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function marbleTexture(base = '#15161a', vein = 'rgba(200,190,170,0.22)', seed = 31) {
  const [c, g] = cv(1024, 1024); const r = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = vein; g.lineWidth = 0.6 + r() * 2.2;
    let x = r() * 1024, y = r() * 1024; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 40; k++) { x += (r() - 0.3) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); }
    g.stroke();
  }
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.strokeRect(0, 0, 1024, 1024);
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function plankTexture(base = [196, 160, 118], seed = 13) {
  const [c, g] = cv(1024, 1024); const r = rng(seed);
  const pw = 128;
  for (let x = 0; x < 1024; x += pw) {
    let y = -r() * 700;
    while (y < 1024) {
      const len = 400 + r() * 500, s = 0.88 + r() * 0.2;
      g.fillStyle = `rgb(${base[0] * s | 0},${base[1] * s | 0},${base[2] * s | 0})`; g.fillRect(x, y, pw, len);
      for (let i = 0; i < 16; i++) { g.strokeStyle = `rgba(90,55,25,${0.06 + r() * 0.12})`; g.lineWidth = 1 + r() * 2; const xx = x + r() * pw; g.beginPath(); g.moveTo(xx, y); g.lineTo(xx + (r() - 0.5) * 10, y + len); g.stroke(); }
      g.fillStyle = 'rgba(60,35,15,0.35)'; g.fillRect(x, y, pw, 2); g.fillRect(x, y, 2, len);
      y += len;
    }
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function waterTexture() {
  const [c, g] = cv(512, 512); const r = rng(5);
  g.fillStyle = '#1aa6c9'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(220,255,255,0.35)';
  for (let i = 0; i < 160; i++) {
    g.lineWidth = 1 + r() * 2.5; g.beginPath();
    const x = r() * 512, y = r() * 512, s = 14 + r() * 30;
    g.moveTo(x, y); g.bezierCurveTo(x + s * r(), y - s, x + s, y + s * r(), x + s * 1.4, y + s * 0.2); g.stroke();
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function cityWindowTexture(seed = 41) {
  const [c, g] = cv(256, 512); const r = rng(seed);
  g.fillStyle = '#05060a'; g.fillRect(0, 0, 256, 512);
  const cols = ['#ffd59a', '#ffe9c4', '#cfe3ff', '#fff4d8', '#ffc77a'];
  for (let y = 4; y < 512; y += 12) for (let x = 4; x < 256; x += 10) {
    if (r() < 0.38) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.globalAlpha = 0.45 + r() * 0.55; g.fillRect(x, y, 6, 7); }
  }
  g.globalAlpha = 1;
  return tex(c);
}

export function roadTexture() {
  const [c, g] = cv(256, 256);
  g.fillStyle = '#07080b'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#2a2018'; g.fillRect(0, 0, 256, 30); g.fillRect(0, 0, 30, 256);
  g.fillStyle = 'rgba(255,170,80,0.55)'; for (let i = 0; i < 256; i += 32) { g.fillRect(i, 2, 4, 4); g.fillRect(2, i, 4, 4); }
  g.fillStyle = 'rgba(255,220,150,0.25)'; g.fillRect(0, 14, 256, 1); g.fillRect(14, 0, 1, 256);
  g.fillStyle = '#0f1116'; g.fillRect(40, 40, 200, 200);
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function arcadeTexture(seed) {
  const [c, g] = cv(128, 128); const r = rng(seed);
  g.fillStyle = '#050510'; g.fillRect(0, 0, 128, 128);
  const cols = ['#ff3b8d', '#3bd5ff', '#ffe23b', '#58ff6b', '#ff8a3b'];
  for (let i = 0; i < 60; i++) { g.fillStyle = cols[Math.floor(r() * 5)]; const s = 4 + Math.floor(r() * 3) * 4; g.fillRect(Math.floor(r() * 30) * 4, Math.floor(r() * 30) * 4, s, s); }
  g.fillStyle = '#fff'; g.font = 'bold 14px monospace'; g.fillText('SCORE ' + Math.floor(r() * 99999), 6, 16);
  const t = tex(c); t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function dartTexture() {
  const [c, g] = cv(256, 256);
  const cx = 128, cy = 128;
  g.fillStyle = '#111'; g.beginPath(); g.arc(cx, cy, 126, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 20; i++) {
    const a0 = (i - 0.5) / 20 * Math.PI * 2, a1 = (i + 0.5) / 20 * Math.PI * 2;
    for (const [r0, r1, cA, cB] of [[18, 70, '#f2e6c8', '#1a1a1a'], [70, 78, '#c62828', '#2e7d32'], [78, 104, '#f2e6c8', '#1a1a1a'], [104, 112, '#c62828', '#2e7d32']]) {
      g.fillStyle = i % 2 ? cA : cB; g.beginPath(); g.arc(cx, cy, r1, a0, a1); g.arc(cx, cy, r0, a1, a0, true); g.fill();
    }
  }
  g.fillStyle = '#2e7d32'; g.beginPath(); g.arc(cx, cy, 18, 0, 7); g.fill();
  g.fillStyle = '#c62828'; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill();
  return tex(c);
}

export function rugTexture() {
  const [c, g] = cv(512, 512);
  g.fillStyle = '#d9d1c3'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = '#a89a84'; g.lineWidth = 10; g.strokeRect(24, 24, 464, 464);
  g.lineWidth = 3; g.strokeRect(48, 48, 416, 416);
  const r = rng(3); const img = g.getImageData(0, 0, 512, 512), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 16; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  return tex(c);
}
