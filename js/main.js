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
  theme: 'ludo-royale:theme',
});

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, Math.max(0, ms)); });
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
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
  board: $('#board'),
  boardFx: $('#boardFx'),
  boardFrame: $('.board-frame'),
  boardDice: $('#boardDice'),
  themeColorMeta: $('meta[name="theme-color"]'),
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
  themeBtns: $$('[data-theme-toggle]'),
  btnSpeed: $('#btnSpeed'),
  speedLabel: $('#speedLabel'),
  btnSound: $('#btnSound'),
  btnInstall: $('#btnInstall'),
  btnNew: $('#btnNew'),
  btnUpdate: $('#btnUpdate'),
};

/* ------------------------------------------------------------------ */
/* App state                                                           */
/* ------------------------------------------------------------------ */

const audio = createAudio();
let renderer;
let dice = {};

function dieFor(color) {
  return dice[color] || Object.values(dice)[0] || { roll: async ({ value }) => { await wait(200); }, show() {} };
}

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
  seatSaveTimer: 0,
};

/** Cached HUD/board-dice element refs per colour, rebuilt by buildHud(). */
const hudRefs = {};

/** Default setup: exactly two active players (human vs computer) seated opposite. */
function defaultSeats() {
  return COLORS.map((color) => ({
    type: color === 'red' ? 'human' : color === 'yellow' ? 'ai' : 'off',
    name: DEFAULT_NAMES[color],
    champion: DEFAULT_CHAMPIONS[color],
  }));
}

/**
 * With exactly two active seats they must be opposite: red plays yellow and
 * green plays blue. If seats end up adjacent, mirror the second active seat
 * across the board (keeping its human/computer type and name).
 */
const OPPOSITE = Object.freeze({ red: 'yellow', yellow: 'red', green: 'blue', blue: 'green' });

function oppositeIndexOf(index) {
  return COLORS.indexOf(OPPOSITE[COLORS[index]]);
}

/** Find an index of an inactive seat that is opposite the given index, if any. */
function findOppositeInactive(index) {
  const opp = oppositeIndexOf(index);
  if (opp >= 0 && app.seats[opp].type === 'off') return opp;
  return -1;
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

/** Map of colour -> portrait art key for every champion (pre-caches images). */
function allChampionArt() {
  return CHAMPIONS.map((c) => c.art);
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
      const activeLoaded = seats.map((s, i) => (s.type !== 'off' ? i : -1)).filter((i) => i >= 0);
      if (activeLoaded.length === 2) {
        const [a, b] = activeLoaded;
        if (oppositeIndexOf(a) !== b) {
          const target = oppositeIndexOf(a);
          const from = seats[b];
          const moverChampion = CHAMPION_BY_ID[from.champion] ? from.champion : DEFAULT_CHAMPIONS[COLORS[b]];
          seats[target] = { type: from.type, name: from.name, champion: moverChampion };
          const used = new Set([a, target].map((i) => (CHAMPION_BY_ID[seats[i].champion] ? seats[i].champion : DEFAULT_CHAMPIONS[COLORS[i]])));
          const freeChampion = [DEFAULT_CHAMPIONS[COLORS[b]], ...CHAMPIONS.map((c) => c.id)].find((id) => !used.has(id));
          seats[b] = { type: 'off', name: DEFAULT_NAMES[COLORS[b]], champion: freeChampion || DEFAULT_CHAMPIONS[COLORS[b]] };
        }
      }
      if (activeLoaded.length >= 2) return seats;
    }
  } catch { /* fall through to defaults */ }
  return defaultSeats();
}

function writeSeats() {
  storageSet(KEYS.seats, JSON.stringify({ v: 2, seats: app.seats }));
}

function saveSeats() {
  if (app.seatSaveTimer) {
    clearTimeout(app.seatSaveTimer);
    app.seatSaveTimer = 0;
  }
  writeSeats();
}

/** Debounced seat save for typing: coalesces keystrokes into one write. */
function scheduleSaveSeats() {
  clearTimeout(app.seatSaveTimer);
  app.seatSaveTimer = setTimeout(() => {
    app.seatSaveTimer = 0;
    writeSeats();
  }, 180);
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
      state: app.game.state,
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

// In-game commentary is switched off: toasts only surface setup/save/install
// feedback, never turn-by-turn narration.
const COMMENTARY = false;

function toast(text, ms = 1500) {
  if (!COMMENTARY) return;
  els.toast.textContent = text;
  els.toast.classList.add('show');
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

function notify(text, ms = 1500) {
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

function logEvent() {
  // Turn commentary disabled.
}

function renderLog() {}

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
  // Each player's die rests on the board corner next to their home yard.
  els.boardDice.innerHTML = COLORS.map((color) => {
    const meta = PLAYER_META[color];
    return `<button class="board-die" type="button" data-roll="${color}" data-color="${color}" aria-label="Roll die for ${meta.label}" title="Roll die">
      <span class="pcard-die" data-die="${color}" role="img" aria-label="Die showing 6"></span>
      <span class="board-die-label">${meta.label}</span>
    </button>`;
  }).join('');
  dice = {};
  for (const color of COLORS) {
    const host = els.boardDice.querySelector(`.pcard-die[data-die="${color}"]`);
    if (host) dice[color] = createDice(host);
    const card = els.hud.querySelector(`.pcard[data-color="${color}"]`);
    hudRefs[color] = {
      card,
      nameEl: card ? card.querySelector('.pcard-name') : null,
      roleEl: card ? card.querySelector('.pcard-role') : null,
      pipGems: card ? $$('.pip-gem', card) : [],
      dieBtn: els.boardDice.querySelector(`.board-die[data-roll="${color}"]`),
    };
  }
}

function updateHud() {
  const state = app.game ? app.game.state : null;
  const activeColor = state && state.phase !== 'over' ? app.game.current.color : null;
  for (const color of COLORS) {
    const ref = hudRefs[color];
    const card = ref ? ref.card : null;
    if (!card) continue;
    const player = state ? state.players.find((p) => p.color === color) : null;
    const on = Boolean(player && player.active);
    card.classList.toggle('off', !on);
    card.classList.toggle('active', on && color === activeColor);
    const name = player ? player.name : championOf(color).name;
    const home = player ? player.tokens.filter((t) => t === HOME_POS).length : 0;
    if (ref.nameEl && ref.nameEl.textContent !== name) ref.nameEl.textContent = name;
    const role = !on ? 'Seat empty' : `${PLAYER_META[color].label} · ${player.type === 'human' ? 'Human' : 'Computer'}`;
    if (ref.roleEl && ref.roleEl.textContent !== role) ref.roleEl.textContent = role;
    ref.pipGems.forEach((gem, i) => gem.classList.toggle('on', on && i < home));
    const ariaLabel = `${name}: ${on ? `${home} of ${TOKENS_PER_PLAYER} pawns home` : 'seat empty'}${on && color === activeColor ? ', active turn' : ''}`;
    if (card.getAttribute('aria-label') !== ariaLabel) card.setAttribute('aria-label', ariaLabel);
    const btn = ref.dieBtn;
    if (!btn) continue;
    const isTurn = Boolean(player && player.active && color === activeColor);
    // Only the player whose turn it is shows a die.
    btn.hidden = !isTurn;
    btn.classList.toggle('is-turn', isTurn);
  }
}

function typeHuman(color) {
  if (!app.game) return false;
  const player = app.game.state.players.find((p) => p.color === color);
  return Boolean(player && player.type === 'human');
}

/* ------------------------------------------------------------------ */
/* Turn panel                                                          */
/* ------------------------------------------------------------------ */

function updateRollButton() {
  const state = app.game ? app.game.state : null;
  const activeColor = state && state.phase !== 'over' ? app.game.current.color : null;
  for (const color of COLORS) {
    const btn = hudRefs[color] ? hudRefs[color].dieBtn : null;
    if (!btn) continue;
    const player = state ? state.players.find((p) => p.color === color) : null;
    const on = Boolean(player && player.active);
    const can = Boolean(on && color === activeColor && state.phase === 'roll' && player.type === 'human' && !app.busy);
    btn.disabled = !can;
    btn.classList.toggle('is-ready', can);
    btn.classList.toggle('is-turn', Boolean(on && color === activeColor));
  }
}

function updateUi() {
  updateHud();
  const state = app.game ? app.game.state : null;
  if (!state) { renderer.setActiveHome(null); updateRollButton(); return; }
  const over = state.phase === 'over';
  const player = app.game.current;
  const color = player ? player.color : 'red';

  // Highlight the active player's card and yard (home) on the board.
  renderer.setActiveHome(over ? null : color);

  updateRollButton();
}

/* ------------------------------------------------------------------ */
/* Capture popup                                                       */
/* ------------------------------------------------------------------ */

function showKillPopup(x, y, color, victimColors) {
  if (!els.boardFx) return;
  const victimLabel = Array.from(new Set(victimColors))
    .map((c) => (PLAYER_META[c] ? PLAYER_META[c].label : c))
    .join(' & ');
  const pop = document.createElement('div');
  pop.className = 'kill-pop';
  const pm = PLAYER_META[color] || PLAYER_META.red;
  pop.style.setProperty('--c', pm.main);
  pop.style.setProperty('--cp', pm.pale);
  pop.style.setProperty('--cg', pm.glow);
  pop.style.left = `${(x / 15) * 100}%`;
  pop.style.top = `${(y / 15) * 100}%`;
  pop.innerHTML = `<span class="kill-pop-ring" aria-hidden="true"></span>
    <span class="kill-pop-card">
      <span class="kill-pop-text">Captured!</span>
      <span class="kill-pop-sub">${escapeHtml(victimLabel)} knocked out</span>
    </span>`;
  els.boardFx.appendChild(pop);
  const ttl = Math.max(650, 1150 * app.speed);
  setTimeout(() => pop.remove(), ttl + 150);
  if (els.boardFrame) {
    els.boardFrame.classList.remove('is-hit');
    void els.boardFrame.offsetWidth;
    els.boardFrame.classList.add('is-hit');
    setTimeout(() => els.boardFrame.classList.remove('is-hit'), 440);
  }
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

/** Seat list passed to the engine: every seat with its champion preserved. */
function enginePlayers() {
  return app.seats.map((s) => ({ type: s.type, name: s.name, champion: s.champion }));
}

function activeSeatIndices(seats = app.seats) {
  return seats.map((s, i) => (s.type !== 'off' ? i : -1)).filter((i) => i >= 0);
}

/**
 * Ludo rule: when exactly two players sit down they must be opposite
 * (red ↔ yellow, green ↔ blue). Moves the latest active seat to its opposite
 * seat, swapping out whatever was there, and returns true if anything moved.
 */
function ensureOppositeSeats(latestIndex = -1) {
  const active = activeSeatIndices();
  if (active.length !== 2) return false;
  const [a, b] = active;
  if (oppositeIndexOf(a) === b) return false;
  const mover = latestIndex === a || latestIndex === b ? latestIndex : b;
  const other = mover === a ? b : a;
  const target = oppositeIndexOf(other);
  const from = app.seats[mover];
  const moverChampion = championIdOf(from, COLORS[mover]);
  // The mover keeps their own type, name and champion; the seat they vacated
  // is freed (with a champion nobody else is using).
  app.seats[target] = { type: from.type, name: from.name, champion: moverChampion };
  const used = new Set(activeSeatIndices().map((i) => championIdOf(app.seats[i], COLORS[i])));
  const freeChampion = [DEFAULT_CHAMPIONS[COLORS[mover]], ...CHAMPIONS.map((c) => c.id)]
    .find((id) => !used.has(id));
  app.seats[mover] = {
    type: 'off',
    name: DEFAULT_NAMES[COLORS[mover]],
    champion: freeChampion || DEFAULT_CHAMPIONS[COLORS[mover]],
  };
  return true;
}

function startFromSetup() {
  const active = activeSeatIndices();
  if (active.length < 2) { notify('Pick at least two seats'); return; }
  ensureOppositeSeats(active[active.length - 1]);
  let game;
  try {
    game = createGame({ players: enginePlayers() });
  } catch {
    notify('Could not start — check the seats');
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
  // Keep the setup seats in sync with the engine state (covers resumed games
  // where champion choices live on the saved players).
  app.seats = COLORS.map((color, i) => {
    const player = game.state.players.find((p) => p.color === color);
    const prev = app.seats[i] || {};
    if (!player) return { type: 'off', name: DEFAULT_NAMES[color], champion: DEFAULT_CHAMPIONS[color] };
    const champ = player.champion && CHAMPION_BY_ID[player.champion]
      ? player.champion
      : championIdOf(prev, color);
    return {
      type: player.active ? player.type : 'off',
      name: player.name || DEFAULT_NAMES[color],
      champion: champ,
    };
  });
  saveSeats();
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
    champion: p.champion || championIdOf(app.seats[COLORS.indexOf(p.color)], p.color),
  }));
  app.seats = seats;
  saveSeats();
  let game;
  try { game = createGame({ players: enginePlayers() }); } catch { openSetup(); return; }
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
  await dieFor(color).roll({ value: rolled.roll, speed: app.speed });
  if (session !== app.session) return;

  if (rolled.forfeited) {
    audio.pass();
    announce(`${name} rolled three sixes. Turn forfeited.`);
    logEvent(`${name} rolled three 6s — turn forfeited`, color);
    updateHud();
    await wait(460 * app.speed);
    if (session !== app.session) return;
    app.busy = false;
    saveGame();
    scheduleTurn();
    return;
  }

  if (rolled.passed) {
    audio.pass();
    announce(`No moves for ${name}.`);
    logEvent(`No moves · ${name} rolled ${rolled.roll}`, color);
    updateHud();
    await wait(620 * app.speed);
    if (session !== app.session) return;
    app.busy = false;
    saveGame();
    scheduleTurn();
    return;
  }

  // At least one legal move: highlight and hand over to the mover.
  const human = app.game.current.type === 'human';
  renderer.setMovable(color, new Set(rolled.legalMoves.map((m) => m.tokenIndex)), human);
  if (!human) updateHud();
  app.busy = false;
  saveGame();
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

  // 2) Captures: burst + popup + zoom-out, then pop the victims back into their yards.
  if (result.captured.length) {
    audio.capture();
    const landing = renderer.pointOf(color, tokenIndex);
    showKillPopup(landing.x, landing.y, color, result.captured.map((cap) => cap.color));
    const fxs = result.captured.map((cap, k) => {
      const pt = renderer.pointOf(cap.color, cap.tokenIndex);
      renderer.burst(pt.x, pt.y - 0.04, cap.color, 12, 0.95);
      renderer.burst(pt.x, pt.y - 0.04, color, 6 + k, 0.7);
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
}

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

function currentTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function applyThemeUi() {
  const light = currentTheme() === 'light';
  const label = light ? 'Switch to dark mode' : 'Switch to light mode';
  for (const btn of els.themeBtns) {
    btn.setAttribute('aria-label', label);
    btn.title = light ? 'Dark mode' : 'Light mode';
  }
  if (els.themeColorMeta) els.themeColorMeta.setAttribute('content', light ? '#f4ead6' : '#0a0d1a');
}

function setTheme(theme, { persist = true } = {}) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  if (persist) storageSet(KEYS.theme, next);
  if (renderer) renderer.setTheme(next);
  applyThemeUi();
}

function toggleTheme() {
  setTheme(currentTheme() === 'light' ? 'dark' : 'light');
}

/* ------------------------------------------------------------------ */
/* Service worker + app updates                                        */
/* ------------------------------------------------------------------ */

let swRegistration = null;
let updateRequested = false;
let updateReloadTimer = 0;

function showUpdateButton() {
  if (!els.btnUpdate || !els.btnUpdate.hidden) return;
  els.btnUpdate.hidden = false;
  announce('Update available. Select the update button to refresh the app.');
}

function requestAppUpdate() {
  if (updateRequested) return;
  updateRequested = true;
  audio.unlock();
  audio.click();
  if (els.btnUpdate) {
    els.btnUpdate.disabled = true;
    els.btnUpdate.classList.add('is-updating');
    const label = els.btnUpdate.querySelector('span');
    if (label) label.textContent = 'Updating…';
  }

  const reg = swRegistration;
  const reload = () => {
    clearTimeout(updateReloadTimer);
    window.location.reload();
  };
  if (!reg) { reload(); return; }

  if (reg.waiting) {
    try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch { reload(); }
    // Fallback if the worker message is missed.
    updateReloadTimer = setTimeout(reload, 2500);
    return;
  }
  if (reg.installing) {
    const worker = reg.installing;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') {
        try { worker.postMessage({ type: 'SKIP_WAITING' }); } catch { reload(); }
      } else if (worker.state === 'activated') {
        reload();
      }
    });
    updateReloadTimer = setTimeout(reload, 4000);
    return;
  }
  // The updated worker already controls the page — a plain reload is enough.
  reload();
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !els.btnUpdate) return;
  const secure = location.protocol === 'https:'
    || location.hostname === 'localhost'
    || location.hostname === '127.0.0.1'
    || location.hostname === '[::1]';
  if (!secure) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) {
      clearTimeout(updateReloadTimer);
      window.location.reload();
      return;
    }
    if (hadController) showUpdateButton();
  });

  const watchWorker = (worker) => {
    if (!worker) return;
    const check = () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateButton();
    };
    check();
    worker.addEventListener('statechange', check);
  };

  const checkForUpdate = (reg) => {
    if (!reg) return;
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateButton();
    reg.update().catch(() => { /* offline / rate-limited */ });
  };

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      swRegistration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) showUpdateButton();
      watchWorker(reg.installing);
      watchWorker(reg.waiting);
      reg.addEventListener('updatefound', () => watchWorker(reg.installing));
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkForUpdate(reg);
      });
      window.addEventListener('online', () => checkForUpdate(reg));
      setInterval(() => { if (!document.hidden) checkForUpdate(reg); }, 30 * 60 * 1000);
    } catch { /* offline support is optional */ }
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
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
    audio.unlock();
    audio.click();
    const moved = ensureOppositeSeats(value !== 'off' ? index : -1);
    saveSeats();
    if (moved) renderSetup();
    else {
      const card = btn.closest('.seat-card');
      card.dataset.type = value;
      card.querySelectorAll('.seg-btn').forEach((b) => {
        const on = b.dataset.value === value;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      updateSetupState();
    }
  });

  els.seatList.addEventListener('input', (e) => {
    const input = e.target.closest('[data-seat-name]');
    if (!input) return;
    const index = Number(input.dataset.seatName);
    app.seats[index].name = input.value.slice(0, 14);
    scheduleSaveSeats();
  });

  // Flush the debounced save when the name input commits (change) or loses
  // focus, so the final typed value is always persisted.
  const flushSeatName = (e) => {
    const input = e.target.closest('[data-seat-name]');
    if (!input) return;
    const index = Number(input.dataset.seatName);
    if (app.seats[index]) app.seats[index].name = input.value.slice(0, 14);
    saveSeats();
  };
  els.seatList.addEventListener('change', flushSeatName);
  els.seatList.addEventListener('focusout', flushSeatName);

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
      notify('Saved game discarded', 1200);
      return;
    }
    if (!app.savedState) { refreshResumeCard(); return; }
    let game;
    try { game = createGame({ savedState: app.savedState }); } catch { clearSave(); refreshResumeCard(); notify('Saved game could not be restored'); return; }
    audio.unlock();
    beginGame(game, { resumed: true });
  });

  // Per-player dice: each die rests on its player's board corner and is the
  // roll control for that player.
  els.boardDice.addEventListener('click', (e) => {
    const btn = e.target.closest('.board-die');
    if (!btn || btn.disabled) return;
    if (!app.game || app.game.current.color !== btn.dataset.roll) return;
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
  if (els.btnUpdate) els.btnUpdate.addEventListener('click', requestAppUpdate);
  for (const btn of els.themeBtns) {
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.click();
      toggleTheme();
    });
  }
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onSchemeChange = (e) => {
      // Follow system changes only while the user has not chosen a theme.
      if (!storageGet(KEYS.theme)) setTheme(e.matches ? 'light' : 'dark', { persist: false });
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onSchemeChange);
  }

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
    notify('Ludo Royale installed', 1500);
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
      if (focused && focused !== document.body && focused.tagName === 'A') return;
      e.preventDefault();
      if (e.repeat) return;
      const state = app.game.state;
      if (!app.busy && state.phase === 'roll' && app.game.current.type === 'human') doRoll();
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
      // scheduleTurn() refreshes the UI, then schedules the AI if it is their turn.
      scheduleTurn();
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

  const theme = currentTheme();
  renderer = createBoardRenderer(els.board, theme);
  buildHud();
  renderer.layout(initialBoardState());
  applyThemeUi();

  // Render every global portrait once so the HUD / setup art is cached early.
  renderSetup();
  refreshResumeCard();
  applySpeedUi();
  applySoundUi();
  renderLog();
  updateHud();
  updateRollButton();
  bindEvents();
  setupServiceWorker();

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
