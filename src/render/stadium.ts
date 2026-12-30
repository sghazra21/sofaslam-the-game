import * as THREE from 'three';
import { COURT } from '../game/physics.ts';
import { canvasTexture, part, toon } from './toon.ts';

const HALF_X = 9.5;
const HALF_Z = 18.5;

function seeded() {
  let s = 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function courtTexture() {
  const scale = 48;
  return canvasTexture(HALF_X * 2 * scale, HALF_Z * 2 * scale, (c) => {
    const { width, height } = c.canvas;
    c.fillStyle = '#2fae8f';
    c.fillRect(0, 0, width, height);
    c.translate(width / 2, height / 2);
    c.scale(scale, scale);
    const { halfLength: L, halfWidth: W, service: S } = COURT;
    const D = 5.485;
    c.fillStyle = '#3f7fe0';
    c.fillRect(-D, -L, D * 2, L * 2);
    c.fillStyle = '#4a8bec';
    c.fillRect(-W, -S, W * 2, S * 2);
    c.fillStyle = 'rgba(255,255,255,0.05)';
    for (let z = -L; z < L; z += 3) c.fillRect(-D, z, D * 2, 1.5);
    // Grit, and paint worn pale where players stand
    const random = seeded();
    for (let i = 0; i < 14000; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(10,30,80,0.10)';
      const size = 0.02 + random() * 0.05;
      c.fillRect((random() - 0.5) * HALF_X * 2, (random() - 0.5) * HALF_Z * 2, size, size);
    }
    for (const z of [-L - 0.3, L + 0.3]) {
      c.save();
      c.translate(0, z);
      c.scale(3.6, 1.1);
      const worn = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      worn.addColorStop(0, 'rgba(255,255,255,0.16)');
      worn.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = worn;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    c.strokeStyle = '#fff';
    c.lineWidth = 0.09;
    c.strokeRect(-D, -L, D * 2, L * 2);
    c.strokeRect(-W, -L, W * 2, L * 2);
    c.beginPath();
    for (const z of [-S, S]) { c.moveTo(-W, z); c.lineTo(W, z); }
    c.moveTo(0, -S); c.lineTo(0, S);
    for (const z of [-L, L]) { c.moveTo(0, z); c.lineTo(0, z - Math.sign(z) * 0.3); }
    c.stroke();
  });
}

function grassTexture() {
  const grass = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#7ccb5c';
    c.fillRect(0, 0, 256, 256);
    const random = seeded();
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = ['#6fbe52', '#8bd76a', '#74c456'][i % 3]!;
      c.fillRect(random() * 256, random() * 256, 2, 4 + random() * 7);
    }
  });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set(70, 70);
  return grass;
}

function banner(text: string, back: string, front: string) {
  return canvasTexture(1024, 96, (c) => {
    c.fillStyle = back;
    c.fillRect(0, 0, 1024, 96);
    c.fillStyle = front;
    c.font = "700 60px 'Fredoka Variable', sans-serif";
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const x of [256, 768]) c.fillText(text, x, 52);
  });
}

function buildNet() {
  const net = new THREE.Group();
  const width = 12.8;
  const sag = (x: number) => 0.92 + 0.15 * (x / (width / 2)) ** 2;
  const mesh = new THREE.PlaneGeometry(width, 1, 32, 5);
  const p = mesh.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.03 + (sag(p.getX(i)) - 0.03) * (p.getY(i) + 0.5));
  const holes = canvasTexture(64, 64, (c) => {
    c.strokeStyle = '#20304a';
    c.lineWidth = 9;
    c.strokeRect(0, 0, 64, 64);
  });
  holes.wrapS = holes.wrapT = THREE.RepeatWrapping;
  holes.repeat.set(120, 9);
  const cords = new THREE.Mesh(mesh, new THREE.MeshBasicMaterial({ map: holes, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  cords.frustumCulled = false; // physics moves its corners
  net.add(cords);
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => {
    const x = (i / 8 - 0.5) * width;
    return new THREE.Vector3(x, sag(x), 0);
  }));
  net.add(part(new THREE.TubeGeometry(curve, 40, 0.045, 8), toon(0xffffff), false));
  for (const x of [-1, 1]) {
    const post = part(new THREE.CylinderGeometry(0.06, 0.06, 1.15, 12), toon(0xffc93c));
    post.position.set(x * width / 2, 0.57, 0);
    net.add(post);
  }
  const strap = part(new THREE.BoxGeometry(0.07, 0.9, 0.02), toon(0xffffff), false);
  strap.position.y = 0.45;
  net.add(strap);
  return { net, cloth: p as THREE.BufferAttribute };
}

function buildUmpire() {
  const chair = new THREE.Group();
  const wood = toon(0xffc93c);
  for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]] as const) {
    const leg = part(new THREE.CylinderGeometry(0.04, 0.05, 1.7, 8), wood);
    leg.position.set(x, 0.85, z);
    chair.add(leg);
  }
  const seat = part(new THREE.BoxGeometry(0.9, 0.1, 0.9), wood);
  seat.position.y = 1.7;
  const body = part(new THREE.CapsuleGeometry(0.2, 0.35, 6, 14), toon(0x35406b));
  body.position.y = 2.15;
  const head = part(new THREE.SphereGeometry(0.21, 18, 14), toon(0xe8b48a));
  head.position.y = 2.7;
  const hat = part(new THREE.CylinderGeometry(0.22, 0.24, 0.14, 18), toon(0xffffff));
  hat.position.y = 2.86;
  chair.add(seat, body, head, hat);
  chair.position.set(-7.3, 0, 0);
  return chair;
}

export type Stadium = { group: THREE.Group; net: THREE.BufferAttribute; walls: { x: number; z: number }; update: (time: number, excitement: number) => void };

export function buildStadium(): Stadium {
  const group = new THREE.Group();
  const random = seeded();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying float h; void main(){
      vec3 c = mix(vec3(1.0, 0.86, 0.68), vec3(0.50, 0.82, 0.98), smoothstep(-0.02, 0.18, h));
      gl_FragColor = vec4(mix(c, vec3(0.16, 0.48, 0.90), smoothstep(0.15, 0.8, h)), 1.0); }`,
  }));
  group.add(sky, new THREE.HemisphereLight(0xe4f1ff, 0xa9b98a, 1.75));

  const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
  sun.position.set(-14, 24, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 20, bottom: -20, near: 1, far: 60 });
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  group.add(sun);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: grassTexture() }));
  ground.position.y = -0.03;
  const court = new THREE.Mesh(new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: courtTexture() }));
  court.receiveShadow = true;
  const { net, cloth } = buildNet();
  group.add(ground, court, net, buildUmpire());

  // Low boards round the court
  const long = banner('SOFA SLAM', '#ff5d5d', '#fff');
  const short = banner('GET UP & PLAY', '#2b2f6b', '#ffd84a');
  const board = (w: number, map: THREE.Texture, x: number, z: number, turn: number) => {
    const side = toon(0xffffff);
    const face = new THREE.MeshLambertMaterial({ map });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.12), [side, side, side, side, face, side]);
    mesh.position.set(x, 0.45, z);
    mesh.rotation.y = turn;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  for (const z of [-9.25, 9.25]) {
    board(18.3, z < 0 ? long : short, -HALF_X, z, Math.PI / 2);
    board(18.3, z < 0 ? short : long, HALF_X, z, -Math.PI / 2);
  }
  board(HALF_X * 2, long, 0, -HALF_Z, 0);
  board(HALF_X * 2, short, 0, HALF_Z, Math.PI);

  // Stands and crowd on both sides
  const seats: { x: number; y: number; z: number }[] = [];
  const colours = [0xeef2fb, 0xdbe4f6];
  for (const side of [-1, 1]) {
    for (let row = 0; row < 6; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8 + row * 0.62, 34), toon(colours[row % 2]!));
      const x = side * (HALF_X + 1.5 + row * 1.1);
      step.position.set(x, (0.8 + row * 0.62) / 2, 0);
      group.add(step);
      for (let z = -16; z <= 16; z += 0.86) if (random() > 0.14) seats.push({ x, y: 0.8 + row * 0.62, z: z + random() * 0.2 });
    }
    // Striped canopy: high at the court edge, curving down to posts at the back
    const over = (k: number) => new THREE.Vector3(side * (HALF_X + 8.4 - k * 6.6), 6.2 + Math.sin(k * 1.9) * 2.6, 0);
    const canopy = new THREE.PlaneGeometry(1, 1, 12, 1);
    const corner = canopy.attributes.position!;
    for (let i = 0; i < corner.count; i++) {
      const at = over(corner.getX(i) + 0.5);
      corner.setXYZ(i, at.x, at.y, corner.getY(i) * 35);
    }
    canopy.computeVertexNormals();
    const stripes = canvasTexture(64, 256, (c) => {
      for (let i = 0; i < 14; i++) {
        c.fillStyle = i % 2 ? '#fff6e6' : side < 0 ? '#ff7a59' : '#5b6ee1';
        c.fillRect(0, (i * 256) / 14, 64, 256 / 14 + 1);
      }
    });
    group.add(new THREE.Mesh(canopy, new THREE.MeshLambertMaterial({ map: stripes, side: THREE.DoubleSide })));
    const rib = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(over)), 16, 0.09, 6);
    const white = toon(0xffffff);
    for (const z of [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5]) {
      const beam = new THREE.Mesh(rib, white);
      beam.position.set(0, -0.1, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6.2, 10), white);
      pole.position.set(side * (HALF_X + 8.4), 3.1, z);
      group.add(beam, pole);
    }
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 35.2, 8).rotateX(Math.PI / 2), white);
    edge.position.copy(over(1));
    group.add(edge);
  }
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.21, 0.34, 4, 10), toon(0xffffff), seats.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 12, 10), toon(0xffffff), seats.length);
  const hair = new THREE.InstancedMesh(new THREE.SphereGeometry(0.205, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), toon(0xffffff), seats.length);
  const arms = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.055, 0.34, 3, 6).translate(0, 0.2, 0), toon(0xffffff), seats.length * 2);
  bodies.frustumCulled = heads.frustumCulled = hair.frustumCulled = arms.frustumCulled = false;
  const shirts = [0xff6b6b, 0xffd93d, 0x4d96ff, 0x6bcb77, 0xffffff, 0xc77dff, 0xff9f45];
  const skins = [0xf6c9a4, 0xd99a6c, 0x9c6540, 0x6b4229];
  const beat = seats.map(() => random() * Math.PI * 2);
  const pick = (from: number[]) => new THREE.Color(from[Math.floor(random() * from.length)]);
  const hairs = [0x2b1d18, 0x5a3825, 0xd9a441, 0x8d8d99, 0xb5502c, 0xff5d5d];
  seats.forEach((_, i) => {
    const skin = pick(skins);
    bodies.setColorAt(i, pick(shirts));
    heads.setColorAt(i, skin);
    arms.setColorAt(i * 2, skin);
    arms.setColorAt(i * 2 + 1, skin);
    hair.setColorAt(i, pick(hairs));
  });
  group.add(bodies, heads, hair, arms);

  // Hills, trees and clouds
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), toon(i % 2 ? 0x5fb86a : 0x74c878));
    hill.scale.set(24 + random() * 12, 7 + random() * 9, 20);
    hill.position.set(Math.cos(a) * 95, -2, Math.sin(a) * 95);
    group.add(hill);
  }
  const trunks = toon(0x9a6a44);
  const leaves = [toon(0x3fa45b), toon(0x57bd66), toon(0x8ed05a)];
  for (let i = 0; i < 44; i++) {
    const end = i % 2 ? 1 : -1;
    const x = (random() - 0.5) * 62;
    const z = end * (24 + random() * 22);
    const size = 1 + random() * 0.9;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2 * size, 8), trunks);
    trunk.position.set(x, size, z);
    group.add(trunk);
    for (let k = 0; k < 3; k++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry((1.5 - k * 0.3) * size, 2), leaves[i % 3]!);
      leaf.position.set(x + (random() - 0.5) * size, (2.4 + k * 0.95) * size, z + (random() - 0.5) * size);
      group.add(leaf);
    }
  }
  const clouds = new THREE.Group();
  const puff = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let i = 0; i < 12; i++) {
    const cloud = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(2.4 + random() * 2.4, 14, 10), puff);
      ball.scale.y = 0.62;
      ball.position.set((k - 2) * 3, random() * 1.2, random() * 2);
      cloud.add(ball);
    }
    const a = (i / 12) * Math.PI * 2;
    cloud.position.set(Math.cos(a) * 105, 26 + random() * 22, Math.sin(a) * 105);
    cloud.rotation.y = -a + Math.PI / 2;
    clouds.add(cloud);
  }
  group.add(clouds);

  const matrix = new THREE.Matrix4();
  const shoulder = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const angles = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  return {
    group,
    net: cloth,
    walls: { x: HALF_X, z: HALF_Z },
    update(time, excitement) {
      clouds.rotation.y = time * 0.004;
      seats.forEach((s, i) => {
        const hop = Math.abs(Math.sin(time * (2 + excitement * 5) + beat[i]!)) * (0.04 + excitement * 0.34);
        bodies.setMatrixAt(i, matrix.makeTranslation(s.x, s.y + 0.36 + hop, s.z));
        heads.setMatrixAt(i, matrix.makeTranslation(s.x, s.y + 0.88 + hop, s.z));
        hair.setMatrixAt(i, matrix.makeTranslation(s.x, s.y + 0.91 + hop, s.z));
        // Arms hang when it is quiet and go up in a wave that runs along the stand
        const wave = Math.max(0, Math.sin(time * 3 - s.z * 0.35));
        const up = Math.min(1, excitement * (0.55 + wave * 0.9));
        for (const hand of [-1, 1]) {
          const swing = 2.7 - up * 2.35 + Math.sin(time * 9 + beat[i]!) * 0.22 * up;
          turn.setFromEuler(angles.set(hand * swing, 0, Math.sign(s.x) * 0.35 * (1 - up)));
          arms.setMatrixAt(i * 2 + (hand + 1) / 2, matrix.compose(shoulder.set(s.x, s.y + 0.6 + hop, s.z + hand * 0.21), turn, one));
        }
      });
      for (const mesh of [bodies, heads, hair, arms]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
