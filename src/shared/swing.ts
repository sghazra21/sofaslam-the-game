// Degrees a second. Guesses until tried with real phones and arms.
const SWING = 320;
const FULL = 1100;
const REARM = 160;
const REST = 300;
const BUSY = 260;

/** Finds swings in a phone's rotation speed, and measures how much it moves. */
export class SwingDetector {
  private peak = 0;
  private peakAt = 0;
  private armed = true;
  private firedAt = -Infinity;
  private total = 0;
  private count = 0;

  /** Reports a swing as soon as it starts slowing down. Speed in degrees a second, time in milliseconds. */
  push(speed: number, time: number): { power: number; age: number } | null {
    this.total += speed;
    this.count++;
    if (!this.armed) {
      if (speed < REARM && time - this.firedAt > REST) this.armed = true;
      this.peak = 0;
      return null;
    }
    if (speed >= this.peak) {
      this.peak = speed;
      this.peakAt = time;
      return null;
    }
    if (this.peak < SWING) {
      if (speed < REARM) this.peak = 0;
      return null;
    }
    if (speed > this.peak * 0.85) return null;
    const power = Math.min(1, (this.peak - SWING) / (FULL - SWING));
    this.armed = false;
    this.firedAt = time;
    return { power, age: Math.min(1000, time - this.peakAt) };
  }

  /** Movement level from 0 to 1 since the last call. */
  activity(): number {
    const mean = this.count ? this.total / this.count : 0;
    this.total = this.count = 0;
    return Math.min(1, mean / BUSY);
  }
}
