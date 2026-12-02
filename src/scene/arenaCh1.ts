/**
 * 第1章 守護者の間「大根の洞」の3D背景。
 * 苔むした円形の石舞台、古い柱、背後にそびえる大根（おおね）と洞、浮遊する光の粒、夜空。
 * すべてコード生成のローポリ（フラットシェーディング）。
 */
import * as THREE from 'three';
import type { ArenaLayout, CylinderObstacle } from '../types/battle';

export const PALETTE = {
  sky: 0x0b0e22,
  fog: 0x10152c,
  stoneA: 0x5b6470,
  stoneB: 0x48535e,
  stoneMoss: 0x3e5a45,
  groove: 0x1a1d26,
  rune: 0x7fe6d4,
  bark: 0x4a3526,
  barkDark: 0x2e2018,
  moss: 0x4f7a3a,
  leaf: 0x1e3324,
  hollow: 0x050a08,
  hollowGlow: 0x66ff99,
  moon: 0xaaccff,
} as const;

/** 疑似乱数（見た目を毎回同じにする） */
const rng = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
};

const flat = (color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export class ArenaCh1 {
  readonly group = new THREE.Group();
  private readonly runeMaterial: THREE.MeshBasicMaterial;
  private readonly motes: THREE.Points;
  private readonly moteSpeeds: Float32Array;
  private readonly sleepers: THREE.Mesh[] = [];
  private readonly hollowLight: THREE.PointLight;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(scene: THREE.Scene, layout: ArenaLayout) {
    scene.background = new THREE.Color(PALETTE.sky);
    scene.fog = new THREE.Fog(PALETTE.fog, 16, 58);

    // ライティング: 青い夜気の環境光＋月光。暖色はプレイヤーのランタン（models.ts）
    this.group.add(new THREE.HemisphereLight(0x6a78c8, 0x1c1610, 1.1));
    const moon = new THREE.DirectionalLight(PALETTE.moon, 1.3);
    moon.position.set(-8, 16, 10);
    this.group.add(moon);

    this.runeMaterial = new THREE.MeshBasicMaterial({ color: PALETTE.rune, transparent: true, opacity: 0.5, depthWrite: false });
    this.disposables.push(this.runeMaterial);

    this.buildFloor(layout.floorRadius);
    this.buildRim(layout.floorRadius);
    for (const o of layout.obstacles) {
      if (o.look === 'great_root') this.buildGreatRoot(o);
      else this.buildPillar(o);
    }
    this.buildSurroundings();
    this.buildStars();
    const { points, speeds } = this.buildMotes(layout.floorRadius);
    this.motes = points;
    this.moteSpeeds = speeds;

    const root = layout.obstacles.find((o) => o.look === 'great_root');
    this.hollowLight = new THREE.PointLight(PALETTE.hollowGlow, 4, 12, 1.2);
    this.hollowLight.position.set(root?.x ?? 0, 2.2, (root?.z ?? -17) + (root?.radius ?? 3) + 0.8);
    this.group.add(this.hollowLight);

    scene.add(this.group);
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  /** 同心円状に石畳を並べ、1つのジオメトリにまとめる（ドローコール1） */
  private buildFloor(radius: number): void {
    const rand = rng(7);
    const positions: number[] = [];
    const colors: number[] = [];
    const ringWidth = 2.2;
    const gap = 0.08;
    const cA = new THREE.Color(PALETTE.stoneA);
    const cB = new THREE.Color(PALETTE.stoneB);
    const cM = new THREE.Color(PALETTE.stoneMoss);
    const tmp = new THREE.Color();
    for (let r0 = 0; r0 < radius; r0 += ringWidth) {
      const r1 = Math.min(radius, r0 + ringWidth);
      const count = r0 === 0 ? 6 : Math.max(6, Math.round((Math.PI * 2 * (r0 + r1)) / 2 / 2.0));
      const offset = rand() * Math.PI;
      for (let i = 0; i < count; i++) {
        const a0 = offset + (i / count) * Math.PI * 2;
        const a1 = offset + ((i + 1) / count) * Math.PI * 2;
        const ri = r0 === 0 ? 0 : r0 + gap;
        const ro = r1 - gap;
        const ag = gap / Math.max(1, (r0 + r1) / 2);
        const h = (rand() - 0.5) * 0.06; // 石ごとのわずかな段差
        const pts = [
          [Math.sin(a0 + ag) * ri, Math.cos(a0 + ag) * ri],
          [Math.sin(a1 - ag) * ri, Math.cos(a1 - ag) * ri],
          [Math.sin(a1 - ag) * ro, Math.cos(a1 - ag) * ro],
          [Math.sin(a0 + ag) * ro, Math.cos(a0 + ag) * ro],
        ] as const;
        const [p0, p1, p2, p3] = pts;
        for (const [x, z] of [p0, p2, p1, p0, p3, p2]) positions.push(x, h, z);
        const m = rand();
        tmp.copy(cA).lerp(cB, rand());
        if (m < 0.3 + (r0 / radius) * 0.4) tmp.lerp(cM, 0.4 + rand() * 0.5); // 外周ほど苔むす
        for (let k = 0; k < 6; k++) colors.push(tmp.r, tmp.g, tmp.b);
      }
    }
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const tiles = new THREE.Mesh(geo, this.track(flat(0xffffff, { vertexColors: true })));
    tiles.position.y = 0.02;
    this.group.add(tiles);

    // 目地（石の下の暗い円盤）
    const base = new THREE.Mesh(this.track(new THREE.CircleGeometry(radius + 0.2, 40)), this.track(flat(PALETTE.groove)));
    base.rotation.x = -Math.PI / 2;
    this.group.add(base);

    // 床に刻まれた光る紋様（二重円と放射線）
    for (const [inner, outer] of [[5.4, 5.65], [11.0, 11.15]] as const) {
      const ring = new THREE.Mesh(this.track(new THREE.RingGeometry(inner, outer, 48)), this.runeMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.07;
      this.group.add(ring);
    }
    const spokeGeo = this.track(new THREE.PlaneGeometry(0.12, 5.3));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, this.runeMaterial);
      spoke.rotation.set(-Math.PI / 2, 0, a);
      spoke.position.set(Math.sin(a) * 8.3, 0.07, Math.cos(a) * 8.3);
      this.group.add(spoke);
    }
  }

  /** 外周の崩れた石垣 */
  private buildRim(radius: number): void {
    const rand = rng(21);
    const geo = this.track(new THREE.BoxGeometry(1, 1, 1));
    const mat = this.track(flat(PALETTE.stoneB));
    const count = 44;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let n = 0;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      if (rand() < 0.2) continue; // 崩れて途切れている
      const h = 0.4 + rand() * 1.4;
      const r = radius + 0.7;
      e.set((rand() - 0.5) * 0.2, -a, (rand() - 0.5) * 0.2);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(Math.sin(a) * r, h / 2 - 0.1, Math.cos(a) * r), q, new THREE.Vector3(2.4, h, 0.9));
      mesh.setMatrixAt(n++, m);
    }
    mesh.count = n;
    this.group.add(mesh);
  }

  private buildPillar(o: CylinderObstacle): void {
    const g = new THREE.Group();
    g.position.set(o.x, 0, o.z);
    const stone = this.track(flat(PALETTE.stoneA));
    const base = new THREE.Mesh(this.track(new THREE.BoxGeometry(o.radius * 2.4, 0.6, o.radius * 2.4)), stone);
    base.position.y = 0.3;
    g.add(base);
    const shaftH = o.height - 0.6;
    const shaft = new THREE.Mesh(this.track(new THREE.CylinderGeometry(o.radius * 0.8, o.radius, shaftH, 6)), stone);
    shaft.position.y = 0.6 + shaftH / 2;
    g.add(shaft);
    // 光る帯（古い文字）
    const band = new THREE.Mesh(this.track(new THREE.CylinderGeometry(o.radius * 0.93, o.radius * 0.95, 0.18, 6, 1, true)), this.runeMaterial);
    band.position.y = 1.8;
    g.add(band);
    // 苔
    const moss = this.track(flat(PALETTE.moss));
    if (o.look === 'pillar') {
      const cap = new THREE.Mesh(this.track(new THREE.BoxGeometry(o.radius * 2.6, 0.5, o.radius * 2.6)), stone);
      cap.position.y = o.height + 0.25;
      g.add(cap);
      const mossTop = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(o.radius * 1.2, 0)), moss);
      mossTop.scale.set(1.1, 0.35, 1.1);
      mossTop.position.y = o.height + 0.55;
      g.add(mossTop);
    } else {
      // 折れた柱: 斜めの断面と、床に転がるかけら
      const top = new THREE.Mesh(this.track(new THREE.ConeGeometry(o.radius * 0.82, 0.9, 6)), stone);
      top.position.y = o.height + 0.2;
      top.rotation.z = 0.5;
      g.add(top);
      const chunk = new THREE.Mesh(this.track(new THREE.CylinderGeometry(o.radius * 0.8, o.radius * 0.8, 2.6, 6)), stone);
      chunk.rotation.set(Math.PI / 2, 0, 0.9);
      chunk.position.set(o.radius * 2.2, o.radius * 0.7, o.radius * 0.8);
      g.add(chunk);
      const mossClump = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(0.6, 0)), moss);
      mossClump.scale.set(1.3, 0.5, 1);
      mossClump.position.set(o.radius * 1.6, 0.2, -o.radius);
      g.add(mossClump);
    }
    this.group.add(g);
  }

  /** 大根（おおね）と、根の翁が守る洞 */
  private buildGreatRoot(o: CylinderObstacle): void {
    const rand = rng(99);
    const g = new THREE.Group();
    g.position.set(o.x, 0, o.z);
    const bark = this.track(flat(PALETTE.bark));
    const barkDark = this.track(flat(PALETTE.barkDark));
    const trunk = new THREE.Mesh(this.track(new THREE.CylinderGeometry(o.radius * 0.8, o.radius * 1.25, o.height, 9)), bark);
    trunk.position.y = o.height / 2;
    g.add(trunk);
    // 樹冠（夜空に溶ける暗い葉）
    const leaf = this.track(flat(PALETTE.leaf));
    const leafGeo = this.track(new THREE.IcosahedronGeometry(1, 0));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const blob = new THREE.Mesh(leafGeo, leaf);
      const s = 4 + rand() * 3;
      blob.scale.set(s, s * 0.6, s);
      blob.position.set(Math.sin(a) * 5, o.height + rand() * 3, Math.cos(a) * 5 - 2);
      g.add(blob);
    }
    // 張り出す根（床の上を這う）
    const rootGeo = this.track(new THREE.CylinderGeometry(0.25, 0.9, 7, 5));
    for (let i = 0; i < 9; i++) {
      const a = -1.3 + (i / 8) * 2.6 + (rand() - 0.5) * 0.2;
      const root = new THREE.Mesh(rootGeo, i % 2 ? bark : barkDark);
      const pivot = new THREE.Group();
      pivot.rotation.y = a;
      root.rotation.x = Math.PI / 2 - 0.15;
      root.position.set(0, 0.4, o.radius + 2.6);
      pivot.add(root);
      g.add(pivot);
    }
    // 洞（うろ）: 正面（アリーナ側）の暗い穴
    const hollow = new THREE.Mesh(
      this.track(new THREE.CircleGeometry(1, 10)),
      this.track(new THREE.MeshBasicMaterial({ color: PALETTE.hollow })),
    );
    hollow.scale.set(1.7, 2.5, 1);
    hollow.position.set(0, 2.6, o.radius * 1.12);
    hollow.rotation.x = -0.08;
    g.add(hollow);
    const rim = new THREE.Mesh(this.track(new THREE.TorusGeometry(1, 0.22, 4, 10)), barkDark);
    rim.scale.set(1.8, 2.6, 1);
    rim.position.copy(hollow.position).add(new THREE.Vector3(0, 0, 0.05));
    rim.rotation.x = -0.08;
    g.add(rim);
    // 洞の奥に丸まって眠る小さな影（物語上の伏線。じっと見ないと気づかない程度）
    const sleeperMat = this.track(new THREE.MeshBasicMaterial({ color: 0x1b2a33 }));
    const sleeperGeo = this.track(new THREE.IcosahedronGeometry(0.32, 0));
    for (const [x, y] of [[-0.45, 1.0], [0.4, 0.9]] as const) {
      const s = new THREE.Mesh(sleeperGeo, sleeperMat);
      s.position.set(x, y + 0.6, o.radius * 1.1);
      s.scale.set(1.2, 0.75, 1);
      g.add(s);
      this.sleepers.push(s);
    }
    // 幹の苔
    const moss = this.track(flat(PALETTE.moss));
    const mossGeo = this.track(new THREE.IcosahedronGeometry(1, 0));
    for (let i = 0; i < 6; i++) {
      const a = -1.2 + rand() * 2.4;
      const m = new THREE.Mesh(mossGeo, moss);
      m.scale.set(0.9, 0.5, 0.6);
      m.position.set(Math.sin(a) * o.radius * 1.15, 4 + rand() * 6, Math.cos(a) * o.radius * 1.0);
      g.add(m);
    }
    this.group.add(g);
  }

  /** アリーナの外: 低い地面と、霧に沈む木々のシルエット */
  private buildSurroundings(): void {
    const rand = rng(5);
    const ground = new THREE.Mesh(this.track(new THREE.CircleGeometry(90, 24)), this.track(flat(0x1b2620)));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.6;
    this.group.add(ground);
    const treeGeo = this.track(new THREE.ConeGeometry(1.8, 9, 5));
    const trees = new THREE.InstancedMesh(treeGeo, this.track(flat(0x16241c)), 60);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 60; i++) {
      const a = rand() * Math.PI * 2;
      const r = 26 + rand() * 30;
      const s = 0.8 + rand() * 1.2;
      m.makeScale(s, s * (0.8 + rand() * 0.6), s);
      m.setPosition(Math.sin(a) * r, 3.5 * s, Math.cos(a) * r);
      trees.setMatrixAt(i, m);
    }
    this.group.add(trees);
  }

  private buildStars(): void {
    const rand = rng(11);
    const pos: number[] = [];
    for (let i = 0; i < 220; i++) {
      const a = rand() * Math.PI * 2;
      const el = 0.15 + rand() * 1.3;
      pos.push(Math.cos(el) * Math.sin(a) * 120, Math.sin(el) * 120, Math.cos(el) * Math.cos(a) * 120);
    }
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const stars = new THREE.Points(
      geo,
      this.track(new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1, sizeAttenuation: false, fog: false })),
    );
    this.group.add(stars);
  }

  /** 洞から立ちのぼる光の粒 */
  private buildMotes(radius: number): { points: THREE.Points; speeds: Float32Array } {
    const rand = rng(3);
    const count = 90;
    const pos = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      pos[i * 3] = Math.sin(a) * r;
      pos[i * 3 + 1] = rand() * 8;
      pos[i * 3 + 2] = Math.cos(a) * r;
      speeds[i] = 0.2 + rand() * 0.5;
    }
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      this.track(new THREE.PointsMaterial({
        color: 0xb8ffd8, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })),
    );
    this.group.add(points);
    return { points, speeds };
  }

  update(time: number, dt: number): void {
    this.runeMaterial.opacity = 0.35 + Math.sin(time * 1.3) * 0.15;
    const attr = this.motes.geometry.getAttribute('position');
    if (attr instanceof THREE.BufferAttribute) {
      const arr = attr.array;
      for (let i = 0; i < this.moteSpeeds.length; i++) {
        const speed = this.moteSpeeds[i] ?? 0.3;
        let y = (arr[i * 3 + 1] ?? 0) + speed * dt;
        if (y > 9) y = 0;
        arr[i * 3 + 1] = y;
        arr[i * 3] = (arr[i * 3] ?? 0) + Math.sin(time * 0.7 + i) * 0.25 * dt;
      }
      attr.needsUpdate = true;
    }
    this.sleepers.forEach((s, i) => s.scale.setY(0.75 + Math.sin(time * 1.1 + i * 2) * 0.05));
    this.hollowLight.intensity = 3.5 + Math.sin(time * 0.9) * 0.8;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }
}
