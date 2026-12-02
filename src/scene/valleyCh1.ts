/**
 * 第1章 苔の谷ミドリ「水路の分かれ目」の3D背景と、謎解きの仕掛け（水門・水路・倒木・大根）の見た目。
 *
 * - 白い天蓋の下（影のない、均一で明るい光）。灯ノ里と同じく、どこか褪せた色。
 * - 苔の色で水路を見分けられるようにする: 濃い緑 = 今の道、白く乾いた苔 = かつての道、石 = 下段への溝。
 * - 状態は FieldView から読むだけでロジックは持たない。すべてコード生成のローポリ。
 */
import * as THREE from 'three';
import type { ChannelSegment, FieldLayout, FieldView } from '../types/field';

export const VALLEY_PALETTE = {
  sky: 0xe9ebe4,
  fog: 0xdfe3da,
  ground: 0x5f8a4e,
  groundAlt: 0x4f7a42,
  groundPale: 0x8aa877,
  cliff: 0x7d857a,
  cliffMoss: 0x5f7f52,
  wetMoss: 0x24502a,
  dryMoss: 0xe8e6cf,
  stoneBed: 0x6f746c,
  edge: 0x8d9187,
  water: 0x8fd3e0,
  waterDeep: 0x5aa8bb,
  bark: 0x6a5039,
  barkDark: 0x45321f,
  leaf: 0x6f9b4a,
  leafDark: 0x3d6a37,
  rune: 0x7fe6d4,
  hollow: 0x0a0f0c,
  vine: 0x4c6b2a,
} as const;

const rng = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
};

const flat = (color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

/** 水門の板が開閉しきるまでの秒数 */
const GATE_ANIM = 0.35;
/** 倒木が落ちて転がり、谷底へ消えるまで */
const LOG_DROP = 0.5;
const LOG_ROLL = 2.2;
const MAX_LEAVES = 6;

interface GateParts {
  readonly plank: THREE.Mesh;
}

export class ValleyCh1 {
  readonly group = new THREE.Group();
  private readonly layout: FieldLayout;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly waterMats = new Map<string, THREE.MeshBasicMaterial>();
  private readonly gates = new Map<string, GateParts>();
  private readonly runeMat: THREE.MeshBasicMaterial;
  private readonly waterfall: THREE.Mesh;
  private readonly waterfallMat: THREE.MeshBasicMaterial;
  private readonly terraceWater: THREE.Mesh;
  private readonly terraceMat: THREE.MeshBasicMaterial;
  private readonly overflow: THREE.Mesh;
  private readonly overflowMat: THREE.MeshBasicMaterial;
  private readonly dammedLeaves = new THREE.Group();
  private readonly log = new THREE.Group();
  private readonly logRope: THREE.Mesh;
  private readonly stakeRope: THREE.Mesh;
  private readonly cutRope: THREE.Mesh;
  private readonly rootGroup = new THREE.Group();
  private readonly rootCurtain = new THREE.Group();
  private readonly sleepers: THREE.Mesh[] = [];
  private readonly floatingLeaves: THREE.Mesh[] = [];
  private readonly floatingLeafMat: THREE.MeshLambertMaterial;
  private readonly motes: THREE.Points;
  private readonly moteSpeeds: Float32Array;

  constructor(scene: THREE.Scene, layout: FieldLayout) {
    this.layout = layout;
    scene.background = new THREE.Color(VALLEY_PALETTE.sky);
    scene.fog = new THREE.Fog(VALLEY_PALETTE.fog, 22, 70);

    // 天蓋の光: 全方向から均一。方向光は弱く、面の向きが分かる程度
    this.group.add(new THREE.HemisphereLight(0xffffff, 0x8b9a7c, 2.2));
    const soft = new THREE.DirectionalLight(0xffffff, 0.55);
    soft.position.set(4, 20, 6);
    this.group.add(soft);

    this.runeMat = this.track(new THREE.MeshBasicMaterial({ color: VALLEY_PALETTE.rune, transparent: true, opacity: 0.6, depthWrite: false }));

    this.buildGround(layout.ground.floorRadius);
    this.buildCliffs(layout.ground.floorRadius, layout.waterfall);
    this.buildSurroundings();
    this.buildSpring();
    for (const c of layout.channels) this.buildChannel(c);
    for (const t of layout.targets) if (t.kind === 'gate') this.buildGate(t.elementId, t.x, t.z, t.facing);
    for (const r of layout.rocks) this.buildRock(r.x, r.z, r.radius, r.height);
    for (const it of layout.interactables) {
      if (it.kind === 'stele') this.buildStele(it.x, it.z, it.facing);
      else this.buildLeafPile(it.x, it.z);
    }

    // 滝
    this.waterfallMat = this.track(new THREE.MeshBasicMaterial({ color: VALLEY_PALETTE.water, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    this.waterfall = new THREE.Mesh(this.track(new THREE.PlaneGeometry(2.0, 14, 1, 6)), this.waterfallMat);
    const wf = layout.waterfall;
    this.waterfall.position.set(wf.x + Math.sin(wf.facing) * 1.2, -7, wf.z + Math.cos(wf.facing) * 1.2);
    this.waterfall.rotation.y = wf.facing + Math.PI / 2;
    this.group.add(this.waterfall);

    // 下段の足場（一段低い石の窪み）と、水没したときの水面
    const lt = layout.lowerTerrace;
    const basin = new THREE.Mesh(this.track(new THREE.CircleGeometry(lt.radius, 12)), this.track(flat(VALLEY_PALETTE.stoneBed)));
    basin.rotation.x = -Math.PI / 2;
    basin.position.set(lt.x, 0.025, lt.z);
    this.group.add(basin);
    const rimGeo = this.track(new THREE.DodecahedronGeometry(0.45, 0));
    const rimMat = this.track(flat(VALLEY_PALETTE.edge));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const s = new THREE.Mesh(rimGeo, rimMat);
      s.position.set(lt.x + Math.sin(a) * lt.radius, 0.15, lt.z + Math.cos(a) * lt.radius);
      s.scale.set(1, 0.5, 1);
      this.group.add(s);
    }
    this.terraceMat = this.track(new THREE.MeshBasicMaterial({ color: VALLEY_PALETTE.waterDeep, transparent: true, opacity: 0, depthWrite: false }));
    this.terraceWater = new THREE.Mesh(this.track(new THREE.CircleGeometry(1, 20)), this.terraceMat);
    this.terraceWater.rotation.x = -Math.PI / 2;
    this.terraceWater.position.set(lt.x, 0.12, lt.z);
    this.group.add(this.terraceWater);

    // 倒木と蔓
    const ropeMat = this.track(flat(VALLEY_PALETTE.vine));
    const ropeGeo = this.track(new THREE.CylinderGeometry(0.06, 0.06, 1, 4));
    this.logRope = new THREE.Mesh(ropeGeo, ropeMat);
    this.stakeRope = new THREE.Mesh(ropeGeo, ropeMat);
    this.cutRope = new THREE.Mesh(ropeGeo, ropeMat);
    this.buildVineTree();
    this.buildLog();
    this.overflowMat = this.track(new THREE.MeshBasicMaterial({ color: VALLEY_PALETTE.water, transparent: true, opacity: 0, depthWrite: false }));
    this.overflow = new THREE.Mesh(this.track(new THREE.CircleGeometry(2.4, 14)), this.overflowMat);
    this.overflow.rotation.x = -Math.PI / 2;
    this.overflow.position.set(layout.log.x - 1.2, 0.1, layout.log.z);
    this.group.add(this.overflow);
    this.buildDammedLeaves();

    this.buildGreatRoot();

    // 流れる苔の葉
    this.floatingLeafMat = this.track(flat(VALLEY_PALETTE.leaf, { side: THREE.DoubleSide, transparent: true }));
    const leafGeo = this.track(new THREE.CircleGeometry(0.35, 5));
    for (let i = 0; i < MAX_LEAVES; i++) {
      const m = new THREE.Mesh(leafGeo, this.floatingLeafMat);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(1, 1.6, 1);
      m.visible = false;
      this.floatingLeaves.push(m);
      this.group.add(m);
    }

    const { points, speeds } = this.buildMotes(layout.ground.floorRadius);
    this.motes = points;
    this.moteSpeeds = speeds;

    scene.add(this.group);
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  // ==========================================================================
  // 地形
  // ==========================================================================

  /** 苔の地面（面ごとに色を散らした1枚のメッシュ） */
  private buildGround(radius: number): void {
    const rand = rng(31);
    const geo = this.track(new THREE.RingGeometry(0.01, radius + 1.5, 36, 9).toNonIndexed());
    const pos = geo.getAttribute('position');
    const colors: number[] = [];
    const a = new THREE.Color(VALLEY_PALETTE.ground);
    const b = new THREE.Color(VALLEY_PALETTE.groundAlt);
    const p = new THREE.Color(VALLEY_PALETTE.groundPale);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 3) {
      c.copy(a).lerp(b, rand());
      if (rand() < 0.15) c.lerp(p, 0.5);
      for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const ground = new THREE.Mesh(geo, this.track(flat(0xffffff, { vertexColors: true })));
    ground.rotation.x = -Math.PI / 2;
    this.group.add(ground);
  }

  /** 谷を囲む苔むした崖。入口（+Z）と滝の口は開けておく */
  private buildCliffs(radius: number, waterfall: FieldLayout['waterfall']): void {
    const rand = rng(17);
    const geo = this.track(new THREE.DodecahedronGeometry(1, 0));
    const count = 70;
    const mesh = new THREE.InstancedMesh(geo, this.track(flat(VALLEY_PALETTE.cliff)), count);
    const mossMesh = new THREE.InstancedMesh(geo, this.track(flat(VALLEY_PALETTE.cliffMoss)), count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const wfAngle = Math.atan2(waterfall.x, waterfall.z);
    let n = 0;
    let nm = 0;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const toEntrance = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
      if (toEntrance < 0.28) continue; // 入口
      if (Math.abs(Math.atan2(Math.sin(ang - wfAngle), Math.cos(ang - wfAngle))) < 0.12) continue; // 滝の口
      const r = radius + 2.2 + rand() * 1.5;
      const h = 3 + rand() * 6;
      e.set(rand() * 0.5, rand() * Math.PI, rand() * 0.5);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(Math.sin(ang) * r, h * 0.45, Math.cos(ang) * r), q, new THREE.Vector3(2.4 + rand(), h, 2.4 + rand()));
      mesh.setMatrixAt(n++, m);
      if (rand() < 0.6) {
        m.compose(new THREE.Vector3(Math.sin(ang) * (r - 0.6), h * 0.9, Math.cos(ang) * (r - 0.6)), q, new THREE.Vector3(2.0, 0.7, 2.0));
        mossMesh.setMatrixAt(nm++, m);
      }
    }
    mesh.count = n;
    mossMesh.count = nm;
    this.group.add(mesh, mossMesh);
  }

  /** 谷の外: 低い地面と、天蓋の光に霞む木々 */
  private buildSurroundings(): void {
    const rand = rng(23);
    const low = new THREE.Mesh(this.track(new THREE.CircleGeometry(120, 24)), this.track(flat(0x9aac8d)));
    low.rotation.x = -Math.PI / 2;
    low.position.y = -14;
    this.group.add(low);
    const treeGeo = this.track(new THREE.ConeGeometry(2.2, 10, 5));
    const trees = new THREE.InstancedMesh(treeGeo, this.track(flat(0x6f8d68)), 50);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 50; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 32 + rand() * 30;
      const s = 0.9 + rand() * 1.3;
      m.makeScale(s, s * (0.8 + rand() * 0.6), s);
      m.setPosition(Math.sin(ang) * r, 2 + 4 * s, Math.cos(ang) * r);
      trees.setMatrixAt(i, m);
    }
    this.group.add(trees);
  }

  private buildSpring(): void {
    const s = this.layout.spring;
    const stoneGeo = this.track(new THREE.DodecahedronGeometry(0.6, 0));
    const stoneMat = this.track(flat(VALLEY_PALETTE.edge));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, stoneMat);
      st.position.set(s.x + Math.sin(a) * s.radius, 0.25, s.z + Math.cos(a) * s.radius);
      st.scale.set(1.1, 0.6, 1.1);
      this.group.add(st);
    }
    const water = new THREE.Mesh(this.track(new THREE.CircleGeometry(s.radius, 16)), this.track(new THREE.MeshBasicMaterial({ color: VALLEY_PALETTE.waterDeep })));
    water.rotation.x = -Math.PI / 2;
    water.position.set(s.x, 0.12, s.z);
    this.group.add(water);
  }

  /** 水路: 溝の底（苔の色）・縁石・水面（流れているときだけ見える） */
  private buildChannel(c: ChannelSegment): void {
    const bedColor = c.moss === 'wet' ? VALLEY_PALETTE.wetMoss : c.moss === 'dry' ? VALLEY_PALETTE.dryMoss : VALLEY_PALETTE.stoneBed;
    const bedMat = this.track(flat(bedColor));
    const edgeMat = this.track(flat(VALLEY_PALETTE.edge));
    const waterMat = this.track(new THREE.MeshBasicMaterial({ color: VALLEY_PALETTE.water, transparent: true, opacity: 0, depthWrite: false }));
    this.waterMats.set(c.id, waterMat);
    const unit = this.track(new THREE.PlaneGeometry(1, 1));
    const edgeGeo = this.track(new THREE.BoxGeometry(0.25, 0.22, 1));
    for (let i = 1; i < c.points.length; i++) {
      const a = c.points[i - 1];
      const b = c.points[i];
      if (!a || !b) continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z) + c.width * 0.5;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      const bed = new THREE.Mesh(unit, bedMat);
      bed.rotation.set(-Math.PI / 2, 0, yaw);
      bed.scale.set(c.width, len, 1);
      bed.position.set(mx, 0.03, mz);
      this.group.add(bed);
      const water = new THREE.Mesh(unit, waterMat);
      water.rotation.set(-Math.PI / 2, 0, yaw);
      water.scale.set(c.width * 0.8, len, 1);
      water.position.set(mx, 0.09, mz);
      this.group.add(water);
      for (const side of [-1, 1]) {
        const edge = new THREE.Mesh(edgeGeo, edgeMat);
        edge.rotation.y = yaw;
        edge.scale.z = len;
        edge.position.set(mx + Math.cos(yaw) * side * (c.width / 2 + 0.12), 0.1, mz - Math.sin(yaw) * side * (c.width / 2 + 0.12));
        this.group.add(edge);
      }
    }
  }

  /** 水門: 2本の柱と、上下する板（上がっている = 開） */
  private buildGate(id: string, x: number, z: number, facing: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = facing;
    const stone = this.track(flat(0x8c9087));
    const postGeo = this.track(new THREE.BoxGeometry(0.45, 2.6, 0.45));
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, stone);
      post.position.set(side * 0.95, 1.3, 0);
      g.add(post);
    }
    const lintel = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.4, 0.35, 0.55)), stone);
    lintel.position.y = 2.7;
    g.add(lintel);
    const band = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.42, 0.08, 0.57)), this.runeMat);
    band.position.y = 2.55;
    g.add(band);
    const plank = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.5, 1.2, 0.2)), this.track(flat(VALLEY_PALETTE.bark)));
    plank.position.y = 0.6;
    g.add(plank);
    // 板の苔（閉じたままの水門ほど苔むしている）
    const moss = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.52, 0.18, 0.24)), this.track(flat(VALLEY_PALETTE.wetMoss)));
    moss.position.y = -0.5;
    plank.add(moss);
    this.gates.set(id, { plank });
    this.group.add(g);
  }

  private buildRock(x: number, z: number, radius: number, height: number): void {
    const rock = new THREE.Mesh(this.track(new THREE.DodecahedronGeometry(1, 0)), this.track(flat(VALLEY_PALETTE.cliff)));
    rock.position.set(x, height * 0.4, z);
    rock.scale.set(radius * 1.1, height * 0.6, radius);
    this.group.add(rock);
    const moss = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(1, 0)), this.track(flat(VALLEY_PALETTE.cliffMoss)));
    moss.position.set(x, height * 0.8, z);
    moss.scale.set(radius * 0.9, 0.3, radius * 0.8);
    this.group.add(moss);
  }

  private buildStele(x: number, z: number, facing: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = facing;
    const stone = this.track(flat(0x9a9d92));
    const base = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.6, 0.35, 0.9)), stone);
    base.position.y = 0.17;
    g.add(base);
    const slab = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.1, 2.0, 0.35)), stone);
    slab.position.y = 1.35;
    g.add(slab);
    // 彫られた文字の光（縦の筋）
    const glyphGeo = this.track(new THREE.PlaneGeometry(0.06, 1.3));
    for (let i = 0; i < 3; i++) {
      const glyph = new THREE.Mesh(glyphGeo, this.runeMat);
      glyph.position.set(-0.25 + i * 0.25, 1.4, 0.18);
      g.add(glyph);
    }
    const moss = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(0.5, 0)), this.track(flat(VALLEY_PALETTE.cliffMoss)));
    moss.position.set(0.35, 2.3, 0);
    moss.scale.set(1, 0.35, 0.7);
    g.add(moss);
    this.group.add(g);
  }

  private buildLeafPile(x: number, z: number): void {
    const rand = rng(41);
    const geo = this.track(new THREE.CircleGeometry(0.55, 5));
    const mats = [this.track(flat(VALLEY_PALETTE.leaf, { side: THREE.DoubleSide })), this.track(flat(VALLEY_PALETTE.leafDark, { side: THREE.DoubleSide }))];
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(geo, mats[i % 2]);
      leaf.rotation.set(-Math.PI / 2 + (rand() - 0.5) * 0.6, 0, rand() * Math.PI * 2);
      leaf.scale.set(1, 1.7, 1);
      leaf.position.set(x + (rand() - 0.5) * 1.2, 0.08 + i * 0.04, z + (rand() - 0.5) * 1.2);
      this.group.add(leaf);
    }
  }

  // ==========================================================================
  // 倒木・蔓・大根
  // ==========================================================================

  /** 枝の先（倒木を吊る蔓が下がる位置） */
  private branchTip(): THREE.Vector3 {
    const l = this.layout.log;
    return new THREE.Vector3(l.x + 0.6, 5.6, l.z + 1.0);
  }

  private buildVineTree(): void {
    const t = this.layout.vineTree;
    const bark = this.track(flat(VALLEY_PALETTE.bark));
    const trunk = new THREE.Mesh(this.track(new THREE.CylinderGeometry(t.radius * 0.7, t.radius, 8, 7)), bark);
    trunk.position.set(t.x, 4, t.z);
    this.group.add(trunk);
    const tip = this.branchTip();
    const from = new THREE.Vector3(t.x, 5.4, t.z);
    const branch = this.stretch(new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.18, 0.32, 1, 5)), bark), from, tip);
    this.group.add(branch);
    const crownMat = this.track(flat(VALLEY_PALETTE.leafDark));
    const crownGeo = this.track(new THREE.IcosahedronGeometry(1, 0));
    for (const [dx, dy, dz, s] of [[0, 8.5, 0, 3], [1.5, 7.5, -1.2, 2.2], [-1.2, 7.8, 1.2, 2.3]] as const) {
      const c = new THREE.Mesh(crownGeo, crownMat);
      c.position.set(t.x + dx, dy, t.z + dz);
      c.scale.set(s, s * 0.7, s);
      this.group.add(c);
    }
    // 根元の杭（ここに蔓が結ばれている。叩いて切る）
    const target = this.layout.targets.find((x) => x.kind === 'vine');
    if (target) {
      const stake = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.12, 0.16, 1.0, 5)), this.track(flat(VALLEY_PALETTE.barkDark)));
      stake.position.set(target.x, 0.5, target.z);
      this.group.add(stake);
      this.stretch(this.stakeRope, new THREE.Vector3(target.x, 0.9, target.z), tip);
      this.group.add(this.stakeRope);
      // 切れたあとに垂れる端
      this.stretch(this.cutRope, new THREE.Vector3(target.x, 0.9, target.z), new THREE.Vector3(target.x + 0.2, 0.05, target.z + 0.5));
      this.cutRope.visible = false;
      this.group.add(this.cutRope);
    }
    this.group.add(this.logRope);
  }

  /** 円柱（高さ 1、Y 軸）を a → b に伸ばして置く */
  private stretch(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): THREE.Mesh {
    const dir = new THREE.Vector3().subVectors(b, a);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.scale.set(1, dir.length(), 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  }

  /** 倒木: 下の端が水路に噛み、上の端が蔓で吊られて斜めに止まっている */
  private buildLog(): void {
    const l = this.layout.log;
    const body = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.55, 0.65, l.length, 7)), this.track(flat(VALLEY_PALETTE.bark)));
    body.rotation.x = Math.PI / 2; // 軸を Z に
    this.log.add(body);
    for (const end of [-1, 1]) {
      const ring = new THREE.Mesh(this.track(new THREE.CircleGeometry(0.55, 7)), this.track(flat(0xb59a72, { side: THREE.DoubleSide })));
      ring.position.z = (end * l.length) / 2 + end * 0.01;
      this.log.add(ring);
    }
    const moss = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.9, 0.2, l.length * 0.6)), this.track(flat(VALLEY_PALETTE.cliffMoss)));
    moss.position.y = 0.55;
    this.log.add(moss);
    this.group.add(this.log);
  }

  private buildDammedLeaves(): void {
    const rand = rng(77);
    const l = this.layout.log;
    const geo = this.track(new THREE.CircleGeometry(0.3, 5));
    const mat = this.track(flat(VALLEY_PALETTE.leaf, { side: THREE.DoubleSide }));
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.set(-Math.PI / 2, 0, rand() * Math.PI);
      m.scale.set(1, 1.6, 1);
      m.position.set(l.x - 0.9 - rand() * 1.2, 0.13, l.z + (rand() - 0.5) * 1.2);
      this.dammedLeaves.add(m);
    }
    this.dammedLeaves.visible = false;
    this.group.add(this.dammedLeaves);
  }

  /** 大根（水を吸うと持ち上がる）と、根の隙間の洞 */
  private buildGreatRoot(): void {
    const r = this.layout.greatRoot;
    const rand = rng(99);
    this.rootGroup.position.set(r.x, 0, r.z);
    this.rootGroup.rotation.y = r.facing;
    const bark = this.track(flat(VALLEY_PALETTE.bark));
    const barkDark = this.track(flat(VALLEY_PALETTE.barkDark));
    const dryBark = this.track(flat(0x8a7558));
    const trunk = new THREE.Mesh(this.track(new THREE.CylinderGeometry(r.radius * 0.8, r.radius * 1.2, 18, 9)), bark);
    trunk.position.y = 9;
    this.rootGroup.add(trunk);
    const crown = this.track(flat(VALLEY_PALETTE.leafDark));
    const crownGeo = this.track(new THREE.IcosahedronGeometry(1, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const c = new THREE.Mesh(crownGeo, crown);
      const s = 4 + rand() * 3;
      c.scale.set(s, s * 0.6, s);
      c.position.set(Math.sin(a) * 5, 18 + rand() * 3, Math.cos(a) * 5);
      this.rootGroup.add(c);
    }
    // 洞（根元の暗い穴。持ち上がると見える）
    const hollow = new THREE.Mesh(this.track(new THREE.CircleGeometry(1, 10)), this.track(new THREE.MeshBasicMaterial({ color: VALLEY_PALETTE.hollow })));
    hollow.scale.set(1.6, 1.8, 1);
    hollow.position.set(0, 1.5, r.radius * 1.12);
    this.rootGroup.add(hollow);
    const sleeperMat = this.track(new THREE.MeshBasicMaterial({ color: 0x24333c }));
    const sleeperGeo = this.track(new THREE.IcosahedronGeometry(0.3, 0));
    for (const [x, y] of [[-0.4, 0.95], [0.38, 0.85]] as const) {
      const s = new THREE.Mesh(sleeperGeo, sleeperMat);
      s.position.set(x, y, r.radius * 1.1);
      s.scale.set(1.2, 0.75, 1);
      s.visible = false;
      this.rootGroup.add(s);
      this.sleepers.push(s);
    }
    // 洞をふさぐ乾いた根の束（格子のように垂れ下がる。水を吸うと持ち上がって洞が開く）
    const barGeo = this.track(new THREE.CylinderGeometry(0.22, 0.38, 4.2, 5));
    for (let i = 0; i < 6; i++) {
      const x = -1.6 + (i / 5) * 3.2;
      const bar = new THREE.Mesh(barGeo, i % 2 ? dryBark : barkDark);
      bar.position.set(x, 1.9, r.radius * 1.12 + 0.35);
      bar.rotation.set(0.12, 0, (i - 2.5) * 0.06);
      this.rootCurtain.add(bar);
    }
    // 地を這う根
    const rootGeo = this.track(new THREE.CylinderGeometry(0.3, 0.75, 6.5, 5));
    for (let i = 0; i < 7; i++) {
      const a = -0.9 + (i / 6) * 1.8;
      const pivot = new THREE.Group();
      pivot.rotation.y = a * 0.6;
      const root = new THREE.Mesh(rootGeo, i % 2 ? dryBark : barkDark);
      root.rotation.x = Math.PI / 2 - 0.12;
      root.position.set(a * 0.9, 0.5, r.radius + 2.4);
      pivot.add(root);
      this.rootGroup.add(pivot);
    }
    this.rootGroup.add(this.rootCurtain);
    this.group.add(this.rootGroup);
  }

  private buildMotes(radius: number): { points: THREE.Points; speeds: Float32Array } {
    const rand = rng(3);
    const count = 60;
    const pos = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * radius;
      pos[i * 3] = Math.sin(a) * rr;
      pos[i * 3 + 1] = rand() * 8;
      pos[i * 3 + 2] = Math.cos(a) * rr;
      speeds[i] = 0.15 + rand() * 0.3;
    }
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      this.track(new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.7, depthWrite: false })),
    );
    this.group.add(points);
    return { points, speeds };
  }

  // ==========================================================================
  // 毎フレーム
  // ==========================================================================

  update(view: FieldView, time: number, dt: number): void {
    // 水面
    for (const [id, mat] of this.waterMats) {
      const flow = view.water[id] ?? 0;
      const target = flow > 0 ? 0.45 + flow * 0.3 + Math.sin(time * 4 + id.length) * 0.05 : 0;
      mat.opacity += (target - mat.opacity) * Math.min(1, dt * 3);
    }
    const fall = view.water.current ?? 0;
    this.waterfallMat.opacity += (fall * (0.7 + Math.sin(time * 9) * 0.08) - this.waterfallMat.opacity) * Math.min(1, dt * 3);
    this.waterfall.visible = this.waterfallMat.opacity > 0.02;

    // 下段の水没
    const lt = this.layout.lowerTerrace;
    const lower = Math.max(view.flood, (view.water.lower ?? 0) * 0.6);
    this.terraceMat.opacity = lower * 0.85;
    const rad = Math.max(0.01, lt.radius * (0.3 + lower * 0.9));
    this.terraceWater.scale.set(rad, rad, 1);
    this.terraceWater.visible = lower > 0.01;

    // 水門の板
    for (const t of view.targets) {
      const gate = this.gates.get(t.elementId);
      if (!gate) continue;
      const k = Math.min(1, t.sinceChange / GATE_ANIM);
      const openY = 2.0;
      const closedY = 0.6;
      const [from, to] = t.state === 'open' ? [closedY, openY] : [openY, closedY];
      gate.plank.position.y = from + (to - from) * (1 - (1 - k) * (1 - k));
    }

    this.updateLog(view);
    this.updateRoot(view, time);
    this.updateLeaves(view);

    // 光の粒
    const attr = this.motes.geometry.getAttribute('position');
    if (attr instanceof THREE.BufferAttribute) {
      const arr = attr.array;
      for (let i = 0; i < this.moteSpeeds.length; i++) {
        let y = (arr[i * 3 + 1] ?? 0) + (this.moteSpeeds[i] ?? 0.2) * dt;
        if (y > 9) y = 0;
        arr[i * 3 + 1] = y;
      }
      attr.needsUpdate = true;
    }
    this.runeMat.opacity = 0.45 + Math.sin(time * 1.3) * 0.15;
  }

  private updateLog(view: FieldView): void {
    const l = this.layout.log;
    const t = view.targets.find((x) => x.elementId === 'fallen_log');
    const dropped = t?.state === 'dropped';
    const tip = this.branchTip();
    // 吊られている姿勢: 上の端（+Z 側）が持ち上がった斜め
    const tilt = Math.asin(Math.min(0.95, (l.hangHeight - 0.5) / l.length));
    if (!dropped) {
      this.log.visible = true;
      this.log.position.set(l.x, 0.5 + (l.hangHeight - 0.5) / 2, l.z);
      this.log.rotation.set(-tilt, l.yaw, 0);
      this.logRope.visible = true;
      this.stretch(this.logRope, tip, new THREE.Vector3(l.x, l.hangHeight + 0.4, l.z + l.length / 2 - 0.4));
      this.stakeRope.visible = true;
      this.cutRope.visible = false;
    } else {
      const s = t?.sinceChange ?? 99;
      this.logRope.visible = false;
      this.stakeRope.visible = false;
      this.cutRope.visible = true;
      // 落ちる → 谷の外へ転がる → 消える
      const out = new THREE.Vector3(l.x, 0, l.z).normalize();
      if (s < LOG_DROP) {
        const k = s / LOG_DROP;
        this.log.position.set(l.x, 0.5 + ((l.hangHeight - 0.5) / 2) * (1 - k * k), l.z);
        this.log.rotation.set(-tilt * (1 - k), l.yaw, 0);
        this.log.visible = true;
      } else if (s < LOG_DROP + LOG_ROLL) {
        const k = (s - LOG_DROP) / LOG_ROLL;
        const d = k * k * 14;
        this.log.position.set(l.x + out.x * d, 0.6 - Math.max(0, d - 9) * 1.5, l.z + out.z * d);
        this.log.rotation.set(0, l.yaw, -d / 0.6);
        this.log.visible = true;
      } else {
        this.log.visible = false;
      }
    }
    // せき止められた水と葉（水門C が開いていて倒木が残っている）
    const dammed = !dropped && (view.water.old_upper ?? 0) > 0;
    this.dammedLeaves.visible = dammed;
    const target = dammed ? 0.7 : 0;
    this.overflowMat.opacity += (target - this.overflowMat.opacity) * 0.08;
    this.overflow.visible = this.overflowMat.opacity > 0.02;
  }

  private updateRoot(view: FieldView, time: number): void {
    const rise = view.rootRise;
    const ease = rise * rise * (3 - 2 * rise);
    this.rootGroup.position.y = ease * 1.6;
    const twitch = view.rootTwitch > 0 ? Math.sin(time * 30) * 0.04 * view.rootTwitch : 0;
    this.rootCurtain.rotation.x = twitch;
    this.rootCurtain.position.y = ease * 3.2 + (view.rootTwitch > 0 ? Math.abs(twitch) * 6 : 0);
    this.rootCurtain.scale.y = 1 - ease * 0.6;
    // 洞の奥の小さな影は、持ち上がる途中の約1秒だけ見える（伏線F06。カメラは寄せない）
    const glimpse = rise > 0.45 && rise < 0.75;
    for (const s of this.sleepers) s.visible = glimpse;
  }

  private updateLeaves(view: FieldView): void {
    this.floatingLeaves.forEach((m, i) => {
      const leaf = view.leaves[i];
      if (!leaf) {
        m.visible = false;
        return;
      }
      m.visible = true;
      m.position.set(leaf.position.x, 0.14, leaf.position.z);
      m.rotation.z = view.time * 1.5 + leaf.id;
    });
    this.floatingLeafMat.opacity = 1 - Math.max(0, ...view.leaves.map((l) => l.fade));
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }
}
