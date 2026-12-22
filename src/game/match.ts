import { BOTS, type Level } from './bot.ts';
import { COURT, inCourt, intercept, launch, stepBall, type Ball, type Vec } from './physics.ts';

export type Slot = 0 | 1;
export type Phase = 'serve' | 'toss' | 'rally' | 'point' | 'over';
export type Stroke = 'forehand' | 'backhand' | 'serve';
export type Reason = 'winner' | 'out' | 'net';

export type GameEvent =
  | { type: 'cue'; slot: Slot; in: number }
  | { type: 'toss'; slot: Slot }
  | { type: 'swing'; slot: Slot; stroke: Stroke }
  | { type: 'hit'; slot: Slot; power: number; timing: number; pos: Vec }
  | { type: 'bounce'; pos: Vec; speed: number }
  | { type: 'net'; pos: Vec }
  | { type: 'point'; slot: Slot; reason: Reason }
  | { type: 'over'; slot: Slot };

export type Player = {
  side: 1 | -1;
  pos: { x: number; z: number };
  vel: { x: number; z: number };
  bot: Level | null;
  /** Aim held on the keyboard: -1 left, 1 right, as that player sees it. */
  aim: number;
  /** Body position from the webcam in metres, or null to run automatically. */
  body: number | null;
};

const DT = 1 / 120;
export const HOME = COURT.halfLength + 0.7;
export const TOSS = 0.55;
const EARLY = 0.36;
const LATE = 0.24;
const REACH = 1.9;
/** How far to the racket side of the body the ball is met. */
const ARM = 0.75;
const RUN = 6.8;
const COOLDOWN = 0.35;

export const hasWon = (mine: number, theirs: number) => mine >= 7 && mine - theirs >= 2;
/** First server takes one point, then the serve changes every two. */
export const serverFor = (total: number, first: Slot): Slot => ((Math.floor((total + 1) / 2) + first) % 2) as Slot;
const other = (slot: Slot): Slot => (slot === 0 ? 1 : 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Match {
  phase: Phase = 'serve';
  score: [number, number] = [0, 0];
  server: Slot;
  rally = 0;
  longest = 0;
  time = 0;
  ball: Ball = { pos: { x: 0, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 0 } };
  /** Who has to play the ball next. */
  receiver: Slot = 1;
  /** Planned meeting point for the receiver, with its absolute time. */
  meet: { time: number; pos: Vec } | null = null;
  players: [Player, Player];

  private events: GameEvent[] = [];
  private phaseTime = 0;
  private leftover = 0;
  private bounces = 0;
  private serving = false;
  private serveX = 1;
  private swing: { at: number; power: number } | null = null;
  private lastSwing = [-9, -9];
  private servePower = 0;
  private botSwing: { at: number; power: number; ready: number } | null = null;
  private random: () => number;
  private first: Slot;

  constructor(bots: [Level | null, Level | null], random: () => number = Math.random, first: Slot = 0) {
    this.random = random;
    this.first = first;
    this.server = first;
    const player = (side: 1 | -1, bot: Level | null): Player => ({
      side, bot, pos: { x: 0, z: side * HOME }, vel: { x: 0, z: 0 }, aim: 0, body: null,
    });
    this.players = [player(1, bots[0]), player(-1, bots[1])];
    this.startServe();
  }

  /** A swing by a person. `age` is how many seconds ago it really happened. */
  swingBy(slot: Slot, power: number, age = 0) {
    if (this.players[slot].bot) return;
    this.trySwing(slot, power, age);
  }

  update(dt: number): GameEvent[] {
    // A hidden tab can report a huge gap; never simulate more than a tenth of a second.
    this.leftover += Math.min(dt, 0.1);
    while (this.leftover >= DT) {
      this.leftover -= DT;
      this.step();
    }
    const out = this.events;
    this.events = [];
    return out;
  }

  private trySwing(slot: Slot, power: number, age: number) {
    if (this.time - this.lastSwing[slot]! < COOLDOWN) return;
    const at = this.time - clamp(age, 0, 0.2);
    if (this.phase === 'serve' && slot === this.server) {
      if (this.phaseTime < 0.6) return;
      this.lastSwing[slot] = this.time;
      this.servePower = power;
      this.phase = 'toss';
      this.phaseTime = 0;
      this.events.push({ type: 'toss', slot });
      return;
    }
    this.lastSwing[slot] = this.time;
    const stroke = this.strokeFor(slot);
    if (this.phase === 'rally' && slot === this.receiver && this.meet && !this.swing) {
      const early = this.meet.time - at;
      if (early <= EARLY && early >= -LATE) {
        this.swing = { at, power };
        this.events.push({ type: 'swing', slot, stroke });
        return;
      }
    }
    this.events.push({ type: 'swing', slot, stroke });
  }

  strokeFor(slot: Slot): Stroke {
    const p = this.players[slot];
    const x = this.meet && slot === this.receiver ? this.meet.pos.x : this.ball.pos.x;
    return (x - p.pos.x) * p.side >= -0.1 ? 'forehand' : 'backhand';
  }

  private step() {
    this.time += DT;
    this.phaseTime += DT;
    this.movePlayers();
    if (this.phase === 'serve') this.stepServe();
    else if (this.phase === 'toss') this.stepToss();
    else if (this.phase === 'rally') this.stepRally();
    else {
      if (this.ball.pos.y > 0.1 || Math.abs(this.ball.vel.y) > 0.5) stepBall(this.ball, DT);
      if (this.phase === 'point' && this.phaseTime > 2.1) this.startServe();
    }
  }

  private startServe() {
    const total = this.score[0] + this.score[1];
    this.server = serverFor(total, this.first);
    this.receiver = other(this.server);
    this.phase = 'serve';
    this.phaseTime = 0;
    this.rally = 0;
    this.meet = null;
    this.swing = null;
    this.botSwing = null;
    // Right-hand court, seen by the server, on even points.
    this.serveX = (total % 2 === 0 ? 1 : -1) * this.players[this.server].side;
    this.holdBall();
  }

  private holdBall() {
    const p = this.players[this.server];
    this.ball.pos = { x: p.pos.x - 0.35 * p.side, y: 1.05, z: p.pos.z - 0.3 * p.side };
    this.ball.vel = { x: 0, y: 0, z: 0 };
  }

  private stepServe() {
    this.holdBall();
    const bot = this.players[this.server].bot;
    if (bot && this.phaseTime > 1.3) this.trySwing(this.server, this.botPower(bot), 0);
  }

  private stepToss() {
    const p = this.players[this.server];
    const t = Math.min(1, this.phaseTime / TOSS);
    // Rises past the contact point, then drops onto the racket.
    this.ball.pos = {
      x: p.pos.x + (-0.35 + 0.6 * t) * p.side,
      y: 1.05 + 5.2 * t - 3.75 * t * t,
      z: p.pos.z - (0.3 + 0.3 * t) * p.side,
    };
    if (t < 1) return;
    this.serving = true;
    this.phase = 'rally';
    const box = -Math.sign(this.serveX);
    const x = box * (1 + this.random() * 2.4);
    const z = -p.side * (4 + this.random() * 1.9);
    this.shoot(this.server, x, z, 1.05 - 0.35 * this.servePower, this.servePower, 0);
  }

  private shoot(slot: Slot, x: number, z: number, time: number, power: number, timing: number) {
    this.ball.vel = launch(this.ball.pos, x, z, time);
    this.receiver = other(slot);
    this.bounces = 0;
    this.swing = null;
    this.rally++;
    this.longest = Math.max(this.longest, this.rally);
    this.events.push({ type: 'hit', slot, power, timing, pos: { ...this.ball.pos } });
    this.plan();
    if (this.meet) this.events.push({ type: 'cue', slot: this.receiver, in: this.meet.time - this.time });
    const bot = this.players[this.receiver].bot;
    this.botSwing = null;
    if (bot && this.meet) {
      const skill = BOTS[bot];
      const wobble = (this.random() + this.random() - 1) * skill.timing;
      const misses = this.random() < skill.miss;
      this.botSwing = {
        ready: this.time + skill.reaction,
        at: misses ? Infinity : this.meet.time + wobble,
        power: this.botPower(bot),
      };
    }
  }

  private botPower(level: Level) {
    const [lo, hi] = BOTS[level].power;
    return lo + this.random() * (hi - lo);
  }

  private plan() {
    const found = intercept(this.ball, this.players[this.receiver].side, this.bounces > 0);
    this.meet = found && { time: this.time + found.time, pos: found.pos };
  }

  private stepRally() {
    const ball = this.ball;
    const before = ball.pos.z;
    const bounced = stepBall(ball, DT);
    const hitter = other(this.receiver);
    if (before * ball.pos.z <= 0 && before !== 0 && ball.pos.y < COURT.net) {
      ball.pos.z = Math.sign(before) * 0.12;
      ball.vel = { x: ball.vel.x * 0.1, y: 0, z: Math.sign(before) * 0.7 };
      this.events.push({ type: 'net', pos: { ...ball.pos } });
      this.award(this.receiver, 'net');
      return;
    }
    if (bounced) {
      this.events.push({ type: 'bounce', pos: { ...ball.pos }, speed: Math.hypot(ball.vel.x, ball.vel.z) });
      this.bounces++;
      if (this.bounces === 1) {
        const serve = this.serving ? { fromX: this.serveX } : null;
        this.serving = false;
        if (!inCourt(ball.pos, this.players[this.receiver].side, serve)) {
          this.award(this.receiver, 'out');
          return;
        }
      } else {
        this.award(hitter, 'winner');
        return;
      }
    }
    const bot = this.botSwing;
    if (bot && this.time >= bot.at) {
      this.botSwing = null;
      this.trySwing(this.receiver, bot.power, 0);
    }
    this.tryHit();
  }

  private tryHit() {
    if (!this.swing || !this.meet || this.bounces !== 1 || this.time < this.meet.time - 0.02) return;
    const slot = this.receiver;
    const p = this.players[slot];
    const gap = Math.hypot(this.ball.pos.x - p.pos.x, (this.ball.pos.z - p.pos.z) * 0.45);
    const { at, power } = this.swing;
    const timing = clamp(at - this.meet.time, -EARLY, LATE);
    if (gap > REACH) {
      this.swing = null;
      return;
    }
    // Early swings pull the ball to the hitter's left, late ones push it right.
    const pull = p.aim || clamp(timing / 0.2, -1, 1);
    const wild = Math.max(0, Math.abs(timing) - 0.15) * 9;
    const x = pull * p.side * 2.9 + (this.random() - 0.5) * (1 + wild);
    const depth = 7.2 + power * 2.6 + (this.random() - 0.5) * (1.6 + wild * 1.6);
    this.shoot(slot, x, -p.side * depth, 1.45 - 0.6 * power, power, timing);
  }

  private award(slot: Slot, reason: Reason) {
    this.score[slot]++;
    this.serving = false;
    this.meet = null;
    this.swing = null;
    this.botSwing = null;
    this.phaseTime = 0;
    this.events.push({ type: 'point', slot, reason });
    if (hasWon(this.score[slot], this.score[other(slot)])) {
      this.phase = 'over';
      this.events.push({ type: 'over', slot });
    } else this.phase = 'point';
  }

  private movePlayers() {
    for (const slot of [0, 1] as const) {
      const p = this.players[slot];
      let x = 0;
      let z = p.side * HOME;
      let speed = p.bot ? BOTS[p.bot].speed : RUN;
      const starting = this.phase === 'serve' || this.phase === 'toss';
      if (starting) x = slot === this.server ? this.serveX * 1.1 : -this.serveX * 2.2;
      const chasing = this.phase === 'rally' && slot === this.receiver && this.meet;
      if (chasing && this.meet) {
        const { pos } = this.meet;
        // Stand beside the ball, on whichever side is nearer.
        const forehand = pos.x - ARM * p.side;
        const backhand = pos.x + ARM * p.side;
        x = Math.abs(forehand - p.pos.x) <= Math.abs(backhand - p.pos.x) + 0.8 ? forehand : backhand;
        z = clamp(pos.z * p.side + 0.35, 2, HOME + 2.6) * p.side;
        if (p.bot && this.botSwing && this.time < this.botSwing.ready) speed = 0;
      }
      if (p.body !== null && !starting) x = chasing ? p.body * p.side * 0.6 + x * 0.4 : p.body * p.side;
      if (this.phase === 'point' || this.phase === 'over') speed *= 0.25;
      const dx = x - p.pos.x;
      const dz = z - p.pos.z;
      const distance = Math.hypot(dx, dz);
      const wanted = Math.min(speed, distance * 7);
      const vx = distance > 0.01 ? (dx / distance) * wanted : 0;
      const vz = distance > 0.01 ? (dz / distance) * wanted : 0;
      const ease = 1 - Math.exp(-DT * 14);
      p.vel.x += (vx - p.vel.x) * ease;
      p.vel.z += (vz - p.vel.z) * ease;
      p.pos.x += p.vel.x * DT;
      p.pos.z += p.vel.z * DT;
    }
  }
}
