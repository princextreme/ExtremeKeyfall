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
        const hold = s.dur - (s.gap ?? 0.06); if (tt > hold && hold > 0) env *= Math.exp(-(tt - hold) / 0.04);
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
  return evs.filter((e) => e.type === 'noteon');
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
// A long song with sustained, overlapping notes (pedal-like): detection must keep working to the end.
{
  const long = [];
  const names = 'C4 D4 E4 F4 G4 A4 G4 F4 E4 D4'.split(' ');
  for (let r = 0; r < 6; r++) for (const n of names) long.push({ midi: noteToMidi(n), dur: 0.35, decay: 2.5, gap: -1.5 });
  const got = detect(render(long, 0.003)).map((e) => midiToName(e.midi));
  const want = long.map((s) => midiToName(s.midi));
  let hits = 0; for (let i = 0, j = 0; i < want.length && j < got.length; ) { if (want[i] === got[j]) { hits++; i++; j++; } else j++; }
  console.log(`long sustained song: ${hits}/${want.length} notes found, ${got.length} events`, hits >= want.length * 0.9 ? 'PASS' : 'FAIL');
  const last = got.slice(-10).join(' ');
  console.log('   last 10 detected:', last);
}
// Weak fundamental (small speakers / phone mic): energy mostly in 2nd harmonic.
{
  const amps = [0.15, 1, 0.5, 0.3];
  const seq = 'C4 E4 G4 C4 D4'.split(' ');
  const out = new Float32Array(sr * 3); let t = 0.2;
  for (const n of seq) { const f = midiToFreq(noteToMidi(n)); const s0 = Math.floor(t * sr);
    for (let i = 0; i < sr * 0.5 && s0 + i < out.length; i++) { const tt = i / sr; const env = Math.min(1, tt / 0.004) * Math.exp(-tt / 0.7) * (tt > 0.45 ? Math.exp(-(tt - 0.45) / 0.03) : 1);
      let v = 0; amps.forEach((a, k) => (v += a * Math.sin(2 * Math.PI * f * (k + 1) * tt))); out[s0 + i] += 0.05 * env * v; }
    t += 0.5; }
  const got = detect(out).map((e) => e.midi);
  const pcOk = got.length === seq.length && got.every((m, i) => (m - noteToMidi(seq[i])) % 12 === 0);
  console.log('weak fundamental:', got.map(midiToName).join(' '), pcOk ? 'PASS (right notes, octave may differ)' : 'FAIL');
}
// Real-world levels: quiet laptop mic
{
  const got = detect(render(fast.map((n) => ({ midi: noteToMidi(n), dur: 0.4, vel: 0.06 })), 0.0008)).map((e) => midiToName(e.midi));
  console.log('very quiet mic:', got.join(' '), got.join() === fast.join() ? 'PASS' : 'FAIL');
}

// Learn-mode check: after each strike, is the expected note found (and a wrong one not)?
function learnCheck(name, seq, noise = 0.002) {
  const sig = render(seq, noise);
  const d = new NoteDetector(sr);
  const hop = Math.floor(sr * 0.02), N = 8192;
  let idx = 0, found = 0, falsePos = 0, tests = 0;
  const starts = []; let t = 0.3; for (const s of seq) { starts.push(t); t += s.dur; }
  for (let end = N; end <= sig.length; end += hop) {
    const now = end / sr;
    d.process(sig.subarray(end - N, end), now);
    while (idx < seq.length && now > starts[idx] + 0.4) idx++;
    if (idx >= seq.length) break;
    if (now < starts[idx] + 0.05) continue;
    if (d.sinceOnset(now) > 0.45) continue;
    const exp = [].concat(seq[idx].midi);
    if (d.struckNotes(exp).length === exp.length) { found++; // wrong-note probes: a whole tone up and a fifth up
      for (const w of [exp[0] + 2, exp[0] + 7, exp[0] - 5].filter((w) => !exp.some((e) => (e - w) % 12 === 0))) { tests++; if (d.struckNotes([w]).length) falsePos++; }
      idx++; }
  }
  console.log(`learn check ${name}: found ${found}/${seq.length}, wrong-note false alarms ${falsePos}/${tests}`, found >= seq.length * 0.9 && falsePos <= tests * 0.1 ? 'PASS' : 'FAIL');
}
const mary = 'E4 D4 C4 D4 E4 E4 E4 D4 D4 D4 E4 G4 G4 E4 D4 C4 D4 E4 E4 E4 E4 D4 D4 E4 D4 C4'.split(' ').map(noteToMidi);
learnCheck('detached', mary.map((m) => ({ midi: m, dur: 0.6 })));
learnCheck('ringing with pedal', mary.map((m) => ({ midi: m, dur: 0.5, decay: 2.5, gap: -1.5 })));
learnCheck('quiet', mary.map((m) => ({ midi: m, dur: 0.6, vel: 0.08 })), 0.0008);
learnCheck('left-hand low notes', 'C3 D3 E3 F3 G3 F3 E3 D3 C3'.split(' ').map((n) => ({ midi: noteToMidi(n), dur: 0.6 })));
learnCheck('chords', [[48, 52, 55], [48, 53, 57], [47, 53, 55], [48, 52, 55]].map((c) => ({ midi: c, dur: 1 })));
// Kid plays the wrong keys (a tone up, a fifth up, an octave+fifth): the expected note must NOT be accepted.
for (const [label, shift] of [['tone up', 2], ['semitone up', 1], ['fifth up', 7], ['fourth down', -5]]) {
  const seq = mary.map((m) => ({ midi: m + shift, dur: 0.6, decay: 1.5 }));
  const sig = render(seq, 0.002);
  const d = new NoteDetector(sr); let fp = 0, checks = 0;
  for (let end = 8192; end <= sig.length; end += 960) {
    const now = end / sr; d.process(sig.subarray(end - 8192, end), now);
    const i = Math.floor((now - 0.3) / 0.6); if (i < 0 || i >= mary.length) continue;
    if (d.sinceOnset(now) < 0.45) { checks++; if (d.struckNotes([mary[i]]).length) fp++; }
  }
  console.log(`wrong keys (${label}): accepted ${fp} of ${checks} checks`, fp <= checks * 0.02 ? 'PASS' : 'FAIL');
}
