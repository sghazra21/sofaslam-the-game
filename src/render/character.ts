import * as THREE from 'three';
import type { Stroke } from '../game/match.ts';
import { part, toon } from './toon.ts';

export type Look = { body: 'male' | 'female'; shirt: number; trim: number; skin: number; hair: number };
export type Mood = 'play' | 'celebrate' | 'lose';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const UPPER_ARM = 0.29;
const FOREARM = 0.29;
const THIGH = 0.36;
const SHIN = 0.36;
const HIP = 0.74;

type Key = { hand: THREE.Vector3; racket: THREE.Vector3; twist: number };
type Swing = { back: Key; contact: Key; follow: Key };

// Characters face -z, so their right hand is at +x.
const SWINGS: Record<Stroke, Swing> = {
  forehand: {
    back: { hand: V(0.55, 1.05, 0.38), racket: V(0.35, 0.75, 0.55), twist: -1 },
    contact: { hand: V(0.5, 0.95, -0.36), racket: V(1, 0.12, -0.12), twist: 0.1 },
    follow: { hand: V(-0.22, 1.42, -0.34), racket: V(-0.65, 0.55, 0.5), twist: 0.85 },
  },
  backhand: {
    back: { hand: V(-0.36, 1.02, 0.2), racket: V(-0.4, 0.75, 0.5), twist: 1.1 },
    contact: { hand: V(-0.34, 0.95, -0.44), racket: V(-1, 0.12, -0.12), twist: 0.25 },
    follow: { hand: V(0.58, 1.4, -0.28), racket: V(0.7, 0.65, 0.2), twist: -0.7 },
  },
  serve: {
    back: { hand: V(0.42, 1.38, 0.3), racket: V(-0.1, -0.6, 0.75), twist: -0.7 },
    contact: { hand: V(0.26, 1.78, -0.16), racket: V(0.05, 1, -0.15), twist: 0.2 },
    follow: { hand: V(-0.28, 0.72, -0.42), racket: V(-0.5, -0.6, 0.3), twist: 0.8 },
  },
};
const READY: Key = { hand: V(0.2, 0.98, -0.4), racket: V(-0.45, 0.75, -0.35), twist: 0 };

const ease = (t: number) => t * t * (3 - 2 * t);
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Middle joint of a two-part limb, bent towards `pole`. Moves `end` closer if it is out of reach. */
function bend(start: THREE.Vector3, end: THREE.Vector3, a: number, b: number, pole: THREE.Vector3) {
  const dir = end.clone().sub(start);
  const reach = Math.min(dir.length(), (a + b) * 0.995);
  dir.normalize();
  end.copy(start).addScaledVector(dir, reach);
  const along = (a * a - b * b + reach * reach) / (2 * reach || 1);
  const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return start.clone().addScaledVector(dir, along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along)));
}

function stretch(mesh: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, to.clone().sub(from).normalize());
}

function buildRacket(color: number) {
  const racket = new THREE.Group();
  const grip = part(new THREE.CylinderGeometry(0.022, 0.026, 0.24, 10), toon(0x3a3150));
  grip.position.y = 0.06;
  const frame = part(new THREE.TorusGeometry(0.15, 0.018, 8, 28), toon(color));
  frame.scale.y = 1.2;
  frame.position.y = 0.4;
  const throat = part(new THREE.CylinderGeometry(0.03, 0.018, 0.08, 8), toon(color));
  throat.position.y = 0.2;
  const lines: THREE.Vector3[] = [];
  for (let i = -4; i <= 4; i++) {
    const o = i * 0.031;
    const w = Math.sqrt(Math.max(0, 0.145 ** 2 - o * o));
    lines.push(V(o, 0.4 - w * 1.2, 0), V(o, 0.4 + w * 1.2, 0), V(-w, 0.4 + o * 1.2, 0), V(w, 0.4 + o * 1.2, 0));
  }
  racket.add(grip, frame, throat, new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0xffffff }),
  ));
  return racket;
}

export class Character {
  readonly root = new THREE.Group();
  mood: Mood = 'play';
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private eyes = new THREE.Group();
  private tail: THREE.Object3D | null = null;
  private pelvis: THREE.Mesh;
  private racket: THREE.Group;
  private arms: THREE.Mesh[][] = [];
  private legs: THREE.Mesh[][] = [];
  private hands: THREE.Mesh[] = [];
  private shoes: THREE.Mesh[] = [];
  private shoulder: number;

  private time = Math.random() * 10;
  private stride = 0;
  private pace = 0;
  private hand = READY.hand.clone();
  /** How the player's phone is held: the racket follows it between swings. */
  tilt: THREE.Quaternion | null = null;
  private held = 0;
  private aim = READY.racket.clone();
  private left = V(-0.2, 1, -0.4);
  private twist = 0;
  private swing: { stroke: Stroke; at: number; contact: number; height: number } | null = null;

  constructor(look: Look) {
    const male = look.body === 'male';
    this.shoulder = male ? 0.25 : 0.2;
    const skin = toon(look.skin);
    const shirt = toon(look.shirt);
    const trim = toon(look.trim);
    const hair = toon(look.hair);
    const white = toon(0xffffff);
    const dark = new THREE.MeshBasicMaterial({ color: 0x241a38 });

    const chest = part(new THREE.CapsuleGeometry(male ? 0.19 : 0.16, 0.24, 8, 20), shirt);
    chest.scale.set(1.12, 1, 0.86);
    chest.position.y = 0.26;
    const stripe = part(new THREE.CylinderGeometry(male ? 0.196 : 0.166, male ? 0.196 : 0.166, 0.06, 20), trim, false);
    stripe.scale.set(1.12, 1, 0.86);
    stripe.position.y = 0.26;
    const neck = part(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 12), skin, false);
    neck.position.y = 0.52;
    this.torso.add(chest, stripe, neck, this.head);
    this.head.position.y = 0.78;

    const skull = part(new THREE.SphereGeometry(0.25, 28, 22), skin);
    skull.scale.set(1, 1.02, 0.96);
    this.head.add(skull);
    for (const x of [-1, 1]) {
      const eye = part(new THREE.SphereGeometry(0.062, 16, 12), white, false);
      eye.scale.set(0.85, 1.25, 0.5);
      eye.position.set(x * 0.09, 0.03, -0.215);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), dark);
      pupil.scale.set(0.9, 1.25, 0.5);
      pupil.position.set(x * 0.084, 0.025, -0.24);
      this.eyes.add(eye, pupil);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(male ? 0.014 : 0.009, 0.07, 4, 8), hair);
      brow.rotation.z = Math.PI / 2 + x * 0.15;
      brow.position.set(x * 0.095, 0.135, -0.215);
      const ear = part(new THREE.SphereGeometry(0.05, 12, 10), skin);
      ear.position.set(x * 0.245, 0, 0);
      this.head.add(brow, ear);
    }
    const nose = part(new THREE.SphereGeometry(0.03, 12, 10), skin, false);
    nose.position.set(0, -0.03, -0.25);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.011, 6, 16, Math.PI), dark);
    mouth.rotation.z = Math.PI;
    mouth.position.set(0, -0.09, -0.222);
    this.head.add(this.eyes, nose, mouth);

    const cap = part(new THREE.SphereGeometry(0.268, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), hair);
    cap.rotation.x = 0.42;
    cap.position.y = 0.025;
    this.head.add(cap);
    const band = part(new THREE.TorusGeometry(0.25, 0.026, 8, 32), trim, false);
    band.rotation.x = Math.PI / 2 + 0.2;
    band.position.y = 0.1;
    this.head.add(band);
    if (male) {
      for (let i = 0; i < 5; i++) {
        const tuft = part(new THREE.ConeGeometry(0.075, 0.17, 8), hair);
        tuft.position.set((i - 2) * 0.075, 0.27 - Math.abs(i - 2) * 0.025, -0.07);
        tuft.rotation.set(-0.5, 0, -(i - 2) * 0.25);
        this.head.add(tuft);
      }
    } else {
      this.tail = new THREE.Group();
      this.tail.position.set(0, 0.13, 0.25);
      const bobble = part(new THREE.SphereGeometry(0.05, 12, 10), trim);
      const lock = part(new THREE.CapsuleGeometry(0.075, 0.24, 6, 14), hair);
      lock.position.set(0, -0.16, 0.06);
      this.tail.add(bobble, lock);
      this.head.add(this.tail);
    }

    if (male) {
      this.pelvis = part(new THREE.CapsuleGeometry(0.165, 0.06, 6, 18), trim);
      this.pelvis.scale.set(1.15, 1, 0.9);
    } else {
      this.pelvis = part(new THREE.CylinderGeometry(0.15, 0.29, 0.24, 22), trim);
    }

    const limb = (radius: number, length: number, material: THREE.Material) => {
      const mesh = part(new THREE.CapsuleGeometry(radius, length, 5, 12), material);
      this.root.add(mesh);
      return mesh;
    };
    for (let i = 0; i < 2; i++) {
      this.arms.push([limb(male ? 0.062 : 0.05, UPPER_ARM, shirt), limb(male ? 0.052 : 0.044, FOREARM, skin)]);
      this.legs.push([limb(male ? 0.088 : 0.07, THIGH, male ? trim : skin), limb(male ? 0.066 : 0.056, SHIN, skin)]);
      const fist = part(new THREE.SphereGeometry(0.072, 14, 12), skin);
      const shoe = part(new THREE.CapsuleGeometry(0.075, 0.13, 6, 14).rotateX(Math.PI / 2).translate(0, 0, -0.05), white);
      this.hands.push(fist);
      this.shoes.push(shoe);
      this.root.add(fist, shoe);
    }
    this.racket = buildRacket(look.shirt);
    this.root.add(this.torso, this.pelvis, this.racket);
  }

  /** Starts a swing whose contact comes in `contactIn` seconds, with the ball at `height`. */
  startSwing(stroke: Stroke, contactIn: number, height: number) {
    this.swing = { stroke, at: this.time, contact: this.time + Math.max(0.05, contactIn), height };
  }

  /**
   * vx, vz: velocity in the character's own directions (x right, -z forward).
   * prepare: 0 to 1, how far the racket is drawn back for `stroke`.
   */
  update(dt: number, vx: number, vz: number, stroke: Stroke, prepare: number, gaze: number, tossing = 0) {
    this.time += dt;
    const t = this.time;
    const speed = Math.hypot(vx, vz);
    this.pace += (Math.min(1, speed / 5) - this.pace) * damp(10, dt);
    this.stride += dt * (5 + speed * 2.1);
    const playing = this.mood === 'play';
    const jump = this.mood === 'celebrate' ? Math.abs(Math.sin(t * 6)) * 0.32 : 0;
    const slump = this.mood === 'lose' ? 1 : 0;

    // Racket arm
    let target: Key = READY;
    let rate = 12;
    const swing = this.swing;
    if (swing) {
      const keys = SWINGS[swing.stroke];
      const wait = swing.contact - t;
      if (wait > 0.13) {
        target = keys.back;
        rate = 18;
      } else {
        const before = wait > 0;
        const k = before ? 1 - wait / 0.13 : Math.min(1, -wait / 0.24);
        const [from, to] = before ? [keys.back, keys.contact] : [keys.contact, keys.follow];
        const e = before ? k * k : ease(k);
        target = {
          hand: from.hand.clone().lerp(to.hand, e),
          racket: from.racket.clone().lerp(to.racket, e),
          twist: from.twist + (to.twist - from.twist) * e,
        };
        if (swing.stroke !== 'serve') target.hand.y += (swing.height - 0.95) * (before ? k : 1 - k) * 0.8;
        rate = 45;
        if (wait < -0.42) this.swing = null;
      }
    } else if (this.mood === 'celebrate') {
      target = { hand: V(0.4, 1.75, -0.05), racket: V(0.2 + Math.sin(t * 12) * 0.4, 1, 0), twist: Math.sin(t * 6) * 0.3 };
    } else if (slump) {
      target = { hand: V(0.32, 0.6, -0.08), racket: V(0.1, -1, -0.15), twist: 0 };
    } else if (prepare > 0) {
      const { back } = SWINGS[stroke];
      target = {
        hand: READY.hand.clone().lerp(back.hand, prepare),
        racket: READY.racket.clone().lerp(back.racket, prepare),
        twist: back.twist * prepare,
      };
    }
    const blend = damp(rate, dt);
    this.hand.lerp(target.hand, blend);
    this.aim.lerp(target.racket, blend);
    this.twist += (target.twist - this.twist) * blend;

    // Body
    const bob = Math.abs(Math.sin(this.stride)) * 0.06 * this.pace + Math.sin(t * 5) * 0.012 * (1 - this.pace);
    const crouch = playing ? 0.07 + prepare * 0.05 : slump * 0.06;
    const hip = V(0, HIP - crouch + bob + jump, 0);
    const lean = playing ? 0.14 : slump * 0.5;
    this.torso.position.copy(hip);
    this.torso.rotation.set(-lean + vz * 0.025, this.twist, -vx * 0.03, 'YXZ');
    this.pelvis.position.set(hip.x, hip.y + (this.tail ? -0.03 : 0), hip.z);
    this.pelvis.rotation.set(0, this.twist * 0.35, -vx * 0.02);
    this.head.rotation.set(lean * (slump ? -0.6 : 0.8) + (tossing ? 0.4 : 0), THREE.MathUtils.clamp(gaze - this.twist * 0.85, -1.2, 1.2), 0);
    this.eyes.scale.y = t % 3.4 < 0.1 ? 0.12 : 1;
    if (this.tail) {
      this.tail.rotation.set(0.25 + this.pace * 0.5 + Math.sin(this.stride * 2) * 0.16 * this.pace + jump, 0, -vx * 0.09 + Math.sin(t * 2.3) * 0.05);
    }
    this.torso.updateMatrix();

    // Free arm
    const pump = Math.sin(this.stride) * 0.28 * this.pace;
    const wanted = this.mood === 'celebrate' ? V(-0.4, 1.75, -0.05)
      : slump ? V(-0.32, 0.6, -0.08)
      : tossing ? V(-0.22, 1 + tossing * 0.85, -0.4)
      : swing || prepare > 0.4 ? V(-0.42, 1.12, -0.36)
      : V(-0.1 - this.pace * 0.25, 1, -0.38 + pump);
    this.left.lerp(wanted, damp(14, dt));

    for (const [i, side] of [-1, 1].entries()) {
      const shoulder = V(side * this.shoulder, 0.42, 0).applyMatrix4(this.torso.matrix);
      const hand = (side < 0 ? this.left : this.hand).clone();
      hand.y += jump + bob * 0.6;
      const elbow = bend(shoulder, hand, UPPER_ARM, FOREARM, V(side * 0.7, -0.9, 0.5));
      stretch(this.arms[i]![0]!, shoulder, elbow);
      stretch(this.arms[i]![1]!, elbow, hand);
      this.hands[i]!.position.copy(hand);
      if (side > 0) {
        this.racket.position.copy(hand);
        this.held += (Number(!!this.tilt && playing && !this.swing) - this.held) * damp(12, dt);
        const pose = new THREE.Quaternion().setFromUnitVectors(UP, this.aim.clone().normalize());
        if (this.tilt) pose.slerp(this.tilt, this.held);
        this.racket.quaternion.slerp(pose, this.swing ? 1 : damp(25, dt));
      }

      const cycle = this.stride + (side > 0 ? Math.PI : 0);
      const reach = 0.34 * this.pace;
      const nx = speed > 0.1 ? vx / speed : 0;
      const nz = speed > 0.1 ? vz / speed : 0;
      const step = Math.cos(cycle) * reach;
      const lift = Math.max(0, -Math.sin(cycle)) * 0.24 * this.pace;
      const stance = 0.15 + (1 - this.pace) * (playing ? 0.07 : 0);
      const split = (swing || prepare > 0 ? 0.12 : 0) * side * (1 - this.pace) * (stroke === 'backhand' ? -1 : 1);
      const foot = V(side * stance + nx * step, 0.09 + lift + jump, nz * step + split);
      const joint = V(side * 0.1, hip.y - 0.04, 0);
      const knee = bend(joint, foot, THIGH, SHIN, V(side * 0.25, 0, -1));
      stretch(this.legs[i]![0]!, joint, knee);
      stretch(this.legs[i]![1]!, knee, foot);
      const shoe = this.shoes[i]!;
      shoe.position.set(foot.x, foot.y - 0.02, foot.z);
      shoe.rotation.set(-lift * 2.2, -side * 0.15, 0);
    }
  }
}
