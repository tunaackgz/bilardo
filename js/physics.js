// =====================================================================
//  Bilardo fizik motoru — birimler: metre, saniye, radyan
//  Masa düzlemi: x (uzun kenar), y (kısa kenar), z yukarı.
//  Top durumu: konum (x,y), hız (vx,vy), açısal hız (wx,wy,wz).
//  Model: kayma -> yuvarlanma geçişi, yuvarlanma direnci, dikey eksen spin
//  sönümü, sürtünmeli top-top çarpışması (throw / spin aktarımı),
//  bant burnu yüksekliğinde sürtünmeli bant çarpışması, isteka vuruşu
//  (spin, squirt, isteka yüksekliği -> masse).
//  Çarpışmalar her adımda sürekli (olay tabanlı) olarak bulunur.
// =====================================================================

export const R = 0.028575;          // top yarıçapı (57.15 mm çap)
export const BALL_M = 0.17;         // kg
export const G = 9.81;
export const L = 2.54, W = 1.27;    // 9 ft masa oyun alanı
export const HL = L / 2, HW = W / 2;
export const CUSHION_W = 0.05;      // bant lastiği genişliği (burun -> ahşap)
export const CORNER_MOUTH = 0.118;  // köşe cep ağzı
export const SIDE_MOUTH = 0.134;    // orta cep ağzı
export const RAIL = 0.11;           // ahşap/kasa genişliği (bant arkasından dışa)
export const OX = HL + CUSHION_W + RAIL, OZ = HW + CUSHION_W + RAIL; // dış kenar
export const CUSHION_H = 0.046;     // bant arka üst yüksekliği (kasa ile birleşir)
export const NOSE_TOP = 0.0375;     // bant burnunun üst kenarı (burundan geriye eğimle yükselir)
export const RAIL_TOP = 0.046;      // kasa üst yüksekliği
export const HEAD_X = -L / 4;       // baş çizgisi (kırış bölgesi x < HEAD_X)
export const FOOT_X = L / 4;        // ayak noktası

export const PARAMS = {
  muS: 0.20,          // kayma sürtünmesi (top-çuha)
  muR: 0.010,         // yuvarlanma direnci
  spinDecel: 11,      // dikey eksen spin sönümü (rad/s^2)
  eBall: 0.95,        // top-top esneklik katsayısı
  muCushion: 0.20,    // top-bant sürtünmesi
  cushionNose: 0.635 * 2 * R, // bant burnu yüksekliği
  cueMass: 0.54,      // isteka kütlesi
  tipEff: 0.90,       // uç verimi
  squirt: 0.045,      // yan spin sapması (rad / birim offset)
  maxOffset: 0.5,     // vuruş noktası sınırı (R cinsinden, miscue sınırı)
  dt: 0.001,
  maxTime: 40,
  fps: 120,
};

const SIN_C = (PARAMS.cushionNose - R) / R;
const COS_C = Math.sqrt(1 - SIN_C * SIN_C);
const I_FAC = 5 / (2 * R * R); // m/I

export function cushionRestitution(vn) {
  return Math.max(0.6, 0.9 - 0.04 * vn);
}

// ---------------------------------------------------------------------
//  Masa geometrisi
// ---------------------------------------------------------------------
export function buildTable() {
  const a = CORNER_MOUTH / Math.SQRT2;
  const d2r = Math.PI / 180;
  const cushions = [];
  const mk = (A, B, dA, dB, n) => {
    const tA = CUSHION_W / (dA[0] * n[0] + dA[1] * n[1]);
    const tB = CUSHION_W / (dB[0] * n[0] + dB[1] * n[1]);
    cushions.push({
      A, B, n,
      A2: [A[0] + dA[0] * tA, A[1] + dA[1] * tA],
      B2: [B[0] + dB[0] * tB, B[1] + dB[1] * tB],
    });
  };
  const c104 = Math.cos(104 * d2r), s104 = Math.sin(104 * d2r);
  const c38 = Math.cos(38 * d2r), s38 = Math.sin(38 * d2r);
  const c52 = Math.cos(52 * d2r), s52 = Math.sin(52 * d2r);
  for (const sy of [1, -1]) for (const sx of [1, -1]) {
    mk([sx * SIDE_MOUTH / 2, sy * HW], [sx * (HL - a), sy * HW],
       [sx * c104, sy * s104], [sx * c38, sy * s38], [0, sy]);
  }
  for (const sx of [1, -1]) {
    mk([sx * HL, -(HW - a)], [sx * HL, HW - a], [sx * c52, -s52], [sx * c52, s52], [sx, 0]);
  }

  const segments = [], points = [];
  const seg = (P, Q) => {
    const dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy);
    segments.push({ ax: P[0], ay: P[1], dx: dx / len, dy: dy / len, len, nx: -dy / len, ny: dx / len });
  };
  for (const c of cushions) {
    seg(c.A, c.B); seg(c.A, c.A2); seg(c.B, c.B2);
    points.push({ x: c.A[0], y: c.A[1] }, { x: c.B[0], y: c.B[1] },
                { x: c.A2[0], y: c.A2[1] }, { x: c.B2[0], y: c.B2[1] });
  }

  const pockets = [];
  const corner = (id, sx, sy, name) => {
    const ux = sx / Math.SQRT2, uy = sy / Math.SQRT2;
    const mx = sx * (HL - a / 2), my = sy * (HW - a / 2);
    const shelf = 0.02, hr = 0.062;   // raf: ağız çizgisinden deliğin kenarına
    pockets.push({ id, type: 'corner', name, sx, sy, ux, uy, mx, my,
      hx: mx + ux * (shelf + hr), hy: my + uy * (shelf + hr), hr,
      ax: mx + ux * 0.02, ay: my + uy * 0.02 });
  };
  const side = (id, sy, name) => {
    const shelf = 0.012, hr = 0.062;
    pockets.push({ id, type: 'side', name, sx: 0, sy, ux: 0, uy: sy, mx: 0, my: sy * HW,
      hx: 0, hy: sy * (HW + shelf + hr), hr, ax: 0, ay: sy * (HW + 0.02) });
  };
  corner(0, -1, 1, 'Sol üst köşe');
  side(1, 1, 'Üst orta');
  corner(2, 1, 1, 'Sağ üst köşe');
  corner(3, 1, -1, 'Sağ alt köşe');
  side(4, -1, 'Alt orta');
  corner(5, -1, -1, 'Sol alt köşe');

  // kasadaki cep oyukları (görsel + isteka çarpışması için)
  const notches = pockets.map(p => p.type === 'corner'
    ? { x: p.hx, y: p.hy, rx: 0.075, ry: 0.075 }
    : { x: 0, y: p.sy * (HW + 0.035), rx: 0.068, ry: 0.105 });
  return { cushions, segments, points, pockets, notches };
}

// ---------------------------------------------------------------------
//  Toplar
// ---------------------------------------------------------------------
export function makeBall(id, x, y) {
  return { id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true,
    pocket: -1, pocketT: 0, q: [0, 0, 0, 1] };
}
export function cloneBalls(balls) {
  return balls.map(b => ({ ...b, q: b.q.slice() }));
}

export function rackBalls(rng = Math.random) {
  const balls = [];
  balls[0] = makeBall(0, HEAD_X, 0);
  // 8 ortada (3. sıra ortası), arka köşelerde bir düz bir çizgili
  const solids = [1, 2, 3, 4, 5, 6, 7], stripes = [9, 10, 11, 12, 13, 14, 15];
  const shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  shuffle(solids); shuffle(stripes);
  const cornerSolidLeft = rng() < 0.5;
  const order = new Array(15).fill(null);
  // pozisyon indeksleri: sıra r, eleman k -> idx
  const idx = (r, k) => r * (r + 1) / 2 + k;
  order[idx(2, 1)] = 8;
  order[idx(4, 0)] = cornerSolidLeft ? solids.pop() : stripes.pop();
  order[idx(4, 4)] = cornerSolidLeft ? stripes.pop() : solids.pop();
  const rest = shuffle([...solids, ...stripes]);
  for (let i = 0; i < 15; i++) if (order[i] === null) order[i] = rest.pop();
  const gap = 0.00008;
  const dx = (2 * R + gap) * Math.sqrt(3) / 2, dy = 2 * R + gap;
  for (let r = 0; r < 5; r++) for (let k = 0; k <= r; k++) {
    const id = order[idx(r, k)];
    const jx = (rng() - 0.5) * 0.00003, jy = (rng() - 0.5) * 0.00003;
    balls[id] = makeBall(id, FOOT_X + r * dx + jx, (k - r / 2) * dy + jy);
  }
  // rastgele başlangıç yönelimi (numaralar farklı yönlere baksın)
  for (const b of balls) b.q = randomQuat(rng);
  return balls;
}

function randomQuat(rng) {
  const u1 = rng(), u2 = rng() * 2 * Math.PI, u3 = rng() * 2 * Math.PI;
  const s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
  return [s1 * Math.sin(u2), s1 * Math.cos(u2), s2 * Math.sin(u3), s2 * Math.cos(u3)];
}

// Geçerli yerleştirme (elde top / 8 yeniden yerleştirme)
export function validPlacement(balls, x, y, id = 0, kitchen = false) {
  if (Math.abs(x) > HL - R - 0.001 || Math.abs(y) > HW - R - 0.001) return false;
  if (kitchen && x > HEAD_X) return false;
  for (const b of balls) {
    if (!b || !b.on || b.id === id) continue;
    if ((b.x - x) ** 2 + (b.y - y) ** 2 < (2 * R + 0.0005) ** 2) return false;
  }
  return true;
}

export function respotBall(balls, id) {
  const b = balls[id];
  let x = FOOT_X;
  while (!validPlacement(balls, x, 0, id) && x < HL - R) x += 0.002;
  if (!validPlacement(balls, x, 0, id)) { x = FOOT_X; while (!validPlacement(balls, x, 0, id)) x -= 0.002; }
  Object.assign(b, { x, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, pocket: -1 });
}

// ---------------------------------------------------------------------
//  İsteka vuruşu
//  shot = { phi (rad), V (isteka hızı m/s), a (sağ +), b (üst +) R cinsinden, theta (yükseklik rad) }
// ---------------------------------------------------------------------
export function strikeVelocities(shot) {
  const m = BALL_M, Mc = PARAMS.cueMass;
  const th = shot.theta || 0;
  let [a, b] = clampTip(shot.a || 0, shot.b || 0, th);
  a *= R; b *= R;
  const c = Math.sqrt(Math.max(0, R * R - a * a - b * b));
  const ct = Math.cos(th), st = Math.sin(th);
  const temp = a * a + (b * ct) ** 2 + (c * st) ** 2 - 2 * b * c * ct * st;
  const F = PARAMS.tipEff * 2 * Mc * shot.V / (1 + Mc / m + I_FAC * temp);
  // yerel çerçeve: top -y yönünde gider
  const vLocal = [0, -F / m * ct];
  const k = F * I_FAC / m; // F / I
  // yerel çerçevede atıcının sağı -x yönüdür: a>0 (sağ) temas noktası x = -a
  const wLocal = [k * (-c * st + b * ct), k * (-a * st), k * (a * ct)];
  const rot = shot.phi + Math.PI / 2;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  let vx = vLocal[0] * cr - vLocal[1] * sr, vy = vLocal[0] * sr + vLocal[1] * cr;
  // squirt: sağ spin -> top sola sapar
  const sq = PARAMS.squirt * (a / R);
  const cs = Math.cos(sq), ss = Math.sin(sq);
  [vx, vy] = [vx * cs - vy * ss, vx * ss + vy * cs];
  return {
    vx, vy,
    wx: wLocal[0] * cr - wLocal[1] * sr,
    wy: wLocal[0] * sr + wLocal[1] * cr,
    wz: wLocal[2],
  };
}

export function ballSpeedFor(shot) {
  const s = strikeVelocities(shot);
  return Math.hypot(s.vx, s.vy);
}

// ---------------------------------------------------------------------
//  Çarpışma tespiti (doğrusal hareket varsayımıyla sürekli)
// ---------------------------------------------------------------------
function ballBallTime(A, B, tmax) {
  const px = B.x - A.x, py = B.y - A.y;
  const vx = B.vx - A.vx, vy = B.vy - A.vy;
  const b = px * vx + py * vy;          // yarı b
  if (b >= 0) return -1;                // ayrılıyorlar
  const c = px * px + py * py - 4 * R * R;
  if (c <= 1e-12) return 0;             // temas / hafif örtüşme ve yaklaşma
  const a = vx * vx + vy * vy;
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= tmax ? Math.max(0, t) : -1;
}

function ballSegTime(B, s, tmax) {
  const s0 = (B.x - s.ax) * s.nx + (B.y - s.ay) * s.ny;
  const sv = B.vx * s.nx + B.vy * s.ny;
  let t;
  if (s0 >= 0) {
    if (sv >= 0) return -1;
    t = s0 <= R ? 0 : (R - s0) / sv;
  } else {
    if (sv <= 0) return -1;
    t = s0 >= -R ? 0 : (-R - s0) / sv;
  }
  if (t > tmax) return -1;
  const p = (B.x + B.vx * t - s.ax) * s.dx + (B.y + B.vy * t - s.ay) * s.dy;
  if (p < 0 || p > s.len) return -1;
  return t;
}

function ballPointTime(B, P, tmax) {
  const rx = B.x - P.x, ry = B.y - P.y;
  const b = rx * B.vx + ry * B.vy;
  if (b >= 0) return -1;
  const c = rx * rx + ry * ry - R * R;
  if (c <= 1e-12) return 0;
  const a = B.vx * B.vx + B.vy * B.vy;
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= tmax ? Math.max(0, t) : -1;
}

// ---------------------------------------------------------------------
//  Çarpışma tepkileri
// ---------------------------------------------------------------------
function resolveBallBall(A, B) {
  let nx = B.x - A.x, ny = B.y - A.y;
  const d = Math.hypot(nx, ny) || 1e-9;
  nx /= d; ny /= d;
  const vrn = (A.vx - B.vx) * nx + (A.vy - B.vy) * ny;
  if (vrn <= 0) return 0;
  const Jn = (1 + PARAMS.eBall) * 0.5 * vrn;
  // temas noktası hızları (3B)
  const cAx = A.vx - A.wz * R * ny, cAy = A.vy + A.wz * R * nx, cAz = A.wx * R * ny - A.wy * R * nx;
  const cBx = B.vx + B.wz * R * ny, cBy = B.vy - B.wz * R * nx, cBz = -(B.wx * R * ny - B.wy * R * nx);
  let tx = cAx - cBx, ty = cAy - cBy, tz = cAz - cBz;
  const rn = tx * nx + ty * ny;
  tx -= rn * nx; ty -= rn * ny;
  const tmag = Math.hypot(tx, ty, tz);
  A.vx -= Jn * nx; A.vy -= Jn * ny;
  B.vx += Jn * nx; B.vy += Jn * ny;
  if (tmag > 1e-9) {
    const mu = 0.01 + 0.108 * Math.exp(-1.088 * vrn);
    const Jt = Math.min(mu * Jn, tmag / 7);
    const ux = tx / tmag, uy = ty / tmag, uz = tz / tmag;
    A.vx -= Jt * ux; A.vy -= Jt * uy;
    B.vx += Jt * ux; B.vy += Jt * uy;
    // n x u
    const kx = ny * uz, ky = -nx * uz, kz = nx * uy - ny * ux;
    const f = 2.5 * Jt / R;
    A.wx -= f * kx; A.wy -= f * ky; A.wz -= f * kz;
    B.wx -= f * kx; B.wy -= f * ky; B.wz -= f * kz;
  }
  return vrn;
}

// nhx, nhy: top merkezinden temas noktasına yatay birim vektör
function resolveCushion(B, nhx, nhy) {
  const vn = B.vx * nhx + B.vy * nhy;
  if (vn <= 0) return 0;
  const e = cushionRestitution(vn);
  const Jn = (1 + e) * vn;
  // temas noktası (bant burnu, merkezin üstünde)
  const rx = R * COS_C * nhx, ry = R * COS_C * nhy, rz = R * SIN_C;
  // v + w x r
  let cx = B.vx + B.wy * rz - B.wz * ry;
  let cy = B.vy + B.wz * rx - B.wx * rz;
  let cz = B.wx * ry - B.wy * rx;
  const Nx = rx / R, Ny = ry / R, Nz = rz / R;
  const cn = cx * Nx + cy * Ny + cz * Nz;
  cx -= cn * Nx; cy -= cn * Ny; cz -= cn * Nz;
  const tmag = Math.hypot(cx, cy, cz);
  B.vx -= Jn * nhx; B.vy -= Jn * nhy;
  if (tmag > 1e-9) {
    const Jt = Math.min(PARAMS.muCushion * Jn, tmag / 3.5);
    const jx = -Jt * cx / tmag, jy = -Jt * cy / tmag, jz = -Jt * cz / tmag;
    B.vx += jx; B.vy += jy;
    // r x j
    B.wx += I_FAC * (ry * jz - rz * jy);
    B.wy += I_FAC * (rz * jx - rx * jz);
    B.wz += I_FAC * (rx * jy - ry * jx);
  }
  return vn;
}

// ---------------------------------------------------------------------
//  Sürtünme / hareket
// ---------------------------------------------------------------------
function isMoving(b) {
  return b.vx !== 0 || b.vy !== 0 || b.wx !== 0 || b.wy !== 0;
}

function applyFriction(b, dt) {
  const { muS, muR, spinDecel } = PARAMS;
  const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;
  const um = Math.hypot(ux, uy);
  if (um > 1e-5) {
    const du = 3.5 * muS * G * dt;
    const hx = ux / um, hy = uy / um;
    if (um <= du) {
      const f = um / 3.5;
      b.vx -= f * hx; b.vy -= f * hy;
      b.wx = -b.vy / R; b.wy = b.vx / R;
    } else {
      b.vx -= muS * G * dt * hx; b.vy -= muS * G * dt * hy;
      const k = 2.5 * muS * G / R * dt;
      b.wx -= k * hy; b.wy += k * hx;
    }
  } else {
    const v = Math.hypot(b.vx, b.vy);
    const dv = muR * G * dt;
    if (v <= dv) { b.vx = b.vy = 0; b.wx = b.wy = 0; }
    else { const s = (v - dv) / v; b.vx *= s; b.vy *= s; b.wx = -b.vy / R; b.wy = b.vx / R; }
  }
  const dz = spinDecel * dt;
  if (Math.abs(b.wz) <= dz) b.wz = 0; else b.wz -= Math.sign(b.wz) * dz;
}

function integrateQuat(b, dt) {
  // three.js çerçevesi: X = x, Y = z(yukarı), Z = -y
  const ox = b.wx, oy = b.wz, oz = -b.wy;
  const w = Math.hypot(ox, oy, oz);
  if (w < 1e-9) return;
  const h = w * dt / 2, s = Math.sin(h) / w;
  const dx = ox * s, dy = oy * s, dz = oz * s, dw = Math.cos(h);
  const [qx, qy, qz, qw] = b.q;
  b.q[0] = dw * qx + dx * qw + dy * qz - dz * qy;
  b.q[1] = dw * qy - dx * qz + dy * qw + dz * qx;
  b.q[2] = dw * qz + dx * qy - dy * qx + dz * qw;
  b.q[3] = dw * qw - dx * qx - dy * qy - dz * qz;
}

// ---------------------------------------------------------------------
//  Ana simülasyon
//  balls: dizi (indeks = top numarası, 0 = beyaz). Kopyası üzerinde çalışır.
//  opts.record: kareleri kaydet (oynatma için)
// ---------------------------------------------------------------------
export function simulate(ballsIn, table, shot, opts = {}) {
  const balls = cloneBalls(ballsIn);
  const record = !!opts.record;
  const dt = PARAMS.dt;
  const maxTime = opts.maxTime || PARAMS.maxTime;
  const res = {
    events: [], firstHit: null, firstHitT: -1, objDir: null, cueDirAfter: null,
    railAfterHit: false, cushionBalls: new Set(), pocketed: [], cueScratch: false,
    frames: [], fps: PARAMS.fps, duration: 0, balls,
  };
  if (shot) {
    const s = strikeVelocities(shot);
    Object.assign(balls[0], s);
    res.events.push({ t: 0, type: 'cue', v: Math.hypot(s.vx, s.vy) });
  }
  const n = balls.length;
  const { segments, points, pockets } = table;
  let t = 0, nextFrame = 0;
  const pushFrame = () => {
    // kare: x, y, z(merkez yüksekliği), q(4), durum (1 masada, 2 cebe düşüyor, 0 gizli)
    const f = new Float32Array(n * FRAME_STRIDE);
    for (let i = 0; i < n; i++) {
      const b = balls[i], o = i * FRAME_STRIDE;
      f[o] = b.x; f[o + 1] = b.y; f[o + 2] = b.on ? R : (b.z ?? R);
      f[o + 3] = b.q[0]; f[o + 4] = b.q[1]; f[o + 5] = b.q[2]; f[o + 6] = b.q[3];
      f[o + 7] = b.on ? 1 : b.fall ? 2 : 0;
    }
    res.frames.push(f);
  };

  const moving = new Array(n);
  while (t < maxTime) {
    if (record && t >= nextFrame - 1e-9) { pushFrame(); nextFrame += 1 / PARAMS.fps; }
    let any = false;
    for (let i = 0; i < n; i++) { const b = balls[i]; moving[i] = b.on && isMoving(b); if (moving[i] || b.fall) any = true; }
    if (!any) break;
    for (let i = 0; i < n; i++) if (balls[i].fall) stepFall(balls[i], dt, t, res);

    // --- olay tabanlı ilerleme ---
    let remaining = dt, iter = 0;
    while (remaining > 0) {
      let tMin = remaining, kind = 0, I = -1, J = -1, nhx = 0, nhy = 0;
      for (let i = 0; i < n; i++) {
        const A = balls[i];
        if (!A.on) continue;
        if (moving[i]) {
          for (let k = 0; k < segments.length; k++) {
            const tt = ballSegTime(A, segments[k], tMin);
            if (tt >= 0 && tt < tMin) { tMin = tt; kind = 2; I = i; J = k; }
          }
          for (let k = 0; k < points.length; k++) {
            const tt = ballPointTime(A, points[k], tMin);
            if (tt >= 0 && tt < tMin) { tMin = tt; kind = 3; I = i; J = k; }
          }
        }
        for (let j = i + 1; j < n; j++) {
          const B = balls[j];
          if (!B.on || (!moving[i] && !moving[j])) continue;
          const tt = ballBallTime(A, B, tMin);
          if (tt >= 0 && tt < tMin) { tMin = tt; kind = 1; I = i; J = j; }
        }
      }
      // ilerlet
      for (let i = 0; i < n; i++) { const b = balls[i]; if (b.on && moving[i]) { b.x += b.vx * tMin; b.y += b.vy * tMin; } }
      remaining -= tMin;
      if (kind === 0 || iter > 40) break;
      iter++;
      const te = t + (dt - remaining);
      if (kind === 1) {
        const A = balls[I], B = balls[J];
        const vr = resolveBallBall(A, B);
        moving[I] = moving[J] = true;
        if (vr > 0) {
          res.events.push({ t: te, type: 'ball', v: vr, i: I, j: J });
          if (res.firstHit === null && (I === 0 || J === 0)) {
            const O = I === 0 ? B : A;
            res.firstHit = O.id; res.firstHitT = te;
            const sp = Math.hypot(O.vx, O.vy) || 1;
            res.objDir = [O.vx / sp, O.vy / sp];
            const C = balls[0], cs = Math.hypot(C.vx, C.vy) || 1;
            res.cueDirAfter = [C.vx / cs, C.vy / cs];
          }
        }
      } else {
        const B = balls[I];
        if (kind === 2) {
          const s = segments[J];
          const s0 = (B.x - s.ax) * s.nx + (B.y - s.ay) * s.ny;
          nhx = s0 >= 0 ? -s.nx : s.nx; nhy = s0 >= 0 ? -s.ny : s.ny;
        } else {
          const P = points[J];
          const dx = P.x - B.x, dy = P.y - B.y, d = Math.hypot(dx, dy) || 1;
          nhx = dx / d; nhy = dy / d;
        }
        const vn = resolveCushion(B, nhx, nhy);
        if (vn > 0) {
          res.events.push({ t: te, type: 'cushion', v: vn, i: I });
          if (res.firstHit !== null) res.railAfterHit = true;
          if (B.id !== 0) res.cushionBalls.add(B.id);
        }
      }
    }

    // --- sürtünme, yönelim, cepler ---
    for (let i = 0; i < n; i++) {
      const b = balls[i];
      if (!b.on || !moving[i] && b.wz === 0) continue;
      if (record) integrateQuat(b, dt);
      applyFriction(b, dt);
      // merkez deliğin üstüne geldiğinde destek kalmaz -> düşer
      for (const p of pockets) {
        if ((b.x - p.hx) ** 2 + (b.y - p.hy) ** 2 < p.hr * p.hr) { potBall(b, p, t + dt, res, record); break; }
      }
      if (b.on && (Math.abs(b.x) > HL + 0.03 || Math.abs(b.y) > HW + 0.03)) {
        let best = pockets[0], bd = 1e9;
        for (const p of pockets) { const d = (b.x - p.hx) ** 2 + (b.y - p.hy) ** 2; if (d < bd) { bd = d; best = p; } }
        potBall(b, best, t + dt, res, record);
      }
    }
    t += dt;
  }
  for (const b of balls) { b.wz = 0; if (!b.on) { b.vx = b.vy = b.wx = b.wy = 0; b.fall = null; } }
  if (record) pushFrame();
  res.duration = t;
  return res;
}

export const FRAME_STRIDE = 8;
const POCKET_DEPTH = 0.16;   // cep içi derinliği (görsel astar ile aynı)

// Cebe düşen topun hareketi. Delik ağzı (z=0'da yarıçapı hr olan çember) topu taşıyan
// bir kenar gibi davranır: yavaş top kenar üzerinde devrilerek yavaşça düşer, hızlı top
// deliğin üstünden geçip karşı duvara çarpar ve aşağı iner.
function stepFall(b, dt, t, res) {
  const F = b.fall, p = F.p;
  F.vz -= G * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += F.vz * dt;
  // 1) cep duvarı (silindir)
  const hx2 = b.x - p.hx, hy2 = b.y - p.hy, r2 = Math.hypot(hx2, hy2);
  // masa seviyesinin üstünde de cebin arkası (kasa/cep yüzü) duvardır; yalnız ağız tarafı açık
  const open = r2 > 1e-6 && -(hx2 * p.ux + hy2 * p.uy) / r2 > 0.45;
  // arka duvara bir kez çarpan top artık ağız tarafından da dışarı çıkamaz (cep torbası yutar)
  if ((b.z <= -R * 0.5 || (!open && b.z < 0.12) || (F.hitWall && b.z < R)) && r2 > p.hr - R) {
    const nx = hx2 / r2, ny = hy2 / r2;
    b.x = p.hx + nx * (p.hr - R); b.y = p.hy + ny * (p.hr - R);
    const vn = b.vx * nx + b.vy * ny;
    if (vn > 0) {
      b.vx -= 1.2 * vn * nx; b.vy -= 1.2 * vn * ny; F.hitWall = true;
      if (vn > 0.3) res.events.push({ t, type: 'liner', v: vn, i: b.id });
    }
  }
  // 2) ağız kenarı (halka) teması
  if (b.z > -R) {
    const hx = b.x - p.hx, hy = b.y - p.hy, rh = Math.hypot(hx, hy) || 1e-9, ux = hx / rh, uy = hy / rh;
    const dx = b.x - (p.hx + ux * p.hr), dy = b.y - (p.hy + uy * p.hr), dz = b.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < R && d > 1e-9) {
      const nx = dx / d, ny = dy / d, nz = dz / d;
      b.x += nx * (R - d); b.y += ny * (R - d); b.z += nz * (R - d);
      const vn = b.vx * nx + b.vy * ny + F.vz * nz;
      if (vn < 0) {
        const k = (1 + (vn < -0.4 ? 0.35 : 0)) * vn;
        b.vx -= k * nx; b.vy -= k * ny; F.vz = Math.min(0.4, F.vz - k * nz);
        if (vn < -0.4) res.events.push({ t, type: 'liner', v: -vn, i: b.id });
      }
    }
  }
  // 3) taban
  const zb = -POCKET_DEPTH + R;
  if (b.z < zb) {
    b.z = zb;
    if (F.vz < 0) {
      if (!F.hitBottom && F.vz < -0.3) res.events.push({ t, type: 'drop', v: -F.vz, i: b.id });
      F.hitBottom = true;
      F.vz = -F.vz * 0.3; if (F.vz < 0.05) F.vz = 0;
    }
    const k = Math.max(0, 1 - 4 * dt); b.vx *= k; b.vy *= k;
  }
  // dönüş: yuvarlanma yönünde açısal hız (görsel)
  b.wx = -b.vy / R; b.wy = b.vx / R;
  integrateQuat(b, dt);
  const rest = F.hitBottom && b.z <= zb + 1e-4 && Math.hypot(b.vx, b.vy) < 0.04 && F.vz === 0;
  if (rest || t - F.t0 > 2.5) { b.fall = null; b.vx = b.vy = b.wx = b.wy = b.wz = 0; }
}

function potBall(b, p, t, res, record) {
  const sp = Math.hypot(b.vx, b.vy);
  b.on = false; b.pocket = p.id; b.pocketT = t;
  if (record) {
    // cep içinde 3B düşüş: mevcut hız korunur, yerçekimi + delik kenarı + cep duvarı + taban
    b.fall = { p, t0: t, vz: 0, hitBottom: false }; b.z = R;
  } else b.vx = b.vy = b.wx = b.wy = b.wz = 0;
  res.pocketed.push({ id: b.id, pocket: p.id, t });
  res.events.push({ t, type: 'pocket', v: sp, i: b.id, pocket: p.id });
  if (b.id === 0) res.cueScratch = true;
}

// ---------------------------------------------------------------------
//  Nişan yardımı: beyaz topun düz çizgideki ilk teması
// ---------------------------------------------------------------------
export function castAim(balls, table, x, y, phi) {
  const probe = { x, y, vx: Math.cos(phi), vy: Math.sin(phi) };
  let tMin = 10, hit = null;
  for (const b of balls) {
    if (!b || !b.on || b.id === 0) continue;
    const tt = ballBallTime(probe, { x: b.x, y: b.y, vx: 0, vy: 0 }, tMin);
    if (tt >= 0 && tt < tMin) { tMin = tt; hit = { kind: 'ball', id: b.id }; }
  }
  for (const s of table.segments) {
    const tt = ballSegTime(probe, s, tMin);
    if (tt >= 0 && tt < tMin) { tMin = tt; hit = { kind: 'cushion' }; }
  }
  for (const p of table.points) {
    const tt = ballPointTime(probe, p, tMin);
    if (tt >= 0 && tt < tMin) { tMin = tt; hit = { kind: 'cushion' }; }
  }
  if (!hit) return null;
  hit.t = tMin; hit.gx = x + probe.vx * tMin; hit.gy = y + probe.vy * tMin;
  return hit;
}

// Basit iz: bir doğru parçası boyunca başka top var mı (genişlik = 2R)
export function pathClear(balls, x1, y1, x2, y2, ignore = []) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  if (len < 1e-6) return true;
  const ux = dx / len, uy = dy / len;
  for (const b of balls) {
    if (!b || !b.on || ignore.includes(b.id)) continue;
    const px = b.x - x1, py = b.y - y1;
    const along = px * ux + py * uy;
    if (along < 0 || along > len) continue;
    const perp = Math.abs(px * uy - py * ux);
    if (perp < 2 * R - 0.0005) return false;
  }
  return true;
}

// ---------------------------------------------------------------------
//  Vuruş noktası bölgesi
//  a, b: temas noktasının topun arkasından yatay bakışla görünen koordinatları
//  (R cinsinden; a sağ, b yukarı). Miscue sınırı: isteka ekseninin top
//  merkezine dik uzaklığı <= maxOffset·R. İsteka θ kadar yükseldiğinde bu
//  bölge, merkezi (0, cosα·sinθ), yarı eksenleri (m, m·cosθ) olan bir elipstir.
// ---------------------------------------------------------------------
export function tipRegion(th) {
  const m = PARAMS.maxOffset, ca = Math.sqrt(1 - m * m);
  return { cx: 0, cy: ca * Math.sin(th), rx: m, ry: m * Math.cos(th) };
}
export function clampTip(a, b, th) {
  const g = tipRegion(th);
  const e = (a / g.rx) ** 2 + ((b - g.cy) / g.ry) ** 2;
  if (e <= 1) return [a, b];
  const k = 1 / Math.sqrt(e);
  return [a * k, g.cy + (b - g.cy) * k];
}

// İsteka kesit yarıçapı (uçtan uzaklık L'ye göre) — scene.js'teki modelle aynı
function cueRadius(L) {
  if (L < 0.72) return 0.0064 + (0.0102 - 0.0064) * L / 0.72;
  if (L < 1.04) return 0.0108 + (0.0124 - 0.0108) * (L - 0.72) / 0.32;
  return 0.0126 + (0.0146 - 0.0126) * Math.min(1, (L - 1.04) / 0.43);
}

function inQuad(x, y, q) {
  let sgn = 0;
  for (let i = 0; i < 4; i++) {
    const [x0, y0] = q[i], [x1, y1] = q[(i + 1) % 4];
    const c = (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0);
    if (c !== 0) { if (sgn === 0) sgn = Math.sign(c); else if (Math.sign(c) !== sgn) return false; }
  }
  return true;
}

// (x,y) noktasındaki masa engeli yüksekliği (0 = engel yok)
export function obstacleHeight(table, x, y) {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ax < HL && ay < HW) return 0;
  if (ax > OX || ay > OZ) return 0;
  if (ax > HL + CUSHION_W || ay > HW + CUSHION_W) {
    for (const n of table.notches) if (((x - n.x) / n.rx) ** 2 + ((y - n.y) / n.ry) ** 2 < 1) return 0;
    return RAIL_TOP;
  }
  for (const c of table.cushions) {
    if (inQuad(x, y, c.quad || (c.quad = [c.A, c.B, c.B2, c.A2]))) {
      const d = Math.abs((x - c.A[0]) * c.n[0] + (y - c.A[1]) * c.n[1]); // burun çizgisinden uzaklık
      return NOSE_TOP + (CUSHION_H - NOSE_TOP) * Math.min(1, d / CUSHION_W);
    }
  }
  return 0; // cep ağzı / raf
}

// Verilen açı ve vuruş noktasında isteka banda, kasaya ya da başka bir topa değiyor mu?
export function cueClear(balls, table, phi, a, b, th) {
  const c0 = balls[0];
  const cp = Math.cos(phi), sp = Math.sin(phi);
  const bx = -cp, by = -sp, rx = sp, ry = -cp;
  const c = Math.sqrt(Math.max(0, 1 - a * a - b * b));
  const px = c0.x + R * (a * rx + c * bx), py = c0.y + R * (a * ry + c * by), pz = R + R * b;
  const ct = Math.cos(th), st = Math.sin(th);
  const near = [];
  for (const o of balls) if (o && o.on && o.id !== 0) near.push(o);
  for (let L = 0.004; L < 1.3; L += 0.005) {
    const s = L * ct, h = pz + L * st;
    const x = px + bx * s, y = py + by * s;
    if (Math.abs(x) > OX || Math.abs(y) > OZ) break;      // masanın dışına çıktı
    const r = cueRadius(L);
    const H = obstacleHeight(table, x, y);
    if (H > 0 && h - r / ct < H + 0.002) return false;
    for (const o of near) {
      const dx = x - o.x, dy = y - o.y;
      if (dx * dx + dy * dy < (R + 0.02) ** 2 && dx * dx + dy * dy + (h - R) ** 2 < (R + r + 0.001) ** 2) return false;
    }
  }
  return true;
}

// Kullanıcının istediği açıdan başlayarak isteka hiçbir yere çarpmayana kadar yükselt.
// Dönüş: { theta, a, b, forced }  (a, b: o açıdaki geçerli bölgeye kırpılmış vuruş noktası)
export const THETA_MAX = 70 * Math.PI / 180;
export function constrainCue(balls, table, phi, a, b, thUser = 0) {
  // Maliyet: isteka yükselişi (derece) + vuruş noktasının yukarı kayması (0.1R ≈ 4°).
  // Oyuncu istekayı olabildiğince düz tutar, mecbur kalınca hem yükseltir hem üstten vurur.
  const D = 180 / Math.PI, K = 40;
  let best = null;
  for (let th = thUser; th <= THETA_MAX + 1e-9; th += 0.75 / D) {
    const dth = (th - thUser) * D;
    if (best && dth >= best.cost) break;
    const [aa, bb] = clampTip(a, b, th);
    const g = tipRegion(th);
    const top = g.cy + g.ry * Math.sqrt(Math.max(0, 1 - (aa / g.rx) ** 2));
    const bWant = clampTip(a, b, thUser)[1];
    for (let k = 0; k <= 10; k++) {
      const b2 = bb + (top - bb) * k / 10;
      const cost = dth + K * Math.abs(b2 - bWant);
      if (best && cost >= best.cost) break;
      if (cueClear(balls, table, phi, aa, b2, th)) { best = { cost, theta: th, a: aa, b: b2 }; break; }
    }
  }
  if (!best) { const [aa, bb] = clampTip(a, b, THETA_MAX); best = { theta: THETA_MAX, a: aa, b: bb, cost: 1e9 }; }
  const want = clampTip(a, b, thUser);
  return { theta: best.theta, a: best.a, b: best.b,
    forced: best.theta > thUser + 1e-6 || Math.abs(best.b - want[1]) > 1e-3 || Math.abs(best.a - want[0]) > 1e-3 };
}
