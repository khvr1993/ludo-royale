// Ludo Royale — application shell: setup, turn flow, animations, HUD,
// autosave, sound, PWA install prompt. Rules live in engine.js, art in render.js.

import {
  CHAMPIONS,
  CHAMPION_BY_ID,
  COLORS,
  DEFAULT_CHAMPIONS,
  DEFAULT_NAMES,
  HOME_POS,
  PLAYER_META,
  TOKENS_PER_PLAYER,
} from './board-data.js';
import { createGame, GAME_STATE_VERSION } from './engine.js';
import { chooseAiMove } from './ai.js';
import { createBoardRenderer, characterMarkup, hopPathFor } from './render.js';
import { createDice } from './dice.js';
import { createAudio } from './audio.js';

/* ------------------------------------------------------------------ */
/* Constants + tiny helpers                                            */
/* ------------------------------------------------------------------ */

const KEYS = Object.freeze({
  seats: 'ludo-royale:seats',
  save: 'ludo-royale:save',
  speed: 'ludo-royale:speed',
});

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, Math.max(0, ms)); });
const $ = (sel, root = document) => root.querySelector(sel);
const rand = (min, max) => min + Math.random() * (max - min);

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}
const escapeAttr = escapeHtml;

function storageGet(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* private mode / quota */ }
}
function storageRemove(key) {
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* DOM references                                                      */
/* ------------------------------------------------------------------ */

const els = {
  app: $('#app'),
  hud: $('#hud'),
  side: $('#side'),
  board: $('#board'),
  turnEyebrow: $('#turnEyebrow'),
  turnName: $('#turnName'),
  turnHint: $('#turnHint'),
  btnRoll: $('#btnRoll'),
  log: $('#log'),
  setup: $('#setup'),
  seatList: $('#seatList'),
  resumeCard: $('#resumeCard'),
  setupHint: $('#setupHint'),
  btnStart: $('#btnStart'),
  btnRulesSetup: $('#btnRulesSetup'),
  rules: $('#rules'),
  btnRules: $('#btnRules'),
  btnRulesClose: $('#btnRulesClose'),
  victory: $('#victory'),
  victoryCard: $('#victoryCard'),
  victoryPortrait: $('#victoryPortrait'),
  victoryRole: $('#victoryRole'),
  victoryName: $('#victoryName'),
  victorySub: $('#victorySub'),
  victoryStats: $('#victoryStats'),
  btnAgain: $('#btnAgain'),
  btnSetupAgain: $('#btnSetupAgain'),
  confetti: $('#confetti'),
  toast: $('#toast'),
  srLive: $('#srLive'),
  btnSpeed: $('#btnSpeed'),
  speedLabel: $('#speedLabel'),
  btnSound: $('#btnSound'),
  btnInstall: $('#btnInstall'),
  btnNew: $('#btnNew'),
};

/* ------------------------------------------------------------------ */
/* App state                                                           */
/* ------------------------------------------------------------------ */

const audio = createAudio();
let renderer;
let die;

const app = {
  session: 0,
  busy: false,
  speed: 1,
  game: null,
  events: [],
  seats: defaultSeats(),
  savedState: null,
  turnTimer: 0,
  toastTimer: 0,
  confettiTimer: 0,
  installPrompt: null,
  lastFocus: null,
};

/** Default setup: exactly two active players (one human, one computer). */
function defaultSeats() {
  return COLORS.map((color, i) => ({
    type: i === 0 ? 'human' : i === 1 ? 'ai' : 'off',
    name: DEFAULT_NAMES[color],
    champion: DEFAULT_CHAMPIONS[color],
  }));
}

function championIdOf(seat, color) {
  return seat && CHAMPION_BY_ID[seat.champion] ? seat.champion : DEFAULT_CHAMPIONS[color];
}

function championOf(color) {
  const index = COLORS.indexOf(color);
  const seat = app.seats[index];
  return CHAMPION_BY_ID[championIdOf(seat, color)];
}

/** Map of colour -> portrait art key for the current seats. */
function championArtMap() {
  const map = {};
  for (const color of COLORS) map[color] = championOf(color).art;
  return map;
}

function loadSeats() {
  try {
    const raw = JSON.parse(storageGet(KEYS.seats) || 'null');
    // Only version 2 saves are read: older saves kept four active seats, and
    // the setup must always open with two players until the user adds more.
    if (raw && raw.v === 2 && Array.isArray(raw.seats) && raw.seats.length === COLORS.length) {
      const seats = defaultSeats();
      raw.seats.forEach((entry, i) => {
        if (!entry || typeof entry !== 'object') return;
        if (['human', 'ai', 'off'].includes(entry.type)) seats[i].type = entry.type;
        if (typeof entry.name === 'string' && entry.name.trim()) seats[i].name = entry.name.trim().slice(0, 14);
        if (CHAMPION_BY_ID[entry.champion]) seats[i].champion = entry.champion;
      });
      // Repair duplicate champions from older/corrupt saves so every seat has
      // a unique champion.
      const used = new Set();
      for (let i = 0; i < seats.length; i += 1) {
        const seat = seats[i];
        let id = championIdOf(seat, COLORS[i]);
        if (used.has(id)) {
          const fallback = [DEFAULT_CHAMPIONS[COLORS[i]], ...CHAMPIONS.map((c) => c.id)]
            .find((candidate) => !used.has(candidate));
          if (fallback) {
            if (!seat.name || seat.name === CHAMPION_BY_ID[id].name) {
              seat.name = CHAMPION_BY_ID[fallback].name;
            }
            seat.champion = fallback;
            id = fallback;
          }
        }
        used.add(id);
      }
      if (seats.filter((s) => s.type !== 'off').length >= 2) return seats;
    }
  } catch { /* fall through to defaults */ }
  return defaultSeats();
}

function saveSeats() {
  storageSet(KEYS.seats, JSON.stringify({ v: 2, seats: app.seats }));
}

function loadSpeed() {
  return storageGet(KEYS.speed) === '1' ? 0.55 : 1;
}

function saveGame() {
  if (!app.game) return;
  try {
    storageSet(KEYS.save, JSON.stringify({
      version: GAME_STATE_VERSION,
      savedAt: Date.now(),
      state: app.game.snapshot(),
    }));
  } catch { /* storage unavailable: the game still plays */ }
}

function readSave() {
  try {
    const raw = JSON.parse(storageGet(KEYS.save) || 'null');
    if (!raw || typeof raw !== 'object' || !raw.state) return null;
    if (raw.state.version !== GAME_STATE_VERSION) return null;
    if (raw.state.phase === 'over' || raw.state.winner) return null;
    return raw;
  } catch { return null; }
}

function clearSave() {
  storageRemove(KEYS.save);
  app.savedState = null;
}

/* ------------------------------------------------------------------ */
/* Toast + announcements + log                                         */
/* ------------------------------------------------------------------ */

function toast(text, ms = 1500) {
  els.toast.textContent = text;
  els.toast.classList.add('show');
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

function hideToast() {
  clearTimeout(app.toastTimer);
  els.toast.classList.remove('show');
}

function announce(text) {
  els.srLive.textContent = '';
  // a tick later so repeated messages are re-announced
  setTimeout(() => { els.srLive.textContent = text; }, 30);
}

function logEvent(text, color = null) {
  app.events.unshift({ text, color });
  if (app.events.length > 4) app.events.length = 4;
  renderLog();
}

function renderLog() {
  els.log.innerHTML = app.events.slice(0, 3).map((ev) => {
    const dot = ev.color ? PLAYER_META[ev.color].main : '#f2c66d';
    return `<li style="--dot:${dot}"><i></i><span>${escapeHtml(ev.text)}</span></li>`;
  }).join('');
}

/* ------------------------------------------------------------------ */
/* HUD                                                                 */
/* ------------------------------------------------------------------ */

function buildHud() {
  els.hud.innerHTML = COLORS.map((color) => {
    const meta = PLAYER_META[color];
    const champ = championOf(color);
    return `<article class="pcard" data-color="${color}" aria-label="${meta.label}">
      <div class="pcard-avatar">${characterMarkup(champ.art, `hud-${color}`)}</div>
      <div class="pcard-info">
        <span class="pcard-name">${escapeHtml(champ.name)}</span>
        <span class="pcard-role"></span>
        <span class="pips" aria-hidden="true">${'<i class="pip-gem"></i>'.repeat(TOKENS_PER_PLAYER)}</span>
      </div>
    </article>`;
  }).join('');
}

function updateHud() {
  const state = app.game ? app.game.state : null;
  const activeColor = state && state.phase !== 'over' ? app.game.current.color : null;
  for (const color of COLORS) {
    const card = els.hud.querySelector(`.pcard[data-color="${color}"]`);
    if (!card) continue;
    const player = state ? state.players.find((p) => p.color === color) : null;
    const on = Boolean(player && player.active);
    card.classList.toggle('off', !on);
    card.classList.toggle('active', on && color === activeColor);
    const name = player ? player.name : championOf(color).name;
    const home = player ? player.tokens.filter((t) => t === HOME_POS).length : 0;
    const nameEl = card.querySelector('.pcard-name');
    if (nameEl.textContent !== name) nameEl.textContent = name;
    const role = !on ? 'Seat empty' : `${PLAYER_META[color].label} · ${player.type === 'human' ? 'Human' : 'Computer'}`;
    const roleEl = card.querySelector('.pcard-role');
    if (roleEl.textContent !== role) roleEl.textContent = role;
    card.querySelectorAll('.pip-gem').forEach((gem, i) => gem.classList.toggle('on', on && i < home));
    card.setAttribute('aria-label', `${name}: ${on ? `${home} of ${TOKENS_PER_PLAYER} pawns home` : 'seat empty'}${on && color === activeColor ? ', active turn' : ''}`);
  }
}

/* ------------------------------------------------------------------ */
/* Turn panel                                                          */
/* ------------------------------------------------------------------ */

function updateRollButton() {
  const state = app.game ? app.game.state : null;
  const can = Boolean(state && state.phase === 'roll' && app.game.current.type === 'human' && !app.busy);
  els.btnRoll.disabled = !can;
  els.btnRoll.classList.toggle('is-ready', can);
}

function updateUi() {
  updateHud();
  const state = app.game ? app.game.state : null;
  if (!state) { renderer.setActiveHome(null); updateRollButton(); return; }
  const over = state.phase === 'over';
  const player = app.game.current;
  const color = player ? player.color : 'red';
  const meta = PLAYER_META[color];

  // Highlight the active player's home (yard) on the board, not their name.
  renderer.setActiveHome(over ? null : color);

  els.side.dataset.color = color;
  els.turnName.textContent = player ? player.name : '—';
  els.turnEyebrow.textContent = over
    ? 'Game over'
    : `${meta.label} · ${player.type === 'human' ? 'Human turn' : 'Computer turn'}`;

  let hint;
  if (over) hint = 'The crown has been claimed';
  else if (state.phase === 'roll') {
    hint = player.type === 'human'
      ? 'Roll the die — or press Space'
      : `${championOf(color).name} is thinking…`;
  } else {
    hint = player.type === 'human'
      ? `Rolled ${state.dice} — choose a glowing pawn`
      : `Rolled ${state.dice} — choosing a move…`;
  }
  els.turnHint.textContent = hint;
  updateRollButton();
}

/* ------------------------------------------------------------------ */
/* Overlays                                                            */
/* ------------------------------------------------------------------ */

function showOverlay(el) { el.hidden = false; }
function hideOverlay(el) { el.hidden = true; }

function openRules() {
  app.lastFocus = document.activeElement;
  showOverlay(els.rules);
  els.btnRulesClose.focus({ preventScroll: true });
}
function closeRules() {
  hideOverlay(els.rules);
  if (app.lastFocus && typeof app.lastFocus.focus === 'function') {
    app.lastFocus.focus({ preventScroll: true });
  }
}

/* ------------------------------------------------------------------ */
/* Setup screen                                                        */
/* ------------------------------------------------------------------ */

function renderSetup() {
  els.seatList.innerHTML = COLORS.map((color, i) => {
    const meta = PLAYER_META[color];
    const seat = app.seats[i];
    const champ = CHAMPION_BY_ID[championIdOf(seat, color)];
    const options = CHAMPIONS.map((c) => `<option value="${c.id}"${c.id === champ.id ? ' selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
    return `<article class="seat-card" data-color="${color}" data-seat="${i}" data-type="${seat.type}">
      <div class="seat-avatar">${characterMarkup(champ.art, `setup-${color}`)}</div>
      <div class="seat-body">
        <div class="seat-top">
          <span class="seat-color"><i></i>${meta.label}</span>
          <select class="seat-champ" data-seat-champ="${i}" aria-label="${meta.label} champion" title="Choose champion">${options}</select>
        </div>
        <input class="seat-name" type="text" maxlength="14" value="${escapeAttr(seat.name)}" placeholder="${meta.character}"
          data-seat-name="${i}" aria-label="${meta.label} player name" autocomplete="off" autocapitalize="words" spellcheck="false">
        <div class="seg" role="group" aria-label="${meta.label} seat control">
          ${[['human', 'Human'], ['ai', 'Computer'], ['off', 'Off']].map(([value, text]) => (
    `<button type="button" class="seg-btn${seat.type === value ? ' is-on' : ''}" data-seat-type="${i}" data-value="${value}" aria-pressed="${seat.type === value}">${text}</button>`
  )).join('')}
        </div>
      </div>
    </article>`;
  }).join('');
  updateSetupState();
}

function updateSetupState() {
  const active = app.seats.filter((s) => s.type !== 'off').length;
  const humans = app.seats.filter((s) => s.type === 'human').length;
  els.btnStart.disabled = active < 2;
  const open = 4 - active;
  els.setupHint.textContent = active < 2
    ? 'Pick at least two seats to start'
    : `${active} of 4 seats active · ${humans} human${open > 0 ? ` · ${open} seat${open === 1 ? '' : 's'} open` : ''}`;
  els.setupHint.classList.toggle('is-warn', active < 2);
}

function refreshResumeCard() {
  const saved = readSave();
  app.savedState = null;
  if (!saved) {
    els.resumeCard.hidden = true;
    els.resumeCard.innerHTML = '';
    return;
  }
  let restored;
  try {
    restored = createGame({ savedState: saved.state });
  } catch {
    clearSave();
    els.resumeCard.hidden = true;
    els.resumeCard.innerHTML = '';
    return;
  }
  app.savedState = saved.state;
  const st = restored.state;
  const active = st.players.filter((p) => p.active);
  const home = active.reduce((n, p) => n + p.tokens.filter((t) => t === HOME_POS).length, 0);
  const names = active.map((p) => p.name).join(' · ');
  els.resumeCard.innerHTML = `<div class="resume-info">
      <span class="eyebrow">Saved game</span>
      <strong>Resume your match?</strong>
      <span class="resume-meta">${escapeHtml(names)} · ${home} home · ${st.moveCount} moves</span>
    </div>
    <div class="resume-actions">
      <button type="button" class="btn-ghost" data-resume="discard">Discard</button>
      <button type="button" class="btn-roll" data-resume="resume"><span class="btn-roll-main">Resume</span></button>
    </div>`;
  els.resumeCard.hidden = false;
}

function openSetup() {
  clearTimeout(app.turnTimer);
  app.session += 1; // invalidates in-flight async animations
  app.busy = false;
  hideToast();
  renderer.clearMovable();
  renderer.setActiveHome(null);
  els.app.dataset.screen = 'setup';
  renderSetup();
  refreshResumeCard();
  showOverlay(els.setup);
}

/* ------------------------------------------------------------------ */
/* Game lifecycle                                                      */
/* ------------------------------------------------------------------ */

function startFromSetup() {
  const active = app.seats.filter((s) => s.type !== 'off').length;
  if (active < 2) { toast('Pick at least two seats'); return; }
  let game;
  try {
    game = createGame({ players: app.seats.map((s) => ({ type: s.type, name: s.name })) });
  } catch {
    toast('Could not start — check the seats');
    return;
  }
  saveSeats();
  beginGame(game);
}

function beginGame(game, { resumed = false } = {}) {
  app.session += 1;
  clearTimeout(app.turnTimer);
  app.game = game;
  app.busy = false;
  app.events = [];
  clearTimeout(app.toastTimer);
  els.toast.classList.remove('show');
  hideOverlay(els.setup);
  hideOverlay(els.victory);
  hideOverlay(els.rules);
  els.confetti.innerHTML = '';
  els.app.dataset.screen = 'game';
  renderer.setWinner(null);
  renderer.clearMovable();
  renderer.setCharacters(championArtMap());
  buildHud();
  renderer.layout(game.state);

  logEvent(resumed ? 'Saved game restored' : `Game on — ${game.current.name} starts`, game.current.color);
  if (!resumed) logEvent('Roll a 6 to release a pawn', null);
  updateUi();
  if (resumed && game.state.phase === 'move' && game.current.type === 'human') {
    renderer.setMovable(
      game.current.color,
      new Set(game.state.legalMoves.map((m) => m.tokenIndex)),
      true,
    );
  }
  saveGame();
  announce(resumed ? 'Saved game resumed.' : `${game.current.name} starts.`);
  scheduleTurn();
}

function rematch() {
  if (!app.game) { openSetup(); return; }
  const seats = app.game.state.players.map((p) => ({
    type: p.type,
    name: p.name,
    champion: championIdOf(app.seats[COLORS.indexOf(p.color)], p.color),
  }));
  app.seats = seats;
  saveSeats();
  let game;
  try { game = createGame({ players: seats }); } catch { openSetup(); return; }
  beginGame(game);
}

/* ------------------------------------------------------------------ */
/* AI scheduling                                                       */
/* ------------------------------------------------------------------ */

function scheduleTurn() {
  clearTimeout(app.turnTimer);
  if (!app.game || app.busy) return;
  const state = app.game.state;
  if (state.phase === 'over') return;
  updateUi();
  const player = app.game.current;
  if (!player || player.type !== 'ai') return;

  const session = app.session;
  const phase = state.phase;
  const delay = rand(250, 450) * app.speed;
  app.turnTimer = setTimeout(() => {
    if (session !== app.session || !app.game || app.busy) return;
    if (app.game.state.phase !== phase || app.game.current.type !== 'ai') return;
    if (phase === 'roll') {
      doRoll();
    } else if (phase === 'move') {
      const choice = chooseAiMove(app.game.state, app.game.state.legalMoves, Math.random);
      if (choice) doMove(choice.tokenIndex);
    }
  }, delay);
}

/* ------------------------------------------------------------------ */
/* Rolling                                                             */
/* ------------------------------------------------------------------ */

async function doRoll() {
  if (!app.game || app.busy) return;
  const state = app.game.state;
  if (state.phase !== 'roll') return;

  const session = app.session;
  clearTimeout(app.turnTimer);
  app.busy = true;
  audio.unlock();
  hideToast();
  renderer.clearMovable();
  updateRollButton();

  const rolled = app.game.roll();
  const color = rolled.color;
  const label = PLAYER_META[color].label;
  const name = (state.players.find((p) => p.color === color) || { name: label }).name;

  audio.dice(app.speed);
  await die.roll({ value: rolled.roll, speed: app.speed });
  if (session !== app.session) return;

  if (rolled.forfeited) {
    audio.pass();
    toast(`Three sixes · ${label} forfeits`, 1600);
    announce(`${name} rolled three sixes. Turn forfeited.`);
    logEvent(`${name} rolled three 6s — turn forfeited`, color);
    updateHud();
    await wait(460 * app.speed);
    if (session !== app.session) return;
    app.busy = false;
    saveGame();
    updateUi();
    scheduleTurn();
    return;
  }

  if (rolled.passed) {
    audio.pass();
    toast(`No moves · ${label}`, 1600);
    announce(`No moves for ${name}.`);
    logEvent(`No moves · ${name} rolled ${rolled.roll}`, color);
    updateHud();
    await wait(620 * app.speed);
    if (session !== app.session) return;
    app.busy = false;
    saveGame();
    updateUi();
    scheduleTurn();
    return;
  }

  // At least one legal move: highlight and hand over to the mover.
  const human = app.game.current.type === 'human';
  renderer.setMovable(color, new Set(rolled.legalMoves.map((m) => m.tokenIndex)), human);
  if (!human) updateHud();
  app.busy = false;
  saveGame();
  updateUi();
  scheduleTurn();
}

/* ------------------------------------------------------------------ */
/* Moving                                                              */
/* ------------------------------------------------------------------ */

async function doMove(tokenIndex) {
  if (!app.game || app.busy) return;
  const state = app.game.state;
  if (state.phase !== 'move') return;
  const legal = state.legalMoves.find((m) => m.tokenIndex === tokenIndex);
  if (!legal) return;

  const session = app.session;
  clearTimeout(app.turnTimer);
  app.busy = true;
  audio.unlock();
  renderer.clearMovable();
  updateRollButton();

  const color = app.game.current.color;
  const name = app.game.current.name;
  const path = hopPathFor(color, legal);
  const speed = app.speed;
  const result = app.game.move(tokenIndex); // engine state advances now

  const captureMs = result.captured.length ? 300 * speed : 0;
  const homeMs = result.finished ? 240 * speed : 0;
  const stagger = 12 * speed;
  const budget = 850 * speed - captureMs - homeMs;
  const n = Math.max(1, path.length);
  const stepMs = Math.max(46, Math.min(130 * speed, (budget - (n - 1) * stagger) / n));

  // 1) Hop cell by cell (arc + landing squash on every step).
  for (let i = 0; i < path.length; i += 1) {
    const hop = renderer.hop(color, tokenIndex, path[i], stepMs);
    audio.hop(i, speed);
    await hop;
    if (session !== app.session) return;
    if (i < path.length - 1) await wait(stagger);
  }

  // 2) Captures: burst + zoom-out, then pop the victims back into their yards.
  if (result.captured.length) {
    audio.capture();
    const fxs = result.captured.map((cap, k) => {
      const pt = renderer.pointOf(cap.color, cap.tokenIndex);
      renderer.burst(pt.x, pt.y - 0.04, cap.color, 9, 0.85);
      renderer.burst(pt.x, pt.y - 0.04, color, 5 + k, 0.6);
      return renderer.captureFx(cap.color, cap.tokenIndex, captureMs);
    });
    await Promise.all(fxs);
    if (session !== app.session) return;
    result.captured.forEach((cap) => renderer.hideToken(cap.color, cap.tokenIndex));
    renderer.layout(app.game.state);
    await Promise.all(result.captured.map((cap, k) => (
      wait(k * 70 * speed).then(() => renderer.popIn(cap.color, cap.tokenIndex, 250 * speed))
    )));
    if (session !== app.session) return;
  }

  // 3) Reaching HOME: wedge flash, sparkles, chime, arrival pop.
  if (result.finished) {
    const slot = renderer.pointOf(color, tokenIndex);
    renderer.flashWedge(color, 480 * speed);
    renderer.burst(slot.x, slot.y - 0.05, color, 12, 0.8);
    audio.home(result.captured.length > 0);
    logEvent(result.captured.length
      ? `${name} captured & sent a pawn home`
      : `${name} sent a pawn home · extra roll`, color);
    updateHud();
    await renderer.popIn(color, tokenIndex, Math.max(90, homeMs));
    if (session !== app.session) return;
  }

  // 4) Settle stacks and update everything.
  renderer.layout(app.game.state);
  app.busy = false;

  if (result.won) {
    logEvent(`${name} brought the final pawn home`, color);
    updateUi();
    handleVictory(color);
    return;
  }

  if (!result.finished) {
    if (result.captured.length) {
      const victims = Array.from(new Set(result.captured.map((c) => PLAYER_META[c.color].label))).join(' & ');
      logEvent(`${name} captured ${victims}`, color);
    } else if (result.extraRoll) {
      logEvent(`${name} rolled a 6 · extra roll`, color);
    } else {
      logEvent(`${name} rolled ${result.roll} and moved`, color);
    }
  }

  saveGame();
  updateUi();
  scheduleTurn();
}

/* ------------------------------------------------------------------ */
/* Victory                                                             */
/* ------------------------------------------------------------------ */

function launchConfetti(color) {
  els.confetti.innerHTML = '';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const meta = PLAYER_META[color] || PLAYER_META.red;
  const palette = ['#f2c66d', '#fff1c2', '#ffffff', meta.main, meta.light, '#f2c66d'];
  const count = window.innerWidth < 600 ? 44 : 68;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const bit = document.createElement('i');
    if (i % 4 === 0) bit.className = 'round';
    bit.style.left = `${(Math.random() * 100).toFixed(2)}%`;
    bit.style.background = palette[i % palette.length];
    bit.style.setProperty('--dx', `${((Math.random() - 0.5) * 240).toFixed(0)}px`);
    bit.style.setProperty('--rot', `${((Math.random() - 0.5) * 1300).toFixed(0)}deg`);
    bit.style.setProperty('--dur', `${(2.3 + Math.random() * 1.9).toFixed(2)}s`);
    bit.style.setProperty('--delay', `${(Math.random() * 0.8).toFixed(2)}s`);
    frag.appendChild(bit);
  }
  els.confetti.appendChild(frag);
  clearTimeout(app.confettiTimer);
  app.confettiTimer = setTimeout(() => { els.confetti.innerHTML = ''; }, 5400);
}

function handleVictory(color) {
  const state = app.game.state;
  const player = state.players.find((p) => p.color === color);
  const meta = PLAYER_META[color];
  const session = app.session;
  renderer.clearMovable();
  renderer.setWinner(color);
  clearSave();
  audio.victory();
  announce(`${player.name} wins the game!`);
  updateUi();

  els.victoryCard.dataset.color = color;
  els.victoryPortrait.innerHTML = characterMarkup(championOf(color).art, `win-${color}`);
  els.victoryRole.textContent = championOf(color).name;
  els.victoryName.textContent = player.name;
  els.victorySub.textContent = `${meta.label} claims the crown`;
  els.victoryStats.innerHTML = [
    ['Moves', player.moves],
    ['Captures', player.captures],
    ['Rolls', state.rollCount],
  ].map(([label, value]) => `<div class="stat"><dt>${label}</dt><dd>${value}</dd></div>`).join('');

  setTimeout(() => {
    if (session !== app.session || !app.game || app.game.state.phase !== 'over') return;
    showOverlay(els.victory);
    launchConfetti(color);
    els.btnAgain.focus({ preventScroll: true });
  }, 360 * app.speed + 20);
}

/* ------------------------------------------------------------------ */
/* Settings: speed, sound, install                                     */
/* ------------------------------------------------------------------ */

function applySpeedUi() {
  const fast = app.speed < 1;
  document.documentElement.style.setProperty('--speed', String(app.speed));
  els.btnSpeed.classList.toggle('is-fast', fast);
  els.speedLabel.textContent = fast ? 'Fast' : 'Normal';
  els.btnSpeed.setAttribute('aria-label', `Game speed: ${fast ? 'Fast' : 'Normal'}. Click to toggle.`);
  els.btnSpeed.title = fast ? 'Fast mode (0.55× timings) — click for Normal' : 'Normal speed — click for Fast';
}

function toggleSpeed() {
  app.speed = app.speed < 1 ? 1 : 0.55;
  storageSet(KEYS.speed, app.speed < 1 ? '1' : '0');
  applySpeedUi();
  audio.click();
  toast(app.speed < 1 ? 'Fast mode · quicker moves' : 'Normal speed', 1100);
}

function applySoundUi() {
  els.btnSound.setAttribute('aria-pressed', String(!audio.muted));
  els.btnSound.title = audio.muted ? 'Sound off — click to unmute' : 'Sound on — click to mute';
}

function toggleSound() {
  audio.unlock();
  audio.setMuted(!audio.muted);
  applySoundUi();
  if (!audio.muted) audio.click();
  toast(audio.muted ? 'Sound off' : 'Sound on', 1000);
}

/* ------------------------------------------------------------------ */
/* Input wiring                                                        */
/* ------------------------------------------------------------------ */

function bindEvents() {
  // Setup: seat type buttons + editable names
  els.seatList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-seat-type]');
    if (!btn) return;
    const index = Number(btn.dataset.seatType);
    const value = btn.dataset.value;
    const seat = app.seats[index];
    if (!seat || !['human', 'ai', 'off'].includes(value)) return;
    seat.type = value;
    if (!seat.name.trim()) seat.name = DEFAULT_NAMES[COLORS[index]];
    const card = btn.closest('.seat-card');
    card.dataset.type = value;
    card.querySelectorAll('.seg-btn').forEach((b) => {
      const on = b.dataset.value === value;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    audio.unlock();
    audio.click();
    saveSeats();
    updateSetupState();
  });

  els.seatList.addEventListener('input', (e) => {
    const input = e.target.closest('[data-seat-name]');
    if (!input) return;
    const index = Number(input.dataset.seatName);
    app.seats[index].name = input.value.slice(0, 14);
    saveSeats();
  });

  // Champion picker: swap with another seat when the same champion is chosen.
  els.seatList.addEventListener('change', (e) => {
    const select = e.target.closest('[data-seat-champ]');
    if (!select || !CHAMPION_BY_ID[select.value]) return;
    const index = Number(select.dataset.seatChamp);
    const color = COLORS[index];
    const seat = app.seats[index];
    if (!seat) return;
    const prev = CHAMPION_BY_ID[championIdOf(seat, color)];
    const next = CHAMPION_BY_ID[select.value];
    if (prev.id === next.id) return;
    // Swap with any other seat holding the chosen champion (even an inactive
    // one) so activating that seat later can never duplicate a champion.
    for (let j = 0; j < app.seats.length; j += 1) {
      const other = app.seats[j];
      if (j !== index && championIdOf(other, COLORS[j]) === next.id) {
        other.champion = prev.id;
        if (!other.name || other.name === next.name) other.name = prev.name;
      }
    }
    seat.champion = next.id;
    if (!seat.name || seat.name === prev.name) seat.name = next.name;
    audio.unlock();
    audio.click();
    saveSeats();
    renderSetup();
  });

  els.btnStart.addEventListener('click', () => {
    audio.unlock();
    audio.click();
    startFromSetup();
  });

  els.resumeCard.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-resume]');
    if (!btn) return;
    audio.unlock();
    audio.click();
    if (btn.dataset.resume === 'discard') {
      clearSave();
      refreshResumeCard();
      toast('Saved game discarded', 1200);
      return;
    }
    if (!app.savedState) { refreshResumeCard(); return; }
    let game;
    try { game = createGame({ savedState: app.savedState }); } catch { clearSave(); refreshResumeCard(); toast('Saved game could not be restored'); return; }
    audio.unlock();
    beginGame(game, { resumed: true });
  });

  els.btnRoll.addEventListener('click', () => {
    if (els.btnRoll.disabled) return;
    doRoll();
  });

  // Token clicks (event delegation on the board)
  els.board.addEventListener('click', (e) => {
    const token = e.target.closest('.token');
    if (!token || !app.game || app.busy) return;
    const state = app.game.state;
    if (state.phase !== 'move' || app.game.current.type !== 'human') return;
    if (token.dataset.color !== app.game.current.color) return;
    const index = Number(token.dataset.index);
    if (!state.legalMoves.some((m) => m.tokenIndex === index)) return;
    doMove(index);
  });

  els.btnRules.addEventListener('click', () => { audio.unlock(); audio.click(); openRules(); });
  els.btnRulesSetup.addEventListener('click', () => { audio.unlock(); audio.click(); openRules(); });
  els.btnRulesClose.addEventListener('click', () => { audio.click(); closeRules(); });
  els.rules.addEventListener('click', (e) => { if (e.target === els.rules) closeRules(); });

  els.btnNew.addEventListener('click', () => { audio.unlock(); audio.click(); openSetup(); });
  els.btnSpeed.addEventListener('click', () => { audio.unlock(); toggleSpeed(); });
  els.btnSound.addEventListener('click', () => toggleSound());

  els.btnAgain.addEventListener('click', () => { audio.unlock(); audio.click(); rematch(); });
  els.btnSetupAgain.addEventListener('click', () => { audio.unlock(); audio.click(); openSetup(); });

  // PWA install button
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    app.installPrompt = e;
    els.btnInstall.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    app.installPrompt = null;
    els.btnInstall.hidden = true;
    toast('Ludo Royale installed', 1500);
  });
  els.btnInstall.addEventListener('click', async () => {
    const prompt = app.installPrompt;
    if (!prompt) return;
    app.installPrompt = null;
    els.btnInstall.hidden = true;
    try {
      prompt.prompt();
      await prompt.userChoice;
    } catch { /* dismissed */ }
  });

  // Unlock WebAudio on the very first gesture
  const unlock = () => { audio.unlock(); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.rules.hidden) { e.preventDefault(); closeRules(); }
      return;
    }
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!els.rules.hidden || !els.setup.hidden || !els.victory.hidden) return;
    if (!app.game) return;

    const isRollKey = e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter';
    if (isRollKey) {
      const focused = document.activeElement;
      if (focused && focused !== document.body && ['BUTTON', 'A', 'INPUT'].includes(focused.tagName)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (!els.btnRoll.disabled) doRoll();
      return;
    }
    if (e.key >= '1' && e.key <= '4' && !e.repeat) {
      const index = Number(e.key) - 1;
      const state = app.game.state;
      if (app.busy || state.phase !== 'move' || app.game.current.type !== 'human') return;
      if (state.legalMoves.some((m) => m.tokenIndex === index)) {
        e.preventDefault();
        doMove(index);
      }
    }
  });

  // Pause AI timers when the tab is hidden; resume scheduling when it returns.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(app.turnTimer);
    } else if (app.game && els.app.dataset.screen === 'game' && !app.busy) {
      const player = app.game.current;
      if (player && player.type === 'ai') scheduleTurn();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Init                                                                */
/* ------------------------------------------------------------------ */

function initialBoardState() {
  return {
    players: COLORS.map((color) => ({
      color,
      name: DEFAULT_NAMES[color],
      active: true,
      tokens: Array(TOKENS_PER_PLAYER).fill(-1),
    })),
  };
}

function init() {
  app.speed = loadSpeed();
  app.seats = loadSeats();

  renderer = createBoardRenderer(els.board);
  die = createDice($('#dice'));
  buildHud();
  renderer.layout(initialBoardState());

  // Render every global portrait once so the HUD / setup art is cached early.
  renderSetup();
  refreshResumeCard();
  applySpeedUi();
  applySoundUi();
  renderLog();
  updateHud();
  updateRollButton();
  bindEvents();

  // Small test/automation hook (used by the headless smoke test).
  window.__ludo = {
    get game() { return app.game; },
    get busy() { return app.busy; },
    get speed() { return app.speed; },
    get screen() { return els.app.dataset.screen; },
    get seats() { return app.seats; },
    start: startFromSetup,
    roll: doRoll,
    move: doMove,
    openSetup,
    renderer,
  };
}

init();
