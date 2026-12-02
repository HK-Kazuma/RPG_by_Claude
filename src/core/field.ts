/**
 * フィールド探索と謎解きのゲームロジック（固定ステップ）。第1章「根に水を還す」。
 *
 * - プレイヤーの移動・攻撃・アビリティは戦闘と同じ Player を使う（敵はいない）。
 * - 水門・蔓は攻撃（近接・灯弾）で叩くと状態が変わり、PuzzleRuntime（puzzle.ts）が失敗／解決を判定する。
 * - 石碑の「調べる」は main（物語 UI）に任せる（takeSteleRequest）。会話中は step を呼ばない（ヒントタイマーも止まる）。
 * - 描画用の FieldView と、FieldEvent / BattleEvent（プレイヤーの動き）を出す。
 */
import { BALANCE } from '../data/balance';
import { VALLEY_CH1_TEXT } from '../data/valley_ch1';
import { Player } from '../entities/player';
import { routeLeaf, waterFlow } from '../entities/rootWaterGimmick';
import type { ActionDefinition, SteleId } from '../types/game';
import type { BattleEvent, ProjectileView } from '../types/battle';
import type { FieldEvent, FieldLayout, FieldPrompt, FieldTarget, FieldView, FloatingLeafView, PuzzleCheckResult, PuzzleRuleSet } from '../types/field';
import { CameraController } from './camera';
import type { Button, Input } from './input';
import { distXZ, segmentCircleT, vec3, type MutableVec3 } from './math';
import { PuzzleRuntime } from './puzzle';

/** 同じ要素を続けて叩いても、この秒数は状態を変えない（3段コンボで開け閉めを繰り返さないように） */
const TARGET_COOLDOWN = 1.0;
/** 押し流されるまで（水没の演出） → 暗転 → 入口に戻る */
const FLOOD_SECONDS = 1.2;
const FADE_SECONDS = 0.6;
/** 解決してから大根が持ち上がりきるまで（この間は操作できない） */
const ROOT_RISE_SECONDS = 4.0;
/** 解決後、物語に戻るまでの余韻 */
const SOLVED_HOLD_SECONDS = 1.2;
const ROOT_TWITCH_DECAY = 1.2;
/** 苔の葉の流れる速さ（m/秒）と、続けて流せるまでの間隔 */
const LEAF_SPEED = 3.2;
const LEAF_COOLDOWN = 1.5;
const LEAF_FADE_SECONDS = 1.5;
const BOLT_HEIGHT = 1.2;

interface Leaf {
  readonly id: number;
  readonly path: readonly { x: number; z: number }[];
  readonly ending: keyof typeof VALLEY_CH1_TEXT.leaf;
  traveled: number;
  readonly length: number;
  fade: number;
  readonly pos: MutableVec3;
}

interface Bolt {
  readonly id: number;
  readonly pos: MutableVec3;
  readonly yaw: number;
  traveled: number;
}

export class Field {
  readonly layout: FieldLayout;
  readonly player: Player;
  readonly camera: CameraController;
  readonly puzzle: PuzzleRuntime;
  private time = 0;
  private fieldEvents: FieldEvent[] = [];
  private actionEvents: BattleEvent[] = [];
  private readonly changedAt = new Map<string, number>();
  private readonly cooldownUntil = new Map<string, number>();
  private leaves: Leaf[] = [];
  private nextLeafId = 1;
  private leafReadyAt = 0;
  private bolts: Bolt[] = [];
  private nextBoltId = 1;
  private floodTimer = 0;
  private fadeTimer = 0;
  private pendingReset: readonly string[] = [];
  private lineAfterFade: string | null = null;
  private rootTwitch = 0;
  private solvedElapsed = -1;
  private steleRequest: SteleId | null = null;
  private introduced = false;

  constructor(layout: FieldLayout, rules: PuzzleRuleSet) {
    this.layout = layout;
    this.puzzle = new PuzzleRuntime(rules);
    this.player = new Player(BALANCE.playerGrowth[0], layout.checkpoint);
    this.player.state.facing = layout.checkpointFacing;
    this.camera = new CameraController(layout.checkpointFacing);
    for (const id of Object.keys(rules.initial)) this.changedAt.set(id, -10);
  }

  /** 解決して大根が持ち上がりきり、物語に戻ってよい */
  get finished(): boolean {
    return this.solvedElapsed >= ROOT_RISE_SECONDS + SOLVED_HOLD_SECONDS;
  }

  /** 「調べる」で石碑が選ばれた（main が物語 UI で見せる）。取り出すと消える */
  takeSteleRequest(): SteleId | null {
    const r = this.steleRequest;
    this.steleRequest = null;
    return r;
  }

  /** 石碑を読み終えた（ヒントや記録用） */
  markSteleRead(id: SteleId): void {
    this.puzzle.markSteleRead(id);
  }

  drainEvents(): { field: FieldEvent[]; action: BattleEvent[] } {
    const out = { field: this.fieldEvents, action: this.actionEvents };
    this.fieldEvents = [];
    this.actionEvents = [];
    return out;
  }

  private say(text: string): void {
    this.fieldEvents.push({ type: 'line', speaker: this.puzzle.rules.hintPolicy.speaker, text });
  }

  /** 操作を受け付けない演出中か */
  private get locked(): boolean {
    return this.floodTimer > 0 || this.fadeTimer > 0 || this.solvedElapsed >= 0;
  }

  step(dt: number, input: Input): void {
    const pressed = input.takePressed();
    const mouse = input.takeMouseDelta();
    const stick = input.getStickLook();
    this.time += dt;

    if (!this.introduced) {
      this.introduced = true;
      this.say(VALLEY_CH1_TEXT.enter);
    }

    const canAct = !this.locked;
    if (canAct) {
      if (pressed.has('interact') || pressed.has('retry')) this.interact();
      if (pressed.has('hint')) this.say(this.puzzle.currentHint() ?? VALLEY_CH1_TEXT.askEmpty);
    }

    this.player.step(dt, {
      time: this.time,
      arena: this.layout.ground,
      cameraYaw: this.camera.viewYaw,
      move: canAct ? input.getMove() : { x: 0, y: 0 },
      pressed: canAct ? pressed : new Set<Button>(),
      lockTarget: null,
      onMeleeActive: (d) => this.resolveMelee(d),
      onFireBolt: () => this.fireBolt(),
      emit: (ev) => this.actionEvents.push(ev),
    });

    this.updateBolts(dt);
    this.updateLeaves(dt);
    this.updateFailureEffects(dt);
    this.rootTwitch = Math.max(0, this.rootTwitch - dt / ROOT_TWITCH_DECAY);
    if (this.solvedElapsed >= 0) this.solvedElapsed += dt;

    // ヒントタイマー（演出中は止める）
    if (canAct) {
      const hint = this.puzzle.tick(dt);
      if (hint) this.say(hint.text);
    }

    this.camera.update(
      dt,
      { mouse, stick },
      { ...this.player.pos, facing: this.player.state.facing, moving: this.player.view().moving },
      null,
      this.layout.ground,
    );
  }

  // --------------------------------------------------------------------------
  // 調べる
  // --------------------------------------------------------------------------

  private nearestInteractable(): FieldLayout['interactables'][number] | null {
    let best: FieldLayout['interactables'][number] | null = null;
    let bestD = Infinity;
    for (const it of this.layout.interactables) {
      const d = distXZ(this.player.pos, it);
      if (d <= it.reach && d < bestD) {
        best = it;
        bestD = d;
      }
    }
    return best;
  }

  private interact(): void {
    const it = this.nearestInteractable();
    if (!it) return;
    if (it.kind === 'stele' && it.steleId) {
      this.steleRequest = it.steleId;
    } else if (it.kind === 'leaf_pile') {
      this.dropLeaf();
    }
  }

  private dropLeaf(): void {
    if (this.time < this.leafReadyAt) return;
    this.leafReadyAt = this.time + LEAF_COOLDOWN;
    const route = routeLeaf(this.layout, this.puzzle.state.elementStates);
    let length = 0;
    for (let i = 1; i < route.path.length; i++) {
      const a = route.path[i - 1];
      const b = route.path[i];
      if (a && b) length += distXZ(a, b);
    }
    const start = route.path[0] ?? { x: 0, z: 0 };
    this.leaves.push({
      id: this.nextLeafId++,
      path: route.path,
      ending: route.ending,
      traveled: 0,
      length,
      fade: 0,
      pos: vec3(start.x, 0.05, start.z),
    });
    this.fieldEvents.push({ type: 'leaf_dropped', position: { x: start.x, y: 0, z: start.z } });
  }

  private updateLeaves(dt: number): void {
    const survivors: Leaf[] = [];
    for (const leaf of this.leaves) {
      if (leaf.traveled < leaf.length) {
        leaf.traveled = Math.min(leaf.length, leaf.traveled + LEAF_SPEED * dt);
        if (leaf.traveled >= leaf.length) this.say(VALLEY_CH1_TEXT.leaf[leaf.ending]);
      } else {
        leaf.fade += dt / LEAF_FADE_SECONDS;
      }
      // 折れ線上の位置
      let rest = leaf.traveled;
      for (let i = 1; i < leaf.path.length; i++) {
        const a = leaf.path[i - 1];
        const b = leaf.path[i];
        if (!a || !b) continue;
        const seg = distXZ(a, b);
        if (rest <= seg || i === leaf.path.length - 1) {
          const t = seg > 0 ? Math.min(1, rest / seg) : 1;
          leaf.pos.x = a.x + (b.x - a.x) * t;
          leaf.pos.z = a.z + (b.z - a.z) * t;
          break;
        }
        rest -= seg;
      }
      if (leaf.fade < 1) survivors.push(leaf);
    }
    this.leaves = survivors;
  }

  // --------------------------------------------------------------------------
  // 叩く（水門・蔓）
  // --------------------------------------------------------------------------

  private resolveMelee(d: ActionDefinition): void {
    for (const t of this.layout.targets) {
      if (this.player.arcHits(d, { x: t.x, y: t.baseY, z: t.z }, t.radius, t.height)) {
        this.strikeTarget(t);
        return;
      }
    }
  }

  private fireBolt(): void {
    const p = this.player;
    this.bolts.push({
      id: this.nextBoltId++,
      pos: vec3(p.pos.x + Math.sin(p.state.facing) * 0.6, p.pos.y + BOLT_HEIGHT, p.pos.z + Math.cos(p.state.facing) * 0.6),
      yaw: p.state.facing,
      traveled: 0,
    });
  }

  private updateBolts(dt: number): void {
    const bolt = BALANCE.abilities.bolt;
    const survivors: Bolt[] = [];
    for (const b of this.bolts) {
      const step = bolt.projectileSpeed * dt;
      const nx = b.pos.x + Math.sin(b.yaw) * step;
      const nz = b.pos.z + Math.cos(b.yaw) * step;
      const target = this.layout.targets.find(
        (t) => segmentCircleT(b.pos.x, b.pos.z, nx, nz, t.x, t.z, t.radius) !== null && b.pos.y <= t.baseY + t.height + 0.5,
      );
      const wall = this.layout.ground.obstacles.some(
        (o) => b.pos.y < o.height && segmentCircleT(b.pos.x, b.pos.z, nx, nz, o.x, o.z, o.radius) !== null,
      );
      b.pos.x = nx;
      b.pos.z = nz;
      b.traveled += step;
      if (target) {
        this.strikeTarget(target);
        this.actionEvents.push({ type: 'projectile_hit', position: { ...b.pos } });
        continue;
      }
      if (wall) {
        this.actionEvents.push({ type: 'projectile_hit', position: { ...b.pos } });
        continue;
      }
      if (b.traveled < bolt.maxRange) survivors.push(b);
    }
    this.bolts = survivors;
  }

  private strikeTarget(t: FieldTarget): void {
    if (this.locked) return;
    if ((this.cooldownUntil.get(t.elementId) ?? 0) > this.time) return;
    this.cooldownUntil.set(t.elementId, this.time + TARGET_COOLDOWN);
    const cur = this.puzzle.elementState(t.elementId);
    let next: string | null = null;
    if (t.kind === 'gate') next = cur === 'open' ? 'closed' : 'open';
    else if (cur === 'hanging') next = 'dropped';
    if (next === null || this.puzzle.solved) return;
    const result = this.puzzle.setElement(t.elementId, next);
    this.changedAt.set(t.elementId, this.time);
    this.fieldEvents.push({ type: 'element_changed', elementId: t.elementId, state: next, position: { x: t.x, y: t.baseY + 1, z: t.z } });
    if (t.kind === 'vine') this.say(VALLEY_CH1_TEXT.vineCut);
    this.handleResult(result);
  }

  private handleResult(result: PuzzleCheckResult): void {
    if (result.kind === 'solved') {
      this.solvedElapsed = 0;
      this.fieldEvents.push({ type: 'solved' });
      this.say(VALLEY_CH1_TEXT.solved);
      return;
    }
    if (result.kind !== 'failure') return;
    const f = result.failure;
    const key = f.result ?? f.effect;
    this.fieldEvents.push({ type: 'puzzle_failure', result: key });
    switch (f.effect) {
      case 'push_player_to_checkpoint':
        // 水があふれる → 暗転して入口へ。autoReset の要素（水門B）は暗転中に元へ戻す（見た目だけ遅らせる）
        this.floodTimer = FLOOD_SECONDS;
        this.pendingReset = f.autoReset ?? [];
        break;
      case 'root_twitch_only':
        this.rootTwitch = 1;
        break;
      default:
        break;
    }
    const line = VALLEY_CH1_TEXT.failure[key];
    if (!line) return;
    // 押し流されるときは、入口に戻ってから話す
    if (f.effect === 'push_player_to_checkpoint') this.lineAfterFade = line;
    else this.say(line);
  }

  private updateFailureEffects(dt: number): void {
    if (this.floodTimer > 0) {
      this.floodTimer -= dt;
      if (this.floodTimer <= 0) {
        this.floodTimer = 0;
        this.fadeTimer = FADE_SECONDS * 2;
      }
    } else if (this.fadeTimer > 0) {
      const before = this.fadeTimer;
      this.fadeTimer = Math.max(0, this.fadeTimer - dt);
      // 真っ暗になった瞬間に入口へ戻し、水門を元に戻す
      if (before > FADE_SECONDS && this.fadeTimer <= FADE_SECONDS) {
        const cp = this.layout.checkpoint;
        this.player.pos.x = cp.x;
        this.player.pos.y = cp.y;
        this.player.pos.z = cp.z;
        this.player.state.facing = this.layout.checkpointFacing;
        for (const id of this.pendingReset) {
          this.changedAt.set(id, this.time);
          const state = this.puzzle.elementState(id) ?? '';
          const t = this.layout.targets.find((x) => x.elementId === id);
          this.fieldEvents.push({ type: 'element_changed', elementId: id, state, position: { x: t?.x ?? 0, y: 1, z: t?.z ?? 0 } });
        }
        this.pendingReset = [];
        if (this.lineAfterFade) this.say(this.lineAfterFade);
        this.lineAfterFade = null;
      }
    }
  }

  // --------------------------------------------------------------------------
  // 表示
  // --------------------------------------------------------------------------

  /** 見た目上の要素の状態（autoReset は暗転まで開いたまま見せる） */
  private shownState(id: string): string {
    if (this.pendingReset.includes(id)) {
      const init = this.puzzle.rules.initial[id];
      return init === 'closed' ? 'open' : 'closed';
    }
    return this.puzzle.elementState(id) ?? '';
  }

  private prompt(): FieldPrompt | null {
    if (this.locked) return null;
    const it = this.nearestInteractable();
    if (it) return { action: 'interact', label: it.label, position: { x: it.x, y: 1.8, z: it.z } };
    const p = this.player.pos;
    for (const t of this.layout.targets) {
      if (distXZ(p, t) > t.radius + 2.6) continue;
      const state = this.puzzle.elementState(t.elementId);
      if (t.kind === 'vine' && state !== 'hanging') continue;
      const suffix = t.kind === 'gate' ? `（${state === 'open' ? VALLEY_CH1_TEXT.gateOpen : VALLEY_CH1_TEXT.gateClosed}）` : '';
      return { action: 'attack', label: `${t.label}${suffix}`, position: { x: t.x, y: t.baseY + t.height + 0.4, z: t.z } };
    }
    return null;
  }

  view(): FieldView {
    const states: Record<string, string> = {};
    for (const id of Object.keys(this.puzzle.state.elementStates)) states[id] = this.shownState(id);
    const leaves: FloatingLeafView[] = this.leaves.map((l) => ({ id: l.id, position: { ...l.pos }, fade: l.fade }));
    const projectiles: ProjectileView[] = this.bolts.map((b) => ({ id: b.id, position: { ...b.pos } }));
    const flood = this.floodTimer > 0 ? 1 - this.floodTimer / FLOOD_SECONDS : this.fadeTimer > FADE_SECONDS ? 1 : 0;
    const fade = this.fadeTimer > 0 ? 1 - Math.abs(this.fadeTimer - FADE_SECONDS) / FADE_SECONDS : 0;
    return {
      time: this.time,
      player: this.player.view(),
      camera: this.camera.pose(),
      targets: Object.keys(states).map((id) => ({ elementId: id, state: states[id] ?? '', sinceChange: this.time - (this.changedAt.get(id) ?? -10) })),
      water: waterFlow(states, this.floodTimer > 0 || this.fadeTimer > FADE_SECONDS),
      leaves,
      projectiles,
      rootRise: this.solvedElapsed < 0 ? 0 : Math.min(1, this.solvedElapsed / ROOT_RISE_SECONDS),
      rootTwitch: this.rootTwitch,
      flood,
      fade,
      prompt: this.prompt(),
      solved: this.puzzle.solved,
      hintStage: this.puzzle.state.hintStage,
    };
  }
}
