import '@fontsource-variable/fredoka';
import './main.css';
import QRCode from 'qrcode';
import { setMuted, sounds, startAudio } from './audio.ts';
import { Bodies } from './bodies.ts';
import type { Level } from './game/bot.ts';
import { calories } from './game/calories.ts';
import { Lessons } from './game/lessons.ts';
import { Match, type GameEvent } from './game/match.ts';
import { connectHost } from './host.ts';
import { LOOKS } from './looks.ts';
import { portraits } from './render/portrait.ts';
import { GameView } from './render/view.ts';
import type { HostMessage, Screen, ServerMessage, Slot } from './shared/messages.ts';
import { Steering } from './steering.ts';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const SLOTS = [0, 1] as const;
const STEP = 1 / 60;

// The court signs are painted once, so the font has to be ready first.
await document.fonts.load("700 60px 'Fredoka Variable'");
const view = new GameView($<HTMLCanvasElement>('#court'));
const menu = $('#menu');
const setup = $<HTMLFormElement>('#setup');
const paused = $<HTMLDialogElement>('#paused');
const results = $<HTMLDialogElement>('#results');
const video = $<HTMLVideoElement>('#mirror');
const weight = $<HTMLInputElement>('#weight');
const webcam = $<HTMLInputElement>('#webcam');

const phones = [false, false];
const usedPhone = [false, false];
const burned = [0, 0];
let playing: 'menu' | 'learn' | 'solo' | 'duo' = 'menu';
let lessons: Lessons | null = null;
let match = demo();
let endTimer = 0;

weight.value = localStorage.getItem('weight') ?? '70';

const field = (name: string) => new FormData(setup).get(name) as string;
const look = (slot: Slot) => LOOKS[Number(field(`look${slot}`))]!;
const human = (slot: Slot) => playing !== 'menu' && !match.players[slot].bot;

function demo() {
  return new Match(['hard', 'hard']);
}

// Menu

function buildPlayers() {
  const faces = portraits(LOOKS);
  $('#players').innerHTML = SLOTS.map((slot) => `
    <div class="player ${slot ? 'two' : 'one'}">
      <fieldset class="faces">
        <legend></legend>
        ${LOOKS.map((l, i) => `<label><input type="radio" name="look${slot}" value="${i}" ${i === slot ? 'checked' : ''} />
          <span><img src="${faces[i]}" alt="" />${l.name}</span></label>`).join('')}
      </fieldset>
      <div class="pair"><img alt="Code for the phone of player ${slot + 1}" hidden /><span>Getting a code</span></div>
    </div>`).join('');
}

function refreshMenu() {
  const duo = field('mode') === 'duo';
  $('#levels').hidden = duo;
  const [one, two] = [...document.querySelectorAll<HTMLElement>('.player')];
  one!.querySelector('legend')!.textContent = duo ? 'Player 1' : 'You';
  two!.querySelector('legend')!.textContent = 'Player 2';
  two!.hidden = !duo;
  // The picture cannot tell two people apart, so the webcam is for one player.
  webcam.parentElement!.hidden = duo;
  if (duo && webcam.checked) webcam.click();
}

function showPhone(slot: Slot) {
  const pair = document.querySelectorAll<HTMLElement>('.pair')[slot]!;
  pair.classList.toggle('on', phones[slot]);
  pair.querySelector('span')!.textContent = phones[slot] ? 'Phone ready' : 'Scan with your phone';
}

const send = connectHost(receive, (why) => {
  phones.fill(false);
  SLOTS.forEach(showPhone);
  notice(why === 'replaced' ? 'Sofa Slam is open in another tab. Use that one, or reload this page.' : 'Lost the game server. Trying again.');
  if (SLOTS.some((s) => human(s) && usedPhone[s])) pause('The phones lost their connection.');
});

function notice(text: string) {
  $('#notice').textContent = text;
}

async function receive(message: ServerMessage) {
  if (message.type === 'room') {
    notice('');
    $('#warning').hidden = !message.phoneBase;
    for (const slot of SLOTS) {
      const link = `${message.phoneBase ?? location.origin}/phone#${slot + 1}-${message.tokens[slot]}`;
      const image = document.querySelectorAll<HTMLImageElement>('.pair img')[slot]!;
      image.src = await QRCode.toDataURL(link, { margin: 2, width: 320, color: { dark: '#17244d' } });
      image.dataset.link = link;
      image.hidden = false;
      showPhone(slot);
    }
    return;
  }
  const { slot } = message;
  if (message.type === 'phone') {
    phones[slot] = message.connected;
    showPhone(slot);
    if (!message.connected) view.setTilt(slot, null);
    send({ type: 'screen', slot, screen: screen() });
    if (message.connected && human(slot)) usedPhone[slot] = true;
    if (!message.connected && human(slot) && usedPhone[slot]) pause(`Player ${slot + 1}'s phone dropped out. Wake it up, then resume.`);
    return;
  }
  if (message.type === 'press') {
    if (message.screen !== screen()) return;
    if (message.screen === 'play') pause();
    else if (message.alt) message.screen === 'menu' ? learn() : toMenu();
    else if (message.screen === 'learn') lessons?.skip();
    else if (message.screen === 'paused') paused.close();
    else start();
    return;
  }
  if (!human(slot) || paused.open) return;
  if (message.type === 'swing') match.swingBy(slot, message.power, message.age / 1000, message.shot, message.aim);
  if (message.type === 'tilt') {
    view.setTilt(slot, message.q);
    if (!webcam.checked) move(slot, steering[slot].steer(message.q, performance.now()));
  }
  // Each activity message covers one second.
  if (message.type === 'active' && match.phase !== 'over') burned[slot]! += calories(message.level, weightKg(), 1);
}

function screen(): Screen {
  if (playing === 'menu') return 'menu';
  if (paused.open) return 'paused';
  if (playing === 'learn') return 'learn';
  return results.open ? 'over' : 'play';
}

let toldScreen: Screen = 'menu';

/** Players stand away from the keyboard, so their phones carry the button for whatever is on screen. */
function tellScreen() {
  if (toldScreen === screen()) return;
  toldScreen = screen();
  for (const slot of SLOTS) send({ type: 'screen', slot, screen: toldScreen });
}

function weightKg() {
  const kg = Number(weight.value);
  return kg >= 25 && kg <= 250 ? kg : 70;
}

// Match

/** Nobody touches the PC while playing, so stop it going to sleep. Browsers may refuse, which is fine. */
function stayAwake() {
  navigator.wakeLock?.request('screen').catch(() => {});
}

function start() {
  begin(field('mode') as 'solo' | 'duo');
}

function learn() {
  if (!phones[0]) return notice('Pair your phone first. The lessons are about how you swing it.');
  begin('learn');
}

function begin(mode: 'learn' | 'solo' | 'duo') {
  bodies.centre();
  stayAwake();
  startAudio();
  localStorage.setItem('weight', String(weightKg()));
  clearTimeout(endTimer);
  playing = mode;
  lessons = mode === 'learn' ? new Lessons(webcam.checked) : null;
  match = lessons
    ? new Match([null, 'easy'], Math.random, 0, 'easy')
    : new Match([null, mode === 'solo' ? (field('level') as Level) : null]);
  burned.fill(0);
  SLOTS.forEach((s) => (usedPhone[s] = human(s) && phones[s]!));
  const rival = mode === 'duo' ? look(1) : LOOKS[(Number(field('look0')) + 1) % LOOKS.length]!;
  view.setPlayers([look(0), rival]);
  const names = document.querySelectorAll('.side b');
  names[0]!.textContent = mode === 'solo' ? 'You' : 'Player 1';
  names[1]!.textContent = mode === 'solo' ? 'Computer' : 'Player 2';
  $('#score').hidden = mode === 'learn';
  $('#lesson').hidden = mode !== 'learn';
  results.close();
  paused.close();
  menu.hidden = true;
  $('#hud').hidden = false;
  $('#callout').textContent = '';
  (document.activeElement as HTMLElement | null)?.blur();
  showScore();
}

function toMenu() {
  clearTimeout(endTimer);
  playing = 'menu';
  lessons = null;
  match = demo();
  view.setPlayers([LOOKS[2]!, LOOKS[3]!]);
  paused.close();
  results.close();
  $('#hud').hidden = true;
  menu.hidden = false;
}

function pause(why = '') {
  if (playing === 'menu' || match.phase === 'over' || (paused.open && !why)) return;
  $('#why').textContent = why;
  if (!paused.open) paused.showModal();
}

function callout(text: string) {
  const el = $('#callout');
  el.textContent = text;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.animate(
    calm
      ? [{ opacity: 1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }]
      : [
          { opacity: 0, scale: 0.4 },
          { opacity: 1, scale: 1.12, offset: 0.12 },
          { opacity: 1, scale: 1, offset: 0.2 },
          { opacity: 1, scale: 1, offset: 0.85 },
          { opacity: 0, scale: 1 },
        ],
    { duration: 1500 },
  );
}

function showScore() {
  document.querySelectorAll('.side').forEach((side, slot) => {
    side.querySelector('span')!.textContent = String(match.score[slot as Slot]);
    side.classList.toggle('serving', match.server === slot);
  });
}

function pointText(e: Extract<GameEvent, { type: 'point' }>) {
  if (e.reason === 'out') return 'Out!';
  if (e.reason === 'net') return 'Net!';
  return playing === 'solo' && e.slot === 1 ? 'Missed!' : 'Winner!';
}

/** Shows the current lesson, or goes back to the menu after the last one. */
function teach() {
  if (!lessons) return;
  lessons.lean(match.players[0].body);
  const { current } = lessons;
  if (!current) {
    sounds.over();
    toMenu();
    notice('You know every shot now. Press Play for a real match.');
    return;
  }
  match.feed = current.feed ?? 'easy';
  $('#lesson small').textContent = `Lesson ${lessons.place}`;
  $('#lesson h2').textContent = current.title;
  $('#how').textContent = current.how;
  $<HTMLProgressElement>('#lesson progress').value = lessons.done;
}

const SHOT_NAMES = { drive: '', topspin: 'Topspin!', slice: 'Slice!', lob: 'Lob!', smash: 'Smash!' };

/** Names the shot, so players learn what their swing did. */
function nameShot({ shot, aim }: Extract<GameEvent, { type: 'hit' }>) {
  if (lessons) {
    if (lessons.hit({ shot, aim })) {
      sounds.point(true);
      return callout('Good!');
    }
    const side = aim < -0.35 ? 'Left' : aim > 0.35 ? 'Right' : 'Straight';
    return callout(SHOT_NAMES[shot] || side);
  }
  if (SHOT_NAMES[shot]) callout(SHOT_NAMES[shot]);
}

function react(events: GameEvent[]) {
  for (const e of events) {
    if (e.type === 'swing') sounds.swing();
    if (e.type === 'hit') sounds.hit(e.power);
    if (e.type === 'bounce') sounds.bounce();
    if (e.type === 'net') sounds.net();
    if (e.type === 'cue' && human(e.slot)) send({ type: 'cue', slot: e.slot, in: e.in });
    if (e.type === 'hit' && human(e.slot)) {
      send({ type: 'hit', slot: e.slot });
      nameShot(e);
    }
    if (e.type === 'point') {
      sounds.point(human(e.slot));
      callout(pointText(e));
      showScore();
    }
    if (e.type === 'over') finish(e.slot);
  }
}

function finish(winner: Slot) {
  sounds.over();
  for (const slot of SLOTS) if (human(slot)) send({ type: 'end', slot } satisfies HostMessage);
  callout('Game, set, sofa!');
  results.classList.toggle('aside', playing !== 'duo');
  results.querySelector('h2')!.textContent = playing === 'duo' ? `Player ${winner + 1} wins` : winner === 0 ? 'You win' : 'Computer wins';
  $('#final').textContent = `${match.score[0]} to ${match.score[1]}`;
  const rows = [['Longest rally', String(match.longest)]];
  for (const slot of SLOTS) {
    if (usedPhone[slot]) rows.push([playing === 'duo' ? `Player ${slot + 1} calories, estimated` : 'Calories, estimated', burned[slot]!.toFixed(1)]);
  }
  results.querySelector('dl')!.innerHTML = rows.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('');
  endTimer = window.setTimeout(() => results.showModal(), 3200);
}

function hint() {
  const serving = match.phase === 'serve' || match.phase === 'toss';
  if (!serving || !human(match.server)) return '';
  const how = phones[match.server] ? 'swing your phone' : `press ${match.server === 0 ? 'space' : 'enter'}`;
  const who = playing === 'duo' ? `Player ${match.server + 1}, ` : '';
  const text = `${who}${match.phase === 'serve' ? `${how} to toss the ball` : `${how} to hit it`}`;
  return text[0]!.toUpperCase() + text.slice(1);
}

// Controls

const held = new Set<string>();
const AIM: Record<Slot, [string, string]> = { 0: ['KeyA', 'KeyD'], 1: ['ArrowLeft', 'ArrowRight'] };

addEventListener('keydown', (e) => {
  if (playing === 'menu' || paused.open || results.open) return;
  const slot = e.code === 'Space' ? 0 : e.code === 'Enter' ? 1 : null;
  if (slot !== null && !(e.target as HTMLElement).closest('button')) {
    e.preventDefault();
    if (!e.repeat && human(slot)) match.swingBy(slot, 0.65, 0);
  }
  if (e.code === 'Escape') {
    e.preventDefault();
    pause();
  }
  held.add(e.code);
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  else if (playing !== 'menu') stayAwake();
});

setup.addEventListener('change', refreshMenu);
setup.addEventListener('submit', (e) => {
  e.preventDefault();
  start();
});
$('#learn').onclick = learn;
$('#skip').onclick = () => lessons?.skip();
$('#pause').onclick = () => pause();
$('#resume').onclick = () => paused.close();
// Closing gives focus back to the Pause button, where Space would pause again instead of swinging.
paused.addEventListener('close', () => {
  bodies.centre();
  (document.activeElement as HTMLElement | null)?.blur();
});
$('#quit').onclick = toMenu;
$('#rematch').onclick = start;
$('#back').onclick = toMenu;
results.addEventListener('cancel', toMenu);
$('#mute').onclick = (e) => {
  const button = e.currentTarget as HTMLButtonElement;
  const on = button.textContent === 'Mute';
  button.textContent = on ? 'Unmute' : 'Mute';
  setMuted(on);
};

// Moving

let stopCamera: (() => void) | null = null;
const lastSeen = [0, 0];
const bodies = new Bodies();
const steering = [new Steering(), new Steering()] as const;

/** Sends a player to a place, in metres to their right. Without news for half a second they run by themselves. */
function move(slot: Slot, body: number | null) {
  match.players[slot].body = body;
  lastSeen[slot] = performance.now();
}

webcam.onchange = async () => {
  if (!webcam.checked) {
    stopCamera?.();
    stopCamera = null;
    video.hidden = true;
    return;
  }
  webcam.disabled = true;
  notice('Starting the webcam.');
  try {
    const { trackBodies } = await import('./camera.ts');
    stopCamera = await trackBodies(video, (people) => {
      const lane = bodies.see(people, performance.now());
      if (lane !== null && human(0)) move(0, lane);
    });
    video.hidden = false;
    notice('Webcam on. Sit or stand where it can see your head, then lean left and right to move.');
  } catch (error) {
    console.warn('Webcam did not start', error);
    webcam.checked = false;
    notice('The webcam did not start. Check that it is plugged in and allowed. You can still move by leaning your phone.');
  }
  webcam.disabled = false;
  // Two players may have been chosen while the webcam was starting.
  refreshMenu();
};

// Loop

let before = performance.now();
let owed = 0;

function frame(now: number) {
  tellScreen();
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  const running = !paused.open;
  if (running) {
    for (const slot of SLOTS) {
      if (!human(slot)) continue;
      const [left, right] = AIM[slot];
      match.players[slot].aim = Number(held.has(right)) - Number(held.has(left));
      if (now - lastSeen[slot]! > 500) match.players[slot].body = null;
    }
    owed += dt;
    const events: GameEvent[] = [];
    while (owed >= STEP) {
      owed -= STEP;
      events.push(...match.update(STEP));
    }
    view.handle(events, match);
    if (playing !== 'menu') react(events);
    else if (match.phase === 'over' && events.some((e) => e.type === 'over')) endTimer = window.setTimeout(() => (match = demo()), 4000);
    $('#hint').textContent = hint();
    $('#rally').textContent = match.phase === 'rally' && match.rally > 2 ? `Rally ${match.rally}` : '';
    if (playing !== 'menu') showScore();
    teach();
  }
  view.render(running ? dt : 0, match, playing === 'menu' ? 'orbit' : playing === 'duo' ? 'split' : 'solo');
}

buildPlayers();
refreshMenu();
toMenu();
requestAnimationFrame(frame);
