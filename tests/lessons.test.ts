import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Lessons } from '../src/game/lessons.ts';
import type { Shot } from '../src/shared/racket.ts';

test('each lesson needs its own shot twice, then the lessons end', () => {
  const lessons = new Lessons(false);
  lessons.lean(-2);
  lessons.lean(2);
  const twice = (shot: Shot, aim: number) => {
    assert.ok(lessons.hit({ shot, aim }));
    assert.ok(lessons.hit({ shot, aim }));
  };
  twice('drive', 0);
  assert.equal(lessons.hit({ shot: 'drive', aim: 0.9 }), false, 'right does not pass the left lesson');
  assert.equal(lessons.hit({ shot: 'drive', aim: null }), false);
  twice('drive', -0.9);
  twice('drive', 0.9);
  assert.equal(lessons.hit({ shot: 'slice', aim: 0 }), false);
  twice('topspin', 0);
  twice('slice', 0);
  twice('lob', 0);
  assert.equal(lessons.current?.feed, 'lob');
  twice('smash', 0);
  assert.equal(lessons.current, undefined);
});

test('the first lesson wants a lean to each side', () => {
  const lessons = new Lessons(true);
  const { title } = lessons.current!;
  for (const body of [null, 0.2, -1.5, -1.6, 0]) lessons.lean(body);
  assert.equal(lessons.done, 1);
  lessons.lean(1.4);
  assert.notEqual(lessons.current!.title, title);
});
