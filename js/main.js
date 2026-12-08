// =====================================================================
//  Bilardo Salonu — oyun döngüsü, kamera, kontroller, arayüz
// =====================================================================
import * as THREE from 'three';
import * as P from './physics.js';
import * as Rules from './rules.js';
import { planShot, LEVELS } from './bot.js';
import * as S from './scene.js';
import { initAudio, sfx, setMuted } from './audio.js';
import { ballColor } from './textures.js';

const $ = id => document.getElementById(id);
const D2R = Math.PI / 180;
const table = P.buildTable();
const V_MAX = 7.0;
const powerToV = p => V_MAX * Math.pow(p, 1.5);
const vToPower = V => Math.pow(Math.min(1, V / V_MAX), 1 / 1.5);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

// ---------------------------------------------------------------- sahne
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0908);
scene.fog = new THREE.Fog(0x0b0908, 7, 17);
scene.environment = S.buildEnvironment(renderer);
scene.environmentIntensity = 0.7;
const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 40);

const tableMesh = S.buildTableMesh(table);
scene.add(tableMesh);
S.buildRoom(scene, table);
scene.add(S.buildCeilingPanel());
scene.add(new THREE.HemisphereLight(0xc8ccd4, 0x1a1816, 0.5));
// tavandaki spotlar (masanın 2.4 m üstünde, görüşü kapatmaz)
for (const x of [-0.85, 0, 0.85]) {
  const sp = new THREE.SpotLight(0xfff3e6, 13, 0, 0.6, 0.55, 2);
  sp.position.set(x, S.CEIL_Y - 0.03, 0); sp.target.position.set(x * 0.9, 0, 0);
  sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024);
  sp.shadow.bias = -0.0002; sp.shadow.radius = 3;
  sp.shadow.camera.near = 1.5; sp.shadow.camera.far = 3.4;
  scene.add(sp, sp.target);
}
// arka plandaki masalar
const BM = S.buildBalls();
for (const [x, z, seed] of [[-3.7, -2.75, 1], [3.7, -2.75, 2]]) {
  const t = tableMesh.clone(); t.position.set(x, 0, z); scene.add(t);
  const l = S.buildCeilingPanel(); l.position.set(x, 0, z); scene.add(l);
  const sp = new THREE.SpotLight(0xfff3e6, 18, 0, 0.62, 0.6, 2); sp.position.set(x, S.CEIL_Y - 0.03, z); sp.target.position.set(x, 0, z);
  scene.add(sp, sp.target);
  let s = seed * 9301;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 6; i++) {
    const b = BM[(i * 3 + seed * 5) % 16];
    const m = new THREE.Mesh(b.mesh.geometry, b.mat);
    m.position.set(x + (rnd() - 0.5) * 2.2, P.R, z + (rnd() - 0.5) * 1.0);
    m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); m.castShadow = true; scene.add(m);
  }
}
for (const b of BM) { scene.add(b.mesh); scene.add(b.shadow); }
const cue = S.buildCue(); scene.add(cue);
const AA = S.buildAimAids(); scene.add(AA.grp); scene.add(AA.pocketMark);
// kırış çizgisi
const headLine = new THREE.Mesh(new THREE.PlaneGeometry(0.003, 2 * P.HW), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
headLine.rotation.x = -Math.PI / 2; headLine.position.set(P.HEAD_X, 0.0008, 0); scene.add(headLine);

// ---------------------------------------------------------------- durum
let game = null;
let mode = 'medium';        // easy|medium|hard|local
let aidLevel = 'full';      // full|short|off
let state = 'menu';         // menu|place|aim|stroke|roll|bot|over
const shotUI = { phi: 0, power: 0, a: 0, b: 0, theta: 0 };
let manualCall = false;
let eff = { theta: 0, a: 0, b: 0, forced: false }, effKey = '';
// isteka kısıtı: bant/kasa ve toplara çarpmadan vurulabilecek açı ve vuruş noktası
// küçük otomatik yükseltme (dipçiğin kasayı aşması için 1-3°) normaldir; yalnız belirgin olanı bildir
const bigForce = e => e.forced && (e.theta - shotUI.theta * D2R > 5 * D2R || Math.hypot(e.a - shotUI.a, e.b - shotUI.b) > 0.02);
function getEff() {
  if (!game) return eff;
  const c = cueBall();
  const key = [shotUI.phi.toFixed(4), shotUI.a.toFixed(3), shotUI.b.toFixed(3), shotUI.theta, c.x.toFixed(4), c.y.toFixed(4), game.shotNo].join('|');
  if (key !== effKey) { effKey = key; eff = P.constrainCue(game.balls, table, shotUI.phi, shotUI.a, shotUI.b, shotUI.theta * D2R); }
  return eff;
}
let roll = null;            // { res, t, ev }
let stroke = null;          // { shot, res, t, dur, pull0 }
let botAnim = null;
let placeHover = null;
let fast = false, testScale = 1;
let lastShooterBot = false; const humanSpin = { a: 0, b: 0, theta: 0 };

const cam = { view: 'aim', prevView: 'aim', pitch: 14 * D2R, dist: 0.95, watchYaw: 0,
  pos: new THREE.Vector3(0, 2.5, 3), look: new THREE.Vector3() };

// ---------------------------------------------------------------- yardımcılar
const isHumanTurn = () => game && game.players[game.turn].type === 'human';
const cueBall = () => game.balls[0];

function toast(msg, foul = false, ms = 4200) {
  const t = $('toast');
  t.textContent = msg; t.classList.toggle('foul', foul);
  t.classList.remove('hidden'); t.style.opacity = 1;
  clearTimeout(toast._h);
  toast._h = setTimeout(() => { t.style.opacity = 0; setTimeout(() => t.classList.add('hidden'), 400); }, ms);
}

function miniBall(id, off) {
  const el = document.createElement('span');
  el.className = 'mini' + (id > 8 ? ' st' : '') + (off ? ' off' : '');
  el.style.background = ballColor(id);
  const i = document.createElement('i'); i.textContent = id; el.appendChild(i);
  return el;
}

function updateHUD() {
  if (!game) return;
  for (let p = 0; p < 2; p++) {
    const el = $('p' + p), pl = game.players[p];
    el.classList.toggle('active', game.turn === p && game.winner === null);
    el.querySelector('.nm').textContent = pl.name;
    const g = game.groups[p];
    el.querySelector('.gr').textContent = g ? Rules.GROUP_NAME[g] + (Rules.isOnEight(game, p) ? ' · 8’e oynuyor' : '') : 'Masa açık';
    const bl = el.querySelector('.bl'); bl.textContent = '';
    if (g) {
      const ids = g === 'solid' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
      for (const id of ids) bl.appendChild(miniBall(id, !game.balls[id].on));
      if (Rules.isOnEight(game, p)) bl.appendChild(miniBall(8, false));
    }
  }
  headLine.visible = !!(game.ballInHand && game.kitchen);
}

function updateShotInfo() {
  const V = powerToV(shotUI.power);
  const e = getEff();
  const v = P.ballSpeedFor({ phi: 0, V, a: e.a, b: e.b, theta: e.theta });
  $('pfill').style.height = (shotUI.power * 100) + '%';
  $('pval').textContent = Math.round(shotUI.power * 100) + '%';
  $('pspd').innerHTML = `${v.toFixed(2)}<br>m/s`;
  $('sdot').style.left = (50 + e.a * 50) + '%';
  $('sdot').style.top = (50 - e.b * 50) + '%';
  $('sreq').style.left = (50 + shotUI.a * 50) + '%';
  $('sreq').style.top = (50 - shotUI.b * 50) + '%';
  $('sreq').classList.toggle('hidden', Math.hypot(e.a - shotUI.a, e.b - shotUI.b) < 0.02);
  const g = P.tipRegion(e.theta), sr = $('sreg').style;
  sr.left = (50 + (g.cx - g.rx) * 50) + '%'; sr.width = (g.rx * 100) + '%';
  sr.top = (50 - (g.cy + g.ry) * 50) + '%'; sr.height = (g.ry * 100) + '%';
  const effDeg = Math.round(e.theta / D2R);
  $('elevIn').value = shotUI.theta;
  $('elevV').innerHTML = effDeg > shotUI.theta ? `${shotUI.theta}°<br><b>→ ${effDeg}°</b>` : shotUI.theta + '°';
  $('sblock').classList.toggle('hidden', !bigForce(e) || state !== 'aim');
  const vert = e.b > 0.02 ? `Üst ${e.b.toFixed(2)}R` : e.b < -0.02 ? `Alt ${(-e.b).toFixed(2)}R` : 'Orta';
  const side = e.a > 0.02 ? `Sağ ${e.a.toFixed(2)}R` : e.a < -0.02 ? `Sol ${(-e.a).toFixed(2)}R` : 'Yan yok';
  let ang = (-shotUI.phi / D2R) % 360; if (ang < 0) ang += 360;
  $('sinfo').innerHTML = `<span>Dikey: <b>${vert}</b></span><span>Yan: <b>${side}</b></span><span>Açı: <b>${ang.toFixed(2)}°</b></span>`;
}

function setHint() {
  const h = $('hint');
  $('sblock').classList.toggle('hidden', !(game && state === 'aim' && bigForce(getEff())));
  let s = '';
  if (state === 'place') s = `<b>Elde top</b> — beyazı yerleştirmek için masaya tıkla${game.kitchen ? ' (kırış çizgisinin gerisine)' : ''}`;
  else if (state === 'aim') s = `Sürükle: nişan · <kbd>←</kbd><kbd>→</kbd> ince · <kbd>↑</kbd><kbd>↓</kbd> güç · <kbd>Boşluk</kbd> vur · <kbd>V</kbd> görünüm`;
  else if (state === 'roll') s = `<kbd>F</kbd> basılı tut: hızlandır · sağ tık sürükle: kamerayı döndür`;
  h.innerHTML = s; h.classList.toggle('hidden', !s);
}

function showHUD(on) {
  for (const id of ['players', 'topbtns', 'power']) $(id).classList.toggle('hidden', !on);
  if (!on) $('spinbox').classList.add('hidden');
  if (!on) { $('hint').classList.add('hidden'); $('callbox').classList.add('hidden'); $('bReplace').classList.add('hidden'); }
}

// ---------------------------------------------------------------- akış
function startGame() {
  initAudio();
  const name = ($('nameIn').value || 'Oyuncu').trim().slice(0, 16) || 'Oyuncu';
  const players = mode === 'local'
    ? [{ name, type: 'human' }, { name: 'Oyuncu 2', type: 'human' }]
    : [{ name, type: 'human' }, { name: `Bot (${LEVELS[mode].name})`, type: 'bot', level: mode }];
  game = Rules.newGame(players);
  game.turn = Math.random() < 0.5 ? 0 : 1;
  $('menu').classList.add('hidden'); $('over').classList.add('hidden');
  showHUD(true);
  Object.assign(shotUI, { phi: 0, power: 0, a: 0, b: 0, theta: 0 });
  cam.view = 'aim'; cam.pos.copy(camera.position);
  syncBallsToState();
  updateHUD(); updateShotInfo();
  toast(`${game.players[game.turn].name} kırıyor.`);
  nextTurn();
}

function nextTurn() {
  updateHUD();
  shotUI.power = 0; manualCall = false;
  if (game.winner !== null) return gameOver();
  if (!isHumanTurn()) return botTurn();
  if (game.ballInHand) enterPlace(); else enterAim();
}

function enterAim() {
  state = 'aim';
  if (lastShooterBot) { Object.assign(shotUI, humanSpin); lastShooterBot = false; }
  if (game.breakShot) shotUI.phi = Math.atan2(-cueBall().y, P.FOOT_X - cueBall().x);
  else if (!roll) aimAtNearest();
  $('bReplace').classList.toggle('hidden', !game.ballInHand);
  updateCallBox(); updateShotInfo(); setHint();
}

function aimAtNearest() {
  const c = cueBall();
  let best = null, bd = 1e9;
  for (const id of Rules.legalTargets(game)) {
    const b = game.balls[id], d = (b.x - c.x) ** 2 + (b.y - c.y) ** 2;
    if (d < bd) { bd = d; best = b; }
  }
  if (best) shotUI.phi = Math.atan2(best.y - c.y, best.x - c.x);
}

function enterPlace() {
  state = 'place';
  if (cam.view !== 'top') { cam.prevView = cam.view; cam.view = 'top'; }
  const c = cueBall();
  if (game.kitchen) { c.x = P.HEAD_X - 0.1; c.y = 0; }
  placeHover = null;
  $('bReplace').classList.add('hidden'); $('callbox').classList.add('hidden');
  setHint(); updateViewBtn();
}

function clampPlace(p) {
  const m = P.R + 0.002;
  return { x: clamp(p.x, -P.HL + m, game.kitchen ? P.HEAD_X : P.HL - m), y: clamp(p.y, -P.HW + m, P.HW - m) };
}
function placeAt(x, y) {
  if (!P.validPlacement(game.balls, x, y, 0, game.kitchen)) { sfx('ui'); return; }
  const c = cueBall(); c.x = x; c.y = y; c.on = true;
  cam.view = cam.prevView === 'top' ? 'top' : 'aim'; updateViewBtn();
  enterAim();
  if (game.breakShot) shotUI.phi = Math.atan2(-y, P.FOOT_X - x);
  else aimAtNearest();
}

function takeShot() {
  if (state !== 'aim' || shotUI.power < 0.01) return;
  if (Rules.isOnEight(game, game.turn) && game.calledPocket === null) { toast('8 numara için önce cep seç.', true); return; }
  const e = getEff();
  const shot = { phi: shotUI.phi, V: powerToV(shotUI.power), a: e.a, b: e.b, theta: e.theta };
  beginStroke(shot);
}

function beginStroke(shot) {
  const res = P.simulate(game.balls, table, shot, { record: true });
  stroke = { shot, res, t: 0, pull0: 0.02 + shotUI.power * 0.26, dur: clamp(0.3 - shot.V * 0.03, 0.08, 0.3) };
  state = 'stroke';
  $('bReplace').classList.add('hidden'); $('callbox').classList.add('hidden');
  setAidsVisible(false); setHint();
}

function beginRoll(res) {
  res.shotParams = stroke ? stroke.shot : getEff();
  roll = { res, t: 0, ev: 0, end: res.duration + 0.25, potted: new Set(res.pocketed.map(p => p.id)) };
  state = 'roll';
  cam.watchYaw = shotUI.phi;
  setHint();
}

function finishRoll() {
  const res = roll.res;
  roll = null;
  const out = Rules.applyShot(game, res);
  game.lastMsg = out.msg;
  syncBallsToState();
  toast(out.msg, out.foul, out.winner !== null ? 6000 : 4200);
  if (out.foul) sfx('ui');
  cam.view = cam.view === 'top' ? 'top' : 'aim';
  nextTurn();
}

function gameOver() {
  state = 'over'; updateHUD(); setHint();
  const w = game.players[game.winner];
  $('overT').textContent = w.type === 'human' ? `${w.name} kazandı!` : `${w.name} kazandı`;
  $('overM').textContent = game.lastMsg || '';
  setTimeout(() => $('over').classList.remove('hidden'), 1400);
}

// ---------------------------------------------------------------- bot
async function botTurn() {
  state = 'bot';
  if (!lastShooterBot) { humanSpin.a = shotUI.a; humanSpin.b = shotUI.b; humanSpin.theta = shotUI.theta; }
  lastShooterBot = true;
  setAidsVisible(false); setHint();
  $('think').classList.remove('hidden');
  const t0 = performance.now();
  const lvl = game.players[game.turn].level;
  const plan = await planShot(game, table, lvl);
  const wait = 700 - (performance.now() - t0);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  $('think').classList.add('hidden');
  if (state !== 'bot') return;
  if (plan.cuePos) { const c = cueBall(); c.x = plan.cuePos[0]; c.y = plan.cuePos[1]; c.on = true; }
  if (plan.calledPocket !== undefined) { game.calledPocket = plan.calledPocket; toast(`Bot 8 numara için ${table.pockets[plan.calledPocket].name} cebi çağırdı.`); }
  if (cam.view !== 'top') cam.view = 'aim';
  shotUI.a = plan.shot.a; shotUI.b = plan.shot.b; shotUI.theta = Math.round(plan.shot.theta / D2R);
  shotUI.power = 0;
  let d = plan.shot.phi - shotUI.phi; d = Math.atan2(Math.sin(d), Math.cos(d));
  botAnim = { from: shotUI.phi, to: shotUI.phi + d, t: 0, shot: plan.shot, pTarget: vToPower(plan.shot.V) };
  updateShotInfo();
}

function updateBot(dt) {
  if (!botAnim) return;
  botAnim.t += dt;
  const ta = 1.1, tp = 0.7;
  const k = clamp(botAnim.t / ta, 0, 1);
  shotUI.phi = botAnim.from + (botAnim.to - botAnim.from) * ease(k);
  if (botAnim.t > ta) shotUI.power = botAnim.pTarget * ease(clamp((botAnim.t - ta) / tp, 0, 1));
  updateShotInfo();
  if (botAnim.t > ta + tp + 0.35) {
    const shot = botAnim.shot; botAnim = null;
    shotUI.phi = shot.phi;
    beginStroke(shot);
  }
}

// ---------------------------------------------------------------- cep çağırma
const mini = $('mini');
table.pockets.forEach(p => {
  const b = document.createElement('button');
  b.style.left = (50 + p.hx / (P.HL + 0.05) * 50) + '%';
  b.style.top = (50 - p.hy / (P.HW + 0.05) * 50) + '%';
  b.title = p.name; b.setAttribute('aria-label', p.name);
  b.addEventListener('click', () => { if (game) { game.calledPocket = p.id; manualCall = true; updateCallBox(); sfx('ui'); } });
  mini.appendChild(b);
});
function updateCallBox() {
  const need = game && state === 'aim' && isHumanTurn() && Rules.isOnEight(game, game.turn);
  $('callbox').classList.toggle('hidden', !need);
  [...mini.children].forEach((b, i) => b.classList.toggle('sel', game && game.calledPocket === i));
}

// ---------------------------------------------------------------- görsel güncelleme
function syncBallsToState() {
  for (let i = 0; i < 16; i++) {
    const b = game.balls[i], m = BM[i];
    m.mesh.visible = m.shadow.visible = b.on;
    if (b.on) setBallMesh(i, b.x, b.y, P.R, b.q);
  }
}
const _q = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function setBallMesh(i, x, y, h, q) {
  const m = BM[i];
  m.mesh.position.set(x, h, -y);
  if (q) m.mesh.quaternion.set(q[0], q[1], q[2], q[3]);
  m.shadow.position.set(x, 0.0007, -y);
  const s = clamp(1 - (P.R - h) * 12, 0, 1);
  m.shadow.material.opacity = s; m.shadow.visible = m.mesh.visible && s > 0.05;
}

function renderRoll() {
  const res = roll.res, fr = res.frames, fps = res.fps, ST = P.FRAME_STRIDE;
  const fi = roll.t * fps, i0 = Math.min(fr.length - 1, Math.floor(fi)), i1 = Math.min(fr.length - 1, i0 + 1), k = fi - Math.floor(fi);
  const A = fr[i0], B = fr[i1];
  for (let i = 0; i < 16; i++) {
    const o = i * ST, m = BM[i], st = A[o + 7];
    if (st < 0.5) { m.mesh.visible = m.shadow.visible = false; continue; }
    const x = A[o] + (B[o] - A[o]) * k, y = A[o + 1] + (B[o + 1] - A[o + 1]) * k, z = A[o + 2] + (B[o + 2] - A[o + 2]) * k;
    _q.set(A[o + 3], A[o + 4], A[o + 5], A[o + 6]);
    _q.slerp(_qb.set(B[o + 3], B[o + 4], B[o + 5], B[o + 6]), k);
    m.mesh.visible = true;
    m.mesh.position.set(x, z, -y); m.mesh.quaternion.copy(_q);
    // gölge: top masadayken tam, deliğe düşerken kaybolur
    const s = clamp((z - (P.R - 0.03)) / 0.03, 0, 1);
    m.shadow.position.set(x, 0.0007, -y); m.shadow.material.opacity = s; m.shadow.visible = s > 0.02;
  }
  // olay sesleri
  const ev = res.events;
  while (roll.ev < ev.length && ev[roll.ev].t <= roll.t) {
    const e = ev[roll.ev++];
    if (e.type === 'drop') sfx('pocket', e.v);
    else if (e.type === 'liner') sfx('cushion', e.v * 0.6);
    else if (e.type === 'ball' || e.type === 'cushion') sfx(e.type, e.v);
  }
}

// isteka konumu
function placeCue(pull, e = getEff()) {
  const c = cueBall();
  const phi = shotUI.phi, th = e.theta, a = e.a, b = e.b;
  const cp = Math.cos(phi), spn = Math.sin(phi), ct = Math.cos(th), st = Math.sin(th);
  const cc = Math.sqrt(Math.max(0, 1 - a * a - b * b));
  // temas noktası (yatay bakışta a sağ, b yukarı) ve isteka ekseni D (topa doğru)
  const px = c.x + P.R * (a * spn - cc * cp), py = c.y + P.R * (-a * cp - cc * spn), pz = P.R + P.R * b;
  const D = [cp * ct, spn * ct, -st];
  const off = 0.004 + pull;
  cue.position.set(px - D[0] * off, pz - D[2] * off, -(py - D[1] * off));
  const back = new THREE.Vector3(-D[0], -D[2], D[1]);
  cue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), back);
}

function setAidsVisible(v) { AA.grp.visible = v; if (!v) AA.pocketMark.visible = false; }

function updateAids() {
  const show = state === 'aim' && isHumanTurn() && aidLevel !== 'off';
  AA.grp.visible = show;
  const c = cueBall();
  const hit = P.castAim(game.balls, table, c.x, c.y, shotUI.phi);
  // otomatik cep tahmini (8 numara)
  if (state === 'aim' && isHumanTurn() && Rules.isOnEight(game, game.turn) && !manualCall && hit && hit.kind === 'ball' && hit.id === 8) {
    const b = game.balls[8], dx = b.x - hit.gx, dy = b.y - hit.gy, d = Math.hypot(dx, dy);
    let best = null, bd = -2;
    for (const p of table.pockets) {
      const px = p.ax - b.x, py = p.ay - b.y, pd = Math.hypot(px, py);
      const dot = (dx * px + dy * py) / (d * pd);
      if (dot > bd) { bd = dot; best = p.id; }
    }
    if (best !== game.calledPocket) { game.calledPocket = best; updateCallBox(); }
  }
  AA.pocketMark.visible = game.calledPocket !== null && Rules.isOnEight(game, game.turn) && state !== 'roll';
  if (AA.pocketMark.visible) {
    const p = table.pockets[game.calledPocket];
    AA.pocketMark.position.set(p.hx, 0.002, -p.hy);
    AA.pocketMark.material.opacity = 0.55 + 0.35 * Math.sin(performance.now() / 220);
  }
  if (!show || !hit) { AA.grp.visible = show && !!hit; if (!hit) return; }
  const h = 0.0025;
  const start = S.v3(c.x, c.y, h), gpos = S.v3(hit.gx, hit.gy, h);
  S.setLine(AA.aim, start, gpos);
  AA.ghost.position.set(hit.gx, P.R, -hit.gy);
  AA.ring.position.set(hit.gx, 0.0015, -hit.gy);
  const full = aidLevel === 'full';
  AA.obj.visible = AA.cue.visible = false;
  if (hit.kind === 'ball') {
    const b = game.balls[hit.id];
    const nx = b.x - hit.gx, ny = b.y - hit.gy, nd = Math.hypot(nx, ny);
    const ux = nx / nd, uy = ny / nd;
    const legal = Rules.legalTargets(game).includes(hit.id) || game.breakShot;
    AA.ring.material.color.set(legal ? 0xffffff : 0xff5a4a);
    if (full) {
      AA.obj.visible = true;
      S.setLine(AA.obj, S.v3(b.x, b.y, h), S.v3(b.x + ux * 0.45, b.y + uy * 0.45, h));
      // beyazın stun (spin'siz) teğet yolu
      const vx = Math.cos(shotUI.phi), vy = Math.sin(shotUI.phi), dot = vx * ux + vy * uy;
      const tx = vx - dot * ux, ty = vy - dot * uy, tl = Math.hypot(tx, ty);
      if (tl > 0.05) {
        AA.cue.visible = true;
        S.setLine(AA.cue, gpos, S.v3(hit.gx + tx / tl * 0.25 * tl, hit.gy + ty / tl * 0.25 * tl, h));
      }
    }
  } else AA.ring.material.color.set(0xffffff);
}

// ---------------------------------------------------------------- kamera
const _m4 = new THREE.Matrix4(), _tq = new THREE.Quaternion();
const UP_Y = new THREE.Vector3(0, 1, 0), UP_TOP = new THREE.Vector3(0, 0, -1);
// beyazın arkasındaki banda olan yatay mesafe (kamera bandın arkasına düşmesin)
function backClearance(c, phi) {
  const bx = -Math.cos(phi), by = -Math.sin(phi);
  let t = 10;
  if (Math.abs(bx) > 1e-6) t = Math.min(t, ((bx > 0 ? P.HL : -P.HL) - c.x) / bx);
  if (Math.abs(by) > 1e-6) t = Math.min(t, ((by > 0 ? P.HW : -P.HW) - c.y) / by);
  return Math.max(0, t);
}
// İzleme kamerası: masanın dört dış köşesi (ve kenar ortaları) arayüz panellerine
// girmeden ekrana sığana kadar uzaklaş (yarıya bölme ile en yakın mesafe)
const _fitCam = new THREE.PerspectiveCamera();
const _fitPts = [];
for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) if (sx || sz) _fitPts.push(new THREE.Vector3(sx * S.OX, 0.05, sz * S.OZ));
let _fitCache = { key: '', d: 3 };
function fitWatchDistance(yaw, pitch) {
  const key = yaw.toFixed(3) + '|' + camera.aspect.toFixed(3);
  if (key === _fitCache.key) return _fitCache.d;
  _fitCam.fov = camera.fov; _fitCam.aspect = camera.aspect; _fitCam.near = 0.05; _fitCam.far = 50; _fitCam.updateProjectionMatrix();
  const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  // ekran payı: sol üst oyuncu panelleri, sağ güç çubuğu, alttaki ipucu
  const W = window.innerWidth || 1, H = window.innerHeight || 1;
  const xMin = -1 + 2 * 250 / W, xMax = 1 - 2 * 100 / W, yMin = -1 + 2 * 60 / H, yMax = 1 - 2 * 20 / H;
  const fits = d => {
    _fitCam.position.copy(dir).multiplyScalar(-d * Math.cos(pitch)); _fitCam.position.y = d * Math.sin(pitch);
    _fitCam.lookAt(0, 0, 0); _fitCam.updateMatrixWorld();
    const v = new THREE.Vector3();
    for (const p of _fitPts) { v.copy(p).project(_fitCam); if (v.x < xMin || v.x > xMax || v.y < yMin || v.y > yMax) return false; }
    return true;
  };
  let lo = 1.2, hi = 12;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
  _fitCache = { key, d: hi * 1.02 };
  return _fitCache.d;
}

function cameraTargets(dt) {
  const tgtPos = new THREE.Vector3(), tgtLook = new THREE.Vector3();
  let up = UP_Y;
  const c = cueBall();
  const aspect = camera.aspect;
  if (cam.view === 'top') {
    const vf = camera.fov * D2R / 2, hf = Math.atan(Math.tan(vf) * aspect);
    const h = Math.max((S.OX + 0.12) / Math.tan(hf), (S.OZ + 0.32) / Math.tan(vf));
    tgtPos.set(0, h, 0); tgtLook.set(0, 0, 0); up = UP_TOP;
  } else if (state === 'roll' || state === 'over' || (state === 'stroke' && stroke && stroke.t > stroke.dur)) {
    if (state === 'over') cam.watchYaw += dt * 0.12;
    const yaw = cam.watchYaw, pitch = 55 * D2R;
    const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const d = fitWatchDistance(yaw, pitch);
    tgtLook.set(0, 0, 0);
    tgtPos.copy(dir).multiplyScalar(-d * Math.cos(pitch)); tgtPos.y = d * Math.sin(pitch);
  } else {
    const dir = new THREE.Vector3(Math.cos(shotUI.phi), 0, -Math.sin(shotUI.phi));
    const center = new THREE.Vector3(c.x, P.R, -c.y);
    const d = cam.dist;
    // bant kenarının (ahşap dahil) üzerinden görebilecek en küçük eğim
    const s = backClearance(c, shotUI.phi) + P.CUSHION_W + S.RAIL + 0.02;
    const horiz = d * Math.cos(cam.pitch);
    const pMin = horiz > s ? Math.atan((0.075 - P.R) / s) : 0;
    // kamera istekanın üstünden baksın (isteka yükseldiyse kamera da yükselir)
    const pCue = (state === 'aim' || state === 'bot') ? getEff().theta + 7 * D2R : 0;
    const p = Math.max(cam.pitch, pMin, pCue);
    tgtPos.copy(center).addScaledVector(dir, -d * Math.cos(p)); tgtPos.y += d * Math.sin(p);
    tgtLook.copy(center).addScaledVector(dir, d * 0.42 * Math.cos(p));
  }
  const k = 1 - Math.exp(-dt * (state === 'aim' || state === 'bot' ? 12 : 4));
  cam.pos.lerp(tgtPos, k);
  _m4.lookAt(tgtPos, tgtLook, up);
  _tq.setFromRotationMatrix(_m4);
  camera.quaternion.slerp(_tq, k);
  camera.position.copy(cam.pos);
}

function updateViewBtn() { $('bView').textContent = cam.view === 'top' ? 'İsteka arkası' : 'Üstten'; }

// ---------------------------------------------------------------- giriş
let drag = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function tablePoint(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(plane, p) ? { x: p.x, y: -p.z } : null;
}

canvas.addEventListener('pointerdown', e => {
  initAudio();
  if (!game) return;
  canvas.setPointerCapture(e.pointerId);
  if (e.button === 2 && state === 'roll') { drag = { x: e.clientX, y: e.clientY, yaw0: cam.watchYaw, orbit: true }; return; }
  if (e.button !== 0) return;
  if (state === 'place') { const p = tablePoint(e); if (p) { const q = clampPlace(p); placeAt(q.x, q.y); } return; }
  if (state !== 'aim') return;
  if (cam.view === 'top') {
    const p = tablePoint(e); const c = cueBall();
    if (p) shotUI.phi = Math.atan2(p.y - c.y, p.x - c.x);
    drag = { top: true };
  } else drag = { x: e.clientX, y: e.clientY, phi0: shotUI.phi, pitch0: cam.pitch };
  updateShotInfo();
});
canvas.addEventListener('pointermove', e => {
  if (state === 'place') {
    const p = tablePoint(e);
    if (p) { placeHover = p; const q = clampPlace(p), c = cueBall(); c.x = q.x; c.y = q.y; }
    return;
  }
  if (!drag) return;
  if (drag.orbit) { cam.watchYaw = drag.yaw0 - (e.clientX - drag.x) * 0.006; return; }
  if (state !== 'aim') return;
  if (drag.top) { const p = tablePoint(e); const c = cueBall(); if (p) shotUI.phi = Math.atan2(p.y - c.y, p.x - c.x); }
  else {
    const fine = e.shiftKey ? 0.12 : 1;
    shotUI.phi = drag.phi0 - (e.clientX - drag.x) * 0.0032 * fine;
    cam.pitch = clamp(drag.pitch0 + (e.clientY - drag.y) * 0.004, 3 * D2R, 75 * D2R);
  }
  updateShotInfo();
});
const endDrag = () => { drag = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), 0.3, 3.2); }, { passive: false });

// güç çubuğu
let pdrag = null;
// Güç çubuğu aşağıdan yukarı dolar; dolum imlecin yüksekliğini izler, bırakınca vurur.
const powerAt = e => { const r = $('ptrack').getBoundingClientRect(); return clamp((r.bottom - e.clientY) / r.height, 0, 1); };
$('ptrack').addEventListener('pointerdown', e => {
  initAudio();
  if (state !== 'aim') return;
  $('ptrack').setPointerCapture(e.pointerId);
  pdrag = { y: e.clientY, moved: false };
  shotUI.power = powerAt(e); updateShotInfo();
});
$('ptrack').addEventListener('pointermove', e => {
  if (!pdrag || state !== 'aim') return;
  if (Math.abs(e.clientY - pdrag.y) > 3) pdrag.moved = true;
  shotUI.power = powerAt(e); updateShotInfo();
});
$('ptrack').addEventListener('pointerup', () => {
  if (!pdrag) return;
  const moved = pdrag.moved; pdrag = null;
  // yalnız sürükleyerek ayarlanınca vur (tek tıklama kazara atış yapmasın)
  if (moved && shotUI.power >= 0.01) takeShot();
});
$('ptrack').addEventListener('pointercancel', () => { pdrag = null; });

// spin
const spinEl = $('spin');
let sdrag = false;
const setSpin = e => {
  const r = spinEl.getBoundingClientRect();
  let a = ((e.clientX - r.left) / r.width - 0.5) * 2, b = -((e.clientY - r.top) / r.height - 0.5) * 2;
  [a, b] = P.clampTip(a, b, shotUI.theta * D2R);
  shotUI.a = a; shotUI.b = b; updateShotInfo();
};
spinEl.addEventListener('pointerdown', e => { if (state !== 'aim') return; sdrag = true; spinEl.setPointerCapture(e.pointerId); setSpin(e); });
spinEl.addEventListener('pointermove', e => { if (sdrag) setSpin(e); });
spinEl.addEventListener('pointerup', () => { sdrag = false; });
$('elevIn').addEventListener('input', e => { if (state !== 'aim') { e.target.value = shotUI.theta; return; } shotUI.theta = +e.target.value; [shotUI.a, shotUI.b] = P.clampTip(shotUI.a, shotUI.b, shotUI.theta * D2R); updateShotInfo(); });

// klavye
const held = {};
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;
  held[e.code] = true;
  if (e.code === 'KeyF') fast = true;
  if (e.code === 'Escape') { toggleMenu(); return; }
  if (!game || state === 'menu') return;
  if (e.code === 'KeyV') toggleView();
  if (e.code === 'KeyH') cycleAid();
  if (e.code === 'KeyM') toggleSound();
  if (state === 'aim') {
    const lim = P.PARAMS.maxOffset;
    if (e.code === 'ArrowUp') { shotUI.power = clamp(shotUI.power + (e.shiftKey ? 0.01 : 0.03), 0, 1); e.preventDefault(); }
    if (e.code === 'ArrowDown') { shotUI.power = clamp(shotUI.power - (e.shiftKey ? 0.01 : 0.03), 0, 1); e.preventDefault(); }
    if (e.code === 'Space') { e.preventDefault(); takeShot(); }
    const sp = 0.05;
    if (e.code === 'KeyW') shotUI.b += sp; if (e.code === 'KeyS') shotUI.b -= sp;
    if (e.code === 'KeyD') shotUI.a += sp; if (e.code === 'KeyA') shotUI.a -= sp;
    [shotUI.a, shotUI.b] = P.clampTip(shotUI.a, shotUI.b, shotUI.theta * D2R);
    if (e.code === 'KeyR') { shotUI.a = 0; shotUI.b = 0; shotUI.theta = 0; }
    if (e.code === 'KeyQ') shotUI.theta = clamp(shotUI.theta - 2, 0, 70);
    if (e.code === 'KeyE') shotUI.theta = clamp(shotUI.theta + 2, 0, 70);
    if (e.code === 'KeyB' && game.ballInHand) enterPlace();
    updateShotInfo();
  }
});
window.addEventListener('keyup', e => { held[e.code] = false; if (e.code === 'KeyF') fast = false; });
window.addEventListener('blur', () => { for (const k in held) held[k] = false; fast = false; });

function keyAim(dt) {
  if (state !== 'aim') return;
  const dir = (held.ArrowLeft ? 1 : 0) - (held.ArrowRight ? 1 : 0);
  if (!dir) { keyAim.hold = 0; return; }
  keyAim.hold = (keyAim.hold || 0) + dt;
  const base = held.ShiftLeft || held.ShiftRight ? 0.4 : 4;   // derece/sn
  const rate = base * (1 + Math.min(3, keyAim.hold * 2));
  shotUI.phi += dir * rate * D2R * dt;
  updateShotInfo();
}

// üst butonlar
function toggleView() {
  if (state === 'place') return;
  cam.view = cam.view === 'top' ? 'aim' : 'top'; updateViewBtn();
}
const AID_NAMES = { full: 'Tam', short: 'Kısa', off: 'Kapalı' };
function cycleAid() { aidLevel = { full: 'short', short: 'off', off: 'full' }[aidLevel]; $('bAid').textContent = 'Yardım: ' + AID_NAMES[aidLevel]; }
let soundOn = true;
function toggleSound() { soundOn = !soundOn; setMuted(!soundOn); $('bSound').textContent = 'Ses: ' + (soundOn ? 'Açık' : 'Kapalı'); }
function toggleMenu() {
  if (!game || state === 'over') return;
  const m = $('menu');
  const show = m.classList.contains('hidden');
  m.classList.toggle('hidden', !show);
  $('bResume').classList.toggle('hidden', !show);
  $('bStart').textContent = show ? 'Yeni oyun' : 'Oyuna başla';
}
$('bView').addEventListener('click', toggleView);
$('bAid').addEventListener('click', cycleAid);
$('bSound').addEventListener('click', toggleSound);
$('bMenu').addEventListener('click', toggleMenu);
$('bReplace').addEventListener('click', () => { if (state === 'aim' && game.ballInHand) enterPlace(); });
$('bResume').addEventListener('click', toggleMenu);
$('bStart').addEventListener('click', () => { botAnim = null; roll = null; stroke = null; startGame(); });
$('bAgain').addEventListener('click', startGame);
$('bToMenu').addEventListener('click', () => { $('over').classList.add('hidden'); $('menu').classList.remove('hidden'); $('bResume').classList.add('hidden'); state = 'menu'; showHUD(false); });
for (const segId of ['modeSeg', 'aidSeg']) {
  $(segId).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    [...$(segId).children].forEach(x => x.classList.toggle('on', x === b));
    if (segId === 'modeSeg') mode = b.dataset.v;
    else { aidLevel = b.dataset.v; $('bAid').textContent = 'Yardım: ' + AID_NAMES[aidLevel]; }
  });
}
try { const n = localStorage.getItem('bilardo.name'); if (n) $('nameIn').value = n; } catch (e) {}
function setCloth(key) {
  const col = S.CLOTH_COLORS[key] || S.CLOTH_COLORS.blue;
  for (const m of tableMesh.userData.clothMats) m.color.set(col);
  [...$('clothSeg').children].forEach(x => x.classList.toggle('on', x.dataset.v === key));
  try { localStorage.setItem('bilardo.cloth', key); } catch (e) {}
}
$('clothSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setCloth(b.dataset.v); });
try { setCloth(localStorage.getItem('bilardo.cloth') || 'blue'); } catch (e) { setCloth('blue'); }
$('nameIn').addEventListener('change', e => { try { localStorage.setItem('bilardo.name', e.target.value); } catch (er) {} });

// ---------------------------------------------------------------- döngü
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// menü arka planı için masaya rastgele toplar
game = null;
const demo = P.rackBalls();
for (let i = 0; i < 16; i++) { const b = demo[i]; BM[i].mesh.visible = true; setBallMesh(i, b.x, b.y, P.R, b.q); }
cue.visible = false;
AA.grp.visible = false;

let last = performance.now(), menuAng = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!game || state === 'menu' && !game) {
    menuAng += dt * 0.08;
    const r = 3.1;
    camera.position.set(Math.cos(menuAng) * r, 1.35, Math.sin(menuAng) * r * 0.75);
    camera.lookAt(0, -0.1, 0);
  } else {
    keyAim(dt);
    if (state === 'bot') updateBot(dt);
    if (state === 'stroke') {
      stroke.t += dt;
      const t = stroke.t, d = stroke.dur;
      if (t < d) placeCue(stroke.pull0 * (1 - ease(t / d)), stroke.shot);
      else {
        if (!stroke.hit) { stroke.hit = true; sfx('cue', stroke.res.events[0] ? stroke.res.events[0].v : 1); beginRoll(stroke.res); }
      }
    }
    if (state === 'roll') {
      roll.t += dt * (fast ? 3 : 1) * testScale;
      renderRoll();
      const ft = roll.t;
      if (ft < 0.35) { cue.visible = true; placeCue(-0.02 - ft * 0.1, roll.res.shotParams); cue.traverse(o => { if (o.material) { o.material.transparent = true; o.material.opacity = 1 - ft / 0.35; } }); }
      else cue.visible = false;
      if (roll.t >= roll.end) { cue.traverse(o => { if (o.material) o.material.opacity = 1; }); finishRoll(); }
    } else if (state === 'aim' || state === 'bot' || state === 'place') {
      syncBallsToState();
      cue.visible = state !== 'place';
      if (cue.visible) placeCue(0.02 + shotUI.power * 0.26);
      if (state === 'place') {
        const c = cueBall(), ok = P.validPlacement(game.balls, c.x, c.y, 0, game.kitchen);
        BM[0].mat.emissive.set(ok ? 0x000000 : 0x661010);
      } else BM[0].mat.emissive.set(0x000000);
    }
    if (state === 'aim' || state === 'bot' || state === 'place') updateAids(); else if (state !== 'stroke') setAidsVisible(false);
    if (state === 'bot' || state === 'place') AA.grp.visible = false;
    cameraTargets(dt);
    // vuruş paneli yalnız sıra bende ve nişan alırken
    const showSpin = state === 'aim' && isHumanTurn();
    if (showSpin === $('spinbox').classList.contains('hidden')) $('spinbox').classList.toggle('hidden', !showSpin);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
$('loading').classList.add('hidden');

// test / hata ayıklama kancası
window.__bilardo = { get game() { return game; }, get state() { return state; }, shotUI, table, P, Rules,
  setMode: m => { mode = m; }, start: () => startGame(), shoot: p => { shotUI.power = p; takeShot(); },
  view: v => { cam.view = v; updateViewBtn(); }, aim: () => { updateHUD(); enterAim(); }, set testScale(v) { testScale = v; } };
