/**
 * 調整用データ。数値は docs/spec.md の表を正とする（担当: action-core-dev）。
 * 数値を変えたら spec の表も同時に更新すること。
 * 「仮」と書いた値は spec に定義がなく、MVP 用に置いた暫定値。
 */
import type { ActionDefinition, BalanceData, MotionSet } from '../types/game';
import type { BossAiRules, CameraExtraRules, MovementRules } from '../types/battle';

/** 未実装アクション用の仮フレームデータ */
const placeholder = (id: string): ActionDefinition => ({ id, startup: 0.2, active: 0.1, recovery: 0.3 });

export const BALANCE: BalanceData = {
  // spec 4.2
  playerGrowth: [
    { maxHp: 100, maxAp: 100, attack: 10, magic: 10, defense: 5, poise: 30 },
    { maxHp: 125, maxAp: 110, attack: 13, magic: 13, defense: 7, poise: 35 },
    { maxHp: 150, maxAp: 120, attack: 16, magic: 16, defense: 9, poise: 40 },
    { maxHp: 175, maxAp: 130, attack: 19, magic: 19, defense: 11, poise: 45 },
  ],

  // spec 5.1 / 5.2 / 6.1。時間区間はアクション開始からの経過秒
  playerMotions: {
    id: 'player',
    actions: {
      attack_1: {
        id: 'attack_1', startup: 0.1, active: 0.1, recovery: 0.25,
        hitbox: { shape: 'arc', range: 2.0, angle: 120, height: 2.0 },
        damageKind: 'physical', multiplier: 1.0, stagger: 10, apGainOnHit: 6, hitStop: 0.05,
        cancelWindow: { from: 0.25, to: 0.4 }, moveDistance: 0.3,
      },
      attack_2: {
        id: 'attack_2', startup: 0.1, active: 0.1, recovery: 0.25,
        hitbox: { shape: 'arc', range: 2.0, angle: 120, height: 2.0 },
        damageKind: 'physical', multiplier: 1.0, stagger: 10, apGainOnHit: 6, hitStop: 0.05,
        cancelWindow: { from: 0.25, to: 0.4 }, moveDistance: 0.3,
      },
      attack_3: {
        id: 'attack_3', startup: 0.18, active: 0.12, recovery: 0.4,
        hitbox: { shape: 'arc', range: 2.4, angle: 180, height: 2.0 },
        damageKind: 'physical', multiplier: 1.6, stagger: 20, apGainOnHit: 10, hitStop: 0.08,
        cancelWindow: { from: 0.35, to: 0.5 }, moveDistance: 0.3,
      },
      ability_strike: {
        // active（持続）は spec に記載がないため仮 0.10秒、ヒットストップも仮 0.10秒
        id: 'ability_strike', startup: 0.35, active: 0.1, recovery: 0.5,
        hitbox: { shape: 'arc', range: 2.8, angle: 150, height: 2.4 },
        damageKind: 'physical', multiplier: 3.0, stagger: 40, hitStop: 0.1,
        superArmor: { from: 0, to: 0.35 }, moveDistance: 0.5,
      },
      ability_bolt: {
        id: 'ability_bolt', startup: 0.15, active: 0, recovery: 0.3,
        hitbox: { shape: 'projectile', radius: 0.3, speed: 18, maxRange: 25 },
        damageKind: 'magic', multiplier: 1.4, stagger: 8, hitStop: 0.03,
      },
      ability_heal: { id: 'ability_heal', startup: 1.0, active: 0, recovery: 0.3 },
      dodge_roll: {
        id: 'dodge_roll', startup: 0, active: 0.5, recovery: 0,
        invincible: { from: 0.05, to: 0.35 }, cancelWindow: { from: 0.4, to: 0.5 }, moveDistance: 3.5,
      },
      hurt: { id: 'hurt', startup: 0, active: 0.4, recovery: 0 },
      jump: placeholder('jump'),
      pickup: placeholder('pickup'),
      throw: placeholder('throw'),
      lift: placeholder('lift'),
      urabi_beam: placeholder('urabi_beam'),
      night_lamp: placeholder('night_lamp'),
    },
  },

  // spec 5.2
  abilities: {
    strike: {
      id: 'strike', kind: 'melee_strike', name: '灯撃', kana: 'ひうち',
      description: 'ランタンを大きく振り下ろす一撃。発生まで怯まない。',
      apCost: 30, cooldown: 1.0, action: 'ability_strike', multiplier: 3.0, stagger: 40,
    },
    bolt: {
      id: 'bolt', kind: 'projectile', name: '灯弾', kana: 'ともしだま',
      description: '灯の光を弾にして撃つ。ロックオン中は追尾する。',
      apCost: 20, cooldown: 0.4, action: 'ability_bolt', multiplier: 1.4,
      projectileSpeed: 18, maxRange: 25, homingTurnRate: 90,
    },
    heal: {
      id: 'heal', kind: 'heal', name: '灯癒', kana: 'ひいやし',
      description: '灯の光で傷を癒す。詠唱中に被弾すると中断する。',
      apCost: 50, cooldown: 3.0, action: 'ability_heal', healRatio: 0.35, castTime: 1.0,
    },
  },

  // spec 5.3
  ap: { startRatio: 0.5, regenOutOfCombat: 5, regenInCombat: 1, combatTimeout: 5, gainOnJustDodge: 15, gainOnKill: 5 },

  // spec 6.1
  dodge: {
    duration: 0.5, distance: 3.5, invincible: { from: 0.05, to: 0.35 },
    justWindow: 0.12, justSlowScale: 0.5, justSlowDuration: 0.5, cooldown: 0.15,
  },

  // spec 6.2
  lockOn: { acquireRange: 20, acquireAngle: 60, breakRange: 25, lostSightTimeout: 2.0, switchInterval: 0.25 },

  // spec 3.1
  camera: {
    fov: 50, distance: 6.0, minDistance: 2.5, heightOffset: 1.6, pitchMin: -30, pitchMax: 60,
    followDamping: 10, yawSpeed: 180, pitchSpeed: 120, autoRecenterDelay: 2.0,
  },

  // spec 4.4 / 4.5
  hitReaction: { playerHurtStun: 0.4, playerPostHitInvincible: 1.0, enemyStaggerStun: 0.6, staggerDecay: 3.0 },

  // spec 7.2
  carry: { moveSpeedMultiplier: 0.6, throwDistance: 6, blocksCombat: true },

  // spec 7.1
  urabi: {
    maxSeconds: 20, drainWhile: 'ura', regenWhile: 'omote', onEmpty: 'force_omote',
    regenPerSecond: 2, beamDrainMultiplier: 2,
  },

  // spec 4.6
  bosses: {
    'boss.nenookina': { maxHp: 1500, attack: 18, magic: 0, defense: 8, poise: 80 },
    'boss.sarana': { maxHp: 800, attack: 22, magic: 18, defense: 10, poise: 90 },
    'boss.yuu': { maxHp: 900, attack: 24, magic: 20, defense: 12, poise: 60 },
    'boss.white_mother': { maxHp: 1500, attack: 28, magic: 28, defense: 14, poise: 120 },
  },
  enemies: {
    'enemy.koke_kage': { maxHp: 40, attack: 10, magic: 0, defense: 2, poise: 15 },
    'enemy.suna_kage': { maxHp: 60, attack: 14, magic: 0, defense: 4, poise: 20 },
    'enemy.sand_eel': { maxHp: 50, attack: 16, magic: 0, defense: 3, poise: 15 },
    'enemy.kiri_kage': { maxHp: 75, attack: 18, magic: 10, defense: 6, poise: 25 },
    'enemy.white_soldier': { maxHp: 90, attack: 22, magic: 0, defense: 10, poise: 35 },
  },

  // spec 4.3
  damage: { defenseConstant: 50, varianceMin: 0.95, varianceMax: 1.05, minDamage: 1 },
};

/** 移動まわり（仮。spec に歩行速度・ジャンプの定義がないため） */
export const MOVEMENT: MovementRules = {
  moveSpeed: 5.0,
  turnSpeed: 720,
  gravity: 25,
  jumpVelocity: 8,
  radius: 0.4,
  inputBuffer: 0.15, // spec 2章
  comboLockout: 0.5, // spec 5.1
  stepAssistAngle: 45, // spec 5.1
  retargetDelay: 0.3, // spec 6.2
};

/** カメラの補助値（spec 3.1 / 3.2 の値と、仮の操作感度） */
export const CAMERA_EXTRA: CameraExtraRules = {
  lockOnSideAngle: 15,
  lockOnMaxDistance: 9.0,
  collisionMargin: 0.2,
  shakeAmplitude: 0.1,
  shakeDuration: 0.2,
  mouseSensitivity: 0.15, // 仮
  recenterSpeed: 60, // 仮
};

/**
 * 根の翁のモーションセット（仮）。startup が地面に出す予兆の長さ。
 * - root_sweep: 接近して根を突き出し横薙ぎ（bosses.json の root_sweep）
 * - root_burst: 予兆付きの範囲攻撃。プレイヤーの周りの地面から根が噴き出す（bosses.json に追記依頼中）
 */
export const NENOOKINA_MOTIONS: MotionSet<'root_sweep' | 'root_burst'> = {
  id: 'boss.nenookina',
  actions: {
    root_sweep: {
      id: 'root_sweep', startup: 0.75, active: 0.25, recovery: 0.9,
      hitbox: { shape: 'arc', range: 4.4, angle: 160, height: 2.5 },
      damageKind: 'physical', multiplier: 1.2,
    },
    root_burst: {
      id: 'root_burst', startup: 1.3, active: 0.35, recovery: 1.1,
      hitbox: { shape: 'sphere', radius: 2.0, offset: { x: 0, y: 0, z: 0 } },
      damageKind: 'physical', multiplier: 1.5,
    },
  },
};

/** 根の翁のAI（仮） */
export const NENOOKINA_AI: BossAiRules = {
  radius: 1.6,
  moveSpeed: 2.4,
  turnSpeed: 150,
  leashRadius: 7.0,
  meleeRange: 4.0,
  idleMin: 0.6,
  idleMax: 1.4,
  burstInterval: 5.0,
  burstCount: [3, 5],
  burstSpread: 3.2,
  phase2TelegraphScale: 0.8,
  phase2Below: 0.5,
  bodyBlockAngle: 50,
  bodyBlockMultiplier: 1.5, // spec 4.3
  introDuration: 1.6,
};
