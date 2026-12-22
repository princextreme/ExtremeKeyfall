import { Player } from '../js/player.js';
import { buildPiece } from '../js/music.js';
import { findLesson } from '../js/songs.js';
// wait mode: Mary RH, play all correct notes with one wrong
let ended = null;
const p = new Player(buildPiece(findLesson('l-mary')), { mode: 'wait', hands: 'rh', on: { end: (r) => (ended = r) } });
let guard = 0, wrongDone = false;
while (!ended && guard++ < 100000) {
  p.update(0.02);
  if (p.waiting) { if (!wrongDone) { p.input(61); wrongDone = true; } for (const n of p.currentStep.notes) p.input(n.midi); }
}
console.log('wait mode:', ended && `${ended.correct} correct, ${ended.wrong} wrong, ${ended.stars} stars`);
// play mode: hit on time with a 50ms jitter, miss 3 notes
ended = null;
const q = new Player(buildPiece(findLesson('l-ode')), { mode: 'play', hands: 'rh', latencyMs: 0, on: { end: (r) => (ended = r) } });
const notes = q.piece.notes; let i = 0; guard = 0;
while (!ended && guard++ < 100000) {
  q.update(0.01);
  while (i < notes.length && q.beat >= notes[i].t + 0.05 * q.bps) { if (i % 10 !== 3) q.input(notes[i].midi); i++; }
}
console.log('play mode:', ended && `${ended.perfect} perfect, ${ended.good} good, ${ended.miss} miss of ${ended.total}, ${ended.stars} stars`);
// both hands chord song, wait mode, chordCheck path
ended = null;
const c = new Player(buildPiece(findLesson('b-mary')), { mode: 'wait', hands: 'both', on: { end: (r) => (ended = r) } });
guard = 0;
while (!ended && guard++ < 100000) {
  c.update(0.02);
  if (c.waiting) { const mids = c.currentStep.notes.map((n) => n.midi); c.chordCheck((want) => want.filter((m) => mids.includes(m))); }
}
console.log('chords+both hands wait mode:', ended && `${ended.correct}/${c.steps.length} steps, ${ended.stars} stars`);
// LH only on a both-hands song, auto RH
let autos = 0; ended = null;
const l = new Player(buildPiece(findLesson('b-ode')), { mode: 'wait', hands: 'lh', on: { end: (r) => (ended = r), auto: () => autos++ } });
guard = 0;
while (!ended && guard++ < 100000) { l.update(0.02); if (l.waiting) for (const n of l.currentStep.notes) l.input(n.midi); }
console.log('left hand only:', ended && `${ended.correct} steps, ${autos} right-hand notes auto-played`);
