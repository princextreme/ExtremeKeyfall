// Profiles, progress, streaks and settings, saved in the browser (localStorage).
const KEY = 'extreme-keyfall:v1';
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

const defaults = () => ({
  profiles: [],
  current: null,
  settings: { sensitivity: 0.7, v: 2, latencyMs: 120, octaveFriendly: false, noteLabels: 'letters', view: 'falling', volume: 0.8, dailyGoalMin: 10, unlockAll: false, inputMode: 'auto' },
});

let state;
try { state = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); state.settings = Object.assign(defaults().settings, state.settings); }
catch { state = defaults(); }
// v2: the microphone got more sensitive by default
if ((state.settings.v || 1) < 2) { state.settings.sensitivity = Math.max(state.settings.sensitivity, 0.7); state.settings.v = 2; }

export const save = () => localStorage.setItem(KEY, JSON.stringify(state));
export const settings = () => state.settings;
export function setSetting(k, v) { state.settings[k] = v; save(); }
export const profiles = () => state.profiles;
export const current = () => state.profiles.find((p) => p.id === state.current) || null;
export function selectProfile(id) { state.current = id; save(); }
export function addProfile(name, avatar) {
  const p = { id: 'p' + Date.now().toString(36), name, avatar, created: Date.now(), progress: {}, practice: {}, xp: 0, badges: [], games: {} };
  state.profiles.push(p); state.current = p.id; save(); return p;
}
export function deleteProfile(id) {
  state.profiles = state.profiles.filter((p) => p.id !== id);
  if (state.current === id) state.current = state.profiles[0]?.id || null;
  save();
}
export function resetProgress(id) {
  const p = state.profiles.find((x) => x.id === id);
  if (p) { p.progress = {}; p.practice = {}; p.xp = 0; p.badges = []; p.games = {}; save(); }
}

export function addPractice(seconds) {
  const p = current(); if (!p || seconds <= 0) return;
  const d = today();
  p.practice[d] = (p.practice[d] || 0) + seconds;
  save();
}
export const practiceToday = () => (current()?.practice[today()] || 0);
export function streak(p = current()) {
  if (!p) return 0;
  let n = 0; const d = new Date();
  const key = (x) => x.toLocaleDateString('en-CA');
  if (!(p.practice[key(d)] >= 30)) d.setDate(d.getDate() - 1); // today not done yet: count from yesterday
  while (p.practice[key(d)] >= 30) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function lastDays(n = 7, p = current()) {
  const out = []; const d = new Date(); d.setDate(d.getDate() - (n - 1));
  for (let i = 0; i < n; i++) { const k = d.toLocaleDateString('en-CA'); out.push({ day: k, sec: p?.practice[k] || 0, label: d.toLocaleDateString(undefined, { weekday: 'short' }) }); d.setDate(d.getDate() + 1); }
  return out;
}

export const stars = (lessonId, p = current()) => p?.progress[lessonId]?.stars || 0;
export const totalStars = (p = current()) => Object.values(p?.progress || {}).reduce((a, r) => a + (r.stars || 0), 0);

/** Record a result; returns list of new badges. */
export function recordResult(lessonId, { stars: s, accuracy, mode, hands }) {
  const p = current(); if (!p) return [];
  const r = p.progress[lessonId] || { stars: 0, best: 0, plays: 0 };
  r.plays++; r.last = Date.now();
  r.stars = Math.max(r.stars, s); r.best = Math.max(r.best, Math.round(accuracy * 100));
  p.progress[lessonId] = r;
  p.xp += 5 + s * 10;
  const nb = [];
  const give = (id) => { if (!p.badges.includes(id)) { p.badges.push(id); nb.push(id); } };
  give('first-song');
  if (s === 3) give('three-stars');
  if (hands === 'both' && s >= 1) give('both-hands');
  if (mode === 'play' && s === 3) give('rhythm-star');
  if (streak(p) >= 3) give('streak-3');
  if (streak(p) >= 7) give('streak-7');
  if (totalStars(p) >= 30) give('star-30');
  save();
  return nb;
}
export function recordGame(game, score) {
  const p = current(); if (!p) return [];
  p.games[game] = Math.max(p.games[game] || 0, score);
  p.xp += score;
  const nb = [];
  if (score >= 10 && !p.badges.includes(game + '-10')) { p.badges.push(game + '-10'); nb.push(game + '-10'); }
  save();
  return nb;
}
export const BADGES = {
  'first-song': ['🎉', 'First Song', 'Finished your first song'],
  'three-stars': ['🌟', 'Superstar', 'Got 3 stars on a song'],
  'both-hands': ['🙌', 'Two Hands', 'Played with both hands'],
  'rhythm-star': ['🥁', 'Rhythm Star', '3 stars in Play-along mode'],
  'streak-3': ['🔥', 'On Fire', 'Practised 3 days in a row'],
  'streak-7': ['🏆', 'Week Champion', 'Practised 7 days in a row'],
  'star-30': ['💫', 'Star Collector', 'Collected 30 stars'],
  'notes-10': ['🕵️', 'Note Detective', 'Scored 10 in Note Detective'],
  'ear-10': ['👂', 'Super Ears', 'Scored 10 in Ear Ninja'],
  'keys-10': ['🔎', 'Key Finder', 'Scored 10 in Key Finder'],
};
