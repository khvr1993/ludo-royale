// Rendering layer: static SVG board art (built once) + cheap transform-only
// updates for tokens. No engine rules live here.
//
// Coordinates: SVG viewBox "0 0 15 15" (1 unit = 1 board cell). A cell centre
// is (col + 0.5, row + 0.5). Pawn art is authored centred on the origin so a
// token's outer <g> only needs `translate(x y) scale(s)`.

import {
  COLORS,
  HOME_COLUMNS,
  HOME_POS,
  PLAYER_META,
  RING,
  SAFE_SET,
  STARTS,
  TOKENS_PER_PLAYER,
  FINISH_SLOTS,
  FINISH_SCALE,
  YARD_LAYOUT,
  YARD_POS,
  cellOf,
  yardSlotPoint,
} from './board-data.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const f = (n) => String(Math.round(n * 1000) / 1000);

/* ------------------------------------------------------------------ */
/* Board palettes (dark lacquer / light parchment) — kept muted so     */
/* pawns and highlights stay the focus of the board.                   */
/* ------------------------------------------------------------------ */

const BOARD_PALETTES = Object.freeze({
  dark: {
    felt: ['#242c46', '#12182b', '#070a13'],
    vignette: 'rgba(0,0,0,0.55)',
    patternStroke: 'rgba(255,255,255,0.04)',
    patternDot: 'rgba(255,255,255,0.055)',
    cross: ['#1f2842', '#131a2e', '#0b1020'],
    crossEdge: 'rgba(240,205,130,0.28)',
    cellStroke: 'rgba(5,7,16,0.6)',
    cellShadow: 'rgba(0,0,0,0.16)',
    safeMedallion: 'rgba(42,22,6,0.28)',
    gold: ['#fff4c8', '#f4c96a', '#c68c2e', '#f0c060', '#8a5a16'],
    goldRad: ['#fffbe2', '#f7d277', '#cf9532', '#8a5814'],
    medal: ['#5e3d1c', '#2a180a', '#110803'],
    yardPatternLight: 'rgba(255,255,255,0.085)',
    yardPatternDark: 'rgba(0,0,0,0.13)',
    yardShade: 'rgba(0,0,0,0.52)',
    yardShadow: 'rgba(0,0,0,0.58)',
    yardPlinthEdge: 'rgba(0,0,0,0.5)',
    yardStroke: 'rgba(0,0,0,0.35)',
    yardGloss: 'rgba(255,255,255,0.22)',
    innerLight: 'rgba(255,228,165,0.45)',
    innerDark: 'rgba(0,0,0,0.3)',
    portraitShadow: 'rgba(0,0,0,0.5)',
    portraitBg: '#0a0d1a',
    portraitRing: 'rgba(255,236,185,0.6)',
    banner: ['#33241a', '#1a110b', '#0b0705'],
    bannerShadow: 'rgba(0,0,0,0.45)',
    socketShadow: 'rgba(0,0,0,0.38)',
    socketBg: 'rgba(8,10,20,0.5)',
    socketStroke: 'rgba(255,236,190,0.42)',
    socketInner: 'rgba(0,0,0,0.45)',
    socketArc: 'rgba(255,255,255,0.25)',
    crestShadow: 'rgba(0,0,0,0.5)',
    centerRing: 'rgba(0,0,0,0.28)',
    outerBorder: 'rgba(255,228,165,0.22)',
    wedgeEdge: 'rgba(255,228,165,0.6)',
    crestRing: 'rgba(255,232,175,0.4)',
    gateInner: 'rgba(6,9,19,0.52)',
    dropColor: '#000',
    dropOpacity: '0.6',
    tones: {
      red: { light: '#d47a7a', main: '#b3595c', dark: '#5b2a2e', deep: '#2a1315', pale: '#f0d3d1' },
      green: { light: '#9cd1ba', main: '#4f987c', dark: '#274d41', deep: '#11231d', pale: '#d9ebe3' },
      yellow: { light: '#e7cf9d', main: '#c29a4d', dark: '#6a532b', deep: '#302512', pale: '#f3e8d0' },
      blue: { light: '#a8c2e4', main: '#5d83ba', dark: '#2c3f61', deep: '#131c2e', pale: '#dfe8f4' },
    },
  },
  light: {
    felt: ['#f8f0df', '#ecdfc4', '#dccaa8'],
    vignette: 'rgba(95,65,25,0.18)',
    patternStroke: 'rgba(120,84,30,0.06)',
    patternDot: 'rgba(120,84,30,0.08)',
    cross: ['#efe3c8', '#e2d2b1', '#d0bc96'],
    crossEdge: 'rgba(120,84,30,0.32)',
    cellStroke: 'rgba(92,62,24,0.35)',
    cellShadow: 'rgba(92,62,24,0.14)',
    safeMedallion: 'rgba(255,255,255,0.55)',
    gold: ['#fff4c8', '#f4c96a', '#c68c2e', '#f0c060', '#8a5a16'],
    goldRad: ['#fffbe2', '#f7d277', '#cf9532', '#8a5814'],
    medal: ['#5e3d1c', '#2a180a', '#110803'],
    yardPatternLight: 'rgba(255,255,255,0.5)',
    yardPatternDark: 'rgba(110,80,30,0.08)',
    yardShade: 'rgba(70,45,15,0.18)',
    yardShadow: 'rgba(78,52,20,0.28)',
    yardPlinthEdge: 'rgba(70,45,15,0.32)',
    yardStroke: 'rgba(70,45,15,0.28)',
    yardGloss: 'rgba(255,255,255,0.55)',
    innerLight: 'rgba(255,255,255,0.65)',
    innerDark: 'rgba(90,60,20,0.2)',
    portraitShadow: 'rgba(70,45,15,0.3)',
    portraitBg: '#1d2130',
    portraitRing: 'rgba(255,245,220,0.75)',
    banner: ['#4a3521', '#2e2014', '#1b120a'],
    bannerShadow: 'rgba(70,45,15,0.28)',
    socketShadow: 'rgba(70,45,15,0.2)',
    socketBg: 'rgba(255,255,255,0.4)',
    socketStroke: 'rgba(90,60,25,0.45)',
    socketInner: 'rgba(90,60,20,0.25)',
    socketArc: 'rgba(255,255,255,0.5)',
    crestShadow: 'rgba(70,45,15,0.35)',
    centerRing: 'rgba(90,60,20,0.22)',
    outerBorder: 'rgba(120,84,30,0.35)',
    wedgeEdge: 'rgba(255,255,255,0.65)',
    crestRing: 'rgba(255,245,215,0.55)',
    gateInner: 'rgba(40,28,15,0.5)',
    dropColor: '#3b2a12',
    dropOpacity: '0.3',
    vividHomeGlow: true,
    tones: {
      red: { light: '#f2c9c5', main: '#dfa19c', dark: '#b8746f', deep: '#7a4a46', pale: '#fbe9e6' },
      green: { light: '#c9e5d9', main: '#a3cfbe', dark: '#6d9f8c', deep: '#3f6657', pale: '#eaf5f0' },
      yellow: { light: '#f3e2be', main: '#e6c98f', dark: '#b08f53', deep: '#6d5630', pale: '#fbf2dd' },
      blue: { light: '#cfdff3', main: '#a9c2e0', dark: '#7390b5', deep: '#3f5778', pale: '#eaf2fb' },
    },
  },
});

function paletteFor(theme) {
  return BOARD_PALETTES[theme] || BOARD_PALETTES.dark;
}

/* ------------------------------------------------------------------ */
/* Small shape helpers                                                 */
/* ------------------------------------------------------------------ */

function starPath(cx, cy, R, r, points = 5) {
  let d = '';
  for (let i = 0; i < points * 2; i += 1) {
    const rad = i % 2 === 0 ? R : r;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    d += `${i === 0 ? 'M' : 'L'}${f(cx + Math.cos(a) * rad)} ${f(cy + Math.sin(a) * rad)}`;
  }
  return `${d}Z`;
}

/** Four-point sparkle with concave sides. */
function sparkPath(cx, cy, R, r = R * 0.16) {
  return (
    `M${f(cx)} ${f(cy - R)} Q${f(cx + r)} ${f(cy - r)} ${f(cx + R)} ${f(cy)} `
    + `Q${f(cx + r)} ${f(cy + r)} ${f(cx)} ${f(cy + R)} `
    + `Q${f(cx - r)} ${f(cy + r)} ${f(cx - R)} ${f(cy)} `
    + `Q${f(cx - r)} ${f(cy - r)} ${f(cx)} ${f(cy - R)}Z`
  );
}

function snowflake(cx, cy, size, stroke = '#f2fbff', width = 1.2, opacity = 0.85) {
  const s = size;
  const h = s * 0.5;
  const b = s * 0.18;
  // Three main arms at 0°, 60° and 120°, each finished with a small V-shaped barb pair.
  const barb = (ax, ay, dx, dy, px, py) => `<path d="M${f(cx + ax * (h - b))} ${f(cy + ay * (h - b))} L${f(cx + px)} ${f(cy + py)} L${f(cx + ax * (h * 0.42) + dx)} ${f(cy + ay * (h * 0.42) + dy)}"/>`;
  const arm = (ux, uy) => {
    const px = -uy;
    const py = ux;
    return `<path d="M${f(cx - ux * h)} ${f(cy - uy * h)} L${f(cx + ux * h)} ${f(cy + uy * h)}"/>`
      + barb(ux, uy, px * 0.2, py * 0.2, ux * (h * 0.62) + px * s * 0.15, uy * (h * 0.62) + py * s * 0.15)
      + barb(ux, uy, -px * 0.2, -py * 0.2, ux * (h * 0.62) - px * s * 0.15, uy * (h * 0.62) - py * s * 0.15)
      + barb(-ux, -uy, px * 0.2, py * 0.2, -ux * (h * 0.62) + px * s * 0.15, -uy * (h * 0.62) + py * s * 0.15)
      + barb(-ux, -uy, -px * 0.2, -py * 0.2, -ux * (h * 0.62) - px * s * 0.15, -uy * (h * 0.62) - py * s * 0.15);
  };
  return `<g stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="${opacity}">`
    + arm(1, 0) + arm(0.5, 0.866) + arm(0.5, -0.866)
    + `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 0.07)}" fill="${stroke}" stroke="none"/>`
    + '</g>';
}

/* ------------------------------------------------------------------ */
/* Champion portraits — photorealistic figurine renders (circular)     */
/* ------------------------------------------------------------------ */

const PORTRAIT_SRC = {
  red: './images/champions/ember.jpg',
  green: './images/champions/jade.jpg',
  yellow: './images/champions/solar.jpg',
  blue: './images/champions/frost.jpg',
  superman: './images/champions/superman.jpg',
  batman: './images/champions/batman.jpg',
  wonderwoman: './images/champions/wonderwoman.jpg',
  flash: './images/champions/flash.jpg',
  aquaman: './images/champions/aquaman.jpg',
  iron: './images/champions/ironman.jpg',
  ironman: './images/champions/ironman.jpg',
  spider: './images/champions/spiderman.jpg',
  thunder: './images/champions/thor.jpg',
  hulk: './images/champions/hulk.jpg',
  captain: './images/champions/captain.jpg',
  wolverine: './images/champions/wolverine.jpg',
  cyclops: './images/champions/cyclops.jpg',
  storm: './images/champions/storm.jpg',
  naruto: './images/champions/naruto.jpg',
  sasuke: './images/champions/sasuke.jpg',
  kakashi: './images/champions/kakashi.jpg',
  goku: './images/champions/goku.jpg',
  vegeta: './images/champions/vegeta.jpg',
  ben10: './images/champions/ben10.jpg',
};

/**
 * Circular portrait markup for a champion.
 * @param {'red'|'green'|'yellow'|'blue'|'iron'|'spider'|'thunder'|'hulk'} color
 * @param {string} uid unique-ish suffix so clip ids never collide
 * @param {string} [attrs] extra attributes (for nested <svg> inside the board)
 */
export function characterMarkup(color, uid = 'a', attrs = '') {
  const src = PORTRAIT_SRC[color] || PORTRAIT_SRC.red;
  const p = `ch-${color}-${uid}`;
  return (
    `<svg class="portrait" viewBox="0 0 100 100" aria-hidden="true" focusable="false" ${attrs}>`
    + `<defs><clipPath id="${p}-clip"><circle cx="50" cy="50" r="50"/></clipPath>`
    + `<radialGradient id="${p}-sheen" cx=".32" cy=".22" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>`
    + `<g clip-path="url(#${p}-clip)">`
    + `<image href="${src}" x="-24" y="-16" width="148" height="148" preserveAspectRatio="xMidYMid slice"/>`
    + `<rect width="100" height="100" fill="url(#${p}-sheen)"/>`
    + `<circle cx="50" cy="50" r="48.8" fill="none" stroke="rgba(255,236,185,.3)" stroke-width="1.6"/>`
    + '</g></svg>'
  );
}

/* ------------------------------------------------------------------ */
/* Board <defs>                                                        */
/* ------------------------------------------------------------------ */

function colorDefs(c, p) {
  const m = PLAYER_META[c];
  const t = p.tones[c];
  return `
  <linearGradient id="tile-${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.light}"/><stop offset=".42" stop-color="${t.main}"/><stop offset="1" stop-color="${t.dark}"/></linearGradient>
  <linearGradient id="tile-${c}-hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.pale}"/><stop offset=".4" stop-color="${t.light}"/><stop offset="1" stop-color="${t.main}"/></linearGradient>
  <linearGradient id="lane-${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.pale}"/><stop offset=".28" stop-color="${t.light}"/><stop offset=".8" stop-color="${t.main}"/><stop offset="1" stop-color="${t.dark}"/></linearGradient>
  <linearGradient id="wedge-${c}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.light}"/><stop offset=".5" stop-color="${t.main}"/><stop offset="1" stop-color="${t.dark}"/></linearGradient>
  <radialGradient id="plate-${c}" cx=".34" cy=".26" r=".95"><stop offset="0" stop-color="${t.light}"/><stop offset=".36" stop-color="${t.main}"/><stop offset=".78" stop-color="${t.dark}"/><stop offset="1" stop-color="${t.deep}"/></radialGradient>
  <radialGradient id="pawn-${c}" cx=".34" cy=".22" r=".92"><stop offset="0" stop-color="#ffffff"/><stop offset=".15" stop-color="${m.light}"/><stop offset=".52" stop-color="${m.main}"/><stop offset="1" stop-color="${m.dark}"/></radialGradient>
  <linearGradient id="pawn-${c}-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.main}"/><stop offset=".55" stop-color="${m.dark}"/><stop offset="1" stop-color="${m.deep}"/></linearGradient>
  <radialGradient id="halo-${c}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${m.glow}"/><stop offset=".6" stop-color="${m.glow}" stop-opacity=".45"/><stop offset="1" stop-color="${m.glow}" stop-opacity="0"/></radialGradient>`;
}

function boardDefs(p) {
  return `
  <radialGradient id="bgFelt" cx=".5" cy=".42" r=".82"><stop offset="0" stop-color="${p.felt[0]}"/><stop offset=".55" stop-color="${p.felt[1]}"/><stop offset="1" stop-color="${p.felt[2]}"/></radialGradient>
  <radialGradient id="feltVig" cx=".5" cy=".5" r=".74"><stop offset=".58" stop-color="${p.vignette}" stop-opacity="0"/><stop offset="1" stop-color="${p.vignette}" stop-opacity="1"/></radialGradient>
  <pattern id="feltPattern" width=".8" height=".8" patternUnits="userSpaceOnUse">
    <path d="M.4 0 L.8 .4 L.4 .8 L0 .4 Z" fill="none" stroke="${p.patternStroke}" stroke-width=".03"/>
    <circle cx=".4" cy=".4" r=".045" fill="${p.patternDot}"/>
  </pattern>
  <linearGradient id="crossBase" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.cross[0]}"/><stop offset=".5" stop-color="${p.cross[1]}"/><stop offset="1" stop-color="${p.cross[2]}"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.gold[0]}"/><stop offset=".26" stop-color="${p.gold[1]}"/><stop offset=".55" stop-color="${p.gold[2]}"/><stop offset=".78" stop-color="${p.gold[3]}"/><stop offset="1" stop-color="${p.gold[4]}"/></linearGradient>
  <radialGradient id="goldRad" cx=".38" cy=".3" r=".82"><stop offset="0" stop-color="${p.goldRad[0]}"/><stop offset=".35" stop-color="${p.goldRad[1]}"/><stop offset=".75" stop-color="${p.goldRad[2]}"/><stop offset="1" stop-color="${p.goldRad[3]}"/></radialGradient>
  <radialGradient id="medal" cx=".36" cy=".3" r=".86"><stop offset="0" stop-color="${p.medal[0]}"/><stop offset=".6" stop-color="${p.medal[1]}"/><stop offset="1" stop-color="${p.medal[2]}"/></radialGradient>
  <pattern id="yardPattern" width=".36" height=".36" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <path d="M0 .18 H.36" stroke="${p.yardPatternLight}" stroke-width=".035"/>
    <path d="M.18 0 V.36" stroke="${p.yardPatternDark}" stroke-width=".03"/>
  </pattern>
  <radialGradient id="plateShade" cx=".5" cy=".46" r=".76"><stop offset=".5" stop-color="${p.yardShade}" stop-opacity="0"/><stop offset="1" stop-color="${p.yardShade}" stop-opacity="1"/></radialGradient>
  <linearGradient id="bannerGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.banner[0]}"/><stop offset=".5" stop-color="${p.banner[1]}"/><stop offset="1" stop-color="${p.banner[2]}"/></linearGradient>
  <radialGradient id="portalGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6d8" stop-opacity=".9"/><stop offset=".5" stop-color="#f0c060" stop-opacity=".35"/><stop offset="1" stop-color="#f0c060" stop-opacity="0"/></radialGradient>
  <filter id="fGlow" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation=".09" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="fSoft" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy=".07" stdDeviation=".075" flood-color="${p.dropColor}" flood-opacity="${p.dropOpacity}"/></filter>
  <filter id="fStar" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation=".05" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  ${COLORS.map((c) => colorDefs(c, p)).join('')}`;
}

/* ------------------------------------------------------------------ */
/* Board art                                                           */
/* ------------------------------------------------------------------ */

const WEDGES = {
  red: { poly: 'M6 6 L6 9 L7.5 7.5 Z', sheen: 'M6.05 6.16 L6.05 8.84 L6.72 7.5 Z', edge: 'M6 6 L7.5 7.5 L6 9' },
  green: { poly: 'M6 6 L9 6 L7.5 7.5 Z', sheen: 'M6.16 6.05 L8.84 6.05 L7.5 6.72 Z', edge: 'M6 6 L7.5 7.5 L9 6' },
  yellow: { poly: 'M9 6 L9 9 L7.5 7.5 Z', sheen: 'M8.95 6.16 L8.95 8.84 L8.28 7.5 Z', edge: 'M9 6 L7.5 7.5 L9 9' },
  blue: { poly: 'M6 9 L9 9 L7.5 7.5 Z', sheen: 'M6.16 8.95 L8.84 8.95 L7.5 8.28 Z', edge: 'M6 9 L7.5 7.5 L9 9' },
};

const RING_COLOR = COLORS.flatMap((color) => Array(13).fill(color));

function ringCellMarkup(i, p) {
  const [row, col] = RING[i];
  const color = RING_COLOR[i];
  const isStart = STARTS[color] === i;
  const isSafe = SAFE_SET.has(i);
  const x = col + 0.07;
  const y = row + 0.07;
  let s = `<g class="cell cell-${color}${isStart ? ' is-start' : ''}${isSafe ? ' is-safe' : ''}">`;
  s += `<rect x="${f(x)}" y="${f(y)}" width=".86" height=".86" rx=".2" fill="url(#tile-${color}${isStart ? '-hi' : ''})" stroke="${p.cellStroke}" stroke-width=".04"/>`;
  s += `<rect x="${f(x + 0.055)}" y="${f(y + 0.045)}" width=".75" height=".31" rx=".13" fill="#fff" opacity="${isSafe ? 0.26 : 0.17}"/>`;
  s += `<rect x="${f(x + 0.1)}" y="${f(y + 0.68)}" width=".66" height=".11" rx=".055" fill="${p.cellShadow}"/>`;
  if (!isSafe) {
    s += `<path d="M${f(col + 0.18)} ${f(row + 0.66)} L${f(col + 0.66)} ${f(row + 0.18)}" stroke="#fff" stroke-width=".05" opacity=".22" stroke-linecap="round"/>`;
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.56)}" r=".06" fill="#fff" opacity=".3"/>`;
  }
  if (isSafe) {
    // Gold star medallion: reserved strictly for the eight safe ring cells.
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".3" fill="${p.safeMedallion}"/>`;
    s += `<path class="safe-star" data-ring="${i}" d="${starPath(col + 0.5, row + 0.5, isStart ? 0.29 : 0.26, isStart ? 0.125 : 0.11)}" fill="url(#goldRad)" stroke="#7a4b12" stroke-width=".028" stroke-linejoin="round" filter="url(#fGlow)"/>`;
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".055" fill="#fffbe6" opacity=".95"/>`;
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".16" fill="none" stroke="#fff3c8" stroke-width=".025" opacity=".55"/>`;
  }
  s += '</g>';
  return s;
}

function homeColumnMarkup(color, p) {
  const tones = p.tones[color];
  // The final home cell carries a "home gate" emblem: a colour-matched medallion
  // with a gold chevron pointing at the centre crest (the direction of travel
  // home) and a jewel at its tail. It is deliberately NOT a star — gold stars
  // are reserved for the eight safe ring cells.
  const [gateRow, gateCol] = HOME_COLUMNS[color][4];
  const gx = gateCol + 0.5;
  const gy = gateRow + 0.5;
  const gateAngle = Math.round((Math.atan2(7.5 - gy, 7.5 - gx) * 180) / Math.PI);
  return HOME_COLUMNS[color].map(([row, col], k) => {
    const x = col + 0.06;
    const y = row + 0.06;
    const last = k === 4;
    let s = `<g class="cell lane lane-${color}${last ? ' is-gate' : ''}">`;
    s += `<rect x="${f(x)}" y="${f(y)}" width=".88" height=".88" rx=".2" fill="url(#lane-${color})" stroke="${p.cellStroke}" stroke-width=".04"/>`;
    s += `<rect x="${f(x + 0.06)}" y="${f(y + 0.05)}" width=".76" height=".3" rx=".13" fill="#fff" opacity=".22"/>`;
    if (last) {
      s += `<g class="home-gate" data-gate="${color}">`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".38" fill="url(#portalGlow)" opacity=".7"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy + 0.025)}" r=".31" fill="${p.crestShadow}" opacity=".7"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".3" fill="url(#plate-${color})" stroke="url(#goldRad)" stroke-width=".06"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".3" fill="url(#plateShade)"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".235" fill="${p.gateInner}" stroke="${tones.pale}" stroke-opacity=".5" stroke-width=".026"/>`;
      s += `<g transform="translate(${f(gx)} ${f(gy)}) rotate(${gateAngle})">`;
      s += `<path class="gate-chevron" d="M-.15 -.17 L.08 0 L-.15 .17 L-.065 .17 L.165 0 L-.065 -.17 Z" fill="url(#goldRad)" stroke="#5a3a10" stroke-width=".022" stroke-linejoin="round"/>`;
      s += `<circle cx="-.205" cy="0" r=".055" fill="${tones.pale}" stroke="${tones.deep}" stroke-width=".028"/>`;
      s += '<circle cx="-.22" cy="-.018" r=".02" fill="#fff" opacity=".9"/>';
      s += '</g>';
      s += '</g>';
    } else {
      s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".1" fill="${tones.deep}" opacity=".35"/>`;
      s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".1" fill="none" stroke="#fff" stroke-width=".03" opacity=".4"/>`;
    }
    s += '</g>';
    return s;
  }).join('');
}

function yardMarkup(color, p) {
  const meta = PLAYER_META[color];
  const m = p.tones[color];
  const L = YARD_LAYOUT[color];
  const plate = L.plate;
  let s = `<g class="yard yard-${color}" data-yard="${color}">`;
  // Thick 3D plinth: drop shadow, extruded side wall, then the top plate.
  s += `<rect x="${f(plate.x + 0.05)}" y="${f(plate.y + 0.26)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="${p.yardShadow}" filter="url(#fSoft)"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y + 0.15)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="${m.deep}" stroke="${p.yardPlinthEdge}" stroke-width=".04"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y + 0.09)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="${m.dark}"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="url(#plate-${color})" stroke="${p.yardStroke}" stroke-width=".04"/>`;
  s += `<path d="M${f(plate.x + plate.rx)} ${f(plate.y + 0.07)} H${f(plate.x + plate.w - plate.rx)}" stroke="#fff" stroke-width=".08" stroke-linecap="round" opacity=".35"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="url(#yardPattern)"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="url(#plateShade)"/>`;
  s += `<path d="M${f(plate.x + 0.6)} ${f(plate.y + 1.5)} C${f(plate.x + 0.95)} ${f(plate.y + 0.8)} ${f(plate.x + 1.9)} ${f(plate.y + 0.55)} ${f(plate.x + 3.2)} ${f(plate.y + 0.52)}" fill="none" stroke="${p.yardGloss}" stroke-width=".09" stroke-linecap="round"/>`;
  s += `<rect x="${f(plate.x + 0.2)}" y="${f(plate.y + 0.2)}" width="${f(plate.w - 0.4)}" height="${f(plate.h - 0.4)}" rx="${f(plate.rx - 0.16)}" fill="none" stroke="${p.innerLight}" stroke-width=".035"/>`;
  s += `<rect x="${f(plate.x + 0.29)}" y="${f(plate.y + 0.29)}" width="${f(plate.w - 0.58)}" height="${f(plate.h - 0.58)}" rx="${f(plate.rx - 0.24)}" fill="none" stroke="${p.innerDark}" stroke-width=".03"/>`;
  // corner gems
  for (const [ox, oy] of [[0.78, 0.78], [4.22, 0.78], [0.78, 4.22], [4.22, 4.22]]) {
    s += `<path d="${sparkPath(plate.x + ox, plate.y + oy, 0.13, 0.035)}" fill="${m.pale}" opacity=".55"/>`;
  }
  // portrait medallion
  const pt = L.portrait;
  s += `<circle cx="${f(pt.x)}" cy="${f(pt.y + 0.07)}" r="1.24" fill="${p.portraitShadow}"/>`;
  s += `<circle cx="${f(pt.x)}" cy="${f(pt.y)}" r="1.19" fill="url(#gold)"/>`;
  s += `<circle cx="${f(pt.x)}" cy="${f(pt.y)}" r="1.07" fill="${m.deep}"/>`;
  s += `<circle cx="${f(pt.x)}" cy="${f(pt.y)}" r="1.01" fill="${p.portraitBg}"/>`;
  s += `<circle cx="${f(pt.x)}" cy="${f(pt.y)}" r=".99" fill="none" stroke="${p.portraitRing}" stroke-width=".035"/>`;
  s += `<g class="yard-portrait" data-portrait="${color}" data-art="${color}">${characterMarkup(color, `yard-${color}`, `x="${f(pt.x - 0.92)}" y="${f(pt.y - 0.92)}" width="1.84" height="1.84"`)}</g>`;
  // Active-turn home highlight: a pulsing ring around the whole yard plate.
  // Light boards use the vivid player colours so the ring stays bright against pale yards.
  const glowOuter = p.vividHomeGlow ? meta.main : m.pale;
  const glowInner = p.vividHomeGlow ? meta.light : m.light;
  s += `<rect class="yard-glow" x="${f(plate.x - 0.14)}" y="${f(plate.y - 0.14)}" width="${f(plate.w + 0.28)}" height="${f(plate.h + 0.28)}" rx="${f(plate.rx + 0.14)}" fill="none" stroke="${glowOuter}" stroke-width="${p.vividHomeGlow ? '.2' : '.16'}" filter="url(#fGlow)" pointer-events="none"/>`;
  s += `<rect class="yard-glow-inner" x="${f(plate.x - 0.02)}" y="${f(plate.y - 0.02)}" width="${f(plate.w + 0.04)}" height="${f(plate.h + 0.04)}" rx="${f(plate.rx + 0.02)}" fill="none" stroke="${glowInner}" stroke-width="${p.vividHomeGlow ? '.1' : '.07'}" pointer-events="none"/>`;
  for (const [ox, oy] of [[0.84, -0.84], [-0.84, -0.84], [0.84, 0.84], [-0.84, 0.84]]) {
    s += `<circle cx="${f(pt.x + ox)}" cy="${f(pt.y + oy)}" r=".095" fill="${m.light}" stroke="#3a2408" stroke-width=".04"/>`;
    s += `<circle cx="${f(pt.x + ox - 0.03)}" cy="${f(pt.y + oy - 0.03)}" r=".03" fill="#fff" opacity=".85"/>`;
  }
  // engraved name banner
  const b = L.banner;
  s += `<rect x="${f(b.x - b.w / 2)}" y="${f(b.y - b.h / 2 + 0.05)}" width="${f(b.w)}" height="${f(b.h)}" rx="${f(b.h / 2)}" fill="${p.bannerShadow}"/>`;
  s += `<rect x="${f(b.x - b.w / 2)}" y="${f(b.y - b.h / 2)}" width="${f(b.w)}" height="${f(b.h)}" rx="${f(b.h / 2)}" fill="url(#bannerGrad)" stroke="url(#gold)" stroke-width=".045"/>`;
  s += `<path d="M${f(b.x - b.w / 2 + 0.42)} ${f(b.y - b.h / 2 + 0.08)} H${f(b.x + b.w / 2 - 0.42)}" stroke="#fff" stroke-width=".03" opacity=".18" stroke-linecap="round"/>`;
  s += `<circle cx="${f(b.x - b.w / 2 + 0.3)}" cy="${f(b.y)}" r=".075" fill="${m.light}" stroke="#2a1806" stroke-width=".03"/>`;
  s += `<circle cx="${f(b.x + b.w / 2 - 0.3)}" cy="${f(b.y)}" r=".075" fill="${m.light}" stroke="#2a1806" stroke-width=".03"/>`;
  s += `<text class="yard-name" data-yard-name="${color}" x="${f(b.x)}" y="${f(b.y + 0.015)}" text-anchor="middle" dominant-baseline="central" fill="${m.pale}" style="font-size:0.235px;font-weight:700;letter-spacing:0.055px">${meta.character.toUpperCase()}</text>`;
  // four token sockets
  for (const sock of L.sockets) {
    s += `<circle cx="${f(sock.x)}" cy="${f(sock.y + 0.03)}" r="${f(sock.r + 0.06)}" fill="${p.socketShadow}"/>`;
    s += `<circle cx="${f(sock.x)}" cy="${f(sock.y)}" r="${f(sock.r)}" fill="${p.socketBg}" stroke="${p.socketStroke}" stroke-width=".045"/>`;
    s += `<circle cx="${f(sock.x)}" cy="${f(sock.y)}" r="${f(sock.r - 0.07)}" fill="none" stroke="${p.socketInner}" stroke-width=".04"/>`;
    s += `<path d="M${f(sock.x - sock.r * 0.62)} ${f(sock.y + 0.12 * sock.r)} A${f(sock.r * 0.8)} ${f(sock.r * 0.8)} 0 0 1 ${f(sock.x)} ${f(sock.y - sock.r * 0.8 + 0.02)}" fill="none" stroke="${p.socketArc}" stroke-width=".045" stroke-linecap="round"/>`;
  }
  s += '</g>';
  return s;
}

function centerMarkup(p) {
  let s = '<g class="center">';
  for (const color of COLORS) {
    const w = WEDGES[color];
    s += `<g class="wedge wedge-${color}" data-wedge="${color}">`;
    s += `<path d="${w.poly}" fill="url(#wedge-${color})"/>`;
    s += `<path d="${w.sheen}" fill="#fff" opacity=".2"/>`;
    s += `<path class="wedge-glow" d="${w.poly}" fill="#fff"/>`;
    s += `<path d="${w.edge}" fill="none" stroke="${p.wedgeEdge}" stroke-width=".04" stroke-linejoin="round"/>`;
    s += '</g>';
  }
  s += `<circle cx="7.5" cy="7.5" r="1.5" fill="none" stroke="${p.centerRing}" stroke-width=".5"/>`;
  // central crest
  s += '<g class="crest">';
  s += `<circle cx="7.5" cy="7.56" r=".92" fill="${p.crestShadow}" filter="url(#fSoft)"/>`;
  s += '<circle cx="7.5" cy="7.5" r=".84" fill="url(#gold)"/>';
  s += '<circle cx="7.5" cy="7.5" r=".74" fill="url(#medal)"/>';
  s += `<circle cx="7.5" cy="7.5" r=".74" fill="none" stroke="${p.crestRing}" stroke-width=".03"/>`;
  s += '<g transform="translate(7.5 7.56)">';
  s += '<path d="M-.44 .2 L-.5 -.2 L-.21 -.02 L0 -.37 L.21 -.02 L.5 -.2 L.44 .2 Z" fill="url(#gold)" stroke="#553306" stroke-width=".032" stroke-linejoin="round"/>';
  s += '<rect x="-.44" y=".15" width=".88" height=".17" rx=".06" fill="url(#gold)" stroke="#553306" stroke-width=".032"/>';
  s += '<circle cx="0" cy="-.37" r=".085" fill="url(#goldRad)" stroke="#553306" stroke-width=".028"/>';
  s += '<circle cx="-.5" cy="-.2" r=".075" fill="url(#goldRad)" stroke="#553306" stroke-width=".028"/>';
  s += '<circle cx=".5" cy="-.2" r=".075" fill="url(#goldRad)" stroke="#553306" stroke-width=".028"/>';
  s += '<circle cx="0" cy=".235" r=".058" fill="#ff4d5a"/><circle cx="-.25" cy=".235" r=".048" fill="#49b6ff"/><circle cx=".25" cy=".235" r=".048" fill="#46d68f"/>';
  s += '<path d="M-.32 -.04 L-.32 .1" stroke="#fff" stroke-width=".055" opacity=".6" stroke-linecap="round"/>';
  s += '<path d="M-.12 -.07 L-.12 .05" stroke="#fff" stroke-width=".04" opacity=".4" stroke-linecap="round"/>';
  s += `<path d="${sparkPath(-0.56, -0.46, 0.15, 0.022)}" fill="#fff8dc"/><path d="${sparkPath(0.5, -0.36, 0.11, 0.018)}" fill="#fff8dc"/><path d="${sparkPath(0.4, 0.52, 0.09, 0.014)}" fill="#fff8dc"/>`;
  s += '</g></g></g>';
  return s;
}

/** Complete static board markup (defs + felt + yards + path + center). */
export function buildBoardMarkup(theme = 'dark') {
  const p = paletteFor(theme);
  let s = `<defs>${boardDefs(p)}</defs>`;
  s += '<rect x="0" y="0" width="15" height="15" fill="url(#bgFelt)"/>';
  s += '<rect x="0" y="0" width="15" height="15" fill="url(#feltPattern)"/>';
  s += '<path d="M6 0 H9 V6 H15 V9 H9 V15 H6 V9 H0 V6 H6 Z" fill="url(#crossBase)"/>';
  s += `<path d="M6.07 0.07 H8.93 V6.07 H14.93 V8.93 H8.93 V14.93 H6.07 V8.93 H0.07 V6.07 H6.07 Z" fill="none" stroke="${p.crossEdge}" stroke-width=".035"/>`;
  for (const color of COLORS) s += yardMarkup(color, p);
  for (let i = 0; i < RING.length; i += 1) s += ringCellMarkup(i, p);
  for (const color of COLORS) s += homeColumnMarkup(color, p);
  s += centerMarkup(p);
  s += '<rect x="0" y="0" width="15" height="15" fill="url(#feltVig)" pointer-events="none"/>';
  s += `<rect x="0.04" y="0.04" width="14.92" height="14.92" rx=".34" fill="none" stroke="${p.outerBorder}" stroke-width=".06" pointer-events="none"/>`;
  return s;
}

/* ------------------------------------------------------------------ */
/* Pawn art (authored centred on origin, ~0.9 units tall)             */
/* ------------------------------------------------------------------ */

export function pawnMarkup(color) {
  const m = PLAYER_META[color];
  return `
  <ellipse class="pawn-halo" cx="0" cy="0.02" rx="0.52" ry="0.54" fill="url(#halo-${color})"/>
  <ellipse cx="0" cy="0.455" rx="0.37" ry="0.11" fill="#000" opacity=".55"/>
  <ellipse cx="0" cy="0.435" rx="0.31" ry="0.08" fill="#000" opacity=".35"/>
  <path d="M-0.335 0.36 C-0.35 0.22 -0.22 0.15 -0.165 0.02 L0.165 0.02 C0.22 0.15 0.35 0.22 0.335 0.36 C0.26 0.46 -0.26 0.46 -0.335 0.36 Z" fill="url(#pawn-${color})" stroke="${m.dark}" stroke-width="0.028"/>
  <path d="M0.02 0.03 C0.13 0.06 0.26 0.16 0.3 0.32 C0.28 0.42 -0.02 0.44 -0.02 0.44 Z" fill="${m.deep}" opacity=".38"/>
  <ellipse cx="0" cy="0.365" rx="0.372" ry="0.115" fill="url(#pawn-${color}-base)" stroke="${m.deep}" stroke-width=".02"/>
  <ellipse cx="0" cy="0.34" rx="0.335" ry="0.085" fill="${m.main}"/>
  <path d="M-0.3 0.345 A0.33 0.085 0 0 1 0.3 0.345" fill="none" stroke="#fff" stroke-width=".035" opacity=".45" stroke-linecap="round"/>
  <path d="M-0.27 0.33 C-0.25 0.22 -0.165 0.14 -0.12 0.03" fill="none" stroke="#fff" stroke-width="0.055" opacity=".5" stroke-linecap="round"/>
  <circle cx="0" cy="-0.27" r="0.215" fill="url(#pawn-${color})" stroke="${m.dark}" stroke-width="0.028"/>
  <path d="M0.05 -0.44 A0.2 0.2 0 0 1 0.19 -0.3 C0.15 -0.36 0.09 -0.41 0.02 -0.42 Z" fill="${m.deep}" opacity=".4"/>
  <ellipse cx="-0.075" cy="-0.345" rx="0.07" ry="0.04" fill="#fff" opacity=".88" transform="rotate(-30 -0.075 -0.345)"/>
  <ellipse cx="0.02" cy="-0.225" rx="0.026" ry="0.018" fill="#fff" opacity=".6"/>
  <path d="M0.145 -0.1 C0.215 0.02 0.27 0.17 0.285 0.34" fill="none" stroke="${m.deep}" stroke-width="0.045" opacity=".4" stroke-linecap="round"/>
  <ellipse cx="0" cy="-0.078" rx="0.2" ry="0.068" fill="url(#gold)" stroke="#6a4208" stroke-width="0.022"/>
  <ellipse cx="0" cy="-0.094" rx="0.15" ry="0.036" fill="#fff" opacity=".45"/>
  <path d="M-0.18 -0.07 A0.19 0.06 0 0 1 0.02 -0.09" fill="none" stroke="#fff8dc" stroke-width=".015" opacity=".7"/>
  <circle cx="-0.1" cy="-0.08" r="0.028" fill="#fff8dc" opacity=".95"/>
  <circle cx="0.115" cy="-0.068" r="0.019" fill="#fff8dc" opacity=".75"/>`;
}

/* ------------------------------------------------------------------ */
/* Token layout helpers                                                */
/* ------------------------------------------------------------------ */

export const TOKEN_BASE_SCALE = 0.78;
// Stacked pawns: wider diagonal offsets + a slightly smaller scale for 3-4
// stacks keep every pawn separately legible on small boards while the whole
// group still sits inside its cell (offsets are in board units, ±0.44 = cell edge).
const STACK_OFFSETS = {
  2: [[-0.24, -0.14], [0.24, 0.14]],
  3: [[-0.25, -0.16], [0.25, -0.16], [0, 0.2]],
  4: [[-0.24, -0.18], [0.24, -0.18], [-0.24, 0.18], [0.24, 0.18]],
};
const STACK_SCALE = { 1: 1, 2: 0.84, 3: 0.72, 4: 0.62 };

/** Compute where every token should be drawn for a given engine state. */
export function computeTokenPoints(state) {
  const items = [];
  const groups = new Map();
  for (const player of state.players) {
    if (!player.active) continue;
    for (let i = 0; i < TOKENS_PER_PLAYER; i += 1) {
      const pos = player.tokens[i];
      let item;
      if (pos === YARD_POS) {
        const p = yardSlotPoint(player.color, i);
        item = { color: player.color, index: i, x: p.x, y: p.y, scale: p.scale, group: null };
      } else if (pos === HOME_POS) {
        const p = FINISH_SLOTS[player.color][i];
        item = { color: player.color, index: i, x: p.x, y: p.y, scale: FINISH_SCALE, group: null };
      } else {
        const cell = cellOf(player.color, pos);
        if (!cell) continue;
        const key = `c${cell[0]}-${cell[1]}`;
        item = { color: player.color, index: i, x: cell[1] + 0.5, y: cell[0] + 0.5, scale: TOKEN_BASE_SCALE, group: key };
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      items.push(item);
    }
  }
  for (const list of groups.values()) {
    const n = Math.min(list.length, 4);
    if (n < 2) continue;
    const offsets = STACK_OFFSETS[n];
    list.forEach((item, k) => {
      const [ox, oy] = offsets[Math.min(k, offsets.length - 1)];
      item.x += ox;
      item.y += oy;
      item.scale = TOKEN_BASE_SCALE * STACK_SCALE[Math.min(list.length, 4)];
    });
  }
  return items;
}

/** Visual path of a move: every intermediate cell, then (if finishing) the wedge slot. */
export function hopPathFor(color, move) {
  const pts = [];
  const first = move.fromYard ? 0 : move.from + 1;
  const last = move.finishes ? HOME_POS : move.to;
  for (let p = first; p <= last; p += 1) {
    let cell = null;
    if (p === HOME_POS) cell = HOME_COLUMNS[color][4];
    else cell = cellOf(color, p);
    if (cell) pts.push({ x: cell[1] + 0.5, y: cell[0] + 0.5, scale: TOKEN_BASE_SCALE });
  }
  if (move.finishes) {
    const slot = FINISH_SLOTS[color][move.tokenIndex];
    pts.push({ x: slot.x, y: slot.y, scale: FINISH_SCALE });
  }
  return pts;
}

/* ------------------------------------------------------------------ */
/* Renderer                                                            */
/* ------------------------------------------------------------------ */

export function createBoardRenderer(svgEl, initialTheme = 'dark') {
  svgEl.innerHTML = '<g id="boardArt"></g><g id="fxLayer" pointer-events="none"></g><g id="tokenLayer"></g>';
  const boardArt = svgEl.querySelector('#boardArt');
  const fxLayer = svgEl.querySelector('#fxLayer');
  const tokenLayer = svgEl.querySelector('#tokenLayer');
  let wedges = {};
  let nameEls = {};
  let yardEls = {};

  const tokens = {};
  const points = {};
  COLORS.forEach((color, ci) => {
    tokens[color] = [];
    points[color] = [];
    for (let i = 0; i < TOKENS_PER_PLAYER; i += 1) {
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'token');
      g.setAttribute('data-color', color);
      g.setAttribute('data-index', String(i));
      g.style.setProperty('--d', (ci * 0.55 + i * 0.9 + 0.4).toFixed(2));
      g.innerHTML = `<circle class="token-hit" cx="0" cy="0" r="0.56" fill="transparent"/>`
        + `<g class="token-fx"><g class="pawn-art">${pawnMarkup(color)}</g></g>`;
      tokenLayer.appendChild(g);
      tokens[color].push(g);
      points[color].push({ x: 0, y: 0, scale: TOKEN_BASE_SCALE });
    }
  });

  let flashTimer = 0;
  let boardTheme = initialTheme === 'light' ? 'light' : 'dark';
  let activeHomeColor = null;
  let winnerColor = null;
  let currentArts = null;
  let lastState = null;

  function bindBoardRefs() {
    wedges = {};
    for (const color of COLORS) wedges[color] = svgEl.querySelector(`.wedge[data-wedge="${color}"]`);
    nameEls = {};
    svgEl.querySelectorAll('.yard-name').forEach((el) => { nameEls[el.dataset.yardName] = el; });
    yardEls = {};
    svgEl.querySelectorAll('.yard[data-yard]').forEach((el) => { yardEls[el.dataset.yard] = el; });
  }

  /** Repaint the static board art for a theme without disturbing tokens/fx. */
  function setTheme(theme) {
    const next = theme === 'light' ? 'light' : 'dark';
    boardTheme = next;
    boardArt.innerHTML = buildBoardMarkup(next);
    bindBoardRefs();
    setWinner(winnerColor);
    setActiveHome(activeHomeColor);
    if (currentArts) setCharacters(currentArts);
    if (lastState) layout(lastState);
  }

  function place(color, index, point) {
    const p = { x: point.x, y: point.y, scale: point.scale };
    points[color][index] = p;
    tokens[color][index].setAttribute('transform', `translate(${f(p.x)} ${f(p.y)}) scale(${f(p.scale)})`);
  }

  /** Snap every token to its engine position (also updates names + inactive seats). */
  function layout(state) {
    lastState = state;
    const rendered = computeTokenPoints(state);
    for (const player of state.players) {
      const ghost = nameEls[player.color];
      if (ghost && ghost.textContent !== player.name.toUpperCase()) ghost.textContent = player.name.toUpperCase();
      if (!player.active) {
        for (let i = 0; i < TOKENS_PER_PLAYER; i += 1) {
          tokens[player.color][i].classList.add('off');
          tokens[player.color][i].classList.remove('can-move', 'dimmed');
          cancelFx(tokens[player.color][i]);
        }
      }
    }
    for (const item of rendered) {
      const el = tokens[item.color][item.index];
      el.classList.remove('off');
      place(item.color, item.index, item);
    }
  }

  function cancelFx(el) {
    const fx = el.querySelector('.token-fx');
    fx.getAnimations().forEach((a) => a.cancel());
    fx.style.opacity = '';
  }

  function pointOf(color, index) {
    return points[color][index];
  }

  /** Animate one hop from the token's current point to `to`. Resolves when landed. */
  function hop(color, index, to, ms) {
    const el = tokens[color][index];
    const fx = el.querySelector('.token-fx');
    const from = points[color][index];
    const s = to.scale;
    const dx = (to.x - from.x) / s;
    const dy = (to.y - from.y) / s;
    const dist = Math.hypot(dx, dy);
    // SVG user units == CSS px inside the SVG, so these offsets are board units.
    const lift = Math.min(0.72, 0.3 + dist * 0.16);
    place(color, index, to);
    fx.getAnimations().forEach((a) => a.cancel());
    fx.style.transform = '';
    const a = fx.animate([
      { transform: `translate(${f(-dx)}px, ${f(-dy)}px) scale(1)` },
      { transform: `translate(${f(-dx * 0.5)}px, ${f(-dy * 0.5 - lift)}px) scale(1.1)`, offset: 0.42 },
      { transform: `translate(0px, ${f(-lift * 0.22)}px) scale(1.06)`, offset: 0.8 },
      { transform: 'translate(0px, 0px) scale(0.9)', offset: 0.92 },
      { transform: 'translate(0px, 0px) scale(1)' },
    ], { duration: Math.max(40, ms), easing: 'linear', fill: 'none' });
    return a.finished.catch(() => {});
  }

  /** Capture: zoom out + fade. Resolves when gone. */
  function captureFx(color, index, ms) {
    const el = tokens[color][index];
    const fx = el.querySelector('.token-fx');
    fx.getAnimations().forEach((a) => a.cancel());
    const a = fx.animate([
      { transform: 'scale(1) rotate(0deg)', opacity: 1 },
      { transform: 'scale(1.3) rotate(-16deg)', opacity: 1, offset: 0.35 },
      { transform: 'scale(0.12) rotate(30deg)', opacity: 0 },
    ], { duration: Math.max(60, ms), easing: 'ease-in', fill: 'forwards' });
    return a.finished.catch(() => {});
  }

  /** Hide a token instantly (used between capture zoom-out and yard return). */
  function hideToken(color, index) {
    const fx = tokens[color][index].querySelector('.token-fx');
    fx.getAnimations().forEach((a) => a.cancel());
    fx.style.opacity = '0';
  }

  /** Pop a token into its new spot (yard return / home arrival). */
  function popIn(color, index, ms) {
    const el = tokens[color][index];
    const fx = el.querySelector('.token-fx');
    fx.getAnimations().forEach((a) => a.cancel());
    fx.style.opacity = '';
    fx.style.transform = '';
    const a = fx.animate([
      { transform: 'translateY(-0.4px) scale(0.3)', opacity: 0 },
      { transform: 'translateY(0px) scale(1.18)', opacity: 1, offset: 0.6 },
      { transform: 'translateY(0px) scale(1)', opacity: 1 },
    ], { duration: Math.max(80, ms), easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'none' });
    return a.finished.catch(() => {});
  }

  /** Spark burst at a board point (board units). */
  function burst(x, y, color, count = 10, spread = 0.95) {
    const m = PLAYER_META[color];
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('transform', `translate(${f(x)} ${f(y)})`);
    fxLayer.appendChild(g);
    let remaining = count;
    for (let k = 0; k < count; k += 1) {
      const isStar = k % 3 === 0;
      const el = document.createElementNS(SVG_NS, isStar ? 'path' : 'circle');
      if (isStar) {
        el.setAttribute('d', sparkPath(0, 0, 0.1 + Math.random() * 0.06, 0.02));
        el.setAttribute('fill', k % 2 ? '#fff6d5' : m.light);
      } else {
        el.setAttribute('r', f(0.03 + Math.random() * 0.035));
        el.setAttribute('fill', k % 2 ? '#ffe08a' : m.light);
      }
      g.appendChild(el);
      const ang = (Math.PI * 2 * k) / count + (Math.random() - 0.5) * 0.7;
      const dist = spread * (0.5 + Math.random() * 0.65);
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist - 0.12;
      const anim = el.animate([
        { transform: 'translate(0px, 0px) scale(0.4) rotate(0deg)', opacity: 1 },
        { transform: `translate(${f(dx * 0.62)}px, ${f(dy * 0.62 - 0.12)}px) scale(1.15) rotate(40deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${f(dx)}px, ${f(dy + 0.2)}px) scale(0.2) rotate(110deg)`, opacity: 0 },
      ], { duration: 300 + Math.random() * 110, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
      anim.finished.catch(() => {}).then(() => {
        remaining -= 1;
        if (remaining === 0) g.remove();
      });
    }
  }

  function setMovable(color, indices, dimOthers = false) {
    const movable = indices instanceof Set ? indices : new Set(indices || []);
    for (const c of COLORS) {
      tokens[c].forEach((el, i) => {
        const can = c === color && movable.has(i);
        el.classList.toggle('can-move', can);
        el.classList.toggle('dimmed', Boolean(dimOthers) && c === color && !can);
        if (can) cancelHover(el);
      });
    }
  }

  function cancelHover(el) {
    // No-op hook kept for clarity: hover lift is pure CSS and never blocks WAAPI.
    void el;
  }

  function clearMovable() {
    for (const c of COLORS) {
      for (const el of tokens[c]) el.classList.remove('can-move', 'dimmed');
    }
  }

  function setWinner(color) {
    winnerColor = color || null;
    for (const c of COLORS) {
      if (wedges[c]) wedges[c].classList.toggle('won', c === color);
    }
  }

  /** Highlight the yard (home) of the player whose turn it is. */
  function setActiveHome(color) {
    activeHomeColor = color || null;
    for (const c of COLORS) {
      const el = yardEls[c];
      if (el) el.classList.toggle('is-active', c === color);
    }
  }

  /** Swap the champion portrait painted in each yard medallion. */
  function setCharacters(artByColor) {
    currentArts = artByColor || null;
    for (const color of COLORS) {
      const art = artByColor && artByColor[color] ? artByColor[color] : color;
      const group = svgEl.querySelector(`.yard-portrait[data-portrait="${color}"]`);
      if (!group || group.dataset.art === art) continue;
      group.dataset.art = art;
      const p = YARD_LAYOUT[color].portrait;
      group.innerHTML = characterMarkup(art, `yard-${color}`, `x="${f(p.x - 0.92)}" y="${f(p.y - 0.92)}" width="1.84" height="1.84"`);
    }
  }

  function flashWedge(color, ms = 500) {
    const w = wedges[color];
    w.classList.remove('flash');
    // restart the animation
    void w.getBoundingClientRect();
    w.classList.add('flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => w.classList.remove('flash'), ms + 60);
  }

  setTheme(initialTheme);

  return {
    svg: svgEl,
    tokens,
    layout,
    pointOf,
    place,
    hop,
    captureFx,
    hideToken,
    popIn,
    burst,
    setMovable,
    clearMovable,
    setWinner,
    flashWedge,
    setActiveHome,
    setCharacters,
    setTheme,
    get theme() { return boardTheme; },
  };
}
