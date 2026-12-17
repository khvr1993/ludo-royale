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
/* Character portraits (viewBox 0 0 100 100, circular composition)     */
/* ------------------------------------------------------------------ */

const CHARACTER_DEFS = {
  red: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".32" r=".85"><stop offset="0" stop-color="#ff9a62"/><stop offset=".42" stop-color="#b8322f"/><stop offset=".8" stop-color="#4d0f17"/><stop offset="1" stop-color="#1c0509"/></radialGradient>
    <linearGradient id="${p}-steel" x1="0" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#f2f5fb"/><stop offset=".28" stop-color="#a9b4c8"/><stop offset=".62" stop-color="#5d687e"/><stop offset="1" stop-color="#232a3a"/></linearGradient>
    <linearGradient id="${p}-cape" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c22f37"/><stop offset=".55" stop-color="#7c1620"/><stop offset="1" stop-color="#360810"/></linearGradient>
    <linearGradient id="${p}-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d99573"/><stop offset=".5" stop-color="#f2bd9a"/><stop offset="1" stop-color="#b8725a"/></linearGradient>
    <linearGradient id="${p}-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c6"/><stop offset=".4" stop-color="#f3c35e"/><stop offset=".75" stop-color="#b97d24"/><stop offset="1" stop-color="#7a4c10"/></linearGradient>
    <linearGradient id="${p}-plume" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ff5a36"/><stop offset=".5" stop-color="#ff8b3d"/><stop offset="1" stop-color="#ffd27a"/></linearGradient>`,
  blue: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#c9ecff"/><stop offset=".4" stop-color="#4a8ee6"/><stop offset=".8" stop-color="#14336b"/><stop offset="1" stop-color="#071430"/></radialGradient>
    <linearGradient id="${p}-hair" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#d5eaff"/><stop offset="1" stop-color="#8fb4e0"/></linearGradient>
    <linearGradient id="${p}-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3f4"/><stop offset=".55" stop-color="#f3dbe6"/><stop offset="1" stop-color="#cfa9c6"/></linearGradient>
    <linearGradient id="${p}-cape" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f8ce0"/><stop offset=".5" stop-color="#1d4590"/><stop offset="1" stop-color="#0a1c46"/></linearGradient>
    <linearGradient id="${p}-silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#d9ecff"/><stop offset=".7" stop-color="#8fb6e6"/><stop offset="1" stop-color="#4a6ea8"/></linearGradient>
    <radialGradient id="${p}-gem" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".3" stop-color="#9fe4ff"/><stop offset=".7" stop-color="#2f8ee6"/><stop offset="1" stop-color="#124a9c"/></radialGradient>
    <radialGradient id="${p}-iris" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#bfeaff"/><stop offset=".6" stop-color="#3f9bea"/><stop offset="1" stop-color="#123c80"/></radialGradient>`,
  green: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#b6f5c9"/><stop offset=".4" stop-color="#2f9a6c"/><stop offset=".8" stop-color="#0c3a2a"/><stop offset="1" stop-color="#03130e"/></radialGradient>
    <linearGradient id="${p}-hood" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#7fe0a8"/><stop offset=".35" stop-color="#2f9f70"/><stop offset=".75" stop-color="#146044"/><stop offset="1" stop-color="#08301f"/></linearGradient>
    <linearGradient id="${p}-cape" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a8a62"/><stop offset=".55" stop-color="#12503a"/><stop offset="1" stop-color="#06231a"/></linearGradient>
    <linearGradient id="${p}-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8d2a8"/><stop offset=".55" stop-color="#e9b487"/><stop offset="1" stop-color="#b97a4f"/></linearGradient>
    <linearGradient id="${p}-mask" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f7a58"/><stop offset="1" stop-color="#0a3525"/></linearGradient>
    <radialGradient id="${p}-iris" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#c8f7a0"/><stop offset=".55" stop-color="#4fb85c"/><stop offset="1" stop-color="#14502a"/></radialGradient>
    <linearGradient id="${p}-leaf" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d6ffb0"/><stop offset=".5" stop-color="#5fd47e"/><stop offset="1" stop-color="#1c7a4a"/></linearGradient>`,
  yellow: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#fff0b0"/><stop offset=".4" stop-color="#e9a02e"/><stop offset=".8" stop-color="#6a3a08"/><stop offset="1" stop-color="#2a1402"/></radialGradient>
    <radialGradient id="${p}-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6cf" stop-opacity=".85"/><stop offset=".6" stop-color="#ffd66e" stop-opacity=".3"/><stop offset="1" stop-color="#ffd66e" stop-opacity="0"/></radialGradient>
    <linearGradient id="${p}-turban" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#fff1bd"/><stop offset=".35" stop-color="#f4bc4e"/><stop offset=".72" stop-color="#c9821f"/><stop offset="1" stop-color="#7c470c"/></linearGradient>
    <linearGradient id="${p}-robe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9a531"/><stop offset=".5" stop-color="#a35f14"/><stop offset="1" stop-color="#431f04"/></linearGradient>
    <linearGradient id="${p}-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7c98e"/><stop offset=".55" stop-color="#e0a160"/><stop offset="1" stop-color="#a35f2c"/></linearGradient>
    <linearGradient id="${p}-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7d0"/><stop offset=".4" stop-color="#f6c95c"/><stop offset=".75" stop-color="#c08422"/><stop offset="1" stop-color="#7a4a0e"/></linearGradient>
    <radialGradient id="${p}-gem" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff0e0"/><stop offset=".3" stop-color="#ff8a4a"/><stop offset=".7" stop-color="#e2342a"/><stop offset="1" stop-color="#7c0f12"/></radialGradient>
    <linearGradient id="${p}-plume" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff3c4"/><stop offset=".6" stop-color="#ffd36a"/><stop offset="1" stop-color="#fffbe8"/></linearGradient>
    <radialGradient id="${p}-iris" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fff0a8"/><stop offset=".55" stop-color="#e9a12a"/><stop offset="1" stop-color="#6a3a06"/></radialGradient>`,
  /* --- Marvel champions ------------------------------------------- */
  iron: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".32" r=".85"><stop offset="0" stop-color="#ffb27a"/><stop offset=".4" stop-color="#c22c2c"/><stop offset=".8" stop-color="#4c0c12"/><stop offset="1" stop-color="#180406"/></radialGradient>
    <linearGradient id="${p}-metal" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#ff8b6e"/><stop offset=".32" stop-color="#d9343a"/><stop offset=".7" stop-color="#8f141d"/><stop offset="1" stop-color="#43070d"/></linearGradient>
    <linearGradient id="${p}-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6cf"/><stop offset=".35" stop-color="#f6cc62"/><stop offset=".75" stop-color="#c08a26"/><stop offset="1" stop-color="#7a4a0e"/></linearGradient>
    <radialGradient id="${p}-eye" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#bdefff"/><stop offset="1" stop-color="#3aa8e6"/></radialGradient>`,
  spider: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#7fb4ff"/><stop offset=".42" stop-color="#2a4fb8"/><stop offset=".8" stop-color="#101c4a"/><stop offset="1" stop-color="#050818"/></radialGradient>
    <radialGradient id="${p}-mask" cx=".42" cy=".28" r=".9"><stop offset="0" stop-color="#ff7a6e"/><stop offset=".42" stop-color="#e0232e"/><stop offset=".82" stop-color="#95101c"/><stop offset="1" stop-color="#4c070e"/></radialGradient>
    <linearGradient id="${p}-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f86e6"/><stop offset=".55" stop-color="#1d3f9c"/><stop offset="1" stop-color="#0b1a4a"/></linearGradient>`,
  thunder: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#bfe1ff"/><stop offset=".4" stop-color="#3a6bc4"/><stop offset=".8" stop-color="#142a5c"/><stop offset="1" stop-color="#060d20"/></radialGradient>
    <linearGradient id="${p}-cape" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d63a3a"/><stop offset=".5" stop-color="#8a1418"/><stop offset="1" stop-color="#3c0709"/></linearGradient>
    <linearGradient id="${p}-silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#dbe6f5"/><stop offset=".72" stop-color="#93a5c4"/><stop offset="1" stop-color="#4c5c7c"/></linearGradient>
    <linearGradient id="${p}-hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".5" stop-color="#e8b84a"/><stop offset="1" stop-color="#a9761c"/></linearGradient>
    <linearGradient id="${p}-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe0c0"/><stop offset=".55" stop-color="#f2bf94"/><stop offset="1" stop-color="#c48a5e"/></linearGradient>
    <radialGradient id="${p}-iris" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#d6f0ff"/><stop offset=".55" stop-color="#3f8fe0"/><stop offset="1" stop-color="#123a80"/></radialGradient>`,
  hulk: (p) => `
    <radialGradient id="${p}-bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#c8ffb0"/><stop offset=".4" stop-color="#3aa83c"/><stop offset=".8" stop-color="#0e3c18"/><stop offset="1" stop-color="#041408"/></radialGradient>
    <radialGradient id="${p}-skin" cx=".42" cy=".28" r=".9"><stop offset="0" stop-color="#b6f07a"/><stop offset=".4" stop-color="#4fb540"/><stop offset=".8" stop-color="#1e7328"/><stop offset="1" stop-color="#0d3a14"/></radialGradient>
    <linearGradient id="${p}-hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2a30"/><stop offset="1" stop-color="#060608"/></linearGradient>
    <linearGradient id="${p}-purple" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a5fd6"/><stop offset=".6" stop-color="#5a2a96"/><stop offset="1" stop-color="#2a1050"/></linearGradient>`,
};

const CHARACTER_BODY = {
  /* --- Red: Ember Knight ------------------------------------------ */
  red: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="32" cy="22" r="28" fill="#fff" opacity=".09"/>
    <circle cx="14" cy="50" r="2.2" fill="#ffb347" opacity=".85"/><circle cx="87" cy="34" r="1.6" fill="#ffd27a" opacity=".8"/>
    <circle cx="84" cy="66" r="2.4" fill="#ff8a3d" opacity=".7"/><circle cx="10" cy="28" r="1.3" fill="#ffd27a" opacity=".7"/>
    <path d="M3 104 C6 84 24 76 38 72 L50 90 L62 72 C76 76 94 84 97 104 Z" fill="url(#${p}-cape)"/>
    <path d="M9 100 C13 86 26 79 38 76" fill="none" stroke="#ffb86b" stroke-width="1.6" opacity=".5" stroke-linecap="round"/>
    <path d="M20 85 C20 74 31 69 40 73 C45 76 44 86 42 94 Z" fill="url(#${p}-steel)" stroke="#1c2230" stroke-width="1"/>
    <path d="M80 85 C80 74 69 69 60 73 C55 76 56 86 58 94 Z" fill="url(#${p}-steel)" stroke="#1c2230" stroke-width="1"/>
    <circle cx="26" cy="82" r="2.3" fill="url(#${p}-gold)" stroke="#5a3708" stroke-width=".6"/><circle cx="74" cy="82" r="2.3" fill="url(#${p}-gold)" stroke="#5a3708" stroke-width=".6"/>
    <path d="M42 64 L58 64 L59 80 L50 86 L41 80 Z" fill="#8f4b3c"/>
    <path d="M26 46 C26 22 39 12 50 12 C61 12 74 22 74 46 L76 72 L62 72 L60 50 L40 50 L38 72 L24 72 Z" fill="#39435a"/>
    <path d="M36 46 L64 46 L62 70 C56 75 44 75 38 70 Z" fill="url(#${p}-face)"/>
    <path d="M36 46 L64 46 L63 53 L37 53 Z" fill="#160709" opacity=".6"/>
    <path d="M39 56.5 C42 53.6 47 54 49 57 C46 59 42 59 39 56.5 Z" fill="#ffe9b0"/><circle cx="45" cy="56.6" r="1.7" fill="#ff8a1e"/><circle cx="44.3" cy="55.9" r=".65" fill="#fff"/>
    <path d="M61 56.5 C58 53.6 53 54 51 57 C54 59 58 59 61 56.5 Z" fill="#ffe9b0"/><circle cx="55" cy="56.6" r="1.7" fill="#ff8a1e"/><circle cx="54.3" cy="55.9" r=".65" fill="#fff"/>
    <path d="M39.5 56.9 C42.5 54.6 46.5 55 48.6 57.2" fill="none" stroke="#4a1e12" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M60.5 56.9 C57.5 54.6 53.5 55 51.4 57.2" fill="none" stroke="#4a1e12" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M50 59.6 C51 60.4 51 61.6 50.2 62.6" fill="none" stroke="#a8644c" stroke-width="1" stroke-linecap="round"/>
    <path d="M44.5 67.2 C47 68.4 53 68.4 55.5 67.2" fill="none" stroke="#7c3b2c" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M49 43 L51 43 L51.7 64 L50.8 67.6 L49.2 67.6 L48.3 64 Z" fill="url(#${p}-gold)" stroke="#5a3708" stroke-width=".5"/>
    <path d="M26 46 C26 20 39 9 50 9 C61 9 74 20 74 46 C64 39.5 36 39.5 26 46 Z" fill="url(#${p}-steel)" stroke="#1c2230" stroke-width="1"/>
    <path d="M33 30 C36 20 42 14.5 50 13.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".6"/>
    <path d="M25.5 44.5 C36 38.4 64 38.4 74.5 44.5 L74.5 49.6 C64 43.6 36 43.6 25.5 49.6 Z" fill="url(#${p}-gold)" stroke="#5a3708" stroke-width=".7"/>
    <circle cx="30.5" cy="46.8" r="1.3" fill="#fff7d6"/><circle cx="69.5" cy="46.8" r="1.3" fill="#fff7d6"/>
    <circle cx="27" cy="60" r="1" fill="#c9d2e2" opacity=".8"/><circle cx="73" cy="60" r="1" fill="#c9d2e2" opacity=".8"/><circle cx="27" cy="66" r="1" fill="#c9d2e2" opacity=".8"/><circle cx="73" cy="66" r="1" fill="#c9d2e2" opacity=".8"/>
    <path d="M48.5 11.5 C46 4 51.5 .8 56 2.8 C53 4.6 52 7.6 52.2 11.5 Z" fill="url(#${p}-gold)"/>
    <path d="M50 10.5 C44 -2.4 24 -.6 17 11.5 C27 6.4 38 7.6 46 15 Z" fill="url(#${p}-plume)"/>
    <path d="M48 11.6 C40 4.6 28 5.4 22 12" fill="none" stroke="#ffe1a8" stroke-width="1.1" opacity=".75" stroke-linecap="round"/>`,

  /* --- Blue: Frost Queen ------------------------------------------ */
  blue: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="68" cy="20" r="26" fill="#fff" opacity=".1"/>
    <circle cx="16" cy="72" r="14" fill="#fff" opacity=".07"/>
    ${snowflake(14, 42, 11, '#f2fbff', 1.3, 0.8)}
    ${snowflake(87, 60, 9, '#f2fbff', 1.2, 0.7)}
    ${snowflake(82, 24, 6, '#f2fbff', 1, 0.6)}
    <path d="M2 104 C6 84 24 76 38 72 L50 88 L62 72 C76 76 94 84 98 104 Z" fill="url(#${p}-cape)"/>
    <path d="M8 99 C12 86 26 79 38 76" fill="none" stroke="#bfe4ff" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>
    <g fill="#f4faff"><circle cx="22" cy="92" r="7.5"/><circle cx="32" cy="88" r="6.2"/><circle cx="40" cy="90" r="5"/><circle cx="78" cy="92" r="7.5"/><circle cx="68" cy="88" r="6.2"/><circle cx="60" cy="90" r="5"/></g>
    <path d="M25 52 C20 26 34 11 50 11 C66 11 80 26 75 52 C80 70 83 85 87 99 L66 91 L62 62 L38 62 L34 91 L13 99 C17 85 20 70 25 52 Z" fill="url(#${p}-hair)" stroke="#6f93c4" stroke-width=".7"/>
    <path d="M43 64 L57 64 L58 80 L50 86 L42 80 Z" fill="#c4a4c2"/>
    <path d="M32 44 C32 26 40 19 50 19 C60 19 68 26 68 44 C68 60 61 74 50 76.5 C39 74 32 60 32 44 Z" fill="url(#${p}-face)" stroke="#a986b2" stroke-width=".6"/>
    <path d="M31 40 C30 28 39 18 50 18 C61 18 70 28 69 40 C64 31 58 27 50 27 C42 27 36 31 31 40 Z" fill="url(#${p}-hair)"/>
    <path d="M31 38 C27 52 28 68 33 82 C31 68 32 54 36 42 Z" fill="url(#${p}-hair)"/>
    <path d="M69 38 C73 52 72 68 67 82 C69 68 68 54 64 42 Z" fill="url(#${p}-hair)"/>
    <ellipse cx="39" cy="60" rx="3.8" ry="2.1" fill="#ea8ea9" opacity=".42"/><ellipse cx="61" cy="60" rx="3.8" ry="2.1" fill="#ea8ea9" opacity=".42"/>
    <path d="M38.4 46.8 C41 44.8 45 44.9 47.6 46.7" fill="none" stroke="#7d6b9a" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M61.6 46.8 C59 44.8 55 44.9 52.4 46.7" fill="none" stroke="#7d6b9a" stroke-width="1.4" stroke-linecap="round"/>
    <ellipse cx="43" cy="52.3" rx="4.3" ry="2.9" fill="#fff"/><circle cx="43.4" cy="52.4" r="2.4" fill="url(#${p}-iris)"/><circle cx="43.4" cy="52.4" r="1.05" fill="#0b1c3c"/><circle cx="42.5" cy="51.5" r=".8" fill="#fff"/>
    <ellipse cx="57" cy="52.3" rx="4.3" ry="2.9" fill="#fff"/><circle cx="56.6" cy="52.4" r="2.4" fill="url(#${p}-iris)"/><circle cx="56.6" cy="52.4" r="1.05" fill="#0b1c3c"/><circle cx="55.7" cy="51.5" r=".8" fill="#fff"/>
    <path d="M38.4 50.9 C40 48.8 46 48.8 47.7 50.7" fill="none" stroke="#33264f" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M61.6 50.9 C60 48.8 54 48.8 52.3 50.7" fill="none" stroke="#33264f" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M46 63.6 C48 62.4 49.2 62.6 50 63.2 C50.8 62.6 52 62.4 54 63.6 C52.4 65.8 47.6 65.8 46 63.6 Z" fill="#b9587a"/>
    <path d="M47.6 64.8 C49 65.6 51 65.6 52.4 64.8" fill="none" stroke="#ffd3df" stroke-width=".8" opacity=".8" stroke-linecap="round"/>
    <path d="M31 32 C38 24.5 62 24.5 69 32 L67.4 36.6 C60 30.8 40 30.8 32.6 36.6 Z" fill="url(#${p}-silver)" stroke="#3c5c8f" stroke-width=".7"/>
    <path d="M50 3.5 L55.6 19.5 L50 28.5 L44.4 19.5 Z" fill="url(#${p}-silver)" stroke="#3c5c8f" stroke-width=".7"/>
    <path d="M35.5 11.5 L41.2 21.5 L38.5 29.5 L33.4 23.8 Z" fill="url(#${p}-silver)" stroke="#3c5c8f" stroke-width=".7"/>
    <path d="M64.5 11.5 L58.8 21.5 L61.5 29.5 L66.6 23.8 Z" fill="url(#${p}-silver)" stroke="#3c5c8f" stroke-width=".7"/>
    <path d="M50 9 L50 23.5 M46.6 13.6 L50 16.4 L53.4 13.6 M46.6 20.2 L50 17.4 L53.4 20.2" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".9"/>
    <circle cx="50" cy="28" r="3.3" fill="url(#${p}-gem)" stroke="#e8f6ff" stroke-width=".8"/><circle cx="48.9" cy="26.8" r="1" fill="#fff" opacity=".9"/>
    <circle cx="41.4" cy="29.8" r="1.9" fill="url(#${p}-gem)" stroke="#e8f6ff" stroke-width=".5"/><circle cx="58.6" cy="29.8" r="1.9" fill="url(#${p}-gem)" stroke="#e8f6ff" stroke-width=".5"/>
    <path d="M44 84 L44 92 M41.2 86.2 L46.8 89.8 M46.8 86.2 L41.2 89.8" fill="none" stroke="url(#${p}-silver)" stroke-width="1.2" stroke-linecap="round"/>`,

  /* --- Green: Jade Ranger ----------------------------------------- */
  green: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="70" cy="20" r="26" fill="#fff" opacity=".09"/>
    <circle cx="14" cy="64" r="16" fill="#fff" opacity=".06"/>
    <g transform="rotate(22 77 74)"><rect x="71" y="54" width="9" height="34" rx="3.4" fill="#5e3c1e" stroke="#2c1a0a" stroke-width=".8"/>
      <path d="M73 54 l2.4 -9 l2.4 9 Z" fill="#f0e2b6"/><path d="M78.4 55 l2.4 -10 l2.4 10 Z" fill="#f0e2b6"/><path d="M72.6 47 l4.8 0 l-2.4 6 Z" fill="#e2502f"/><path d="M78 46 l4.8 0 l-2.4 6 Z" fill="#f3c04a"/></g>
    <path d="M15 97 C4 76 6 52 19 40" fill="none" stroke="#7a4f24" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M15 97 L19 40" stroke="#f1e3bd" stroke-width=".9" opacity=".85"/>
    <path d="M2 104 C6 84 25 76 40 73 L50 88 L60 73 C75 76 94 84 98 104 Z" fill="url(#${p}-cape)"/>
    <path d="M38 75 L50 89 L62 75 L58 86 L50 98 L42 86 Z" fill="#1c6b4d" opacity=".75"/>
    <path d="M50 5 C27 5 15 26 17.5 52 C18.5 66 15.5 78 11 91 L34 82 C29 66 29 50 35 39 C41 27 59 27 65 39 C71 50 71 66 66 82 L89 91 C84.5 78 81.5 66 82.5 52 C85 26 73 5 50 5 Z" fill="url(#${p}-hood)" stroke="#07301f" stroke-width="1"/>
    <path d="M50 5 C58 1.4 66 3.4 71 9.6 C63 8.6 56 9.6 52 12.6 Z" fill="url(#${p}-hood)" stroke="#07301f" stroke-width=".8"/>
    <path d="M50 19 C36 19 28.5 33 30.5 51 C31.5 62 33.5 72 37.5 81 L62.5 81 C66.5 72 68.5 62 69.5 51 C71.5 33 64 19 50 19 Z" fill="#06241a"/>
    <path d="M50 19 C42 19 36 24 32 33 C38 26 46 24 54 27 Z" fill="#0e3d2c"/>
    <path d="M35 40 C38 30 46 27 52 28 C50 32 47 35 43 37 C40 38 37 40 36 45 Z" fill="#8f4d22"/>
    <path d="M65 40 C62 30 54 27 48 28 C54 33 58 37 61 43 Z" fill="#8f4d22"/>
    <path d="M35 40 C35 30 41 26 50 26 C59 26 65 30 65 40 C65 54 60 68 50 72.5 C40 68 35 54 35 40 Z" fill="url(#${p}-face)" stroke="#8a552f" stroke-width=".6"/>
    <path d="M35 40 C36 34 40 30 44 29 C40 33 38 38 37.5 45 Z" fill="#0b3324" opacity=".45"/>
    <path d="M38.4 46.6 C41.5 44.6 45.6 44.8 48.2 46.8" fill="none" stroke="#5a2f14" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M61.6 46.6 C58.5 44.6 54.4 44.8 51.8 46.8" fill="none" stroke="#5a2f14" stroke-width="1.8" stroke-linecap="round"/>
    <ellipse cx="43.2" cy="52.3" rx="4.1" ry="2.8" fill="#fff"/><circle cx="43.6" cy="52.4" r="2.3" fill="url(#${p}-iris)"/><circle cx="43.6" cy="52.4" r="1" fill="#0c2012"/><circle cx="42.7" cy="51.5" r=".75" fill="#fff"/>
    <ellipse cx="56.8" cy="52.3" rx="4.1" ry="2.8" fill="#fff"/><circle cx="56.4" cy="52.4" r="2.3" fill="url(#${p}-iris)"/><circle cx="56.4" cy="52.4" r="1" fill="#0c2012"/><circle cx="55.5" cy="51.5" r=".75" fill="#fff"/>
    <path d="M38.6 50.9 C40.4 48.9 46 48.9 47.8 50.8" fill="none" stroke="#2c1608" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M61.4 50.9 C59.6 48.9 54 48.9 52.2 50.8" fill="none" stroke="#2c1608" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M35.5 60 C42 56.8 58 56.8 64.5 60 L63.4 72.5 C58 78.5 42 78.5 36.6 72.5 Z" fill="url(#${p}-mask)" stroke="#062a1c" stroke-width=".8"/>
    <path d="M38 64.4 C45 66.6 55 66.6 62 64.4" fill="none" stroke="#0b3b2a" stroke-width="1.3" opacity=".8"/>
    <path d="M39 69.4 C45 72.6 55 72.6 61 69.4" fill="none" stroke="#0b3b2a" stroke-width="1.1" opacity=".65"/>
    <path d="M27 36 C31 20 41 11 50 11" fill="none" stroke="#a6f2cc" stroke-width="2.4" stroke-linecap="round" opacity=".55"/>
    <path d="M73 36 C70 24 64 16 57 13" fill="none" stroke="#0b3b2a" stroke-width="1.6" stroke-linecap="round" opacity=".5"/>
    <g transform="translate(23 83) rotate(-22)"><path d="M0 0 C6 -8.5 16 -8.5 21 0 C15 8.5 5 8.5 0 0 Z" fill="url(#${p}-leaf)" stroke="#07301f" stroke-width=".8"/><path d="M1.6 0 L18.6 0" stroke="#0a3a28" stroke-width="1" opacity=".75"/><path d="M7 0 L9.6 -3.6 M11 0 L13.6 -3.6 M7 0 L9.6 3.6 M11 0 L13.6 3.6" stroke="#0a3a28" stroke-width=".7" opacity=".55"/></g>
    <path d="M75 86 C78 80 84 80 87 86" fill="none" stroke="#f3c04a" stroke-width="2" stroke-linecap="round"/>`,

  /* --- Yellow: Solar Djinn ---------------------------------------- */
  yellow: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="50" cy="42" r="42" fill="url(#${p}-halo)"/>
    <circle cx="18" cy="22" r="15" fill="#fff" opacity=".1"/>
    <path d="M2 104 C6 84 24 76 40 72 L50 86 L60 72 C76 76 94 84 98 104 Z" fill="url(#${p}-robe)" stroke="#3a1c03" stroke-width=".8"/>
    <path d="M36 78 C42 84 46 90 50 97 C54 90 58 84 64 78" fill="none" stroke="url(#${p}-gold)" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M24 90 C29 86 33 86 37 88" fill="none" stroke="#ffe9a8" stroke-width="1.4" opacity=".6" stroke-linecap="round"/>
    <path d="M76 90 C71 86 67 86 63 88" fill="none" stroke="#ffe9a8" stroke-width="1.4" opacity=".6" stroke-linecap="round"/>
    <g transform="translate(77 86)"><circle r="4.6" fill="url(#${p}-gold)" stroke="#6a3f08" stroke-width=".6"/><g stroke="url(#${p}-gold)" stroke-width="1.9" stroke-linecap="round"><path d="M-7.4 0 h-3 M7.4 0 h3 M0 -7.4 v-3 M0 7.4 v3 M-5.2 -5.2 l-2.1 -2.1 M5.2 5.2 l2.1 2.1 M-5.2 5.2 l-2.1 2.1 M5.2 -5.2 l2.1 -2.1"/></g><circle r="1.9" fill="#fff3c4"/></g>
    <path d="M42 64 L58 64 L59 80 L50 87 L41 80 Z" fill="#9c5a2c"/>
    <ellipse cx="32.4" cy="48" rx="2.7" ry="4.2" fill="#d99a5c"/><ellipse cx="67.6" cy="48" rx="2.7" ry="4.2" fill="#d99a5c"/>
    <path d="M33 42 C33 26 40 19 50 19 C60 19 67 26 67 42 C67 58 60 72 50 76 C40 72 33 58 33 42 Z" fill="url(#${p}-face)" stroke="#8a4f20" stroke-width=".6"/>
    <path d="M33.5 42 C34 33 38 26 44 23 C40 29 37.5 36 36.5 47 Z" fill="#ffe2b0" opacity=".35"/>
    <path d="M38 45.4 C41 43.2 45.6 43.4 48 45.7" fill="none" stroke="#3a1f08" stroke-width="2" stroke-linecap="round"/>
    <path d="M62 45.4 C59 43.2 54.4 43.4 52 45.7" fill="none" stroke="#3a1f08" stroke-width="2" stroke-linecap="round"/>
    <ellipse cx="43" cy="51.6" rx="4.3" ry="2.8" fill="#fff"/><circle cx="43.4" cy="51.7" r="2.4" fill="url(#${p}-iris)"/><circle cx="43.4" cy="51.7" r="1.05" fill="#1c0d02"/><circle cx="42.5" cy="50.8" r=".8" fill="#fff"/>
    <ellipse cx="57" cy="51.6" rx="4.3" ry="2.8" fill="#fff"/><circle cx="56.6" cy="51.7" r="2.4" fill="url(#${p}-iris)"/><circle cx="56.6" cy="51.7" r="1.05" fill="#1c0d02"/><circle cx="55.7" cy="50.8" r=".8" fill="#fff"/>
    <path d="M38.3 50.6 C40 48.6 46 48.6 47.8 50.5" fill="none" stroke="#2a1606" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M61.7 50.6 C60 48.6 54 48.6 52.2 50.5" fill="none" stroke="#2a1606" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M38.7 50.3 L34.8 48.2 M61.3 50.3 L65.2 48.2" fill="none" stroke="#2a1606" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M50 61.2 C47 63.8 42.4 64 38.6 61 C42.4 66.2 47.6 65.8 50 63.8 C52.4 65.8 57.6 66.2 61.4 61 C57.6 64 53 63.8 50 61.2 Z" fill="#3a1f08"/>
    <path d="M50 68.2 C52.8 71 52.2 75.4 50 79 C47.8 75.4 47.2 71 50 68.2 Z" fill="#3a1f08"/>
    <path d="M45.4 66.4 C47.4 67.4 49 67.8 50 68 C51 67.8 52.6 67.4 54.6 66.4" fill="none" stroke="#5a3412" stroke-width="1" stroke-linecap="round"/>
    <circle cx="68" cy="56" r="3" fill="none" stroke="url(#${p}-gold)" stroke-width="1.7"/>
    <path d="M27 40 C22 22 36 7 50 7 C64 7 78 22 73 40 C65 31.6 58 29.6 50 29.6 C42 29.6 35 31.6 27 40 Z" fill="url(#${p}-turban)" stroke="#6a3f08" stroke-width=".9"/>
    <path d="M30 32 C38 20 50 15.6 62 19.4" fill="none" stroke="#8a5408" stroke-width="1.3" opacity=".6"/>
    <path d="M38 30 C44 22 52 18 60 17.4" fill="none" stroke="#8a5408" stroke-width="1.2" opacity=".5"/>
    <path d="M64 34 C67 26 63 15.6 55 10.6" fill="none" stroke="#8a5408" stroke-width="1.2" opacity=".55"/>
    <path d="M34 27 C37 16.6 45 11 53 10.6" fill="none" stroke="#fff8dc" stroke-width="2.4" stroke-linecap="round" opacity=".65"/>
    <ellipse cx="50" cy="29" rx="4.8" ry="5.8" fill="url(#${p}-gold)" stroke="#6a3f08" stroke-width=".7"/>
    <ellipse cx="50" cy="29" rx="2.9" ry="3.9" fill="url(#${p}-gem)" stroke="#ffe0b8" stroke-width=".5"/>
    <circle cx="48.9" cy="27.4" r="1" fill="#fff" opacity=".9"/>
    <path d="M53 8.6 C60 -1.2 75 -.2 79 8 C70.6 5.8 62.4 8 57.4 14.4 Z" fill="url(#${p}-plume)" stroke="#8a5a12" stroke-width=".6"/>
    <path d="M56 11.6 C62 5.6 70 4.6 76 7.6" fill="none" stroke="#fff" stroke-width="1" opacity=".7" stroke-linecap="round"/>`,

  /* --- Marvel: Iron Man ------------------------------------------- */
  iron: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="30" cy="20" r="26" fill="#fff" opacity=".1"/>
    <circle cx="14" cy="44" r="2.2" fill="#ffd27a" opacity=".85"/><circle cx="86" cy="30" r="1.8" fill="#fff" opacity=".7"/><circle cx="82" cy="62" r="2.2" fill="#ffb347" opacity=".7"/>
    <path d="M2 104 C6 84 24 75 38 71 L50 86 L62 71 C76 75 94 84 98 104 Z" fill="url(#${p}-metal)" stroke="#3c0a0d" stroke-width=".8"/>
    <path d="M20 90 C24 81 32 77 38 75 L44 85 L37 101 Z" fill="url(#${p}-gold)" stroke="#6a4308" stroke-width=".6" opacity=".92"/>
    <path d="M80 90 C76 81 68 77 62 75 L56 85 L63 101 Z" fill="url(#${p}-gold)" stroke="#6a4308" stroke-width=".6" opacity=".92"/>
    <ellipse cx="50" cy="91" rx="8.4" ry="7.4" fill="url(#${p}-gold)" stroke="#6a4308" stroke-width=".7"/>
    <circle cx="50" cy="90" r="4.6" fill="url(#${p}-eye)"/>
    <circle cx="50" cy="90" r="2.3" fill="#fff"/>
    <path d="M41 62 L59 62 L60 74 L50 80 L40 74 Z" fill="#6c1016"/>
    <path d="M27 48 C27 24 37 11 50 11 C63 11 73 24 73 48 L71 72 C65 80 57 83 50 83 C43 83 35 80 29 72 Z" fill="url(#${p}-metal)" stroke="#3c0a0d" stroke-width="1"/>
    <path d="M31 46 C31 25 39 14 50 14 C61 14 69 25 69 46" fill="none" stroke="#fff" stroke-width="2.4" opacity=".4" stroke-linecap="round"/>
    <path d="M35 44 C35 30 42 24 50 24 C58 24 65 30 65 44 L64 60 C60 71 54 76 50 76 C46 76 40 71 36 60 Z" fill="url(#${p}-gold)" stroke="#7a4a0e" stroke-width=".8"/>
    <path d="M37 44 C37 32 43 27 50 27 C57 27 63 32 63 44" fill="none" stroke="#fff8dc" stroke-width="1.8" opacity=".6" stroke-linecap="round"/>
    <path d="M37.5 45.5 L46 48 L45 52.5 L37.5 50.5 Z" fill="url(#${p}-eye)" stroke="#0e5a8a" stroke-width=".6"/>
    <path d="M62.5 45.5 L54 48 L55 52.5 L62.5 50.5 Z" fill="url(#${p}-eye)" stroke="#0e5a8a" stroke-width=".6"/>
    <path d="M37 56 L45 58" fill="none" stroke="#7a4a0e" stroke-width=".9" stroke-linecap="round" opacity=".7"/>
    <path d="M63 56 L55 58" fill="none" stroke="#7a4a0e" stroke-width=".9" stroke-linecap="round" opacity=".7"/>
    <path d="M44 64 H56" stroke="#7a4a0e" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M42 66.4 H58" stroke="#fff4c6" stroke-width=".8" stroke-linecap="round" opacity=".5"/>
    <ellipse cx="30" cy="52" rx="2.6" ry="4.4" fill="url(#${p}-gold)" stroke="#7a4a0e" stroke-width=".6"/>
    <ellipse cx="70" cy="52" rx="2.6" ry="4.4" fill="url(#${p}-gold)" stroke="#7a4a0e" stroke-width=".6"/>
    <path d="M42 12 C44 6 50 3.5 55 5.5 C51 7.6 49 10 48 13 Z" fill="url(#${p}-gold)" stroke="#7a4a0e" stroke-width=".5"/>`,

  /* --- Marvel: Spider-Man ----------------------------------------- */
  spider: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="70" cy="22" r="26" fill="#fff" opacity=".1"/>
    <circle cx="15" cy="30" r="2" fill="#9fd0ff" opacity=".8"/><circle cx="86" cy="56" r="1.8" fill="#fff" opacity=".7"/>
    <path d="M2 104 C6 84 24 75 38 71 L50 86 L62 71 C76 75 94 84 98 104 Z" fill="url(#${p}-blue)" stroke="#071230" stroke-width=".8"/>
    <path d="M30 82 C34 78 40 78 44 84 L50 94 L56 84 C60 78 66 78 70 82 L66 101 L34 101 Z" fill="url(#${p}-mask)" opacity=".95"/>
    <path d="M46 72 L50 84 L54 72" fill="none" stroke="#0b1a4a" stroke-width="1.2"/>
    <path d="M30 48 C30 24 39 11 50 11 C61 11 70 24 70 48 C70 66 62 80 50 86 C38 80 30 66 30 48 Z" fill="url(#${p}-mask)" stroke="#4c070e" stroke-width="1"/>
    <g fill="none" stroke="#3a060c" stroke-width=".7" opacity=".75">
      <path d="M50 12 V86 M50 40 L31 24 M50 40 L69 24 M50 40 L30 42 M50 40 L70 42 M50 40 L32 62 M50 40 L68 62 M50 40 L40 80 M50 40 L60 80"/>
      <path d="M36 28 Q50 22 64 28 M33 38 Q50 32 67 38 M33 52 Q50 46 67 52 M35 64 Q50 58 65 64 M40 76 Q50 72 60 76"/>
    </g>
    <path d="M33.5 44 C36 33 46 31 48 39 C48.6 49 40 54 33.5 44 Z" fill="#fff" stroke="#0a0a14" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M66.5 44 C64 33 54 31 52 39 C51.4 49 60 54 66.5 44 Z" fill="#fff" stroke="#0a0a14" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M36 41 C38 35 44 35 45.5 40" fill="none" stroke="#9fd0ff" stroke-width="1.2" opacity=".7" stroke-linecap="round"/>
    <path d="M64 41 C62 35 56 35 54.5 40" fill="none" stroke="#9fd0ff" stroke-width="1.2" opacity=".7" stroke-linecap="round"/>`,

  /* --- Marvel: Thor ----------------------------------------------- */
  thunder: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="28" cy="20" r="26" fill="#fff" opacity=".12"/>
    <path d="M68 14 L60 28 L68 27 L60 42" fill="none" stroke="#dff2ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>
    <circle cx="86" cy="44" r="2" fill="#bfe4ff" opacity=".8"/><circle cx="14" cy="52" r="1.8" fill="#fff" opacity=".7"/>
    <path d="M2 104 C6 84 24 75 38 71 L50 88 L62 71 C76 75 94 84 98 104 Z" fill="url(#${p}-cape)" stroke="#3c0709" stroke-width=".8"/>
    <g fill="url(#${p}-silver)" stroke="#4c5c7c" stroke-width=".7">
      <circle cx="39" cy="80" r="7"/><circle cx="50" cy="84" r="7.5"/><circle cx="61" cy="80" r="7"/>
    </g>
    <path d="M42 66 L58 66 L59 82 L50 88 L41 82 Z" fill="#d9a878"/>
    <path d="M28 46 C26 62 28 82 34 96 L42 88 C38 76 37 62 38 48 Z" fill="url(#${p}-hair)" stroke="#a9761c" stroke-width=".6"/>
    <path d="M72 46 C74 62 72 82 66 96 L58 88 C62 76 63 62 62 48 Z" fill="url(#${p}-hair)" stroke="#a9761c" stroke-width=".6"/>
    <path d="M33 44 C33 28 40 21 50 21 C60 21 67 28 67 44 C67 58 60 72 50 76 C40 72 33 58 33 44 Z" fill="url(#${p}-face)" stroke="#8a5a30" stroke-width=".6"/>
    <path d="M38.4 46.8 C41.5 44.4 45.8 44.6 48.4 46.8" fill="none" stroke="#6a4a1c" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M61.6 46.8 C58.5 44.4 54.2 44.6 51.6 46.8" fill="none" stroke="#6a4a1c" stroke-width="1.8" stroke-linecap="round"/>
    <ellipse cx="43" cy="52.4" rx="4.1" ry="2.8" fill="#fff"/><circle cx="43.4" cy="52.5" r="2.3" fill="url(#${p}-iris)"/><circle cx="43.4" cy="52.5" r="1" fill="#0b1c3c"/><circle cx="42.5" cy="51.6" r=".75" fill="#fff"/>
    <ellipse cx="57" cy="52.4" rx="4.1" ry="2.8" fill="#fff"/><circle cx="56.6" cy="52.5" r="2.3" fill="url(#${p}-iris)"/><circle cx="56.6" cy="52.5" r="1" fill="#0b1c3c"/><circle cx="55.7" cy="51.6" r=".75" fill="#fff"/>
    <path d="M38.6 50.9 C40.4 48.8 46 48.8 47.8 50.8" fill="none" stroke="#5a3812" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M61.4 50.9 C59.6 48.8 54 48.8 52.2 50.8" fill="none" stroke="#5a3812" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M50 56 C51 58 51 59.6 50 61" fill="none" stroke="#a9764a" stroke-width="1" stroke-linecap="round"/>
    <path d="M45 65 C48 64 52 64 55 65" fill="none" stroke="#7a4a30" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M42 68 C46 70 54 70 58 68" fill="none" stroke="#e8c06a" stroke-width="2" stroke-linecap="round" opacity=".8"/>
    <path d="M27 34 C35 24 65 24 73 34 L71.4 39 C63 32 37 32 28.6 39 Z" fill="url(#${p}-silver)" stroke="#4c5c7c" stroke-width=".8"/>
    <path d="M31 31 C32 19 40 12 50 12 C60 12 68 19 69 31 C62 25 56 23.4 50 23.4 C44 23.4 38 25 31 31 Z" fill="url(#${p}-silver)" stroke="#4c5c7c" stroke-width=".8"/>
    <path d="M27 30 C18 24 13 15 15 7 C24 11 30 17 33 27 Z" fill="url(#${p}-silver)" stroke="#4c5c7c" stroke-width=".8"/>
    <path d="M73 30 C82 24 87 15 85 7 C76 11 70 17 67 27 Z" fill="url(#${p}-silver)" stroke="#4c5c7c" stroke-width=".8"/>
    <path d="M43 14 C45 8 50 5 55 6.4 C51 8.4 49 11 48 15 Z" fill="url(#${p}-hair)" stroke="#a9761c" stroke-width=".5"/>`,

  /* --- Marvel: Hulk ----------------------------------------------- */
  hulk: (p) => `
    <rect width="100" height="100" fill="url(#${p}-bg)"/>
    <circle cx="70" cy="20" r="26" fill="#fff" opacity=".1"/>
    <circle cx="14" cy="40" r="2.2" fill="#d6ffb0" opacity=".8"/><circle cx="86" cy="56" r="1.8" fill="#fff" opacity=".7"/>
    <path d="M0 104 C4 82 22 72 38 68 L50 82 L62 68 C78 72 96 82 100 104 Z" fill="url(#${p}-skin)" stroke="#0d3a14" stroke-width=".8"/>
    <path d="M22 104 C24 92 34 86 42 84 L46 104 Z" fill="url(#${p}-purple)" opacity=".9"/>
    <path d="M78 104 C76 92 66 86 58 84 L54 104 Z" fill="url(#${p}-purple)" opacity=".9"/>
    <path d="M38 60 L62 60 L62 76 L50 84 L38 76 Z" fill="#2a7a2c"/>
    <path d="M28 46 C26 24 36 10 50 10 C64 10 74 24 72 46 C72 66 64 82 50 86 C36 82 28 66 28 46 Z" fill="url(#${p}-skin)" stroke="#0d3a14" stroke-width="1"/>
    <path d="M33 36 C36 20 46 13 54 14 C46 18 41 24 39 36 Z" fill="#e6ffc8" opacity=".35"/>
    <path d="M28 30 C30 16 40 8 50 8 C60 8 70 16 72 30 C64 24 58 22 50 22 C42 22 36 24 28 30 Z" fill="url(#${p}-hair)"/>
    <path d="M30 28 C24 34 24 44 28 52 C26 42 28 34 33 30 Z" fill="url(#${p}-hair)"/>
    <path d="M70 28 C76 34 76 44 72 52 C74 42 72 34 67 30 Z" fill="url(#${p}-hair)"/>
    <path d="M36 44 C40 40 46 40 49 44" fill="none" stroke="#144a18" stroke-width="3" stroke-linecap="round"/>
    <path d="M64 44 C60 40 54 40 51 44" fill="none" stroke="#144a18" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="43" cy="49" rx="4" ry="2.4" fill="#eaffd6"/><circle cx="43.4" cy="49" r="1.8" fill="#1b5a20"/><circle cx="42.7" cy="48.3" r=".6" fill="#fff"/>
    <ellipse cx="57" cy="49" rx="4" ry="2.4" fill="#eaffd6"/><circle cx="56.6" cy="49" r="1.8" fill="#1b5a20"/><circle cx="55.9" cy="48.3" r=".6" fill="#fff"/>
    <path d="M50 52 C52 55 52 57 50 59" fill="none" stroke="#1b5a20" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M40 66 C44 62 56 62 60 66 C58 74 42 74 40 66 Z" fill="#143a16"/>
    <path d="M43 66.4 C46.4 64.8 53.6 64.8 57 66.4 L56 69.6 C52.6 68 47.4 68 44 69.6 Z" fill="#f6ffe8"/>
    <path d="M45.4 66.4 V69.2 M50 66 V69 M54.6 66.4 V69.2" stroke="#143a16" stroke-width=".6"/>
    <path d="M32 62 C30 68 32 74 36 78" fill="none" stroke="#0d3a14" stroke-width="1" opacity=".5"/>`,
};

/**
 * Detailed vector portrait for a player character.
 * @param {'red'|'green'|'yellow'|'blue'} color
 * @param {string} uid unique-ish suffix so gradient ids never collide
 * @param {string} [attrs] extra attributes (for nested <svg> inside the board)
 */
export function characterMarkup(color, uid = 'a', attrs = '') {
  const p = `ch-${color}-${uid}`;
  return (
    `<svg class="portrait" viewBox="0 0 100 100" aria-hidden="true" focusable="false" ${attrs}>`
    + `<defs>${CHARACTER_DEFS[color](p)}</defs>`
    + `<g clip-path="url(#${p}-clip)"><clipPath id="${p}-clip"><circle cx="50" cy="50" r="50"/></clipPath>`
    + CHARACTER_BODY[color](p)
    + '</g></svg>'
  );
}

/* ------------------------------------------------------------------ */
/* Board <defs>                                                        */
/* ------------------------------------------------------------------ */

function colorDefs(c) {
  const m = PLAYER_META[c];
  return `
  <linearGradient id="tile-${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.light}"/><stop offset=".42" stop-color="${m.main}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>
  <linearGradient id="tile-${c}-hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.pale}"/><stop offset=".4" stop-color="${m.light}"/><stop offset="1" stop-color="${m.main}"/></linearGradient>
  <linearGradient id="lane-${c}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.pale}"/><stop offset=".28" stop-color="${m.light}"/><stop offset=".8" stop-color="${m.main}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>
  <linearGradient id="wedge-${c}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.light}"/><stop offset=".5" stop-color="${m.main}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>
  <radialGradient id="plate-${c}" cx=".34" cy=".26" r=".95"><stop offset="0" stop-color="${m.light}"/><stop offset=".36" stop-color="${m.main}"/><stop offset=".78" stop-color="${m.dark}"/><stop offset="1" stop-color="${m.deep}"/></radialGradient>
  <radialGradient id="pawn-${c}" cx=".34" cy=".22" r=".92"><stop offset="0" stop-color="#ffffff"/><stop offset=".15" stop-color="${m.light}"/><stop offset=".52" stop-color="${m.main}"/><stop offset="1" stop-color="${m.dark}"/></radialGradient>
  <linearGradient id="pawn-${c}-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.main}"/><stop offset=".55" stop-color="${m.dark}"/><stop offset="1" stop-color="${m.deep}"/></linearGradient>
  <radialGradient id="halo-${c}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${m.glow}"/><stop offset=".6" stop-color="${m.glow}" stop-opacity=".45"/><stop offset="1" stop-color="${m.glow}" stop-opacity="0"/></radialGradient>`;
}

function boardDefs() {
  return `
  <radialGradient id="bgFelt" cx=".5" cy=".42" r=".82"><stop offset="0" stop-color="#283354"/><stop offset=".55" stop-color="#131b32"/><stop offset="1" stop-color="#070a15"/></radialGradient>
  <radialGradient id="feltVig" cx=".5" cy=".5" r=".74"><stop offset=".58" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
  <pattern id="feltPattern" width=".8" height=".8" patternUnits="userSpaceOnUse">
    <path d="M.4 0 L.8 .4 L.4 .8 L0 .4 Z" fill="none" stroke="#fff" stroke-opacity=".04" stroke-width=".03"/>
    <circle cx=".4" cy=".4" r=".045" fill="#fff" fill-opacity=".055"/>
  </pattern>
  <linearGradient id="crossBase" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#232e4e"/><stop offset=".5" stop-color="#151d36"/><stop offset="1" stop-color="#0c1223"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c8"/><stop offset=".26" stop-color="#f4c96a"/><stop offset=".55" stop-color="#c68c2e"/><stop offset=".78" stop-color="#f0c060"/><stop offset="1" stop-color="#8a5a16"/></linearGradient>
  <radialGradient id="goldRad" cx=".38" cy=".3" r=".82"><stop offset="0" stop-color="#fffbe2"/><stop offset=".35" stop-color="#f7d277"/><stop offset=".75" stop-color="#cf9532"/><stop offset="1" stop-color="#8a5814"/></radialGradient>
  <radialGradient id="medal" cx=".36" cy=".3" r=".86"><stop offset="0" stop-color="#5e3d1c"/><stop offset=".6" stop-color="#2a180a"/><stop offset="1" stop-color="#110803"/></radialGradient>
  <pattern id="yardPattern" width=".36" height=".36" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <path d="M0 .18 H.36" stroke="#fff" stroke-opacity=".085" stroke-width=".035"/>
    <path d="M.18 0 V.36" stroke="#000" stroke-opacity=".13" stroke-width=".03"/>
  </pattern>
  <radialGradient id="plateShade" cx=".5" cy=".46" r=".76"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".52"/></radialGradient>
  <linearGradient id="bannerGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#33241a"/><stop offset=".5" stop-color="#1a110b"/><stop offset="1" stop-color="#0b0705"/></linearGradient>
  <radialGradient id="portalGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6d8" stop-opacity=".9"/><stop offset=".5" stop-color="#f0c060" stop-opacity=".35"/><stop offset="1" stop-color="#f0c060" stop-opacity="0"/></radialGradient>
  <filter id="fGlow" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation=".09" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="fSoft" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy=".07" stdDeviation=".075" flood-color="#000" flood-opacity=".6"/></filter>
  <filter id="fStar" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation=".05" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  ${COLORS.map(colorDefs).join('')}`;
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

function ringCellMarkup(i) {
  const [row, col] = RING[i];
  const color = RING_COLOR[i];
  const isStart = STARTS[color] === i;
  const isSafe = SAFE_SET.has(i);
  const x = col + 0.07;
  const y = row + 0.07;
  let s = `<g class="cell cell-${color}${isStart ? ' is-start' : ''}${isSafe ? ' is-safe' : ''}">`;
  s += `<rect x="${f(x)}" y="${f(y)}" width=".86" height=".86" rx=".2" fill="url(#tile-${color}${isStart ? '-hi' : ''})" stroke="rgba(5,7,16,.6)" stroke-width=".04"/>`;
  s += `<rect x="${f(x + 0.055)}" y="${f(y + 0.045)}" width=".75" height=".31" rx=".13" fill="#fff" opacity="${isSafe ? 0.26 : 0.17}"/>`;
  s += `<rect x="${f(x + 0.1)}" y="${f(y + 0.68)}" width=".66" height=".11" rx=".055" fill="#000" opacity=".16"/>`;
  if (!isSafe) {
    s += `<path d="M${f(col + 0.18)} ${f(row + 0.66)} L${f(col + 0.66)} ${f(row + 0.18)}" stroke="#fff" stroke-width=".05" opacity=".22" stroke-linecap="round"/>`;
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.56)}" r=".06" fill="#fff" opacity=".3"/>`;
  }
  if (isSafe) {
    // Gold star medallion: reserved strictly for the eight safe ring cells.
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".3" fill="#2a1606" opacity=".28"/>`;
    s += `<path class="safe-star" data-ring="${i}" d="${starPath(col + 0.5, row + 0.5, isStart ? 0.29 : 0.26, isStart ? 0.125 : 0.11)}" fill="url(#goldRad)" stroke="#7a4b12" stroke-width=".028" stroke-linejoin="round" filter="url(#fGlow)"/>`;
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".055" fill="#fffbe6" opacity=".95"/>`;
    s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".16" fill="none" stroke="#fff3c8" stroke-width=".025" opacity=".55"/>`;
  }
  s += '</g>';
  return s;
}

function homeColumnMarkup(color) {
  const meta = PLAYER_META[color];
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
    s += `<rect x="${f(x)}" y="${f(y)}" width=".88" height=".88" rx=".2" fill="url(#lane-${color})" stroke="rgba(5,7,16,.6)" stroke-width=".04"/>`;
    s += `<rect x="${f(x + 0.06)}" y="${f(y + 0.05)}" width=".76" height=".3" rx=".13" fill="#fff" opacity=".22"/>`;
    if (last) {
      s += `<g class="home-gate" data-gate="${color}">`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".38" fill="url(#portalGlow)" opacity=".7"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy + 0.025)}" r=".31" fill="#000" opacity=".45"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".3" fill="url(#plate-${color})" stroke="url(#goldRad)" stroke-width=".06"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".3" fill="url(#plateShade)"/>`;
      s += `<circle cx="${f(gx)}" cy="${f(gy)}" r=".235" fill="rgba(6,9,19,.52)" stroke="${meta.pale}" stroke-opacity=".5" stroke-width=".026"/>`;
      s += `<g transform="translate(${f(gx)} ${f(gy)}) rotate(${gateAngle})">`;
      s += `<path class="gate-chevron" d="M-.15 -.17 L.08 0 L-.15 .17 L-.065 .17 L.165 0 L-.065 -.17 Z" fill="url(#goldRad)" stroke="#5a3a10" stroke-width=".022" stroke-linejoin="round"/>`;
      s += `<circle cx="-.205" cy="0" r=".055" fill="${meta.pale}" stroke="${meta.deep}" stroke-width=".028"/>`;
      s += '<circle cx="-.22" cy="-.018" r=".02" fill="#fff" opacity=".9"/>';
      s += '</g>';
      s += '</g>';
    } else {
      s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".1" fill="${meta.deep}" opacity=".35"/>`;
      s += `<circle cx="${f(col + 0.5)}" cy="${f(row + 0.5)}" r=".1" fill="none" stroke="#fff" stroke-width=".03" opacity=".4"/>`;
    }
    s += '</g>';
    return s;
  }).join('');
}

function yardMarkup(color) {
  const m = PLAYER_META[color];
  const L = YARD_LAYOUT[color];
  const plate = L.plate;
  let s = `<g class="yard yard-${color}" data-yard="${color}">`;
  // Thick 3D plinth: drop shadow, extruded side wall, then the top plate.
  s += `<rect x="${f(plate.x + 0.05)}" y="${f(plate.y + 0.26)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="#000" opacity=".62" filter="url(#fSoft)"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y + 0.15)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="${m.deep}" stroke="#000" stroke-opacity=".5" stroke-width=".04"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y + 0.09)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="${m.dark}"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="url(#plate-${color})" stroke="#000" stroke-opacity=".35" stroke-width=".04"/>`;
  s += `<path d="M${f(plate.x + plate.rx)} ${f(plate.y + 0.07)} H${f(plate.x + plate.w - plate.rx)}" stroke="#fff" stroke-width=".08" stroke-linecap="round" opacity=".35"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="url(#yardPattern)"/>`;
  s += `<rect x="${f(plate.x)}" y="${f(plate.y)}" width="${f(plate.w)}" height="${f(plate.h)}" rx="${f(plate.rx)}" fill="url(#plateShade)"/>`;
  s += `<path d="M${f(plate.x + 0.6)} ${f(plate.y + 1.5)} C${f(plate.x + 0.95)} ${f(plate.y + 0.8)} ${f(plate.x + 1.9)} ${f(plate.y + 0.55)} ${f(plate.x + 3.2)} ${f(plate.y + 0.52)}" fill="none" stroke="#fff" stroke-width=".09" stroke-linecap="round" opacity=".22"/>`;
  s += `<rect x="${f(plate.x + 0.2)}" y="${f(plate.y + 0.2)}" width="${f(plate.w - 0.4)}" height="${f(plate.h - 0.4)}" rx="${f(plate.rx - 0.16)}" fill="none" stroke="rgba(255,228,165,.45)" stroke-width=".035"/>`;
  s += `<rect x="${f(plate.x + 0.29)}" y="${f(plate.y + 0.29)}" width="${f(plate.w - 0.58)}" height="${f(plate.h - 0.58)}" rx="${f(plate.rx - 0.24)}" fill="none" stroke="rgba(0,0,0,.3)" stroke-width=".03"/>`;
  // corner gems
  for (const [ox, oy] of [[0.78, 0.78], [4.22, 0.78], [0.78, 4.22], [4.22, 4.22]]) {
    s += `<path d="${sparkPath(plate.x + ox, plate.y + oy, 0.13, 0.035)}" fill="${m.pale}" opacity=".5"/>`;
  }
  // portrait medallion
  const p = L.portrait;
  s += `<circle cx="${f(p.x)}" cy="${f(p.y + 0.07)}" r="1.24" fill="#000" opacity=".5"/>`;
  s += `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="1.19" fill="url(#gold)"/>`;
  s += `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="1.07" fill="${m.deep}"/>`;
  s += `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="1.01" fill="#0a0d1a"/>`;
  s += `<circle cx="${f(p.x)}" cy="${f(p.y)}" r=".99" fill="none" stroke="rgba(255,236,185,.6)" stroke-width=".035"/>`;
  s += `<g class="yard-portrait" data-portrait="${color}" data-art="${color}">${characterMarkup(color, `yard-${color}`, `x="${f(p.x - 0.92)}" y="${f(p.y - 0.92)}" width="1.84" height="1.84"`)}</g>`;
  // Active-turn home highlight: a pulsing ring around the whole yard plate.
  s += `<rect class="yard-glow" x="${f(plate.x - 0.14)}" y="${f(plate.y - 0.14)}" width="${f(plate.w + 0.28)}" height="${f(plate.h + 0.28)}" rx="${f(plate.rx + 0.14)}" fill="none" stroke="${m.pale}" stroke-width=".16" filter="url(#fGlow)" pointer-events="none"/>`;
  s += `<rect class="yard-glow-inner" x="${f(plate.x - 0.02)}" y="${f(plate.y - 0.02)}" width="${f(plate.w + 0.04)}" height="${f(plate.h + 0.04)}" rx="${f(plate.rx + 0.02)}" fill="none" stroke="${m.light}" stroke-width=".07" pointer-events="none"/>`;
  for (const [ox, oy] of [[0.84, -0.84], [-0.84, -0.84], [0.84, 0.84], [-0.84, 0.84]]) {
    s += `<circle cx="${f(p.x + ox)}" cy="${f(p.y + oy)}" r=".095" fill="${m.light}" stroke="#3a2408" stroke-width=".04"/>`;
    s += `<circle cx="${f(p.x + ox - 0.03)}" cy="${f(p.y + oy - 0.03)}" r=".03" fill="#fff" opacity=".85"/>`;
  }
  // engraved name banner
  const b = L.banner;
  s += `<rect x="${f(b.x - b.w / 2)}" y="${f(b.y - b.h / 2 + 0.05)}" width="${f(b.w)}" height="${f(b.h)}" rx="${f(b.h / 2)}" fill="#000" opacity=".45"/>`;
  s += `<rect x="${f(b.x - b.w / 2)}" y="${f(b.y - b.h / 2)}" width="${f(b.w)}" height="${f(b.h)}" rx="${f(b.h / 2)}" fill="url(#bannerGrad)" stroke="url(#gold)" stroke-width=".045"/>`;
  s += `<path d="M${f(b.x - b.w / 2 + 0.42)} ${f(b.y - b.h / 2 + 0.08)} H${f(b.x + b.w / 2 - 0.42)}" stroke="#fff" stroke-width=".03" opacity=".18" stroke-linecap="round"/>`;
  s += `<circle cx="${f(b.x - b.w / 2 + 0.3)}" cy="${f(b.y)}" r=".075" fill="${m.light}" stroke="#2a1806" stroke-width=".03"/>`;
  s += `<circle cx="${f(b.x + b.w / 2 - 0.3)}" cy="${f(b.y)}" r=".075" fill="${m.light}" stroke="#2a1806" stroke-width=".03"/>`;
  s += `<text class="yard-name" data-yard-name="${color}" x="${f(b.x)}" y="${f(b.y + 0.015)}" text-anchor="middle" dominant-baseline="central" fill="${m.pale}" style="font-size:0.235px;font-weight:700;letter-spacing:0.055px">${m.character.toUpperCase()}</text>`;
  // four token sockets
  for (const sock of L.sockets) {
    s += `<circle cx="${f(sock.x)}" cy="${f(sock.y + 0.03)}" r="${f(sock.r + 0.06)}" fill="#000" opacity=".38"/>`;
    s += `<circle cx="${f(sock.x)}" cy="${f(sock.y)}" r="${f(sock.r)}" fill="rgba(8,10,20,.5)" stroke="rgba(255,236,190,.42)" stroke-width=".045"/>`;
    s += `<circle cx="${f(sock.x)}" cy="${f(sock.y)}" r="${f(sock.r - 0.07)}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width=".04"/>`;
    s += `<path d="M${f(sock.x - sock.r * 0.62)} ${f(sock.y + 0.12 * sock.r)} A${f(sock.r * 0.8)} ${f(sock.r * 0.8)} 0 0 1 ${f(sock.x)} ${f(sock.y - sock.r * 0.8 + 0.02)}" fill="none" stroke="#fff" stroke-width=".045" stroke-linecap="round" opacity=".25"/>`;
  }
  s += '</g>';
  return s;
}

function centerMarkup() {
  let s = '<g class="center">';
  for (const color of COLORS) {
    const w = WEDGES[color];
    s += `<g class="wedge wedge-${color}" data-wedge="${color}">`;
    s += `<path d="${w.poly}" fill="url(#wedge-${color})"/>`;
    s += `<path d="${w.sheen}" fill="#fff" opacity=".2"/>`;
    s += `<path class="wedge-glow" d="${w.poly}" fill="#fff"/>`;
    s += `<path d="${w.edge}" fill="none" stroke="rgba(255,228,165,.6)" stroke-width=".04" stroke-linejoin="round"/>`;
    s += '</g>';
  }
  s += '<circle cx="7.5" cy="7.5" r="1.5" fill="none" stroke="rgba(0,0,0,.28)" stroke-width=".5"/>';
  // central crest
  s += '<g class="crest">';
  s += '<circle cx="7.5" cy="7.56" r=".92" fill="#000" opacity=".5" filter="url(#fSoft)"/>';
  s += '<circle cx="7.5" cy="7.5" r=".84" fill="url(#gold)"/>';
  s += '<circle cx="7.5" cy="7.5" r=".74" fill="url(#medal)"/>';
  s += '<circle cx="7.5" cy="7.5" r=".74" fill="none" stroke="rgba(255,232,175,.4)" stroke-width=".03"/>';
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
export function buildBoardMarkup() {
  let s = `<defs>${boardDefs()}</defs>`;
  s += '<rect x="0" y="0" width="15" height="15" fill="url(#bgFelt)"/>';
  s += '<rect x="0" y="0" width="15" height="15" fill="url(#feltPattern)"/>';
  s += '<path d="M6 0 H9 V6 H15 V9 H9 V15 H6 V9 H0 V6 H6 Z" fill="url(#crossBase)"/>';
  s += '<path d="M6.07 0.07 H8.93 V6.07 H14.93 V8.93 H8.93 V14.93 H6.07 V8.93 H0.07 V6.07 H6.07 Z" fill="none" stroke="rgba(240,205,130,.32)" stroke-width=".035"/>';
  for (const color of COLORS) s += yardMarkup(color);
  for (let i = 0; i < RING.length; i += 1) s += ringCellMarkup(i);
  for (const color of COLORS) s += homeColumnMarkup(color);
  s += centerMarkup();
  s += '<rect x="0" y="0" width="15" height="15" fill="url(#feltVig)" pointer-events="none"/>';
  s += '<rect x="0.04" y="0.04" width="14.92" height="14.92" rx=".34" fill="none" stroke="rgba(255,228,165,.22)" stroke-width=".06" pointer-events="none"/>';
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
  2: [[-0.18, -0.13], [0.18, 0.13]],
  3: [[-0.19, -0.14], [0.19, -0.14], [0, 0.17]],
  4: [[-0.18, -0.16], [0.18, -0.16], [-0.18, 0.16], [0.18, 0.16]],
};
const STACK_SCALE = { 1: 1, 2: 0.86, 3: 0.75, 4: 0.66 };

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

export function createBoardRenderer(svgEl) {
  svgEl.innerHTML = `${buildBoardMarkup()}<g id="fxLayer" pointer-events="none"></g><g id="tokenLayer"></g>`;
  const fxLayer = svgEl.querySelector('#fxLayer');
  const tokenLayer = svgEl.querySelector('#tokenLayer');
  const wedges = {};
  for (const color of COLORS) wedges[color] = svgEl.querySelector(`.wedge[data-wedge="${color}"]`);
  const nameEls = {};
  svgEl.querySelectorAll('.yard-name').forEach((el) => { nameEls[el.dataset.yardName] = el; });
  const yardEls = {};
  svgEl.querySelectorAll('.yard[data-yard]').forEach((el) => { yardEls[el.dataset.yard] = el; });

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
      g.innerHTML = `<circle class="token-hit" cx="0" cy="0" r="0.52" fill="transparent"/>`
        + `<g class="token-fx"><g class="pawn-art">${pawnMarkup(color)}</g></g>`;
      tokenLayer.appendChild(g);
      tokens[color].push(g);
      points[color].push({ x: 0, y: 0, scale: TOKEN_BASE_SCALE });
    }
  });

  let flashTimer = 0;

  function place(color, index, point) {
    const p = { x: point.x, y: point.y, scale: point.scale };
    points[color][index] = p;
    tokens[color][index].setAttribute('transform', `translate(${f(p.x)} ${f(p.y)}) scale(${f(p.scale)})`);
  }

  /** Snap every token to its engine position (also updates names + inactive seats). */
  function layout(state) {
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
    for (const c of COLORS) wedges[c].classList.toggle('won', c === color);
  }

  /** Highlight the yard (home) of the player whose turn it is. */
  function setActiveHome(color) {
    for (const c of COLORS) {
      const el = yardEls[c];
      if (el) el.classList.toggle('is-active', c === color);
    }
  }

  /** Swap the champion portrait painted in each yard medallion. */
  function setCharacters(artByColor) {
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
  };
}
