// End-to-end: synthesized piano through the detector into the song engine (Learn and Play modes).
import { NoteDetector } from '../js/pitch.js';
import { Player } from '../js/player.js';
import { buildPiece, midiToFreq } from '../js/music.js';
import { findLesson } from '../js/songs.js';
const sr = 48000;
function addNote(out, midi, t0, hold, vel = 1, decay = 1.2) {
  const f = midiToFreq(midi), amps = [1, 0.6, 0.35, 0.25, 0.12, 0.08];
  const s0 = Math.floor(t0 * sr), len = Math.floor((hold + 0.4) * sr);
  for (let i = 0; i < len && s0 + i < out.length; i++) {
    const tt = i / sr;
    let env = Math.min(1, tt / 0.004) * Math.exp(-tt / decay);
    if (tt > hold) env *= Math.exp(-(tt - hold) / 0.05);
    let v = 0; amps.forEach((a, k) => (v += a * Math.sin(2 * Math.PI * f * (k + 1) * Math.sqrt(1 + 0.0004 * (k + 1) ** 2) * tt)));
    out[s0 + i] += 0.12 * vel * env * v;
  }
}
function run(lessonId, mode, { hands = 'rh', vel = 1, decay = 1.2, hold = 0.5, early = 0.02, noise = 0.002, shift = 0 } = {}) {
  const piece = buildPiece(findLesson(lessonId));
  let result = null;
  const p = new Player(piece, { mode, hands, tempo: mode === 'play' ? 0.8 : 1, latencyMs: 60, on: { end: (r) => (result = r) } });
  const total = 120, out = new Float32Array(sr * total);
  for (let i = 0; i < out.length; i++) out[i] = (Math.random() * 2 - 1) * noise;
  const d = new NoteDetector(sr);
  const hop = 960, N = 8192;
  let t = 0, onsetId = 0, lastOnset = -1, played = 0;
  const scheduled = new Set();
  for (let end = N; end < out.length && !result; end += hop) {
    t = end / sr;
    p.update(hop / sr);
    // the child: in Learn mode plays the next step 0.4 s after the song starts waiting;
    // in Play mode plays each note on time (+early seconds of human error)
    if (mode === 'wait' && p.waiting && p.currentStep && !scheduled.has(p.stepIdx)) {
      scheduled.add(p.stepIdx);
      for (const n of p.currentStep.notes) addNote(out, n.midi + shift, t + 0.4, hold, vel, decay);
      played++;
    }
    if (mode === 'play') {
      for (const n of piece.notes) if (!scheduled.has(n.id) && p.hands.has(n.hand) && n.t - p.beat <= 0.6 * p.bps) {
        scheduled.add(n.id); addNote(out, n.midi, t + (n.t - p.beat) / p.bps + early, Math.min(hold, n.dur / p.bps * 0.9), vel, decay); played++;
      }
    }
    for (const e of d.process(out.subarray(end - N, end), t)) if (e.type === 'onset') { onsetId++; lastOnset = t; }
    const since = d.sinceOnset(t);
    if (since < 0.45) {
      if (mode === 'wait') p.chordCheck((w) => d.struckNotes(w));
      else p.micStrike((w) => d.struckNotes(w), since, onsetId);
    }
  }
  return result;
}
const cases = [
  ['Mary, Learn mode', 'l-mary', 'wait', {}],
  ['Mary, Learn mode, quiet piano', 'l-mary', 'wait', { vel: 0.12, noise: 0.0008 }],
  ['Mary, Learn mode, pedal down', 'l-mary', 'wait', { decay: 3, hold: 2.5 }],
  ['Jingle Bells, Learn mode', 's-jingle', 'wait', {}],
  ['Left hand walk, Learn mode', 'l-lhwalk', 'wait', { hands: 'lh' }],
  ['Mary with chords, both hands, Learn', 'b-mary', 'wait', { hands: 'both' }],
  ['Ode to Joy, Play along, on time', 'l-ode', 'play', {}],
  ['Ode to Joy, Play along, 120 ms late', 'l-ode', 'play', { early: 0.12 }],
  ['Twinkle, Play along', 's-twinkle', 'play', { hold: 0.4 }],
];
for (const [name, id, mode, o] of cases) {
  const r = run(id, mode, o);
  if (!r) { console.log(name.padEnd(40), 'FAIL (song never finished)'); continue; }
  const msg = mode === 'wait' ? `${r.correct} right, ${r.wrong} wrong` : `${r.perfect} perfect, ${r.good} good, ${r.miss} missed of ${r.total}`;
  console.log(name.padEnd(40), msg, '→', '★'.repeat(r.stars), r.stars >= 2 ? 'PASS' : 'FAIL');
}
// Wrong keys must not move the song on.
for (const shift of [1, 2, -2]) {
  const piece = buildPiece(findLesson('l-mary'));
  const r = run('l-mary', 'wait', { shift });
  console.log(`Learn mode, child plays ${shift > 0 ? '+' : ''}${shift} semitones off`.padEnd(40), r ? `song finished (${r.correct} accepted) FAIL` : 'song keeps waiting PASS');
  void piece;
}
