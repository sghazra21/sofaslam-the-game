import '@fontsource-variable/fredoka';
import './phone.css';
import { SwingDetector } from './shared/swing.ts';
import { Racket } from './shared/racket.ts';
import type { HostMessage, PhoneMessage, Screen } from './shared/messages.ts';

const $ = (id: string) => document.getElementById(id)!;
const [player, token] = location.hash.slice(1).split('-');
const detector = new SwingDetector();
const racket = new Racket();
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
  send({ type: 'swing', power, age, ...racket.shot(performance.now() - age) });
  $('ball').animate([{ scale: 1 }, { scale: 0.86 }, { scale: 1 }], { duration: 180 });
}

/** The two buttons between games, main one first. */
const BUTTONS = { menu: ['Play', 'Learn the shots'], paused: ['Resume', 'Menu'], over: ['Play again', 'Menu'] };
const POINT = 'Point the top of the phone at the screen while you press.';

const swinging = () => screen === 'play' || screen === 'learn';

function ready() {
  $('pause').hidden = $('ball').hidden = !swinging();
  $('finish').hidden = screen !== 'learn';
  $('go').hidden = $('alt').hidden = swinging();
  $('pause').textContent = screen === 'learn' ? 'Skip' : 'Pause';
  if (screen !== 'play' && screen !== 'learn') [$('go').textContent, $('alt').textContent] = BUTTONS[screen] as [string, string];
  if (screen === 'menu') say('Phone ready', POINT);
  else if (screen === 'paused') say('Paused', POINT);
  else if (screen === 'over') say('Match over', POINT);
  else if (moving && screen === 'learn') say('Follow the big screen', 'Hold the phone tight, like a racket handle.');
  else if (moving) say('Swing to play', 'Hold the phone tight, like a racket handle. Lean it left or right to run.');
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
      // Started from the PC or the other phone: how it is held now is the best guess for "at the screen".
      if (swinging() && !racket.aimed) racket.aim();
      ready();
    }
  };
  ws.onclose = (e) => {
    for (const id of ['pause', 'finish', 'ball', 'go', 'alt']) $(id).hidden = true;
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
  // iPhones only ask inside the tap itself, so both requests start before anything is awaited.
  // Refused: tapping still works, and ready() says so.
  type Asks = { requestPermission?: () => Promise<string> } | undefined;
  await Promise.allSettled([window.DeviceMotionEvent, window.DeviceOrientationEvent].map((e) => (e as Asks)?.requestPermission?.()));
  addEventListener('deviceorientation', (e) => {
    if (e.alpha !== null && e.beta !== null && e.gamma !== null) racket.push(e.alpha, e.beta, e.gamma, performance.now());
  });
  setInterval(() => {
    const q = racket.tilt();
    if (q) send({ type: 'tilt', q });
  }, 60);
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
const press = (alt: boolean) => () => {
  // Skip and Pause come mid-game, with the phone turned to be read, so they must not re-aim.
  if (!swinging()) racket.aim();
  send({ type: 'press', screen, alt });
};
$('go').onclick = $('pause').onclick = press(false);
$('alt').onclick = $('finish').onclick = press(true);

if (token) say('Your phone is the racket', 'Tap start, then allow motion access if your phone asks.');
else {
  $('start').hidden = true;
  say('Scan the code on the PC', 'This page needs the link inside the code.');
}
