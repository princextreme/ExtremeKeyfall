import { NoteDetector } from '../js/pitch.js';
import { midiToFreq, midiToName, noteToMidi } from '../js/music.js';
const sr = 48000;
// Synthesize a piano-ish sequence: notes with harmonics, exponential decay, some noise.
function render(seq, noise = 0.002) {
  const total = seq.reduce((a, s) => a + s.dur, 0) + 0.5;
  const out = new Float32Array(Math.floor(total * sr));
  let t = 0.3;
  for (const s of seq) {
    const start = Math.floor(t * sr), len = Math.floor((s.dur + 0.4) * sr);
    for (const m of [].concat(s.midi)) {
      const f = midiToFreq(m);
      const amps = [1, 0.6, 0.35, 0.25, 0.12, 0.08];
      for (let i = 0; i < len && start + i < out.length; i++) {
        const tt = i / sr;
        let env = Math.min(1, tt / 0.004) * Math.exp(-tt / (s.decay || 0.8));
        const hold = s.dur - (s.gap ?? 0.06); if (tt > hold) env *= Math.exp(-(tt - hold) / 0.04);
        let v = 0;
        amps.forEach((a, k) => (v += a * Math.sin(2 * Math.PI * f * (k + 1) * Math.sqrt(1 + 0.0004 * (k + 1) ** 2) * tt)));
        out[start + i] += 0.15 * env * v * (s.vel || 1);
      }
    }
    t += s.dur;
  }
  for (let i = 0; i < out.length; i++) out[i] += (Math.random() * 2 - 1) * noise;
  return out;
}
function detect(sig) {
  const d = new NoteDetector(sr);
  const hop = Math.floor(sr * 0.02), N = 4096, evs = [];
  for (let end = N; end <= sig.length; end += hop) evs.push(...d.process(sig.subarray(end - N, end), end / sr));
  return evs;
}
const tune = 'E4 D4 C4 D4 E4 E4 E4 D4 D4 D4 E4 G4 G4 C3 C3 G3 A2 C6 F#4 B5'.split(' ');
const seq = tune.map((n) => ({ midi: noteToMidi(n), dur: 0.45 }));
const evs = detect(render(seq));
const got = evs.map((e) => midiToName(e.midi));
console.log('expected', tune.join(' '));
console.log('detected', got.join(' '));
let ok = got.length === tune.length && got.every((g, i) => g === tune[i]);
console.log('mono sequence (incl. repeated notes):', ok ? 'PASS' : 'FAIL');
// fast notes (8th notes at 120 bpm = 0.25s)
const fast = 'C4 D4 E4 F4 G4 F4 E4 D4 C4 C4 C4 C4'.split(' ');
const g2 = detect(render(fast.map((n) => ({ midi: noteToMidi(n), dur: 0.25 }))), 0.003).map((e) => midiToName(e.midi));
console.log('fast detected', g2.join(' '), g2.join() === fast.join() ? 'PASS' : 'FAIL');
// quiet notes
const g3 = detect(render(fast.map((n) => ({ midi: noteToMidi(n), dur: 0.4, vel: 0.15 })), 0.001)).map((e) => midiToName(e.midi));
console.log('quiet detected', g3.join(' '), g3.join() === fast.join() ? 'PASS' : 'FAIL');
// chord check
const d = new NoteDetector(sr);
const chordSig = render([{ midi: [48, 52, 55], dur: 1 }]);
const N = 8192; let end = Math.floor(0.45 * sr);
for (let e = N; e <= end; e += 960) d.process(chordSig.subarray(e - N, e), e / sr);
console.log('chord C3 E3 G3 present ->', d.presentNotes([48, 52, 55]).map(midiToName).join(' '), '| wrong F3 A3 ->', d.presentNotes([53, 57]).map(midiToName).join(' ') || 'none');
// legato repeated notes with no gap at all (worst case)
const g4 = detect(render('C4 C4 C4 C4'.split(' ').map((n) => ({ midi: noteToMidi(n), dur: 0.3, gap: 0 })))).map((e) => midiToName(e.midi));
console.log('no-gap repeats', g4.join(' '));
const noiseOnly = new Float32Array(sr * 3); for (let i = 0; i < noiseOnly.length; i++) noiseOnly[i] = (Math.random() * 2 - 1) * 0.01;
console.log('events in pure noise:', detect(noiseOnly).length);
const noisy = detect(render(fast.map((n) => ({ midi: noteToMidi(n), dur: 0.4 })), 0.01)).map((e) => midiToName(e.midi));
console.log('noisy room', noisy.join(' '), noisy.join() === fast.join() ? 'PASS' : 'FAIL');
