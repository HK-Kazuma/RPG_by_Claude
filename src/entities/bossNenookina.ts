/**
 * 第1章の守護者「根の翁」のAI（状態機械）。
 *
 * - guard_hollow（F06）: 背後の洞（hollowAnchor）から leashRadius 以上離れない。プレイヤーが遠いと洞の前へ戻る。
 * - body_block（F06）: 洞の方向へ向いた攻撃は体で受け止める（被ダメ倍率は Battle 側で計算）。
 * - root_sweep: 接近して根で横薙ぎ（前方扇形。地面に扇形の予兆）。
 * - root_burst: 予兆付き範囲攻撃。プレイヤーの周囲に円の予兆を出し、時間差で根が噴き出す。
 */
import { BALANCE, NENOOKINA_AI, NENOOKINA_MOTIONS } from '../data/balance';
import { DEG, clamp, distXZ, resolveArenaCollision, turnToward, vec3, wrapAngle, yawTo, type MutableVec3 } from '../core/math';
import type { BaseStats, BossLine, BossState, Ratio } from '../types/game';
import type { ArenaLayout, BattleEvent, BossAiState, BossView, Telegraph } from '../types/battle';
import { loadBossStory, type BossStoryData } from './bossData';

type BossAttackId = keyof typeof NENOOKINA_MOTIONS.actions;

/** 攻撃判定（Battle が プレイヤーと重なるか調べる） */
export type BossHitArea =
  | { readonly shape: 'arc'; readonly x: number; readonly z: number; readonly facing: number; readonly range: number; readonly angle: number }
  | { readonly shape: 'circle'; readonly x: number; readonly z: number; readonly radius: number };

export interface BossStepContext {
  readonly time: number;
  readonly arena: ArenaLayout;
  readonly playerPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly playerAlive: boolean;
  readonly random: () => number;
  readonly emit: (ev: BattleEvent) => void;
}

const BOSS_HEIGHT = 4.6;
const MARKER_HEIGHT = 5.4;
/** 洞の前に戻ったとみなす距離 */
const HOME_TOLERANCE = 1.5;
/** 近づいても届かないときに範囲攻撃へ切り替えるまで */
const APPROACH_TIMEOUT = 2.5;
/** 横薙ぎの予兆中、向きを合わせ続ける割合（残りは向きを固定して避けられるようにする） */
const SWEEP_TRACK_RATIO = 0.4;

export class BossNenookina {
  readonly pos: MutableVec3;
  readonly state: BossState;
  readonly stats: BaseStats;
  readonly story: BossStoryData;
  readonly radius = NENOOKINA_AI.radius;
  readonly height = BOSS_HEIGHT;
  ai: BossAiState = 'intro';
  private aiTimer = 0;
  private lastHitTime = -Infinity;
  private lastBurstTime = -Infinity;
  private burstTargets: { x: number; z: number }[] = [];
  private deadElapsed = 0;
  /** 攻撃ごとの通し番号（1回の攻撃でプレイヤーに当たるのは1回まで） */
  attackSerial = 0;
  private readonly anchor: { x: number; z: number };

  constructor(arena: ArenaLayout) {
    this.stats = BALANCE.bosses['boss.nenookina'] ?? { maxHp: 1500, attack: 18, magic: 0, defense: 8, poise: 80 };
    this.story = loadBossStory('boss.nenookina');
    this.anchor = { x: arena.hollowAnchor.x, z: arena.hollowAnchor.z };
    this.pos = vec3(arena.bossStart.x, arena.bossStart.y, arena.bossStart.z);
    this.state = {
      kind: 'boss',
      definitionId: 'boss.nenookina',
      hp: this.stats.maxHp,
      position: this.pos,
      facing: 0,
      layer: 'omote',
      currentAction: null,
      actionElapsed: 0,
      staggerAccum: 0,
      invincibleUntil: 0,
      phase: 1,
      behaviorUses: {},
      playedLines: [],
    };
    this.aiTimer = NENOOKINA_AI.introDuration;
  }

  get alive(): boolean {
    return this.state.hp > 0;
  }

  get hpRatio(): Ratio {
    return this.state.hp / this.stats.maxHp;
  }

  get anchorPos(): { readonly x: number; readonly z: number } {
    return this.anchor;
  }

  private get action(): BossAttackId | null {
    const a = this.state.currentAction;
    return a === 'root_sweep' || a === 'root_burst' ? a : null;
  }

  private telegraphScale(): number {
    return this.state.phase >= 2 ? NENOOKINA_AI.phase2TelegraphScale : 1;
  }

  /** 実際の発生時間（フェーズ2で短くなる） */
  private startupOf(id: BossAttackId): number {
    return NENOOKINA_MOTIONS.actions[id].startup * this.telegraphScale();
  }

  /** 台詞を再生（trigger が一致し、未再生のもの。配列順） */
  private playLines(ctx: BossStepContext, match: (l: BossLine) => boolean): void {
    this.story.lines.forEach((line, i) => {
      if (this.state.playedLines.includes(i) || !match(line)) return;
      this.state.playedLines.push(i);
      ctx.emit({ type: 'line', speaker: line.speaker, text: line.text, display: line.display ?? 'speech' });
    });
  }

  /** 被弾。ダメージ計算は Battle 側で済ませる */
  takeHit(amount: number, stagger: number, time: number, ctx: BossStepContext): boolean {
    if (!this.alive) return false;
    const s = this.state;
    const before = this.hpRatio;
    s.hp = Math.max(0, s.hp - amount);
    if (time - this.lastHitTime > BALANCE.hitReaction.staggerDecay) s.staggerAccum = 0;
    this.lastHitTime = time;
    s.staggerAccum += stagger;
    const after = this.hpRatio;

    // HP しきい値の台詞・フェーズ移行
    this.playLines(ctx, (l) => l.trigger === 'hp_below' && before >= l.value && after < l.value);
    if (s.phase === 1 && after < NENOOKINA_AI.phase2Below) s.phase = 2;

    if (!this.alive) {
      this.ai = 'dead';
      this.deadElapsed = 0;
      s.currentAction = null;
      this.burstTargets = [];
      this.playLines(ctx, (l) => l.trigger === 'defeat');
      return false;
    }
    if (s.staggerAccum > this.stats.poise) {
      s.staggerAccum = 0;
      this.ai = 'stagger';
      this.aiTimer = BALANCE.hitReaction.enemyStaggerStun;
      s.currentAction = null;
      this.burstTargets = [];
      return true;
    }
    return false;
  }

  step(dt: number, ctx: BossStepContext): void {
    const s = this.state;
    if (this.ai === 'dead') {
      this.deadElapsed += dt;
      return;
    }
    const toPlayerYaw = yawTo(this.pos, ctx.playerPos);
    const playerDist = distXZ(this.pos, ctx.playerPos);
    const turn = NENOOKINA_AI.turnSpeed * DEG * dt;

    switch (this.ai) {
      case 'intro':
        this.playLines(ctx, (l) => l.trigger === 'battle_start');
        s.facing = turnToward(s.facing, toPlayerYaw, turn);
        this.aiTimer -= dt;
        if (this.aiTimer <= 0) this.enterIdle(ctx, 0.3);
        break;

      case 'idle':
        s.facing = turnToward(s.facing, toPlayerYaw, turn);
        this.aiTimer -= dt;
        if (this.aiTimer <= 0 && ctx.playerAlive) this.decide(ctx, playerDist);
        break;

      case 'approach': {
        s.facing = turnToward(s.facing, toPlayerYaw, turn);
        this.moveToward(ctx.playerPos, dt);
        this.aiTimer -= dt;
        if (distXZ(this.pos, ctx.playerPos) <= NENOOKINA_AI.meleeRange * 0.9) {
          this.startAttack('root_sweep', ctx);
        } else if (this.aiTimer <= 0 || this.atLeashEdge()) {
          // 洞から離れられない。届かない相手には範囲攻撃
          this.startAttack('root_burst', ctx);
        }
        break;
      }

      case 'return':
        s.facing = turnToward(s.facing, yawTo(this.pos, this.anchor), turn);
        this.moveToward(this.anchor, dt);
        if (distXZ(this.pos, this.anchor) < HOME_TOLERANCE) this.enterIdle(ctx, 0.2);
        break;

      case 'attack':
        this.advanceAttack(dt, ctx, toPlayerYaw, turn);
        break;

      case 'stagger':
        this.aiTimer -= dt;
        if (this.aiTimer <= 0) this.enterIdle(ctx, 0.4);
        break;
    }
    resolveArenaCollision(this.pos, this.radius, ctx.arena);
  }

  private decide(ctx: BossStepContext, playerDist: number): void {
    const { meleeRange, leashRadius, burstInterval } = NENOOKINA_AI;
    const burstReady = ctx.time - this.lastBurstTime >= burstInterval;
    const playerFromAnchor = distXZ(this.anchor, ctx.playerPos);
    if (playerDist <= meleeRange) {
      // 近ければ横薙ぎ。範囲攻撃が使えるときはたまに混ぜる
      this.startAttack(burstReady && ctx.random() < 0.25 ? 'root_burst' : 'root_sweep', ctx);
    } else if (playerFromAnchor > leashRadius + meleeRange + 2) {
      // 遠くにいる相手には近づかず、洞の前で範囲攻撃
      if (distXZ(this.pos, this.anchor) > HOME_TOLERANCE * 2) this.ai = 'return';
      else if (burstReady) this.startAttack('root_burst', ctx);
      else this.enterIdle(ctx, 0.5);
    } else if (burstReady && ctx.random() < 0.4) {
      this.startAttack('root_burst', ctx);
    } else {
      this.ai = 'approach';
      this.aiTimer = APPROACH_TIMEOUT;
    }
  }

  private enterIdle(ctx: BossStepContext, extra = 0): void {
    this.ai = 'idle';
    const { idleMin, idleMax } = NENOOKINA_AI;
    this.aiTimer = (idleMin + (idleMax - idleMin) * ctx.random()) * this.telegraphScale() + extra;
  }

  private moveToward(target: { x: number; z: number }, dt: number): void {
    const yaw = yawTo(this.pos, target);
    const step = NENOOKINA_AI.moveSpeed * dt;
    this.pos.x += Math.sin(yaw) * step;
    this.pos.z += Math.cos(yaw) * step;
    this.clampToLeash();
  }

  /** guard_hollow: 洞から leashRadius を超えない */
  private clampToLeash(): void {
    const dx = this.pos.x - this.anchor.x;
    const dz = this.pos.z - this.anchor.z;
    const d = Math.hypot(dx, dz);
    const max = NENOOKINA_AI.leashRadius;
    if (d > max) {
      this.pos.x = this.anchor.x + (dx / d) * max;
      this.pos.z = this.anchor.z + (dz / d) * max;
    }
  }

  private atLeashEdge(): boolean {
    return distXZ(this.pos, this.anchor) >= NENOOKINA_AI.leashRadius - 0.05;
  }

  private startAttack(id: BossAttackId, ctx: BossStepContext): void {
    this.ai = 'attack';
    this.state.currentAction = id;
    this.state.actionElapsed = 0;
    this.attackSerial += 1;
    if (id === 'root_burst') {
      this.lastBurstTime = ctx.time;
      this.burstTargets = this.pickBurstTargets(ctx);
    }
  }

  /** 範囲攻撃の円: 1つ目はプレイヤーの足元、残りはその周囲に散らす */
  private pickBurstTargets(ctx: BossStepContext): { x: number; z: number }[] {
    const count = NENOOKINA_AI.burstCount[this.state.phase >= 2 ? 1 : 0];
    const out = [{ x: ctx.playerPos.x, z: ctx.playerPos.z }];
    const base = ctx.random() * Math.PI * 2;
    const limit = ctx.arena.floorRadius - 1;
    for (let i = 1; i < count; i++) {
      const ang = base + ((i - 1) / (count - 1)) * Math.PI * 2;
      const r = NENOOKINA_AI.burstSpread * (0.75 + 0.25 * ctx.random());
      let x = ctx.playerPos.x + Math.sin(ang) * r;
      let z = ctx.playerPos.z + Math.cos(ang) * r;
      const d = Math.hypot(x, z);
      if (d > limit) {
        x *= limit / d;
        z *= limit / d;
      }
      out.push({ x, z });
    }
    return out;
  }

  private advanceAttack(dt: number, ctx: BossStepContext, toPlayerYaw: number, turn: number): void {
    const s = this.state;
    const id = this.action;
    if (!id) {
      this.enterIdle(ctx);
      return;
    }
    const def = NENOOKINA_MOTIONS.actions[id];
    const startup = this.startupOf(id);
    const prevT = s.actionElapsed;
    s.actionElapsed += dt;
    const t = s.actionElapsed;
    if (id === 'root_sweep' && t < startup * SWEEP_TRACK_RATIO) s.facing = turnToward(s.facing, toPlayerYaw, turn);
    if (prevT < startup && t >= startup) {
      ctx.emit({ type: 'boss_attack', action: id, position: { ...this.pos } });
    }
    if (t >= startup + def.active + def.recovery) {
      s.currentAction = null;
      this.burstTargets = [];
      this.enterIdle(ctx);
    }
  }

  /** いま判定が出ている攻撃範囲 */
  activeHitAreas(): BossHitArea[] {
    const id = this.action;
    if (!id || this.ai !== 'attack') return [];
    const def = NENOOKINA_MOTIONS.actions[id];
    const startup = this.startupOf(id);
    const t = this.state.actionElapsed;
    if (t < startup || t > startup + def.active) return [];
    const hb = def.hitbox;
    if (hb?.shape === 'arc') {
      return [{ shape: 'arc', x: this.pos.x, z: this.pos.z, facing: this.state.facing, range: hb.range, angle: hb.angle }];
    }
    if (hb?.shape === 'sphere') {
      return this.burstTargets.map((p) => ({ shape: 'circle', x: p.x, z: p.z, radius: hb.radius }));
    }
    return [];
  }

  /** 攻撃の倍率 */
  currentMultiplier(): number {
    const id = this.action;
    return id ? (NENOOKINA_MOTIONS.actions[id].multiplier ?? 1) : 1;
  }

  /** 地面に出す予兆 */
  telegraphs(): Telegraph[] {
    const id = this.action;
    if (!id || this.ai !== 'attack') return [];
    const def = NENOOKINA_MOTIONS.actions[id];
    const startup = this.startupOf(id);
    const t = this.state.actionElapsed;
    if (t > startup + def.active) return [];
    const progress = clamp(t / startup, 0, 1);
    const active = t >= startup;
    const hb = def.hitbox;
    if (hb?.shape === 'arc') {
      return [{ kind: 'arc', x: this.pos.x, z: this.pos.z, radius: hb.range, facing: this.state.facing, angle: hb.angle, progress, active }];
    }
    if (hb?.shape === 'sphere') {
      return this.burstTargets.map((p) => ({ kind: 'circle', x: p.x, z: p.z, radius: hb.radius, progress, active }));
    }
    return [];
  }

  /** プレイヤー→翁の向きが、翁→洞の向きとそろっているか（body_block） */
  isShieldingHollow(attacker: { x: number; z: number }): boolean {
    if (distXZ(this.pos, this.anchor) < 0.5) return true;
    const attackDir = yawTo(attacker, this.pos);
    const hollowDir = yawTo(this.pos, this.anchor);
    return Math.abs(wrapAngle(attackDir - hollowDir)) <= NENOOKINA_AI.bodyBlockAngle * DEG;
  }

  view(): BossView {
    const s = this.state;
    return {
      id: 'boss.nenookina',
      name: this.story.name,
      title: this.story.title,
      rewardVision: this.story.rewardVision,
      position: { ...this.pos },
      facing: s.facing,
      hp: s.hp,
      maxHp: this.stats.maxHp,
      aiState: this.ai,
      action: this.action,
      actionElapsed: s.actionElapsed / this.telegraphScale(),
      phase: s.phase,
      deadElapsed: this.deadElapsed,
      markerHeight: MARKER_HEIGHT,
    };
  }
}
