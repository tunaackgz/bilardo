// 3B sahne: modern bilardo salonu, masa, toplar, isteka, nişan yardımları
import * as THREE from 'three';
import { R, HL, HW, CUSHION_W, RAIL, OX, OZ, CUSHION_H, NOSE_TOP, RAIL_TOP } from './physics.js';
import * as TX from './textures.js';

export { RAIL, OX, OZ };
export const FLOOR_Y = -0.79;
export const CEIL_Y = FLOOR_Y + 3.2;
export const CLOTH_COLORS = { blue: '#164a85', green: '#125a37', gray: '#454b53', red: '#5c1722' };

// table (x,y) -> three (x, h, -y)
export const v3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

function railInnerContour(table) {
  const ix = HL + CUSHION_W, iy = HW + CUSHION_W, notches = table.notches;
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

function roundedRect(hx, hy, r, path = new THREE.Shape()) {
  const s = path;
  s.moveTo(-hx + r, -hy); s.lineTo(hx - r, -hy); s.quadraticCurveTo(hx, -hy, hx, -hy + r);
  s.lineTo(hx, hy - r); s.quadraticCurveTo(hx, hy, hx - r, hy); s.lineTo(-hx + r, hy);
  s.quadraticCurveTo(-hx, hy, -hx, hy - r); s.lineTo(-hx, -hy + r); s.quadraticCurveTo(-hx, -hy, -hx + r, -hy);
  return s;
}
function extrudeY(shape, depth, y0 = 0, curveSegments = 16) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
  return g;
}

// Bant: burundan arkaya yükselen eğimli üst yüzey (fizikteki burun yüksekliğiyle aynı)
function cushionGeometry(c) {
  const P = [c.A, c.B, c.B2, c.A2];
  const hTop = [NOSE_TOP, NOSE_TOP, CUSHION_H, CUSHION_H];
  const v = (i, top) => [P[i][0], top ? hTop[i] : 0, -P[i][1]];
  const quads = [[0, 1, 2, 3, 'top'], [0, 1, 'front'], [1, 2, 'side'], [3, 0, 'side'], [2, 3, 'side']];
  const pos = [];
  const tri = (a, b, cc) => pos.push(...a, ...b, ...cc);
  // üst
  tri(v(0, 1), v(1, 1), v(2, 1)); tri(v(0, 1), v(2, 1), v(3, 1));
  // yan yüzler (dikey)
  for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0]]) {
    tri(v(i, 0), v(j, 0), v(j, 1)); tri(v(i, 0), v(j, 1), v(i, 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // yönelimden bağımsız olsun diye her üçgenin normalini dışa çevir
  const a = g.attributes.position.array, cx = (P[0][0] + P[2][0]) / 2, cz = -(P[0][1] + P[2][1]) / 2;
  for (let k = 0; k < a.length; k += 9) {
    const e1 = [a[k + 3] - a[k], a[k + 4] - a[k + 1], a[k + 5] - a[k + 2]];
    const e2 = [a[k + 6] - a[k], a[k + 7] - a[k + 1], a[k + 8] - a[k + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const mx = (a[k] + a[k + 3] + a[k + 6]) / 3 - cx, my = (a[k + 1] + a[k + 4] + a[k + 7]) / 3 - 0.02, mz = (a[k + 2] + a[k + 5] + a[k + 8]) / 3 - cz;
    if (n[0] * mx + n[1] * my + n[2] * mz < 0) { for (let q = 0; q < 3; q++) { const t = a[k + 3 + q]; a[k + 3 + q] = a[k + 6 + q]; a[k + 6 + q] = t; } }
  }
  const uv = [];
  for (let k = 0; k < a.length; k += 3) uv.push(a[k] * 3, (a[k + 2] + a[k + 1]) * 3);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// -------------------------------------------------------------------
export function buildTableMesh(table, opts = {}) {
  const grp = new THREE.Group();
  const clothCol = opts.cloth || CLOTH_COLORS.blue;

  // Çuha (cep delikleri alfa haritasıyla)
  const clothMap = TX.clothTexture(); clothMap.repeat.set(6, 3);
  const clothMat = new THREE.MeshStandardMaterial({ map: clothMap, color: clothCol, roughness: 1, metalness: 0,
    alphaMap: TX.holeAlpha(OX, OZ, table.pockets), alphaTest: 0.5 });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(2 * OX, 2 * OZ), clothMat);
  bed.rotation.x = -Math.PI / 2; bed.receiveShadow = true;
  grp.add(bed);

  // Cep içleri (siyah lastik)
  const liner = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.9, side: THREE.DoubleSide });
  for (const p of table.pockets) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(p.hr, p.hr * 0.92, 0.16, 32, 1, true), liner);
    cyl.position.copy(v3(p.hx, p.hy, -0.08)); grp.add(cyl);
    const bot = new THREE.Mesh(new THREE.CircleGeometry(p.hr, 32), liner);
    bot.rotation.x = -Math.PI / 2; bot.position.copy(v3(p.hx, p.hy, -0.16)); grp.add(bot);
  }

  // Bantlar
  const cushMap = TX.clothTexture(); cushMap.repeat.set(1, 1);
  const cushMat = new THREE.MeshStandardMaterial({ map: cushMap, color: clothCol, roughness: 1 });
  for (const c of table.cushions) {
    const m = new THREE.Mesh(cushionGeometry(c), cushMat);
    m.receiveShadow = true; grp.add(m);
  }

  // Kasa: mat antrasit, üst dış kenarda fırçalanmış alüminyum şerit
  const railMat = new THREE.MeshPhysicalMaterial({ color: 0x1a1b1e, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.45 });
  const railShape = roundedRect(OX, OZ, 0.06);
  const inner = railInnerContour(table);
  const hole = new THREE.Path(); inner.forEach((p, i) => i ? hole.lineTo(p[0], p[1]) : hole.moveTo(p[0], p[1])); hole.closePath();
  railShape.holes.push(hole);
  const rail = new THREE.Mesh(extrudeY(railShape, RAIL_TOP), railMat); rail.castShadow = true; rail.receiveShadow = true;
  grp.add(rail);
  const alu = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.32, metalness: 1 });
  const band = roundedRect(OX + 0.004, OZ + 0.004, 0.064); band.holes.push(roundedRect(OX - 0.004, OZ - 0.004, 0.056, new THREE.Path()));
  grp.add(new THREE.Mesh(extrudeY(band, 0.012, RAIL_TOP - 0.0115, 24), alu));

  // Nişan noktaları (metal)
  const dotMat = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.25, metalness: 1 });
  const dGeo = new THREE.CircleGeometry(0.0055, 20);
  const mid = CUSHION_W + RAIL / 2;
  const addD = (x, y) => { const d = new THREE.Mesh(dGeo, dotMat); d.rotation.x = -Math.PI / 2; d.position.copy(v3(x, y, RAIL_TOP + 0.0006)); grp.add(d); };
  for (let k = 1; k < 8; k++) if (k !== 4) { const x = -HL + k * (2 * HL) / 8; addD(x, HW + mid); addD(x, -HW - mid); }
  for (let k = 1; k < 4; k++) { const y = -HW + k * (2 * HW) / 4; addD(HL + mid, y); addD(-HL - mid, y); }

  // Cep ağızlarında ince lastik kapaklar
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.7 });
  for (const p of table.pockets) {
    const n = table.notches[p.id];
    let ring;
    if (p.type === 'corner') {
      const ang = Math.atan2(p.uy, p.ux);
      ring = new THREE.Mesh(new THREE.RingGeometry(n.rx, n.rx + 0.022, 32, 1, ang - 1.25, 2.5), rubber);
      ring.position.copy(v3(n.x, n.y, RAIL_TOP + 0.0008));
    } else {
      ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.25, 32, 1, p.sy > 0 ? 0 : Math.PI, Math.PI), rubber);
      ring.scale.set(n.rx, n.ry, 1);
      ring.position.copy(v3(n.x, n.y, RAIL_TOP + 0.0008));
    }
    ring.rotation.x = -Math.PI / 2;
    grp.add(ring);
  }

  // Gövde: ceviz kaplama etek + iki geniş ayak paneli + LED alt aydınlatma
  const walnut = TX.woodTexture(9, [74, 44, 28]); walnut.repeat.set(2.5, 0.6);
  const walnutMat = new THREE.MeshPhysicalMaterial({ map: walnut, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const apronH = 0.2;
  for (const [w, d, x, z] of [[2 * OX - 0.01, 0.018, 0, OZ - 0.014], [2 * OX - 0.01, 0.018, 0, -OZ + 0.014],
                              [0.018, 2 * OZ - 0.01, OX - 0.014, 0], [0.018, 2 * OZ - 0.01, -OX + 0.014, 0]]) {
    const ap = new THREE.Mesh(new THREE.BoxGeometry(w, apronH, d), walnutMat);
    ap.position.set(x, -apronH / 2, z); ap.castShadow = true; grp.add(ap);
  }
  const under = new THREE.Mesh(new THREE.BoxGeometry(2 * OX - 0.06, 0.02, 2 * OZ - 0.06), new THREE.MeshStandardMaterial({ color: 0x0b0b0c }));
  under.position.y = -0.19; grp.add(under);
  const legMat = new THREE.MeshPhysicalMaterial({ color: 0x17181b, roughness: 0.45, clearcoat: 0.3 });
  const legH = -FLOOR_Y - apronH;
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, legH, 2 * OZ - 0.34), legMat);
    leg.position.set(sx * (OX - 0.42), -apronH - legH / 2, 0); leg.castShadow = true; grp.add(leg);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.02, 2 * OZ - 0.3), alu);
    foot.position.set(sx * (OX - 0.42), FLOOR_Y + 0.01, 0); grp.add(foot);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * (OX - 0.42), 0.09, 0.09), legMat);
  beam.position.set(0, FLOOR_Y + 0.2, 0); grp.add(beam);
  // LED şerit (eteğin altı) + yere düşen ışık
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd9a8, emissiveIntensity: 3 });
  for (const [w, d, x, z] of [[2 * OX - 0.12, 0.008, 0, OZ - 0.05], [2 * OX - 0.12, 0.008, 0, -OZ + 0.05],
                              [0.008, 2 * OZ - 0.12, OX - 0.05, 0], [0.008, 2 * OZ - 0.12, -OX + 0.05, 0]]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(w, 0.006, d), ledMat); l.position.set(x, -apronH - 0.004, z); grp.add(l);
  }
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2 * OX + 0.9, 2 * OZ + 0.9),
    new THREE.MeshBasicMaterial({ map: TX.radialTexture('rgba(255,196,130,0.55)', 'rgba(255,196,130,0)', 256), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = FLOOR_Y + 0.003; grp.add(glow);

  grp.userData.clothMats = [clothMat, cushMat];
  return grp;
}

// Tavana gömülü LED panel (masanın üstünde, görüşü kapatmaz)
export function buildCeilingPanel(ceilY = CEIL_Y) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.3), new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.6 }));
  frame.rotation.x = Math.PI / 2; frame.position.y = ceilY - 0.004; g.add(frame);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.1), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xfff6ea, emissiveIntensity: 2.2 }));
  panel.rotation.x = Math.PI / 2; panel.position.y = ceilY - 0.006; g.add(panel);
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

// Modern salon: brüt beton duvarlar, cilalı beton zemin, ahşap çıta panel, LED şeritler
export function buildRoom(scene, table) {
  const floorMap = TX.concreteTexture(3, 58, false); floorMap.repeat.set(4, 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshPhysicalMaterial({ map: floorMap, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR_Y; floor.receiveShadow = true; scene.add(floor);

  const H = CEIL_Y - FLOOR_Y;
  const wallMap = TX.concreteTexture(8, 92, true); wallMap.repeat.set(5, 1.4);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.92 });
  const walls = [[0, -4.4, 0, 13], [0, 5.2, Math.PI, 13], [-6.4, 0.4, Math.PI / 2, 9.6], [6.4, 0.4, -Math.PI / 2, 9.6]];
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd2a0, emissiveIntensity: 2.5 });
  for (const [x, z, ry, w] of walls) {
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallMat);
    wm.position.set(x, FLOOR_Y + H / 2, z); wm.rotation.y = ry; scene.add(wm);
    // süpürgelik LED'i ve tavan kenarı ışık bandı
    for (const [y, hh] of [[FLOOR_Y + 0.03, 0.01], [CEIL_Y - 0.06, 0.012]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(w, hh, 0.01), ledMat);
      l.position.set(x, y, z); l.rotation.y = ry; l.translateZ(0.01); scene.add(l);
    }
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = CEIL_Y; scene.add(ceil);

  // arka duvar: ahşap çıta panel, isteka askısı, ekran
  const slat = TX.slatTexture(); slat.repeat.set(9, 1);
  const slatWall = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), new THREE.MeshStandardMaterial({ map: slat, roughness: 0.7 }));
  slatWall.position.set(-0.6, FLOOR_Y + 1.35, -4.385); scene.add(slatWall);
  const alu = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.3, metalness: 1 });
  for (const y of [FLOOR_Y + 0.3, FLOOR_Y + 1.55]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 0.05), alu); bar.position.set(-0.6, y, -4.35); scene.add(bar);
  }
  for (let i = 0; i < 7; i++) {
    const c = buildCue(); c.rotation.z = Math.PI; c.position.set(-1.05 + i * 0.15, FLOOR_Y + 1.62, -4.32); scene.add(c);
  }
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.84), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: TX.screenTexture(['BİLARDO SALONU', '8-TOP  ·  9-TOP  ·  3-BANT', 'Masa 1  ·  Masa 2  ·  Masa 3', 'Lütfen istekayı tebeşirleyin']), emissiveIntensity: 0.9 }));
  screen.position.set(3.6, FLOOR_Y + 1.75, -4.37); scene.add(screen);
  const bez = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.88, 0.03), new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.4 }));
  bez.position.set(3.6, FLOOR_Y + 1.75, -4.39); scene.add(bez);
  // yan duvar: neon yazı ve iki baskı
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: TX.neonTexture('BİLARDO'), transparent: true, depthWrite: false }));
  neon.position.set(-6.38, FLOOR_Y + 2.1, 0.6); neon.rotation.y = Math.PI / 2; scene.add(neon);
  const nl = new THREE.PointLight(0x7fe3ff, 1.2, 4, 2); nl.position.set(-6.0, FLOOR_Y + 2.1, 0.6); scene.add(nl);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.4 });
  [[6.37, -1.4, 4], [6.37, 1.9, 6]].forEach(([x, z, sd]) => {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.9, 0.7), frameMat); f.position.set(x, FLOOR_Y + 1.8, z); scene.add(f);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.8), new THREE.MeshStandardMaterial({ map: TX.pictureTexture(sd), roughness: 0.6 }));
    pic.position.set(x - 0.017, FLOOR_Y + 1.8, z); pic.rotation.y = -Math.PI / 2; scene.add(pic);
  });
  // duvarları yıkayan yumuşak ışıklar
  for (const [x, z] of [[-5.6, -3.6], [5.6, -3.6], [-5.6, 4.4], [5.6, 4.4], [0, -3.8], [0, 4.6]]) {
    const pl = new THREE.PointLight(0xffd6a8, 1.1, 6, 2); pl.position.set(x, CEIL_Y - 0.4, z); scene.add(pl);
  }
}

// Yansımalar için ortam haritası (koyu salon + tavan paneli + LED bantlar)
export function buildEnvironment(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ color: 0x1c1c1e, side: THREE.BackSide })));
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.8, 6.4) }));
  panel.rotation.x = Math.PI / 2; panel.position.set(0, 2.4, 0); env.add(panel);
  for (const x of [-3.7, 3.7]) { const p2 = panel.clone(); p2.position.set(x, 2.4, -2.75); env.add(p2); }
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.7, 0.5) });
  for (const [x, z, ry] of [[0, -4.3, 0], [-6.3, 0, Math.PI / 2], [6.3, 0, -Math.PI / 2], [0, 5.1, Math.PI]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(12, 0.05), glow); p.position.set(x, 2.3, z); p.rotation.y = ry; env.add(p);
  }
  const wall = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 0.12, 0.12) });
  for (const [x, z, ry] of [[0, -4.4, 0], [-6.4, 0, Math.PI / 2], [6.4, 0, -Math.PI / 2], [0, 5.2, Math.PI]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), wall); p.position.set(x, 0.8, z); p.rotation.y = ry; env.add(p);
  }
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
