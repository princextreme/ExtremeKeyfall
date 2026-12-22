// Song engine: wait-for-me mode, play-along mode with timing, and listen mode.
export class Player {
  constructor(piece, opts) {
    this.piece = piece;
    this.mode = opts.mode || 'wait'; // 'wait' | 'play' | 'listen'
    this.hands = new Set(opts.hands === 'both' ? ['rh', 'lh'] : [opts.hands || 'rh']);
    // if the song has only one hand, that hand is always the active one
    if (!piece.hasLH) this.hands = new Set(['rh']);
    if (!piece.hasRH) this.hands = new Set(['lh']);
    this.tempo = opts.tempo || 1;
    this.latencyMs = opts.latencyMs ?? 120;
    this.octaveFriendly = !!opts.octaveFriendly;
    this.loop = opts.loop || null; // [startBeat, endBeat]
    this.countIn = opts.countIn ?? piece.beatsPerBar;
    this.metronome = !!opts.metronome;
    this.on = opts.on || {};
    this.reset();
  }
  get bps() { return (this.piece.song.bpm / 60) * this.tempo; }
  isActive(n) { return this.mode !== 'listen' && this.hands.has(n.hand); }
  reset(fromBeat) {
    const start = fromBeat ?? (this.loop ? this.loop[0] : 0);
    this.beat = start - this.countIn;
    this.startBeat = start;
    this.results = new Map();
    this.stats = { correct: 0, wrong: 0, perfect: 0, good: 0, miss: 0, total: 0 };
    this.steps = this.piece.steps
      .map((st) => ({ t: st.t, notes: st.notes.filter((n) => this.isActive(n)) }))
      .filter((st) => st.notes.length && st.t >= start - 1e-9 && (!this.loop || st.t < this.loop[1] - 1e-9));
    this.stepIdx = 0;
    this.pending = new Set(this.steps[0]?.notes.map((n) => n.id) || []);
    this.waiting = false;
    this.finished = false;
    this.lastClickBeat = Math.floor(this.beat) - 1;
    this.stats.total = this.mode === 'play' ? this.steps.reduce((a, s) => a + s.notes.length, 0) : this.steps.length;
  }
  get currentStep() { return this.steps[this.stepIdx] || null; }
  get endBeat() { return this.loop ? this.loop[1] : this.piece.length; }

  update(dt) {
    if (this.finished) return;
    const cur = this.currentStep;
    if (this.mode === 'wait' && this.waiting) return;
    const prev = this.beat;
    this.beat += dt * this.bps;
    // metronome / count-in
    const whole = Math.floor(this.beat + 1e-9);
    if (whole > this.lastClickBeat) {
      this.lastClickBeat = whole;
      const rel = whole - this.startBeat;
      if (rel < 0) this.on.countTick?.(-rel, ((rel % this.piece.beatsPerBar) + this.piece.beatsPerBar) % this.piece.beatsPerBar === 0);
      else if (this.metronome) this.on.click?.(whole % this.piece.beatsPerBar === 0);
    }
    if (this.mode === 'wait' && cur && this.beat >= cur.t - 1e-9) {
      this.beat = cur.t;
      if (this.pending.size) this.waiting = true;
    }
    // auto-play the other hand (or everything in listen mode)
    for (const n of this.piece.notes) {
      if (n.t > prev && n.t <= this.beat + 1e-9 && (!this.isActive(n) || this.mode === 'listen') && n.t >= this.startBeat - 1e-9 && n.t < this.endBeat - 1e-9) {
        this.on.auto?.(n, n.dur / this.bps);
        if (this.mode === 'listen') this.results.set(n.id, 'hit');
      }
    }
    if (this.mode === 'play') {
      const judgeBeat = this.beat - (this.latencyMs / 1000) * this.bps;
      const late = 0.45 * this.bps; // seconds -> beats
      for (const st of this.steps) {
        if (st.t > judgeBeat) break;
        for (const n of st.notes) if (!this.results.has(n.id) && judgeBeat - n.t > Math.min(late, 0.6)) {
          this.results.set(n.id, 'miss'); this.stats.miss++; this.on.miss?.(n);
        }
      }
      while (this.currentStep && this.currentStep.notes.every((n) => this.results.has(n.id))) this.advance();
    }
    if (this.beat >= this.endBeat + 0.25 && (this.mode !== 'wait' || this.stepIdx >= this.steps.length)) {
      if (this.loop && this.on.loop) { this.on.loop(); return; }
      this.finished = true;
      this.on.end?.(this.result());
    }
  }
  advance() {
    this.stepIdx++;
    this.pending = new Set(this.currentStep?.notes.map((n) => n.id) || []);
    this.waiting = false;
    this.on.step?.(this.currentStep);
  }
  matches(n, midi, octaveOk = false) { return this.octaveFriendly || octaveOk ? ((n.midi - midi) % 12 + 12) % 12 === 0 : n.midi === midi; }

  /** A note was played. ago = seconds since it was played (0 for instant inputs). Returns 'ok' | 'wrong' | 'ignored'. */
  input(midi, { ago = 0, source = 'screen', clarity = 1 } = {}) {
    if (this.finished || this.mode === 'listen' || this.beat < this.startBeat - 0.6) return 'ignored';
    // The microphone can hear a note an octave off (overtones), so any octave counts there.
    const oct = source === 'mic';
    const unsure = source === 'mic' && clarity < 0.88; // don't punish a fuzzy guess
    if (this.mode === 'wait') {
      const cur = this.currentStep;
      if (!cur) return 'ignored';
      if (this.beat < cur.t - 0.75) return 'ignored';
      const hit = cur.notes.find((n) => this.pending.has(n.id) && this.matches(n, midi, oct));
      if (hit) {
        this.pending.delete(hit.id); this.results.set(hit.id, 'hit');
        if (!this.pending.size) { this.stats.correct++; this.advance(); }
        return 'ok';
      }
      if (cur.notes.some((n) => this.matches(n, midi, oct)) || this.recentlyDone(midi, oct) || unsure) return 'ignored';
      this.stats.wrong++;
      return 'wrong';
    }
    // play-along
    const lat = source === 'mic' ? this.latencyMs : 30;
    const at = this.beat - (ago + lat / 1000) * this.bps;
    let best = null, bestD = Infinity;
    for (const st of this.steps) {
      if (st.t > at + 1.2) break;
      for (const n of st.notes) {
        if (this.results.has(n.id) || !this.matches(n, midi, oct)) continue;
        const d = Math.abs(n.t - at) / this.bps; // seconds
        if (d < bestD) { bestD = d; best = n; }
      }
    }
    if (best && bestD <= 0.45) {
      const grade = bestD <= 0.16 ? 'hit' : 'good';
      this.results.set(best.id, grade);
      this.stats[grade === 'hit' ? 'perfect' : 'good']++;
      while (this.currentStep && this.currentStep.notes.every((n) => this.results.has(n.id))) this.advance();
      return 'ok';
    }
    if (unsure) return 'ignored';
    this.stats.wrong++;
    return 'wrong';
  }
  recentlyDone(midi, oct = false) {
    const prev = this.steps[this.stepIdx - 1];
    return !!prev && prev.notes.some((n) => this.matches(n, midi, oct));
  }
  /**
   * Play-along with the microphone: a key was struck `ago` seconds ago. Ask the mic which of
   * the notes due around then it can hear (present(midis) -> midis) and score them.
   */
  micStrike(present, ago, onsetId) {
    if (this.mode !== 'play' || this.finished) return 0;
    this.strikeMarks = this.strikeMarks || new Set();
    const at = this.beat - (ago + this.latencyMs / 1000) * this.bps;
    const cands = [];
    for (const st of this.steps) {
      if (st.t > at + 0.45 * this.bps + 0.01) break;
      for (const n of st.notes) if (!this.results.has(n.id) && Math.abs(n.t - at) / this.bps <= 0.45) cands.push(n);
    }
    if (!cands.length) return 0;
    const heard = new Set(present([...new Set(cands.map((n) => n.midi))]));
    let c = 0;
    cands.sort((a, b) => Math.abs(a.t - at) - Math.abs(b.t - at));
    for (const n of cands) {
      const key = onsetId + ':' + n.midi;
      if (!heard.has(n.midi) || this.strikeMarks.has(key)) continue;
      this.strikeMarks.add(key);
      const grade = Math.abs(n.t - at) / this.bps <= 0.16 ? 'hit' : 'good';
      this.results.set(n.id, grade); this.stats[grade === 'hit' ? 'perfect' : 'good']++; c++;
    }
    while (this.currentStep && this.currentStep.notes.every((n) => this.results.has(n.id))) this.advance();
    return c;
  }
  /** For chords heard through the mic: mark every pending note the mic can hear. */
  chordCheck(present) {
    if (this.mode !== 'wait' || !this.currentStep || this.pending.size < 1) return;
    const cur = this.currentStep;
    if (this.beat < cur.t - 0.75) return;
    const want = cur.notes.filter((n) => this.pending.has(n.id));
    const heard = new Set(present(want.map((n) => n.midi)));
    for (const n of want) if (heard.has(n.midi)) { this.pending.delete(n.id); this.results.set(n.id, 'hit'); }
    if (!this.pending.size) { this.stats.correct++; this.advance(); }
  }
  /** Keys to light up on the keyboard: Map midi -> {hand, finger} */
  targets() {
    const m = new Map();
    if (this.mode === 'wait') {
      const cur = this.currentStep;
      if (cur && this.beat >= cur.t - 1.2) for (const n of cur.notes) if (this.pending.has(n.id)) m.set(n.midi, { hand: n.hand, finger: n.finger });
    } else if (this.mode === 'play') {
      for (const st of this.steps) {
        if (st.t > this.beat + 0.35) break;
        for (const n of st.notes) if (!this.results.has(n.id) && n.t + n.dur > this.beat - 0.1) m.set(n.midi, { hand: n.hand, finger: n.finger });
      }
    }
    return m;
  }
  currentIds() {
    const cur = this.currentStep;
    return new Set(cur && this.mode !== 'listen' ? cur.notes.map((n) => n.id) : []);
  }
  result() {
    const s = this.stats;
    let accuracy, stars;
    if (this.mode === 'wait') {
      accuracy = s.correct / Math.max(1, s.correct + s.wrong);
      stars = accuracy >= 0.9 ? 3 : accuracy >= 0.7 ? 2 : 1;
    } else if (this.mode === 'play') {
      accuracy = (s.perfect + 0.7 * s.good) / Math.max(1, s.total);
      stars = accuracy >= 0.85 ? 3 : accuracy >= 0.65 ? 2 : accuracy >= 0.4 ? 1 : 0;
    } else { accuracy = 1; stars = 0; }
    return { accuracy, stars, ...s, mode: this.mode, hands: this.hands.size === 2 ? 'both' : [...this.hands][0] };
  }
}
