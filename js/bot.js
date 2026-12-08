// =====================================================================
//  Bot: geometrik aday vuruşlar + fizik simülasyonuyla değerlendirme
// =====================================================================
import { R, HL, HW, HEAD_X, FOOT_X, PARAMS, G, simulate, ballSpeedFor, pathClear,
  validPlacement, cloneBalls, constrainCue } from './physics.js';
import { legalTargets, isOnEight, groupOf } from './rules.js';

const D2R = Math.PI / 180;
export const LEVELS = {
  easy:   { name: 'Kolay', aimSigma: 1.3 * D2R, powSigma: 0.10, cands: 3, refine: 0, variants: [[1.25, 0]], safety: 3, position: 0 },
  medium: { name: 'Orta',  aimSigma: 0.38 * D2R, powSigma: 0.05, cands: 6, refine: 1, variants: [[1.0, 0], [1.4, 0], [1.2, -0.3], [1.2, 0.3]], safety: 10, position: 20 },
  hard:   { name: 'Zor',   aimSigma: 0.10 * D2R, powSigma: 0.025, cands: 9, refine: 3,
            variants: [[1.0, 0], [1.4, 0], [1.9, 0], [1.2, -0.35], [1.7, -0.4], [1.2, 0.35], [1.6, 0.3]], safety: 24, position: 45 },
};

const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Bir topu bir cebe sokmanın geometrisi
export function shotGeom(balls, cx, cy, b, p) {
  const tx = p.ax - b.x, ty = p.ay - b.y, d2 = Math.hypot(tx, ty);
  if (d2 < 1e-4) return null;
  const ux = tx / d2, uy = ty / d2;
  // cebe yaklaşma açısı
  const app = Math.acos(Math.min(1, ux * p.ux + uy * p.uy));
  if (app > (p.type === 'side' ? 48 : 62) * D2R) return null;
  const gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
  const ax = gx - cx, ay = gy - cy, d1 = Math.hypot(ax, ay);
  if (d1 < 1e-4) return null;
  const cosCut = (ax * ux + ay * uy) / d1;
  if (cosCut < Math.cos(78 * D2R)) return null;
  if (!pathClear(balls, cx, cy, gx, gy, [0, b.id])) return null;
  if (!pathClear(balls, b.x, b.y, p.ax, p.ay, [0, b.id])) return null;
  const q = cosCut * cosCut * Math.exp(-(d1 + d2) / 2.8) * Math.cos(app * 0.6);
  return { id: b.id, pocket: p.id, phi: Math.atan2(ay, ax), d1, d2, cosCut, desired: Math.atan2(uy, ux), q };
}

function candidates(balls, table, targets, cx, cy) {
  const out = [];
  for (const id of targets) {
    const b = balls[id];
    if (!b || !b.on) continue;
    for (const p of table.pockets) { const g = shotGeom(balls, cx, cy, b, p); if (g) out.push(g); }
  }
  return out.sort((a, b) => b.q - a.q);
}

function bestQuality(balls, table, targets) {
  const c = balls[0];
  if (!c.on) return 0;
  const cs = candidates(balls, table, targets, c.x, c.y);
  return cs.length ? cs[0].q : 0;
}

function speedFor(g, bSpin) {
  const mu = PARAMS.muR * G;
  const vObjRoll = Math.sqrt(0.35 ** 2 + 2 * mu * g.d2);
  const vObj0 = vObjRoll / (5 / 7) * 0.9;
  const vImp = vObj0 / (0.975 * Math.max(0.2, g.cosCut));
  const v1 = Math.sqrt((vImp / 0.85) ** 2 + 2 * mu * g.d1);
  return v1 / ballSpeedFor({ phi: 0, V: 1, a: 0, b: bSpin });
}

// Hayali bir vuruş sonucunu kurallara göre puanla
function scoreResult(game, res, targets, cand, lvl, table) {
  const p = game.turn;
  const onEight = isOnEight(game, p);
  const obj = res.pocketed.filter(x => x.id !== 0);
  const eight = obj.find(x => x.id === 8);
  let foul = res.cueScratch || res.firstHit === null || !targets.includes(res.firstHit)
    || (obj.length === 0 && !res.railAfterHit);
  if (eight) {
    if (onEight && !foul && cand && eight.pocket === cand.pocket) return 1000;
    return -1000;
  }
  if (foul) return -200;
  const g = game.groups[p];
  const own = obj.filter(x => g ? groupOf(x.id) === g : x.id !== 8);
  let s = 0;
  if (cand && own.some(x => x.id === cand.id)) s += 100;
  s += 25 * own.length;
  if (own.length > 0) {
    // pozisyon: sıradaki atış ne kadar kolay
    if (lvl.position) {
      let ng = g || groupOf(own[0].id);
      const left = res.balls.filter(b => b.on && groupOf(b.id) === ng).map(b => b.id);
      const nt = left.length ? left : [8];
      s += lvl.position * bestQuality(res.balls, table, nt) * 3;
    }
  } else {
    // rakibe kalan en iyi atış
    const og = game.groups[1 - p];
    let ot;
    if (!og) ot = res.balls.filter(b => b.on && b.id !== 0 && b.id !== 8).map(b => b.id);
    else { ot = res.balls.filter(b => b.on && groupOf(b.id) === og).map(b => b.id); if (!ot.length) ot = [8]; }
    s -= 40 * bestQuality(res.balls, table, ot) * 3;
  }
  return s;
}

const tick = () => new Promise(r => setTimeout(r, 0));

// game: mevcut oyun, table: geometri, levelKey: easy|medium|hard
// Dönüş: { shot, cuePos?, calledPocket? }
export async function planShot(game, table, levelKey, onProgress) {
  const lvl = LEVELS[levelKey];
  let balls = cloneBalls(game.balls);
  const out = {};

  if (game.breakShot) {
    const y = (Math.random() - 0.5) * 0.3;
    out.cuePos = [HEAD_X - 0.02, y];
    const phi = Math.atan2(0 - y, FOOT_X - (HEAD_X - 0.02)) + gauss() * lvl.aimSigma * 0.5;
    out.shot = { phi, V: 6.6 + Math.random() * 0.4, a: 0, b: -0.05, theta: 0 };
    return out;
  }

  const targets = legalTargets(game);

  if (game.ballInHand) {
    const pos = choosePlacement(game, balls, table, targets, lvl);
    out.cuePos = pos;
    balls[0].x = pos[0]; balls[0].y = pos[1];
  }
  const cx = balls[0].x, cy = balls[0].y;
  // isteka kısıtı (bant/top üstünden yükseltme) botun her denemesine de uygulanır
  const fit = shot => { const c = constrainCue(balls, table, shot.phi, shot.a, shot.b, shot.theta || 0); return { ...shot, a: c.a, b: c.b, theta: c.theta }; };
  const sim = (shot) => simulate(balls, table, fit(shot), { maxTime: 20 });

  let cands = candidates(balls, table, targets, cx, cy).slice(0, lvl.cands);
  let best = null, n = 0;
  for (const c of cands) {
    // atış açısını düzelt (throw, isabet) — sekant yöntemi
    let phi = c.phi;
    if (lvl.refine) {
      const V0 = speedFor(c, 0) * 1.2;
      let pPrev = null, ePrev = null;
      for (let k = 0; k < lvl.refine; k++) {
        const r = sim({ phi, V: V0, a: 0, b: 0, theta: 0 }); n++;
        if (r.firstHit !== c.id || !r.objDir) break;
        const e = wrap(Math.atan2(r.objDir[1], r.objDir[0]) - c.desired);
        if (Math.abs(e) < 0.0004) break;
        let slope = c.d1 / (2 * R * Math.max(0.3, c.cosCut));
        if (pPrev !== null && Math.abs(e - ePrev) > 1e-7) slope = (e - ePrev) / (phi - pPrev);
        if (!isFinite(slope) || Math.abs(slope) < 0.2) slope = c.d1 / (2 * R);
        pPrev = phi; ePrev = e;
        phi -= e / slope;
      }
    }
    for (const [mul, bs] of lvl.variants) {
      const V = Math.min(7, Math.max(0.15, speedFor(c, bs) * mul));
      const shot = { phi, V, a: 0, b: bs, theta: 0 };
      const r = sim(shot); n++;
      const s = scoreResult(game, r, targets, c, lvl, table) + c.q * 10;
      if (!best || s > best.s) best = { s, shot, cand: c };
      if (n % 3 === 0) { onProgress && onProgress(n); await tick(); }
    }
  }

  // güvenli oyun (sokma şansı yoksa)
  if (!best || best.s < 60) {
    const safe = await safetyShot(game, balls, table, targets, lvl, sim, onProgress);
    if (safe && (!best || safe.s > best.s)) best = safe;
  }
  if (!best) {
    const t = balls[targets[0]];
    best = { shot: { phi: Math.atan2(t.y - cy, t.x - cx), V: 1.5, a: 0, b: 0, theta: 0 }, cand: null };
  }
  const shot = { ...best.shot };
  shot.phi += gauss() * lvl.aimSigma;
  shot.V *= 1 + gauss() * lvl.powSigma;
  out.shot = fit(shot);
  if (isOnEight(game, game.turn)) out.calledPocket = best.cand ? best.cand.pocket : nearestPocketFor(balls[8], table);
  return out;
}

function nearestPocketFor(b, table) {
  let best = 0, bd = 1e9;
  for (const p of table.pockets) { const d = (b.x - p.ax) ** 2 + (b.y - p.ay) ** 2; if (d < bd) { bd = d; best = p.id; } }
  return best;
}

async function safetyShot(game, balls, table, targets, lvl, sim, onProgress) {
  const c = balls[0];
  const opts = [];
  for (const id of targets) {
    const b = balls[id];
    const d = Math.hypot(b.x - c.x, b.y - c.y);
    const base = Math.atan2(b.y - c.y, b.x - c.x);
    for (const off of [0, 0.55, -0.55, 0.85, -0.85]) {
      const ang = base + Math.asin(Math.max(-1, Math.min(1, off * 2 * R / d)));
      for (const sp of [0.9, 1.5, 2.4]) opts.push({ phi: ang, V: sp / ballSpeedFor({ phi: 0, V: 1 }), a: 0, b: 0, theta: 0 });
    }
  }
  // karıştır ve sınırla
  for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  let best = null, n = 0;
  for (const shot of opts.slice(0, lvl.safety)) {
    const r = sim(shot); n++;
    const s = scoreResult(game, r, targets, null, lvl, table);
    if (!best || s > best.s) best = { s, shot, cand: null };
    if (n % 3 === 0) { onProgress && onProgress(n); await tick(); }
  }
  return best;
}

function choosePlacement(game, balls, table, targets, lvl) {
  const list = [];
  for (const id of targets) {
    const b = balls[id];
    for (const p of table.pockets) {
      const tx = p.ax - b.x, ty = p.ay - b.y, d = Math.hypot(tx, ty);
      const ux = tx / d, uy = ty / d;
      for (const rot of [0, 12, -12, 22, -22]) {
        const ca = Math.cos(rot * D2R), sa = Math.sin(rot * D2R);
        const rx = ux * ca - uy * sa, ry = ux * sa + uy * ca;
        for (const dist of [0.18, 0.3, 0.45]) {
          const x = b.x - rx * (2 * R + dist), y = b.y - ry * (2 * R + dist);
          if (!validPlacement(balls, x, y, 0, game.kitchen)) continue;
          const g = shotGeom(balls, x, y, b, p);
          if (g) list.push({ x, y, q: g.q });
        }
      }
    }
  }
  list.sort((a, b) => b.q - a.q);
  if (list.length) {
    const k = lvl.cands <= 3 ? Math.floor(Math.random() * Math.min(5, list.length)) : 0;
    return [list[k].x, list[k].y];
  }
  // rastgele geçerli bir yer
  for (let i = 0; i < 500; i++) {
    const x = (Math.random() - 0.5) * (2 * HL - 4 * R), y = (Math.random() - 0.5) * (2 * HW - 4 * R);
    if (validPlacement(balls, x, y, 0, game.kitchen)) return [x, y];
  }
  return [HEAD_X, 0];
}
