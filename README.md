# Ludo Royale

A rich, fast, offline-capable Ludo board game for one to four players — built as a zero-dependency static site with plain HTML, CSS and vanilla ES modules.

![Ludo Royale icon](./icons/icon-192.png)

## Highlights

- **Sculpted collectible presentation**: the board sits in a dark charcoal stone-and-antique-bronze frame with a cast rim and corner rivets, matching the moody studio look of the champion portraits. Inside, jewel-tone track tiles, gold star medallions for the eight safe ring cells, colour-matched home-gate medallions, four glossy home wedges around a crowned crest and engraved yard medallions complete the set.
- **23 collectible champions**: photorealistic figurine-bust portraits across DC (Superman, Batman, Wonder Woman, The Flash, Aquaman), Marvel (Iron Man, Spider-Man, Thor, Hulk, Captain America), X-Men (Wolverine, Cyclops, Storm), Naruto (Naruto, Sasuke, Kakashi), Dragon Ball (Goku, Vegeta), Ben 10 (Ben Tennyson) and the original four Ludo Royale champions (Ember Knight, Jade Ranger, Solar Djinn, Frost Queen). The chosen portrait appears in the yard medallion, HUD, setup screen and victory screen.
- **Tactile pieces**: glossy pawns with gold collars, idle bob, pulsing move halos, arc hops with landing squash, capture bursts and a home-arrival pop.
- **A die beside every player**: each active player's tactile beveled die rests on the board corner next to their home yard — tap your corner die (or press Space) to roll. The roll is a hand throw: the die launches across the corner, tumbles with decelerating spin, takes two diminishing bounces and settles face-up with a glow burst.
- **Complete standard Ludo rules** in a pure, DOM-free engine (`js/engine.js`) that runs unchanged in Node.
- **Modes**: 1–4 seats, each Human / Computer / Off (minimum two active seats). With exactly two players the seats always snap to opposite corners (Red ↔ Yellow, Green ↔ Blue). Play solo against the AI, pass-and-play, or mix both.
- **Quality of life**: turn banner, rules modal, autosave + resume, Normal/Fast speed toggle (0.55× timings), keyboard shortcuts, WebAudio-synthesized sound (no audio files) with a persisted mute toggle, and a "Play again" victory flow with confetti. Turn-by-turn commentary is intentionally switched off.
- **Installable PWA**: web manifest, maskable icon, and a service worker that precaches the entire shell so the game is fully playable offline after the first load.
- **No network requests at runtime**: no CDN fonts, images or scripts. Everything is bundled locally.

## Running locally

No build step and no dependencies. Any static file server works:

```bash
cd ludo-royale
python3 -m http.server 8765
# open http://localhost:8765/
```

A secure context (`https://` or `localhost`) is required for the service worker; on plain `http://` the game still runs, just without offline caching.

### Deploying to GitHub Pages (project sub-path)

Push the repository contents to a Pages-enabled branch. All asset URLs, the manifest `start_url`/`scope`, and the service-worker registration are relative (`./…`), so the app works from `https://<user>.github.io/<repo>/` without configuration.

## How to play

| Action | Pointer / touch | Keyboard |
| --- | --- | --- |
| Roll the die | Tap your corner die beside your home yard | `Space` or `Enter` |
| Move a pawn | Click / tap a glowing pawn | `1` – `4` |
| Close the rules | Close button or backdrop | `Esc` |

Rules in brief: roll a 6 to release a pawn from the yard; a 6, a capture or landing exactly on HOME grants an extra roll; three consecutive 6s forfeit the turn; landing on rivals off a safe (star/start) cell sends them back to the yard; entering the home column grants no extra roll; exact roll required to finish; first to bring all four pawns HOME wins.

The full text is available in-game via the **Rules** button.

## Project layout

```
index.html               App shell, overlays, PWA meta, SW registration
css/style.css            Visual design, layout, animations
js/board-data.js         Authoritative geometry + presentation metadata (pure)
js/engine.js             Pure Ludo rules engine: createGame({ players, rng })
js/ai.js                 Pure computer-player heuristics
js/render.js             Board SVG art, champion portrait mapping, pawns, token FX
js/dice.js               Die widget (flicker → settle bounce → burst)
js/audio.js              WebAudio synthesizer (no sample files)
js/main.js               Setup, turn flow, HUD, autosave, PWA install prompt
manifest.webmanifest     PWA manifest
sw.js                    Versioned service worker (precache + runtime cache)
icons/                   App icons: SVG source + PNG exports
images/champions/        Figurine-bust champion portraits (512×512 JPEG)
```

## Rules engine API

`js/engine.js` has no DOM dependencies and can be imported directly in Node:

```js
import { createGame, createSeededRng } from './js/engine.js';

const game = createGame({
  rng: createSeededRng(42),
  players: { red: 'human', green: 'off', yellow: 'ai', blue: 'ai' },
});

if (game.state.phase === 'roll') {
  const result = game.roll();          // { roll, color, legalMoves, passed, forfeited, ... }
  if (!result.passed) game.move(result.legalMoves[0].tokenIndex);
}
```

- Token positions: `-1` yard · `0..50` shared ring · `51..54` home column · `55` HOME.
- `state.phase` is `'roll'`, `'move'` or `'over'`; `state.legalMoves` is populated while waiting for a move.
- `game.snapshot()` returns a plain JSON-safe state accepted back through `createGame({ savedState })`.
- Other exports: `getLegalMoves`, `rollDie`, `createSeededRng`, `normalizePlayers`, `activeColors`, `homeCount`, `isWinner`, plus geometry constants re-exported from `board-data.js`.

### Geometry (authoritative)

- 15 × 15 cell grid rendered in an SVG `viewBox="0 0 15 15"`; cells are `(row, col)` with rows top→bottom.
- 52-cell clockwise ring with starts Red `0`, Green `13`, Yellow `26`, Blue `39`.
- Safe cells: ring indices `0, 8, 13, 21, 26, 34, 39, 47`.
- Home columns: Red `(7,1)…(7,5)`, Green `(1,7)…(5,7)`, Yellow `(7,13)…(7,9)`, Blue `(13,7)…(9,7)`.
- A token's personal track is 56 positions: `p = 0..50 → ring (start + p) % 52`, `p = 51..55 → home column cells 0..4`, with `p = 55` being HOME.

## Performance notes

- The board art (gradients, patterns, medallions) is generated once as an SVG string and never re-rendered; gameplay only changes `transform` attributes, CSS classes and short-lived Web Animations on compositor-friendly properties.
- Ambient aurora, star dust, pawn idle bob, halo pulses and wedge glow animate only `transform`/`opacity`.
- Dice + move timings are budgeted: die roll ≤ 560 ms (380 ms flicker + 180 ms settle), a six-cell move ≤ 850 ms including capture/home flourishes, and the whole pipeline scales by 0.55 in Fast mode.
- AI decisions take 250–450 ms (scaled in Fast mode).
- `backdrop-filter` is used only on `.glass` modal cards; full-screen overlays and setup seat cards skip it (their backgrounds are already near-opaque) to avoid re-blurring the animated aurora every frame.
- The service worker precache is limited to the app shell plus the four default champion portraits; the other champion portraits are cached on first use, keeping the initial install small.
- `prefers-reduced-motion` disables ambient loops, hops and confetti.

## PWA / offline behaviour

- `sw.js` precaches under `ludo-royale-v11` during `install` (`cache.addAll`), clears older caches and claims clients on `activate`. A new worker waits until the user taps the "Update available" button, which posts `SKIP_WAITING` so it takes over and the page reloads fresh.
- Same-origin GETs (navigations and static assets) are cache-first with no per-request background revalidation and no cache rewrites on hits: a cached response is served directly. On a cache miss the response is fetched from the network, successful same-origin `basic`/`ok` responses are cached and returned, and a navigation with no cached index whose network fetch fails falls back to the cached `./index.html` if present, else an offline page. Non-GET and cross-origin requests are never intercepted.
- The precache holds the full app shell plus only the four default champion portraits (`ember.jpg`, `jade.jpg`, `solar.jpg`, `frost.jpg`); the other champion portraits are cached on demand at runtime (on first use) by the fetch handler's cache-miss path.
- Bump `CACHE_NAME` in `sw.js` when shipping changes to force a refresh of the precache.

### Regenerating icons

Icons are authored as `icons/icon.svg` and `icons/icon-maskable.svg` (20% safe padding) and rasterised with headless Chrome:

```bash
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless --disable-gpu --no-sandbox --hide-scrollbars \
  --screenshot="$PWD/icons/icon-512.png" --window-size=512,512 "file://$PWD/icons/icon.svg"
# repeat with --window-size=192,192 for icon-192.png,
# icon-maskable.svg for icon-maskable-512.png, and 180,180 for apple-touch-icon.png
```

## Browser support

Modern evergreen browsers (Chrome/Edge, Safari 16+, Firefox) with ES modules, Web Animations and backdrop-filter. The game degrades gracefully without a service worker, without WebAudio and without `backdrop-filter`.

## License

[MIT](./LICENSE) © Ludo Royale contributors
