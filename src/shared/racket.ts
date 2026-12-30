export const SHOTS = ['drive', 'topspin', 'slice', 'lob', 'smash'] as const;
export type Shot = (typeof SHOTS)[number];
/** What a swing asks for. Aim runs from -1 (player's left) to 1 (right); null when the phone cannot tell. */
export type Swing = { shot: Shot; aim: number | null };
export type Quat = [number, number, number, number];
type Vec3 = [number, number, number];

const DEG = Math.PI / 180;
/** Milliseconds before the fastest moment where a swing's path starts. */
const LEAD = 70;
const KEEP = 1200;
/** Angles above or below level, in degrees, where a swing becomes a spin shot, then a lob or smash. */
const SPIN = 22;
const STEEP = 62;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v: number) => Math.min(1, Math.max(-1, v));

/** The phone's right, top and screen directions in a world where the third number is up. Angles as in `deviceorientation`. */
function phoneAxes(alpha: number, beta: number, gamma: number): [Vec3, Vec3, Vec3] {
  const [ca, sa] = [Math.cos(alpha * DEG), Math.sin(alpha * DEG)];
  const [cb, sb] = [Math.cos(beta * DEG), Math.sin(beta * DEG)];
  const [cg, sg] = [Math.cos(gamma * DEG), Math.sin(gamma * DEG)];
  return [
    [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    [-sa * cb, ca * cb, sb],
    [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  ];
}

/** Follows how the phone is held. The phone is the racket: its top is the racket head, its screen the strings. */
export class Racket {
  private axes: [Vec3, Vec3, Vec3] | null = null;
  private forward: Vec3 | null = null;
  private path: { time: number; head: Vec3 }[] = [];

  get aimed() {
    return this.forward !== null;
  }

  push(alpha: number, beta: number, gamma: number, time: number) {
    this.axes = phoneAxes(alpha, beta, gamma);
    this.path.push({ time, head: this.axes[1] });
    while (this.path[0]!.time < time - KEEP) this.path.shift();
  }

  /** Takes the way the phone points now as "towards the screen". Works lying flat, tilted or upright. */
  aim() {
    if (!this.axes) return;
    const [, head, face] = this.axes;
    const [x, y] = [head[0] - face[0], head[1] - face[1]];
    const length = Math.hypot(x, y);
    if (length > 0.2) this.forward = [x / length, y / length, 0];
  }

  /** From world to the player's view: right, up, and back towards the player. */
  private view(v: Vec3): Vec3 {
    const f = this.forward!;
    return [dot(v, [f[1], -f[0], 0]), v[2], -dot(v, f)];
  }

  /** Reads the shot from the path of the racket head around the fastest moment. The ball goes the way the head moved. */
  shot(peakAt: number): Swing {
    const from = this.path.findLast((p) => p.time <= peakAt - LEAD) ?? this.path[0];
    const to = this.path.at(-1);
    if (!this.forward || !from || !to) return { shot: 'drive', aim: null };
    const [x, y, z] = this.view([to.head[0] - from.head[0], to.head[1] - from.head[1], to.head[2] - from.head[2]]);
    const length = Math.hypot(x, y, z);
    // Only the wrist rolled: nothing says where the ball should go.
    if (length < 0.1) return { shot: 'drive', aim: 0 };
    const aim = x / length;
    if (Math.hypot(x, y) < length * 0.35) return { shot: 'drive', aim };
    const angle = Math.atan2(y, Math.abs(x)) / DEG;
    if (Math.abs(angle) > STEEP) return { shot: angle > 0 ? 'lob' : 'smash', aim: clamp(aim * 2) };
    return { shot: angle > SPIN ? 'topspin' : angle < -SPIN ? 'slice' : 'drive', aim };
  }

  /** How to turn a racket whose head is +y and strings face +z, or null before aiming. */
  tilt(): Quat | null {
    if (!this.axes || !this.forward) return null;
    const [a, b, c] = this.axes.map((v) => this.view(v)) as [Vec3, Vec3, Vec3];
    const root = (v: number) => Math.sqrt(Math.max(0, v)) / 2;
    const w = root(1 + a[0] + b[1] + c[2]);
    const x = root(1 + a[0] - b[1] - c[2]);
    const y = root(1 - a[0] + b[1] - c[2]);
    const z = root(1 - a[0] - b[1] + c[2]);
    // Signs come from the largest part, so half turns stay correct.
    const big = Math.max(w, x, y, z);
    const s = (v: number, sign: number) => (sign < 0 ? -v : v);
    if (big === w) return [s(x, b[2] - c[1]), s(y, c[0] - a[2]), s(z, a[1] - b[0]), w];
    if (big === x) return [x, s(y, a[1] + b[0]), s(z, c[0] + a[2]), s(w, b[2] - c[1])];
    if (big === y) return [s(x, a[1] + b[0]), y, s(z, b[2] + c[1]), s(w, c[0] - a[2])];
    return [s(x, c[0] + a[2]), s(y, b[2] + c[1]), z, s(w, a[1] - b[0])];
  }
}
