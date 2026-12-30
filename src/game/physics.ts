export type Vec = { x: number; y: number; z: number };
/** `spin` runs from -1 (slice: floats, stays low) to 1 (topspin: dips, kicks up). */
export type Ball = { pos: Vec; vel: Vec; spin?: number };

export const COURT = { halfWidth: 4.115, halfLength: 11.885, service: 6.4, net: 0.95 };
export const RADIUS = 0.09;
const GRAVITY = 9.8;
const BOUNCE = 0.76;
const GRIP = 0.8;
/** Speed kept by a ball that drops steeply, so a lob sits up instead of running away. */
const STEEP_GRIP = 0.55;
/** Lowest height for hitting overhead. */
const OVERHEAD = 1.85;

const isSteep = (vel: Vec) => -vel.y > 0.75 * Math.hypot(vel.x, vel.z);
const pull = (spin: number) => GRAVITY * (1 + spin * (spin > 0 ? 0.2 : 0.35));

/** Moves the ball by dt. Returns true when it bounced. */
export function stepBall(ball: Ball, dt: number): boolean {
  const { pos, vel, spin = 0 } = ball;
  vel.y -= pull(spin) * dt;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;
  if (pos.y > RADIUS || vel.y >= 0) return false;
  pos.y = RADIUS;
  const grip = isSteep(vel) ? STEEP_GRIP : GRIP + 0.12 * spin;
  vel.y *= -BOUNCE * (1 + spin * (spin > 0 ? 0.05 : 0.22));
  vel.x *= grip;
  vel.z *= grip;
  return true;
}

/** Launch velocity that lands on (x, z) in about `time` seconds; slower and higher if the net is in the way. */
export function launch(from: Vec, x: number, z: number, time: number, spin = 0): Vec {
  const gravity = pull(spin);
  for (let t = time; ; t += 0.03) {
    const vel = {
      x: (x - from.x) / t,
      y: (RADIUS - from.y) / t + (gravity * t) / 2,
      z: (z - from.z) / t,
    };
    const atNet = -from.z / vel.z;
    const height = from.y + vel.y * atNet - (gravity * atNet * atNet) / 2;
    if (height >= COURT.net + 0.25 || t > 3) return vel;
  }
}

/** Where and when a player on `side` (+1 or -1) can best meet the ball, or null if it never gets there. */
export function intercept(ball: Ball, side: number, bounced: boolean): { time: number; pos: Vec } | null {
  const b = { ...ball, pos: { ...ball.pos }, vel: { ...ball.vel } };
  const dt = 1 / 120;
  let bounces = bounced ? 1 : 0;
  let last: { time: number; pos: Vec } | null = null;
  for (let time = 0; time < 4; time += dt) {
    const onSide = b.pos.z * side > 0.8;
    if (bounces === 1 && onSide) {
      last = { time, pos: { ...b.pos } };
      const comfortable = b.vel.y < 0 && b.pos.y < 1.15;
      if (comfortable || b.pos.z * side > COURT.halfLength + 2.2) return last;
    }
    if (stepBall(b, dt) && ++bounces > 1) return last;
  }
  return last;
}

/** Where and when a lobbed ball can first be hit overhead after its bounce, or null if it stays too low or flies too flat. */
export function overhead(ball: Ball, side: number): { time: number; pos: Vec } | null {
  const b = { ...ball, pos: { ...ball.pos }, vel: { ...ball.vel } };
  const dt = 1 / 120;
  let bounces = 0;
  for (let time = 0; time < 4; time += dt) {
    if (bounces === 1 && b.pos.z * side > 0.8 && b.pos.y >= OVERHEAD) return { time, pos: { ...b.pos } };
    const steep = isSteep(b.vel);
    if (stepBall(b, dt) && (++bounces > 1 || !steep)) return null;
  }
  return null;
}

export function inCourt(pos: Vec, side: number, serve: null | { fromX: number }): boolean {
  const depth = pos.z * side;
  if (depth < 0 || Math.abs(pos.x) > COURT.halfWidth + RADIUS) return false;
  if (!serve) return depth <= COURT.halfLength + RADIUS;
  return depth <= COURT.service + RADIUS && pos.x * serve.fromX <= RADIUS;
}
