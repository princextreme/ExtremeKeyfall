// The two ways to see a song: falling notes (like a game) and real sheet music.
import { layoutKeys, drawKeyboard, roundRect, fingerBadge, HAND_COLORS, label, shade } from './keyboard.js?v=4';
import { whiteIndex, isBlack } from './music.js?v=4';

export function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  const w = Math.max(10, Math.round(r.width)), h = Math.max(10, Math.round(r.height));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function keyboardRect(w, h, sheet) {
  const kh = Math.max(70, Math.min(sheet ? 150 : 170, h * (sheet ? 0.3 : 0.3)));
  return { x: 6, y: h - kh - 4, w: w - 12, h: kh };
}

const RESULT_COLORS = { hit: '#ffd23f', good: '#ffb347', miss: '#6b6690' };

export function drawFalling(canvas, s) {
  const { ctx, w, h } = fitCanvas(canvas);
  const kr = keyboardRect(w, h, false);
  const layout = layoutKeys(s.range[0], s.range[1], kr.x, kr.w);
  s.layout = layout; s.kbRect = kr;
  ctx.clearRect(0, 0, w, h);
  // background
  const bg = ctx.createLinearGradient(0, 0, 0, kr.y);
  bg.addColorStop(0, '#120d33'); bg.addColorStop(1, '#231a5c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, kr.y);
  const ppb = Math.max(40, (kr.y - 10) / (s.visibleBeats || 5));
  const hitY = kr.y - 6;
  // lanes on C and F
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
  for (const [m, k] of layout.keys) if (!k.black && (m % 12 === 0 || m % 12 === 5)) { ctx.beginPath(); ctx.moveTo(k.x, 0); ctx.lineTo(k.x, hitY); ctx.stroke(); }
  // bar lines
  const bpb = s.piece.beatsPerBar;
  for (let b = Math.floor(s.beat / bpb) * bpb; b < s.beat + (hitY / ppb) + bpb; b += bpb) {
    const y = hitY - (b - s.beat) * ppb;
    if (y < 0 || y > hitY) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '600 11px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(String(b / bpb + 1), 6, y - 4);
  }
  // loop region shading
  if (s.loop) {
    const y1 = hitY - (s.loop[1] - s.beat) * ppb, y0 = hitY - (s.loop[0] - s.beat) * ppb;
    ctx.fillStyle = 'rgba(255,210,63,0.06)'; ctx.fillRect(0, Math.max(0, y1), w, Math.min(hitY, y0) - Math.max(0, y1));
  }
  // notes
  for (const n of s.piece.notes) {
    const yb = hitY - (n.t - s.beat) * ppb;
    const yt = yb - n.dur * ppb + 3;
    if (yt > hitY + 4 || yb < -10) continue;
    const k = layout.keys.get(n.midi); if (!k) continue;
    const active = s.hands.has(n.hand);
    const res = s.results.get(n.id);
    let col = HAND_COLORS[n.hand];
    if (!active) col = shade(col, -0.55);
    if (res) col = RESULT_COLORS[res];
    const x = k.x + (k.black ? 0 : 3), ww = k.w - (k.black ? 0 : 6);
    const top = Math.max(-10, yt), bot = Math.min(yb, hitY + 2);
    if (bot - top < 2) continue;
    roundRect(ctx, x, top, ww, bot - top, 8);
    const g = ctx.createLinearGradient(x, 0, x + ww, 0);
    g.addColorStop(0, shade(col, 0.25)); g.addColorStop(1, col);
    ctx.fillStyle = g; ctx.fill();
    if (s.currentIds && s.currentIds.has(n.id)) { ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); }
    // finger + name inside
    if (yb > 0 && yb - top > 26) {
      const r = Math.min(13, ww * 0.36);
      fingerBadge(ctx, x + ww / 2, Math.min(bot, yb) - r - 5, r, n.finger, col);
      if (s.labels !== 'off' && yb - top > 58 && ww > 18) {
        ctx.fillStyle = 'rgba(10,8,30,0.8)'; ctx.font = `800 ${Math.round(r * 1.1)}px system-ui`; ctx.textAlign = 'center';
        ctx.fillText(label(n.midi, s.labels), x + ww / 2, Math.min(bot, yb) - 2 * r - 14);
      }
    }
  }
  // hit line glow
  const glow = ctx.createLinearGradient(0, hitY - 14, 0, hitY + 2);
  glow.addColorStop(0, 'rgba(255,122,182,0)'); glow.addColorStop(1, s.waiting ? 'rgba(255,210,63,0.7)' : 'rgba(255,122,182,0.6)');
  ctx.fillStyle = glow; ctx.fillRect(0, hitY - 14, w, 16);
  drawKeyboard(ctx, kr, layout, { targets: s.targets, flash: s.flash, labels: s.labels });
  drawCountdown(ctx, w, kr.y, s);
}

function drawCountdown(ctx, w, h, s) {
  if (!s.countdown) return;
  ctx.fillStyle = 'rgba(10,8,30,0.45)'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.min(140, h * 0.45)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(s.countdown), w / 2, h / 2); ctx.textBaseline = 'alphabetic';
}

// ---------- Sheet music ----------
const TREBLE_BOTTOM = 37; // E4
const BASS_BOTTOM = 25; // G2

export function drawSheet(canvas, s) {
  const { ctx, w, h } = fitCanvas(canvas);
  const kr = keyboardRect(w, h, true);
  const layout = layoutKeys(s.range[0], s.range[1], kr.x, kr.w);
  s.layout = layout; s.kbRect = kr;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fffaf0'; ctx.fillRect(0, 0, w, kr.y - 6);
  const area = kr.y - 6;
  const both = s.piece.hasLH && s.piece.hasRH;
  const gap = Math.max(7, Math.min(15, area / (both ? 20 : 13)));
  const trebleTop = both ? area * 0.5 - gap * 6.5 : area * 0.5 - gap * 2;
  const trebleBottom = trebleTop + gap * 4;
  const bassTop = both ? trebleBottom + gap * 5 : trebleTop;
  const bassBottom = bassTop + gap * 4;
  const showTreble = s.piece.hasRH, showBass = s.piece.hasLH;
  const clefW = gap * 5;
  const playX = clefW + Math.min(160, w * 0.18);
  const ppb = Math.max(gap * 4.2, Math.min(110, w / 11));
  const yOf = (n) => n.hand === 'lh' && showBass
    ? bassBottom - (whiteIndex(n.midi) - BASS_BOTTOM) * gap / 2
    : trebleBottom - (whiteIndex(n.midi) - TREBLE_BOTTOM) * gap / 2;
  // staff lines
  ctx.strokeStyle = '#2b2550'; ctx.lineWidth = 1.2;
  const staffs = [];
  if (showTreble) staffs.push(trebleTop);
  if (showBass) staffs.push(bassTop);
  for (const top of staffs) for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(0, top + i * gap); ctx.lineTo(w, top + i * gap); ctx.stroke(); }
  const sysTop = staffs[0], sysBot = staffs[staffs.length - 1] + 4 * gap;
  // bar lines
  const bpb = s.piece.beatsPerBar;
  for (let b = 0; b <= s.piece.length + 0.001; b += bpb) {
    const x = playX + (b - s.beat) * ppb - gap * 0.9;
    if (x < clefW || x > w) continue;
    ctx.lineWidth = b >= s.piece.length - 0.001 ? 3 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, sysTop); ctx.lineTo(x, sysBot); ctx.stroke();
  }
  // current-step highlight band
  ctx.fillStyle = s.waiting ? 'rgba(255,210,63,0.28)' : 'rgba(79,168,255,0.16)';
  ctx.fillRect(playX - gap * 1.2, sysTop - gap * 3, gap * 2.4, sysBot - sysTop + gap * 6);
  // notes, grouped by start time & hand
  const groups = new Map();
  for (const n of s.piece.notes) {
    const x = playX + (n.t - s.beat) * ppb;
    if (x < clefW - gap * 2 || x > w + gap * 2) continue;
    const key = n.t + n.hand;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }
  for (const notes of groups.values()) {
    const n0 = notes[0];
    const x = playX + (n0.t - s.beat) * ppb;
    const lh = n0.hand === 'lh' && showBass;
    const bottom = lh ? bassBottom : trebleBottom;
    const base = lh ? BASS_BOTTOM : TREBLE_BOTTOM;
    const active = s.hands.has(n0.hand);
    let ys = [];
    for (const n of notes) {
      const y = yOf(n);
      ys.push(y);
      const res = s.results.get(n.id);
      let col = res === 'miss' ? '#e8457a' : res ? '#2fbf71' : active ? '#1b1446' : '#a7a3c2';
      if (s.currentIds && s.currentIds.has(n.id)) col = HAND_COLORS[n.hand];
      // ledger lines
      const wi = whiteIndex(n.midi);
      ctx.strokeStyle = '#2b2550'; ctx.lineWidth = 1.2;
      for (let k = base - 2; k >= wi; k -= 2) ledger(ctx, x, bottom - (k - base) * gap / 2, gap);
      for (let k = base + 10; k <= wi; k += 2) ledger(ctx, x, bottom - (k - base) * gap / 2, gap);
      // head
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35);
      ctx.beginPath(); ctx.ellipse(0, 0, gap * 0.66, gap * 0.46, 0, 0, Math.PI * 2);
      if (n.dur >= 2) { ctx.lineWidth = gap * 0.2; ctx.strokeStyle = col; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
      ctx.restore();
      if (isBlack(n.midi)) { ctx.fillStyle = col; ctx.font = `700 ${gap * 1.6}px serif`; ctx.textAlign = 'center'; ctx.fillText('♯', x - gap * 1.55, y + gap * 0.55); }
      if ([0.75, 1.5, 3, 6].includes(n.dur)) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + gap * 1.05, y - gap * 0.2, gap * 0.16, 0, Math.PI * 2); ctx.fill(); }
      if (s.labels !== 'off' && n.dur < 2) {
        ctx.fillStyle = '#fff'; ctx.font = `800 ${gap * 0.62}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label(n.midi, s.labels).replace('#', '♯').slice(0, s.labels === 'solfege' ? 3 : 2), x, y + 0.5); ctx.textBaseline = 'alphabetic';
      } else if (s.labels !== 'off') {
        ctx.fillStyle = col; ctx.font = `800 ${gap * 0.62}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label(n.midi, s.labels), x, y + 0.5); ctx.textBaseline = 'alphabetic';
      }
    }
    // stem
    const dur = n0.dur;
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const mid = bottom - 2 * gap;
    const up = (minY + maxY) / 2 > mid;
    const anyRes = notes.map((n) => s.results.get(n.id)).find(Boolean);
    const stemCol = anyRes === 'miss' ? '#e8457a' : anyRes ? '#2fbf71' : active ? '#1b1446' : '#a7a3c2';
    if (dur < 4) {
      ctx.strokeStyle = stemCol; ctx.lineWidth = 1.6; ctx.beginPath();
      const sx = up ? x + gap * 0.6 : x - gap * 0.6;
      const y1 = up ? maxY : minY, y2 = up ? minY - gap * 3.3 : maxY + gap * 3.3;
      ctx.moveTo(sx, y1); ctx.lineTo(sx, y2); ctx.stroke();
      if (dur <= 0.75) { // flag
        ctx.beginPath(); ctx.moveTo(sx, y2);
        ctx.quadraticCurveTo(sx + gap * 1.2, y2 + (up ? gap * 1.2 : -gap * 1.2), sx + gap * 0.8, y2 + (up ? gap * 2.4 : -gap * 2.4)); ctx.stroke();
      }
    }
    // finger numbers
    ctx.font = `800 ${gap * 0.95}px system-ui`; ctx.textAlign = 'center';
    ctx.fillStyle = HAND_COLORS[n0.hand];
    const fs = notes.map((n) => n.finger).join(lh ? '\n' : '');
    if (lh) notes.forEach((n, i) => ctx.fillText(String(n.finger), x, Math.max(bassBottom + gap * 1.8, maxY + gap * (up ? 1.8 : 4.6)) + i * gap * 1.05));
    else notes.slice().reverse().forEach((n, i) => ctx.fillText(String(n.finger), x, Math.min(trebleTop - gap * 1.1, minY - gap * (up ? 4.3 : 1.3)) - i * gap * 1.05));
    void fs;
  }
  // clef panel (drawn over the scrolling notes)
  ctx.fillStyle = '#fffaf0'; ctx.fillRect(0, 0, clefW, area);
  ctx.strokeStyle = '#2b2550'; ctx.lineWidth = 1.2;
  for (const top of staffs) for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(0, top + i * gap); ctx.lineTo(clefW, top + i * gap); ctx.stroke(); }
  ctx.fillStyle = '#1b1446'; ctx.textAlign = 'center';
  if (showTreble) { ctx.font = `${gap * 6.2}px "Noto Music", "Bravura", "Apple Symbols", "Segoe UI Symbol", serif`; ctx.fillText('𝄞', clefW * 0.45, trebleBottom + gap * 1.05); }
  if (showBass) { ctx.font = `${gap * 3.6}px "Noto Music", "Bravura", "Apple Symbols", "Segoe UI Symbol", serif`; ctx.fillText('𝄢', clefW * 0.45, bassTop + gap * 2.9); }
  if (staffs.length === 2) { ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(2, trebleTop); ctx.lineTo(2, bassBottom); ctx.stroke(); }
  // playhead
  ctx.strokeStyle = s.waiting ? '#ffb020' : '#4fa8ff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(playX, sysTop - gap * 2.5); ctx.lineTo(playX, sysBot + gap * 2.5); ctx.stroke();
  drawKeyboard(ctx, kr, layout, { targets: s.targets, flash: s.flash, labels: s.labels });
  drawCountdown(ctx, w, area, s);
}

function ledger(ctx, x, y, gap) { ctx.beginPath(); ctx.moveTo(x - gap * 1.05, y); ctx.lineTo(x + gap * 1.05, y); ctx.stroke(); }
