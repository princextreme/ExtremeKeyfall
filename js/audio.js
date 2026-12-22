// Sound engine: a small synthesized piano, metronome clicks and reward sounds.
import { midiToFreq } from './music.js?v=3';

let ctx = null;
let master = null;
let pianoWave = null;
const selfSounding = new Map(); // midi -> time (ctx seconds) until which the app itself is sounding it

export function getCtx() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    // Piano-ish harmonic recipe
    const n = 16, real = new Float32Array(n), imag = new Float32Array(n);
    const amps = [0, 1, 0.55, 0.32, 0.22, 0.12, 0.09, 0.05, 0.04, 0.03, 0.02, 0.015, 0.01, 0.008, 0.005, 0.004];
    for (let i = 1; i < n; i++) imag[i] = amps[i];
    pianoWave = ctx.createPeriodicWave(real, imag);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setVolume(v) { getCtx(); master.gain.value = v; }

/** Play a piano note. dur in seconds (how long the key is held). */
export function playNote(midi, { velocity = 0.8, dur = 0.8, when = 0 } = {}) {
  const c = getCtx();
  const t0 = Math.max(c.currentTime, when || c.currentTime);
  const f = midiToFreq(midi);
  const out = c.createGain();
  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.Q.value = 0.5;
  const bright = Math.min(16000, f * (6 + 6 * velocity));
  filt.frequency.setValueAtTime(bright, t0);
  filt.frequency.exponentialRampToValueAtTime(Math.max(f * 1.5, 300), t0 + 1.2);
  const decay = Math.max(0.6, 3.2 * Math.pow(262 / f, 0.5)); // low notes ring longer
  const peak = 0.35 * velocity * Math.min(1.4, Math.pow(262 / f, 0.25));
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
  out.gain.setTargetAtTime(peak * 0.25, t0 + 0.01, decay / 3);
  const end = t0 + Math.max(0.15, dur);
  out.gain.setTargetAtTime(0.0001, end, 0.08);
  const stopAt = end + 0.6;
  for (const det of [-3, 3]) {
    const o = c.createOscillator();
    o.setPeriodicWave(pianoWave);
    o.frequency.value = f;
    o.detune.value = det;
    o.connect(filt);
    o.start(t0); o.stop(stopAt);
  }
  // little hammer knock
  const nb = c.createBuffer(1, Math.floor(c.sampleRate * 0.03), c.sampleRate);
  const d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const ns = c.createBufferSource(); ns.buffer = nb;
  const ng = c.createGain(); ng.gain.value = 0.05 * velocity;
  const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = Math.min(5000, f * 4);
  ns.connect(nf).connect(ng).connect(out);
  ns.start(t0);
  filt.connect(out).connect(master);
  // Remember what we are playing so the microphone does not mistake it for the child.
  const until = end + 0.35;
  for (const m of [midi, midi + 12, midi + 19, midi + 24]) selfSounding.set(m, Math.max(selfSounding.get(m) || 0, until));
  return { stop: (at) => out.gain.setTargetAtTime(0.0001, at || c.currentTime, 0.05) };
}

export function isSelfSounding(midi) {
  if (!ctx) return false;
  const until = selfSounding.get(midi);
  return until != null && until > ctx.currentTime;
}
export function anySelfSounding() {
  if (!ctx) return false;
  for (const v of selfSounding.values()) if (v > ctx.currentTime) return true;
  return false;
}

export function click(accent = false, when = 0) {
  const c = getCtx();
  const t0 = Math.max(c.currentTime, when || c.currentTime);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'square';
  o.frequency.value = accent ? 1760 : 1175;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(accent ? 0.25 : 0.15, t0 + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  o.connect(g).connect(master);
  o.start(t0); o.stop(t0 + 0.06);
}

export function successJingle() {
  const c = getCtx();
  [72, 76, 79, 84].forEach((m, i) => playNote(m, { velocity: 0.6, dur: 0.18, when: c.currentTime + i * 0.09 }));
}
export function oopsSound() {
  const c = getCtx();
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(220, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(140, c.currentTime + 0.15);
  g.gain.setValueAtTime(0.12, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.18);
  o.connect(g).connect(master); o.start(); o.stop(c.currentTime + 0.2);
}
