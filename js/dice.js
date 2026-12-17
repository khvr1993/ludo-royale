// Per-player die widget: a chunky beveled die with recessed pips.
// A roll simulates a hand throw: the die launches up from a hand, tumbles with
// decelerating spin and diminishing bounces, then lands and settles on the
// final face. JS drives the throw timeline with the Web Animations API so
// timing stays natural; CSS only styles the look.

const FACES = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const rand = (min, max) => min + Math.random() * (max - min);

const REDUCED_MOTION = typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Hand roll tuning (milliseconds at normal speed; scaled by the speed factor).
const TOSS_MS = 420;     // launch and first flight
const BOUNCE_MS = 200;   // second, shorter hop
const SETTLE_MS = 170;   // final landing wobble
const TOTAL_MS = TOSS_MS + BOUNCE_MS + SETTLE_MS;

/**
 * Build a keyframe track for a hand throw across the die's own card.
 * The die starts slightly below/left of its resting spot, flies up and to the
 * right with a slight tilt, hops again lower and returns to rest while the
 * rotation eases out to a full stop.
 */
function throwKeyframes() {
  const dir = Math.random() < 0.5 ? -1 : 1; // throw towards either side
  const distX = dir * rand(18, 34);          // % of own size
  const liftY = -rand(55, 85);               // first apex
  const spin = dir * rand(540, 720);         // total tumble degrees
  const tilt = rand(-14, 14);
  const peak = TOSS_MS / TOTAL_MS;
  const bounceEnd = (TOSS_MS + BOUNCE_MS) / TOTAL_MS;

  return [
    { offset: 0, transform: `translate3d(${(-dir * 12).toFixed(1)}%, 16%, 0) rotate(${(tilt - 18).toFixed(1)}deg) scale(0.86, 0.9)` },
    { offset: peak * 0.45, transform: `translate3d(${(distX * 0.55).toFixed(1)}%, ${(liftY * 0.62).toFixed(1)}%, 0) rotate(${(tilt + spin * 0.46).toFixed(1)}deg) scale(1.08, 1.08)` },
    { offset: peak, transform: `translate3d(${distX.toFixed(1)}%, 4%, 0) rotate(${(tilt + spin * 0.64).toFixed(1)}deg) scale(1.05, 0.9)` },
    { offset: peak + (bounceEnd - peak) * 0.5, transform: `translate3d(${(distX * 0.72).toFixed(1)}%, ${(liftY * 0.42).toFixed(1)}%, 0) rotate(${(tilt + spin * 0.82).toFixed(1)}deg) scale(1.04, 1.03)` },
    { offset: bounceEnd, transform: `translate3d(${(distX * 0.44).toFixed(1)}%, 2%, 0) rotate(${(tilt + spin * 0.9).toFixed(1)}deg) scale(1.03, 0.9)` },
    { offset: bounceEnd + (1 - bounceEnd) * 0.5, transform: `translate3d(${(distX * 0.2).toFixed(1)}%, ${(liftY * 0.11).toFixed(1)}%, 0) rotate(${(tilt + spin * 0.97).toFixed(1)}deg) scale(1.02, 1.01)` },
    { offset: 1, transform: `translate3d(0, 0, 0) rotate(${tilt.toFixed(1)}deg) scale(1, 1)` },
  ];
}

/**
 * @param {HTMLElement} el container that will become the die
 */
export function createDice(el) {
  el.innerHTML = '<span class="die-burst" aria-hidden="true"></span>'
    + '<span class="die-ring" aria-hidden="true"></span>'
    + '<span class="die-shell" aria-hidden="true">'
    + '<span class="die-face">'
    + Array.from({ length: 9 }, (_, i) => `<span class="pip" data-i="${i}"></span>`).join('')
    + '</span>'
    + '</span>';
  const shell = el.querySelector('.die-shell');
  const pips = Array.from(el.querySelectorAll('.pip'));

  let value = 6;
  let rollId = 0;
  let currentAnim = null;

  function show(v) {
    value = v;
    const face = FACES[v] || FACES[6];
    pips.forEach((pip, i) => {
      pip.classList.toggle('on', face.includes(i));
      pip.classList.toggle('one', v === 1 && i === 4);
    });
    el.dataset.value = String(v);
    el.setAttribute('aria-label', `Die showing ${v}`);
  }

  /**
   * Roll animation: a hand throw (tumble + diminishing bounces) over roughly
   * 0.8s at normal speed, with short face flicker while airborne, settling on
   * `result`. Resolves right after the die comes to rest.
   */
  async function roll({ value: result, speed = 1 } = {}) {
    rollId += 1;
    const mine = rollId;
    el.classList.remove('is-bursting');
    el.classList.add('is-rolling');
    const total = Math.max(220, TOTAL_MS * speed);

    if (shell && !REDUCED_MOTION && typeof shell.animate === 'function') {
      if (currentAnim) currentAnim.cancel();
      currentAnim = shell.animate(throwKeyframes(), {
        duration: total,
        easing: 'cubic-bezier(0.3, 0.1, 0.25, 1)',
        fill: 'forwards',
      });
    }

    // While the die is still tumbling, flip through faces quickly at first and
    // slow down as it approaches rest so the final face feels like a landing.
    const start = performance.now();
    let shown = 0;
    while (performance.now() - start < total - Math.max(70, SETTLE_MS * speed)) {
      if (mine !== rollId) return;
      const t = (performance.now() - start) / total;
      const step = Math.max(34, (70 + 130 * t * t) * speed);
      let face = 1 + Math.floor(Math.random() * 6);
      if (face === shown) face = (face % 6) + 1;
      shown = face;
      show(face);
      await wait(step);
    }
    if (mine !== rollId) return;

    show(result);
    el.classList.remove('is-rolling');
    el.classList.add('is-settling', 'is-bursting');
    await wait(Math.max(80, SETTLE_MS * speed));
    if (mine !== rollId) return;
    el.classList.remove('is-settling');
    if (currentAnim) {
      currentAnim.finish();
      currentAnim = null;
    }
    setTimeout(() => {
      if (mine === rollId) el.classList.remove('is-bursting');
    }, 520 * speed);
  }

  show(6);

  return {
    el,
    roll,
    show,
    get value() {
      return value;
    },
  };
}
