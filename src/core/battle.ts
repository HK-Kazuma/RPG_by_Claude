/**
 * 第1章 守護者戦のゲームロジック（固定ステップ）。
 * プレイヤー・根の翁・魔法弾・ロックオン・カメラをまとめ、描画用の BattleView とイベントを出す。
 */
import { ARENA_CH1 } from '../data/arena_ch1';
import { BALANCE, MOVEMENT, NENOOKINA_AI } from '../data/balance';
import { BossNenookina, type BossHitArea, type BossStepContext } from '../entities/bossNenookina';
import { Player } from '../entities/player';
import type { ActionDefinition } from '../types/game';
import type { ArenaLayout, BattleEvent, BattleResult, BattleView, ConsumableBag, ProjectileView } from '../types/battle';
import { CameraController } from './camera';
import { calcDamage } from './damage';
import type { Button, Input } from './input';
import { LockOnSystem, type LockCandidate } from './lockOn';
import { DEG, distXZ, pushOutOfCylinder, segmentCircleT, turnToward, vec3, wrapAngle, yawTo, type MutableVec3 } from './math';

/** 魔法弾の発射位置の高さ */
const BOLT_HEIGHT = 1.2;
/** 被弾後の無敵中の点滅の速さ（回/秒） */
const BLINK_RATE = 15;
/** 決着してから結果画面を出すまで */
const VICTORY_DELAY = 4.0;
const GAMEOVER_DELAY = 1.6;
/** 範囲攻撃（根の噴出）をジャンプでかわせる高さ */
const BURST_JUMP_CLEAR = 1.2;

interface Bolt {
  readonly id: number;
  readonly pos: MutableVec3;
  yaw: number;
  traveled: number;
}

export class Battle {
  readonly arena: ArenaLayout = ARENA_CH1;
  readonly player: Player;
  readonly boss: BossNenookina;
  readonly camera: CameraController;
  readonly lockOn = new LockOnSystem();
  private time = 0;
  private bolts: Bolt[] = [];
  private nextBoltId = 1;
  private events: BattleEvent[] = [];
  private hitStop = 0;
  private slowTimer = 0;
  private lastBossHitSerial = -1;
  private result: BattleResult = 'playing';
  private endTimer: number | null = null;
  private pendingResult: Exclude<BattleResult, 'playing'> | null = null;
  private killRewarded = false;
  /** 結果画面でリトライが押された（main が新しい Battle を作る） */
  retryRequested = false;
  private readonly bag: ConsumableBag | null;

  constructor(bag: ConsumableBag | null = null) {
    this.bag = bag;
    this.player = new Player(BALANCE.playerGrowth[0], this.arena.playerStart);
    this.boss = new BossNenookina(this.arena);
    this.camera = new CameraController(Math.PI);
  }

  private emit = (ev: BattleEvent): void => {
    this.events.push(ev);
  };

  drainEvents(): BattleEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  get currentResult(): BattleResult {
    return this.result;
  }

  private candidates(): LockCandidate[] {
    return [{ id: 'boss.nenookina', position: this.boss.pos, alive: this.boss.alive }];
  }

  private lockTargetPos(): { x: number; y: number; z: number } | null {
    const id = this.lockOn.targetId;
    if (!id) return null;
    const c = this.candidates().find((x) => x.id === id);
    return c ? c.position : null;
  }

  private bossCtx(): BossStepContext {
    return {
      time: this.time,
      arena: this.arena,
      playerPos: this.player.pos,
      playerAlive: this.player.alive,
      random: Math.random,
      emit: this.emit,
    };
  }

  /** 1固定ステップ */
  step(dt: number, input: Input): void {
    const pressed = input.takePressed();
    const mouse = input.takeMouseDelta();
    const stick = input.getStickLook();
    const player = this.player;

    if (this.result !== 'playing' && (pressed.has('retry') || pressed.has('attack'))) this.retryRequested = true;

    // ロックオン操作
    if (this.result === 'playing' && player.alive) this.handleLockInput(pressed);
    if (this.result === 'playing' && player.alive && pressed.has('item')) this.useConsumable();
    this.lockOn.update(dt, player.pos, this.camera.viewYaw, this.candidates(), this.arena);

    if (this.hitStop > 0) {
      this.hitStop -= dt;
    } else {
      this.time += dt;
      const worldDt = this.slowTimer > 0 ? dt * BALANCE.dodge.justSlowScale : dt;
      this.slowTimer = Math.max(0, this.slowTimer - dt);

      if (this.boss.alive) player.markCombat();
      player.step(dt, {
        time: this.time,
        arena: this.arena,
        cameraYaw: this.camera.viewYaw,
        move: this.result === 'playing' ? input.getMove() : { x: 0, y: 0 },
        pressed: this.result === 'playing' ? pressed : new Set<Button>(),
        lockTarget: this.lockTargetPos(),
        onMeleeActive: (d) => this.resolvePlayerMelee(d),
        onFireBolt: () => this.fireBolt(),
        emit: this.emit,
      });
      this.boss.step(worldDt, this.bossCtx());
      this.updateBolts(worldDt);
      this.resolveBossAttacks();
      this.separateBodies();
      player.blinkFlag = this.time < player.state.invincibleUntil && Math.floor(this.time * BLINK_RATE) % 2 === 0;
      this.checkEnd(dt);
    }

    this.camera.update(
      dt,
      { mouse, stick },
      { ...player.pos, facing: player.state.facing, moving: player.view().moving },
      this.lockTargetPos(),
      this.arena,
    );
  }

  private handleLockInput(pressed: ReadonlySet<Button>): void {
    const from = this.player.pos;
    if (pressed.has('lockOn')) {
      this.lockOn.toggle(from, this.camera.viewYaw, this.candidates(), this.arena);
      this.emit({ type: 'lock_on', targetId: this.lockOn.targetId });
    }
    if (pressed.has('switchLeft')) this.lockOn.switchTarget(-1, this.time, from, this.candidates());
    if (pressed.has('switchRight')) this.lockOn.switchTarget(1, this.time, from, this.candidates());
  }

  /** 白露の雫: 最大HPの割合だけ即座に回復する（docs/spec.md 9.1。使用の硬直はなし） */
  private useConsumable(): void {
    const player = this.player;
    if (!this.bag) return;
    if (player.state.hp >= player.state.stats.maxHp) return;
    const ratio = this.bag.use();
    if (ratio === null) {
      this.emit({ type: 'item_none' });
      return;
    }
    const before = player.state.hp;
    player.state.hp = Math.min(player.state.stats.maxHp, before + Math.round(player.state.stats.maxHp * ratio));
    this.emit({ type: 'item_used', name: this.bag.name, amount: player.state.hp - before, position: { ...player.pos } });
  }

  // --------------------------------------------------------------------------
  // プレイヤー → 根の翁
  // --------------------------------------------------------------------------

  private resolvePlayerMelee(d: ActionDefinition): void {
    const boss = this.boss;
    if (!boss.alive) return;
    if (!this.player.arcHits(d, boss.pos, boss.radius, boss.height)) return;
    this.damageBoss(d, this.player.state.stats.attack, this.player.pos);
  }

  private damageBoss(d: ActionDefinition, power: number, from: { x: number; z: number }): void {
    const boss = this.boss;
    const player = this.player;
    // body_block: 洞の方向へ向いた攻撃を体で受け止める（F06）
    const bodyBlock = boss.isShieldingHollow(from);
    const amount = calcDamage({
      kind: d.damageKind ?? 'physical',
      power,
      multiplier: d.multiplier ?? 1,
      defense: boss.stats.defense,
      sameLayer: player.state.layer === boss.state.layer,
      receiverMultiplier: bodyBlock ? NENOOKINA_AI.bodyBlockMultiplier : 1,
    });
    const staggered = boss.takeHit(amount, d.stagger ?? 0, this.time, this.bossCtx());
    player.gainAp(d.apGainOnHit ?? 0);
    player.markCombat();
    this.hitStop = Math.max(this.hitStop, d.hitStop ?? 0);
    this.emit({
      type: 'damage', target: 'boss', amount, staggered, bodyBlock,
      position: { x: boss.pos.x, y: boss.pos.y + 2.4, z: boss.pos.z },
    });
    if (!boss.alive && !this.killRewarded) {
      this.killRewarded = true;
      player.gainAp(BALANCE.ap.gainOnKill);
      this.camera.shake();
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
    const def = BALANCE.playerMotions.actions.ability_bolt;
    const radius = def.hitbox?.shape === 'projectile' ? def.hitbox.radius : 0.3;
    const target = this.lockTargetPos();
    const survivors: Bolt[] = [];
    for (const b of this.bolts) {
      if (target && this.boss.alive) {
        b.yaw = turnToward(b.yaw, yawTo(b.pos, target), bolt.homingTurnRate * DEG * dt);
      }
      const step = bolt.projectileSpeed * dt;
      const nx = b.pos.x + Math.sin(b.yaw) * step;
      const nz = b.pos.z + Math.cos(b.yaw) * step;
      // 根の翁
      const boss = this.boss;
      const hitBoss = boss.alive &&
        segmentCircleT(b.pos.x, b.pos.z, nx, nz, boss.pos.x, boss.pos.z, boss.radius + radius) !== null &&
        b.pos.y <= boss.pos.y + boss.height;
      if (hitBoss) {
        this.damageBoss(def, this.player.state.stats.magic, this.player.pos);
        this.emit({ type: 'projectile_hit', position: { ...b.pos } });
        continue;
      }
      // 柱・大根
      const hitWall = this.arena.obstacles.some(
        (o) => b.pos.y < o.height && segmentCircleT(b.pos.x, b.pos.z, nx, nz, o.x, o.z, o.radius + radius) !== null,
      );
      b.pos.x = nx;
      b.pos.z = nz;
      b.traveled += step;
      if (hitWall) {
        this.emit({ type: 'projectile_hit', position: { ...b.pos } });
        continue;
      }
      if (b.traveled < bolt.maxRange) survivors.push(b);
    }
    this.bolts = survivors;
  }

  // --------------------------------------------------------------------------
  // 根の翁 → プレイヤー
  // --------------------------------------------------------------------------

  private overlapsPlayer(a: BossHitArea): boolean {
    const p = this.player.pos;
    const r = MOVEMENT.radius;
    if (a.shape === 'circle') {
      if (p.y > BURST_JUMP_CLEAR) return false;
      return distXZ(p, a) <= a.radius + r;
    }
    const d = distXZ(p, a);
    if (d > a.range + r) return false;
    const diff = Math.abs(wrapAngle(yawTo(a, p) - a.facing));
    return diff <= (a.angle * DEG) / 2 + Math.asin(Math.min(1, r / Math.max(d, r)));
  }

  private resolveBossAttacks(): void {
    const boss = this.boss;
    const player = this.player;
    if (!player.alive || boss.attackSerial === this.lastBossHitSerial) return;
    const areas = boss.activeHitAreas();
    if (areas.length === 0 || !areas.some((a) => this.overlapsPlayer(a))) return;

    // ジャスト回避（無敵時間の最初の 0.12秒に攻撃が重なった）
    if (player.inJustDodgeWindow()) {
      player.justDodgeUsed = true;
      this.lastBossHitSerial = boss.attackSerial;
      player.gainAp(BALANCE.ap.gainOnJustDodge);
      this.slowTimer = BALANCE.dodge.justSlowDuration;
      this.emit({ type: 'just_dodge', position: { ...player.pos } });
      return;
    }
    if (player.isInvincible(this.time)) return;

    this.lastBossHitSerial = boss.attackSerial;
    const amount = calcDamage({
      kind: 'physical',
      power: boss.stats.attack,
      multiplier: boss.currentMultiplier(),
      defense: player.state.stats.defense,
      sameLayer: true,
    });
    player.takeHit(amount, this.time, this.emit);
    this.camera.shake();
    this.emit({
      type: 'damage', target: 'player', amount, staggered: true, bodyBlock: false,
      position: { x: player.pos.x, y: player.pos.y + 1.4, z: player.pos.z },
    });
  }

  /** プレイヤーと根の翁が重ならないように押し出す */
  private separateBodies(): void {
    if (!this.boss.alive) return;
    pushOutOfCylinder(this.player.pos, MOVEMENT.radius, {
      x: this.boss.pos.x, z: this.boss.pos.z, radius: this.boss.radius, height: this.boss.height, look: 'pillar',
    });
  }

  private checkEnd(dt: number): void {
    if (this.result !== 'playing') return;
    if (this.pendingResult === null) {
      if (!this.boss.alive) {
        this.pendingResult = 'victory';
        this.endTimer = VICTORY_DELAY;
      } else if (!this.player.alive) {
        this.pendingResult = 'gameover';
        this.endTimer = GAMEOVER_DELAY;
      }
      return;
    }
    if (this.endTimer !== null) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.result = this.pendingResult;
        this.emit({ type: 'result', result: this.pendingResult });
      }
    }
  }

  view(): BattleView {
    const projectiles: ProjectileView[] = this.bolts.map((b) => ({ id: b.id, position: { ...b.pos } }));
    return {
      time: this.time,
      result: this.result,
      player: this.player.view(),
      boss: this.boss.view(),
      lockOnTargetId: this.lockOn.targetId,
      projectiles,
      telegraphs: this.boss.telegraphs(),
      camera: this.camera.pose(),
      slowMotion: this.slowTimer > 0,
      consumable: this.bag ? { name: this.bag.name, count: this.bag.count() } : null,
    };
  }
}
