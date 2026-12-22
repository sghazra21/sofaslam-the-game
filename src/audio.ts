let context: AudioContext | null = null;
let out: GainNode;
let noise: AudioBuffer;
let muted = false;

/** Browsers only allow sound after a click, so call this from one. */
export function startAudio() {
  if (context) return void context.resume();
  context = new AudioContext();
  out = context.createGain();
  out.gain.value = muted ? 0 : 0.5;
  out.connect(context.destination);
  noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

export function setMuted(value: boolean) {
  muted = value;
  if (context) out.gain.value = muted ? 0 : 0.5;
}

function envelope(volume: number, attack: number, length: number, delay = 0) {
  const gain = context!.createGain();
  const at = context!.currentTime + delay;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(out);
  return { gain, at };
}

function tone(from: number, to: number, volume: number, length: number, delay = 0, type: OscillatorType = 'sine') {
  if (!context) return;
  const { gain, at } = envelope(volume, 0.004, length, delay);
  const osc = context.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  osc.connect(gain);
  osc.start(at);
  osc.stop(at + length);
}

function hiss(frequency: number, volume: number, attack: number, length: number) {
  if (!context) return;
  const { gain, at } = envelope(volume, attack, length);
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 0.8;
  source.connect(filter).connect(gain);
  source.start(at);
  source.stop(at + length);
}

export const sounds = {
  swing: () => hiss(900, 0.25, 0.06, 0.2),
  hit: (power: number) => {
    tone(420 + power * 260, 140, 0.7, 0.13);
    hiss(2400, 0.5 + power * 0.4, 0.002, 0.07);
  },
  bounce: () => tone(210, 85, 0.45, 0.1),
  net: () => hiss(350, 0.7, 0.01, 0.25),
  point: (won: boolean) => {
    hiss(1100, won ? 0.55 : 0.3, 0.25, 1.7);
    (won ? [523, 784] : [392, 294]).forEach((f, i) => tone(f, f, 0.22, 0.25, i * 0.12, 'triangle'));
  },
  over: () => {
    hiss(1200, 0.8, 0.4, 4);
    [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 0.45, i * 0.14, 'triangle'));
  },
};
