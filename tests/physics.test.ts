import assert from 'node:assert/strict';
import test from 'node:test';
import initJolt from 'jolt-physics/wasm-compat';
import * as THREE from 'three';
import { Physics, type Bone } from '../src/render/physics.ts';

const J = await initJolt();
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function court() {
  const net = new THREE.PlaneGeometry(12.8, 0.9, 32, 5);
  net.translate(0, 0.48, 0);
  const points = net.attributes.position as THREE.BufferAttribute;
  return { points, physics: new Physics(J as never, points, 33, { x: 9.5, z: 18.5 }) };
}

function run(physics: Physics, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) physics.step(1 / 60);
}

test('the net gives where a ball hits it, stays tied at the top and settles again', () => {
  const { points, physics } = court();
  const middle = 2 * 33 + 10;
  const x = points.getX(middle);
  run(physics, 1);
  physics.kickNet({ x, y: points.getY(middle), z: 0 }, 6);
  let furthest = 0;
  for (let i = 0; i < 30; i++) {
    physics.step(1 / 60);
    furthest = Math.max(furthest, points.getZ(middle));
  }
  assert.ok(furthest > 0.03 && furthest < 0.8, `moved ${furthest}`);
  run(physics, 4);
  assert.ok(Math.abs(points.getZ(middle)) < 0.05, `rests at ${points.getZ(middle)}`);
  assert.equal(points.getZ(10), 0);
});

test('loose balls come to rest on the court, inside the boards, and never pile up without end', () => {
  const { physics } = court();
  for (let i = 0; i < 60; i++) physics.dropBall({ x: (i % 8) - 4, y: 1 + i * 0.1, z: 8 }, { x: 9, y: 2, z: 12 });
  assert.equal(physics.balls.length, 48);
  run(physics, 8);
  for (const ball of physics.balls) {
    const p = ball.GetPosition();
    assert.ok(p.GetY() > 0.05 && p.GetY() < 1, `height ${p.GetY()}`);
    assert.ok(Math.abs(p.GetX()) < 9.5 && Math.abs(p.GetZ()) < 18.5);
  }
  physics.reset();
  assert.equal(physics.balls.length, 0);
});

test('a player who flops lies down in one piece and moves nothing while paused', () => {
  const { physics } = court();
  const root = new THREE.Group();
  root.position.set(2, 0, 9);
  root.rotation.y = Math.PI;
  const bones: Bone[] = [];
  const bone = (from: THREE.Vector3, to: THREE.Vector3, radius: number, parent: number, hinge?: THREE.Vector3) => {
    const mesh = new THREE.Object3D();
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    root.add(mesh);
    root.updateMatrixWorld(true);
    bones.push({ from: root.localToWorld(from.clone()), to: root.localToWorld(to.clone()), radius, parent, hinge, loose: 0.9, carries: [mesh] });
  };
  bone(V(0, 0.75, 0), V(0, 1.2, 0), 0.17, -1);
  bone(V(0, 1.3, 0), V(0, 1.6, 0), 0.2, 0);
  for (const s of [-1, 1]) {
    bone(V(s * 0.1, 0.7, 0), V(s * 0.1, 0.38, -0.05), 0.07, 0);
    bone(V(s * 0.1, 0.38, -0.05), V(s * 0.1, 0.06, 0), 0.06, bones.length - 1, V(-1, 0, 0));
  }
  physics.flop(bones, V(0, 0, 1), 0);
  const heads = bones.map((b) => b.carries[0]!);
  const before = heads[1]!.position.clone();
  physics.step(0);
  assert.deepEqual(heads[1]!.position, before);
  run(physics, 4);
  const [torso, head] = heads.map((h) => h.getWorldPosition(V(0, 0, 0)));
  assert.ok(head!.y < 0.7 && head!.y > 0, `head at ${head!.y}`);
  assert.ok(torso!.distanceTo(head!) < 0.7, `neck ${torso!.distanceTo(head!)}`);
  assert.ok(Math.hypot(torso!.x - 2, torso!.z - 9) < 3);
  physics.reset();
});
