export type Slot = 0 | 1;

/** What the PC is showing. It decides what the phone's button does. */
const SCREENS = ['menu', 'play', 'paused', 'over'] as const;
export type Screen = (typeof SCREENS)[number];

/**
 * Phone to server. `age` is milliseconds since the fastest moment of the swing.
 * `press` names the screen the player was answering, so a late or double press does nothing.
 */
export type PhoneMessage =
  | { type: 'swing'; power: number; age: number }
  | { type: 'active'; level: number }
  | { type: 'press'; screen: Screen };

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

const isScreen = (v: unknown): v is Screen => SCREENS.includes(v as Screen);

export function readPhoneMessage(text: string): PhoneMessage | null {
  const m = parse(text);
  if (m?.type === 'swing' && within(m.power, 0, 1) && within(m.age, 0, 1000)) {
    return { type: 'swing', power: m.power, age: m.age };
  }
  if (m?.type === 'active' && within(m.level, 0, 1)) return { type: 'active', level: m.level };
  if (m?.type === 'press' && isScreen(m.screen)) return { type: 'press', screen: m.screen };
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
