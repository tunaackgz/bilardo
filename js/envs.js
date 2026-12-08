// =====================================================================
//  Ortamlar: modern salon, villa oyun odası, kalabalık salon, gökdelen katı
//  Her ortam kendi oda geometrisini, ışıklarını, yansıma haritasını, arka plan
//  masalarını (gerekirse fizikle oynayan NPC'lerle) ve ortam sesini kurar.
// =====================================================================
import * as THREE from 'three';
import * as P from './physics.js';
import * as S from './scene.js';
import * as TX from './textures.js';
import { sfx } from './audio.js';

export const ENV_NAMES = { modern: 'Modern salon', villa: 'Villa · havuz', hall: 'Kalabalık salon', sky: 'Gökdelen · gece' };
const FY = S.FLOOR_Y;
const R = P.R;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
function box(parent, w, h, d, mat, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m;
}
function cyl(parent, rt, rb, h, mat, x, y, z, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); parent.add(m); return m;
}

// Masa üstündeki üç gölgeli spot (görüşü kapatmayan, tavana gömülü)
function mainLights(g, ceilY, inten, color = 0xfff3e6) {
  for (const x of [-0.85, 0, 0.85]) {
    const sp = new THREE.SpotLight(color, inten, 0, 0.6, 0.55, 2);
    sp.position.set(x, ceilY - 0.03, 0); sp.target.position.set(x * 0.9, 0, 0);
    sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024);
    sp.shadow.bias = -0.0002; sp.shadow.radius = 3;
    sp.shadow.camera.near = Math.max(0.5, ceilY - 1.2); sp.shadow.camera.far = ceilY + 1.2;
    g.add(sp, sp.target);
  }
  g.add(S.buildCeilingPanel(ceilY));
}
function pmrem(renderer, envScene) {
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(envScene, 0.02).texture; pm.dispose(); return t;
}
function gradientSky(radius, stops, segs = 32) {
  const geo = new THREE.SphereGeometry(radius, segs, 16);
  const col = [], pos = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / radius; // -1..1
    let k = 0; while (k < stops.length - 2 && h > stops[k + 1][0]) k++;
    const [h0, c0] = stops[k], [h1, c1] = stops[k + 1];
    const t = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)));
    c.set(c0).lerp(new THREE.Color(c1), t); col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
}

// ---------------------------------------------------------------------
//  İnsan figürü (stilize) ve pozları
// ---------------------------------------------------------------------
const SKIN = ['#e3b69a', '#c99171', '#8d5a3b', '#f2c9ab', '#a86f4e', '#6b4330'];
const SHIRT = ['#2b4c7e', '#8a2d2d', '#2e6b4a', '#d8d2c4', '#30333a', '#8a5a2b', '#5b3d7a', '#c4a03c', '#1f7a8a', '#b8b8b8'];
const PANTS = ['#1f2329', '#2f3a4f', '#3b342c', '#17181b', '#56606b', '#3c4a3a'];
const HAIR = ['#1a1410', '#3a2716', '#6b4a2a', '#2a2a2a', '#9a8a70', '#c9a86a'];
function buildPerson(r, cueTpl) {
  const g = new THREE.Group();
  const skin = std(pick(r, SKIN), { roughness: 0.6 }), shirt = std(pick(r, SHIRT)), pants = std(pick(r, PANTS)),
    hair = std(pick(r, HAIR)), shoe = std('#151515', { roughness: 0.5 });
  const scale = 0.94 + r() * 0.12;
  g.scale.setScalar(scale);
  const legs = [];
  for (const z of [-0.1, 0.1]) {
    const hip = new THREE.Group(); hip.position.set(0, 0.88, z); g.add(hip);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.055, 0.86, 10), pants); leg.position.y = -0.43; hip.add(leg);
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.07, 0.1), shoe); sh.position.set(0.05, -0.85, 0); hip.add(sh);
    legs.push(hip);
  }
  const waist = new THREE.Group(); waist.position.y = 0.9; g.add(waist);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 4, 10), shirt);
  torso.scale.set(0.85, 1, 1.25); torso.position.y = 0.32; waist.add(torso);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 8), skin); neck.position.y = 0.63; waist.add(neck);
  const head = new THREE.Group(); head.position.y = 0.76; waist.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), skin));
  const hr = new THREE.Mesh(new THREE.SphereGeometry(0.104, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  hr.position.set(-0.012, 0.012, 0); hr.rotation.z = 0.25; head.add(hr);
  const arms = [];
  for (const z of [-0.23, 0.23]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.55, z); waist.add(sh);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.6, 8), shirt); up.position.y = -0.3; sh.add(up);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), skin); hand.position.y = -0.62; sh.add(hand);
    arms.push(sh);
  }
  let cue = null;
  if (cueTpl) { cue = cueTpl.clone(); cue.position.set(0.12, 0.02, 0.3); g.add(cue); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { g, legs, waist, head, arms, cue, scale, phase: r() * 10 };
}
// mode: stand | walk | aim | drink
function posePerson(p, mode, t, stroke = 0) {
  const s = Math.sin(t * 7 + p.phase);
  const idle = Math.sin(t * 1.3 + p.phase) * 0.03;
  p.legs[0].rotation.z = p.legs[1].rotation.z = 0;
  p.arms[0].rotation.set(0, 0, 0); p.arms[1].rotation.set(0, 0, 0);
  p.waist.rotation.set(0, 0, idle); p.head.rotation.set(0, 0, 0);
  if (p.cue) p.cue.visible = mode !== 'aim';
  if (mode === 'walk') {
    p.legs[0].rotation.z = s * 0.45; p.legs[1].rotation.z = -s * 0.45;
    p.arms[0].rotation.z = -s * 0.35; p.arms[1].rotation.z = s * 0.2;
  } else if (mode === 'aim') {
    p.waist.rotation.z = -1.12;
    p.head.rotation.z = 0.9;
    p.legs[0].rotation.z = 0.18; p.legs[1].rotation.z = -0.12;
    p.arms[0].rotation.z = 1.68; p.arms[0].rotation.x = 0.25;   // köprü eli öne
    p.arms[1].rotation.z = 1.1 + stroke * 0.35;                  // vuruş kolu
  } else if (mode === 'drink') {
    const k = Math.max(0, Math.sin(t * 0.5 + p.phase));
    p.arms[1].rotation.z = 1.9 * k; p.arms[1].rotation.x = -0.4 * k;
    p.head.rotation.z = 0.25 * k;
  } else {
    p.arms[1].rotation.z = 0.12; p.arms[1].rotation.x = 0.15;
    p.head.rotation.y = Math.sin(t * 0.4 + p.phase) * 0.5;
  }
  if (p.cue && mode !== 'aim') { p.cue.rotation.set(0, 0, 0.06); p.cue.position.set(0.14, 0.02, 0.3); }
}

// ---------------------------------------------------------------------
//  Arka plan masası: isteğe bağlı olarak NPC'ler gerçek fizikle oynar
// ---------------------------------------------------------------------
const TABLE = P.buildTable();
class BgTable {
  constructor(env, ctx, x, z, ry, opts = {}) {
    this.env = env; this.x = x; this.z = z; this.ry = ry;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; env.group.add(g); this.g = g;
    g.add(ctx.tableMesh.clone());
    if (opts.ceilY) { const cp = S.buildCeilingPanel(opts.ceilY); g.add(cp);
      const sp = new THREE.SpotLight(0xfff3e6, opts.spot || 14, 0, 0.62, 0.6, 2); sp.position.set(0, opts.ceilY - 0.03, 0);
      sp.target.position.set(0, 0, 0); g.add(sp, sp.target); }
    this.r = rng(opts.seed || 7);
    this.mats = ctx.ballMats; this.geo = ctx.ballGeo;
    this.meshes = [];
    this.rack();
    this.npcs = [];
    this.play = !!opts.npcs;
    if (this.play) {
      for (let i = 0; i < opts.npcs; i++) {
        const p = buildPerson(this.r, env.cueTpl); env.group.add(p.g); this.npcs.push(p);
        const [wx, wz] = this.toWorld(...this.idleSpot(i));
        p.g.position.set(wx, FY, wz); p.target = null; p.mode = 'stand';
      }
      this.cue = env.cueTpl.clone(); this.cue.visible = false; g.add(this.cue);
      this.turn = 0; this.phase = 'idle'; this.timer = 1 + this.r() * 5;
    }
  }
  rack() {
    for (const m of this.meshes) this.g.remove(m);
    this.meshes = [];
    const r = this.r, balls = [];
    const ids = [0, 8]; while (ids.length < 7 + Math.floor(r() * 5)) { const id = 1 + Math.floor(r() * 15); if (!ids.includes(id)) ids.push(id); }
    for (let id = 0; id < 16; id++) { const b = P.makeBall(id, 0, 0); b.on = false; balls[id] = b; }
    for (const id of ids) {
      for (let k = 0; k < 60; k++) {
        const x = (r() - 0.5) * (P.L - 0.2), y = (r() - 0.5) * (P.W - 0.2);
        if (P.validPlacement(balls, x, y, id)) { Object.assign(balls[id], { x, y, on: true }); break; }
      }
      balls[id].q = [r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5]; const n = Math.hypot(...balls[id].q); balls[id].q = balls[id].q.map(v => v / n);
    }
    this.balls = balls;
    for (let id = 0; id < 16; id++) {
      const m = new THREE.Mesh(this.geo, this.mats[id]); m.castShadow = true; this.g.add(m); this.meshes[id] = m;
    }
    this.sync();
  }
  sync() {
    for (let id = 0; id < 16; id++) {
      const b = this.balls[id], m = this.meshes[id];
      m.visible = b.on; if (b.on) { m.position.set(b.x, R, -b.y); m.quaternion.set(...b.q); }
    }
  }
  toWorld(lx, ly) { // masa koordinatı (x,y) -> dünya (x,z)
    const c = Math.cos(this.ry), s = Math.sin(this.ry);
    const X = lx, Z = -ly;
    return [this.x + X * c + Z * s, this.z - X * s + Z * c];
  }
  idleSpot(i) { return [(i % 2 ? 1 : -1) * (S.OX + 0.55), (i < 2 ? -1 : 1) * 0.35 + (this.r() - 0.5) * 0.3]; }
  planShot() {
    const r = this.r, B = this.balls, c = B[0];
    const targets = B.filter(b => b.on && b.id !== 0);
    let phi = r() * Math.PI * 2, V = 1.5 + r() * 2.5;
    if (targets.length) {
      const t = pick(r, targets), p = pick(r, TABLE.pockets);
      const ux = p.ax - t.x, uy = p.ay - t.y, d = Math.hypot(ux, uy) || 1;
      const gx = t.x - ux / d * 2 * R, gy = t.y - uy / d * 2 * R;
      phi = Math.atan2(gy - c.y, gx - c.x) + (r() - 0.5) * 0.05;
      V = Math.min(5, 1.2 + (Math.hypot(gx - c.x, gy - c.y) + d) * 0.9 + r());
    }
    return { phi, V, a: (r() - 0.5) * 0.3, b: (r() - 0.5) * 0.5, theta: 0.08 };
  }
  shooterSpot(phi) {
    const c = this.balls[0], bx = -Math.cos(phi), by = -Math.sin(phi);
    let s = 0.95;
    for (; s < 3; s += 0.05) { const x = c.x + bx * s, y = c.y + by * s; if (Math.abs(x) > S.OX + 0.25 || Math.abs(y) > S.OZ + 0.25) break; }
    return [c.x + bx * s, c.y + by * s];
  }
  placeCue(shot, pull) {
    const c = this.balls[0], ct = Math.cos(shot.theta), st = Math.sin(shot.theta);
    const D = [Math.cos(shot.phi) * ct, Math.sin(shot.phi) * ct, -st];
    const off = R + 0.004 + pull;
    this.cue.position.set(c.x - D[0] * off, R - D[2] * off, -(c.y - D[1] * off));
    this.cue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-D[0], -D[2], D[1]));
  }
  walkTo(p, lx, ly) { const [wx, wz] = this.toWorld(lx, ly); p.target = [wx, wz]; }
  update(dt, t, camPos) {
    if (!this.play) return;
    // NPC yürüyüşü
    for (const p of this.npcs) {
      let mode = p.mode;
      if (p.target) {
        const dx = p.target[0] - p.g.position.x, dz = p.target[1] - p.g.position.z, d = Math.hypot(dx, dz);
        if (d < 0.03) { p.target = null; mode = p.mode === 'walk' ? 'stand' : p.mode; }
        else { const k = Math.min(d, 1.1 * dt); p.g.position.x += dx / d * k; p.g.position.z += dz / d * k; p.g.rotation.y = Math.atan2(-dz, dx); mode = 'walk'; }
      }
      p.curMode = mode;
    }
    const sh = this.npcs[this.turn % this.npcs.length];
    if (this.phase === 'idle') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.shot = this.planShot();
        this.walkTo(sh, ...this.shooterSpot(this.shot.phi));
        this.phase = 'walk';
      }
    } else if (this.phase === 'walk') {
      if (!sh.target) {
        // topa doğru dön, eğil
        const c = this.balls[0]; const [wx, wz] = this.toWorld(c.x, c.y);
        sh.g.rotation.y = Math.atan2(-(wz - sh.g.position.z), wx - sh.g.position.x);
        this.phase = 'aim'; this.timer = 1.6 + this.r() * 1.2; this.cue.visible = true;
      }
    } else if (this.phase === 'aim') {
      this.timer -= dt;
      const k = Math.sin(t * 5) * 0.5 + 0.5;
      this.placeCue(this.shot, 0.03 + k * 0.12); sh.curMode = 'aim'; sh.stroke = k;
      if (this.timer <= 0) { this.phase = 'stroke'; this.timer = 0.12; }
    } else if (this.phase === 'stroke') {
      this.timer -= dt; sh.curMode = 'aim'; sh.stroke = -0.5;
      this.placeCue(this.shot, Math.max(0, this.timer) * 1.2);
      if (this.timer <= 0) {
        this.res = P.simulate(this.balls, TABLE, this.shot, { record: true, maxTime: 14 });
        this.rt = 0; this.ev = 0; this.phase = 'roll';
        this.sound('cue', this.res.events[0] ? this.res.events[0].v : 1, camPos);
      }
    } else if (this.phase === 'roll') {
      this.rt += dt; sh.curMode = this.rt < 0.6 ? 'aim' : sh.curMode;
      if (this.rt > 0.6) this.cue.visible = false;
      const fr = this.res.frames, ST = P.FRAME_STRIDE;
      const A = fr[Math.min(fr.length - 1, Math.floor(this.rt * this.res.fps))];
      for (let id = 0; id < 16; id++) {
        const o = id * ST, m = this.meshes[id];
        m.visible = A[o + 7] > 0.5;
        if (m.visible) { m.position.set(A[o], A[o + 2], -A[o + 1]); m.quaternion.set(A[o + 3], A[o + 4], A[o + 5], A[o + 6]); }
      }
      const ev = this.res.events;
      while (this.ev < ev.length && ev[this.ev].t <= this.rt) {
        const e = ev[this.ev++];
        const ty = e.type === 'drop' ? 'pocket' : e.type === 'liner' ? 'cushion' : e.type;
        if (ty === 'ball' || ty === 'cushion' || ty === 'pocket') this.sound(ty, e.v, camPos);
      }
      if (this.rt > this.res.duration + 0.3) {
        this.balls = this.res.balls;
        if (!this.balls[0].on) { const b = this.balls[0]; Object.assign(b, { on: true, x: P.HEAD_X, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 });
          if (!P.validPlacement(this.balls, b.x, b.y, 0)) b.x -= 0.2; }
        if (this.balls.filter(b => b.on).length <= 3) this.rack(); else this.sync();
        // sıra diğer oyuncuya; atıcı kenara çekilir
        this.walkTo(sh, ...this.idleSpot(this.turn % this.npcs.length));
        this.turn++; this.phase = 'idle'; this.timer = 1.5 + this.r() * 3;
      }
    }
    for (const p of this.npcs) posePerson(p, p.curMode || 'stand', t, p.stroke || 0);
  }
  sound(type, v, camPos) {
    if (!camPos) return;
    const d = Math.hypot(camPos.x - this.x, camPos.z - this.z);
    const gain = Math.min(0.6, 1.2 / Math.max(1, d * d * 0.35));
    if (gain > 0.02) sfx(type, v, 0, gain);
  }
}

// ---------------------------------------------------------------------
export function buildEnv(key, ctx) {
  const env = { key, group: new THREE.Group(), updaters: [], bgTables: [], exposure: 1, far: 60, ambience: 'room' };
  env.cueTpl = S.buildCue();
  const builders = { modern: buildModern, villa: buildVilla, hall: buildHall, sky: buildSky };
  (builders[key] || buildModern)(env, ctx);
  env.update = (dt, t, camPos) => { for (const f of env.updaters) f(dt, t, camPos); for (const b of env.bgTables) b.update(dt, t, camPos); };
  env.dispose = () => {
    env.group.traverse(o => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) if (!m.userData.shared) { for (const k of ['map', 'emissiveMap', 'alphaMap']) if (m[k] && !m[k].userData.shared) m[k].dispose(); m.dispose(); }
    });
    if (env.envMap) env.envMap.dispose();
  };
  return env;
}

// ---------------------------------------------------------------------
//  1) Modern salon (mevcut)
// ---------------------------------------------------------------------
function buildModern(env, ctx) {
  const g = env.group;
  S.buildRoom(g, TABLE);
  g.add(new THREE.HemisphereLight(0xc8ccd4, 0x1a1816, 0.5));
  mainLights(g, S.CEIL_Y, 13);
  for (const [x, z, seed] of [[-3.7, -2.75, 1], [3.7, -2.75, 2]]) {
    const t = new BgTable(env, ctx, x, z, 0, { seed, ceilY: S.CEIL_Y, spot: 18 });
    env.bgTables.push(t);
  }
  env.envMap = S.buildEnvironment(ctx.renderer);
  env.background = new THREE.Color(0x0b0908);
  env.fog = new THREE.Fog(0x0b0908, 7, 17);
  env.exposure = 1.0; env.ambience = 'room';
}

// ---------------------------------------------------------------------
//  2) Villa oyun odası: cam duvarın dışında havuz, teras, palmiyeler, deniz
// ---------------------------------------------------------------------
function buildVilla(env, ctx) {
  const g = env.group, r = rng(101);
  const CEIL = FY + 3.5, X0 = -6.5, X1 = 6.5, ZG = -4.6, Z1 = 5.0;
  // zemin (açık meşe parke) ve tavan
  const pk = TX.plankTexture([206, 172, 128]); pk.repeat.set(5, 5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - ZG), new THREE.MeshPhysicalMaterial({ map: pk, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.4 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, (Z1 + ZG) / 2); floor.receiveShadow = true; g.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - ZG), std('#f1eee8', { roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CEIL, (Z1 + ZG) / 2); g.add(ceil);
  // duvarlar (beyaz sıva)
  const plaster = TX.concreteTexture(12, 225, false); plaster.repeat.set(3, 1);
  const wallM = new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 });
  const H = CEIL - FY;
  for (const [x, z, ry, w] of [[X0, (Z1 + ZG) / 2, Math.PI / 2, Z1 - ZG], [X1, (Z1 + ZG) / 2, -Math.PI / 2, Z1 - ZG], [0, Z1, Math.PI, X1 - X0]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallM); m.position.set(x, FY + H / 2, z); m.rotation.y = ry; m.receiveShadow = true; g.add(m);
  }
  // cam duvar: ince siyah alüminyum kayıtlar + çok hafif yansıyan cam
  const alu = std('#15161a', { roughness: 0.4, metalness: 0.6 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfefff, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0, depthWrite: false });
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, H), glass); gl.position.set(0, FY + H / 2, ZG); g.add(gl);
  for (let x = X0; x <= X1 + 1e-6; x += (X1 - X0) / 6) { const m = box(g, 0.06, H, 0.08, alu, x, FY + H / 2, ZG); m.castShadow = true; }
  box(g, X1 - X0, 0.08, 0.1, alu, 0, CEIL - 0.04, ZG); box(g, X1 - X0, 0.05, 0.12, alu, 0, FY + 0.025, ZG);
  // dışarısı: teras, havuz, şezlonglar, şemsiye, palmiyeler, çit, deniz
  const deckT = TX.plankTexture([168, 128, 96], 29); deckT.repeat.set(10, 4);
  const deckM = new THREE.MeshStandardMaterial({ map: deckT, roughness: 0.75 });
  const PX0 = -5, PX1 = 5, PZ0 = -11.5, PZ1 = -7.4, DY = FY - 0.03;
  const deck = (x0, x1, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.06, z1 - z0), deckM); m.position.set((x0 + x1) / 2, DY, (z0 + z1) / 2); m.receiveShadow = true; g.add(m); };
  deck(-22, 22, PZ1, ZG); deck(-22, 22, -18, PZ0); deck(-22, PX0, PZ0, PZ1); deck(PX1, 22, PZ0, PZ1);
  const stone = std('#ece6da', { roughness: 0.7 });
  box(g, PX1 - PX0 + 0.6, 0.08, 0.3, stone, 0, DY + 0.04, PZ1 + 0.15); box(g, PX1 - PX0 + 0.6, 0.08, 0.3, stone, 0, DY + 0.04, PZ0 - 0.15);
  box(g, 0.3, 0.08, PZ1 - PZ0, stone, PX0 - 0.15, DY + 0.04, (PZ0 + PZ1) / 2); box(g, 0.3, 0.08, PZ1 - PZ0, stone, PX1 + 0.15, DY + 0.04, (PZ0 + PZ1) / 2);
  const tile = std('#7fd0e6', { roughness: 0.4 });
  const depth = 1.4;
  box(g, PX1 - PX0, 0.05, PZ1 - PZ0, tile, 0, DY - depth, (PZ0 + PZ1) / 2);
  for (const [w, d, x, z] of [[PX1 - PX0, 0.05, 0, PZ1], [PX1 - PX0, 0.05, 0, PZ0], [0.05, PZ1 - PZ0, PX0, (PZ0 + PZ1) / 2], [0.05, PZ1 - PZ0, PX1, (PZ0 + PZ1) / 2]]) box(g, w, depth, d, tile, x, DY - depth / 2, z);
  const wt = TX.waterTexture(); wt.repeat.set(3, 1.4);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(PX1 - PX0, PZ1 - PZ0), new THREE.MeshPhysicalMaterial({ color: 0x5fd3ee, map: wt, transparent: true, opacity: 0.82, roughness: 0.05, clearcoat: 1, emissive: 0x0a4a5a, emissiveIntensity: 0.5 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, DY - 0.12, (PZ0 + PZ1) / 2); g.add(water);
  env.updaters.push((dt, t) => { wt.offset.set(t * 0.02, Math.sin(t * 0.3) * 0.03); });
  const white = std('#f4f2ec', { roughness: 0.6 });
  for (const x of [-3.2, -1.2, 1.8]) {
    const l = new THREE.Group(); l.position.set(x, DY + 0.03, PZ1 + 1.6); g.add(l);
    box(l, 0.7, 0.12, 1.4, white, 0, 0.32, 0.2); const back = box(l, 0.7, 0.08, 0.7, white, 0, 0.55, -0.62); back.rotation.x = 0.9;
    for (const [dx, dz] of [[-0.3, 0.8], [0.3, 0.8], [-0.3, -0.4], [0.3, -0.4]]) cyl(l, 0.025, 0.025, 0.28, alu, dx, 0.14, dz);
  }
  const um = new THREE.Group(); um.position.set(0.3, DY, PZ1 + 1.8); g.add(um);
  cyl(um, 0.03, 0.03, 2.3, alu, 0, 1.15, 0);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.5, 8, 1, true), std('#f0e4cc', { side: THREE.DoubleSide })); canopy.position.y = 2.3; um.add(canopy);
  const trunkM = std('#8a6a4a', { roughness: 0.9 }), leafM = std('#2f7a3a', { roughness: 0.8, side: THREE.DoubleSide });
  const palm = (x, z, h) => {
    const p = new THREE.Group(); p.position.set(x, DY, z); g.add(p);
    let px = 0, py = 0; const lean = (r() - 0.5) * 0.4;
    for (let i = 0; i < 6; i++) { const seg = cyl(p, 0.14 - i * 0.012, 0.16 - i * 0.012, h / 6, trunkM, px, py + h / 12, 0, 8); seg.rotation.z = -lean * i * 0.15; px += Math.sin(lean * i * 0.15) * h / 6; py += h / 6; }
    for (let k = 0; k < 9; k++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.42, 6, 1), leafM);
      const pos = leaf.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) { const u = pos.getX(i) + 1.2; pos.setY(i, pos.getY(i) * (1 - u / 2.6)); pos.setZ(i, -0.25 * u * u); }
      leaf.geometry.translate(1.2, 0, 0); leaf.geometry.computeVertexNormals();
      leaf.position.set(px, py, 0); leaf.rotation.order = 'YXZ'; leaf.rotation.set(-Math.PI / 2 + 0.25 + r() * 0.2, k / 9 * Math.PI * 2, 0); leaf.castShadow = true; p.add(leaf);
    }
  };
  for (const [x, z, h] of [[-8, -9, 6.5], [8.5, -10, 7.5], [-12, -15, 8], [11, -16, 6], [-6.5, -16.5, 7], [4, -17, 8.5], [15, -8, 7]]) palm(x, z, h);
  const hedge = std('#2c5d2c', { roughness: 1 });
  box(g, 44, 1.1, 0.9, hedge, 0, DY + 0.55, -18.4);
  // deniz, ufuk tepeleri, gökyüzü ve güneş
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 2000), new THREE.MeshStandardMaterial({ color: 0x2a7fa8, roughness: 0.25, metalness: 0.1 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, FY - 18, -1020); g.add(sea);
  const hillM = new THREE.MeshStandardMaterial({ color: 0x6f8f9a, roughness: 1, fog: true });
  for (let i = 0; i < 9; i++) { const h = new THREE.Mesh(new THREE.ConeGeometry(120 + r() * 160, 60 + r() * 90, 8), hillM); h.position.set(-900 + i * 230 + r() * 80, FY - 18 + 20, -1500 - r() * 300); g.add(h); }
  g.add(gradientSky(2500, [[-1, '#9ec9e6'], [0, '#f4d7b0'], [0.08, '#b8d8ee'], [0.5, '#5e9fd6'], [1, '#2f6fb8']]));
  const sunDir = new THREE.Vector3(-0.35, 0.32, -1).normalize();
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.2, 4), fog: false }));
  sunDisc.position.copy(sunDir).multiplyScalar(2300); sunDisc.lookAt(0, 0, 0); g.add(sunDisc);
  // ışıklar: güneş (gölgeli), gökyüzü, iç tavan spotları
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.6);
  sun.position.copy(sunDir).multiplyScalar(20); sun.target.position.set(0, FY, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 60 });
  g.add(sun, sun.target);
  g.add(new THREE.HemisphereLight(0xcfe6ff, 0xb8a080, 1.0));
  mainLights(g, CEIL, 7, 0xfff6ea);
  // iç dekor: kanepe, halı, bitkiler, bar, tablo, isteka rafı
  const sofaM = std('#b9ad99', { roughness: 0.95 });
  const sofa = new THREE.Group(); sofa.position.set(0, FY, Z1 - 0.7); g.add(sofa);
  box(sofa, 3.2, 0.42, 0.95, sofaM, 0, 0.21, 0); box(sofa, 3.2, 0.5, 0.22, sofaM, 0, 0.62, 0.37); box(sofa, 0.22, 0.6, 0.95, sofaM, -1.6, 0.3, 0); box(sofa, 0.22, 0.6, 0.95, sofaM, 1.6, 0.3, 0);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.4), new THREE.MeshStandardMaterial({ map: TX.rugTexture(), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, FY + 0.004, Z1 - 2.1); rug.receiveShadow = true; g.add(rug);
  box(g, 1.2, 0.38, 0.6, std('#6b4a32', { roughness: 0.5 }), 0, FY + 0.19, Z1 - 2.0);
  const potM = std('#d8d0c2', { roughness: 0.7 }), plantM = std('#3f7f3a', { roughness: 0.9 });
  for (const [x, z] of [[X0 + 0.5, ZG + 0.6], [X1 - 0.5, ZG + 0.6], [X0 + 0.5, Z1 - 0.5], [X1 - 0.5, Z1 - 0.5]]) {
    cyl(g, 0.24, 0.18, 0.5, potM, x, FY + 0.25, z);
    for (let k = 0; k < 5; k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.25 + r() * 0.15, 10, 8), plantM); f.position.set(x + (r() - 0.5) * 0.3, FY + 0.8 + r() * 0.7, z + (r() - 0.5) * 0.3); f.castShadow = true; g.add(f); }
  }
  const bar = new THREE.Group(); bar.position.set(X1 - 0.45, FY, 1.2); g.add(bar);
  box(bar, 0.6, 1.05, 2.6, std('#2c2a28', { roughness: 0.4 }), 0, 0.525, 0); box(bar, 0.7, 0.05, 2.7, std('#efe9df', { roughness: 0.3 }), 0, 1.07, 0);
  const shelf = box(g, 0.05, 1.0, 2.0, std('#000', { emissive: 0xffd8a0, emissiveIntensity: 0.9 }), X1 - 0.03, FY + 1.75, 1.2);
  for (let k = 0; k < 10; k++) cyl(g, 0.035, 0.035, 0.28, std(pick(r, ['#3a6b2a', '#7a2a20', '#c9a24a', '#2a4a7a']), { roughness: 0.2, transparent: true, opacity: 0.85 }), X1 - 0.12, FY + 1.42, 0.35 + k * 0.18);
  for (const z of [0.4, 1.2, 2.0]) { cyl(g, 0.2, 0.2, 0.06, alu, X1 - 1.15, FY + 0.75, z); cyl(g, 0.025, 0.025, 0.72, alu, X1 - 1.15, FY + 0.36, z); }
  const art = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2), new THREE.MeshStandardMaterial({ map: TX.pictureTexture(9), roughness: 0.6 }));
  art.position.set(X0 + 0.02, FY + 1.8, 0.5); art.rotation.y = Math.PI / 2; g.add(art);
  const rack = new THREE.Group(); rack.position.set(X0 + 0.05, FY, -2.2); rack.rotation.y = Math.PI / 2; g.add(rack);
  box(rack, 1.0, 0.04, 0.06, alu, 0, 0.3, 0); box(rack, 1.0, 0.04, 0.06, alu, 0, 1.55, 0);
  for (let i = 0; i < 6; i++) { const c = env.cueTpl.clone(); c.rotation.z = Math.PI; c.position.set(-0.4 + i * 0.16, 1.62, 0.06); rack.add(c); }
  env.envMap = (() => {
    const e = new THREE.Scene();
    e.add(gradientSky(10, [[-1, '#c9a87e'], [-0.05, '#e8d8c0'], [0.1, '#cfe2f2'], [1, '#6fa6dc']]));
    const sd = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(30, 26, 20) }));
    sd.position.copy(sunDir).multiplyScalar(8); sd.lookAt(0, 0, 0); e.add(sd);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.88, 0.85) }));
    wall.position.set(0, 1, 5); wall.rotation.y = Math.PI; e.add(wall);
    return pmrem(ctx.renderer, e);
  })();
  env.background = new THREE.Color(0x9ec9e6);
  env.fog = new THREE.Fog(0xcfe0ea, 120, 2600);
  env.exposure = 0.95; env.far = 4000; env.ambience = 'villa';
}

// ---------------------------------------------------------------------
//  3) Kalabalık salon: neon halı, atari makineleri, bar, NPC'ler masalarda oynuyor
// ---------------------------------------------------------------------
function buildHall(env, ctx) {
  const g = env.group, r = rng(202);
  const CEIL = FY + 3.6, X0 = -10, X1 = 10, Z0 = -9.2, Z1 = 7.6;
  const cp = TX.carpetTexture(); cp.repeat.set(16, 14);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), new THREE.MeshStandardMaterial({ map: cp, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, (Z0 + Z1) / 2); floor.receiveShadow = true; g.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), std('#0c0c10', { roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CEIL, (Z0 + Z1) / 2); g.add(ceil);
  const wallM = std('#1b1b22', { roughness: 0.9 });
  const H = CEIL - FY;
  const neonC = [0xff3b8d, 0x3bd5ff, 0xffb13b];
  for (const [x, z, ry, w, ci] of [[0, Z0, 0, X1 - X0, 0], [0, Z1, Math.PI, X1 - X0, 1], [X0, (Z0 + Z1) / 2, Math.PI / 2, Z1 - Z0, 1], [X1, (Z0 + Z1) / 2, -Math.PI / 2, Z1 - Z0, 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallM); m.position.set(x, FY + H / 2, z); m.rotation.y = ry; g.add(m);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: 0, emissive: neonC[ci], emissiveIntensity: 3 }));
    strip.position.set(x, FY + 2.6, z); strip.rotation.y = ry; strip.translateZ(0.02); g.add(strip);
    const pl = new THREE.PointLight(neonC[ci], 2.2, 9, 2); pl.position.set(x, FY + 2.5, z); pl.rotation.y = ry; pl.translateZ(0.6); g.add(pl);
  }
  g.add(new THREE.HemisphereLight(0x8a8fb0, 0x20141c, 0.55));
  mainLights(g, CEIL, 16);
  // diğer masalar ve oyuncular
  const spots = [[-4.6, -3.3, 2], [4.6, -3.3, 2], [-4.6, 3.6, 2], [4.6, 3.6, 2], [0, -6.6, 2]];
  spots.forEach(([x, z, n], i) => env.bgTables.push(new BgTable(env, ctx, x, z, 0, { seed: 300 + i * 17, npcs: n, ceilY: CEIL, spot: 16 })));
  // atari makineleri (sol duvar)
  for (let i = 0; i < 6; i++) {
    const z = -6.5 + i * 1.1, cab = new THREE.Group(); cab.position.set(X0 + 0.45, FY, z); cab.rotation.y = Math.PI / 2; g.add(cab);
    const body = std(pick(r, ['#1d2a6b', '#5a1a5e', '#1a5a3a', '#6b1d1d', '#202020']), { roughness: 0.5 });
    box(cab, 0.75, 1.75, 0.7, body, 0, 0.875, 0);
    const scrT = TX.arcadeTexture(i + 3);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.45), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: scrT, emissiveIntensity: 1.4 }));
    scr.position.set(0, 1.3, 0.36); scr.rotation.x = -0.15; cab.add(scr);
    const mq = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.16), new THREE.MeshStandardMaterial({ color: 0, emissive: neonC[i % 3], emissiveIntensity: 2 }));
    mq.position.set(0, 1.66, 0.36); cab.add(mq);
    box(cab, 0.7, 0.08, 0.3, std('#111'), 0, 0.98, 0.45);
    env.updaters.push((dt, t) => { if (Math.floor(t * 4 + i) % 2 === 0) scrT.offset.x = Math.floor(t * 3) * 0.25; });
  }
  // dart tahtası (arka duvar)
  const dart = new THREE.Mesh(new THREE.CircleGeometry(0.23, 40), new THREE.MeshStandardMaterial({ map: TX.dartTexture(), roughness: 0.7 }));
  dart.position.set(-3, FY + 1.73, Z0 + 0.03); g.add(dart);
  // bar (sağ duvar) ve bardaki insanlar
  const bar = new THREE.Group(); bar.position.set(X1 - 1.4, FY, 0.5); g.add(bar);
  box(bar, 0.7, 1.08, 5.5, std('#2a1a12', { roughness: 0.5 }), 0, 0.54, 0); box(bar, 0.85, 0.06, 5.6, std('#c9a24a', { roughness: 0.3, metalness: 0.8 }), 0, 1.1, 0);
  box(g, 0.06, 1.4, 5.0, std('#000', { emissive: 0x8a5524, emissiveIntensity: 0.6 }), X1 - 0.04, FY + 1.9, 0.5);
  for (let k = 0; k < 18; k++) cyl(g, 0.035, 0.035, 0.3, std(pick(r, ['#3a6b2a', '#7a2a20', '#c9a24a', '#2a4a7a', '#ddd']), { roughness: 0.2 }), X1 - 0.14, FY + 1.62 + (k % 2) * 0.45, -1.6 + (k >> 1) * 0.45);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), new THREE.MeshBasicMaterial({ map: TX.neonTexture('BAR', '#ff4f9a'), transparent: true, depthWrite: false }));
  sign.position.set(X1 - 0.05, FY + 2.95, 0.5); sign.rotation.y = -Math.PI / 2; g.add(sign);
  const people = [];
  for (let k = 0; k < 4; k++) {
    const p = buildPerson(r, null); p.g.position.set(X1 - 2.15, FY, -1.4 + k * 1.2); p.g.rotation.y = 0; g.add(p.g); people.push([p, 'drink']);
  }
  const bt = buildPerson(r, null); bt.g.position.set(X1 - 0.75, FY, 0.2); bt.g.rotation.y = Math.PI; g.add(bt.g); people.push([bt, 'stand']);
  for (const [x, z, ry] of [[-8.4, 5.8, -0.6], [-7.6, 6.4, 2.4], [7.6, -7.8, 2.0]]) { const p = buildPerson(r, env.cueTpl); p.g.position.set(x, FY, z); p.g.rotation.y = ry; g.add(p.g); people.push([p, 'stand']); }
  env.updaters.push((dt, t) => { for (const [p, m] of people) posePerson(p, m, t); });
  env.envMap = (() => {
    const e = new THREE.Scene();
    e.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.MeshBasicMaterial({ color: 0x14141c, side: THREE.BackSide })));
    for (const [x, z] of [[0, 0], [-4.6, -3.3], [4.6, -3.3], [-4.6, 3.6], [4.6, 3.6]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.8, 5.4) })); p.rotation.x = Math.PI / 2; p.position.set(x, 2.6, z); e.add(p); }
    neonC.forEach((c, i) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(14, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3) })); p.position.set(0, 1.8, i === 0 ? -9 : 7.5); if (i === 2) { p.position.set(9.9, 1.8, 0); p.rotation.y = -Math.PI / 2; } else if (i === 1) p.rotation.y = Math.PI; e.add(p); });
    return pmrem(ctx.renderer, e);
  })();
  env.background = new THREE.Color(0x07070b);
  env.fog = new THREE.Fog(0x07070b, 12, 26);
  env.exposure = 1.05; env.ambience = 'crowd';
}

// ---------------------------------------------------------------------
//  4) Gökdelen katı (gece): iki yanı cam, aşağıda şehir ışıkları ve trafik
// ---------------------------------------------------------------------
function buildSky(env, ctx) {
  const g = env.group, r = rng(404);
  const CEIL = FY + 3.4, X0 = -7, X1 = 7, Z0 = -4.6, Z1 = 5.2;
  const H = CEIL - FY, CITY = FY - 185;
  const mt = TX.marbleTexture(); mt.repeat.set(4, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), new THREE.MeshPhysicalMaterial({ map: mt, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, (Z0 + Z1) / 2); floor.receiveShadow = true; g.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), std('#121214', { roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CEIL, (Z0 + Z1) / 2); g.add(ceil);
  const panel = TX.woodTexture(61, [58, 36, 24]); panel.repeat.set(4, 1);
  const wallM = new THREE.MeshStandardMaterial({ map: panel, roughness: 0.55 });
  for (const [x, z, ry, w] of [[X0, (Z0 + Z1) / 2, Math.PI / 2, Z1 - Z0], [0, Z1, Math.PI, X1 - X0]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallM); m.position.set(x, FY + H / 2, z); m.rotation.y = ry; g.add(m);
  }
  // cam duvarlar (ön ve sağ) — köşede bina kolonu
  const alu = std('#0f1013', { roughness: 0.35, metalness: 0.7 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.07, roughness: 0.03, depthWrite: false });
  const gA = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, H), glass); gA.position.set(0, FY + H / 2, Z0); g.add(gA);
  const gB = new THREE.Mesh(new THREE.PlaneGeometry(Z1 - Z0, H), glass); gB.position.set(X1, FY + H / 2, (Z0 + Z1) / 2); gB.rotation.y = -Math.PI / 2; g.add(gB);
  for (let x = X0; x <= X1 + 1e-6; x += (X1 - X0) / 7) box(g, 0.05, H, 0.07, alu, x, FY + H / 2, Z0);
  for (let z = Z0; z <= Z1 + 1e-6; z += (Z1 - Z0) / 5) box(g, 0.07, H, 0.05, alu, X1, FY + H / 2, z);
  box(g, 0.5, H, 0.5, std('#1a1a1d', { roughness: 0.6 }), X1 - 0.2, FY + H / 2, Z0 + 0.2);
  for (const [w, d, x, z] of [[X1 - X0, 0.1, 0, Z0], [0.1, Z1 - Z0, X1, (Z0 + Z1) / 2]]) { box(g, w, 0.12, d, alu, x, FY + 0.06, z); box(g, w, 0.1, d, alu, x, CEIL - 0.05, z); }
  // şehir: zemin + yol ızgarası, binalar (instanced), trafik ışıkları, uçak ikaz lambaları
  const BLOCK = 30;
  const rt = TX.roadTexture(); rt.repeat.set(4000 / BLOCK, 4000 / BLOCK); rt.offset.set(0.5, 0.5);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: rt, emissiveIntensity: 0.9, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = CITY; g.add(ground);
  const winT = TX.cityWindowTexture();
  const bMat = new THREE.MeshStandardMaterial({ color: 0x0a0c12, emissive: 0xffffff, emissiveMap: winT, emissiveIntensity: 1.1, roughness: 0.6, metalness: 0.2 });
  const bGeo = new THREE.BoxGeometry(1, 1, 1); bGeo.translate(0, 0.5, 0);
  const list = [];
  for (let i = -38; i <= 38; i++) for (let j = -38; j <= 12; j++) {
    const cx = i * BLOCK, cz = j * BLOCK, dist = Math.hypot(cx, cz);
    if (dist < 70 || dist > 1150 || r() < 0.12) continue;
    const n = r() < 0.5 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      const w = 8 + r() * 12, d = 8 + r() * 12;
      let h = 10 + Math.pow(r(), 2.4) * 110;
      if (dist > 320 && r() < 0.006) h = 150 + r() * 110;   // uzakta birkaç gökdelen
      list.push([cx + (r() - 0.5) * (BLOCK - w - 6) * (n > 1 ? 1 : 0.4), cz + (r() - 0.5) * (BLOCK - d - 6) * (n > 1 ? 1 : 0.4), w, d, h]);
    }
  }
  const inst = new THREE.InstancedMesh(bGeo, bMat, list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  const tops = [];
  list.forEach(([x, z, w, d, h], i) => {
    m4.compose(new THREE.Vector3(x, CITY, z), q, new THREE.Vector3(w, h, d)); inst.setMatrixAt(i, m4);
    col.setHSL(0.6, 0.1, 0.4 + r() * 0.6); inst.setColorAt(i, col);
    if (h > 150) tops.push([x, CITY + h + 1, z]);
  });
  inst.frustumCulled = false; g.add(inst);
  // trafik: yollarda akan farlar (beyaz) ve stop lambaları (kırmızı)
  const mkCars = (n, color, size) => {
    const pos = new Float32Array(n * 3), data = [];
    for (let i = 0; i < n; i++) {
      const alongX = r() < 0.5, lane = (Math.floor(r() * 70) - 35) * BLOCK + BLOCK / 2 + (r() < 0.5 ? -2 : 2);
      data.push({ alongX, lane, s: (r() - 0.5) * 2200, v: (8 + r() * 10) * (r() < 0.5 ? 1 : -1) });
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pts.frustumCulled = false; g.add(pts);
    env.updaters.push(dt => {
      for (let i = 0; i < n; i++) {
        const c = data[i]; c.s += c.v * dt; if (c.s > 1100) c.s -= 2200; if (c.s < -1100) c.s += 2200;
        if (c.alongX) { pos[i * 3] = c.s; pos[i * 3 + 2] = c.lane; } else { pos[i * 3] = c.lane; pos[i * 3 + 2] = c.s; }
        pos[i * 3 + 1] = CITY + 0.8;
      }
      geo.attributes.position.needsUpdate = true;
    });
  };
  mkCars(900, 0xfff2d0, 1.5); mkCars(900, 0xff3020, 1.3);
  const tgeo = new THREE.BufferGeometry(); tgeo.setAttribute('position', new THREE.Float32BufferAttribute(tops.flat(), 3));
  const tmat = new THREE.PointsMaterial({ color: 0xff2a2a, size: 4, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const tp = new THREE.Points(tgeo, tmat); tp.frustumCulled = false; g.add(tp);
  env.updaters.push((dt, t) => { tmat.opacity = (Math.sin(t * 3) > 0.3) ? 1 : 0.1; });
  // gökyüzü, yıldızlar, ay
  g.add(gradientSky(2600, [[-1, '#120d1c'], [-0.05, '#3a2340'], [0.02, '#2a1c3c'], [0.25, '#0c1022'], [1, '#03050c']]));
  const sp = new Float32Array(1500 * 3);
  for (let i = 0; i < 1500; i++) { const a = r() * Math.PI * 2, e = 0.15 + r() * 1.35, R0 = 2400; sp.set([Math.cos(a) * Math.cos(e) * R0, Math.sin(e) * R0, Math.sin(a) * Math.cos(e) * R0], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  g.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(45, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.35, 2.2), fog: false }));
  moon.position.set(-900, 700, -1900); moon.lookAt(0, 0, 0); g.add(moon);
  // iç: lounge koltukları, bar, bitki; barmen
  const leather = std('#3a2418', { roughness: 0.5 });
  for (const [x, z, ry] of [[4.2, -3.2, 0.6], [5.6, -1.8, 1.9], [5.6, 2.8, 1.3]]) {
    const c = new THREE.Group(); c.position.set(x, FY, z); c.rotation.y = ry; g.add(c);
    box(c, 0.85, 0.4, 0.8, leather, 0, 0.2, 0); box(c, 0.85, 0.45, 0.16, leather, 0, 0.6, -0.34); box(c, 0.14, 0.3, 0.8, leather, -0.42, 0.5, 0); box(c, 0.14, 0.3, 0.8, leather, 0.42, 0.5, 0);
  }
  const bar = new THREE.Group(); bar.position.set(X0 + 0.9, FY, 1.6); g.add(bar);
  box(bar, 0.7, 1.08, 3.6, std('#151517', { roughness: 0.3 }), 0, 0.54, 0); box(bar, 0.82, 0.05, 3.7, std('#d9d2c4', { roughness: 0.15 }), 0, 1.1, 0);
  box(g, 0.05, 1.2, 3.2, std('#000', { emissive: 0xffc890, emissiveIntensity: 1.1 }), X0 + 0.03, FY + 1.8, 1.6);
  for (let k = 0; k < 14; k++) cyl(g, 0.035, 0.035, 0.3, std(pick(r, ['#3a6b2a', '#7a2a20', '#c9a24a', '#2a4a7a', '#ddd']), { roughness: 0.2 }), X0 + 0.13, FY + 1.48 + (k % 2) * 0.42, 0.3 + (k >> 1) * 0.4);
  const bt = buildPerson(r, null); bt.g.position.set(X0 + 0.25, FY, 1.4); g.add(bt.g);
  const guest = buildPerson(r, null); guest.g.position.set(X0 + 1.75, FY, 2.4); guest.g.rotation.y = Math.PI; g.add(guest.g);
  env.updaters.push((dt, t) => { posePerson(bt, 'stand', t); posePerson(guest, 'drink', t); });
  const potM = std('#1c1c1e', { roughness: 0.5 }), plantM = std('#2f6a34', { roughness: 0.9 });
  for (const [x, z] of [[X0 + 0.5, Z0 + 0.6], [X0 + 0.5, Z1 - 0.5], [X1 - 0.6, Z1 - 0.5]]) {
    cyl(g, 0.24, 0.2, 0.55, potM, x, FY + 0.28, z);
    for (let k = 0; k < 5; k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.25 + r() * 0.15, 10, 8), plantM); f.position.set(x + (r() - 0.5) * 0.3, FY + 0.9 + r() * 0.7, z + (r() - 0.5) * 0.3); g.add(f); }
  }
  for (const [x, z] of [[X0 + 0.4, -2.0], [-3, Z1 - 0.3], [3, Z1 - 0.3]]) { const pl = new THREE.PointLight(0xffb870, 1.4, 6, 2); pl.position.set(x, CEIL - 0.3, z); g.add(pl); }
  g.add(new THREE.HemisphereLight(0x5a6aa0, 0x2a1a20, 0.45));
  mainLights(g, CEIL, 12, 0xffeedd);
  env.envMap = (() => {
    const e = new THREE.Scene();
    e.add(gradientSky(10, [[-1, '#3a2a40'], [-0.1, '#5a3a50'], [0.05, '#1a1a30'], [1, '#05060c']]));
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.6, 5) })); p.rotation.x = Math.PI / 2; p.position.set(0, 2.6, 0); e.add(p);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.9, 0.6) })); b.position.set(-6.9, 1, 1.6); b.rotation.y = Math.PI / 2; e.add(b);
    return pmrem(ctx.renderer, e);
  })();
  env.background = new THREE.Color(0x05060c);
  env.fog = new THREE.Fog(0x1a1424, 300, 2600);
  env.exposure = 1.05; env.far = 4000; env.ambience = 'city';
}
