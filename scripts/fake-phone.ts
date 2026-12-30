/** Plays like a phone: npm run fake-phone -- <phone link from the game> [seconds] [learn]. */
import { WebSocket } from 'ws';
import { SHOTS } from '../src/shared/racket.ts';
import type { HostMessage, PhoneMessage, Screen } from '../src/shared/messages.ts';

const link = new URL(process.argv[2] ?? '');
const seconds = Number(process.argv[3] ?? 600);
/** Takes the lessons first, then plays. */
let learn = process.argv[4] === 'learn';
let screen: Screen = 'menu';
const token = link.hash.split('-')[1];
// The local certificate is self-made, so this test tool does not check it.
const ws = new WebSocket(`${link.protocol === 'https:' ? 'wss' : 'ws'}://${link.host}/ws?token=${token}`, { rejectUnauthorized: false });
const count = { swings: 0, cues: 0, hits: 0, ends: 0 };
let last = Date.now();

function send(m: PhoneMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;

function swing() {
  last = Date.now();
  count.swings++;
  send({ type: 'swing', power: 0.45 + Math.random() * 0.4, age: 20, shot: pick(SHOTS), aim: Math.random() * 2 - 1 });
}

ws.on('open', () => {
  console.log('connected');
  setInterval(() => send({ type: 'active', level: 0.4 + Math.random() * 0.4 }), 1000);
  // Turns the racket slowly, like a wrist.
  setInterval(() => {
    const half = Math.sin(performance.now() / 600) / 2;
    send({ type: 'tilt', q: [0, 0, Math.sin(half), Math.cos(half)] });
  }, 60);
  // One pause along the way; the phone then presses Resume.
  setTimeout(() => send({ type: 'press', screen, alt: false }), 20_000);
  // No cue for a while means it is probably our serve.
  setInterval(() => Date.now() - last > 3000 && swing(), 500);
});
ws.on('message', (data) => {
  const m = JSON.parse(String(data)) as HostMessage;
  if (m.type === 'cue') {
    count.cues++;
    last = Date.now() + m.in * 1000;
    // Miss one ball in six, as people do, or two fake phones rally forever.
    if (Math.random() > 1 / 6) setTimeout(swing, Math.max(0, m.in * 1000 + (Math.random() - 0.5) * 140));
  }
  if (m.type === 'hit') count.hits++;
  if (m.type === 'screen') {
    console.log(Math.round(performance.now() / 1000), 'screen', m.screen);
    screen = m.screen;
    // Presses Play, Resume and Play again, so whole matches run without touching the PC.
    if (m.screen !== 'play' && m.screen !== 'learn') {
      const alt = learn && m.screen === 'menu';
      if (alt) learn = false;
      setTimeout(() => send({ type: 'press', screen: m.screen, alt }), 2500);
    }
  }
  if (m.type === 'end') {
    count.ends++;
    console.log('match over', count);
  }
});
ws.on('error', (e) => console.error(e.message));
ws.on('close', (code) => {
  console.log('closed', code, count);
  process.exit();
});
setTimeout(() => ws.close(), seconds * 1000);
