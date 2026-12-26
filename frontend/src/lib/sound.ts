// Clockwork sound effects synthesised with WebAudio — no asset files needed.
let ctx: AudioContext | null = null;
let enabled = true;
let noiseBuf: AudioBuffer | null = null;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function setSoundEnabled(v: boolean) {
  enabled = v;
  try {
    localStorage.setItem('ct_sound', v ? '1' : '0');
  } catch {}
}
export function getSoundEnabled(): boolean {
  try {
    return localStorage.getItem('ct_sound') !== '0';
  } catch {
    return true;
  }
}
enabled = getSoundEnabled();

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.15, delay = 0, glideTo?: number) {
  const c = ac();
  if (!c || !enabled) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  const t = c.currentTime + delay;
  osc.frequency.setValueAtTime(freq, t);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Band-passed noise: a hiss of steam or the click of a ratchet. */
function noise(dur: number, freq: number, q: number, gain: number, delay = 0) {
  const c = ac();
  if (!c || !enabled) return;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = c.createGain();
  const t = c.currentTime + delay;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);
  src.stop(t + dur + 0.05);
}

export const sfx = {
  /** tick-tock of a token set down */
  move: () => {
    noise(0.04, 3200, 6, 0.35);
    tone(1400, 0.03, 'square', 0.04);
    noise(0.05, 1900, 6, 0.28, 0.09);
  },
  /** metal clank plus a puff of steam */
  capture: () => {
    tone(220, 0.18, 'triangle', 0.16, 0, 140);
    tone(660, 0.12, 'square', 0.05);
    noise(0.12, 2600, 3, 0.3);
    noise(0.55, 5200, 0.7, 0.12, 0.05);
  },
  /** a bell chime when a man is crowned */
  crown: () => {
    [1046, 1318, 1568].forEach((f, i) => tone(f, 0.9, 'sine', 0.09, i * 0.09));
    tone(2093, 1.1, 'sine', 0.03, 0.27);
  },
  win: () => {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'triangle', 0.14, i * 0.13));
    noise(0.9, 4800, 0.6, 0.08, 0.5);
  },
  lose: () => {
    [392, 330, 262, 196].forEach((f, i) => tone(f, 0.38, 'sine', 0.13, i * 0.18));
  },
  notify: () => {
    tone(880, 0.14, 'sine', 0.1);
    tone(1320, 0.2, 'sine', 0.06, 0.08);
  },
  select: () => noise(0.03, 4200, 8, 0.25),
  error: () => tone(160, 0.18, 'sawtooth', 0.07),
};
