// Music helpers: note names, frequencies, song parsing and automatic fingering.
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const WHITE_OF_PC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

export function noteToMidi(name) {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name.trim());
  if (!m) throw new Error('Bad note: ' + name);
  const letter = m[1].toUpperCase();
  let pc = PC[letter] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return (parseInt(m[3], 10) + 1) * 12 + pc;
}
export const midiToName = (m) => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export const midiToLetter = (m) => NOTE_NAMES[((m % 12) + 12) % 12];
export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const freqToMidiFloat = (f) => 69 + 12 * Math.log2(f / 440);
export const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
/** Diatonic (white-key) index: C-1 = 0, D-1 = 1 ... black keys share the index of the white key below. */
export const whiteIndex = (m) => Math.floor(m / 12) * 7 + WHITE_OF_PC[((m % 12) + 12) % 12];
/** Do-Re-Mi names, handy for kids in many countries. */
const SOLFEGE = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
export const midiToSolfege = (m) => SOLFEGE[((m % 12) + 12) % 12];

/**
 * Parse one hand's track.
 * Tokens (space separated, '|' bar marks are ignored):
 *   C4           quarter note (1 beat)
 *   C4:2         2 beats
 *   C4:0.5@3     half beat, finger 3
 *   C4+E4+G4:4@1+3+5   chord
 *   R:2          rest
 *   T=C4         put the thumb on this key (hand position for automatic fingering)
 */
export function parseTrack(text, hand) {
  const events = [];
  let t = 0;
  let thumb = null; // white index of thumb
  for (const raw of text.split(/\s+/)) {
    const tok = raw.trim();
    if (!tok || tok === '|') continue;
    if (tok.startsWith('T=')) { thumb = whiteIndex(noteToMidi(tok.slice(2))); continue; }
    let [body, fingerPart] = tok.split('@');
    let [notesPart, durPart] = body.split(':');
    const dur = durPart ? parseFloat(durPart) : 1;
    if (notesPart.toUpperCase() === 'R') { t += dur; continue; }
    const midis = notesPart.split('+').map(noteToMidi);
    let fingers = fingerPart ? fingerPart.split('+').map(Number) : null;
    if (!fingers) {
      fingers = [];
      if (thumb == null) thumb = whiteIndex(hand === 'rh' ? Math.min(...midis) : Math.max(...midis));
      for (const m of midis) {
        const w = whiteIndex(m);
        let f = hand === 'rh' ? w - thumb + 1 : thumb - w + 1;
        if (f < 1) { thumb = w; f = 1; }
        if (f > 5) { thumb = hand === 'rh' ? w - 4 : w + 4; f = 5; }
        fingers.push(f);
      }
    } else if (fingers.length === 1 && midis.length === 1) {
      // Explicit finger also moves the hand position for later notes.
      const w = whiteIndex(midis[0]);
      thumb = hand === 'rh' ? w - fingers[0] + 1 : w + fingers[0] - 1;
    }
    midis.forEach((m, i) => events.push({ t, dur, midi: m, finger: fingers[i] || fingers[0] || 1, hand }));
    t += dur;
  }
  return { events, length: t };
}

/** Build a playable piece from a song definition. */
export function buildPiece(song) {
  const notes = [];
  let length = 0;
  for (const hand of ['rh', 'lh']) {
    if (!song.hands[hand]) continue;
    const { events, length: len } = parseTrack(song.hands[hand], hand);
    notes.push(...events);
    length = Math.max(length, len);
  }
  notes.sort((a, b) => a.t - b.t || a.midi - b.midi);
  notes.forEach((n, i) => (n.id = i));
  // Group into steps (all notes that start together).
  const steps = [];
  for (const n of notes) {
    const last = steps[steps.length - 1];
    if (last && Math.abs(last.t - n.t) < 1e-6) last.notes.push(n);
    else steps.push({ t: n.t, notes: [n] });
  }
  const mids = notes.map((n) => n.midi);
  const beatsPerBar = song.beatsPerBar || 4;
  return {
    song, notes, steps, length, beatsPerBar,
    bars: Math.ceil(length / beatsPerBar),
    minMidi: Math.min(...mids), maxMidi: Math.max(...mids),
    hasLH: notes.some((n) => n.hand === 'lh'), hasRH: notes.some((n) => n.hand === 'rh'),
  };
}

/** Keyboard range (white-key aligned) that shows a piece comfortably. */
export function rangeFor(minMidi, maxMidi, minWhite = 15) {
  let lo = minMidi - 2, hi = maxMidi + 2;
  while (isBlack(lo)) lo--;
  while (isBlack(hi)) hi++;
  // start on a C or F when close, looks tidy
  while (whiteIndex(hi) - whiteIndex(lo) + 1 < minWhite) {
    if ((whiteIndex(hi) - whiteIndex(lo)) % 2) { hi++; while (isBlack(hi)) hi++; }
    else { lo--; while (isBlack(lo)) lo--; }
  }
  return [lo, hi];
}
