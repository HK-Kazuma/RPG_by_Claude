/**
 * プレイヤー（リオ）と根の翁の3D仮モデル。基本ジオメトリの組み合わせで作り、
 * core から受け取った状態（PlayerView / BossView）に合わせてポーズをつける。ロジックは持たない。
 */
import * as THREE from 'three';
import { BALANCE, NENOOKINA_MOTIONS } from '../data/balance';
import type { ActionDefinition } from '../types/game';
import type { BossView, PlayerView } from '../types/battle';

const flat = (color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => 1 - (1 - t) * (1 - t);
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** 構え → 振り → 戻り の3区間で値を補間する */
const swing = (t: number, d: ActionDefinition, rest: number, from: number, to: number): number => {
  const active = Math.max(d.active, 0.06);
  if (t < d.startup) return lerp(rest, from, ease(clamp01(t / Math.max(d.startup, 0.01))));
  if (t < d.startup + active) return lerp(from, to, ease((t - d.startup) / active));
  return lerp(to, rest, clamp01((t - d.startup - active) / Math.max(d.recovery, 0.01)));
};

/** 腕: 肩の Yaw → Pitch の2段のピボット（腕は下向きに伸びる） */
class Arm {
  readonly yaw = new THREE.Group();
  readonly pitch = new THREE.Group();
  constructor(parent: THREE.Object3D, x: number, y: number) {
    this.yaw.position.set(x, y, 0);
    this.yaw.add(this.pitch);
    parent.add(this.yaw);
  }
  set(pitch: number, yaw: number, roll = 0): void {
    this.pitch.rotation.x = pitch;
    this.yaw.rotation.y = yaw;
    this.pitch.rotation.z = roll;
  }
}

function blobShadow(radius: number, disposables: { dispose(): void }[]): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 12);
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false });
  disposables.push(geo, mat);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  return m;
}

// ============================================================================
// プレイヤー
// ============================================================================

export class PlayerModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly lanternArm: Arm;
  private readonly freeArm: Arm;
  private readonly lanternGlow: THREE.Mesh;
  private readonly lanternLight: THREE.PointLight;
  private readonly shadow: THREE.Mesh;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(scene: THREE.Scene) {
    const d = this.disposables;
    const geo = <T extends THREE.BufferGeometry>(g: T): T => (d.push(g), g);
    const mat = <T extends THREE.Material>(m: T): T => (d.push(m), m);

    this.body.position.y = 0.55;
    this.root.add(this.body);
    const cloakMat = mat(flat(0x3d5a8a));
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y - 0.55, z);
      this.body.add(mesh);
      return mesh;
    };
    add(geo(new THREE.ConeGeometry(0.42, 1.0, 6)), cloakMat, 0, 0.5, 0);
    add(geo(new THREE.CylinderGeometry(0.17, 0.22, 0.4, 6)), mat(flat(0xcfc3a5)), 0, 0.88, 0);
    add(geo(new THREE.IcosahedronGeometry(0.2, 0)), mat(flat(0xe8c9a0)), 0, 1.15, 0.02);
    const hood = add(geo(new THREE.ConeGeometry(0.26, 0.42, 6)), mat(flat(0x2a3f66)), 0, 1.32, -0.04);
    hood.rotation.x = -0.25;
    const scarf = add(geo(new THREE.TorusGeometry(0.17, 0.06, 4, 8)), mat(flat(0xb5452f)), 0, 0.98, 0);
    scarf.rotation.x = Math.PI / 2;

    // 腕（右手 = -X 側にランタン）
    const sleeve = mat(flat(0x34507c));
    const armGeo = geo(new THREE.BoxGeometry(0.1, 0.48, 0.1));
    this.lanternArm = new Arm(this.body, -0.27, 0.95 - 0.55);
    this.freeArm = new Arm(this.body, 0.27, 0.95 - 0.55);
    for (const arm of [this.lanternArm, this.freeArm]) {
      const m = new THREE.Mesh(armGeo, sleeve);
      m.position.y = -0.24;
      arm.pitch.add(m);
    }
    // 導きの灯（ランタン）
    const frame = new THREE.Mesh(geo(new THREE.BoxGeometry(0.18, 0.22, 0.18)), mat(new THREE.MeshLambertMaterial({ color: 0x2b2b30, wireframe: true })));
    frame.position.y = -0.6;
    this.lanternArm.pitch.add(frame);
    this.lanternGlow = new THREE.Mesh(geo(new THREE.OctahedronGeometry(0.1, 0)), mat(new THREE.MeshBasicMaterial({ color: 0xffd27a })));
    this.lanternGlow.position.y = -0.6;
    this.lanternArm.pitch.add(this.lanternGlow);
    this.lanternLight = new THREE.PointLight(0xffb85c, 3.5, 11, 1.1);
    this.lanternLight.position.y = -0.6;
    this.lanternArm.pitch.add(this.lanternLight);

    this.shadow = blobShadow(0.45, d);
    this.root.add(this.shadow);
    scene.add(this.root);
  }

  /** 灯の光源のワールド座標（エフェクト用） */
  lanternWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.lanternGlow.getWorldPosition(out);
  }

  update(v: PlayerView, time: number): void {
    this.root.position.set(v.position.x, v.position.y, v.position.z);
    this.root.rotation.y = v.facing;
    this.shadow.position.y = -v.position.y + 0.04;
    this.root.visible = !v.blinking;

    const t = v.actionElapsed;
    const motions = BALANCE.playerMotions.actions;
    let armPitch = 0.25;
    let armYaw = 0;
    let freePitch = 0.15;
    let bodyPitch = 0;
    let bodyY = 0.55;
    let glow = 1;

    if (v.moving && !v.action) {
      bodyY += Math.abs(Math.sin(time * 10)) * 0.06;
      armPitch = 0.25 + Math.sin(time * 10) * 0.4;
      freePitch = -Math.sin(time * 10) * 0.4;
    } else if (!v.action) {
      bodyY += Math.sin(time * 2) * 0.015;
    }

    switch (v.action) {
      case 'attack_1':
        armPitch = -1.45;
        armYaw = swing(t, motions.attack_1, 0, 1.4, -1.3);
        break;
      case 'attack_2':
        armPitch = -1.45;
        armYaw = swing(t, motions.attack_2, 0, -1.3, 1.4);
        break;
      case 'attack_3':
        armPitch = swing(t, motions.attack_3, 0.25, -2.9, -0.5);
        bodyPitch = swing(t, motions.attack_3, 0, -0.15, 0.3);
        break;
      case 'ability_strike':
        armPitch = swing(t, motions.ability_strike, 0.25, -3.1, -0.3);
        freePitch = armPitch;
        bodyPitch = swing(t, motions.ability_strike, 0, -0.3, 0.45);
        glow = t < motions.ability_strike.startup + 0.15 ? 1 + t * 5 : 1.5;
        break;
      case 'ability_bolt':
        armPitch = swing(t, motions.ability_bolt, 0.25, -1.2, -1.65);
        glow = t < 0.25 ? 2.2 : 1;
        break;
      case 'ability_heal':
        armPitch = t < motions.ability_heal.startup ? lerp(0.25, -2.9, clamp01(t * 4)) : lerp(-2.9, 0.25, clamp01((t - 1) / 0.3));
        freePitch = armPitch * 0.6;
        glow = t < motions.ability_heal.startup ? 1.5 + Math.sin(t * 30) * 0.4 + t : 1;
        break;
      case 'dodge_roll': {
        const p = clamp01(t / BALANCE.dodge.duration);
        bodyPitch = p * Math.PI * 2;
        bodyY = 0.55 - Math.sin(p * Math.PI) * 0.25;
        armPitch = -0.6;
        freePitch = -0.6;
        break;
      }
      case 'hurt':
        bodyPitch = -0.35 * (1 - clamp01(t / 0.4));
        armPitch = 0.8;
        break;
      default:
        break;
    }
    if (!v.grounded) {
      armPitch = Math.min(armPitch, -0.4);
      freePitch = -0.8;
    }
    this.body.position.y = bodyY;
    this.body.rotation.x = bodyPitch;
    this.lanternArm.set(armPitch, armYaw);
    this.freeArm.set(freePitch, 0);
    this.lanternGlow.scale.setScalar(glow);
    this.lanternLight.intensity = 3.5 * glow;
  }

  dispose(): void {
    for (const x of this.disposables) x.dispose();
    this.root.removeFromParent();
  }
}

// ============================================================================
// 根の翁
// ============================================================================

const EYE_NORMAL = new THREE.Color(0xffc04a);
const EYE_ANGRY = new THREE.Color(0xff5a2a);
const EYE_DEAD = new THREE.Color(0x2a2a2a);

export class BossModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly armR: Arm;
  private readonly armL: Arm;
  private readonly eyeMat: THREE.MeshBasicMaterial;
  private readonly barkMat: THREE.MeshLambertMaterial;
  private readonly disposables: { dispose(): void }[] = [];
  private flash = 0;

  constructor(scene: THREE.Scene) {
    const d = this.disposables;
    const geo = <T extends THREE.BufferGeometry>(g: T): T => (d.push(g), g);
    const mat = <T extends THREE.Material>(m: T): T => (d.push(m), m);
    this.barkMat = mat(flat(0x8a6446, { emissive: 0x000000 }));
    const barkDark = mat(flat(0x5e4430));
    const moss = mat(flat(0x79b24e));
    this.eyeMat = mat(new THREE.MeshBasicMaterial({ color: EYE_NORMAL.clone() }));

    this.body.position.y = 0.8;
    this.root.add(this.body);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.body): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    // 幹の胴
    add(geo(new THREE.CylinderGeometry(1.0, 1.4, 2.8, 7)), this.barkMat, 0, 1.4, 0);
    // 頭（ごつごつした樹の瘤）と苔の冠
    const head = add(geo(new THREE.DodecahedronGeometry(1.05, 0)), this.barkMat, 0, 3.3, 0.1);
    head.scale.set(1.1, 0.9, 1);
    const cap = add(geo(new THREE.IcosahedronGeometry(1.15, 0)), moss, 0, 3.95, 0);
    cap.scale.set(1.25, 0.45, 1.25);
    // 苔の髭
    const beardGeo = geo(new THREE.ConeGeometry(0.22, 1.1, 4));
    for (const x of [-0.45, 0, 0.45]) {
      const b = add(beardGeo, moss, x, 2.45, 0.85);
      b.rotation.x = Math.PI;
    }
    // 目
    const eyeGeo = geo(new THREE.BoxGeometry(0.24, 0.14, 0.1));
    add(eyeGeo, this.eyeMat, -0.38, 3.35, 1.02);
    add(eyeGeo, this.eyeMat, 0.38, 3.35, 1.02);
    // 腕（枝）
    const branchGeo = geo(new THREE.CylinderGeometry(0.2, 0.38, 2.8, 5));
    const clawGeo = geo(new THREE.ConeGeometry(0.16, 0.8, 4));
    this.armR = new Arm(this.body, -1.25, 2.4);
    this.armL = new Arm(this.body, 1.25, 2.4);
    for (const arm of [this.armR, this.armL]) {
      const branch = new THREE.Mesh(branchGeo, barkDark);
      branch.position.y = -1.4;
      arm.pitch.add(branch);
      for (const cx of [-0.18, 0.18]) {
        const claw = new THREE.Mesh(clawGeo, barkDark);
        claw.position.set(cx, -3.0, 0.05);
        claw.rotation.x = Math.PI;
        arm.pitch.add(claw);
      }
      const tuft = new THREE.Mesh(geo(new THREE.IcosahedronGeometry(0.45, 0)), moss);
      tuft.position.y = -0.2;
      arm.pitch.add(tuft);
    }
    // 根の脚（胴の外。体が傾いても地面に張り付いたまま）
    const legGeo = geo(new THREE.CylinderGeometry(0.15, 0.5, 2.2, 5));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const pivot = new THREE.Group();
      pivot.rotation.y = a;
      const leg = new THREE.Mesh(legGeo, barkDark);
      leg.rotation.x = Math.PI / 2 - 0.5;
      leg.position.set(0, 0.45, 1.5);
      pivot.add(leg);
      this.root.add(pivot);
    }
    this.root.add(blobShadow(2.2, d));
    scene.add(this.root);
  }

  hitFlash(): void {
    this.flash = 0.12;
  }

  update(v: BossView, time: number, dt: number): void {
    this.root.position.set(v.position.x, v.position.y, v.position.z);
    this.root.rotation.y = v.facing;
    const t = v.actionElapsed;
    const m = NENOOKINA_MOTIONS.actions;
    let rPitch = 0.3;
    let rYaw = 0;
    let lPitch = 0.3;
    let lYaw = 0;
    let bodyPitch = Math.sin(time * 1.5) * 0.03;
    let bodyYaw = 0;
    let bodyRoll = 0;
    let sink = 0;

    switch (v.aiState) {
      case 'intro':
        rPitch = lPitch = -2.4 + Math.sin(time * 30) * 0.08;
        bodyPitch = -0.25;
        break;
      case 'approach':
      case 'return':
        bodyRoll = Math.sin(time * 6) * 0.08;
        rPitch = 0.3 + Math.sin(time * 6) * 0.3;
        lPitch = 0.3 - Math.sin(time * 6) * 0.3;
        break;
      case 'attack':
        if (v.action === 'root_sweep') {
          rPitch = -1.35;
          rYaw = swing(t, m.root_sweep, 0, 1.6, -1.8);
          bodyYaw = swing(t, m.root_sweep, 0, 0.45, -0.5);
          bodyPitch = swing(t, m.root_sweep, 0, -0.12, 0.15);
        } else if (v.action === 'root_burst') {
          rPitch = lPitch = swing(t, m.root_burst, 0.3, -2.9, -0.4);
          bodyPitch = swing(t, m.root_burst, 0, -0.25, 0.4);
          if (t < m.root_burst.startup) bodyRoll = Math.sin(time * 25) * 0.04;
        }
        break;
      case 'stagger':
        bodyPitch = -0.3;
        bodyRoll = Math.sin(time * 40) * 0.06;
        rPitch = lPitch = 0.9;
        break;
      case 'dead': {
        const p = clamp01(v.deadElapsed / 3);
        sink = p * 1.6;
        bodyPitch = p * 0.55;
        rPitch = lPitch = 0.9;
        break;
      }
      default:
        break;
    }
    this.root.position.y -= sink;
    this.body.rotation.set(bodyPitch, bodyYaw, bodyRoll);
    this.armR.set(rPitch, rYaw);
    this.armL.set(lPitch, lYaw);

    if (v.aiState === 'dead') this.eyeMat.color.lerp(EYE_DEAD, Math.min(1, dt * 2));
    else this.eyeMat.color.copy(v.phase >= 2 ? EYE_ANGRY : EYE_NORMAL);
    this.flash = Math.max(0, this.flash - dt);
    this.barkMat.emissive.setScalar(this.flash > 0 ? 0.6 : 0);
  }

  dispose(): void {
    for (const x of this.disposables) x.dispose();
    this.root.removeFromParent();
  }
}
