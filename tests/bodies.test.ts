import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bodies, findPerson, type Person } from '../src/bodies.ts';

const person = (x: number, width = 0.2): Person => ({ x, width });

/** Holds a picture for a second and returns what the tracker settles on. */
function hold(bodies: Bodies, people: Person[], from = 0) {
  let out: number | null = null;
  for (let t = 0; t <= 1000; t += 50) out = bodies.see(people, from + t);
  return out;
}

test('a person on a sofa is found from the head alone, with hips and shoulders hidden', () => {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  assert.equal(findPerson(points), null);
  for (const [i, x] of [[0, 0.4], [7, 0.44], [8, 0.36]] as const) points[i] = { x, y: 0.4, visibility: 0.9 };
  const found = findPerson(points)!;
  assert.ok(Math.abs(found.x - 0.4) < 0.001);
  assert.ok(Math.abs(found.width - 0.2) < 0.001);
});

test('a lean reaches the edge of the court from any seat, and right is right', () => {
  const bodies = new Bodies();
  assert.equal(hold(bodies, [person(0.7)]), 0);
  assert.ok(hold(bodies, [person(0.7 - 0.13)], 1000)! > 3.8);
  assert.ok(hold(bodies, [person(0.7 + 0.13)], 2000)! < -3.8);
});

test('someone who steps far gets a wider range, so small moves stay small', () => {
  const bodies = new Bodies();
  hold(bodies, [person(0.5)]);
  assert.ok(hold(bodies, [person(0.1)], 1000)! > 3.8);
  assert.ok(hold(bodies, [person(0.4)], 2000)! < 1.5);
});

test('a passer-by does not take over, and centring starts afresh', () => {
  const bodies = new Bodies();
  hold(bodies, [person(0.9, 0.1), person(0.5, 0.25)]);
  assert.ok(Math.abs(hold(bodies, [person(0.95), person(0.5, 0.25)], 1000)!) < 0.1);
  bodies.centre();
  assert.equal(hold(bodies, [person(0.3)], 2000), 0);
  assert.equal(bodies.see([], 4000), null);
});
