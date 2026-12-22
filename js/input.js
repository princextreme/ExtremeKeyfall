// One place where every kind of input (microphone, MIDI keyboard, screen keys, computer keys) arrives.
import { MicInput } from './pitch.js?v=4';
import * as audio from './audio.js?v=4';
import { settings } from './store.js?v=4';

const listeners = new Set();
export const onNote = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
function emit(midi, source, extra = {}) {
  const time = audio.getCtx().currentTime;
  for (const fn of [...listeners]) fn({ midi, source, time, ...extra });
}

// ---- Microphone ----
const onsetListeners = new Set();
/** Called whenever the microphone hears a key being struck (even if its pitch is unclear). */
export const onMicOnset = (fn) => { onsetListeners.add(fn); return () => onsetListeners.delete(fn); };
export const mic = { input: null, status: 'off', error: '' };
export async function startMic() {
  if (mic.status === 'on') return true;
  if (!navigator.mediaDevices?.getUserMedia) { mic.status = 'unsupported'; mic.error = 'This browser cannot use the microphone. Try Chrome or Safari over https.'; return false; }
  try {
    const ctx = audio.getCtx();
    mic.input = mic.input || new MicInput(ctx);
    mic.input.sensitivity = settings().sensitivity;
    await mic.input.start();
    mic.input.on((e) => {
      if (e.type === 'onset') { if (!audio.anySelfSounding()) for (const fn of onsetListeners) fn(e); return; }
      if (audio.isSelfSounding(e.midi)) return; // that was the app's own sound
      emit(e.midi, 'mic', { time: e.time, clarity: e.clarity });
    });
    mic.status = 'on';
    return true;
  } catch (err) {
    mic.status = 'denied';
    mic.error = err && err.name === 'NotAllowedError' ? 'Microphone permission was blocked. Allow it in the browser address bar and try again.' : 'Could not start the microphone: ' + (err?.message || err);
    return false;
  }
}
export function stopMic() { if (mic.input) { mic.input.stop(); mic.input.listeners.clear(); } mic.status = 'off'; }
export function setSensitivity(v) { if (mic.input) mic.input.sensitivity = v; }

// ---- MIDI keyboards ----
export const midi = { status: 'off', devices: [] };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
/**
 * Connect MIDI keyboards. With ask=false (the default) this never shows a permission
 * prompt: it only connects when the browser already allowed MIDI. The Mic & Keyboard
 * screen's "Find my keyboard" button asks.
 */
export async function startMidi({ ask = false } = {}) {
  if (!navigator.requestMIDIAccess) { midi.status = 'unsupported'; return false; }
  if (midi.status === 'on') return true;
  if (!ask) {
    try {
      const perm = await withTimeout(navigator.permissions.query({ name: 'midi' }), 800);
      if (perm.state !== 'granted') return false;
    } catch { return false; }
  }
  try {
    const access = await withTimeout(navigator.requestMIDIAccess(), ask ? 60000 : 1500);
    const hook = () => {
      midi.devices = [];
      access.inputs.forEach((inp) => {
        midi.devices.push(inp.name);
        inp.onmidimessage = (msg) => {
          const [st, note, vel] = msg.data;
          const cmd = st & 0xf0;
          if (cmd === 0x90 && vel > 0) emit(note, 'midi', { velocity: vel / 127 });
          else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) for (const fn of offListeners) fn({ midi: note, source: 'midi' });
        };
      });
      midi.status = midi.devices.length ? 'on' : 'none';
      for (const fn of deviceListeners) fn();
    };
    access.onstatechange = hook;
    hook();
    return midi.devices.length > 0;
  } catch (e) { midi.status = e && e.message === 'timeout' ? 'off' : 'denied'; return false; }
}
const offListeners = new Set();
const deviceListeners = new Set();
export const onNoteOff = (fn) => { offListeners.add(fn); return () => offListeners.delete(fn); };
export const onDevices = (fn) => { deviceListeners.add(fn); return () => deviceListeners.delete(fn); };

// ---- Screen and computer keyboard ----
export function pressKey(m, source = 'screen') {
  audio.playNote(m, { velocity: 0.75, dur: 0.5 });
  emit(m, source);
}
const KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17 };
let octave = 4;
export const computerKeys = { enabled: true };
window.addEventListener('keydown', (ev) => {
  if (!computerKeys.enabled || ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;
  const k = ev.key.toLowerCase();
  if (k === 'z') { octave = Math.max(1, octave - 1); return; }
  if (k === 'x') { octave = Math.min(7, octave + 1); return; }
  if (k in KEYMAP) { ev.preventDefault(); pressKey((octave + 1) * 12 + KEYMAP[k], 'computer'); }
});
