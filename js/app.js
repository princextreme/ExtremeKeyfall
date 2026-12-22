// Extreme Keyfall — screens and navigation.
import { COURSE, ALL_LESSONS, findLesson } from './songs.js?v=4';
import { buildPiece, rangeFor, midiToName, midiToLetter, whiteIndex, isBlack, midiToSolfege } from './music.js?v=4';
import * as audio from './audio.js?v=4';
import * as input from './input.js?v=4';
import * as store from './store.js?v=4';
import { Player } from './player.js?v=4';
import { drawFalling, drawSheet, fitCanvas } from './views.js?v=4';
import { layoutKeys, drawKeyboard, hitTest, HAND_COLORS, shade } from './keyboard.js?v=4';
import { handsSVG } from './hands.js?v=4';

const app = document.getElementById('app');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AVATARS = ['🦊', '🐼', '🐯', '🦄', '🐸', '🐵', '🐧', '🐙', '🦁', '🐨', '🐰', '🐲'];

let cleanup = [];
function onLeave(fn) { cleanup.push(fn); }

export function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}

function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

function route() {
  cleanup.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  cleanup = [];
  const [, name = '', arg = ''] = location.hash.split('/');
  if (!store.current() && name !== 'profiles') return screens.profiles();
  const fn = screens[name] || screens.home;
  window.scrollTo(0, 0);
  fn(decodeURIComponent(arg));
}
window.addEventListener('hashchange', route);

function topbar(title, back = '#/home', extra = '') {
  const p = store.current();
  return `<header class="topbar">
    <a class="btn-icon" href="${back}" aria-label="Back">‹</a>
    <h1>${title}</h1>
    <div class="topbar-right">${extra}${p ? `<span class="chip">🔥 ${store.streak()}</span><span class="chip">⭐ ${store.totalStars()}</span>` : ''}</div>
  </header>`;
}

function starsHTML(n, max = 3) { return `<span class="stars">${'★'.repeat(n)}<span class="dim">${'★'.repeat(max - n)}</span></span>`; }

function confetti() {
  const box = document.createElement('div'); box.className = 'confetti';
  const colors = ['#ff7ab6', '#ffd23f', '#4fa8ff', '#4fdc8a', '#c18cff'];
  for (let i = 0; i < 80; i++) {
    const s = document.createElement('i');
    s.style.left = Math.random() * 100 + 'vw';
    s.style.background = colors[i % colors.length];
    s.style.animationDelay = Math.random() * 0.6 + 's';
    s.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3500);
}

function stopListening() { input.stopMic(); }

const screens = {};

// ---------------- Profiles ----------------
screens.profiles = () => {
  stopListening();
  const ps = store.profiles();
  let avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
  app.innerHTML = `
  <div class="screen center-screen">
    <div class="logo-big"><span class="logo-keys">🎹</span><div><div class="brand">Extreme <b>Keyfall</b></div><div class="tagline">Learn piano the fun way</div></div></div>
    ${ps.length ? `<h2>Who's playing today?</h2><div class="profile-grid">${ps.map((p) => `
      <button class="profile-card" data-id="${p.id}"><span class="avatar">${p.avatar}</span><span>${esc(p.name)}</span><small>⭐ ${store.totalStars(p)} · 🔥 ${store.streak(p)}</small></button>`).join('')}
      <button class="profile-card add" id="add-btn"><span class="avatar">＋</span><span>New player</span></button></div>` : ''}
    <form class="new-profile ${ps.length ? 'hidden' : ''}" id="new-form">
      <h2>${ps.length ? 'New player' : "Hi! What's your name?"}</h2>
      <input id="pname" maxlength="16" placeholder="Your name" autocomplete="off" required>
      <div class="avatar-pick">${AVATARS.map((a) => `<button type="button" class="av ${a === avatar ? 'sel' : ''}" data-a="${a}">${a}</button>`).join('')}</div>
      <button class="btn big primary" type="submit">Let's play! 🎵</button>
    </form>
  </div>`;
  $$('.profile-card[data-id]').forEach((b) => (b.onclick = () => { store.selectProfile(b.dataset.id); go('#/home'); }));
  $('#add-btn') && ($('#add-btn').onclick = () => { $('#new-form').classList.remove('hidden'); $('#pname').focus(); });
  $$('.av').forEach((b) => (b.onclick = () => { avatar = b.dataset.a; $$('.av').forEach((x) => x.classList.toggle('sel', x === b)); }));
  $('#new-form').onsubmit = (e) => { e.preventDefault(); const n = $('#pname').value.trim(); if (!n) return; store.addProfile(n, avatar); go('#/home'); };
};

// ---------------- Home ----------------
function nextLesson() {
  for (const l of ALL_LESSONS) if (!store.stars(l.id)) return l;
  return ALL_LESSONS[ALL_LESSONS.length - 1];
}
screens.home = () => {
  stopListening();
  const p = store.current();
  const goalSec = store.settings().dailyGoalMin * 60;
  const today = store.practiceToday();
  const pct = Math.min(1, today / goalSec);
  const nl = nextLesson();
  app.innerHTML = `
  <div class="screen">
    <header class="home-head">
      <button class="who" id="who"><span class="avatar">${p.avatar}</span><span><small>Hello,</small><b>${esc(p.name)}</b></span></button>
      <div class="brand small">Extreme <b>Keyfall</b></div>
      <div class="topbar-right"><span class="chip">🔥 ${store.streak()} day${store.streak() === 1 ? '' : 's'}</span><span class="chip">⭐ ${store.totalStars()}</span><span class="chip">💎 ${p.xp} XP</span></div>
    </header>
    <section class="hero" style="--c:${nl.color}">
      <div class="goal-ring" style="--p:${pct}"><div><b>${Math.floor(today / 60)}</b><small>/ ${store.settings().dailyGoalMin} min</small></div></div>
      <div class="hero-text">
        <small>${pct >= 1 ? 'Daily goal done! 🎉' : 'Next lesson'}</small>
        <h2>${nl.emoji} ${esc(nl.title)}</h2>
        <p>${esc(nl.unitTitle)}</p>
        <a class="btn big primary" href="#/lesson/${nl.id}">▶ Continue</a>
      </div>
    </section>
    <nav class="tiles">
      <a class="tile" href="#/course" style="--c:#ff7ab6"><span>🗺️</span><b>Lessons</b><small>Step-by-step course</small></a>
      <a class="tile" href="#/songs" style="--c:#ffd23f"><span>🎵</span><b>Songs</b><small>Play any song</small></a>
      <a class="tile" href="#/games" style="--c:#4fdc8a"><span>🎮</span><b>Games</b><small>Notes & ear training</small></a>
      <a class="tile" href="#/free" style="--c:#4fa8ff"><span>🎹</span><b>Free Play</b><small>Play & record</small></a>
      <a class="tile" href="#/mic" style="--c:#c18cff"><span>🎤</span><b>Mic & Keyboard</b><small>Set up listening</small></a>
      <a class="tile" href="#/badges" style="--c:#ffb347"><span>🏅</span><b>Badges</b><small>${p.badges.length} earned</small></a>
      <a class="tile" href="#/parents" style="--c:#8a86a8"><span>👪</span><b>Parents</b><small>Progress & settings</small></a>
    </nav>
  </div>`;
  $('#who').onclick = () => go('#/profiles');
};

// ---------------- Course map ----------------
function unlocked(lessonId) {
  if (store.settings().unlockAll) return true;
  const i = ALL_LESSONS.findIndex((l) => l.id === lessonId);
  return i <= 0 || store.stars(ALL_LESSONS[i - 1].id) > 0;
}
screens.course = () => {
  stopListening();
  app.innerHTML = `<div class="screen">${topbar('Lessons')}
    <div class="course">${COURSE.map((u) => `
      <section class="unit" style="--c:${u.color}">
        <div class="unit-head"><span class="unit-emoji">${u.emoji}</span><div><h2>${esc(u.title)}</h2><p>${esc(u.intro)}</p></div></div>
        <div class="path">${u.lessons.map((l, i) => {
          const open = unlocked(l.id), st = store.stars(l.id);
          return `<a class="node ${open ? '' : 'locked'} ${st ? 'done' : ''}" ${open ? `href="#/lesson/${l.id}"` : ''} style="--i:${i}">
            <span class="node-btn">${open ? l.emoji : '🔒'}</span><span class="node-title">${esc(l.title)}</span>${starsHTML(st)}</a>`;
        }).join('')}</div>
      </section>`).join('')}</div></div>`;
};

// ---------------- Song library ----------------
screens.songs = () => {
  stopListening();
  app.innerHTML = `<div class="screen">${topbar('Songs')}
    <div class="song-filter"><input id="q" placeholder="🔍 Find a song"></div>
    <div class="song-grid">${ALL_LESSONS.map((l) => `
      <a class="song-card" href="#/lesson/${l.id}" data-t="${esc(l.title.toLowerCase())}" style="--c:${l.color}">
        <span class="song-emoji">${l.emoji}</span><b>${esc(l.title)}</b>
        <small>${esc(l.unitTitle)} · ${l.hands.rh && l.hands.lh ? '🙌 Both hands' : l.hands.lh ? '🤚 Left hand' : '✋ Right hand'}</small>${starsHTML(store.stars(l.id))}</a>`).join('')}
    </div></div>`;
  $('#q').oninput = (e) => { const q = e.target.value.toLowerCase(); $$('.song-card').forEach((c) => (c.style.display = c.dataset.t.includes(q) ? '' : 'none')); };
};

// ---------------- Lesson intro ----------------
screens.lesson = (id) => {
  stopListening();
  const l = findLesson(id); if (!l) return go('#/home');
  const piece = buildPiece(l);
  const first = piece.steps[0].notes;
  const lit = { rh: new Set(first.filter((n) => n.hand === 'rh').map((n) => n.finger)), lh: new Set(first.filter((n) => n.hand === 'lh').map((n) => n.finger)) };
  const both = piece.hasRH && piece.hasLH;
  app.innerHTML = `<div class="screen">${topbar(esc(l.title), '#/course')}
    <div class="lesson-intro" style="--c:${l.color}">
      <div class="intro-card">
        <div class="intro-emoji">${l.emoji}</div>
        <h2>${esc(l.title)}</h2>
        <p class="tip">💡 ${esc(l.tip)}</p>
        <div class="intro-hands">${handsSVG(lit, { rh: piece.hasRH, lh: piece.hasLH })}</div>
        <p class="first-note">First note${first.length > 1 ? 's' : ''}: ${first.map((n) => `<b style="color:${HAND_COLORS[n.hand]}">${midiToName(n.midi)}</b> with finger <b>${n.finger}</b>`).join(', ')}</p>
      </div>
      <div class="intro-actions">
        <a class="mode-card" href="#/play/${l.id}?mode=listen"><span>👂</span><b>Listen first</b><small>Hear how it goes</small></a>
        <a class="mode-card main" href="#/play/${l.id}?mode=wait${both ? '&hands=rh' : ''}"><span>🐢</span><b>Learn it</b><small>${both ? 'Right hand first — the' : 'The'} song waits for you</small></a>
        <a class="mode-card" href="#/play/${l.id}?mode=play"><span>🚀</span><b>Play along</b><small>Keep up with the beat</small></a>
      </div>
      <p class="best">${store.stars(l.id) ? `Your best: ${starsHTML(store.stars(l.id))} · ${store.current().progress[l.id].best}%` : 'Not played yet — you can do it!'}</p>
    </div></div>`;
};

// ---------------- Player ----------------
screens.play = (arg) => {
  const [id, qs = ''] = arg.split('?');
  const params = new URLSearchParams(qs);
  const l = findLesson(id); if (!l) return go('#/home');
  const set = store.settings();
  const piece = buildPiece(l);
  const both = piece.hasRH && piece.hasLH;
  const st = {
    mode: params.get('mode') || 'wait',
    hands: params.get('hands') || (both ? 'both' : piece.hasRH ? 'rh' : 'lh'),
    tempo: parseFloat(params.get('tempo') || (params.get('mode') === 'play' ? '0.8' : '1')),
    view: set.view, labels: set.noteLabels, metronome: false, loop: null,
  };
  const range = rangeFor(piece.minMidi, piece.maxMidi, 15);
  app.innerHTML = `<div class="screen player-screen">
    <header class="player-bar">
      <a class="btn-icon" href="#/lesson/${l.id}" aria-label="Back">‹</a>
      <div class="ptitle"><b>${l.emoji} ${esc(l.title)}</b><small id="pstatus">Ready</small></div>
      <div class="seg" id="mode-seg">
        <button data-v="wait" title="The song waits for the right note">🐢 Learn</button><button data-v="play" title="Play in time">🚀 Play</button><button data-v="listen" title="Just listen">👂 Listen</button>
      </div>
      ${both ? `<div class="seg" id="hand-seg"><button data-v="lh">🤚 L</button><button data-v="both">🙌 Both</button><button data-v="rh">✋ R</button></div>` : ''}
      <label class="tempo">🐌<input type="range" id="tempo" min="0.4" max="1.3" step="0.05" value="${st.tempo}"><span id="tempo-v"></span></label>
      <button class="btn-icon" id="more-btn" title="More options">⚙️</button>
    </header>
    <div class="more-panel hidden" id="more">
      <button class="pill" id="view-btn"></button>
      <button class="pill" id="label-btn"></button>
      <button class="pill" id="metro-btn"></button>
      <label class="pill">🔁 Practice bars <select id="loop-a"></select> to <select id="loop-b"></select></label>
      <button class="pill" id="loop-btn">Loop off</button>
    </div>
    <div class="stage">
      <canvas id="view"></canvas>
      <div class="hands-overlay" id="hands"></div>
      <div class="input-chip" id="input-chip">👆 Screen</div>
      <div class="feedback" id="feedback"></div>
      <div class="start-overlay" id="start-ov">
        <button class="btn huge primary" id="start-btn">▶ Start</button>
        <p id="start-hint"></p>
      </div>
    </div>
    <div class="modal hidden" id="result"></div>
  </div>`;

  const canvas = $('#view');
  let player = null, raf = 0, last = 0, running = false, practiceAcc = 0;
  const flash = new Map();
  let lastMicOnset = -1;
  const scene = { piece, beat: 0, range, hands: new Set(), results: new Map(), targets: new Map(), flash, labels: st.labels, waiting: false, countdown: 0, currentIds: new Set() };

  function makePlayer() {
    player = new Player(piece, {
      mode: st.mode, hands: st.hands, tempo: st.tempo, latencyMs: set.latencyMs, octaveFriendly: set.octaveFriendly,
      metronome: st.metronome, loop: st.loop,
      on: {
        auto: (n, dur) => { audio.playNote(n.midi, { velocity: 0.55, dur: Math.max(0.15, dur * 0.95) }); flash.set(n.midi, { color: shade(HAND_COLORS[n.hand], 0.35), until: performance.now() + dur * 900 }); },
        countTick: (n, accent) => { audio.click(accent); scene.countdown = Math.ceil(n); setTimeout(() => { if (scene.countdown === Math.ceil(n)) scene.countdown = 0; }, 450); },
        click: (accent) => audio.click(accent),
        step: () => updateHands(),
        miss: () => feedback('miss'),
        loop: () => { feedback('again'); player.reset(); },
        end: (r) => finish(r),
      },
    });
    scene.hands = player.hands;
    scene.results = player.results;
    updateHands();
  }
  function updateHands() {
    const cur = player?.currentStep;
    const lit = { rh: new Set(), lh: new Set() };
    if (cur && st.mode !== 'listen') for (const n of cur.notes) if (player.pending.has(n.id) || st.mode === 'play') lit[n.hand].add(n.finger);
    $('#hands').innerHTML = handsSVG(lit, { rh: piece.hasRH, lh: piece.hasLH });
  }
  function feedback(kind) {
    const el = $('#feedback');
    const words = { perfect: ['Perfect!', 'Great!', 'Super!', 'Yes!'], miss: ['Missed', 'Oops'], wrong: ['Try again', 'Not that one', 'Oops!'], again: ['Again!'] }[kind] || [kind];
    el.textContent = words[Math.floor(Math.random() * words.length)];
    el.className = 'feedback show ' + kind;
    clearTimeout(feedback.t); feedback.t = setTimeout(() => (el.className = 'feedback'), 600);
  }

  // UI controls
  const syncControls = () => {
    $$('#mode-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.mode));
    $$('#hand-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.hands));
    $('#tempo-v').textContent = Math.round(st.tempo * 100) + '%';
    $('#view-btn').textContent = st.view === 'falling' ? '🎼 Show sheet music' : '🌧️ Show falling notes';
    $('#label-btn').textContent = { letters: '🔤 Names: C D E', solfege: '🔤 Names: Do Re Mi', off: '🔤 Names: off' }[st.labels];
    $('#metro-btn').textContent = st.metronome ? '🥁 Metronome on' : '🥁 Metronome off';
    $('#loop-btn').textContent = st.loop ? 'Loop on' : 'Loop off';
    $('#start-hint').innerHTML = {
      wait: 'The song waits until you play the right key. 🐢',
      play: 'Play each note when it reaches the line. Ready?',
      listen: 'Sit back and listen — watch the fingers!',
    }[st.mode];
  };
  const restart = () => { stop(); makePlayer(); scene.beat = player.beat; $('#start-ov').classList.remove('hidden'); $('#pstatus').textContent = 'Ready'; draw(); };
  $$('#mode-seg button').forEach((b) => (b.onclick = () => { st.mode = b.dataset.v; syncControls(); restart(); }));
  $$('#hand-seg button').forEach((b) => (b.onclick = () => { st.hands = b.dataset.v; syncControls(); restart(); }));
  $('#tempo').oninput = (e) => { st.tempo = parseFloat(e.target.value); if (player) player.tempo = st.tempo; syncControls(); };
  $('#more-btn').onclick = () => $('#more').classList.toggle('hidden');
  $('#view-btn').onclick = () => { st.view = st.view === 'falling' ? 'sheet' : 'falling'; store.setSetting('view', st.view); syncControls(); draw(); };
  $('#label-btn').onclick = () => { st.labels = { letters: 'solfege', solfege: 'off', off: 'letters' }[st.labels]; scene.labels = st.labels; store.setSetting('noteLabels', st.labels); syncControls(); draw(); };
  $('#metro-btn').onclick = () => { st.metronome = !st.metronome; if (player) player.metronome = st.metronome; syncControls(); };
  const bars = piece.bars;
  $('#loop-a').innerHTML = Array.from({ length: bars }, (_, i) => `<option value="${i}">${i + 1}</option>`).join('');
  $('#loop-b').innerHTML = Array.from({ length: bars }, (_, i) => `<option value="${i}" ${i === Math.min(bars - 1, 1) ? 'selected' : ''}>${i + 1}</option>`).join('');
  $('#loop-btn').onclick = () => {
    if (st.loop) st.loop = null;
    else {
      let a = +$('#loop-a').value, b = +$('#loop-b').value;
      if (b < a) [a, b] = [b, a];
      st.loop = [a * piece.beatsPerBar, Math.min(piece.length, (b + 1) * piece.beatsPerBar)];
    }
    syncControls(); restart();
  };

  // Input
  async function setupInput() {
    const chip = $('#input-chip');
    if (input.midi.status !== 'on') await input.startMidi();
    if (input.midi.status === 'on') { chip.textContent = '🎹 ' + input.midi.devices[0]; chip.className = 'input-chip ok'; return; }
    if (set.inputMode === 'screen') { chip.textContent = '👆 Screen keys'; return; }
    const ok = await input.startMic();
    if (ok) { chip.textContent = '🎤 Listening'; chip.className = 'input-chip ok'; }
    else { chip.textContent = '👆 Screen keys (mic off)'; chip.className = 'input-chip warn'; toast(input.mic.error, 4000); }
  }
  const heardChip = (txt) => { const c = $('#input-chip'); if (c && input.mic.status === 'on') { c.textContent = '🎤 ' + txt; c.className = 'input-chip ok pulse'; clearTimeout(heardChip.t); heardChip.t = setTimeout(() => (c.className = 'input-chip ok'), 250); } };
  let micOnsetId = 0;
  const offOnset = input.onMicOnset(() => { lastMicOnset = performance.now(); micOnsetId++; micCheck(); });
  onLeave(offOnset);
  // Ask the mic whether the notes we are waiting for were just struck.
  function micCheck() {
    if (!player || !running || input.mic.status !== 'on') return;
    const since = input.mic.input.sinceOnset();
    if (since > 0.45) return;
    if (player.mode === 'wait' && player.currentStep && player.pending.size) {
      const before = player.stepIdx, cur = player.currentStep;
      player.chordCheck((w) => input.mic.input.struckNotes(w));
      if (player.stepIdx !== before) {
        for (const n of cur.notes) flash.set(n.midi, { color: '#2fbf71', until: performance.now() + 250 });
        heardChip('Heard ' + cur.notes.map((n) => midiToName(n.midi)).join(' + ') + ' ✓');
        updateHands();
      }
    } else if (player.mode === 'play') {
      const got = player.micStrike((w) => input.mic.input.struckNotes(w), since, micOnsetId);
      if (got) { feedback('perfect'); heardChip('Heard it ✓'); updateHands(); }
    }
  }
  const offNote = input.onNote((e) => {
    if (!player || !running) return;
    if (e.source === 'mic') { lastMicOnset = performance.now(); heardChip('Heard ' + midiToName(e.midi)); micCheck(); }
    const ago = Math.max(0, audio.getCtx().currentTime - e.time);
    const r = player.input(e.midi, { ago, source: e.source, clarity: e.clarity ?? 1 });
    if (r === 'ok') { flash.set(e.midi, { color: '#2fbf71', until: performance.now() + 250 }); if (st.mode === 'play') feedback('perfect'); }
    else if (r === 'wrong') { flash.set(e.midi, { color: '#e8457a', until: performance.now() + 350 }); feedback('wrong'); }
    updateHands();
  });
  onLeave(offNote);

  // Screen keyboard (pointer on canvas)
  const down = new Map();
  canvas.addEventListener('pointerdown', (ev) => {
    if (!scene.layout) return;
    const r = canvas.getBoundingClientRect();
    const m = hitTest(scene.layout, scene.kbRect, ev.clientX - r.left, ev.clientY - r.top);
    if (m != null) { down.set(ev.pointerId, m); input.pressKey(m); flash.set(m, flash.get(m) || { color: '#d6d2f0', until: performance.now() + 200 }); }
  });

  function loop(ts) {
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    if (running && player) {
      player.update(dt);
      practiceAcc += dt;
      if (practiceAcc > 10) { store.addPractice(practiceAcc); practiceAcc = 0; }
      // keep listening for the expected notes for a moment after each key strike
      if (performance.now() - lastMicOnset < 450) micCheck();
      scene.beat = player.beat; scene.waiting = player.waiting && player.pending.size > 0;
      scene.targets = player.targets(); scene.currentIds = player.currentIds();
      $('#pstatus').textContent = player.beat < player.startBeat ? 'Get ready…' : scene.waiting ? 'Your turn! Play the lit key' : `Bar ${Math.max(1, Math.floor(player.beat / piece.beatsPerBar) + 1)} of ${piece.bars}`;
    }
    draw();
    raf = requestAnimationFrame(loop);
  }
  function draw() {
    if (!player) return;
    scene.beat = player.beat;
    scene.loop = st.loop;
    scene.visibleBeats = Math.max(3.5, 5 * Math.min(1.4, (piece.song.bpm / 90)));
    if (!running) scene.targets = player.targets();
    (st.view === 'sheet' ? drawSheet : drawFalling)(canvas, scene);
  }
  function stop() { running = false; if (practiceAcc) { store.addPractice(practiceAcc); practiceAcc = 0; } }
  $('#start-btn').onclick = async () => {
    audio.getCtx();
    $('#start-btn').disabled = true;
    if (st.mode !== 'listen') { $('#start-hint').textContent = '🎤 If the browser asks to use the microphone, press Allow.'; await setupInput(); }
    $('#start-btn').disabled = false;
    $('#start-ov').classList.add('hidden');
    $('#more').classList.add('hidden');
    makePlayer(); running = true;
  };
  function finish(r) {
    stop();
    if (st.mode === 'listen') { $('#start-ov').classList.remove('hidden'); $('#start-hint').textContent = 'Now try it yourself! Pick 🐢 Learn above.'; return; }
    const badges = store.recordResult(l.id, r);
    const idx = ALL_LESSONS.findIndex((x) => x.id === l.id);
    const next = ALL_LESSONS[idx + 1];
    if (r.stars >= 1) { audio.successJingle(); if (r.stars === 3) confetti(); }
    const msg = r.stars === 3 ? 'Amazing!' : r.stars === 2 ? 'Great job!' : r.stars === 1 ? 'Well done!' : 'Keep practising!';
    const detail = r.mode === 'wait'
      ? `${r.correct} notes right · ${r.wrong} slips`
      : `${r.perfect} perfect · ${r.good} good · ${r.miss} missed`;
    const tipNext = r.mode === 'wait' && r.stars >= 2 ? '<p class="hint">Next challenge: try 🚀 Play along!</p>'
      : both && st.hands !== 'both' && r.stars >= 2 ? '<p class="hint">Now try 🙌 both hands together!</p>' : '';
    $('#result').innerHTML = `<div class="modal-card">
      <div class="big-stars">${[1, 2, 3].map((i) => `<span class="${i <= r.stars ? 'on' : ''}" style="--d:${i * 0.25}s">★</span>`).join('')}</div>
      <h2>${msg}</h2><p>${Math.round(r.accuracy * 100)}% · ${detail}</p>${tipNext}
      ${badges.map((b) => `<div class="new-badge">${store.BADGES[b]?.[0] || '🏅'} New badge: <b>${store.BADGES[b]?.[1] || b}</b></div>`).join('')}
      <div class="row">
        <button class="btn" id="again">↻ Again</button>
        ${r.mode === 'wait' ? '<button class="btn" id="tryplay">🚀 Play along</button>' : ''}
        ${next ? `<a class="btn primary" href="#/lesson/${next.id}">Next ▶</a>` : '<a class="btn primary" href="#/home">Home</a>'}
      </div></div>`;
    $('#result').classList.remove('hidden');
    $('#again').onclick = () => { $('#result').classList.add('hidden'); restart(); };
    $('#tryplay') && ($('#tryplay').onclick = () => { $('#result').classList.add('hidden'); st.mode = 'play'; st.tempo = Math.min(st.tempo, 0.8); $('#tempo').value = st.tempo; syncControls(); restart(); });
  }

  syncControls();
  makePlayer();
  const ro = new ResizeObserver(() => draw()); ro.observe(canvas);
  raf = requestAnimationFrame(loop);
  onLeave(() => { cancelAnimationFrame(raf); ro.disconnect(); stop(); stopListening(); });
};

// ---------------- Simple keyboard widget (games, free play) ----------------
function keyboardWidget(canvas, range, { onKey, labels = () => 'letters' } = {}) {
  const flash = new Map();
  let targets = new Map();
  let layout = null, rect = null;
  function draw() {
    const { ctx, w, h } = fitCanvas(canvas);
    rect = { x: 4, y: 6, w: w - 8, h: h - 10 };
    layout = layoutKeys(range[0], range[1], rect.x, rect.w);
    ctx.clearRect(0, 0, w, h);
    drawKeyboard(ctx, rect, layout, { targets, flash, labels: labels() });
  }
  canvas.addEventListener('pointerdown', (ev) => {
    if (!layout) return;
    const r = canvas.getBoundingClientRect();
    const m = hitTest(layout, rect, ev.clientX - r.left, ev.clientY - r.top);
    if (m != null) { input.pressKey(m); light(m, '#d6d2f0', 180); onKey?.(m); }
  });
  let raf = requestAnimationFrame(function tick() { draw(); raf = requestAnimationFrame(tick); });
  function light(m, color, ms) { flash.set(m, { color, until: performance.now() + ms }); }
  return { light, setTargets: (t) => (targets = t), destroy: () => cancelAnimationFrame(raf), setRange: (r) => (range = r) };
}

// ---------------- Games ----------------
screens.games = () => {
  stopListening();
  const g = store.current().games;
  app.innerHTML = `<div class="screen">${topbar('Games')}
    <div class="tiles games">
      <a class="tile" href="#/game/notes" style="--c:#ff7ab6"><span>🕵️</span><b>Note Detective</b><small>Read the note, play it · best ${g.notes || 0}</small></a>
      <a class="tile" href="#/game/ear" style="--c:#4fdc8a"><span>👂</span><b>Ear Ninja</b><small>Hear it, find it · best ${g.ear || 0}</small></a>
      <a class="tile" href="#/game/keys" style="--c:#4fa8ff"><span>🔎</span><b>Key Finder</b><small>Find the key by name · best ${g.keys || 0}</small></a>
    </div>
    <p class="hint center">Games work with your real piano (microphone), a MIDI keyboard, or the keys on screen.</p></div>`;
};

const GAME_INFO = {
  notes: { title: '🕵️ Note Detective', help: 'A note appears on the staff. Play that key!' },
  ear: { title: '👂 Ear Ninja', help: 'Listen to the note, then play the same one. Any octave counts!' },
  keys: { title: '🔎 Key Finder', help: 'Find a key with this name. Any octave counts!' },
};
screens.game = (kind) => {
  const info = GAME_INFO[kind]; if (!info) return go('#/games');
  const levels = {
    notes: [['Treble: C D E F G', 60, 67], ['Treble: C to C', 60, 72], ['Bass: C to C', 48, 60], ['Both clefs', 48, 72]],
    ear: [['3 notes: C D E', 60, 64], ['5 notes: C to G', 60, 67], ['8 notes: C to C', 60, 72], ['With black keys', 60, 72]],
    keys: [['White keys', 48, 72], ['Black keys too', 48, 72]],
  }[kind];
  app.innerHTML = `<div class="screen game-screen">${topbar(info.title, '#/games')}
    <div class="game-top">
      <div class="seg" id="lvl">${levels.map((lv, i) => `<button data-i="${i}">${lv[0]}</button>`).join('')}</div>
      <div class="scorebox"><span>⏱ <b id="time">60</b></span><span>✅ <b id="score">0</b></span><span>🔥 <b id="combo">0</b></span></div>
    </div>
    <div class="game-stage">
      <canvas id="gq" class="${kind === 'notes' ? '' : 'hidden'}"></canvas>
      <div class="game-prompt ${kind === 'notes' ? 'hidden' : ''}" id="prompt"></div>
      <div class="feedback" id="feedback"></div>
      <div class="start-overlay" id="start-ov"><p>${info.help}</p><button class="btn huge primary" id="start-btn">▶ Start</button><p class="hint" id="game-input"></p></div>
    </div>
    <canvas id="kb" class="game-kb"></canvas></div>`;
  let lvl = 0;
  $$('#lvl button').forEach((b) => (b.onclick = () => { lvl = +b.dataset.i; $$('#lvl button').forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('#lvl button')[0].classList.add('on');
  let target = null, score = 0, combo = 0, timeLeft = 60, playing = false, timer = 0, lastWrong = 0;
  const kbRange = kind === 'notes' ? [48, 72] : [48, 72];
  const kb = keyboardWidget($('#kb'), kbRange, { labels: () => (kind === 'notes' && lvl >= 0 ? 'off' : store.settings().noteLabels === 'off' ? 'letters' : store.settings().noteLabels) });
  const octaveOK = kind !== 'notes';
  function pick() {
    const [, lo, hi] = levels[lvl];
    let pool = [];
    for (let m = lo; m <= hi; m++) {
      if (isBlack(m) && !((kind === 'ear' && lvl === 3) || (kind === 'keys' && lvl === 1))) continue;
      pool.push(m);
    }
    let m; do { m = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && m === target);
    target = m;
    if (kind === 'notes') drawNote();
    else if (kind === 'ear') { $('#prompt').innerHTML = `<button class="btn huge" id="replay">🔊 Play again</button>`; $('#replay').onclick = () => audio.playNote(target, { dur: 0.8 }); setTimeout(() => audio.playNote(target, { dur: 0.8 }), 250); }
    else $('#prompt').innerHTML = `<div class="key-name">${store.settings().noteLabels === 'solfege' ? midiToSolfege(target) : midiToLetter(target)}</div><small>Find this key</small>`;
  }
  function drawNote() {
    const { ctx, w, h } = fitCanvas($('#gq'));
    ctx.fillStyle = '#fffaf0'; ctx.fillRect(0, 0, w, h);
    const gap = Math.min(18, h / 14);
    const bass = target < 60 || (lvl === 2);
    const useBass = lvl === 2 || (lvl === 3 && target < 60);
    void bass;
    const top = h / 2 - gap * 2, bottom = top + gap * 4;
    ctx.strokeStyle = '#2b2550'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(w * 0.1, top + i * gap); ctx.lineTo(w * 0.9, top + i * gap); ctx.stroke(); }
    ctx.fillStyle = '#1b1446'; ctx.textAlign = 'center';
    if (useBass) { ctx.font = `${gap * 3.6}px "Noto Music","Apple Symbols","Segoe UI Symbol",serif`; ctx.fillText('𝄢', w * 0.1 + gap * 2, top + gap * 2.9); }
    else { ctx.font = `${gap * 6.2}px "Noto Music","Apple Symbols","Segoe UI Symbol",serif`; ctx.fillText('𝄞', w * 0.1 + gap * 2, bottom + gap * 1.05); }
    const base = useBass ? 25 : 37;
    const wi = whiteIndex(target);
    const x = w / 2, y = bottom - (wi - base) * gap / 2;
    for (let k = base - 2; k >= wi; k -= 2) { const ly = bottom - (k - base) * gap / 2; ctx.beginPath(); ctx.moveTo(x - gap * 1.1, ly); ctx.lineTo(x + gap * 1.1, ly); ctx.stroke(); }
    for (let k = base + 10; k <= wi; k += 2) { const ly = bottom - (k - base) * gap / 2; ctx.beginPath(); ctx.moveTo(x - gap * 1.1, ly); ctx.lineTo(x + gap * 1.1, ly); ctx.stroke(); }
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35); ctx.beginPath(); ctx.ellipse(0, 0, gap * 0.68, gap * 0.48, 0, 0, Math.PI * 2); ctx.fillStyle = '#ff7ab6'; ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#ff7ab6'; ctx.lineWidth = 2; ctx.beginPath();
    const up = wi < base + 4;
    ctx.moveTo(up ? x + gap * 0.62 : x - gap * 0.62, y); ctx.lineTo(up ? x + gap * 0.62 : x - gap * 0.62, up ? y - gap * 3.3 : y + gap * 3.3); ctx.stroke();
  }
  function fb(kind2, text) { const el = $('#feedback'); el.textContent = text; el.className = 'feedback show ' + kind2; clearTimeout(fb.t); fb.t = setTimeout(() => (el.className = 'feedback'), 500); }
  const off = input.onNote((e) => {
    if (!playing || target == null) return;
    const ok = octaveOK ? (e.midi - target) % 12 === 0 : e.midi === target;
    if (ok) {
      score++; combo++; kb.light(e.midi, '#2fbf71', 300);
      fb('perfect', combo >= 5 ? `🔥 ${combo} in a row!` : ['Yes!', 'Great!', 'Correct!'][score % 3]);
      $('#score').textContent = score; $('#combo').textContent = combo;
      setTimeout(pick, 250);
    } else if (performance.now() - lastWrong > 400) {
      lastWrong = performance.now(); combo = 0; $('#combo').textContent = 0;
      kb.light(e.midi, '#e8457a', 350); fb('wrong', 'Try again');
      if (kind === 'notes') kb.light(target, '#ffd23f', 900);
    }
  });
  $('#start-btn').onclick = async () => {
    audio.getCtx();
    await input.startMidi();
    if (input.midi.status !== 'on' && store.settings().inputMode !== 'screen') await input.startMic();
    $('#start-ov').classList.add('hidden');
    score = 0; combo = 0; timeLeft = 60; playing = true;
    $('#score').textContent = 0; $('#combo').textContent = 0; $('#time').textContent = 60;
    pick();
    timer = setInterval(() => {
      timeLeft--; $('#time').textContent = timeLeft;
      if (timeLeft <= 0) {
        clearInterval(timer); playing = false;
        store.addPractice(60);
        const nb = store.recordGame(kind, score);
        if (score >= 10) { audio.successJingle(); confetti(); }
        $('#start-ov').classList.remove('hidden');
        $('#start-ov').innerHTML = `<h2>Time's up!</h2><p class="huge-num">${score}</p><p>Best: ${store.current().games[kind]}</p>${nb.map((b) => `<div class="new-badge">${store.BADGES[b][0]} New badge: <b>${store.BADGES[b][1]}</b></div>`).join('')}<button class="btn huge primary" id="again">↻ Play again</button>`;
        $('#again').onclick = () => screens.game(kind);
      }
    }, 1000);
  };
  onLeave(() => { off(); kb.destroy(); clearInterval(timer); stopListening(); });
};

// ---------------- Free play ----------------
screens.free = () => {
  app.innerHTML = `<div class="screen free-screen">${topbar('Free Play')}
    <div class="free-top">
      <div class="now-playing"><small>You played</small><div id="np">—</div></div>
      <div class="rec">
        <button class="btn" id="rec">⏺ Record</button><button class="btn" id="playrec" disabled>▶ Play back</button>
        <button class="btn" id="micbtn">🎤 Listen to my piano</button>
      </div>
      <div class="history" id="hist"></div>
    </div>
    <canvas id="kb" class="free-kb"></canvas>
    <p class="hint center">Tip: computer keys A W S E D F T G Y H U J K play too. Z / X change octave.</p></div>`;
  const kb = keyboardWidget($('#kb'), [48, 84], { labels: () => store.settings().noteLabels === 'off' ? 'letters' : store.settings().noteLabels });
  let recording = null, take = null;
  const hist = [];
  const off = input.onNote((e) => {
    $('#np').textContent = (store.settings().noteLabels === 'solfege' ? midiToSolfege(e.midi) : midiToLetter(e.midi)) + (Math.floor(e.midi / 12) - 1);
    if (e.source !== 'screen') kb.light(e.midi, '#4fa8ff', 300);
    hist.push(midiToName(e.midi)); if (hist.length > 16) hist.shift();
    $('#hist').textContent = hist.join('  ');
    if (recording) recording.push({ m: e.midi, t: performance.now() - recording.start });
  });
  $('#rec').onclick = () => {
    if (recording) { take = recording; recording = null; $('#rec').textContent = '⏺ Record'; $('#playrec').disabled = !take.length; toast(`Recorded ${take.length} notes`); }
    else { recording = []; recording.start = performance.now(); $('#rec').textContent = '⏹ Stop'; }
  };
  $('#playrec').onclick = () => {
    if (!take) return;
    const c = audio.getCtx(), t0 = c.currentTime + 0.1;
    take.forEach((n) => { audio.playNote(n.m, { when: t0 + n.t / 1000, dur: 0.5 }); setTimeout(() => kb.light(n.m, '#ffd23f', 300), n.t + 100); });
  };
  $('#micbtn').onclick = async () => {
    if (input.mic.status === 'on') { input.stopMic(); $('#micbtn').textContent = '🎤 Listen to my piano'; return; }
    if (await input.startMic()) $('#micbtn').textContent = '🎤 Listening… (tap to stop)'; else toast(input.mic.error, 4000);
  };
  input.startMidi();
  onLeave(() => { off(); kb.destroy(); stopListening(); });
};

// ---------------- Mic & keyboard setup ----------------
screens.mic = () => {
  const s = store.settings();
  app.innerHTML = `<div class="screen">${topbar('Mic & Keyboard')}
    <div class="setup">
      <section class="card">
        <h2>🎤 Listen to my real piano</h2>
        <p>Put your phone, tablet or laptop near the piano. For the best results use <b>headphones</b> for the app's own sounds, so the microphone only hears your piano.</p>
        <button class="btn primary big" id="mic-start">Start microphone</button>
        <div class="meter"><div id="lvl"></div></div>
        <div class="tuner"><div class="tuner-note" id="tn">—</div><div class="tuner-bar"><div id="needle"></div></div><small id="tf">Play one key on your piano</small></div>
        <div class="check" id="midc-check">Test: play <b>Middle C</b> ⏳</div>
        <label class="field">Sensitivity <input type="range" id="sens" min="0.1" max="0.95" step="0.05" value="${s.sensitivity}"><span id="sens-v"></span></label>
        <p class="hint">Turn it up if soft notes are missed. Turn it down if the room is noisy.</p>
        <label class="field">Timing delay (Play-along) <input type="range" id="lat" min="0" max="300" step="10" value="${s.latencyMs}"><span id="lat-v"></span></label>
        <label class="field check-row"><input type="checkbox" id="oct" ${s.octaveFriendly ? 'checked' : ''}> Any octave counts (good for small or toy keyboards)</label>
      </section>
      <section class="card">
        <h2>🎹 MIDI / USB keyboard</h2>
        <p>Plug a digital piano in with a USB cable (works in Chrome and Edge). MIDI is the most accurate way and handles chords perfectly.</p>
        <button class="btn" id="midi-start">Find my keyboard</button>
        <p id="midi-list" class="hint"></p>
      </section>
      <section class="card">
        <h2>👆 Input</h2>
        <div class="seg" id="inmode"><button data-v="auto">Auto (MIDI, else mic)</button><button data-v="screen">Screen keys only</button></div>
      </section>
    </div></div>`;
  const syncV = () => { $('#sens-v').textContent = Math.round(+$('#sens').value * 100) + '%'; $('#lat-v').textContent = $('#lat').value + ' ms'; $$('#inmode button').forEach((b) => b.classList.toggle('on', b.dataset.v === store.settings().inputMode)); };
  syncV();
  $('#sens').oninput = (e) => { store.setSetting('sensitivity', +e.target.value); input.setSensitivity(+e.target.value); syncV(); };
  $('#lat').oninput = (e) => { store.setSetting('latencyMs', +e.target.value); syncV(); };
  $('#oct').onchange = (e) => store.setSetting('octaveFriendly', e.target.checked);
  $$('#inmode button').forEach((b) => (b.onclick = () => { store.setSetting('inputMode', b.dataset.v); syncV(); }));
  let raf = 0;
  const off = input.onNote((e) => {
    if (e.midi % 12 === 0) { $('#midc-check').innerHTML = 'Test: play <b>Middle C</b> ✅ Heard a C!'; $('#midc-check').classList.add('ok'); }
  });
  $('#mic-start').onclick = async () => {
    if (await input.startMic()) {
      $('#mic-start').textContent = 'Listening ✓'; $('#mic-start').disabled = true;
      const tick = () => {
        const lv = input.mic.input.level, p = input.mic.input.pitch;
        $('#lvl').style.width = Math.min(100, Math.sqrt(lv) * 260) + '%';
        if (input.mic.input.sinceOnset() < 0.45 && input.mic.input.struckNotes([48, 60, 72]).length) { $('#midc-check').innerHTML = 'Test: play <b>Middle C</b> ✅ Heard a C!'; $('#midc-check').classList.add('ok'); }
        if (p && p.clarity > 0.6) {
          $('#tn').textContent = midiToName(p.midi);
          $('#needle').style.left = 50 + p.cents + '%';
          $('#tf').textContent = `${p.freq.toFixed(1)} Hz`;
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    } else toast(input.mic.error, 4000);
  };
  const showMidi = () => { $('#midi-list').textContent = input.midi.status === 'on' ? '✅ Connected: ' + input.midi.devices.join(', ') : input.midi.status === 'unsupported' ? 'This browser has no MIDI support. Try Chrome or Edge.' : input.midi.status === 'none' ? 'No keyboard found. Check the cable and switch it on.' : input.midi.status === 'denied' ? 'MIDI was blocked. Allow it in the browser address bar and try again.' : ''; };
  $('#midi-start').onclick = async () => { await input.startMidi({ ask: true }); showMidi(); };
  const offDev = input.onDevices(showMidi);
  onLeave(() => { cancelAnimationFrame(raf); off(); offDev(); stopListening(); });
};

// ---------------- Badges ----------------
screens.badges = () => {
  stopListening();
  const have = new Set(store.current().badges);
  app.innerHTML = `<div class="screen">${topbar('Badges')}
    <div class="badge-grid">${Object.entries(store.BADGES).map(([id, [e, t, d]]) => `<div class="badge ${have.has(id) ? '' : 'locked'}"><span>${have.has(id) ? e : '❔'}</span><b>${t}</b><small>${d}</small></div>`).join('')}</div></div>`;
};

// ---------------- Parents ----------------
screens.parents = () => {
  stopListening();
  const a = 3 + Math.floor(Math.random() * 6), b = 4 + Math.floor(Math.random() * 6);
  app.innerHTML = `<div class="screen">${topbar('Parents')}
    <form class="card gate" id="gate"><h2>Grown-ups only 🔐</h2><p>What is ${a} × ${b}?</p><input id="ans" inputmode="numeric" autocomplete="off"><button class="btn primary">Enter</button></form></div>`;
  $('#gate').onsubmit = (e) => { e.preventDefault(); if (+$('#ans').value === a * b) parentsPanel(); else toast('Not quite!'); };
};
function parentsPanel() {
  const p = store.current(), s = store.settings();
  const days = store.lastDays(7);
  const maxS = Math.max(s.dailyGoalMin * 60, ...days.map((d) => d.sec));
  const done = ALL_LESSONS.filter((l) => store.stars(l.id) > 0).length;
  app.innerHTML = `<div class="screen">${topbar('Parents')}
    <div class="setup">
      <section class="card"><h2>${p.avatar} ${esc(p.name)}'s progress</h2>
        <div class="stat-row"><div><b>${done}/${ALL_LESSONS.length}</b><small>lessons done</small></div><div><b>${store.totalStars()}</b><small>stars</small></div><div><b>${store.streak()}</b><small>day streak</small></div><div><b>${p.xp}</b><small>XP</small></div></div>
        <h3>Practice this week</h3>
        <div class="bars">${days.map((d) => `<div class="bar"><div style="height:${Math.round((d.sec / maxS) * 100)}%" class="${d.sec >= s.dailyGoalMin * 60 ? 'goal' : ''}"></div><small>${d.label}</small><em>${Math.round(d.sec / 60)}m</em></div>`).join('')}</div>
        <h3>Songs</h3>
        <table class="tbl"><tr><th>Song</th><th>Stars</th><th>Best</th><th>Plays</th></tr>${ALL_LESSONS.filter((l) => p.progress[l.id]).map((l) => `<tr><td>${l.emoji} ${esc(l.title)}</td><td>${starsHTML(p.progress[l.id].stars)}</td><td>${p.progress[l.id].best}%</td><td>${p.progress[l.id].plays}</td></tr>`).join('') || '<tr><td colspan="4">No songs played yet.</td></tr>'}</table>
      </section>
      <section class="card"><h2>Settings</h2>
        <label class="field">Daily goal <select id="goal">${[5, 10, 15, 20, 30].map((m) => `<option ${m === s.dailyGoalMin ? 'selected' : ''}>${m}</option>`).join('')}</select> minutes</label>
        <label class="field check-row"><input type="checkbox" id="unlock" ${s.unlockAll ? 'checked' : ''}> Unlock all lessons</label>
        <label class="field">Note names <select id="names"><option value="letters">C D E</option><option value="solfege">Do Re Mi</option><option value="off">Hidden</option></select></label>
        <label class="field">Volume <input type="range" id="vol" min="0" max="1" step="0.05" value="${s.volume}"></label>
      </section>
      <section class="card"><h2>Players</h2>
        ${store.profiles().map((x) => `<div class="prow"><span>${x.avatar} ${esc(x.name)}</span><button class="btn small" data-reset="${x.id}">Reset progress</button><button class="btn small danger" data-del="${x.id}">Delete</button></div>`).join('')}
        <a class="btn" href="#/profiles">＋ Add or switch player</a>
      </section>
      <section class="card"><h2>Tips</h2>
        <ul class="tips">
          <li>Short daily practice (10 minutes) beats one long session a week.</li>
          <li>Start each song in 🐢 Learn mode, one hand at a time, then try 🚀 Play along.</li>
          <li>The microphone hears single notes best. Chords are checked note by note. A USB MIDI keyboard is the most accurate.</li>
          <li>All progress is saved on this device only. No account, no ads, nothing is uploaded.</li>
        </ul>
      </section>
    </div></div>`;
  $('#names').value = s.noteLabels;
  $('#goal').onchange = (e) => store.setSetting('dailyGoalMin', +e.target.value);
  $('#unlock').onchange = (e) => store.setSetting('unlockAll', e.target.checked);
  $('#names').onchange = (e) => store.setSetting('noteLabels', e.target.value);
  $('#vol').oninput = (e) => { store.setSetting('volume', +e.target.value); audio.setVolume(+e.target.value); };
  $$('[data-reset]').forEach((b) => (b.onclick = () => { if (confirm('Reset all progress for this player?')) { store.resetProgress(b.dataset.reset); parentsPanel(); } }));
  $$('[data-del]').forEach((b) => (b.onclick = () => { if (confirm('Delete this player?')) { store.deleteProfile(b.dataset.del); store.current() ? parentsPanel() : go('#/profiles'); } }));
}

// ---------------- Start ----------------
document.addEventListener('pointerdown', () => { audio.getCtx(); audio.setVolume(store.settings().volume); }, { once: true });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
route();
