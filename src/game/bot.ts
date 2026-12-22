export type Level = 'easy' | 'medium' | 'hard';

export type BotSkill = {
  /** Seconds before it starts running. */
  reaction: number;
  /** Running speed, metres a second. */
  speed: number;
  /** Largest timing error, seconds. */
  timing: number;
  power: [number, number];
  /** Chance of not swinging at all. */
  miss: number;
};

export const BOTS: Record<Level, BotSkill> = {
  easy: { reaction: 0.4, speed: 4.2, timing: 0.2, power: [0.05, 0.35], miss: 0.16 },
  medium: { reaction: 0.24, speed: 5.6, timing: 0.15, power: [0.3, 0.7], miss: 0.07 },
  hard: { reaction: 0.1, speed: 7.2, timing: 0.12, power: [0.6, 1], miss: 0.015 },
};
