// Pure, DOM-free Ludo rules engine.
// Importable from browsers and from plain Node (node --test style scripts).
//
// Track model per token:
//   pos = -1        in the yard
//   pos = 0..50     on the shared ring at ring index (start + pos) % 52
//   pos = 51..54    in the player's home column (slots 0..3)
//   pos = 55        HOME (finished)
//
// A roll of 6 is required to leave the yard (yard -> 0). That same roll only
// places the token; the extra roll granted by the 6 lets the player move it.
// Exactly 55 is required to finish: overshooting is illegal.

import {
  COLORS,
  DEFAULT_NAMES,
  HOME_POS,
  RING_LENGTH,
  SAFE_SET,
  STARTS,
  TOKENS_PER_PLAYER,
  TRACK_LENGTH,
  YARD_POS,
  cellOf,
  ringIndexOf,
} from './board-data.js';

export const GAME_STATE_VERSION = 1;
export const MIN_ACTIVE_PLAYERS = 2;

/* ------------------------------------------------------------------ */
/* Seeded RNG + dice                                                   */
/* ------------------------------------------------------------------ */

/** Deterministic mulberry32 PRNG returning floats in [0, 1). */
export function createSeededRng(seed = 1) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return function rng() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roll a fair six-sided die using an injectable rng returning floats in [0, 1). */
export function rollDie(rng = Math.random) {
  const value = Number(rng());
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.min(Math.max(value, 0), 0.999999999999);
  return Math.floor(clamped * 6) + 1;
}

/* ------------------------------------------------------------------ */
/* Seat / state helpers                                                */
/* ------------------------------------------------------------------ */

function normalizeType(entry) {
  if (entry === null || entry === undefined) return 'off';
  let type = entry;
  if (typeof entry === 'object') {
    if (entry.active === false || entry.off === true) return 'off';
    type = entry.type ?? entry.kind ?? entry.control ?? (entry.ai === true ? 'ai' : undefined);
    if (type === undefined) type = entry.active === true ? 'human' : 'off';
  }
  const value = String(type).trim().toLowerCase();
  if (value === 'human' || value === 'player' || value === 'local') return 'human';
  if (value === 'ai' || value === 'computer' || value === 'cpu' || value === 'bot') return 'ai';
  return 'off';
}

function cleanName(raw, fallback) {
  const text = typeof raw === 'string' ? raw.trim().slice(0, 24) : '';
  return text || fallback;
}

/**
 * Build the four fixed seats (red, green, yellow, blue) from flexible input.
 * `players` may be:
 *   - omitted: red = human, the other three = computer
 *   - an array of 1..4 entries, each a type string ('human'|'ai'|'off') or
 *     an object { color?, type?, name? }
 *   - an object keyed by color: { red: 'human', blue: { type: 'ai' } }
 */
export function normalizePlayers(players) {
  const seats = COLORS.map((color) => ({
    color,
    name: DEFAULT_NAMES[color],
    champion: null,
    type: 'off',
    active: false,
    tokens: Array(TOKENS_PER_PLAYER).fill(YARD_POS),
    captures: 0,
    moves: 0,
  }));

  if (players === undefined || players === null) {
    const defaults = { red: 'human', green: 'ai', yellow: 'ai', blue: 'ai' };
    for (const color of COLORS) {
      seats[COLORS.indexOf(color)].type = defaults[color];
    }
  } else if (Array.isArray(players)) {
    let cursor = 0;
    for (const entry of players) {
      let index = -1;
      if (entry && typeof entry === 'object' && typeof entry.color === 'string') {
        index = COLORS.indexOf(entry.color.toLowerCase());
        if (index === -1) throw new Error(`Unknown seat color: ${entry.color}`);
      } else {
        while (cursor < seats.length && seats[cursor].type !== 'off') cursor += 1;
        index = cursor;
        cursor += 1;
      }
      if (index < 0 || index >= seats.length) {
        throw new Error('Too many players: Ludo Royale supports at most four seats');
      }
      const type = normalizeType(entry);
      const seat = seats[index];
      seat.type = type;
      if (entry && typeof entry === 'object' && entry.name !== undefined) {
        seat.name = cleanName(entry.name, DEFAULT_NAMES[seat.color]);
      }
      if (entry && typeof entry === 'object' && typeof entry.champion === 'string') {
        seat.champion = entry.champion.slice(0, 32);
      }
    }
  } else if (typeof players === 'object') {
    for (const [key, entry] of Object.entries(players)) {
      const color = key.toLowerCase();
      const index = COLORS.indexOf(color);
      if (index === -1) throw new Error(`Unknown seat color: ${key}`);
      seats[index].type = normalizeType(entry);
      if (entry && typeof entry === 'object' && entry.name !== undefined) {
        seats[index].name = cleanName(entry.name, DEFAULT_NAMES[color]);
      }
      if (entry && typeof entry === 'object' && typeof entry.champion === 'string') {
        seats[index].champion = entry.champion.slice(0, 32);
      }
    }
  } else {
    throw new Error('players must be an array or an object keyed by color');
  }

  for (const seat of seats) {
    if (seat.type === 'off') {
      seat.active = false;
      seat.name = seat.name || DEFAULT_NAMES[seat.color];
    } else {
      seat.active = true;
    }
  }

  const activeCount = seats.filter((seat) => seat.active).length;
  if (activeCount < MIN_ACTIVE_PLAYERS) {
    throw new Error(`At least ${MIN_ACTIVE_PLAYERS} active seats are required`);
  }
  return seats;
}

/** Active seat colors in fixed turn order: Red -> Green -> Yellow -> Blue. */
export function activeColors(playersOrState) {
  const players = Array.isArray(playersOrState) ? playersOrState : playersOrState.players;
  return COLORS.filter((color) => {
    const seat = players.find((player) => player.color === color);
    return Boolean(seat && seat.active && seat.type !== 'off');
  });
}

export function playerOf(state, color) {
  return state.players.find((player) => player.color === color) || null;
}

/** Index of the next active seat after `fromIndex` (wraps around). */
export function nextActiveIndex(players, fromIndex) {
  for (let step = 1; step <= players.length; step += 1) {
    const index = (fromIndex + step) % players.length;
    const seat = players[index];
    if (seat && seat.active && seat.type !== 'off') return index;
  }
  return fromIndex;
}

export function homeCount(state, color) {
  const player = playerOf(state, color);
  return player ? player.tokens.filter((pos) => pos === HOME_POS).length : 0;
}

/* ------------------------------------------------------------------ */
/* Legal moves                                                         */
/* ------------------------------------------------------------------ */

/**
 * Pure move generator for a seat and a die value.
 * Returns an array of move objects; never mutates state.
 */
export function getLegalMoves(state, color, roll) {
  if (!Number.isInteger(roll) || roll < 1 || roll > 6) return [];
  const player = playerOf(state, color);
  if (!player || !player.active || player.type === 'off') return [];

  const moves = [];
  for (let tokenIndex = 0; tokenIndex < player.tokens.length; tokenIndex += 1) {
    const from = player.tokens[tokenIndex];
    if (from >= HOME_POS) continue;

    let to;
    let fromYard = false;
    if (from === YARD_POS) {
      if (roll !== 6) continue;
      to = 0;
      fromYard = true;
    } else if (from >= 0 && from < HOME_POS) {
      to = from + roll;
      if (to > HOME_POS) continue; // exact roll required to finish
    } else {
      continue; // corrupt / unknown position is never movable
    }

    // Capture resolution: only on ring cells that are not safe.
    const captures = [];
    if (to <= 50) {
      const destRing = ringIndexOf(color, to);
      if (destRing !== null && !SAFE_SET.has(destRing)) {
        for (const opponent of state.players) {
          if (!opponent.active || opponent.color === color) continue;
          for (let j = 0; j < opponent.tokens.length; j += 1) {
            const oppPos = opponent.tokens[j];
            if (oppPos < 0 || oppPos > 50) continue;
            if (ringIndexOf(opponent.color, oppPos) === destRing) {
              captures.push({ color: opponent.color, tokenIndex: j, from: oppPos });
            }
          }
        }
      }
    }

    moves.push({
      tokenIndex,
      from,
      to,
      fromYard,
      captures,
      captureCount: captures.length,
      finishes: to === HOME_POS,
      entersHomeColumn: !fromYard && from <= 50 && to >= 51 && to < HOME_POS,
    });
  }
  return moves;
}

/** Does this move capture at least one opponent token? */
export function isCaptureMove(move) {
  return Boolean(move.captures && move.captures.length > 0);
}

/* ------------------------------------------------------------------ */
/* State transitions (internal, mutate a game state)                   */
/* ------------------------------------------------------------------ */

function advanceTurn(state) {
  state.turnIndex = nextActiveIndex(state.players, state.turnIndex);
  state.sixStreak = 0;
  state.dice = null;
  state.legalMoves = [];
  state.phase = 'roll';
}

function cloneLegalMoves(moves) {
  return moves.map((move) => ({
    ...move,
    captures: move.captures.map((capture) => ({ ...capture })),
  }));
}

/* ------------------------------------------------------------------ */
/* Saved state validation                                              */
/* ------------------------------------------------------------------ */

function restoreState(saved) {
  if (!saved || typeof saved !== 'object') throw new Error('Saved game is empty');
  if (saved.version !== GAME_STATE_VERSION) throw new Error('Unsupported saved game version');
  if (!Array.isArray(saved.players) || saved.players.length !== COLORS.length) {
    throw new Error('Saved game has an invalid player list');
  }

  const players = COLORS.map((color, index) => {
    const raw = saved.players.find((p) => p && p.color === color) || saved.players[index];
    if (!raw || raw.color !== color) throw new Error('Saved game has invalid seats');
    const type = normalizeType({ type: raw.type, active: raw.active });
    const active = type !== 'off';
    const tokens = Array.isArray(raw.tokens) && raw.tokens.length === TOKENS_PER_PLAYER
      ? raw.tokens.map((pos) => {
        if (!Number.isInteger(pos) || pos < YARD_POS || pos >= TRACK_LENGTH) {
          throw new Error('Saved game has an invalid token position');
        }
        return pos;
      })
      : null;
    if (!tokens) throw new Error('Saved game has an invalid token list');
    return {
      color,
      name: cleanName(raw.name, DEFAULT_NAMES[color]),
      champion: typeof raw.champion === 'string' ? raw.champion.slice(0, 32) : null,
      type,
      active,
      tokens,
      captures: Number.isInteger(raw.captures) && raw.captures >= 0 ? raw.captures : 0,
      moves: Number.isInteger(raw.moves) && raw.moves >= 0 ? raw.moves : 0,
    };
  });

  if (players.filter((player) => player.active).length < MIN_ACTIVE_PLAYERS) {
    throw new Error('Saved game needs at least two active seats');
  }

  const state = {
    version: GAME_STATE_VERSION,
    players,
    turnIndex: Number.isInteger(saved.turnIndex) ? saved.turnIndex : 0,
    phase: ['roll', 'move', 'over'].includes(saved.phase) ? saved.phase : 'roll',
    dice: Number.isInteger(saved.dice) && saved.dice >= 1 && saved.dice <= 6 ? saved.dice : null,
    sixStreak: Number.isInteger(saved.sixStreak) && saved.sixStreak >= 0 && saved.sixStreak <= 2
      ? saved.sixStreak
      : 0,
    legalMoves: [],
    winner: null,
    rollCount: Number.isInteger(saved.rollCount) && saved.rollCount >= 0 ? saved.rollCount : 0,
    moveCount: Number.isInteger(saved.moveCount) && saved.moveCount >= 0 ? saved.moveCount : 0,
  };

  if (!state.players[state.turnIndex] || !state.players[state.turnIndex].active) {
    state.turnIndex = nextActiveIndex(state.players, state.turnIndex);
    state.sixStreak = 0;
  }

  const winners = state.players.filter(
    (player) => player.active && player.tokens.every((pos) => pos === HOME_POS),
  );
  if (winners.length > 0) {
    state.winner = winners[0].color;
    state.phase = 'over';
    state.dice = null;
    state.sixStreak = 0;
    return state;
  }

  if (state.phase === 'over') {
    state.phase = 'roll';
    state.dice = null;
  }

  if (state.phase === 'move') {
    if (state.dice) {
      state.legalMoves = getLegalMoves(state, state.players[state.turnIndex].color, state.dice);
    }
    if (state.legalMoves.length === 0) advanceTurn(state);
  } else {
    // Waiting to roll: keep the consecutive-six streak so a resumed game
    // still forfeits the turn on the third six.
    state.dice = null;
  }

  return state;
}

/* ------------------------------------------------------------------ */
/* Game factory                                                        */
/* ------------------------------------------------------------------ */

/**
 * Create a new Ludo game (or resume one from a plain saved state).
 *
 * @param {object} [options]
 * @param {Array|object} [options.players] seat configuration
 * @param {() => number} [options.rng] injectable rng, floats in [0, 1)
 * @param {object} [options.savedState] a state previously read from game.state
 */
export function createGame({ players, rng = Math.random, savedState = null } = {}) {
  if (typeof rng !== 'function') throw new Error('rng must be a function returning floats in [0, 1)');

  let state;
  if (savedState) {
    state = restoreState(savedState);
  } else {
    const seats = normalizePlayers(players);
    state = {
      version: GAME_STATE_VERSION,
      players: seats,
      turnIndex: seats.findIndex((seat) => seat.active),
      phase: 'roll',
      dice: null,
      sixStreak: 0,
      legalMoves: [],
      winner: null,
      rollCount: 0,
      moveCount: 0,
    };
  }

  const current = () => state.players[state.turnIndex];

  /**
   * Roll the die for the current seat.
   * - Three consecutive 6s forfeit the turn (no placement for the third 6).
   * - With no legal move (or after a third 6) the turn advances immediately.
   * - Otherwise phase becomes 'move' and state.legalMoves is populated.
   */
  function roll() {
    if (state.phase === 'over') throw new Error('The game is over');
    if (state.phase !== 'roll') throw new Error('A move must be played before rolling again');

    const player = current();
    const rolledColor = player.color;
    const value = rollDie(rng);
    state.rollCount += 1;
    state.dice = value;

    if (value === 6) {
      state.sixStreak += 1;
    } else {
      state.sixStreak = 0;
    }

    if (state.sixStreak >= 3) {
      // Three consecutive sixes: forfeit the turn; the pending placement is cancelled.
      advanceTurn(state);
      return {
        roll: value,
        color: rolledColor,
        tripleSix: true,
        forfeited: true,
        legalMoves: [],
        passed: true,
        nextColor: current().color,
        sixStreak: 0,
      };
    }

    const moves = getLegalMoves(state, rolledColor, value);
    if (moves.length === 0) {
      advanceTurn(state);
      return {
        roll: value,
        color: rolledColor,
        tripleSix: false,
        forfeited: false,
        legalMoves: [],
        passed: true,
        nextColor: current().color,
        sixStreak: state.sixStreak,
      };
    }

    state.phase = 'move';
    state.legalMoves = moves;
    return {
      roll: value,
      color: rolledColor,
      tripleSix: false,
      forfeited: false,
      legalMoves: cloneLegalMoves(moves),
      passed: false,
      nextColor: rolledColor,
      sixStreak: state.sixStreak,
    };
  }

  /**
   * Play a legal move for the current seat (identified by its token index).
   * Extra rolls: rolling a 6, capturing, or exactly reaching HOME.
   * Entering the home column (positions 51..54) alone grants no extra roll.
   */
  function move(tokenIndex) {
    if (state.phase === 'over') throw new Error('The game is over');
    if (state.phase !== 'move') throw new Error('Roll the die before moving');

    const player = current();
    const legal = state.legalMoves.find((candidate) => candidate.tokenIndex === tokenIndex);
    if (!legal) throw new Error(`Token ${tokenIndex} has no legal move`);

    const rollValue = state.dice;
    const from = legal.from;
    const to = legal.to;

    // Re-verify captures against the live board before applying them.
    const captured = [];
    for (const candidate of legal.captures) {
      const opponent = playerOf(state, candidate.color);
      if (!opponent || !opponent.active) continue;
      if (opponent.tokens[candidate.tokenIndex] !== candidate.from) continue;
      const destRing = ringIndexOf(player.color, to);
      if (to > 50 || destRing === null || SAFE_SET.has(destRing)) continue;
      opponent.tokens[candidate.tokenIndex] = YARD_POS;
      captured.push({ color: candidate.color, tokenIndex: candidate.tokenIndex, from: candidate.from });
    }

    player.tokens[tokenIndex] = to;
    player.moves += 1;
    player.captures += captured.length;
    state.moveCount += 1;
    state.legalMoves = [];

    const finished = to === HOME_POS;
    const won = finished && player.tokens.every((pos) => pos === HOME_POS);

    const baseEvent = {
      color: player.color,
      tokenIndex,
      roll: rollValue,
      move: {
        ...legal,
        captures: captured.map((capture) => ({ ...capture })),
      },
      captured,
      finished,
      enteredHomeColumn: legal.entersHomeColumn,
    };

    if (won) {
      state.winner = player.color;
      state.phase = 'over';
      state.dice = null;
      state.sixStreak = 0;
      return {
        ...baseEvent,
        extraRoll: false,
        won: true,
        winner: player.color,
        nextColor: null,
      };
    }

    const extraRoll = rollValue === 6 || captured.length > 0 || finished;
    if (extraRoll) {
      // Keep the consecutive-six streak: the extra roll for this 6 still
      // counts towards the three-six forfeit.
      state.phase = 'roll';
      state.dice = null;
    } else {
      advanceTurn(state);
    }

    return {
      ...baseEvent,
      extraRoll,
      won: false,
      winner: null,
      nextColor: current().color,
    };
  }

  function snapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  return {
    get state() {
      return state;
    },
    get current() {
      return current();
    },
    roll,
    move,
    getLegalMoves(roll) {
      return getLegalMoves(state, current().color, roll);
    },
    snapshot,
  };
}

/** Convenience helper: tokens of a seat currently at HOME. */
export function isWinner(state, color) {
  const player = playerOf(state, color);
  return Boolean(player && player.active && player.tokens.every((pos) => pos === HOME_POS));
}

export { COLORS, HOME_POS, RING_LENGTH, SAFE_SET, STARTS, TRACK_LENGTH, YARD_POS, cellOf, ringIndexOf };
