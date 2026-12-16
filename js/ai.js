// Pure computer-player heuristics. No DOM, safe to import from Node.
import {
  COLORS,
  HOME_POS,
  RING_LENGTH,
  SAFE_SET,
  ringIndexOf,
} from './board-data.js';

/**
 * How many opponent tokens could capture a token placed on ring index `destRing`
 * with their next roll (1..6 steps behind the destination)?
 */
function threatsAt(state, color, destRing) {
  let threats = 0;
  for (const opponent of state.players) {
    if (!opponent.active || opponent.color === color) continue;
    for (const pos of opponent.tokens) {
      if (pos < 0 || pos > 50) continue;
      const oppRing = ringIndexOf(opponent.color, pos);
      const distance = (destRing - oppRing + RING_LENGTH) % RING_LENGTH;
      if (distance >= 1 && distance <= 6) threats += 1;
    }
  }
  return threats;
}

/** Score a single legal move from the perspective of the seat that owns it. */
export function scoreMove(state, color, move, rng = Math.random) {
  const player = state.players.find((seat) => seat.color === color);
  if (!player) return -Infinity;

  let score = 0;
  const destRing = move.to <= 50 ? ringIndexOf(color, move.to) : null;
  const fromRing = move.from >= 0 && move.from <= 50 ? ringIndexOf(color, move.from) : null;

  if (move.finishes) {
    score += 1200;
  } else if (move.entersHomeColumn) {
    score += 180 + move.to * 2;
  }

  if (move.captureCount > 0) {
    score += 360 * move.captureCount;
    for (const capture of move.captures) {
      score += 1.6 * (capture.from + 1); // send the most advanced rival home
    }
  }

  if (move.fromYard) {
    score += 150;
    // Prefer opening a new pawn while fewer than three are already out.
    const out = player.tokens.filter((pos) => pos >= 0 && pos < HOME_POS).length;
    if (out < 2) score += 30;
  }

  // Progress: advancing towards home is good, especially close to the goal.
  score += move.to * 1.35;

  if (destRing !== null && move.to <= 50) {
    if (SAFE_SET.has(destRing)) {
      score += 70;
    } else {
      const threats = threatsAt(state, color, destRing);
      score -= threats * 38;
      // Prefer landing far from rival home entrances.
      if (move.to > 44) score += 24;
    }
  }

  // Leaving a dangerous square is worth something.
  if (fromRing !== null && !SAFE_SET.has(fromRing)) {
    const danger = threatsAt(state, color, fromRing);
    score += danger * 20;
  }

  // Slight preference for moving the pawn that is closest to home.
  if (!move.fromYard) score += move.from * 0.35;

  // Small deterministic-per-call jitter avoids robotic repetition.
  score += Math.min(Math.max(Number(rng()) || 0, 0), 1) * 6;

  return score;
}

/**
 * Pick a move for the computer player.
 * @param {object} state engine state (after a roll, in 'move' phase)
 * @param {Array} [moves] legal moves; defaults to state.legalMoves
 * @param {() => number} [rng]
 */
export function chooseAiMove(state, moves = state.legalMoves, rng = Math.random) {
  if (!Array.isArray(moves) || moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const color = state.players[state.turnIndex]?.color
    || moves.color
    || COLORS.find((c) => state.players.some((p) => p.active && p.color === c)) || COLORS[0];

  let best = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    const score = scoreMove(state, color, move, rng);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}
