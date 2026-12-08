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

export function sfx(type, v = 1, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const k = lvl(v);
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
