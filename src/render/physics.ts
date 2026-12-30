import type Jolt from 'jolt-physics/wasm';
import * as THREE from 'three';

/** Jolt moves only what has no say in the score: the net cloth, loose balls, a dropped racket and a player who flops down. */

type Xyz = { x: number; y: number; z: number };
type Api = typeof Jolt;
type Tracked = { body: Jolt.Body; parts: { object: THREE.Object3D; offset: THREE.Matrix4 }[] };

/** One stiff piece of a floppy player. `end` points are in world space. */
export type Bone = {
  from: THREE.Vector3;
  to: THREE.Vector3;
  radius: number;
  /** Index of the bone it hangs from, joined at `from`. */
  parent: number;
  /** Knees fold only one way, about this axis. Other joints swing within `loose` radians. */
  hinge?: THREE.Vector3;
  loose?: number;
  /** Meshes carried along, parents before children. */
  carries: THREE.Object3D[];
};

const FIXED = 0;
const MOVING = 1;
const BALL_LIMIT = 48;
const RADIUS = 0.12;
const ONE = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Physics {
  readonly balls: Jolt.Body[] = [];
  private world: Jolt.JoltInterface;
  private bodies: Jolt.BodyInterface;
  private ballShape: Jolt.Shape;
  private players: Jolt.Body[] = [];
  private net: Jolt.Body;
  private cloth: Jolt.SoftBodyMotionProperties;
  private tracked: Tracked[] = [];
  private joints: Jolt.Constraint[] = [];
  private vec: Jolt.Vec3;
  private rvec: Jolt.RVec3;
  private quat: Jolt.Quat;
  private J: Api;
  private netPoints: THREE.BufferAttribute;

  /** `netPoints` are the net's corners, `columns` to a row, top row first. They are moved in place. */
  constructor(J: Api, netPoints: THREE.BufferAttribute, columns: number, walls: { x: number; z: number }) {
    this.J = J;
    this.netPoints = netPoints;
    const settings = new J.JoltSettings();
    settings.mMaxWorkerThreads = 0;
    settings.mMaxBodies = 256;
    settings.mMaxBodyPairs = 2048;
    settings.mMaxContactConstraints = 1024;
    const pairs = new J.ObjectLayerPairFilterTable(2);
    pairs.EnableCollision(FIXED, MOVING);
    pairs.EnableCollision(MOVING, MOVING);
    const layers = new J.BroadPhaseLayerInterfaceTable(2, 2);
    layers.MapObjectToBroadPhaseLayer(FIXED, new J.BroadPhaseLayer(0));
    layers.MapObjectToBroadPhaseLayer(MOVING, new J.BroadPhaseLayer(1));
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = layers;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(layers, 2, pairs, 2);
    this.world = new J.JoltInterface(settings);
    J.destroy(settings);
    this.bodies = this.world.GetPhysicsSystem().GetBodyInterface();
    this.vec = new J.Vec3(0, 0, 0);
    this.rvec = new J.RVec3(0, 0, 0);
    this.quat = new J.Quat(0, 0, 0, 1);

    const { x, z } = walls;
    this.wall(0, -0.5, 0, x + 1, 0.5, z + 1);
    for (const s of [-1, 1]) {
      this.wall(s * (x + 0.5), 5, 0, 0.5, 5, z + 1);
      this.wall(0, 5, s * (z + 0.5), x + 1, 5, 0.5);
    }
    this.wall(-7.3, 1, 0, 0.45, 1, 0.45);
    this.ballShape = new J.SphereShape(RADIUS);
    this.ballShape.AddRef();
    for (let i = 0; i < 2; i++) {
      this.players.push(this.add(new J.CapsuleShape(0.55, 0.3), new THREE.Vector3(0, 0.86, i ? -12 : 12), undefined, J.EMotionType_Kinematic));
    }

    this.net = this.hangNet(columns);
    this.cloth = J.castObject(this.net.GetMotionProperties(), J.SoftBodyMotionProperties);
  }

  private at(p: Xyz) {
    this.rvec.Set(p.x, p.y, p.z);
    return this.rvec;
  }

  private to(p: Xyz) {
    this.vec.Set(p.x, p.y, p.z);
    return this.vec;
  }

  private turn(q: { x: number; y: number; z: number; w: number }) {
    this.quat.Set(q.x, q.y, q.z, q.w);
    return this.quat;
  }

  private wall(x: number, y: number, z: number, hx: number, hy: number, hz: number) {
    this.add(new this.J.BoxShape(this.to({ x: hx, y: hy, z: hz })), { x, y, z }, undefined, this.J.EMotionType_Static);
  }

  private add(shape: Jolt.Shape, pos: Xyz, q = new THREE.Quaternion(), type: Jolt.EMotionType = this.J.EMotionType_Dynamic,
    tune: (s: Jolt.BodyCreationSettings) => void = () => {}) {
    const { J } = this;
    const still = type === J.EMotionType_Static;
    const s = new J.BodyCreationSettings(shape, this.at(pos), this.turn(q), type, still ? FIXED : MOVING);
    s.mFriction = 0.6;
    s.mRestitution = 0.3;
    tune(s);
    const body = this.bodies.CreateBody(s);
    J.destroy(s);
    this.bodies.AddBody(body.GetID(), still ? J.EActivation_DontActivate : J.EActivation_Activate);
    return body;
  }

  private remove(body: Jolt.Body) {
    this.bodies.RemoveBody(body.GetID());
    this.bodies.DestroyBody(body.GetID());
  }

  private hangNet(columns: number) {
    const { J } = this;
    const { netPoints: p } = this;
    const shared = new J.SoftBodySharedSettings();
    const v = new J.SoftBodySharedSettingsVertex();
    const rows = p.count / columns;
    for (let i = 0; i < p.count; i++) {
      const column = i % columns;
      const row = Math.floor(i / columns);
      // Held by the tape, both posts and the strap in the middle.
      const held = row === 0 || column === 0 || column === columns - 1 || column === (columns - 1) / 2;
      v.mPosition = new J.Float3(p.getX(i), p.getY(i), p.getZ(i));
      v.mInvMass = held ? 0 : 12;
      shared.mVertices.push_back(v);
    }
    J.destroy(v);
    for (let row = 0; row < rows - 1; row++) {
      for (let c = 0; c < columns - 1; c++) {
        const a = row * columns + c;
        for (const [i, j, k] of [[a, a + columns, a + 1], [a + 1, a + columns, a + columns + 1]] as const) {
          const face = new J.SoftBodySharedSettingsFace(i, j, k, 0);
          shared.AddFace(face);
          J.destroy(face);
        }
      }
    }
    const soft = new J.SoftBodySharedSettingsVertexAttributes();
    soft.mCompliance = soft.mShearCompliance = 2e-4;
    shared.CreateConstraints(soft, 1);
    J.destroy(soft);
    shared.Optimize();
    const s = new J.SoftBodyCreationSettings(shared, this.at({ x: 0, y: 0, z: 0 }), this.turn({ x: 0, y: 0, z: 0, w: 1 }), MOVING);
    s.mUpdatePosition = false; // keeps corner positions in world space
    s.mVertexRadius = 0.02;
    s.mLinearDamping = 0.8;
    s.mFacesDoubleSided = true;
    const body = this.bodies.CreateSoftBody(s);
    J.destroy(s);
    this.bodies.AddBody(body.GetID(), J.EActivation_Activate);
    return body;
  }

  /** Pushes the cloth where a ball struck it. */
  kickNet(pos: Xyz, push: number) {
    this.bodies.ActivateBody(this.net.GetID());
    for (let i = 0; i < this.netPoints.count; i++) {
      const v = this.cloth.GetVertex(i);
      if (v.mInvMass === 0) continue;
      const far = Math.hypot(this.netPoints.getX(i) - pos.x, this.netPoints.getY(i) - pos.y);
      const speed = push * Math.exp(-((far / 0.45) ** 2));
      if (Math.abs(speed) > 0.05) v.mVelocity = this.to({ x: 0, y: 0, z: speed });
    }
  }

  dropBall(pos: Xyz, vel: Xyz) {
    if (this.balls.length >= BALL_LIMIT) this.remove(this.balls.shift()!);
    this.balls.push(this.add(this.ballShape, { ...pos, y: Math.max(RADIUS, pos.y) }, undefined, undefined, (s) => {
      s.mLinearVelocity = this.to(vel);
      s.mRestitution = 0.72;
      s.mLinearDamping = 0.15;
      s.mAngularDamping = 0.6;
      s.mMotionQuality = this.J.EMotionQuality_LinearCast;
    }));
  }

  /** Lets go of an object: it falls as a racket-shaped body and the object follows it. */
  dropRacket(object: THREE.Object3D, vel: Xyz) {
    const { J } = this;
    const parts = new J.StaticCompoundShapeSettings();
    const flat = this.turn({ x: 0, y: 0, z: 0, w: 1 });
    parts.AddShape(this.to({ x: 0, y: 0.1, z: 0 }), flat, new J.CapsuleShapeSettings(0.13, 0.025), 0);
    parts.AddShape(this.to({ x: 0, y: 0.4, z: 0 }), flat, new J.BoxShapeSettings(this.to({ x: 0.14, y: 0.17, z: 0.02 }), 0.01), 0);
    const { pos, q } = pose(object);
    const body = this.add(parts.Create().Get(), pos, q, undefined, (s) => {
      s.mLinearVelocity = this.to(vel);
      s.mAngularVelocity = this.to({ x: 3, y: 1, z: 2 });
      s.mMotionQuality = J.EMotionQuality_LinearCast;
    });
    J.destroy(parts);
    this.tracked.push({ body, parts: [{ object, offset: new THREE.Matrix4() }] });
  }

  /** Turns a standing figure into loosely joined bones. */
  flop(bones: Bone[], vel: Xyz, player: number) {
    const { J } = this;
    // The solid stand-in would push the bones apart.
    this.movePlayer(player, { x: 0, y: -20, z: 0 });
    const filter = new J.GroupFilterTable(bones.length);
    bones.forEach((b, i) => b.parent >= 0 && filter.DisableCollision(b.parent, i));
    const first = this.tracked.length;
    bones.forEach((bone, i) => {
      const along = bone.to.clone().sub(bone.from);
      const half = Math.max(0.01, along.length() / 2 - bone.radius * 0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(UP, along.normalize());
      const middle = bone.from.clone().add(bone.to).multiplyScalar(0.5);
      const body = this.add(new J.CapsuleShape(half, bone.radius), middle, q, undefined, (s) => {
        const group = new J.CollisionGroup(filter, player + 1, i);
        s.mCollisionGroup = group;
        J.destroy(group);
        s.mLinearVelocity = this.to(vel);
        s.mAngularDamping = 0.8;
        s.mFriction = 0.9;
        s.mRestitution = 0.15;
      });
      const inverse = new THREE.Matrix4().compose(middle, q, ONE).invert();
      const parts = bone.carries.map((object) => ({ object, offset: inverse.clone().multiply(object.matrixWorld) }));
      this.tracked.push({ body, parts });
      if (bone.parent < 0) return;

      const other = this.tracked[first + bone.parent]!.body;
      let joint: Jolt.Constraint;
      if (bone.hinge) {
        const s = new J.HingeConstraintSettings();
        s.mPoint1 = s.mPoint2 = this.at(bone.from);
        s.mHingeAxis1 = s.mHingeAxis2 = this.to(bone.hinge);
        s.mNormalAxis1 = s.mNormalAxis2 = this.to(along.clone().cross(bone.hinge).normalize());
        const up = bones[bone.parent]!;
        s.mLimitsMin = -2.2;
        s.mLimitsMax = Math.min(3, along.angleTo(up.to.clone().sub(up.from)));
        joint = s.Create(other, body);
        J.destroy(s);
      } else {
        const s = new J.SwingTwistConstraintSettings();
        s.mPosition1 = s.mPosition2 = this.at(bone.from);
        s.mTwistAxis1 = s.mTwistAxis2 = this.to(along);
        const side = new THREE.Vector3(0, 0, 1).cross(along);
        if (side.lengthSq() < 0.01) side.set(1, 0, 0).cross(along);
        s.mPlaneAxis1 = s.mPlaneAxis2 = this.to(side.normalize());
        s.mNormalHalfConeAngle = s.mPlaneHalfConeAngle = bone.loose ?? 1;
        s.mTwistMinAngle = -0.5;
        s.mTwistMaxAngle = 0.5;
        joint = s.Create(other, body);
        J.destroy(s);
      }
      this.world.GetPhysicsSystem().AddConstraint(joint);
      this.joints.push(joint);
    });
  }

  /** Lets players kick loose balls out of the way. */
  movePlayer(slot: number, pos: Xyz, dt = 0) {
    const id = this.players[slot]!.GetID();
    const now = this.players[slot]!.GetPosition();
    const target = { x: pos.x, y: pos.y + 0.86, z: pos.z };
    const jump = Math.hypot(now.GetX() - target.x, now.GetZ() - target.z) > 1 || pos.y < 0;
    if (dt && !jump) this.bodies.MoveKinematic(id, this.at(target), this.turn({ x: 0, y: 0, z: 0, w: 1 }), dt);
    else this.bodies.SetPosition(id, this.at(target), this.J.EActivation_Activate);
  }

  step(dt: number) {
    if (dt <= 0) return;
    const time = Math.min(dt, 1 / 20);
    this.world.Step(time, time > 1 / 50 ? 2 : 1);
    if (this.net.IsActive()) {
      for (let i = 0; i < this.netPoints.count; i++) {
        const p = this.cloth.GetVertex(i).mPosition;
        this.netPoints.setXYZ(i, p.GetX(), p.GetY(), p.GetZ());
      }
      this.netPoints.needsUpdate = true;
    }
    const m = new THREE.Matrix4();
    for (const { body, parts } of this.tracked) {
      place(body, m);
      for (const { object, offset } of parts) {
        const parent = object.parent!;
        parent.updateWorldMatrix(true, false);
        object.matrix.copy(parent.matrixWorld).invert().multiply(m).multiply(offset);
        object.matrix.decompose(object.position, object.quaternion, object.scale);
      }
    }
  }

  /** Clears the court for a new match. */
  reset() {
    const system = this.world.GetPhysicsSystem();
    for (const joint of this.joints) system.RemoveConstraint(joint);
    for (const { body } of this.tracked) this.remove(body);
    for (const ball of this.balls) this.remove(ball);
    this.joints.length = this.tracked.length = this.balls.length = 0;
  }
}

function pose(object: THREE.Object3D) {
  object.updateWorldMatrix(true, false);
  const pos = new THREE.Vector3();
  const q = new THREE.Quaternion();
  object.matrixWorld.decompose(pos, q, new THREE.Vector3());
  return { pos, q };
}

const placeAt = new THREE.Vector3();
const placeTurn = new THREE.Quaternion();
export function place(body: Jolt.Body, into: THREE.Matrix4) {
  const p = body.GetPosition();
  const q = body.GetRotation();
  return into.compose(placeAt.set(p.GetX(), p.GetY(), p.GetZ()), placeTurn.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW()), ONE);
}
