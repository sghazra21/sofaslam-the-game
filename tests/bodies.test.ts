import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignBodies } from '../src/bodies.ts';

test('one player: stepping to their right moves them right, and the central person wins', () => {
  const [right] = assignBodies([0.3], [true, false]);
  assert.ok(right! > 1);
  assert.deepEqual(assignBodies([0.02, 0.5], [true, false]), [0, null]);
  assert.deepEqual(assignBodies([], [true, false]), [null, null]);
});

test('two players: each keeps their half of the room, whatever order they are seen in', () => {
  assert.deepEqual(assignBodies([0.25, 0.75], [true, true]), [0, 0]);
  assert.deepEqual(assignBodies([0.75, 0.25], [true, true]), [0, 0]);
  assert.deepEqual(assignBodies([0.25], [true, true]), [null, 0]);
  assert.deepEqual(assignBodies([0.75], [true, true]), [0, null]);
});
