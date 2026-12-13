// Tiny synthesized sound kit — no audio files, everything is oscillators.
// The context is created lazily on the first user gesture so browsers allow it.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// One enveloped tone; `slideTo` glides the pitch for whooshes and falls.
function tone(freq, dur, { type = 'sine', gain = 0.12, slideTo = null, delay = 0 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

// Short filtered noise burst for hits and shuffles.
function noise(dur, { gain = 0.1, freq = 1200, delay = 0 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  click:  () => tone(660, 0.07, { type: 'triangle', gain: 0.06 }),
  draw:   () => noise(0.09, { gain: 0.05, freq: 2400 }),
  play:   () => { tone(420, 0.14, { type: 'triangle', slideTo: 720, gain: 0.09 }); noise(0.08, { gain: 0.04, freq: 1800 }); },
  slash:  () => { noise(0.16, { gain: 0.14, freq: 900 }); tone(220, 0.14, { type: 'sawtooth', slideTo: 90, gain: 0.05 }); },
  block:  () => tone(190, 0.16, { type: 'square', gain: 0.05 }),
  hurt:   () => tone(160, 0.22, { type: 'sawtooth', slideTo: 80, gain: 0.1 }),
  poison: () => tone(520, 0.25, { type: 'sine', slideTo: 240, gain: 0.08 }),
  buff:   () => { tone(523, 0.14, { type: 'triangle' }); tone(784, 0.2, { type: 'triangle', delay: 0.09 }); },
  heal:   () => { tone(587, 0.18, { type: 'sine' }); tone(880, 0.26, { type: 'sine', delay: 0.1 }); },
  coin:   () => { tone(988, 0.09, { type: 'square', gain: 0.045 }); tone(1319, 0.16, { type: 'square', gain: 0.045, delay: 0.07 }); },
  death:  () => tone(300, 0.5, { type: 'triangle', slideTo: 60, gain: 0.12 }),
  win:    () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, { type: 'triangle', delay: i * 0.13 })),
  lose:   () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, { type: 'triangle', delay: i * 0.17 })),
  turn:   () => tone(494, 0.12, { type: 'triangle', gain: 0.07 }),
};
