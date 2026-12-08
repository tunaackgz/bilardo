// 3B sahne: bilardo salonu, masa, toplar, isteka, nişan yardımları
import * as THREE from 'three';
import { R, HL, HW, CUSHION_W } from './physics.js';
import * as TX from './textures.js';

export const RAIL = 0.11;
export const OX = HL + CUSHION_W + RAIL, OZ = HW + CUSHION_W + RAIL;
export const FLOOR_Y = -0.79;
const CUSHION_H = 0.044, RAIL_TOP = 0.046;

// table (x,y) -> three (x, h, -y)
export const v3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

function shapeFrom(pts) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
  s.closePath();
  return s;
}
function flatExtrude(shape, depth, opts = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24, ...opts });
  g.rotateX(-Math.PI / 2);
  return g;
}

function notchesFor(table) {
  return table.pockets.map(p => p.type === 'corner'
    ? { x: p.hx, y: p.hy, rx: 0.075, ry: 0.075 }
    : { x: 0, y: p.sy * (HW + 0.03), rx: 0.066, ry: 0.096 });
}

function railInnerContour(table) {
  const ix = HL + CUSHION_W, iy = HW + CUSHION_W, notches = notchesFor(table);
  const pts = [];
  const corners = [[ix, -iy], [ix, iy], [-ix, iy], [-ix, -iy], [ix, -iy]];
  for (let k = 0; k < 4; k++) {
    const [x0, y0] = corners[k], [x1, y1] = corners[k + 1];
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.004);
    for (let i = 0; i < n; i++) {
      let x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
      for (const c of notches) {
        const dx = (x - c.x) / c.rx, dy = (y - c.y) / c.ry, d = Math.hypot(dx, dy);
        if (d < 1 && d > 1e-6) { x = c.x + (x - c.x) / d; y = c.y + (y - c.y) / d; }
      }
      pts.push([x, y]);
    }
  }
  // eş doğrusal noktaları at (üçgenleme için şart)
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    if (Math.abs((c[0] - p[0]) * (q[1] - c[1]) - (c[1] - p[1]) * (q[0] - c[0])) > 1e-9) out.push(c);
  }
  return out;
}

function roundedRect(hx, hy, r) {
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hy); s.lineTo(hx - r, -hy); s.quadraticCurveTo(hx, -hy, hx, -hy + r);
  s.lineTo(hx, hy - r); s.quadraticCurveTo(hx, hy, hx - r, hy); s.lineTo(-hx + r, hy);
  s.quadraticCurveTo(-hx, hy, -hx, hy - r); s.lineTo(-hx, -hy + r); s.quadraticCurveTo(-hx, -hy, -hx + r, -hy);
  return s;
}

// -------------------------------------------------------------------
export function buildTableMesh(table, opts = {}) {
  const grp = new THREE.Group();
  const clothCol = opts.cloth || '#145a39';

  // Çuha (cep delikleri alfa haritasıyla)
  const clothMap = TX.clothTexture(clothCol); clothMap.repeat.set(6, 3);
  const clothMat = new THREE.MeshStandardMaterial({ map: clothMap, roughness: 1, metalness: 0,
    alphaMap: TX.holeAlpha(OX, OZ, table.pockets), alphaTest: 0.5 });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(2 * OX, 2 * OZ), clothMat);
  bed.rotation.x = -Math.PI / 2; bed.receiveShadow = true;
  grp.add(bed);

  // Cep içleri
  const liner = new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 1, side: THREE.DoubleSide });
  for (const p of table.pockets) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(p.hr, p.hr * 0.92, 0.16, 32, 1, true), liner);
    cyl.position.copy(v3(p.hx, p.hy, -0.08)); grp.add(cyl);
    const bot = new THREE.Mesh(new THREE.CircleGeometry(p.hr, 32), liner);
    bot.rotation.x = -Math.PI / 2; bot.position.copy(v3(p.hx, p.hy, -0.16)); grp.add(bot);
  }

  // Bantlar
  const cushMap = TX.clothTexture(clothCol); cushMap.repeat.set(8, 8);
  const cushMat = new THREE.MeshStandardMaterial({ map: cushMap, roughness: 1 });
  for (const c of table.cushions) {
    const m = new THREE.Mesh(flatExtrude(shapeFrom([c.A, c.B, c.B2, c.A2]), CUSHION_H), cushMat);
    m.castShadow = false; m.receiveShadow = true; grp.add(m);
  }

  // Ahşap kasa
  const woodMap = TX.woodTexture(5, [92, 36, 20]); woodMap.repeat.set(1.2, 1.2);
  const woodMat = new THREE.MeshPhysicalMaterial({ map: woodMap, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.18 });
  const railShape = roundedRect(OX, OZ, 0.05);
  const inner = railInnerContour(table);
  const hole = new THREE.Path(); inner.forEach((p, i) => i ? hole.lineTo(p[0], p[1]) : hole.moveTo(p[0], p[1])); hole.closePath();
  railShape.holes.push(hole);
  const railGeo = new THREE.ExtrudeGeometry(railShape, { depth: RAIL_TOP, bevelEnabled: false, curveSegments: 16 });
  railGeo.rotateX(-Math.PI / 2);
  const rail = new THREE.Mesh(railGeo, woodMat); rail.castShadow = true; rail.receiveShadow = true;
  grp.add(rail);

  // Elmaslar (nişan işaretleri)
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0xf1ece0, roughness: 0.2, clearcoat: 1, iridescence: 0.6 });
  const dGeo = new THREE.CircleGeometry(0.0065, 4);
  const mid = CUSHION_W + RAIL / 2;
  const addD = (x, y) => { const d = new THREE.Mesh(dGeo, pearl); d.rotation.x = -Math.PI / 2; d.position.copy(v3(x, y, RAIL_TOP + 0.0007)); grp.add(d); };
  for (let k = 1; k < 8; k++) if (k !== 4) { const x = -HL + k * (2 * HL) / 8; addD(x, HW + mid); addD(x, -HW - mid); }
  for (let k = 1; k < 4; k++) { const y = -HW + k * (2 * HW) / 4; addD(HL + mid, y); addD(-HL - mid, y); }

  // Cep kapakları (deri)
  const leather = new THREE.MeshPhysicalMaterial({ color: 0x1a1210, roughness: 0.55, clearcoat: 0.4 });
  for (const p of table.pockets) {
    let ring;
    if (p.type === 'corner') {
      const ang = Math.atan2(p.uy, p.ux);
      ring = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.1, 32, 1, ang - 1.25, 2.5), leather);
      ring.position.copy(v3(p.hx, p.hy, RAIL_TOP + 0.0012));
    } else {
      ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.32, 32, 1, p.sy > 0 ? 0 : Math.PI, Math.PI), leather);
      ring.scale.set(0.066, 0.096, 1);
      ring.position.copy(v3(0, p.sy * (HW + 0.03), RAIL_TOP + 0.0012));
    }
    ring.rotation.x = -Math.PI / 2;
    grp.add(ring);
  }

  // Gövde ve ayaklar
  const bodyMap = TX.woodTexture(9, [60, 24, 14]); bodyMap.repeat.set(2, 1);
  const bodyMat = new THREE.MeshPhysicalMaterial({ map: bodyMap, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  // gövde: dış kenarda ince paneller + alt tabla (cep içleri görünür kalsın)
  for (const [w, d, x, z] of [[2 * OX - 0.02, 0.025, 0, OZ - 0.0225], [2 * OX - 0.02, 0.025, 0, -OZ + 0.0225],
                              [0.025, 2 * OZ - 0.02, OX - 0.0225, 0], [0.025, 2 * OZ - 0.02, -OX + 0.0225, 0]]) {
    const ap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), bodyMat);
    ap.position.set(x, -0.1, z); ap.castShadow = true; grp.add(ap);
  }
  const under = new THREE.Mesh(new THREE.BoxGeometry(2 * OX - 0.04, 0.02, 2 * OZ - 0.04), new THREE.MeshStandardMaterial({ color: 0x0b0908 }));
  under.position.y = -0.19; grp.add(under);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2 * OX - 0.2, 0.08, 2 * OZ - 0.2), bodyMat);
  skirt.position.y = -0.24; grp.add(skirt);
  const legGeo = new THREE.CylinderGeometry(0.075, 0.06, -FLOOR_Y - 0.2, 16);
  for (const lx of [-OX + 0.18, 0, OX - 0.18]) for (const lz of [-OZ + 0.16, OZ - 0.16]) {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(lx, (FLOOR_Y - 0.2) / 2, lz); leg.castShadow = true; grp.add(leg);
  }
  return grp;
}

// Asma lamba
export function buildLamp() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1c3a2b, roughness: 0.4, metalness: 0.6 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb48a3c, roughness: 0.3, metalness: 1 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.05, 0.1), metal);
  bar.position.y = 1.12; g.add(bar);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.87, 0.012, 0.112), brass);
  trim.position.y = 1.095; g.add(trim);
  const shadeOut = new THREE.MeshStandardMaterial({ color: 0x1f4a33, roughness: 0.35, metalness: 0.3, side: THREE.FrontSide });
  const shadeIn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 0.9, side: THREE.BackSide });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 6 });
  for (const x of [-0.75, 0, 0.75]) {
    const geo = new THREE.CylinderGeometry(0.05, 0.19, 0.17, 32, 1, true);
    const o = new THREE.Mesh(geo, shadeOut); o.position.set(x, 1.0, 0); g.add(o);
    const i = new THREE.Mesh(geo, shadeIn); i.position.copy(o.position); g.add(i);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.005, 8, 48), brass);
    rim.rotation.x = Math.PI / 2; rim.position.set(x, 0.915, 0); g.add(rim);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), bulbMat);
    bulb.position.set(x, 0.985, 0); g.add(bulb);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05), brass);
    rod.position.set(x, 1.09, 0); g.add(rod);
  }
  for (const x of [-0.8, 0.8]) {
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.3), brass);
    ch.position.set(x, 1.8, 0); g.add(ch);
  }
  return g;
}

// Isteka (uç = orijin, +Y boyunca dipçiğe uzanır)
export function buildCue() {
  const g = new THREE.Group();
  const seg = (y0, y1, r0, r1, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 24, 1), mat);
    m.position.y = (y0 + y1) / 2; m.castShadow = true; g.add(m);
  };
  const tip = new THREE.MeshStandardMaterial({ color: 0x2f5fb4, roughness: 0.9 });
  const ferrule = new THREE.MeshPhysicalMaterial({ color: 0xf4f0e6, roughness: 0.3, clearcoat: 1 });
  const shaftMap = TX.woodTexture(21, [214, 180, 130]); shaftMap.repeat.set(0.3, 4); shaftMap.rotation = Math.PI / 2;
  const shaft = new THREE.MeshPhysicalMaterial({ map: shaftMap, roughness: 0.35, clearcoat: 0.7 });
  const joint = new THREE.MeshStandardMaterial({ color: 0xc9c9c9, roughness: 0.25, metalness: 1 });
  const fMap = TX.woodTexture(33, [40, 18, 12]); fMap.repeat.set(0.3, 3); fMap.rotation = Math.PI / 2;
  const fore = new THREE.MeshPhysicalMaterial({ map: fMap, roughness: 0.3, clearcoat: 1 });
  const wrap = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 });
  const ring = new THREE.MeshStandardMaterial({ color: 0xb48a3c, roughness: 0.3, metalness: 1 });
  seg(0, 0.010, 0.0062, 0.0062, tip);
  seg(0.010, 0.032, 0.0063, 0.0064, ferrule);
  seg(0.032, 0.72, 0.0064, 0.0102, shaft);
  seg(0.72, 0.745, 0.0108, 0.0108, joint);
  seg(0.745, 1.04, 0.0110, 0.0124, fore);
  seg(1.04, 1.046, 0.0125, 0.0125, ring);
  seg(1.046, 1.32, 0.0126, 0.0132, wrap);
  seg(1.32, 1.326, 0.0133, 0.0133, ring);
  seg(1.326, 1.46, 0.0134, 0.0146, fore);
  seg(1.46, 1.475, 0.0146, 0.0140, wrap);
  return g;
}

// Toplar
export function buildBalls() {
  const geo = new THREE.SphereGeometry(R, 48, 32);
  const shTex = TX.radialTexture('rgba(0,0,0,0.75)');
  const shGeo = new THREE.PlaneGeometry(R * 3, R * 3); shGeo.rotateX(-Math.PI / 2);
  const balls = [];
  for (let id = 0; id <= 15; id++) {
    const mat = new THREE.MeshPhysicalMaterial({ map: TX.ballTexture(id), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2 });
    const m = new THREE.Mesh(geo, mat); m.castShadow = true;
    const sh = new THREE.Mesh(shGeo, new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    sh.renderOrder = 1;
    balls.push({ mesh: m, shadow: sh, mat });
  }
  return balls;
}

// Salon
export function buildRoom(scene, table) {
  const floorMap = TX.floorTexture(); floorMap.repeat.set(7, 7);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR_Y; floor.receiveShadow = true; scene.add(floor);

  const H = 3.2, top = FLOOR_Y + H;
  const wallMap = TX.wallTexture(); wallMap.repeat.set(10, 3);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.9 });
  const wainMap = TX.woodTexture(41, [52, 24, 14]); wainMap.repeat.set(6, 1);
  const wainMat = new THREE.MeshStandardMaterial({ map: wainMap, roughness: 0.55 });
  const walls = [[0, -4.4, 0, 13], [0, 5.2, Math.PI, 13], [-6.4, 0.4, Math.PI / 2, 9.6], [6.4, 0.4, -Math.PI / 2, 9.6]];
  for (const [x, z, ry, w] of walls) {
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallMat);
    wm.position.set(x, FLOOR_Y + H / 2, z); wm.rotation.y = ry; scene.add(wm);
    const wn = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, 0.04), wainMat);
    wn.position.set(x, FLOOR_Y + 0.5, z); wn.rotation.y = ry; wn.translateZ(0.02); scene.add(wn);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.07), wainMat);
    cap.position.set(x, FLOOR_Y + 1.02, z); cap.rotation.y = ry; cap.translateZ(0.035); scene.add(cap);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ color: 0x120e0c, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = top; scene.add(ceil);

  // Duvar süsleri: resimler, isteka rafı, tahta
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2a14, roughness: 0.4, metalness: 0.5 });
  [[-2.4, 1], [-4.4, 2], [2.6, 3]].forEach(([x, s]) => {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.03), frameMat);
    f.position.set(x, FLOOR_Y + 1.9, -4.38); scene.add(f);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.66), new THREE.MeshStandardMaterial({ map: TX.pictureTexture(s), roughness: 0.7 }));
    pic.position.set(x, FLOOR_Y + 1.9, -4.36); scene.add(pic);
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshStandardMaterial({ map: TX.scoreboardTexture(), roughness: 0.8 }));
  board.position.set(4.6, FLOOR_Y + 1.75, -4.37); scene.add(board);
  const bf = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.68, 0.02), frameMat); bf.position.set(4.6, FLOOR_Y + 1.75, -4.39); scene.add(bf);
  // isteka rafı
  const rackMat = new THREE.MeshStandardMaterial({ map: TX.woodTexture(55, [70, 30, 16]), roughness: 0.5 });
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.65, 0.04), rackMat);
  rack.position.set(0.2, FLOOR_Y + 1.0, -4.37); scene.add(rack);
  for (let i = 0; i < 6; i++) {
    const c = buildCue(); c.scale.setScalar(1.0);
    c.rotation.z = Math.PI; c.position.set(-0.15 + i * 0.14, FLOOR_Y + 1.62, -4.32); scene.add(c);
  }
  // duvar aplikleri
  const scMat = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc070, emissiveIntensity: 2 });
  for (const [x, z, ry] of [[-6.38, -1.6, Math.PI / 2], [-6.38, 2.4, Math.PI / 2], [6.38, -1.6, -Math.PI / 2], [6.38, 2.4, -Math.PI / 2], [-1.2, -4.38, 0], [1.6, -4.38, 0]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), scMat);
    s.position.set(x, FLOOR_Y + 2.25, z); s.rotation.y = ry; scene.add(s);
    const pl = new THREE.PointLight(0xffb060, 0.9, 5, 2); pl.position.set(x * 0.97, FLOOR_Y + 2.15, z * 0.97); scene.add(pl);
  }
}

// Yansımalar için basit ortam haritası (karanlık salon + lamba)
export function buildEnvironment(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ color: 0x1a1512, side: THREE.BackSide })));
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.4, 7.2) });
  for (const x of [-0.75, 0, 0.75]) {
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.19, 32), lampMat);
    l.rotation.x = Math.PI / 2; l.position.set(x, 1.0, 0); env.add(l);
  }
  const wallGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.22, 0.14) });
  for (const [x, z, ry] of [[0, -4, 0], [-5, 0, Math.PI / 2], [5, 0, -Math.PI / 2], [0, 4, Math.PI]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.2), wallGlow); p.position.set(x, 1.2, z); p.rotation.y = ry; env.add(p);
  }
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.22, 0.12) }));
  floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.y = -0.05; env.add(floorGlow);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.02);
  pm.dispose();
  return rt.texture;
}

// Nişan yardımı nesneleri (düz şeritler: çizgi kalınlığı WebGL'de 1 px ile sınırlı)
function dashTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 4;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 40, 4);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}
export function buildAimAids() {
  const grp = new THREE.Group();
  const mk = (color, opacity, w, dashed) => {
    const geo = new THREE.PlaneGeometry(1, w); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, map: dashed ? dashTexture() : null });
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 2; m.userData.dashed = dashed; grp.add(m); return m;
  };
  const aim = mk(0xffffff, 0.8, 0.0032, true);
  const obj = mk(0xffd36b, 0.85, 0.004, false);
  const cue = mk(0xbfe3ff, 0.6, 0.003, true);
  const ghost = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(R * 0.93, R * 1.05, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  grp.add(ghost, ring);
  const pocketMark = new THREE.Mesh(new THREE.RingGeometry(0.064, 0.076, 48), new THREE.MeshBasicMaterial({ color: 0xffcc55, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  pocketMark.rotation.x = -Math.PI / 2;
  return { grp, aim, obj, cue, ghost, ring, pocketMark };
}

export function setLine(m, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.max(1e-4, Math.hypot(dx, dz));
  m.position.set((a.x + b.x) / 2, a.y, (a.z + b.z) / 2);
  m.scale.set(len, 1, 1);
  m.rotation.set(0, -Math.atan2(dz, dx), 0);
  if (m.userData.dashed) m.material.map.repeat.x = len / 0.03;
}
