/**
 * バトルMVP（第1章）の実行時の型。
 *
 * - `src/core/` / `src/entities/`（action-core-dev）が状態を作り、
 *   `src/scene/` / `src/ui/`（world-ui-dev）がそれを読むための「状態オブジェクト」と「イベント」の形を定義する。
 * - 第1章MVPの実装に合わせて追加した型。`game-architect` のレビュー待ち（PROGRESS.md 参照）。
 */
import type {
  AbilityId,
  BossId,
  Degrees,
  Meters,
  PlayerActionId,
  Ratio,
  Seconds,
  SpeakerId,
  Vec3,
} from './game';

// ============================================================================
// アリーナの配置（描画と当たり判定の両方が読む）
// ============================================================================

/** 円柱の障害物（柱・大樹の幹など）。XZ 平面の円として当たり判定を取る */
export interface CylinderObstacle {
  readonly x: number;
  readonly z: number;
  readonly radius: Meters;
  readonly height: Meters;
  /** 見た目の種類（world-ui-dev が使う） */
  readonly look: 'pillar' | 'pillar_broken' | 'great_root';
}

export interface ArenaLayout {
  /** 歩ける床の半径（円形のアリーナ） */
  readonly floorRadius: Meters;
  readonly playerStart: Vec3;
  readonly bossStart: Vec3;
  /** 守護者が守る洞（うろ）の位置。根の翁はここから離れない（guard_hollow） */
  readonly hollowAnchor: Vec3;
  readonly obstacles: readonly CylinderObstacle[];
}

// ============================================================================
// 仕様書にない補助定数（action-core-dev の暫定値。spec への追記待ち）
// ============================================================================

export interface MovementRules {
  /** 歩行速度（m/秒） */
  readonly moveSpeed: number;
  /** 移動時の旋回速度（度/秒） */
  readonly turnSpeed: Degrees;
  readonly gravity: number;
  readonly jumpVelocity: number;
  /** 当たり判定の半径 */
  readonly radius: Meters;
  /** 先行入力バッファ（docs/spec.md 2章） */
  readonly inputBuffer: Seconds;
  /** 3段目のあと1段目に戻らない時間（spec 5.1） */
  readonly comboLockout: Seconds;
  /** ロックオン中の踏み込み方向の自動補正（spec 5.1） */
  readonly stepAssistAngle: Degrees;
  /** 対象撃破後、次の候補へ移るまで（spec 6.2） */
  readonly retargetDelay: Seconds;
}

export interface CameraExtraRules {
  /** ロックオン中に左右へずらす角度（spec 3.2） */
  readonly lockOnSideAngle: Degrees;
  /** ロックオン中に伸ばす最大距離（spec 3.2） */
  readonly lockOnMaxDistance: Meters;
  /** 壁めり込み防止で手前に置く距離（spec 3.1） */
  readonly collisionMargin: Meters;
  readonly shakeAmplitude: Meters;
  readonly shakeDuration: Seconds;
  /** マウス感度（度/ピクセル） */
  readonly mouseSensitivity: Degrees;
  /** 自動回り込みの速さ（度/秒） */
  readonly recenterSpeed: Degrees;
}

/** 根の翁のAIパラメータ（spec 4.6 にない行動の数値） */
export interface BossAiRules {
  readonly radius: Meters;
  readonly moveSpeed: number;
  readonly turnSpeed: Degrees;
  /** guard_hollow: 洞からこの距離以上離れない */
  readonly leashRadius: Meters;
  /** この距離以内なら近接攻撃（root_sweep）を狙う */
  readonly meleeRange: Meters;
  /** 攻撃後の待ち時間の範囲 */
  readonly idleMin: Seconds;
  readonly idleMax: Seconds;
  /** 範囲攻撃（root_burst）の間隔の最短 */
  readonly burstInterval: Seconds;
  /** 範囲攻撃の円の数（フェーズ1／フェーズ2） */
  readonly burstCount: readonly [number, number];
  /** 範囲攻撃の円を散らす距離 */
  readonly burstSpread: Meters;
  /** フェーズ2の予兆時間の倍率 */
  readonly phase2TelegraphScale: number;
  /** フェーズ2に入る HP 割合 */
  readonly phase2Below: Ratio;
  /** body_block: プレイヤー→翁の向きと翁→洞の向きの差がこの角度以内なら体で受ける */
  readonly bodyBlockAngle: Degrees;
  readonly bodyBlockMultiplier: number;
  /** 戦闘開始の咆哮 */
  readonly introDuration: Seconds;
}

// ============================================================================
// 描画・UI が読む状態（読み取り専用のビュー）
// ============================================================================

/** 地面に出す攻撃の予兆 */
export type Telegraph =
  | {
      readonly kind: 'circle';
      readonly x: number;
      readonly z: number;
      readonly radius: Meters;
      /** 0 → 1 で発動 */
      readonly progress: Ratio;
      /** true = 判定が出ている瞬間 */
      readonly active: boolean;
    }
  | {
      readonly kind: 'arc';
      readonly x: number;
      readonly z: number;
      readonly radius: Meters;
      readonly facing: number;
      readonly angle: Degrees;
      readonly progress: Ratio;
      readonly active: boolean;
    };

export interface ProjectileView {
  readonly id: number;
  readonly position: Vec3;
}

export type BattleResult = 'playing' | 'victory' | 'gameover';

export interface PlayerView {
  readonly position: Vec3;
  readonly facing: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly ap: number;
  readonly maxAp: number;
  readonly action: PlayerActionId | null;
  readonly actionElapsed: Seconds;
  /** 被弾後の無敵中（点滅） */
  readonly blinking: boolean;
  readonly grounded: boolean;
  readonly moving: boolean;
  readonly abilities: readonly AbilitySlotView[];
}

export interface AbilitySlotView {
  readonly id: AbilityId;
  readonly name: string;
  readonly kana: string;
  readonly apCost: number;
  readonly cooldownRemaining: Seconds;
  readonly cooldown: Seconds;
  readonly usable: boolean;
}

export type BossAiState = 'intro' | 'approach' | 'return' | 'idle' | 'attack' | 'stagger' | 'dead';

export interface BossView {
  readonly id: BossId;
  readonly name: string;
  readonly title: string;
  /** 撃破時に得る真実の断片の情景 */
  readonly rewardVision: string;
  readonly position: Vec3;
  readonly facing: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly aiState: BossAiState;
  /** 実行中の攻撃（root_sweep / root_burst） */
  readonly action: string | null;
  readonly actionElapsed: Seconds;
  readonly phase: number;
  /** 死亡演出の経過 */
  readonly deadElapsed: Seconds;
  /** ロックオンマーカーを出す高さ */
  readonly markerHeight: Meters;
}

export interface CameraPose {
  readonly position: Vec3;
  readonly lookAt: Vec3;
  readonly fov: Degrees;
}

export interface BattleView {
  readonly time: Seconds;
  readonly result: BattleResult;
  readonly player: PlayerView;
  readonly boss: BossView;
  readonly lockOnTargetId: string | null;
  readonly projectiles: readonly ProjectileView[];
  readonly telegraphs: readonly Telegraph[];
  readonly camera: CameraPose;
  /** ジャスト回避のスロー中 */
  readonly slowMotion: boolean;
  /** 戦闘中に使える回復アイテム（白露の雫）。持ち物と結びついていなければ null */
  readonly consumable: { readonly name: string; readonly count: number } | null;
}

/** 戦闘から使う回復アイテムの袋（持ち物は物語側の StoryProgress が持つ） */
export interface ConsumableBag {
  readonly name: string;
  count(): number;
  /** 1つ使う。使えたら回復する割合（最大HPに対する比）を返し、なければ null */
  use(): number | null;
}

// ============================================================================
// イベント（core → scene / ui。1フレームごとに取り出す）
// ============================================================================

export type BattleEvent =
  | {
      readonly type: 'damage';
      readonly target: 'player' | 'boss';
      readonly amount: number;
      readonly position: Vec3;
      readonly staggered: boolean;
      /** 根の翁が洞をかばって体で受けた（body_block） */
      readonly bodyBlock: boolean;
    }
  | { readonly type: 'swing'; readonly action: PlayerActionId; readonly position: Vec3; readonly facing: number }
  | { readonly type: 'ap_insufficient'; readonly ability: AbilityId }
  | { readonly type: 'just_dodge'; readonly position: Vec3 }
  | { readonly type: 'dodge'; readonly position: Vec3; readonly facing: number }
  | { readonly type: 'heal'; readonly amount: number; readonly position: Vec3 }
  | { readonly type: 'heal_interrupted' }
  | { readonly type: 'projectile_hit'; readonly position: Vec3 }
  | { readonly type: 'boss_attack'; readonly action: string; readonly position: Vec3 }
  | {
      readonly type: 'line';
      readonly speaker: SpeakerId;
      readonly text: string;
      readonly display: 'cry' | 'speech';
    }
  | { readonly type: 'lock_on'; readonly targetId: string | null }
  | { readonly type: 'item_used'; readonly name: string; readonly amount: number; readonly position: Vec3 }
  | { readonly type: 'item_none' }
  | { readonly type: 'result'; readonly result: Exclude<BattleResult, 'playing'> };
