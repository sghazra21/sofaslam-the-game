import type { Swing } from '../shared/racket.ts';
import type { Feed } from './match.ts';

type Lesson = { title: string; how: string; feed?: Feed; hit?: (swing: Swing) => boolean };

/** Metres from the middle that count as a lean. */
const LEAN = 1;
/** How far to one side, from 0 to 1, a shot must be aimed. */
const SIDE = 0.35;

const HEAD_LESSON: Lesson = { title: 'Move', how: 'Lean your head left, then right. Your player runs with you.' };
const PHONE_LESSON: Lesson = { title: 'Move', how: 'Hold the phone up, then lean it left and right. Your player runs that way. Upright, they run by themselves.' };
const SHOT_LESSONS: Lesson[] = [
  { title: 'Hit the ball', how: 'Swing when the ring around the ball closes. Any swing counts.', hit: () => true },
  { title: 'Send it left', how: 'Swing across your body, from right to left.', hit: ({ aim }) => aim !== null && aim < -SIDE },
  { title: 'Send it right', how: 'Swing across your body, from left to right.', hit: ({ aim }) => aim !== null && aim > SIDE },
  { title: 'Topspin', how: 'Swing across and upwards. The ball dips, then jumps forward.', hit: ({ shot }) => shot === 'topspin' },
  { title: 'Slice', how: 'Swing across and downwards. The ball floats and stays low.', hit: ({ shot }) => shot === 'slice' },
  { title: 'Lob', how: 'Swing straight up to send it high over the other player.', hit: ({ shot }) => shot === 'lob' },
  { title: 'Smash', how: 'Wait for the high ball, then swing straight down.', feed: 'lob', hit: ({ shot }) => shot === 'smash' },
];

/** The tutorial: one skill at a time, each done twice. */
// shortcut: teaches player 1 only, teach both when two people want to learn together.
export class Lessons {
  static readonly GOAL = 2;
  done = 0;
  private list: Lesson[];
  private at = 0;
  private side = 0;

  constructor(webcam: boolean) {
    this.list = [webcam ? HEAD_LESSON : PHONE_LESSON, ...SHOT_LESSONS];
  }

  /** Undefined when every lesson is finished. */
  get current(): Lesson | undefined {
    return this.list[this.at];
  }

  get place() {
    return `${this.at + 1} of ${this.list.length}`;
  }

  /** Returns whether the hit was what the lesson asks for. */
  hit(swing: Swing) {
    if (!this.current?.hit?.(swing)) return false;
    this.count();
    return true;
  }

  lean(body: number | null) {
    if (this.current !== this.list[0] || body === null || Math.abs(body) < LEAN || Math.sign(body) === this.side) return;
    this.side = Math.sign(body);
    this.count();
  }

  skip() {
    this.at++;
    this.done = 0;
  }

  private count() {
    if (++this.done === Lessons.GOAL) this.skip();
  }
}
