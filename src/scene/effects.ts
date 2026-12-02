/**
 * エフェクト: 攻撃の予兆（地面の円・扇形）、根の噴出、ランタンの軌跡、ヒットの火花、魔法弾、回復、回避の残像。
 * 予兆と魔法弾は毎フレーム状態から作り直し（プール）、それ以外は寿命つきの一時エフェクト。
 */
import * as THREE from 'three';
import type { PlayerActionId } from '../types/game';
import type { ProjectileView, Telegraph } from '../types/battle';

const DEG = Math.PI / 180;
const TELEGRAPH_COLOR = 0xff6a3a;
const TELEGRAPH_ACTIVE_COLOR = 0xffe0a0;
const GROUND_Y = 0.09;

interface Transient {
  readonly object: THREE.Object3D;
  delay: number;
  life: number;
  readonly maxLife: number;
  readonly onUpdate: (p: number, obj: THREE.Object3D) => void;
  readonly materials: THREE.Material[];
}

/** 扇形（-Z 方向が中心）。facing + PI で Y 回転させると facing 方向を向く */
const fanGeometry = (inner: number, outer: number, angleDeg: number): THREE.BufferGeometry => {
  const a = angleDeg * DEG;
  const g = new THREE.RingGeometry(inner, outer, 20, 1, Math.PI / 2 - a / 2, a);
  g.rotateX(-Math.PI / 2);
  return g;
};

export class Effects {
  private readonly scene: THREE.Scene;
  private readonly transients: Transient[] = [];
  private readonly circlePool: THREE.Group[] = [];
  private readonly arcPool: THREE.Group[] = [];
  private readonly boltPool: THREE.Group[] = [];
  private readonly fanCache = new Map<string, THREE.BufferGeometry>();
  private readonly shared: { dispose(): void }[] = [];
  private readonly ringGeo: THREE.RingGeometry;
  private readonly discGeo: THREE.CircleGeometry;
  private readonly spikeGeo: THREE.ConeGeometry;
  private readonly sparkGeo: THREE.OctahedronGeometry;
  private readonly boltCoreGeo: THREE.IcosahedronGeometry;
  private readonly ghostGeo: THREE.ConeGeometry;
  private readonly spikeMat: THREE.MeshLambertMaterial;
  /** 直前フレームで判定が出ていた予兆（根の噴出を一度だけ出すため） */
  private prevActive = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.ringGeo = this.keep(new THREE.RingGeometry(0.92, 1, 32).rotateX(-Math.PI / 2));
    this.discGeo = this.keep(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2));
    this.spikeGeo = this.keep(new THREE.ConeGeometry(0.28, 1.8, 4));
    this.sparkGeo = this.keep(new THREE.OctahedronGeometry(0.08, 0));
    this.boltCoreGeo = this.keep(new THREE.IcosahedronGeometry(0.22, 0));
    this.ghostGeo = this.keep(new THREE.ConeGeometry(0.42, 1.3, 6));
    this.spikeMat = this.keep(new THREE.MeshLambertMaterial({ color: 0x9a7a52, emissive: 0x2a1a08, flatShading: true }));
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.shared.push(x);
    return x;
  }

  private fan(inner: number, outer: number, angle: number): THREE.BufferGeometry {
    const key = `${inner}:${outer}:${angle}`;
    let g = this.fanCache.get(key);
    if (!g) {
      g = this.keep(fanGeometry(inner, outer, angle));
      this.fanCache.set(key, g);
    }
    return g;
  }

  private static glowMat(color: number, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
  }

  // --------------------------------------------------------------------------
  // 予兆（毎フレーム）
  // --------------------------------------------------------------------------

  private poolGet(pool: THREE.Group[], index: number, make: () => THREE.Group): THREE.Group {
    let g = pool[index];
    if (!g) {
      g = make();
      pool[index] = g;
      this.scene.add(g);
    }
    g.visible = true;
    return g;
  }

  private makeTelegraphGroup(outline: THREE.BufferGeometry | null, fill: THREE.BufferGeometry | null): THREE.Group {
    const g = new THREE.Group();
    const outlineMesh = new THREE.Mesh(outline ?? this.ringGeo, Effects.glowMat(TELEGRAPH_COLOR, 0.9));
    const fillMesh = new THREE.Mesh(fill ?? this.discGeo, Effects.glowMat(TELEGRAPH_COLOR, 0.35));
    outlineMesh.name = 'outline';
    fillMesh.name = 'fill';
    g.add(outlineMesh, fillMesh);
    return g;
  }

  private styleTelegraph(g: THREE.Group, t: Telegraph, time: number): void {
    const outline = g.getObjectByName('outline');
    const fill = g.getObjectByName('fill');
    if (!(outline instanceof THREE.Mesh) || !(fill instanceof THREE.Mesh)) return;
    const om = outline.material;
    const fm = fill.material;
    if (!(om instanceof THREE.MeshBasicMaterial) || !(fm instanceof THREE.MeshBasicMaterial)) return;
    const blink = t.progress > 0.7 ? 0.5 + 0.5 * Math.sin(time * 40) : 1;
    om.color.setHex(t.active ? TELEGRAPH_ACTIVE_COLOR : TELEGRAPH_COLOR);
    fm.color.setHex(t.active ? TELEGRAPH_ACTIVE_COLOR : TELEGRAPH_COLOR);
    om.opacity = t.active ? 1 : 0.55 + 0.45 * blink;
    fm.opacity = t.active ? 0.7 : 0.15 + 0.3 * t.progress;
    fill.scale.setScalar(t.active ? 1 : Math.max(0.02, t.progress));
  }

  updateTelegraphs(list: readonly Telegraph[], time: number): void {
    let ci = 0;
    let ai = 0;
    let anyActive = false;
    for (const t of list) {
      if (t.active) anyActive = true;
      if (t.kind === 'circle') {
        const g = this.poolGet(this.circlePool, ci++, () => this.makeTelegraphGroup(null, null));
        g.position.set(t.x, GROUND_Y, t.z);
        g.scale.setScalar(t.radius);
        this.styleTelegraph(g, t, time);
      } else {
        const g = this.poolGet(this.arcPool, ai++, () =>
          this.makeTelegraphGroup(this.fan(t.radius - 0.12, t.radius, t.angle), this.fan(0, t.radius, t.angle)),
        );
        g.position.set(t.x, GROUND_Y, t.z);
        g.rotation.y = t.facing + Math.PI;
        this.styleTelegraph(g, t, time);
      }
    }
    for (let i = ci; i < this.circlePool.length; i++) this.circlePool[i]!.visible = false;
    for (let i = ai; i < this.arcPool.length; i++) this.arcPool[i]!.visible = false;

    // 判定が出た瞬間に根を突き出す
    if (anyActive && !this.prevActive) {
      for (const t of list) {
        if (t.kind === 'circle') this.spawnRootSpikes(t.x, t.z, t.radius, 7);
        else this.spawnSweepSpikes(t.x, t.z, t.radius, t.facing, t.angle);
      }
    }
    this.prevActive = anyActive;
  }

  private spawnSpikeGroup(positions: readonly (readonly [number, number, number])[]): void {
    const g = new THREE.Group();
    for (const [x, z, tilt] of positions) {
      const s = new THREE.Mesh(this.spikeGeo, this.spikeMat);
      s.position.set(x, 0, z);
      s.rotation.set(tilt, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4);
      g.add(s);
    }
    this.add(g, 0, 0.75, (p, obj) => {
      // 0→0.2 で突き出し、最後に沈む
      const up = p < 0.2 ? p / 0.2 : p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1;
      obj.scale.set(1, Math.max(0.01, up), 1);
    }, []);
  }

  private spawnRootSpikes(cx: number, cz: number, radius: number, count: number): void {
    const pos: [number, number, number][] = [[cx, cz, 0]];
    for (let i = 0; i < count - 1; i++) {
      const a = (i / (count - 1)) * Math.PI * 2;
      const r = radius * 0.55;
      pos.push([cx + Math.sin(a) * r, cz + Math.cos(a) * r, (Math.random() - 0.5) * 0.5]);
    }
    this.spawnSpikeGroup(pos);
  }

  private spawnSweepSpikes(cx: number, cz: number, radius: number, facing: number, angle: number): void {
    const pos: [number, number, number][] = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = facing - (angle * DEG) / 2 + (i / (n - 1)) * angle * DEG;
      const r = radius * (0.55 + Math.random() * 0.35);
      pos.push([cx + Math.sin(a) * r, cz + Math.cos(a) * r, 0.3]);
    }
    this.spawnSpikeGroup(pos);
  }

  // --------------------------------------------------------------------------
  // 魔法弾（毎フレーム）
  // --------------------------------------------------------------------------

  updateBolts(list: readonly ProjectileView[], time: number): void {
    list.forEach((b, i) => {
      const g = this.poolGet(this.boltPool, i, () => {
        const grp = new THREE.Group();
        grp.add(new THREE.Mesh(this.boltCoreGeo, new THREE.MeshBasicMaterial({ color: 0xfff1c2 })));
        const halo = new THREE.Mesh(this.boltCoreGeo, Effects.glowMat(0xffa94d, 0.45));
        halo.scale.setScalar(2.1);
        grp.add(halo);
        return grp;
      });
      g.position.set(b.position.x, b.position.y, b.position.z);
      g.rotation.set(time * 7, time * 5, 0);
    });
    for (let i = list.length; i < this.boltPool.length; i++) this.boltPool[i]!.visible = false;
  }

  // --------------------------------------------------------------------------
  // 一時エフェクト
  // --------------------------------------------------------------------------

  private add(obj: THREE.Object3D, delay: number, life: number, onUpdate: Transient['onUpdate'], materials: THREE.Material[]): void {
    obj.visible = delay <= 0;
    this.scene.add(obj);
    this.transients.push({ object: obj, delay, life, maxLife: life, onUpdate, materials });
  }

  /** ランタンの軌跡（扇形の光） */
  slash(action: PlayerActionId, x: number, y: number, z: number, facing: number, range: number, angle: number, startup: number): void {
    const strong = action === 'ability_strike' || action === 'attack_3';
    const mat = Effects.glowMat(strong ? 0xffd27a : 0xffe9b8, strong ? 0.75 : 0.55);
    const mesh = new THREE.Mesh(this.fan(range * 0.45, range, angle), mat);
    mesh.position.set(x, y + (action === 'ability_strike' ? 0.3 : 0.9), z);
    mesh.rotation.y = facing + Math.PI;
    if (action === 'attack_3' || action === 'ability_strike') mesh.rotation.x = action === 'ability_strike' ? 0 : 0.35;
    this.add(mesh, startup, 0.18, (p) => {
      mat.opacity = (strong ? 0.75 : 0.55) * (1 - p);
    }, [mat]);
  }

  /** ヒットの火花。body_block のときは苔の胞子色で多めに */
  sparks(x: number, y: number, z: number, bodyBlock: boolean, big: boolean): void {
    const color = bodyBlock ? 0x9cff7a : 0xffc46b;
    const mat = new THREE.MeshBasicMaterial({ color });
    const g = new THREE.Group();
    const n = big ? 16 : 9;
    const vel: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.Mesh(this.sparkGeo, mat);
      g.add(s);
      vel.push(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.1, Math.random() - 0.5).normalize().multiplyScalar(3 + Math.random() * 4));
    }
    g.position.set(x, y, z);
    this.add(g, 0, 0.35, (p, obj) => {
      obj.children.forEach((c, i) => {
        const v = vel[i];
        if (v) c.position.copy(v).multiplyScalar(p * 0.35);
        c.scale.setScalar(1 - p);
      });
    }, [mat]);
  }

  /** 着弾 */
  burst(x: number, y: number, z: number): void {
    const mat = Effects.glowMat(0xffb85c, 0.8);
    const m = new THREE.Mesh(this.boltCoreGeo, mat);
    m.position.set(x, y, z);
    this.add(m, 0, 0.25, (p, obj) => {
      obj.scale.setScalar(1 + p * 4);
      mat.opacity = 0.8 * (1 - p);
    }, [mat]);
  }

  /** 回復: 足元から立ちのぼる光の輪 */
  heal(x: number, z: number): void {
    for (let i = 0; i < 3; i++) {
      const mat = Effects.glowMat(0xb8ffb0, 0.7);
      const m = new THREE.Mesh(this.ringGeo, mat);
      m.position.set(x, 0.1, z);
      this.add(m, i * 0.12, 0.7, (p, obj) => {
        obj.position.y = 0.1 + p * 1.8;
        obj.scale.setScalar(0.7 + p * 0.4);
        mat.opacity = 0.7 * (1 - p);
      }, [mat]);
    }
  }

  /** 回避の残像 */
  ghost(x: number, z: number, facing: number): void {
    const mat = Effects.glowMat(0x8fb8ff, 0.35);
    const m = new THREE.Mesh(this.ghostGeo, mat);
    m.position.set(x, 0.65, z);
    m.rotation.y = facing;
    this.add(m, 0, 0.3, (p) => {
      mat.opacity = 0.35 * (1 - p);
    }, [mat]);
  }

  /** ジャスト回避: 広がる波紋 */
  justDodge(x: number, z: number): void {
    const mat = Effects.glowMat(0x9ff6ff, 0.9);
    const m = new THREE.Mesh(this.ringGeo, mat);
    m.position.set(x, 0.12, z);
    this.add(m, 0, 0.5, (p, obj) => {
      obj.scale.setScalar(0.5 + p * 5);
      mat.opacity = 0.9 * (1 - p);
    }, [mat]);
  }

  update(dt: number): void {
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const tr = this.transients[i]!;
      if (tr.delay > 0) {
        tr.delay -= dt;
        if (tr.delay > 0) continue;
        tr.object.visible = true;
      }
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.object.removeFromParent();
        for (const m of tr.materials) m.dispose();
        this.transients.splice(i, 1);
        continue;
      }
      tr.onUpdate(1 - tr.life / tr.maxLife, tr.object);
    }
  }

  /** リトライ時に一時エフェクトを消す */
  clear(): void {
    for (const tr of this.transients) {
      tr.object.removeFromParent();
      for (const m of tr.materials) m.dispose();
    }
    this.transients.length = 0;
    this.prevActive = false;
  }

  dispose(): void {
    this.clear();
    for (const pool of [this.circlePool, this.arcPool, this.boltPool]) {
      for (const g of pool) {
        g.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        g.removeFromParent();
      }
    }
    for (const s of this.shared) s.dispose();
  }
}
