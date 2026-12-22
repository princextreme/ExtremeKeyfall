// Listening to a real piano through the microphone.
// NoteDetector is pure (no browser APIs) so it can be tested with generated tones.
import { freqToMidiFloat, midiToFreq } from './music.js?v=3';

export function yin(buf, sr, minF = 50, maxF = 2200, threshold = 0.15) {
  const tauMax = Math.min(Math.floor(sr / minF), buf.length >> 1);
  const tauMin = Math.max(2, Math.floor(sr / maxF));
  const W = buf.length - tauMax;
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; s += x * x; }
    d[tau] = s;
  }
  // cumulative mean normalised difference
  d[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax; tau++) { run += d[tau]; d[tau] = run ? (d[tau] * tau) / run : 1; }
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (d[t] < threshold) { while (t + 1 <= tauMax && d[t + 1] < d[t]) t++; tau = t; break; }
  }
  if (tau < 0) {
    let best = tauMin;
    for (let t = tauMin; t <= tauMax; t++) if (d[t] < d[best]) best = t;
    if (d[best] > 0.35) return null;
    tau = best;
  }
  let better = tau;
  if (tau > 1 && tau < tauMax) {
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const den = a + c - 2 * b;
    if (den) better = tau + (a - c) / (2 * den);
  }
  return { freq: sr / better, clarity: 1 - d[tau] };
}

function rms(buf, from = 0) {
  let s = 0;
  for (let i = from; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / Math.max(1, buf.length - from));
}

// Small radix-2 FFT for checking chords.
function fftMag(input) {
  const n = input.length;
  const re = new Float32Array(n), im = new Float32Array(n);
  for (let i = 0; i < n; i++) re[i] = input[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  const mag = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

export class NoteDetector {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.sensitivity = 0.6; // 0..1
    this.floor = 0.003;
    this.recent = [];
    this.armed = false; this.armedAt = 0;
    this.cand = null; this.candCount = 0;
    this.lastEmitted = null; this.lastOnset = -1;
    this.level = 0;
    this.pitch = null; // {midi, cents, clarity, freq}
    this.lastFrame = null;
  }
  get gate() {
    const s = 1 - this.sensitivity;
    return Math.max(this.floor * 3, 0.0015 + 0.05 * s * s);
  }
  /** Feed the newest window of samples (>= 2048). Returns array of {type:'noteon', midi, time}. */
  process(frame, time) {
    this.lastFrame = frame;
    const events = [];
    const n = frame.length;
    const short = rms(frame, n - 768);
    this.level = this.level * 0.7 + short * 0.3;
    const gate = this.gate;
    this.floor = short < this.floor ? Math.max(0.0004, this.floor * 0.8 + short * 0.2) : Math.min(0.05, this.floor * 1.003);
    const prevMin = this.recent.length ? Math.min(...this.recent) : 0;
    this.recent.push(short);
    if (this.recent.length > 3) this.recent.shift();

    if (short > gate && short > prevMin * 1.35 + 1e-4 && time - this.lastOnset > 0.09) {
      this.armed = true; this.armedAt = time; this.lastOnset = time;
      this.cand = null; this.candCount = 0;
    }
    if (short < gate * 0.7) { this.lastEmitted = null; this.armed = false; this.pitch = null; this.cand = null; return events; }
    if (short < gate) { this.pitch = null; return events; }

    const win = frame.subarray(Math.max(0, n - 2048));
    const r = yin(win, this.sr);
    if (!r || r.freq < 25 || r.freq > 4500) { this.pitch = null; this.candCount = 0; return events; }
    const mf = freqToMidiFloat(r.freq);
    const midi = Math.round(mf);
    const cents = (mf - midi) * 100;
    this.pitch = { midi, cents, clarity: r.clarity, freq: r.freq };
    if (r.clarity < 0.75 || Math.abs(cents) > 45) { this.candCount = 0; return events; }
    if (midi === this.cand) this.candCount++; else { this.cand = midi; this.candCount = 1; }

    if (this.armed) {
      if (this.candCount >= 2 || (this.candCount >= 1 && r.clarity > 0.93 && time - this.armedAt > 0.03)) {
        events.push({ type: 'noteon', midi, time: this.armedAt, clarity: r.clarity });
        this.armed = false; this.lastEmitted = midi;
      } else if (time - this.armedAt > 0.3) this.armed = false;
    } else if (this.candCount >= 4 && midi !== this.lastEmitted) {
      events.push({ type: 'noteon', midi, time, clarity: r.clarity });
      this.lastEmitted = midi;
    }
    return events;
  }
  /** Which of the given notes can be heard right now (used for chords). */
  presentNotes(midis) {
    if (!this.lastFrame || this.level < this.gate) return [];
    const frame = this.lastFrame;
    const N = Math.min(8192, 1 << Math.floor(Math.log2(frame.length)));
    const mag = fftMag(frame.subarray(frame.length - N));
    const binHz = this.sr / N;
    let peak = 1e-9;
    for (let i = Math.floor(55 / binHz); i < Math.min(mag.length, Math.floor(4200 / binHz)); i++) if (mag[i] > peak) peak = mag[i];
    const at = (f) => {
      const lo = Math.round((f * 0.985) / binHz), hi = Math.round((f * 1.015) / binHz);
      let m = 0;
      for (let i = Math.max(1, lo); i <= Math.min(mag.length - 1, hi); i++) if (mag[i] > m) m = mag[i];
      return m;
    };
    return midis.filter((m) => {
      const f = midiToFreq(m);
      const ok = (ff, w) => {
        const v = at(ff);
        const nb = Math.max(at(ff * 0.9439), at(ff * 1.0595));
        return v * w > 0.1 * peak && v > nb * 1.2;
      };
      return ok(f, 1) || ok(2 * f, 0.6);
    });
  }
}

/** Microphone wrapper using Web Audio. */
export class MicInput {
  constructor(ctx) { this.ctx = ctx; this.running = false; this.listeners = new Set(); }
  async start() {
    if (this.running) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.src = this.ctx.createMediaStreamSource(this.stream);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 45;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 8192;
    this.analyser.smoothingTimeConstant = 0;
    this.src.connect(hp).connect(this.analyser);
    this.buf = new Float32Array(this.analyser.fftSize);
    this.detector = this.detector || new NoteDetector(this.ctx.sampleRate);
    this.detector.sr = this.ctx.sampleRate;
    this.running = true;
    this.timer = setInterval(() => this.tick(), 20);
  }
  stop() {
    this.running = false;
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.src?.disconnect();
  }
  tick() {
    this.analyser.getFloatTimeDomainData(this.buf);
    const evs = this.detector.process(this.buf, this.ctx.currentTime);
    for (const e of evs) for (const fn of this.listeners) fn(e);
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  get level() { return this.detector ? this.detector.level : 0; }
  get pitch() { return this.detector ? this.detector.pitch : null; }
  set sensitivity(v) { if (!this.detector) this.detector = new NoteDetector(this.ctx.sampleRate); this.detector.sensitivity = v; }
  presentNotes(m) { return this.detector ? this.detector.presentNotes(m) : []; }
}
