/**
 * プレイヤー（リオ）。アクションはモーションセット `player`（BALANCE.playerMotions）だけで動かす。
 * ユウ・白の母（第2形態）も同じモーションセットを使えるよう、キャラクター固有の数値はここに書かない（伏線F09）。
 */
import { BALANCE, MOVEMENT } from '../data/balance';
import type { Button, StickVector } from '../core/input';
import { DEG, resolveArenaCollision, turnToward, vec3, wrapAngle, yawTo, type MutableVec3 } from '../core/math';
import type { AbilityId, ActionDefinition, PlayerActionId, PlayerState, PlayerStats } from '../types/game';
import type { AbilitySlotView, ArenaLayout, BattleEvent, PlayerView } from '../types/battle';

type Command = 'attack' | 'strike' | 'bolt' | 'heal' | 'dodge' | 'jump';

const ABILITY_BY_COMMAND: Readonly<Partial<Record<Command, AbilityId>>> = {
  strike: 'strike',
  bolt: 'bolt',
  heal: 'heal',
};
const ABILITY_ORDER: readonly AbilityId[] = ['strike', 'bolt', 'heal'];
const COMBO_ACTIONS: readonly PlayerActionId[] = ['attack_1', 'attack_2', 'attack_3'];

/** プレイヤーが1ステップで必要とする外部情報と、外部への働きかけ */
export interface PlayerStepContext {
  /** ゲーム内時刻（プレイヤー時間） */
  readonly time: number;
  readonly arena: ArenaLayout;
  readonly cameraYaw: number;
  readonly move: StickVector;
  readonly pressed: ReadonlySet<Button>;
  /** ロックオン中のターゲット位置 */
  readonly lockTarget: { readonly x: number; readonly z: number } | null;
  /** 攻撃判定が出たとき（近接） */
  readonly onMeleeActive: (action: ActionDefinition) => void;
  /** 魔法弾の発射 */
  readonly onFireBolt: () => void;
  readonly emit: (ev: BattleEvent) => void;
}

export class Player {
  readonly pos: MutableVec3;
  readonly state: PlayerState;
  private velY = 0;
  private grounded = true;
  private moving = false;
  private buffered: { command: Command; time: number } | null = null;
  private comboLockoutUntil = 0;
  private dodgeReadyAt = 0;
  private dodgeDir = 0;
  private stepDir = 0;
  private healApplied = false;
  private meleeFired = false;
  private boltFired = false;
  /** 今回の回避でジャスト回避が成立したか（1回の回避で1回まで） */
  justDodgeUsed = false;

  constructor(stats: PlayerStats, start: { x: number; y: number; z: number }) {
    this.pos = vec3(start.x, start.y, start.z);
    this.state = {
      kind: 'player',
      stats,
      hp: stats.maxHp,
      ap: Math.floor(stats.maxAp * BALANCE.ap.startRatio),
      position: this.pos,
      facing: Math.PI, // ボスの方（-Z）を向く
      layer: 'omote',
      currentAction: null,
      actionElapsed: 0,
      staggerAccum: 0,
      invincibleUntil: 0,
      comboStep: 0,
      abilityCooldowns: { strike: 0, bolt: 0, heal: 0 },
      combatTimer: 0,
      lockOnTargetId: null,
      urabiActive: false,
      urabiRemaining: BALANCE.urabi.maxSeconds,
      carrying: null,
    };
  }

  get action(): PlayerActionId | null {
    return this.state.currentAction as PlayerActionId | null;
  }

  private get def(): ActionDefinition | null {
    const a = this.action;
    return a ? BALANCE.playerMotions.actions[a] : null;
  }

  get alive(): boolean {
    return this.state.hp > 0;
  }

  isInvincible(time: number): boolean {
    if (time < this.state.invincibleUntil) return true;
    const d = this.def;
    if (d?.invincible) {
      const t = this.state.actionElapsed;
      return t >= d.invincible.from && t <= d.invincible.to;
    }
    return false;
  }

  /** ジャスト回避の受付区間（無敵時間の最初の justWindow 秒）にいるか */
  inJustDodgeWindow(): boolean {
    if (this.action !== 'dodge_roll' || this.justDodgeUsed) return false;
    const from = BALANCE.dodge.invincible.from;
    const t = this.state.actionElapsed;
    return t >= from && t <= from + BALANCE.dodge.justWindow;
  }

  private hasSuperArmor(): boolean {
    const d = this.def;
    if (!d?.superArmor) return false;
    const t = this.state.actionElapsed;
    return t >= d.superArmor.from && t <= d.superArmor.to;
  }

  /** 戦闘中タイマーを延長（spec 5.3） */
  markCombat(): void {
    this.state.combatTimer = BALANCE.ap.combatTimeout;
  }

  gainAp(amount: number): void {
    this.state.ap = Math.min(this.state.stats.maxAp, this.state.ap + amount);
  }

  /** 被弾。無敵判定は呼び出し側で済ませる */
  takeHit(amount: number, time: number, emit: (ev: BattleEvent) => void): void {
    const s = this.state;
    s.hp = Math.max(0, s.hp - amount);
    s.invincibleUntil = time + BALANCE.hitReaction.playerPostHitInvincible;
    this.markCombat();
    if (this.action === 'ability_heal' && !this.healApplied) emit({ type: 'heal_interrupted' });
    if (!this.hasSuperArmor()) this.startAction('hurt');
  }

  step(dt: number, ctx: PlayerStepContext): void {
    const s = this.state;
    // --- タイマー
    for (const id of ABILITY_ORDER) s.abilityCooldowns[id] = Math.max(0, s.abilityCooldowns[id] - dt);
    s.combatTimer = Math.max(0, s.combatTimer - dt);
    const regen = s.combatTimer > 0 ? BALANCE.ap.regenInCombat : BALANCE.ap.regenOutOfCombat;
    if (this.alive) this.gainAp(regen * dt);

    if (!this.alive) {
      this.applyGravity(dt);
      return;
    }

    // --- 先行入力（spec 2章: 0.15秒）
    for (const b of ctx.pressed) {
      if (b === 'attack' || b === 'strike' || b === 'bolt' || b === 'heal' || b === 'dodge' || b === 'jump') {
        this.buffered = { command: b, time: ctx.time };
      }
    }
    if (this.buffered && ctx.time - this.buffered.time > MOVEMENT.inputBuffer) this.buffered = null;

    // --- 実行中のアクションを進める
    if (this.action) this.advanceAction(dt, ctx);

    // --- 新しいアクションの開始（キャンセル含む）
    if (this.buffered && this.tryCommand(this.buffered.command, ctx)) this.buffered = null;

    // --- 移動
    if (!this.action) this.locomotion(dt, ctx);
    else this.moving = false;

    this.applyGravity(dt);
    resolveArenaCollision(this.pos, MOVEMENT.radius, ctx.arena);
  }

  private applyGravity(dt: number): void {
    this.velY -= MOVEMENT.gravity * dt;
    this.pos.y += this.velY * dt;
    if (this.pos.y <= 0) {
      this.pos.y = 0;
      this.velY = 0;
      this.grounded = true;
    }
  }

  private locomotion(dt: number, ctx: PlayerStepContext): void {
    const { move } = ctx;
    const len = Math.hypot(move.x, move.y);
    this.moving = len > 0.05;
    const speed = MOVEMENT.moveSpeed * Math.min(1, len);
    let dir: number;
    if (ctx.lockTarget) {
      // ロックオン中: ターゲット中心の旋回移動（前後で距離、左右で周回）
      const toTarget = yawTo(this.pos, ctx.lockTarget);
      dir = toTarget + Math.atan2(-move.x, move.y);
      this.state.facing = toTarget;
    } else {
      dir = ctx.cameraYaw + Math.atan2(-move.x, move.y);
      if (this.moving) this.state.facing = turnToward(this.state.facing, dir, MOVEMENT.turnSpeed * DEG * dt);
    }
    if (this.moving) {
      this.pos.x += Math.sin(dir) * speed * dt;
      this.pos.z += Math.cos(dir) * speed * dt;
    }
  }

  /** カメラ基準の入力方向（入力なしなら null） */
  private inputYaw(ctx: PlayerStepContext): number | null {
    const { move } = ctx;
    if (Math.hypot(move.x, move.y) < 0.2) return null;
    const base = ctx.lockTarget ? yawTo(this.pos, ctx.lockTarget) : ctx.cameraYaw;
    return base + Math.atan2(-move.x, move.y);
  }

  private tryCommand(cmd: Command, ctx: PlayerStepContext): boolean {
    const s = this.state;
    const a = this.action;
    const d = this.def;
    const t = s.actionElapsed;
    const inCancel = !!d?.cancelWindow && t >= d.cancelWindow.from && t <= d.cancelWindow.to;
    const inRecovery = !!d && t >= d.startup + d.active;

    if (cmd === 'jump') {
      if (a || !this.grounded) return false;
      this.velY = MOVEMENT.jumpVelocity;
      this.grounded = false;
      return true;
    }

    if (cmd === 'dodge') {
      if (!this.grounded || ctx.time < this.dodgeReadyAt) return false;
      // 硬直中はいつでも回避でキャンセル（spec 5.1）。被弾硬直中と回避中は不可
      if (a && (a === 'hurt' || a === 'dodge_roll' || !inRecovery)) return false;
      this.dodgeDir = this.inputYaw(ctx) ?? wrapAngle(s.facing + Math.PI);
      this.justDodgeUsed = false;
      this.startAction('dodge_roll');
      ctx.emit({ type: 'dodge', position: { ...this.pos }, facing: this.dodgeDir });
      return true;
    }

    // 攻撃・アビリティ: 何もしていないか、キャンセル区間中
    if (a && !inCancel) return false;

    if (cmd === 'attack') {
      let next: PlayerActionId;
      if (a && COMBO_ACTIONS.includes(a) && s.comboStep < 3) {
        next = COMBO_ACTIONS[s.comboStep] ?? 'attack_1';
      } else {
        if (ctx.time < this.comboLockoutUntil) return false;
        s.comboStep = 0;
        next = 'attack_1';
      }
      s.comboStep = (s.comboStep + 1) as 1 | 2 | 3;
      this.faceForAttack(ctx);
      this.startAction(next);
      ctx.emit({ type: 'swing', action: next, position: { ...this.pos }, facing: s.facing });
      return true;
    }

    const abilityId = ABILITY_BY_COMMAND[cmd];
    if (!abilityId) return false;
    const ability = BALANCE.abilities[abilityId];
    if (s.abilityCooldowns[abilityId] > 0) return false;
    if (s.ap < ability.apCost) {
      ctx.emit({ type: 'ap_insufficient', ability: abilityId });
      return true; // 入力は消費する（効果音・点滅のみ）
    }
    s.ap -= ability.apCost;
    s.abilityCooldowns[abilityId] = ability.cooldown;
    s.comboStep = 0;
    this.faceForAttack(ctx);
    this.startAction(ability.action);
    if (abilityId === 'strike') {
      ctx.emit({ type: 'swing', action: 'ability_strike', position: { ...this.pos }, facing: s.facing });
    }
    return true;
  }

  /** 攻撃の向き: ロックオン中は即座にターゲットへ、そうでなければ入力方向へ */
  private faceForAttack(ctx: PlayerStepContext): void {
    if (ctx.lockTarget) {
      this.state.facing = yawTo(this.pos, ctx.lockTarget);
    } else {
      const y = this.inputYaw(ctx);
      if (y !== null) this.state.facing = y;
    }
    this.stepDir = this.state.facing;
  }

  private startAction(id: PlayerActionId): void {
    this.state.currentAction = id;
    this.state.actionElapsed = 0;
    this.healApplied = false;
    this.meleeFired = false;
    this.boltFired = false;
    if (!COMBO_ACTIONS.includes(id)) this.state.comboStep = 0;
  }

  private advanceAction(dt: number, ctx: PlayerStepContext): void {
    const s = this.state;
    const a = this.action;
    const d = this.def;
    if (!a || !d) return;
    const prevT = s.actionElapsed;
    s.actionElapsed += dt;
    const t = s.actionElapsed;

    // 踏み込み（発生までに前進）。ロックオン中は向きをターゲットへ補正（最大 45°）
    if (d.moveDistance && a !== 'dodge_roll' && prevT < d.startup) {
      if (ctx.lockTarget) {
        const want = yawTo(this.pos, ctx.lockTarget);
        this.stepDir = turnToward(this.stepDir, want, MOVEMENT.stepAssistAngle * DEG);
      }
      const v = d.moveDistance / Math.max(d.startup, 0.01);
      this.pos.x += Math.sin(this.stepDir) * v * dt;
      this.pos.z += Math.cos(this.stepDir) * v * dt;
    }

    if (a === 'dodge_roll') {
      const v = BALANCE.dodge.distance / BALANCE.dodge.duration;
      this.pos.x += Math.sin(this.dodgeDir) * v * dt;
      this.pos.z += Math.cos(this.dodgeDir) * v * dt;
      s.facing = turnToward(s.facing, this.dodgeDir, 20 * DEG);
    }

    // 判定の発生
    if (d.hitbox?.shape === 'arc' && !this.meleeFired && t >= d.startup) {
      this.meleeFired = true;
      ctx.onMeleeActive(d);
    }
    if (a === 'ability_bolt' && !this.boltFired && t >= d.startup) {
      this.boltFired = true;
      ctx.onFireBolt();
    }
    if (a === 'ability_heal' && !this.healApplied && t >= d.startup) {
      this.healApplied = true;
      const amount = Math.round(s.stats.maxHp * BALANCE.abilities.heal.healRatio);
      s.hp = Math.min(s.stats.maxHp, s.hp + amount);
      ctx.emit({ type: 'heal', amount, position: { ...this.pos } });
    }

    // 終了
    const total = d.startup + d.active + d.recovery;
    if (t >= total) {
      if (a === 'attack_3') this.comboLockoutUntil = ctx.time + MOVEMENT.comboLockout;
      if (a === 'dodge_roll') this.dodgeReadyAt = ctx.time + BALANCE.dodge.cooldown;
      if (COMBO_ACTIONS.includes(a)) s.comboStep = 0;
      s.currentAction = null;
      s.actionElapsed = 0;
    }
  }

  /** 近接攻撃の判定: 対象（円柱）が扇形に入っているか */
  arcHits(d: ActionDefinition, target: { x: number; y: number; z: number }, targetRadius: number, targetHeight: number): boolean {
    if (d.hitbox?.shape !== 'arc') return false;
    const { range, angle, height } = d.hitbox;
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range + targetRadius) return false;
    if (this.pos.y > target.y + targetHeight || this.pos.y + height < target.y) return false;
    if (dist < targetRadius) return true;
    const diff = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.state.facing));
    // 円柱の幅ぶん角度を広げる
    const widen = Math.asin(Math.min(1, targetRadius / dist));
    return diff <= (angle * DEG) / 2 + widen;
  }

  view(): PlayerView {
    const s = this.state;
    const abilities: AbilitySlotView[] = ABILITY_ORDER.map((id) => {
      const ab = BALANCE.abilities[id];
      return {
        id,
        name: ab.name,
        kana: ab.kana,
        apCost: ab.apCost,
        cooldown: ab.cooldown,
        cooldownRemaining: s.abilityCooldowns[id],
        usable: s.ap >= ab.apCost && s.abilityCooldowns[id] <= 0,
      };
    });
    return {
      position: { ...this.pos },
      facing: s.facing,
      hp: s.hp,
      maxHp: s.stats.maxHp,
      ap: s.ap,
      maxAp: s.stats.maxAp,
      action: this.action,
      actionElapsed: s.actionElapsed,
      blinking: this.blinkFlag,
      grounded: this.grounded,
      moving: this.moving,
      abilities,
    };
  }

  /** 被弾後無敵中の点滅（描画用。core 側の時刻で更新） */
  blinkFlag = false;
}
