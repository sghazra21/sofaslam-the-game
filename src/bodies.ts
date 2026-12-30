/** One person in the webcam picture: sideways position (0 left edge, 1 right edge) and shoulder width. */
export type Person = { x: number; width: number };
type Point = { x: number; y: number; visibility?: number };

const HEAD = [0, 2, 5, 7, 8];
const SHOULDERS = [11, 12];
const HIPS = [23, 24];

/** Finds a person from whatever is visible: head first, because leaning on a sofa moves it most, then shoulders, then hips. */
export function findPerson(points: Point[]): Person | null {
  const visible = (ids: number[]) =>
    ids.flatMap((i) => {
      const p = points[i];
      return p && (p.visibility ?? 1) > 0.5 && p.x > -0.05 && p.x < 1.05 ? [p.x] : [];
    });
  const head = visible(HEAD);
  const shoulders = visible(SHOULDERS);
  const hips = visible(HIPS);
  const body = [head, shoulders, hips].find((xs) => xs.length > 0);
  if (!body) return null;
  const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
  // Heads are about 0.4 and hips 0.7 of the shoulder width.
  const width = shoulders.length === 2 ? spread(shoulders) : head.length > 1 ? spread(head) / 0.4 : spread(hips) / 0.7;
  return { x: body.reduce((a, b) => a + b) / body.length, width: Math.min(0.5, Math.max(0.08, width)) };
}

/** Shoulder widths of movement that always reach the edge of the court. About one lean on a sofa. */
const LEAN = 0.6;
/** Seconds until a learned wide range is mostly forgotten, for a player who sits down after standing. */
const FORGET = 20;
const EDGE = 4;

type Track = { centre: number; x: number; width: number; range: number; at: number };

/**
 * Turns people in the picture into metres to each player's right. Each player's resting place is their centre, and
 * the range grows with how far they really move, so leaning on a sofa and stepping across a room both cover the court.
 * The camera faces the players, so its picture is flipped: whoever is on the left of the room is player 1.
 */
export class Bodies {
  private tracks: [Track | null, Track | null] = [null, null];

  /** Forget the resting places; wherever each player is next seen becomes their centre. */
  centre() {
    this.tracks = [null, null];
  }

  see(people: Person[], duo: boolean, now: number): [number | null, number | null] {
    const [first, second] = this.assign(people, duo);
    return [this.follow(0, first, now), this.follow(1, second, now)];
  }

  private assign(people: Person[], duo: boolean): [Person | undefined, Person | undefined] {
    if (!duo) {
      const known = this.tracks[0];
      // At first the player is the largest person; after that, whoever is nearest to where they were.
      const score = (p: Person) => (known ? Math.abs(p.x - known.x) : -p.width);
      return [[...people].sort((a, b) => score(a) - score(b))[0], undefined];
    }
    const sorted = [...people].sort((a, b) => b.x - a.x);
    if (sorted.length > 1) return [sorted[0], sorted[1]];
    const only = sorted[0];
    if (!only) return [undefined, undefined];
    const middle = ((this.tracks[0]?.centre ?? 0.75) + (this.tracks[1]?.centre ?? 0.25)) / 2;
    return only.x >= middle ? [only, undefined] : [undefined, only];
  }

  private follow(slot: 0 | 1, person: Person | undefined, now: number): number | null {
    if (!person) return null;
    let t = this.tracks[slot];
    if (!t) t = this.tracks[slot] = { centre: person.x, x: person.x, width: person.width, range: 0, at: now };
    const dt = Math.min(0.5, (now - t.at) / 1000);
    t.at = now;
    t.x += (person.x - t.x) * (1 - Math.exp(-dt / 0.06));
    t.width += (person.width - t.width) * (1 - Math.exp(-dt / 2));
    const moved = t.centre - t.x;
    t.range = Math.max(LEAN * t.width, Math.abs(moved), t.range * Math.exp(-dt / FORGET));
    return (moved / t.range) * EDGE;
  }
}
