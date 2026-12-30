import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Quat } from '../src/shared/racket.ts';
import { Steering } from '../src/steering.ts';

/** A racket leaned to the player's right by some degrees. */
const leaned = (degrees: number): Quat => {
  const half = (-degrees * Math.PI) / 360;
  return [0, 0, Math.sin(half), Math.cos(half)];
};

test('leaning the phone runs that way, and upright runs automatically', () => {
  const steering = new Steering();
  let now = 0;
  const lean = (from: number, to: number) => {
    let lane: number | null = null;
    for (let i = 0; i <= 20; i++) lane = steering.steer(leaned(from + ((to - from) * i) / 20), (now += 60));
    return lane;
  };
  assert.equal(lean(0, 10), null);
  assert.equal(lean(10, 60), 3);
  const half = lean(60, 30)!;
  assert.ok(half > 0.5 && half < 2.5, String(half));
  assert.equal(lean(30, -60), -3);
  assert.equal(lean(-60, 0), null);
});

test('a swing does not steer until the phone settles', () => {
  const steering = new Steering();
  assert.equal(steering.steer(leaned(0), 0), null);
  for (const [i, degrees] of [40, 80, 0, -80].entries()) assert.equal(steering.steer(leaned(degrees), 60 * (i + 1)), null);
  assert.equal(steering.steer(leaned(-80), 400), null);
  assert.equal(steering.steer(leaned(-80), 600), -3);
});
