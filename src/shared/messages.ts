import { SHOTS, type Quat, type Shot, type Swing } from './racket.ts';

export type Slot = 0 | 1;

/** What the PC is showing. It decides what the phone's buttons do. */
const SCREENS = ['menu', 'learn', 'play', 'paused', 'over'] as const;
export type Screen = (typeof SCREENS)[number];

/**
 * Phone to server. `age` is milliseconds since the fastest moment of the swing.
 * `press` names the screen the player was answering, so a late or double press does nothing.
 * `alt` is the second button: learn from the menu, back to the menu from anywhere else.
 * `tilt` is how the racket is held, so the one on screen can copy it.
 */
export type PhoneMessage =
  | ({ type: 'swing'; power: number; age: number } & Swing)
  | { type: 'tilt'; q: Quat }
  | { type: 'active'; level: number }
  | { type: 'press'; screen: Screen; alt: boolean };

/** PC page to server, passed on to one phone. */
export type HostMessage =
  | { type: 'cue'; slot: Slot; in: number }
  | { type: 'hit'; slot: Slot }
  | { type: 'end'; slot: Slot }
  | { type: 'screen'; slot: Slot; screen: Screen };

/** Server to PC page. The server adds network delay to `age`. */
export type ServerMessage =
  | { type: 'room'; tokens: [string, string]; resume: string; phoneBase: string | null }
  | { type: 'phone'; slot: Slot; connected: boolean }
  | ({ slot: Slot } & PhoneMessage);

function parse(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const within = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;

const isShot = (v: unknown): v is Shot => SHOTS.includes(v as Shot);

// A little over 1 allows for rounding on the phone.
const isQuat = (v: unknown): v is Quat => Array.isArray(v) && v.length === 4 && v.every((n) => within(n, -1.01, 1.01));

const isScreen = (v: unknown): v is Screen => SCREENS.includes(v as Screen);

export function readPhoneMessage(text: string): PhoneMessage | null {
  const m = parse(text);
  if (m?.type === 'swing' && within(m.power, 0, 1) && within(m.age, 0, 1000) && isShot(m.shot)
    && (m.aim === null || within(m.aim, -1, 1))) {
    return { type: 'swing', power: m.power, age: m.age, shot: m.shot, aim: m.aim };
  }
  if (m?.type === 'tilt' && isQuat(m.q)) return { type: 'tilt', q: m.q };
  if (m?.type === 'active' && within(m.level, 0, 1)) return { type: 'active', level: m.level };
  if (m?.type === 'press' && isScreen(m.screen)) return { type: 'press', screen: m.screen, alt: m.alt === true };
  return null;
}

export function readHostMessage(text: string): HostMessage | null {
  const m = parse(text);
  if (!m || (m.slot !== 0 && m.slot !== 1)) return null;
  if (m.type === 'cue' && within(m.in, 0, 10)) return { type: 'cue', slot: m.slot, in: m.in };
  if (m.type === 'hit' || m.type === 'end') return { type: m.type, slot: m.slot };
  if (m.type === 'screen' && isScreen(m.screen)) return { type: 'screen', slot: m.slot, screen: m.screen };
  return null;
}
