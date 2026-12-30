import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Level } from '../src/game/bot.ts';
import { calories } from '../src/game/calories.ts';
import { hasWon, Match, serverFor, type GameEvent, type Slot } from '../src/game/match.ts';
import type { Shot } from '../src/shared/racket.ts';
import { COURT, launch, stepBall } from '../src/game/physics.ts';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function playBots(a: Level, b: Level, seed: number) {
  const match = new Match([a, b], seeded(seed), (seed % 2) as Slot);
  const events: GameEvent[] = [];
  while (match.phase !== 'over' && match.time < 1800) events.push(...match.update(1 / 60));
  return { match, events };
}

test('shots land on target and clear the net', () => {
  for (const x of [-3, 0, 3]) for (const z of [-5, -8, -10.5]) for (const time of [0.8, 1.4]) {
    const ball = { pos: { x: 1, y: 0.9, z: 12 }, vel: launch({ x: 1, y: 0.9, z: 12 }, x, z, time) };
    let atNet = 0;
    while (!stepBall(ball, 1 / 240)) if (ball.pos.z > 0) atNet = ball.pos.y;
    assert.ok(Math.hypot(ball.pos.x - x, ball.pos.z - z) < 0.3, `landed at ${ball.pos.x}, ${ball.pos.z}`);
    assert.ok(atNet > COURT.net);
  }
});

test('first to 7, win by 2', () => {
  assert.equal(hasWon(7, 5), true);
  assert.equal(hasWon(7, 6), false);
  assert.equal(hasWon(8, 6), true);
  assert.equal(hasWon(6, 0), false);
});

test('serve order is A, B, B, A, A', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => serverFor(n, 0)), [0, 1, 1, 0, 0]);
  assert.equal(serverFor(0, 1), 1);
});

function untilCue(match: Match, slot: Slot) {
  for (let i = 0; i < 6000; i++) {
    const cue = match.update(1 / 120).find((e) => e.type === 'cue' && e.slot === slot);
    if (cue?.type === 'cue') return cue.in;
  }
  throw new Error('no cue');
}

function run(match: Match, seconds: number) {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 120) events.push(...match.update(1 / 120));
  return events;
}

test('a well timed swing returns the ball', () => {
  let returned = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const match = new Match([null, 'medium'], seeded(seed), 1);
    run(match, untilCue(match, 0));
    match.swingBy(0, 0.5);
    if (run(match, 0.3).some((e) => e.type === 'hit' && e.slot === 0)) returned++;
  }
  assert.equal(returned, 20);
});

/** Feeds one practice ball, answers it on the cue, and reports the answer and where it landed. */
function answer(seed: number, feed: 'easy' | 'lob', shot: Shot, aim: number | null, power = 0.5) {
  const match = new Match([null, 'easy'], seeded(seed), 0, feed);
  run(match, untilCue(match, 0));
  match.swingBy(0, power, 0, shot, aim);
  const events = run(match, 3);
  const hit = events.find((e) => e.type === 'hit' && e.slot === 0);
  const bounce = events.slice(events.indexOf(hit!)).find((e) => e.type === 'bounce');
  assert.ok(hit?.type === 'hit' && bounce?.type === 'bounce', `${shot} was not returned`);
  return { match, hit, bounce, events };
}

test('every shot goes where it is aimed and stays in', () => {
  for (const shot of ['drive', 'topspin', 'slice', 'lob', 'smash'] as const) {
    for (const aim of [-1, 0, 1]) for (const power of [0, 0.5, 1]) for (let seed = 1; seed <= 8; seed++) {
      const { hit, bounce } = answer(seed, shot === 'smash' ? 'lob' : 'easy', shot, aim, power);
      assert.equal(hit.shot, shot);
      assert.ok(Math.abs(bounce.pos.x - aim * 2.9) < 0.6, `${shot} aimed ${aim} landed at ${bounce.pos.x}`);
      assert.ok(bounce.pos.z < 0 && bounce.pos.z > -COURT.halfLength, `${shot} landed at ${bounce.pos.z}`);
    }
  }
});

test('a lob can be smashed, or left to drop and hit lower down', () => {
  const smash = answer(1, 'lob', 'smash', 0);
  assert.ok(smash.hit.pos.y > 1.7);
  assert.ok(smash.bounce.speed > answer(1, 'easy', 'drive', 0).bounce.speed * 1.3);

  const match = new Match([null, 'easy'], seeded(1), 0, 'lob');
  run(match, untilCue(match, 0) + 0.1);
  run(match, untilCue(match, 0));
  match.swingBy(0, 0.5);
  const hit = run(match, 0.3).find((e) => e.type === 'hit');
  assert.ok(hit?.type === 'hit' && hit.shot === 'drive' && hit.pos.y < smash.hit.pos.y);
});

test('a smash at a low ball is only a drive', () => {
  assert.equal(answer(1, 'easy', 'smash', 0).hit.shot, 'drive');
});

test('practice never scores and keeps feeding the player', () => {
  const { match, events } = answer(2, 'easy', 'drive', 0);
  events.push(...run(match, 20));
  assert.deepEqual(match.score, [0, 0]);
  assert.ok(!events.some((e) => e.type === 'point'));
  assert.ok(events.filter((e) => e.type === 'hit' && e.slot === 1).length >= 3);
});

test('not swinging loses the point', () => {
  const match = new Match([null, 'medium'], seeded(3), 1);
  untilCue(match, 0);
  assert.ok(run(match, 4).some((e) => e.type === 'point' && e.slot === 1));
});

test('late network delivery is credited to when the swing happened', () => {
  const match = new Match([null, 'medium'], seeded(5), 1);
  run(match, untilCue(match, 0) + 0.1);
  match.swingBy(0, 0.5, 0.1);
  const hit = run(match, 0.2).find((e) => e.type === 'hit');
  assert.ok(hit?.type === 'hit' && Math.abs(hit.timing) < 0.03);
});

test('a huge time gap does not skip the ball ahead', () => {
  const match = new Match([null, 'medium'], seeded(3), 1);
  const before = match.time;
  match.update(30);
  assert.ok(match.time - before <= 0.11);
});

test('a player can only serve on their own turn', () => {
  const match = new Match([null, null], seeded(1), 0);
  run(match, 1);
  match.swingBy(1, 0.5);
  run(match, 0.1);
  assert.equal(match.phase, 'serve');
  match.swingBy(0, 0.5);
  assert.equal(match.phase, 'toss');
});

test('bot matches finish, rallies happen, and better bots win', () => {
  const pairs: [Level, Level][] = [['medium', 'easy'], ['hard', 'medium'], ['hard', 'easy']];
  for (const [strong, weak] of pairs) {
    let wins = 0;
    let shots = 0;
    let points = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { match, events } = playBots(strong, weak, seed);
      assert.equal(match.phase, 'over');
      if (match.score[0] > match.score[1]) wins++;
      shots += events.filter((e) => e.type === 'hit').length;
      points += match.score[0] + match.score[1];
    }
    console.log(`${strong} v ${weak}: ${wins}/40 wins, ${(shots / points).toFixed(1)} shots a point`);
    assert.ok(wins >= 26, `${strong} beat ${weak} ${wins}/40`);
    assert.ok(shots / points > 2.5, `only ${shots / points} shots a point`);
  }
});

test('calories follow the MET formula', () => {
  assert.equal(calories(0, 70, 60), (3 * 3.5 * 70) / 200);
  assert.equal(calories(5, 70, 60), (8 * 3.5 * 70) / 200);
});
