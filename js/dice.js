// Tactile die widget: a chunky beveled face with recessed pips.
// JS drives the face flicker + settle timing; CSS handles shake / bounce /
// glow burst / shockwave (all transform + opacity only).

const FACES = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * @param {HTMLElement} el container that will become the die
 */
export function createDice(el) {
  el.innerHTML = '<span class="die-burst" aria-hidden="true"></span>'
    + '<span class="die-ring" aria-hidden="true"></span>'
    + '<span class="die-face" aria-hidden="true">'
    + Array.from({ length: 9 }, (_, i) => `<span class="pip" data-i="${i}"></span>`).join('')
    + '</span>';
  const pips = Array.from(el.querySelectorAll('.pip'));
  const reduced = () => typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let value = 6;
  let rollId = 0;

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
   * Roll animation. Flickers faces for ~380ms, then settles with a bounce and
   * glow burst (~180ms). Resolves right after the settle bounce.
   */
  async function roll({ value: result, speed = 1 } = {}) {
    rollId += 1;
    const mine = rollId;
    const fast = reduced();
    const flicker = (fast ? 90 : 380) * speed;
    const settle = (fast ? 60 : 180) * speed;
    const step = 45 * speed;

    el.classList.remove('is-settling', 'is-bursting');
    if (!fast) el.classList.add('is-rolling');

    const start = performance.now();
    let shown = 0;
    while (performance.now() - start < flicker) {
      if (mine !== rollId) return;
      let face = 1 + Math.floor(Math.random() * 6);
      if (face === shown) face = (face % 6) + 1;
      shown = face;
      show(face);
      await wait(step);
    }
    if (mine !== rollId) return;

    el.classList.remove('is-rolling');
    show(result);
    if (!fast) {
      // restart the settle + burst animations
      el.classList.remove('is-settling', 'is-bursting');
      void el.offsetWidth;
      el.classList.add('is-settling', 'is-bursting');
    }
    await wait(settle);
    if (mine !== rollId) return;
    el.classList.remove('is-settling');
    setTimeout(() => {
      if (mine === rollId) el.classList.remove('is-bursting');
    }, (fast ? 80 : 480) * speed);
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
