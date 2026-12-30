import type { Quat } from './shared/racket.ts';

/** Sideways lean of the racket head, from 0 to 1, that still counts as upright. */
const REST = 0.3;
/** Lean that runs all the way: about 50 degrees. */
const FULL = 0.75;
/** Metres. Less than the court edge, so a full lean by mistake can still reach a ball down the middle. */
const EDGE = 3;
/** Change between two tilt messages that means a swing, not steering. */
const SWING = 0.2;
/** Milliseconds after a swing before the phone steers again. */
const SETTLE = 300;

/**
 * Moves a player by how their phone leans between swings. Motion sensors cannot tell where a phone is in the room,
 * only how it is held. Returns metres to the player's right, or null when upright, so the player runs by themselves.
 */
export class Steering {
  private last: number | null = null;
  private swungAt = -Infinity;
  private lane: number | null = null;

  steer([x, y, z, w]: Quat, now: number): number | null {
    // Where the racket head (+y) points, to the player's right.
    const lean = 2 * (x * y - w * z);
    if (this.last !== null && Math.abs(lean - this.last) > SWING) this.swungAt = now;
    this.last = lean;
    if (now - this.swungAt >= SETTLE) {
      const amount = Math.min(1, (Math.abs(lean) - REST) / (FULL - REST));
      this.lane = amount > 0 ? Math.sign(lean) * amount * EDGE : null;
    }
    return this.lane;
  }
}
