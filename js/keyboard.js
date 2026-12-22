// Piano keyboard drawing + hit testing (canvas).
import { isBlack, midiToLetter, midiToSolfege } from './music.js?v=4';

export const HAND_COLORS = { rh: '#4fa8ff', lh: '#4fdc8a' };

export function layoutKeys(lo, hi, x, w) {
  const whites = [];
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const ww = w / whites.length;
  const keys = new Map();
  whites.forEach((m, i) => keys.set(m, { x: x + i * ww, w: ww, black: false }));
  for (let m = lo; m <= hi; m++) if (isBlack(m)) {
    const left = keys.get(m - 1);
    if (left) keys.set(m, { x: left.x + ww * 0.68, w: ww * 0.64, black: true });
  }
  return { keys, whiteWidth: ww };
}

export function hitTest(layout, rect, px, py) {
  if (py < rect.y || py > rect.y + rect.h) return null;
  const blackH = rect.h * 0.62;
  if (py < rect.y + blackH) for (const [m, k] of layout.keys) if (k.black && px >= k.x && px <= k.x + k.w) return m;
  for (const [m, k] of layout.keys) if (!k.black && px >= k.x && px <= k.x + k.w) return m;
  return null;
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
export { roundRect };

export function label(m, mode) {
  if (mode === 'solfege') return midiToSolfege(m);
  return midiToLetter(m);
}

/**
 * opts.targets: Map midi -> {hand, finger}
 * opts.flash: Map midi -> {color, until}
 * opts.labels: 'letters' | 'solfege' | 'off'
 */
export function drawKeyboard(ctx, rect, layout, opts = {}) {
  const { targets = new Map(), flash = new Map(), labels = 'letters', now = performance.now() } = opts;
  const blackH = rect.h * 0.62;
  ctx.save();
  ctx.fillStyle = '#0d0a24';
  ctx.fillRect(rect.x, rect.y - 4, rect.w, rect.h + 4);
  // white keys
  for (const [m, k] of layout.keys) {
    if (k.black) continue;
    const t = targets.get(m), f = flash.get(m);
    let fill = '#fdfcff';
    if (t) fill = HAND_COLORS[t.hand];
    if (f && f.until > now) fill = f.color;
    roundRect(ctx, k.x + 1, rect.y, k.w - 2, rect.h, 6);
    const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
    g.addColorStop(0, fill); g.addColorStop(1, shade(fill, -0.08));
    ctx.fillStyle = g; ctx.fill();
    const showLabel = labels !== 'off' || m % 12 === 0;
    ctx.fillStyle = t || (f && f.until > now) ? '#fff' : m === 60 ? '#e8457a' : '#8a86a8';
    ctx.font = `700 ${Math.max(9, Math.min(15, k.w * 0.38))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    if (showLabel) ctx.fillText(label(m, labels === 'off' ? 'letters' : labels) + (m % 12 === 0 ? Math.floor(m / 12) - 1 : ''), k.x + k.w / 2, rect.y + rect.h - 8);
    if (t) fingerBadge(ctx, k.x + k.w / 2, rect.y + rect.h - Math.max(34, rect.h * 0.3), Math.min(15, k.w * 0.38), t.finger, HAND_COLORS[t.hand]);
  }
  // black keys
  for (const [m, k] of layout.keys) {
    if (!k.black) continue;
    const t = targets.get(m), f = flash.get(m);
    let fill = '#1d1934';
    if (t) fill = HAND_COLORS[t.hand];
    if (f && f.until > now) fill = f.color;
    roundRect(ctx, k.x, rect.y - 2, k.w, blackH, 4);
    ctx.fillStyle = fill; ctx.fill();
    if (t) fingerBadge(ctx, k.x + k.w / 2, rect.y + blackH - 18, Math.min(12, k.w * 0.4), t.finger, HAND_COLORS[t.hand]);
  }
  ctx.restore();
}

export function fingerBadge(ctx, x, y, r, finger, color) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fff'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = color; ctx.stroke();
  ctx.fillStyle = '#1b1446';
  ctx.font = `800 ${Math.round(r * 1.25)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(finger), x, y + 1);
  ctx.textBaseline = 'alphabetic';
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1, 7), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
}
