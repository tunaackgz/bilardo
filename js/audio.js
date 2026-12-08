// Web Audio ile sentezlenmiş sesler (harici dosya yok)
let ctx = null, master = null, noiseBuf = null;
export let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; }

function noise(t, dur, freq, q, gain, type = 'bandpass') {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
}
function tone(t, dur, freq, gain, type = 'sine', fEnd) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (fEnd) o.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}

const lvl = v => Math.min(1, Math.pow(v / 3, 0.8));

export function sfx(type, v = 1, delay = 0, gain = 1) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const k = lvl(v) * gain;
  if (k < 0.01) return;
  switch (type) {
    case 'ball':
      noise(t, 0.035, 3800 + Math.random() * 600, 3, 0.9 * k);
      tone(t, 0.05, 2600 + Math.random() * 300, 0.25 * k);
      break;
    case 'cushion':
      noise(t, 0.09, 260, 1.2, 0.9 * k, 'lowpass');
      tone(t, 0.08, 120, 0.35 * k, 'sine', 70);
      break;
    case 'cue':
      noise(t, 0.04, 1500, 2.5, 0.8 * Math.max(0.25, k));
      tone(t, 0.04, 900, 0.25 * Math.max(0.25, k), 'triangle');
      break;
    case 'pocket':
      noise(t, 0.12, 180, 1, 1.0 * Math.max(0.4, k), 'lowpass');
      tone(t, 0.12, 95, 0.5, 'sine', 55);
      for (let i = 1; i <= 3; i++) noise(t + 0.09 + i * 0.07 + Math.random() * 0.03, 0.04, 1200 - i * 200, 2, 0.25 / i);
      break;
    case 'ui':
      tone(t, 0.06, 660, 0.08, 'triangle');
      break;
  }
}

// ---- ortam sesi (salon uğultusu, şehir, havuz başı) ----
let amb = null, ambKind = null, ambTimer = null;
function noiseLoop() {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s;
}
export function setAmbience(kind) {
  ambKind = kind;
  if (!ctx) return;
  if (amb) { try { amb.forEach(n => n.stop ? n.stop() : n.disconnect()); } catch (e) {} amb = null; }
  clearTimeout(ambTimer);
  const out = ctx.createGain(); out.gain.value = 0; out.connect(master);
  out.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.5);
  const nodes = [out];
  const layer = (type, f, q, g) => {
    const s = noiseLoop(), fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const gn = ctx.createGain(); gn.gain.value = g; s.connect(fl); fl.connect(gn); gn.connect(out); s.start(); nodes.push(s); return gn;
  };
  if (kind === 'crowd') {
    const g = layer('bandpass', 520, 0.8, 0.10); layer('bandpass', 1400, 1.2, 0.035);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.23; lg.gain.value = 0.035;
    lfo.connect(lg); lg.connect(g.gain); lfo.start(); nodes.push(lfo);
  } else if (kind === 'city') {
    layer('lowpass', 180, 0.7, 0.12); layer('bandpass', 700, 0.6, 0.012);
  } else if (kind === 'villa') {
    layer('highpass', 2500, 0.5, 0.006); layer('lowpass', 300, 0.5, 0.02);
    const chirp = () => {
      if (ambKind !== 'villa' || !ctx) return;
      if (!muted) { const t = ctx.currentTime; const n = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) { const f0 = 3000 + Math.random() * 2500; tone(t + i * 0.11, 0.07, f0, 0.025, 'sine', f0 * (1.2 + Math.random() * 0.4)); } }
      ambTimer = setTimeout(chirp, 2500 + Math.random() * 6000);
    };
    ambTimer = setTimeout(chirp, 1500);
  } else {
    layer('lowpass', 140, 0.7, 0.05);
  }
  amb = nodes;
}
export function resumeAmbience() { if (ctx && !amb && ambKind) setAmbience(ambKind); }
