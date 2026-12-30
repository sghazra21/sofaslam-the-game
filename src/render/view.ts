import * as THREE from 'three';
import { HOME, TOSS, type GameEvent, type Match, type Slot } from '../game/match.ts';
import type { Quat } from '../shared/racket.ts';
import { Character, type Look } from './character.ts';
import { Physics, place } from './physics.ts';
import { buildStadium } from './stadium.ts';
import { part, toon } from './toon.ts';

export type CameraMode = 'orbit' | 'solo' | 'split';

const PARTICLES = 260;
const TRAIL = 16;
const LOOSE = 48;
const CONFETTI = [0xff5d5d, 0xffd84a, 0x4d96ff, 0x6bcb77, 0xc77dff];

type Particle = { pos: THREE.Vector3; vel: THREE.Vector3; life: number; full: number; size: number; gravity: number; spin: number };

export class GameView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private stadium = buildStadium();
  private characters: Character[] = [];
  private cameras = [0, 1].map(() => new THREE.PerspectiveCamera(48, 1, 0.1, 400));
  private looks = [new THREE.Vector3(), new THREE.Vector3()];
  private ball = part(new THREE.SphereGeometry(0.12, 20, 16), toon(0xe6ff3f, { emissive: 0x5d6b00 }));
  private trail: THREE.InstancedMesh;
  private path: THREE.Vector3[] = [];
  private rings: THREE.Mesh[] = [];
  private dust: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private nextParticle = 0;
  private time = 0;
  private excitement = 0;
  private shake = 0;
  private snap = true;
  private ratio = Math.min(devicePixelRatio, 2);
  private slow = 0;
  private confettiFor = 0;
  private physics: Physics | null = null;
  private loose = new THREE.InstancedMesh(this.ball.geometry, this.ball.material, LOOSE);
  private phase = '';
  private lastVel = new THREE.Vector3();
  private overFor = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setScissorTest(true);
    this.scene.fog = new THREE.Fog(0xbfe6f7, 70, 190);

    this.trail = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.1, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xf6ffb0, transparent: true, opacity: 0.4, depthWrite: false }),
      TRAIL,
    );
    this.dust = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), PARTICLES);
    this.trail.frustumCulled = this.dust.frustumCulled = this.loose.frustumCulled = false;
    this.loose.castShadow = true;
    this.loose.count = 0;
    for (let i = 0; i < PARTICLES; i++) {
      this.particles.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, full: 1, size: 0, gravity: 0, spin: 0 });
      this.dust.setColorAt(i, new THREE.Color(0xffffff));
    }
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: i ? 0xffffff : 0xffd84a, transparent: true, depthWrite: false }),
      );
      this.rings.push(ring);
    }
    this.scene.add(this.stadium.group, this.ball, this.loose, this.trail, this.dust, ...this.rings);
    this.resize();
    addEventListener('resize', () => this.resize());
    this.loadPhysics().catch((error) => console.warn('Playing without loose physics:', error));
  }

  /** Jolt only moves things that no longer count: the rules never depend on it. */
  private async loadPhysics() {
    const [{ default: init }, { default: url }] = await Promise.all([
      import('jolt-physics/wasm'),
      import('jolt-physics/jolt-physics.wasm.wasm?url'),
    ]);
    this.physics = new Physics(await init({ locateFile: () => url }), this.stadium.net, 33, this.stadium.walls);
  }

  setPlayers(looks: [Look, Look]) {
    this.physics?.reset();
    for (const c of this.characters) this.scene.remove(c.root);
    this.characters = looks.map((look, i) => {
      const c = new Character(look);
      c.root.rotation.y = i ? Math.PI : 0;
      this.scene.add(c.root);
      return c;
    });
    this.path = [];
    this.snap = true;
    this.confettiFor = this.overFor = 0;
    this.phase = '';
  }

  handle(events: GameEvent[], match: Match) {
    for (const e of events) {
      if (e.type === 'toss') this.characters[e.slot]!.startSwing('serve', TOSS, 1.8);
      if (e.type === 'swing') {
        const mine = match.meet && e.slot === match.receiver;
        this.characters[e.slot]!.startSwing(e.stroke, mine ? match.meet!.time - match.time : 0.1, mine ? match.meet!.pos.y : 0.95);
      }
      if (e.type === 'hit') {
        this.burst(e.pos, 8 + Math.round(e.power * 10), 0xfff3a0, 3 + e.power * 3, 0.07, 0.3, 2);
        this.shake = Math.max(this.shake, e.power * 0.09);
        this.path = [];
        this.characters[e.slot]!.finish(e.shot);
      }
      if (e.type === 'bounce') this.burst(e.pos, 7, 0xffffff, 1.3, 0.09, 0.4, 1);
      if (e.type === 'net') {
        this.burst(e.pos, 10, 0xffffff, 1.6, 0.06, 0.4, 3);
        this.physics?.kickNet(e.pos, this.lastVel.z);
      }
      if (e.type === 'point') this.excitement = 1;
      if (e.type === 'over') {
        this.characters[e.slot]!.mood = 'celebrate';
        this.characters[1 - e.slot]!.mood = 'lose';
        this.confettiFor = 6;
      }
    }
  }

  private emit(pos: { x: number; y: number; z: number }, color: number, life: number, size: number, gravity: number) {
    const i = this.nextParticle++ % PARTICLES;
    const p = this.particles[i]!;
    p.pos.copy(pos as THREE.Vector3);
    Object.assign(p, { life, full: life, size, gravity, spin: Math.random() * 6 });
    this.dust.setColorAt(i, new THREE.Color(color));
    this.dust.instanceColor!.needsUpdate = true;
    return p;
  }

  private burst(pos: { x: number; y: number; z: number }, count: number, color: number, speed: number, size: number, life: number, gravity: number) {
    for (let i = 0; i < count; i++) {
      const p = this.emit(pos, color, life * (0.6 + Math.random() * 0.6), size, gravity);
      p.vel.randomDirection().multiplyScalar(speed * (0.5 + Math.random() * 0.5));
      p.vel.y = Math.abs(p.vel.y);
    }
  }

  render(dt: number, match: Match, mode: CameraMode) {
    this.time += dt;
    this.adapt(dt);
    this.excitement = Math.max(match.phase === 'over' ? 0.9 : 0.06, this.excitement - dt * 0.45);
    this.stadium.update(this.time, this.excitement);
    this.dropThings(dt, match);
    this.drawPlayers(dt, match);
    this.drawBall(match);
    this.drawLoose(dt);
    this.drawParticles(dt);
    this.drawRings(match);
    this.moveCameras(dt, match, mode);

    const width = innerWidth;
    const height = innerHeight;
    const views = mode === 'split' ? 2 : 1;
    for (let i = 0; i < views; i++) {
      const w = width / views;
      this.renderer.setViewport(i * w, 0, w, height);
      this.renderer.setScissor(i * w, 0, w, height);
      const camera = this.cameras[i]!;
      camera.aspect = w / height;
      camera.fov = views === 2 ? 58 : 46;
      camera.updateProjectionMatrix();
      this.renderer.render(this.scene, camera);
    }
  }

  /** How the player's phone is held, or null when there is no phone. */
  setTilt(slot: Slot, q: Quat | null) {
    const c = this.characters[slot];
    if (c) c.tilt = q && new THREE.Quaternion(...q).normalize();
  }

  /** Hands the dead ball, and at the end the loser, over to physics. */
  private dropThings(dt: number, match: Match) {
    const { physics } = this;
    if (physics && match.phase !== this.phase && this.phase && (this.phase === 'point' || match.phase === 'over')) {
      physics.dropBall(this.ball.position, this.lastVel);
    }
    this.phase = match.phase;
    if (match.phase !== 'over') return;
    const before = this.overFor;
    this.overFor += dt;
    if (!before || (before < 2.8 && this.overFor >= 2.8)) this.snap = true; // cut, do not glide
    if (!physics) return;
    const lost = match.score[0] > match.score[1] ? 1 : 0;
    const loser = this.characters[lost]!;
    if (this.overFor > 0.7 && !loser.flopped) {
      loser.root.updateMatrixWorld(true);
      const { side } = match.players[lost];
      physics.dropRacket(loser.dropped, new THREE.Vector3(1.2 * side, 2.6, -1.5 * side));
      physics.flop(loser.bones(), new THREE.Vector3(0, 0.6, 1.4 * side), lost);
      loser.flopped = true;
    }
    if (this.overFor > 2.5 && this.overFor < 7 && Math.floor(this.overFor * 7) > Math.floor(before * 7)) {
      const { pos } = match.players[1 - lost as Slot];
      const at = new THREE.Vector3(pos.x + (Math.random() - 0.5) * 5, 6, pos.z + (Math.random() - 0.5) * 3);
      physics.dropBall(at, new THREE.Vector3(Math.random() - 0.5, -1, Math.random() - 0.5));
    }
  }

  private drawLoose(dt: number) {
    const { physics } = this;
    if (!physics) return;
    physics.step(dt);
    const m = new THREE.Matrix4();
    this.loose.count = physics.balls.length;
    physics.balls.forEach((body, i) => {
      place(body, m);
      this.loose.setMatrixAt(i, m);
    });
    this.loose.instanceMatrix.needsUpdate = true;
  }

  private drawPlayers(dt: number, match: Match) {
    for (const slot of [0, 1] as Slot[]) {
      const p = match.players[slot];
      const c = this.characters[slot]!;
      if (c.flopped) continue;
      c.root.position.set(p.pos.x, 0, p.pos.z);
      this.physics?.movePlayer(slot, c.root.position, dt);
      const wait = match.meet && slot === match.receiver && match.phase === 'rally' ? match.meet.time - match.time : 9;
      const prepare = THREE.MathUtils.clamp((0.75 - wait) / 0.3, 0, 1) * (wait > -0.25 ? 1 : 0);
      const { pos } = match.ball;
      const gaze = Math.atan2(-(pos.x - p.pos.x) * p.side, Math.max(0.5, (p.pos.z - pos.z) * p.side));
      const tossing = match.phase === 'toss' && slot === match.server ? Math.min(1, (pos.y - 0.9) / 0.8) : 0;
      c.update(dt, p.vel.x * p.side, p.vel.z * p.side, match.strokeFor(slot), prepare, gaze, tossing);
    }
  }

  private drawBall(match: Match) {
    const { pos, vel } = match.ball;
    this.ball.position.set(pos.x, pos.y, pos.z);
    this.ball.visible = match.phase !== 'over' || !this.physics;
    this.lastVel.set(vel.x, vel.y, vel.z);
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    const long = 1 + Math.min(0.55, speed * 0.018);
    if (speed > 0.5) this.ball.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(vel.x, vel.y, vel.z).divideScalar(speed));
    this.ball.scale.set(1 / Math.sqrt(long), long, 1 / Math.sqrt(long));
    if (match.phase === 'rally') this.path.unshift(this.ball.position.clone());
    else this.path.pop();
    this.path.length = Math.min(this.path.length, TRAIL);
    const m = new THREE.Matrix4();
    for (let i = 0; i < TRAIL; i++) {
      const at = this.path[i];
      const size = at ? 1 - i / TRAIL : 0;
      m.makeScale(size, size, size);
      if (at) m.setPosition(at);
      this.trail.setMatrixAt(i, m);
    }
    this.trail.instanceMatrix.needsUpdate = true;
  }

  /** Shows people where to be and, as the outer ring closes, when to swing. */
  private drawRings(match: Match) {
    const wait = match.meet ? match.meet.time - match.time : -1;
    const show = match.phase === 'rally' && !match.players[match.receiver].bot && wait > -0.05;
    for (const [i, ring] of this.rings.entries()) {
      ring.visible = show;
      if (!show || !match.meet) continue;
      const size = i ? 0.42 : 0.42 + Math.min(1.4, wait) * 1.5;
      ring.scale.set(size, 1, size);
      ring.position.set(match.meet.pos.x, 0.02 + i * 0.005, match.meet.pos.z);
      (ring.material as THREE.MeshBasicMaterial).opacity = i ? 0.55 : THREE.MathUtils.clamp(1.5 - wait, 0.25, 1);
    }
  }

  private drawParticles(dt: number) {
    if (this.confettiFor > 0) {
      this.confettiFor -= dt;
      for (let i = 0; i < 2; i++) {
        const pos = { x: (Math.random() - 0.5) * 16, y: 8, z: (Math.random() - 0.5) * 30 };
        const p = this.emit(pos, CONFETTI[Math.floor(Math.random() * CONFETTI.length)]!, 4, 0.16, 0.12);
        p.vel.set(Math.random() - 0.5, -1.4, Math.random() - 0.5);
      }
    }
    const m = new THREE.Matrix4();
    const turn = new THREE.Euler();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    this.particles.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt;
        p.vel.y -= p.gravity * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.03) p.pos.y = 0.03;
      }
      const size = p.life > 0 ? p.size * Math.min(1, (p.life / p.full) * 2) : 0;
      const spin = p.spin + p.life * 5;
      m.compose(p.pos, q.setFromEuler(turn.set(spin, spin * 0.7, 0)), scale.set(size, size, size * 0.4));
      this.dust.setMatrixAt(i, m);
    });
    this.dust.instanceMatrix.needsUpdate = true;
  }

  private moveCameras(dt: number, match: Match, mode: CameraMode) {
    this.shake *= Math.exp(-dt * 9);
    const follow = this.snap ? 1 : 1 - Math.exp(-dt * 3.2);
    for (const i of [0, 1] as Slot[]) {
      const camera = this.cameras[i]!;
      const p = match.players[i];
      const look = new THREE.Vector3(p.pos.x * 0.3 + match.ball.pos.x * 0.15, 0.7, -p.side * 2);
      const back = Math.max(HOME, p.side * p.pos.z); // stay behind a player chasing a deep ball
      const at = new THREE.Vector3(p.pos.x * 0.62, 4.9, p.side * (back + 8.6));
      if (mode === 'split') at.set(p.pos.x * 0.8, 4.4, p.side * (back + 7.2));
      if (mode === 'orbit') {
        const a = this.time * 0.07 + 0.7;
        at.set(Math.sin(a) * 10.5, 4.6 + Math.sin(a * 0.7), Math.cos(a) * 16);
        look.set(0, 0.6, 0);
      } else if (match.phase === 'over') {
        // Split screen shows each player their own; otherwise the loser drops first, then the winner.
        const won: Slot = match.score[0] > match.score[1] ? 0 : 1;
        const falling = this.physics && this.overFor < 2.8;
        const star = match.players[mode === 'split' ? i : falling ? (1 - won as Slot) : won];
        look.set(star.pos.x, this.characters[star === match.players[won] ? won : 1 - won]!.flopped ? 0.5 : 1.1, star.pos.z);
        at.set(star.pos.x + Math.sin(this.time * 0.3) * 1.6, 1.9, star.pos.z - star.side * 4.6);
      }
      camera.position.lerp(at, follow);
      this.looks[i]!.lerp(look, follow);
      camera.lookAt(this.looks[i]!);
      camera.rotateZ((Math.random() - 0.5) * this.shake * 0.25);
    }
    this.snap = false;
  }

  /** Draws fewer pixels when the graphics card cannot keep up. */
  private adapt(dt: number) {
    this.slow = dt > 1 / 45 && dt < 0.2 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 60 && this.ratio > 0.75) {
      this.ratio = Math.max(0.75, this.ratio - 0.25);
      this.renderer.setPixelRatio(this.ratio);
      this.slow = 0;
    }
  }

  private resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
  }
}
