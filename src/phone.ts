import '@fontsource-variable/fredoka';
import './phone.css';
import { SwingDetector } from './shared/swing.ts';
import type { HostMessage, PhoneMessage, Screen } from './shared/messages.ts';

const $ = (id: string) => document.getElementById(id)!;
const [player, token] = location.hash.slice(1).split('-');
const detector = new SwingDetector();
let ws: WebSocket | null = null;
let tries = 0;
let moving = false;
let cueTimer = 0;
let screen: Screen = 'menu';

document.body.dataset.player = player === '2' ? '2' : '1';
$('who').textContent = `Player ${player === '2' ? 2 : 1}`;

function say(title: string, help = '') {
  $('title').textContent = title;
  $('help').textContent = help;
}

function send(message: PhoneMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function swing(power: number, age: number) {
  send({ type: 'swing', power, age });
  $('ball').animate([{ scale: 1 }, { scale: 0.86 }, { scale: 1 }], { duration: 180 });
}

const GO = { menu: 'Play', paused: 'Resume', over: 'Play again' };

function ready() {
  const playing = screen === 'play';
  $('pause').hidden = $('ball').hidden = !playing;
  $('go').hidden = playing;
  if (screen !== 'play') $('go').textContent = GO[screen];
  if (screen === 'menu') say('Phone ready', 'Stand back from the screen, then press play here.');
  else if (screen === 'paused') say('Paused', 'Resume when everyone is ready.');
  else if (screen === 'over') say('Match over', 'Your result is on the big screen.');
  else if (moving) say('Swing to play', 'Hold the phone tight, like a racket handle.');
  else say('Tap the ball to swing', 'This phone is not sharing its movement. Allow motion access in the browser settings to swing for real.');
}

function connect() {
  const url = new URL('/ws', location.origin.replace(/^http/, 'ws'));
  url.searchParams.set('token', token!);
  ws = new WebSocket(url);
  ws.onopen = () => {
    tries = 0;
    ready();
  };
  ws.onmessage = (e) => {
    const message = JSON.parse(e.data) as HostMessage;
    if (message.type === 'cue') {
      clearTimeout(cueTimer);
      cueTimer = window.setTimeout(() => {
        document.body.classList.add('cue');
        setTimeout(() => document.body.classList.remove('cue'), 350);
      }, Math.max(0, message.in * 1000 - 150));
    }
    if (message.type === 'hit') navigator.vibrate?.(60);
    if (message.type === 'end') navigator.vibrate?.([80, 60, 80]);
    if (message.type === 'screen') {
      screen = message.screen;
      ready();
    }
  };
  ws.onclose = (e) => {
    $('pause').hidden = $('ball').hidden = $('go').hidden = true;
    if (e.code === 4001) return say('Another phone took over', 'Scan the code again to use this one.');
    if (e.code === 4002) return say('The game was closed', 'Open Sofa Slam on the PC and scan the new code.');
    if (++tries > 8) return say('Cannot reach the game', 'Check this phone is on the same Wi-Fi as the PC, then scan the code again.');
    say('Reconnecting', 'Keep this page open.');
    setTimeout(connect, 1500);
  };
}

async function stayAwake() {
  try {
    await navigator.wakeLock?.request('screen');
  } catch {
    // Low battery mode can refuse; the game still works until the screen locks.
  }
}

$('start').onclick = async () => {
  $('start').hidden = true;
  say('Connecting');
  const motion = window.DeviceMotionEvent as (typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }) | undefined;
  try {
    await motion?.requestPermission?.();
  } catch {
    // Refused: tapping still works, and ready() says so.
  }
  addEventListener('devicemotion', (e) => {
    const r = e.rotationRate;
    if (!r || r.alpha === null) return;
    if (!moving) {
      moving = true;
      if (ws?.readyState === WebSocket.OPEN) ready();
    }
    const found = detector.push(Math.hypot(r.alpha, r.beta ?? 0, r.gamma ?? 0), performance.now());
    if (found) swing(found.power, found.age);
  });
  setInterval(() => moving && send({ type: 'active', level: detector.activity() }), 1000);
  document.addEventListener('visibilitychange', () => document.hidden || stayAwake());
  void stayAwake();
  connect();
};

// A hand gripping the phone touches the ball, so taps only count when the phone cannot feel movement.
$('ball').onpointerdown = () => moving || swing(0.6, 0);
$('go').onclick = $('pause').onclick = () => send({ type: 'press', screen });

if (token) say('Your phone is the racket', 'Tap start, then allow motion access if your phone asks.');
else {
  $('start').hidden = true;
  say('Scan the code on the PC', 'This page needs the link inside the code.');
}
