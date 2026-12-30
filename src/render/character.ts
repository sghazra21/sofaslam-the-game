import * as THREE from 'three';
import type { Stroke } from '../game/match.ts';
import type { Shot } from '../shared/racket.ts';
import type { Bone } from './physics.ts';
import { canvasTexture, part, toon } from './toon.ts';

type Cut = 'tufts' | 'swept' | 'spikes' | 'ponytail' | 'bun' | 'bob';
export type Look = { body: 'male' | 'female'; shirt: number; trim: number; skin: number; hair: number; cut: Cut; number: number };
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
// How a forehand finishes for each shot. A backhand is the same, mirrored.
const FINISHES: Partial<Record<Shot, Key>> = {
  topspin: { hand: V(-0.3, 1.55, -0.12), racket: V(-0.35, -0.15, 1), twist: 1 },
  slice: { hand: V(-0.12, 0.78, -0.55), racket: V(-0.5, 0.35, -0.6), twist: 0.6 },
  lob: { hand: V(0.05, 1.72, -0.3), racket: V(-0.15, 1, 0.2), twist: 0.35 },
};
const READY: Key = { hand: V(0.2, 0.98, -0.4), racket: V(-0.45, 0.75, -0.35), twist: 0 };

/** How many moments the white streak behind a swung racket remembers. */
const STREAK = 12;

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

/** A rounded limb, `a` thick at its start and `b` at its end, so that neighbours with equal ends join up. */
function limbShape(a: number, b: number, length: number) {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = (i / 12) * Math.PI;
    points.push(new THREE.Vector2(Math.sin(t) * a, -length / 2 - Math.cos(t) * a));
  }
  for (let i = 6; i >= 0; i--) {
    const t = (i / 12) * Math.PI;
    points.push(new THREE.Vector2(Math.sin(t) * b, length / 2 + Math.cos(t) * b));
  }
  return new THREE.LatheGeometry(points, 16);
}

const turned = (points: [number, number][]) =>
  new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(24), 28);

function buildHair(cut: Cut, material: THREE.Material, trim: THREE.Material, head: THREE.Group) {
  const add = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, parent: THREE.Object3D = head) => {
    const mesh = part(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const cap = add(new THREE.SphereGeometry(0.272, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.52), 0, 0.025, 0);
  cap.rotation.x = 0.42;
  if (cut === 'tufts') {
    for (let i = 0; i < 6; i++) {
      const lock = add(limbShape(0.085, 0.03, 0.12), (i - 2.5) * 0.07, 0.25 - Math.abs(i - 2.5) * 0.028, -0.08);
      lock.rotation.set(-0.9, 0, -(i - 2.5) * 0.3 - 0.25);
    }
  } else if (cut === 'swept') {
    for (let i = 0; i < 5; i++) {
      const lock = add(limbShape(0.1, 0.045, 0.2), 0.12 - i * 0.065, 0.235 - Math.abs(i - 2) * 0.012, -0.1 + i * 0.025);
      lock.rotation.set(-0.35, 0.3, 1.25 - i * 0.05);
    }
  } else if (cut === 'spikes') {
    for (let i = 0; i < 13; i++) {
      const turn = i * 2.4;
      const out = Math.sqrt(i / 13) * 0.2;
      const spike = add(limbShape(0.062, 0.012, 0.13), Math.sin(turn) * out, 0.3 - out * 0.55, Math.cos(turn) * out);
      spike.rotation.set(Math.cos(turn) * out * 4, 0, -Math.sin(turn) * out * 4);
    }
  } else {
    // A side parting over the forehead.
    for (const [x, turn] of [[-0.09, 1.05], [0.1, -0.95]] as const) {
      add(limbShape(0.07, 0.04, 0.16), x, 0.17, -0.185).rotation.set(0.35, 0, turn);
    }
  }
  if (cut === 'bob') {
    add(new THREE.SphereGeometry(0.285, 28, 18, Math.PI * -0.07, Math.PI * 1.14, 0.5, 1.75), 0, 0, 0.02);
    for (const x of [-1, 1]) add(limbShape(0.05, 0.075, 0.2), x * 0.245, -0.07, 0.02).rotation.z = Math.PI;
  }
  if (cut === 'bun') add(new THREE.IcosahedronGeometry(0.15, 3), 0, 0.33, 0.1);
  if (cut !== 'ponytail') return null;
  const tail = new THREE.Group();
  tail.position.set(0, 0.15, 0.25);
  tail.add(part(new THREE.TorusGeometry(0.045, 0.024, 8, 16), trim));
  add(limbShape(0.05, 0.085, 0.1), 0, -0.03, 0.08, tail).rotation.x = 2.1;
  add(limbShape(0.085, 0.03, 0.22), 0, -0.19, 0.13, tail).rotation.x = 3;
  head.add(tail);
  return tail;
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
  private smile: THREE.Mesh;
  private grin: THREE.Mesh;
  private tail: THREE.Object3D | null;
  private skirt: boolean;
  private streak: THREE.Mesh;
  private streakPoints: THREE.Vector3[] = [];
  /** Physics has taken over the body, so nothing is posed until it is given back. */
  flopped = false;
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
  private swing: { stroke: Stroke; at: number; contact: number; height: number; finish: Key } | null = null;

  constructor(look: Look) {
    const male = look.body === 'male';
    this.shoulder = male ? 0.25 : 0.2;
    const skin = toon(look.skin);
    const shirt = toon(look.shirt);
    const trim = toon(look.trim);
    const hair = toon(look.hair);
    const white = toon(0xffffff);
    const dark = new THREE.MeshBasicMaterial({ color: 0x241a38 });

    this.skirt = !male;
    const wide = male ? 1.16 : 1.1;
    const chest = part(turned(male
      ? [[0, -0.05], [0.172, -0.04], [0.168, 0.03], [0.165, 0.14], [0.188, 0.28], [0.18, 0.38], [0.125, 0.46], [0.06, 0.5]]
      : [[0, 0.03], [0.128, 0.04], [0.129, 0.07], [0.132, 0.12], [0.158, 0.27], [0.148, 0.36], [0.1, 0.44], [0.052, 0.48]]), shirt);
    chest.scale.set(wide, 1, 0.84);
    const belly = male ? 0.166 : 0.134;
    const stripe = part(new THREE.CylinderGeometry(belly + 0.012, belly + 0.002, 0.055, 28, 1, true), trim, false);
    stripe.scale.set(wide, 1, 0.84);
    stripe.position.y = 0.145;
    stripe.visible = male; // a skirt has its own waistband
    const collar = part(new THREE.TorusGeometry(0.075, 0.018, 8, 20).rotateX(Math.PI / 2), trim, false);
    collar.position.y = male ? 0.49 : 0.47;
    const neck = part(new THREE.CylinderGeometry(0.055, 0.065, 0.16, 14), skin, false);
    neck.position.y = 0.53;
    const number = new THREE.Mesh(
      new THREE.CylinderGeometry(male ? 0.192 : 0.163, male ? 0.18 : 0.148, 0.17, 12, 1, true, -0.62, 1.24),
      new THREE.MeshBasicMaterial({
        transparent: true,
        color: 0xeeeeee,
        map: canvasTexture(128, 128, (c) => {
          c.font = '700 118px Fredoka, sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = `#${trim.color.getHexString()}`;
          c.fillText(String(look.number), 64, 68);
        }),
      }),
    );
    number.scale.set(wide, 1, 0.86);
    number.position.y = 0.285;
    this.torso.add(chest, stripe, collar, neck, number, this.head);
    this.head.position.y = 0.78;

    const skull = part(turned([[0, -0.25], [0.1, -0.235], [0.185, -0.165], [0.238, -0.03], [0.245, 0.07], [0.2, 0.18], [0.1, 0.245], [0, 0.255]]), skin);
    this.head.add(skull);
    const iris = new THREE.MeshBasicMaterial({ color: new THREE.Color(look.hair).lerp(new THREE.Color(0x7a4a22), 0.6) });
    const blush = new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.22, depthWrite: false });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const dot = (material: THREE.Material, r: number, x: number, y: number, z: number, flat = 0.4) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), material);
      mesh.scale.set(1, 1.2, flat);
      mesh.position.set(x, y, z);
      return mesh;
    };
    for (const x of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(x * 0.094, 0.02, -0.203);
      eye.rotation.y = -x * 0.32;
      eye.add(
        dot(dark, 0.073, 0, 0.004, 0.005),
        dot(white, 0.067, 0, 0, -0.006),
        dot(iris, 0.045, -x * 0.008, -0.004, -0.021),
        dot(dark, 0.029, -x * 0.008, -0.004, -0.032),
        dot(glint, 0.013, 0.014, 0.022, -0.043),
      );
      if (!male) {
        const lash = new THREE.Mesh(limbShape(0.012, 0.004, 0.05), dark);
        lash.position.set(x * 0.07, 0.06, -0.005);
        lash.rotation.z = -x * 0.9;
        eye.add(lash);
      }
      this.eyes.add(eye);
      const brow = new THREE.Mesh(limbShape(male ? 0.017 : 0.011, male ? 0.011 : 0.007, 0.075), hair);
      brow.rotation.z = x * (Math.PI / 2 - 0.14);
      brow.position.set(x * 0.1, 0.135, -0.215);
      const ear = part(new THREE.SphereGeometry(0.05, 14, 12), skin);
      ear.scale.x = 0.6;
      ear.position.set(x * 0.245, -0.01, 0);
      const cheek = dot(blush, 0.045, x * 0.15, -0.075, -0.172);
      cheek.scale.y = 0.75;
      this.head.add(brow, ear, cheek);
    }
    const nose = part(new THREE.SphereGeometry(0.028, 12, 10), skin, false);
    nose.position.set(0, -0.045, -0.238);
    this.smile = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 6, 16, Math.PI), dark);
    this.smile.position.set(0, -0.1, -0.214);
    this.smile.rotation.set(0.3, 0, Math.PI);
    this.grin = new THREE.Mesh(new THREE.CircleGeometry(0.066, 20, 0, Math.PI).rotateX(Math.PI), dark);
    this.grin.position.set(0, -0.085, -0.232);
    this.grin.rotation.x = 0.3;
    const teeth = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.018).rotateY(Math.PI), glint);
    teeth.position.set(0, -0.01, -0.002);
    const tongue = new THREE.Mesh(
      new THREE.CircleGeometry(0.032, 16).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0xff6b7d }),
    );
    tongue.scale.y = 0.55;
    tongue.position.set(0, -0.044, -0.002);
    this.grin.add(teeth, tongue);
    this.head.add(this.eyes, nose, this.smile, this.grin);

    this.tail = buildHair(look.cut, hair, trim, this.head);
    const band = part(new THREE.TorusGeometry(0.252, 0.026, 10, 36), trim, false);
    band.scale.y = 0.98;
    band.rotation.x = Math.PI / 2 + 0.2;
    band.position.y = 0.1;
    this.head.add(band);

    if (male) {
      this.pelvis = part(limbShape(0.15, 0.15, 0.07), trim);
      this.pelvis.scale.set(1.08, 1, 0.8);
    } else {
      this.pelvis = part(turned([[0.135, 0.13], [0.15, 0.06], [0.2, -0.02], [0.275, -0.12], [0.265, -0.13]]), trim);
      (this.pelvis.material as THREE.Material).side = THREE.DoubleSide;
    }

    const limb = (a: number, b: number, length: number, material: THREE.Material) => {
      const mesh = part(limbShape(a, b, length), material);
      this.root.add(mesh);
      return mesh;
    };
    /** Cloth over a stretch of a limb, from its start. */
    const cover = (mesh: THREE.Mesh, a: number, b: number, from: number, to: number, material: THREE.Material, whole: number) => {
      const cloth = part(new THREE.CylinderGeometry(b, a, to - from, 18), material);
      cloth.position.y = (from + to) / 2 - whole / 2;
      mesh.add(cloth);
    };
    const [arm, elbow, wrist] = male ? [0.066, 0.053, 0.043] : [0.054, 0.044, 0.036];
    const [thigh, knee, ankle] = male ? [0.095, 0.07, 0.05] : [0.085, 0.062, 0.045];
    for (let i = 0; i < 2; i++) {
      const upper = limb(arm!, elbow!, UPPER_ARM, skin);
      const sleeve = part(limbShape(arm! + 0.012, arm! + 0.016, 0.1), shirt);
      sleeve.position.y = 0.045 - UPPER_ARM / 2;
      upper.add(sleeve);
      const fore = limb(elbow!, wrist!, FOREARM, skin);
      if (i) cover(fore, wrist! + 0.013, wrist! + 0.011, 0.19, 0.25, white, FOREARM);
      this.arms.push([upper, fore]);
      const leg = limb(thigh!, knee!, THIGH, skin);
      if (male) {
        cover(leg, thigh! + 0.018, thigh! + 0.024, 0, 0.21, trim, THIGH);
        const seat = part(new THREE.SphereGeometry(thigh! + 0.018, 18, 12), trim, false);
        seat.position.y = -THIGH / 2;
        leg.add(seat);
      }
      const shin = limb(knee!, ankle!, SHIN, skin);
      cover(shin, ankle! + 0.014, ankle! + 0.007, 0.22, SHIN, white, SHIN);
      this.legs.push([leg, shin]);

      const fist = part(new THREE.SphereGeometry(0.066, 16, 14), skin);
      const thumb = part(limbShape(0.024, 0.02, 0.04), skin, false);
      thumb.position.set(i ? -0.045 : 0.045, 0.03, -0.03);
      thumb.rotation.z = i ? 0.6 : -0.6;
      fist.add(thumb);
      const shoe = part(limbShape(0.078, 0.068, 0.13).rotateX(-Math.PI / 2).translate(0, 0.012, -0.045), white);
      const sole = part(new THREE.CapsuleGeometry(0.083, 0.13, 4, 18).rotateX(Math.PI / 2).scale(1, 0.34, 1).translate(0, -0.045, -0.045), shirt);
      const flash = part(new THREE.TorusGeometry(0.076, 0.011, 6, 20).translate(0, 0.012, -0.045), shirt, false);
      shoe.add(sole, flash);
      this.hands.push(fist);
      this.shoes.push(shoe);
      this.root.add(fist, shoe);
    }
    const colors = new Float32Array(STREAK * 2 * 4).fill(1);
    for (let i = 0; i < STREAK * 2; i++) colors[i * 4 + 3] = (1 - (i >> 1) / (STREAK - 1)) * (i % 2 ? 0.55 : 0.1);
    const ribbon = new THREE.BufferGeometry();
    ribbon.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAK * 2 * 3), 3));
    ribbon.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    ribbon.setIndex(Array.from({ length: STREAK - 1 }, (_, i) => [0, 1, 2, 1, 3, 2].map((n) => n + i * 2)).flat());
    this.streak = new THREE.Mesh(ribbon, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.streak.frustumCulled = false;
    this.root.add(this.streak);
    this.racket = buildRacket(look.shirt);
    this.root.add(this.torso, this.pelvis, this.racket);
  }

  /** Starts a swing whose contact comes in `contactIn` seconds, with the ball at `height`. */
  startSwing(stroke: Stroke, contactIn: number, height: number) {
    this.swing = { stroke, at: this.time, contact: this.time + Math.max(0.05, contactIn), height, finish: SWINGS[stroke].follow };
  }

  /** The ball has been met: finish the swing the way this shot does. */
  finish(shot: Shot) {
    const key = FINISHES[shot];
    if (!key || !this.swing || this.swing.stroke === 'serve') return;
    const flip = this.swing.stroke === 'backhand' ? -1 : 1;
    const mirror = (v: THREE.Vector3) => V(v.x * flip, v.y, v.z);
    this.swing.finish = { hand: mirror(key.hand), racket: mirror(key.racket), twist: key.twist * flip };
  }

  /** The body as stiff pieces for physics, where it stands right now. */
  bones(): Bone[] {
    this.root.updateMatrixWorld(true);
    const world = (v: THREE.Vector3) => this.root.localToWorld(v);
    const inTorso = (y: number) => this.torso.localToWorld(V(0, y, 0));
    const bones: Bone[] = [
      { from: inTorso(-0.02), to: inTorso(0.46), radius: 0.17, parent: -1, carries: [this.torso, this.pelvis] },
      { from: inTorso(0.54), to: inTorso(1), radius: 0.23, parent: 0, loose: 0.5, carries: [this.head] },
    ];
    const across = V(1, 0, 0).transformDirection(this.root.matrixWorld);
    for (const [limbs, length, ends, radius] of [
      [this.arms, UPPER_ARM, this.hands, 0.055], [this.legs, THIGH, this.shoes, 0.075],
    ] as const) {
      limbs.forEach(([upper, lower], i) => {
        const end = (mesh: THREE.Mesh, way: number) => world(V(0, (way * length) / 2, 0).applyQuaternion(mesh.quaternion).add(mesh.position));
        bones.push({ from: end(upper!, -1), to: end(upper!, 1), radius, parent: 0, carries: [upper!] });
        bones.push({
          from: end(lower!, -1), to: end(lower!, 1), radius, parent: bones.length - 1, loose: 1.2,
          hinge: limbs === this.legs ? across : undefined, carries: [lower!, ends[i]!],
        });
      });
    }
    return bones;
  }

  /** The racket, for physics to throw about. */
  get dropped() {
    return this.racket;
  }

  /**
   * vx, vz: velocity in the character's own directions (x right, -z forward).
   * prepare: 0 to 1, how far the racket is drawn back for `stroke`.
   */
  update(dt: number, vx: number, vz: number, stroke: Stroke, prepare: number, gaze: number, tossing = 0) {
    if (this.flopped) return;
    this.time += dt;
    const t = this.time;
    const speed = Math.hypot(vx, vz);
    this.pace += (Math.min(1, speed / 5) - this.pace) * damp(10, dt);
    this.stride += dt * (5 + speed * 2.1);
    const playing = this.mood === 'play';
    let jump = this.mood === 'celebrate' ? Math.abs(Math.sin(t * 6)) * 0.32 : 0;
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
        const [from, to] = before ? [keys.back, keys.contact] : [keys.contact, swing.finish];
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

    // A small hop into serves and smashes.
    const spring = swing?.stroke === 'serve' ? Math.max(0, Math.cos(THREE.MathUtils.clamp((t - swing.contact) / 0.22, -1, 1) * Math.PI / 2)) * 0.14 : 0;
    const effort = swing ? Math.max(0, 1 - Math.abs(t - swing.contact) / 0.3) : 0;

    // Body
    jump += spring;
    const bob = Math.abs(Math.sin(this.stride)) * 0.06 * this.pace + Math.sin(t * 5) * 0.012 * (1 - this.pace);
    const crouch = playing ? 0.07 + prepare * 0.05 : slump * 0.06;
    const load = swing && t < swing.contact ? 0.06 : 0;
    const hip = V(0, HIP - crouch - load * (1 - effort) + bob + jump, 0);
    const lean = playing ? 0.14 : slump * 0.5;
    this.torso.position.copy(hip);
    this.torso.rotation.set(-lean + vz * 0.025 - effort * 0.12, this.twist, -vx * 0.03 + spring * 1.4, 'YXZ');
    this.pelvis.position.set(hip.x, hip.y + (this.skirt ? -0.01 : 0), hip.z);
    this.pelvis.rotation.set(0, this.twist * 0.35, -vx * 0.02);
    this.head.rotation.set(lean * (slump ? -0.6 : 0.8) + (tossing ? 0.4 : 0), THREE.MathUtils.clamp(gaze - this.twist * 0.85, -1.2, 1.2), 0);
    this.eyes.scale.y = t % 3.4 < 0.1 ? 0.12 : 1;
    const open = this.mood === 'celebrate' || effort > 0.2;
    this.grin.visible = open;
    this.smile.visible = !open;
    this.smile.rotation.z = slump ? 0 : Math.PI;
    this.smile.position.y = slump ? -0.14 : -0.1;
    if (this.tail) {
      this.tail.rotation.set(0.25 + this.pace * 0.5 + Math.sin(this.stride * 2) * 0.16 * this.pace + jump, 0, -vx * 0.09 + Math.sin(t * 2.3) * 0.05);
    }
    this.torso.updateMatrix();

    // Free arm
    const pump = Math.sin(this.stride) * 0.28 * this.pace;
    const wanted = this.mood === 'celebrate' ? V(-0.4, 1.75, -0.05)
      : slump ? V(-0.32, 0.6, -0.08)
      : tossing ? V(-0.22, 1 + tossing * 0.85, -0.4)
      : swing?.stroke === 'backhand' || (!swing && prepare < 0.2 && this.pace < 0.3) ? this.hand.clone().addScaledVector(this.aim.clone().normalize(), 0.16)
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
    this.drawStreak(!!swing && Math.abs(t - swing.contact) < 0.2);
  }

  private drawStreak(on: boolean) {
    const points = this.streakPoints;
    if (on) {
      const at = (y: number) => V(0, y, 0).applyQuaternion(this.racket.quaternion).add(this.racket.position);
      points.unshift(at(0.26), at(0.57));
      points.length = Math.min(points.length, STREAK * 2);
    } else points.splice(-4);
    this.streak.visible = points.length > 2;
    if (!this.streak.visible) return;
    const position = this.streak.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < STREAK * 2; i++) {
      const p = points[i] ?? points[points.length - 2 + (i % 2)]!;
      position.setXYZ(i, p.x, p.y, p.z);
    }
    position.needsUpdate = true;
  }
}
