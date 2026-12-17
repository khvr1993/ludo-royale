// Authoritative Ludo geometry and presentation metadata.
// Pure data + tiny pure helpers: safe to import from Node (no DOM access).

export const COLORS = Object.freeze(['red', 'green', 'yellow', 'blue']);
export const BOARD_SIZE = 15;
export const RING_LENGTH = 52;
export const TRACK_LENGTH = 56; // positions 0..55
export const HOME_POS = 55;
export const YARD_POS = -1;
export const TOKENS_PER_PLAYER = 4;

/** The 52 shared ring cells, clockwise, as [row, col] pairs (0-based). */
export const RING = Object.freeze([
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
].map((cell) => Object.freeze(cell)));

export const STARTS = Object.freeze({ red: 0, green: 13, yellow: 26, blue: 39 });

/** Safe ring indices (both start cells and star cells). */
export const SAFE_RING = Object.freeze([0, 8, 13, 21, 26, 34, 39, 47]);
export const SAFE_SET = new Set(SAFE_RING);
export const STARTER_SET = new Set(Object.values(STARTS));

/** Home columns: five [row, col] cells, the last one is HOME (track position 55). */
export const HOME_COLUMNS = Object.freeze({
  red: Object.freeze([[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]].map((c) => Object.freeze(c))),
  green: Object.freeze([[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]].map((c) => Object.freeze(c))),
  yellow: Object.freeze([[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]].map((c) => Object.freeze(c))),
  blue: Object.freeze([[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]].map((c) => Object.freeze(c))),
});

/** Yard quadrants (top-left cell of each 6x6 corner). */
export const YARDS = Object.freeze({
  red: Object.freeze({ row: 0, col: 0 }),
  green: Object.freeze({ row: 0, col: 9 }),
  yellow: Object.freeze({ row: 9, col: 9 }),
  blue: Object.freeze({ row: 9, col: 0 }),
});

/** Center 3x3 wedges (row spans, col spans all start at 6). */
export const CENTER = Object.freeze({ row: 6, col: 6, size: 3 });

/** Map a token's track position to its ring index (or null when off the ring). */
export function ringIndexOf(color, pos) {
  if (!Number.isInteger(pos) || pos < 0 || pos > 50) return null;
  const start = STARTS[color];
  if (start === undefined) return null;
  return (start + pos) % RING_LENGTH;
}

/** Map a token's track position to a grid cell [row, col] (or null for yard / HOME). */
export function cellOf(color, pos) {
  if (!Number.isInteger(pos)) return null;
  if (pos >= 0 && pos <= 50) {
    const idx = ringIndexOf(color, pos);
    return idx === null ? null : RING[idx];
  }
  if (pos >= 51 && pos <= 54) {
    const column = HOME_COLUMNS[color];
    return column ? column[pos - 51] : null;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Presentation metadata                                               */
/* ------------------------------------------------------------------ */

export const PLAYER_META = Object.freeze({
  red: Object.freeze({
    color: 'red',
    label: 'Red',
    character: 'Ember Knight',
    tagline: 'Bold · Burning · Unbowed',
    main: '#e0474f',
    light: '#ff8a7a',
    dark: '#5c1018',
    deep: '#2a070c',
    glow: 'rgba(255, 96, 72, 0.55)',
    pale: '#ffd7cf',
  }),
  green: Object.freeze({
    color: 'green',
    label: 'Green',
    character: 'Jade Ranger',
    tagline: 'Swift · Silent · Unseen',
    main: '#2fa878',
    light: '#7ce0b0',
    dark: '#0d4433',
    deep: '#041c15',
    glow: 'rgba(66, 214, 150, 0.5)',
    pale: '#d2f6e4',
  }),
  yellow: Object.freeze({
    color: 'yellow',
    label: 'Yellow',
    character: 'Solar Djinn',
    tagline: 'Radiant · Clever · Unbound',
    main: '#e6a62c',
    light: '#ffd97a',
    dark: '#6d4308',
    deep: '#2c1902',
    glow: 'rgba(255, 196, 72, 0.55)',
    pale: '#fff0c9',
  }),
  blue: Object.freeze({
    color: 'blue',
    label: 'Blue',
    character: 'Frost Queen',
    tagline: 'Regal · Precise · Unmoved',
    main: '#3f86e0',
    light: '#8fc6ff',
    dark: '#123366',
    deep: '#07142e',
    glow: 'rgba(92, 166, 255, 0.55)',
    pale: '#d9ecff',
  }),
});

/**
 * Selectable champions. `art` is the portrait key in render.js; the original
 * four match the four seat colours, and the four Marvel champions are extra
 * choices available on the setup screen.
 */
export const CHAMPIONS = Object.freeze([
  Object.freeze({ id: 'ember', name: 'Ember Knight', art: 'red', universe: 'Ludo Royale' }),
  Object.freeze({ id: 'jade', name: 'Jade Ranger', art: 'green', universe: 'Ludo Royale' }),
  Object.freeze({ id: 'solar', name: 'Solar Djinn', art: 'yellow', universe: 'Ludo Royale' }),
  Object.freeze({ id: 'frost', name: 'Frost Queen', art: 'blue', universe: 'Ludo Royale' }),
  Object.freeze({ id: 'superman', name: 'Superman', art: 'superman', universe: 'DC' }),
  Object.freeze({ id: 'batman', name: 'Batman', art: 'batman', universe: 'DC' }),
  Object.freeze({ id: 'wonderwoman', name: 'Wonder Woman', art: 'wonderwoman', universe: 'DC' }),
  Object.freeze({ id: 'flash', name: 'The Flash', art: 'flash', universe: 'DC' }),
  Object.freeze({ id: 'aquaman', name: 'Aquaman', art: 'aquaman', universe: 'DC' }),
  Object.freeze({ id: 'ironman', name: 'Iron Man', art: 'ironman', universe: 'Marvel' }),
  Object.freeze({ id: 'spiderman', name: 'Spider-Man', art: 'spider', universe: 'Marvel' }),
  Object.freeze({ id: 'thor', name: 'Thor', art: 'thunder', universe: 'Marvel' }),
  Object.freeze({ id: 'hulk', name: 'Hulk', art: 'hulk', universe: 'Marvel' }),
  Object.freeze({ id: 'captain', name: 'Captain America', art: 'captain', universe: 'Marvel' }),
  Object.freeze({ id: 'wolverine', name: 'Wolverine', art: 'wolverine', universe: 'X-Men' }),
  Object.freeze({ id: 'cyclops', name: 'Cyclops', art: 'cyclops', universe: 'X-Men' }),
  Object.freeze({ id: 'storm', name: 'Storm', art: 'storm', universe: 'X-Men' }),
  Object.freeze({ id: 'naruto', name: 'Naruto Uzumaki', art: 'naruto', universe: 'Naruto' }),
  Object.freeze({ id: 'sasuke', name: 'Sasuke Uchiha', art: 'sasuke', universe: 'Naruto' }),
  Object.freeze({ id: 'kakashi', name: 'Kakashi Hatake', art: 'kakashi', universe: 'Naruto' }),
  Object.freeze({ id: 'goku', name: 'Goku', art: 'goku', universe: 'Dragon Ball' }),
  Object.freeze({ id: 'vegeta', name: 'Vegeta', art: 'vegeta', universe: 'Dragon Ball' }),
  Object.freeze({ id: 'ben10', name: 'Ben Tennyson', art: 'ben10', universe: 'Ben 10' }),
]);

export const CHAMPION_BY_ID = Object.freeze(
  Object.fromEntries(CHAMPIONS.map((champ) => [champ.id, champ])),
);

/** Default champion for each seat colour (the original four). */
export const DEFAULT_CHAMPIONS = Object.freeze({
  red: 'ember', green: 'jade', yellow: 'solar', blue: 'frost',
});

export const DEFAULT_NAMES = Object.freeze(
  Object.fromEntries(COLORS.map((color) => [color, PLAYER_META[color].character])),
);

/* ------------------------------------------------------------------ */
/* Yard / finish layout in SVG user units (cell unit = 1, x = col,     */
/* y = row; a cell centre is at col + 0.5, row + 0.5).                 */
/* ------------------------------------------------------------------ */

const YARD_SPEC = Object.freeze({
  red: { x: 0, y: 0, flip: false },
  green: { x: 9, y: 0, flip: false },
  yellow: { x: 9, y: 9, flip: true },
  blue: { x: 0, y: 9, flip: true },
});

const YARD_SOCKET_X = [1.32, 2.44, 3.56, 4.68];

function buildYardLayout(spec) {
  const mapY = (localY) => spec.y + (spec.flip ? 6 - localY : localY);
  return {
    x: spec.x,
    y: spec.y,
    flip: spec.flip,
    plate: { x: spec.x + 0.4, y: spec.y + 0.4, w: 5.2, h: 5.2, rx: 0.95 },
    portrait: { x: spec.x + 3.0, y: mapY(1.93), r: 1.08 },
    banner: { x: spec.x + 3.0, y: mapY(3.27), w: 3.72, h: 0.54 },
    sockets: YARD_SOCKET_X.map((sx) => ({ x: spec.x + sx, y: mapY(4.56), r: 0.4 })),
  };
}

export const YARD_LAYOUT = Object.freeze({
  red: Object.freeze(buildYardLayout(YARD_SPEC.red)),
  green: Object.freeze(buildYardLayout(YARD_SPEC.green)),
  yellow: Object.freeze(buildYardLayout(YARD_SPEC.yellow)),
  blue: Object.freeze(buildYardLayout(YARD_SPEC.blue)),
});

/** Token origin for a yard socket (the pawn's feet rest inside the socket). */
export function yardSlotPoint(color, tokenIndex) {
  const socket = YARD_LAYOUT[color].sockets[tokenIndex];
  return { x: socket.x, y: socket.y - 0.2, scale: 0.9 };
}

/** Where finished tokens sit inside their centre wedge. */
export const FINISH_SLOTS = Object.freeze({
  red: Object.freeze([
    { x: 6.42, y: 6.46 }, { x: 6.42, y: 6.94 }, { x: 6.42, y: 8.06 }, { x: 6.42, y: 8.54 },
  ].map((p) => Object.freeze(p))),
  green: Object.freeze([
    { x: 6.46, y: 6.42 }, { x: 6.94, y: 6.42 }, { x: 8.06, y: 6.42 }, { x: 8.54, y: 6.42 },
  ].map((p) => Object.freeze(p))),
  yellow: Object.freeze([
    { x: 8.58, y: 6.46 }, { x: 8.58, y: 6.94 }, { x: 8.58, y: 8.06 }, { x: 8.58, y: 8.54 },
  ].map((p) => Object.freeze(p))),
  blue: Object.freeze([
    { x: 6.46, y: 8.58 }, { x: 6.94, y: 8.58 }, { x: 8.06, y: 8.58 }, { x: 8.54, y: 8.58 },
  ].map((p) => Object.freeze(p))),
});
export const FINISH_SCALE = 0.5;
