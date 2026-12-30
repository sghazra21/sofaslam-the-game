import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Racket, type Shot } from '../src/shared/racket.ts';

/** Phone angles for a phone lying flat, top towards `yaw` degrees left of north, raised by `pitch`. */
function swing(from: [number, number], to: [number, number], facing = 0) {
  const r = new Racket();
  r.push(facing, 0, 0, 0);
  r.aim();
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    r.push(facing + from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, 0, 100 + i * 16);
  }
  return r.shot(100 + 9 * 16);
}

const cases: [string, [number, number], [number, number], Shot, number][] = [
  ['left', [-50, 0], [50, 0], 'drive', -1],
  ['right', [50, 0], [-50, 0], 'drive', 1],
  ['up and left', [-40, -35], [40, 45], 'topspin', -1],
  ['down and right', [40, 45], [-40, -35], 'slice', 1],
  ['straight up', [0, -50], [0, 60], 'lob', 0],
  ['straight down', [0, 80], [0, -30], 'smash', 0],
];

for (const facing of [0, 135]) {
  for (const [name, from, to, shot, side] of cases) {
    test(`swing ${name} with the screen at ${facing} degrees`, () => {
      const got = swing(from, to, facing);
      assert.equal(got.shot, shot);
      if (side) assert.ok(got.aim! * side > 0.4, `aim ${got.aim}`);
      else assert.ok(Math.abs(got.aim!) < 0.2, `aim ${got.aim}`);
    });
  }
}

test('a phone held upright aims through its back', () => {
  const r = new Racket();
  r.push(0, 90, 0, 0);
  r.aim();
  const [x, y, z, w] = r.tilt()!;
  assert.ok(Math.abs(w) > 0.999 && Math.hypot(x, y, z) < 0.01);
});

test('without orientation the shot has no aim', () => {
  assert.deepEqual(new Racket().shot(0), { shot: 'drive', aim: null });
});

test('tilt turns the racket head to where the phone points', () => {
  const r = new Racket();
  r.push(20, 0, 0, 0);
  r.aim();
  r.push(110, 0, 0, 10);
  const [x, y, z, w] = r.tilt()!;
  // Turned 90 degrees left: the head (+y) must now point to the player's left (-x).
  const head = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  assert.ok(head[0]! < -0.99, String(head));
});
