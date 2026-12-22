// Listening to a real piano through the microphone.
// NoteDetector is pure (no browser APIs) so it can be tested with generated tones.
import { freqToMidiFloat, midiToFreq } from './music.js?v=4';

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
    this.sensitivity = 0.7; // 0..1
    this.history = []; // recent short-window levels, ~3 s, for the noise floor
    this.floor = 0.001;
    this.recent = [];
    this.armed = false; this.armedAt = 0;
    this.cand = null; this.candCount = 0;
    this.lastEmitted = null; this.lastOnset = -1;
    this.level = 0;
    this.pitch = null; // {midi, cents, clarity, freq}
    this.lastFrame = null;
    this.specs = []; // [{time, mag}] recent spectra
    this.preSpec = null; // spectrum just before the latest onset
    this.frameNo = 0;
  }
  get gate() {
    const s = 1 - this.sensitivity;
    // Never let a noisy room push the gate above a normal piano level.
    return Math.max(0.0006 + 0.03 * s * s, Math.min(this.floor * 2.5, 0.006));
  }
  spectrum(frame) {
    const N = Math.min(8192, 1 << Math.floor(Math.log2(frame.length)));
    return fftMag(frame.subarray(frame.length - N));
  }
  /** Feed the newest window of samples (>= 2048). Returns events: {type:'onset'|'noteon', ...}. */
  process(frame, time) {
    this.lastFrame = frame;
    this.frameNo++;
    const events = [];
    const n = frame.length;
    const short = rms(frame, n - 768);
    this.level = this.level * 0.7 + short * 0.3;
    // noise floor = a low percentile of the last ~3 seconds (does not creep up while you play)
    this.history.push(short);
    if (this.history.length > 300) this.history.shift();
    if (this.frameNo % 10 === 0 || this.history.length < 10) this.floor = Math.max(0.0003, Math.min(...this.history));
    // spectra for the "was this note just struck?" check
    if (n >= 4096) {
      this.specs.push({ time, mag: this.spectrum(frame) });
      if (this.specs.length > 8) this.specs.shift();
    }
    const gate = this.gate;
    const prevMin = this.recent.length ? Math.min(...this.recent) : 0;
    this.recent.push(short);
    if (this.recent.length > 3) this.recent.shift();

    if (short > gate && short > prevMin * 1.35 + 1e-5 && time - this.lastOnset > 0.09) {
      this.armed = true; this.armedAt = time; this.lastOnset = time;
      this.cand = null; this.candCount = 0;
      // spectrum from ~60-80 ms ago = what was ringing before this key
      this.preSpec = this.specs.length >= 4 ? this.specs[this.specs.length - 4].mag : null;
      events.push({ type: 'onset', time });
    }
    if (short < gate * 0.7) { this.lastEmitted = null; this.armed = false; this.pitch = null; this.cand = null; return events; }
    if (short < gate) { this.pitch = null; return events; }

    const win = frame.subarray(Math.max(0, n - 2048));
    const r = yin(win, this.sr, 50, 2200, 0.2);
    if (!r || r.freq < 25 || r.freq > 4500) { this.pitch = null; this.candCount = 0; return events; }
    const mf = freqToMidiFloat(r.freq);
    const midi = Math.round(mf);
    const cents = (mf - midi) * 100;
    this.pitch = { midi, cents, clarity: r.clarity, freq: r.freq };
    if (r.clarity < 0.6) { this.candCount = 0; return events; }
    if (midi === this.cand) this.candCount++; else { this.cand = midi; this.candCount = 1; }

    if (this.armed) {
      if (this.candCount >= 2 || (this.candCount >= 1 && r.clarity > 0.9 && time - this.armedAt > 0.03)) {
        events.push({ type: 'noteon', midi, time: this.armedAt, clarity: r.clarity });
        this.armed = false; this.lastEmitted = midi;
      } else if (time - this.armedAt > 0.3) this.armed = false;
    } else if (this.candCount >= 4 && midi !== this.lastEmitted) {
      events.push({ type: 'noteon', midi, time, clarity: r.clarity });
      this.lastEmitted = midi;
    }
    return events;
  }
  /** Seconds since the latest key strike, or Infinity. */
  sinceOnset(now) { return this.lastOnset < 0 ? Infinity : now - this.lastOnset; }
  /**
   * Which of the given notes were just struck. Compares the sound now with the sound
   * just before the latest strike, so notes that are still ringing don't count and a
   * weak fundamental (small speakers, phone mics) is still found through its overtone.
   */
  struckNotes(midis) {
    const cur = this.specs[this.specs.length - 1];
    if (!cur || !midis.length) return [];
    const mag = cur.mag, pre = this.preSpec;
    const binHz = this.sr / (mag.length * 2);
    const lo = Math.floor(55 / binHz), hi = Math.min(mag.length, Math.floor(4200 / binHz));
    let peak = 1e-9, gainPeak = 1e-9;
    for (let i = lo; i < hi; i++) {
      if (mag[i] > peak) peak = mag[i];
      const g = mag[i] - (pre ? pre[i] : 0);
      if (g > gainPeak) gainPeak = g;
    }
    const at = (arr, f, w = 0.015) => {
      if (!arr) return 0;
      const a = Math.max(1, Math.round((f * (1 - w)) / binHz)), b = Math.min(arr.length - 1, Math.round((f * (1 + w)) / binHz));
      let m = 0; for (let i = a; i <= b; i++) if (arr[i] > m) m = arr[i];
      return m;
    };
    const isPeak = (f) => at(mag, f) > 1.15 * Math.max(at(mag, f * 0.9439, 0.01), at(mag, f * 1.0595, 0.01));
    return midis.filter((m) => {
      const f = midiToFreq(m);
      const g1 = at(mag, f) - at(pre, f), g2 = at(mag, 2 * f) - at(pre, 2 * f);
      const fundOk = g1 > 0.2 * gainPeak && at(mag, f) > 0.06 * peak && isPeak(f);
      // overtone route: 2nd harmonic is new and strong, and the fundamental is at least there
      const overOk = g2 > 0.3 * gainPeak && isPeak(2 * f) && at(mag, f) > 0.04 * peak && at(mag, f) > 1.05 * at(mag, f * 0.9439, 0.01);
      return fundOk || overOk;
    });
  }
  /** Which of the given notes can be heard right now (used for chords). */
  presentNotes(midis) { return this.struckNotes(midis); }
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
    for (const fn of this.tickListeners || []) fn();
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  get level() { return this.detector ? this.detector.level : 0; }
  get pitch() { return this.detector ? this.detector.pitch : null; }
  set sensitivity(v) { if (!this.detector) this.detector = new NoteDetector(this.ctx.sampleRate); this.detector.sensitivity = v; }
  presentNotes(m) { return this.detector ? this.detector.presentNotes(m) : []; }
  struckNotes(m) { return this.detector ? this.detector.struckNotes(m) : []; }
  sinceOnset() { return this.detector ? this.detector.sinceOnset(this.ctx.currentTime) : Infinity; }
}
