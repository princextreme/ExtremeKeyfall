// A friendly picture of two hands with numbered fingers. Lit fingers are the ones to use now.
const FINGERS = [ // [dx, height, width] for finger 1..5 on a right hand
  [-34, 40, 17], [-14, 66, 16], [5, 74, 16], [24, 66, 15], [41, 50, 14],
];
function hand(side, lit, color) {
  const flip = side === 'lh' ? -1 : 1;
  let s = `<g transform="translate(${side === 'lh' ? 70 : 200},0)">`;
  s += `<rect x="-38" y="70" width="90" height="62" rx="26" transform="scale(${flip},1)" fill="#ffe0c7" stroke="#e8b48f" stroke-width="2"/>`;
  FINGERS.forEach(([dx, h, w], i) => {
    const f = i + 1;
    const on = lit.has(f);
    const x = dx * flip - w / 2, y = (i === 0 ? 100 : 80) - h;
    const rot = i === 0 ? `rotate(${-38 * flip} ${dx * flip} ${y + h})` : '';
    s += `<g transform="${rot}"><rect x="${x}" y="${y}" width="${w}" height="${h + 14}" rx="${w / 2}" fill="${on ? color : '#ffe0c7'}" stroke="${on ? '#fff' : '#e8b48f'}" stroke-width="${on ? 3 : 2}"/>`;
    s += `<text x="${dx * flip}" y="${y + 17}" text-anchor="middle" font-size="13" font-weight="800" fill="${on ? '#fff' : '#a8714c'}" font-family="system-ui">${f}</text></g>`;
  });
  s += `<text x="${5 * flip}" y="${118}" text-anchor="middle" font-size="12" font-weight="800" fill="#a8714c" font-family="system-ui">${side === 'lh' ? 'LEFT' : 'RIGHT'}</text>`;
  return s + '</g>';
}
export function handsSVG(lit = { rh: new Set(), lh: new Set() }, show = { rh: true, lh: true }) {
  return `<svg viewBox="0 0 270 136" xmlns="http://www.w3.org/2000/svg" class="hands-svg">${show.lh ? hand('lh', lit.lh, '#4fdc8a') : ''}${show.rh ? hand('rh', lit.rh, '#4fa8ff') : ''}</svg>`;
}
