// Tiny WebAudio synthesizer — no samples, no network.
// The AudioContext is only created/resumed from a user gesture.

const STORAGE_KEY = 'ludo-royale:muted';

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = false;
  try {
    muted = window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    muted = false;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      master = null;
    }
    return ctx;
  }

  /** Must be called from (or right after) a user gesture. */
  function unlock() {
    const audio = ensureContext();
    if (!audio) return;
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }

  function ready() {
    if (muted) return null;
    const audio = ctx || ensureContext();
    if (!audio || audio.state !== 'running') return null;
    return audio;
  }

  function tone({ freq, freqEnd, start = 0, dur = 0.12, type = 'sine', gain = 0.15, attack = 0.006 }) {
    const audio = ready();
    if (!audio) return;
    const t0 = audio.currentTime + start;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd && freqEnd !== freq) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp);
    amp.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  function noise({ start = 0, dur = 0.05, gain = 0.2, freq = 1800, q = 0.9, type = 'bandpass' }) {
    const audio = ready();
    if (!audio) return;
    if (!noiseBuffer) {
      const length = Math.floor(audio.sampleRate * 0.4);
      noiseBuffer = audio.createBuffer(1, length, audio.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    const t0 = audio.currentTime + start;
    const src = audio.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;
    const amp = audio.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(master);
    src.start(t0, Math.random() * 0.2, dur + 0.02);
  }

  return {
    get muted() {
      return muted;
    },
    unlock,
    setMuted(value) {
      muted = Boolean(value);
      try {
        window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      } catch {
        /* storage unavailable */
      }
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
    },

    /** Dice clatter: filtered noise bursts + low knock. */
    dice(speed = 1) {
      const audio = ready();
      if (!audio) return;
      const s = speed;
      for (let i = 0; i < 5; i += 1) {
        noise({ start: 0.02 + i * 0.052 * s, dur: 0.03, gain: 0.2 - i * 0.025, freq: 1400 + i * 420, q: 1.6 });
      }
      tone({ freq: 150, freqEnd: 70, start: 0.05, dur: 0.08, type: 'triangle', gain: 0.22 });
      tone({ freq: 190, freqEnd: 90, start: 0.22 * s, dur: 0.09, type: 'triangle', gain: 0.15 });
      noise({ start: 0.29 * s, dur: 0.06, gain: 0.16, freq: 900, q: 1.1 });
    },

    /** Soft tick per hop. */
    hop(step = 0, speed = 1) {
      tone({
        freq: 440 + step * 34,
        freqEnd: 300 + step * 22,
        dur: 0.07 * speed,
        type: 'triangle',
        gain: 0.11,
      });
      noise({ dur: 0.02, gain: 0.05, freq: 2600, q: 1.2 });
    },

    /** Capture zap. */
    capture() {
      tone({ freq: 880, freqEnd: 140, dur: 0.26, type: 'sawtooth', gain: 0.12 });
      tone({ freq: 1320, freqEnd: 220, dur: 0.2, type: 'square', gain: 0.05 });
      noise({ dur: 0.18, gain: 0.18, freq: 2400, q: 0.7 });
    },

    /** Token reaches HOME. */
    home(capturing = false) {
      const notes = capturing ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => tone({ freq, start: i * 0.07, dur: 0.24, type: 'sine', gain: 0.14 }));
      tone({ freq: 1567.98, start: notes.length * 0.07, dur: 0.3, type: 'triangle', gain: 0.06 });
    },

    /** Blocked / triple six / no-move pass. */
    pass() {
      tone({ freq: 220, freqEnd: 150, dur: 0.16, type: 'sine', gain: 0.1 });
    },

    /** Victory chord. */
    victory() {
      const chord = [261.63, 329.63, 392, 523.25, 659.25, 783.99];
      chord.forEach((freq, i) => {
        tone({ freq, start: i * 0.085, dur: 1.1, type: 'triangle', gain: 0.11, attack: 0.02 });
        tone({ freq: freq * 2, start: i * 0.085, dur: 0.8, type: 'sine', gain: 0.045, attack: 0.02 });
      });
      tone({ freq: 1046.5, start: 0.62, dur: 1.3, type: 'sine', gain: 0.08, attack: 0.03 });
    },

    click() {
      tone({ freq: 720, freqEnd: 520, dur: 0.05, type: 'sine', gain: 0.07 });
    },
  };
}
