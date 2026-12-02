/**
 * ゲーム全体の共有型定義。
 *
 * 担当: game-architect ／ 仕様: docs/spec.md
 * - 数値（ダメージ倍率・速度など）はここに書かない。型だけを定義し、値はデータ側（BalanceData など）に置く。
 * - `docs/story/data/*.json`（narrative-designer）をそのまま読み込めるように、JSON の形に合わせている。
 *   JSON 側に直してほしい点は docs/spec.md「11. 物語データとの対応」と PROGRESS.md に記載。
 * - すべて readonly。実行時に変化する状態（*State）だけ mutable なフィールドを持つ。
 */

// ============================================================================
// 1. 基本型・ID
// ============================================================================

/** 章番号（全4章） */
export type ChapterId = 1 | 2 | 3 | 4;

/** 秒（ロジックは 60Hz 固定ステップ。フレーム数ではなく秒で持つ） */
export type Seconds = number;
/** 0.0〜1.0 の割合（HP割合など） */
export type Ratio = number;
/** メートル（Three.js の 1 unit = 1m） */
export type Meters = number;
/** 度（角度） */
export type Degrees = number;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** 伏線ID（docs/story/foreshadowing.md の F01〜F10） */
export type ForeshadowingId =
  | 'F01' | 'F02' | 'F03' | 'F04' | 'F05'
  | 'F06' | 'F07' | 'F08' | 'F09' | 'F10';

export type FlagId = `flag.${string}`;
export type AreaId = `area.${string}`;
export type ArenaId = `arena.${string}`;
export type BossId = `boss.${string}`;
export type EnemyId = `enemy.${string}`;
export type NpcId = `npc.${string}`;
export type ItemId = `item.${string}`;
export type PuzzleId = `puzzle.ch${ChapterId}.${string}`;
/** カットシーン・イベントID */
export type CutsceneId = `ev.${string}`;
export type SfxId = `sfx.${string}`;
export type UiTextKey = `ui.${string}`;
/** 扉など、イベントで開閉する配置物 */
export type DoorId = `door.${string}`;
/** 石碑・壁画 */
export type SteleId = `stele.${string}` | `mural.${string}`;

/** 会話の話者。`player` は主人公（リオ） */
export type SpeakerId = NpcId | BossId | 'player';

/** 真実の断片（黒い硝子のかけら①〜③と、4章の「名前」） */
export type FragmentId = 'fragment_1' | 'fragment_2' | 'fragment_3' | 'true_name';

// ============================================================================
// 2. 条件式（フラグ・章・レイヤーによる分岐）
// ============================================================================

/** 表（通常）／裏（裏灯）の2レイヤー世界 */
export type WorldLayer = 'omote' | 'ura';

/**
 * 構造化された条件式。UI文言の差し替え、フレーバーテキストの分岐、イベントの発火条件に使う。
 * 文字列の式（"flag.truthRevealed && state.urabiActive"）は使わない。
 */
export type Condition =
  | { readonly kind: 'always' }
  | { readonly kind: 'flag'; readonly flag: FlagId; readonly equals?: FlagValue }
  | { readonly kind: 'chapterAtLeast'; readonly chapter: ChapterId }
  | { readonly kind: 'chapterPhaseAtLeast'; readonly chapter: ChapterId; readonly phase: ChapterPhase }
  | { readonly kind: 'layer'; readonly layer: WorldLayer }
  | { readonly kind: 'puzzleSolved'; readonly puzzleId: PuzzleId }
  | { readonly kind: 'all'; readonly conditions: readonly Condition[] }
  | { readonly kind: 'any'; readonly conditions: readonly Condition[] }
  | { readonly kind: 'not'; readonly condition: Condition };

// ============================================================================
// 3. ステータス・ダメージ
// ============================================================================

/** プレイヤー・敵・ボス共通の基礎ステータス */
export interface BaseStats {
  readonly maxHp: number;
  /** 物理攻撃力（通常攻撃・近接強撃） */
  readonly attack: number;
  /** 魔力（魔法弾・回復） */
  readonly magic: number;
  readonly defense: number;
  /** 怯み耐性。この値を超える怯み値を受けると怯む（docs/spec.md 4.4） */
  readonly poise: number;
}

export interface PlayerStats extends BaseStats {
  readonly maxAp: number;
}

/** 章クリアごとの成長（docs/spec.md 4.2）。index 0 = 第1章開始時 */
export type PlayerGrowthTable = readonly [PlayerStats, PlayerStats, PlayerStats, PlayerStats];

export type DamageKind = 'physical' | 'magic' | 'environment';

/** 1回の攻撃判定がヒットしたときの入力 */
export interface DamageRequest {
  readonly kind: DamageKind;
  /** 攻撃側の攻撃力 or 魔力 */
  readonly power: number;
  /** モーション倍率 */
  readonly multiplier: number;
  /** 受ける側の防御力 */
  readonly defense: number;
  /** 攻撃側と受ける側のレイヤーが違えば 0（docs/spec.md 4.3） */
  readonly sameLayer: boolean;
  /** 被ダメージ倍率（根の翁の body_block など）。既定 1.0 */
  readonly receiverMultiplier?: number;
}

export interface DamageResult {
  readonly amount: number;
  readonly staggered: boolean;
}

// ============================================================================
// 4. アクション（モーションセット）
// ============================================================================

/**
 * プレイヤーのアクションID。モーションセット 'player' はユウ・白の母（第2形態）も共有する（伏線F09）。
 */
export type PlayerActionId =
  | 'attack_1'
  | 'attack_2'
  | 'attack_3'
  | 'ability_strike'
  | 'ability_bolt'
  | 'ability_heal'
  | 'dodge_roll'
  | 'jump'
  | 'hurt'
  | 'pickup'
  | 'throw'
  | 'lift'
  | 'urabi_beam'
  | 'night_lamp';

export type MotionSetId = 'player' | `enemy.${string}` | `boss.${string}`;

/** 攻撃判定の形状（キャラクター前方基準） */
export type Hitbox =
  | { readonly shape: 'arc'; readonly range: Meters; readonly angle: Degrees; readonly height: Meters }
  | { readonly shape: 'sphere'; readonly radius: Meters; readonly offset: Vec3 }
  | { readonly shape: 'projectile'; readonly radius: Meters; readonly speed: number; readonly maxRange: Meters };

/** 時間区間（アクション開始からの経過秒） */
export interface TimeWindow {
  readonly from: Seconds;
  readonly to: Seconds;
}

/**
 * 1アクションのフレームデータ。startup → active → recovery の順に進む。
 * 値は BalanceData に置き、ここでは形だけ定義する。
 */
export interface ActionDefinition {
  readonly id: string;
  readonly startup: Seconds;
  readonly active: Seconds;
  readonly recovery: Seconds;
  readonly hitbox?: Hitbox;
  readonly damageKind?: DamageKind;
  readonly multiplier?: number;
  /** 与える怯み値 */
  readonly stagger?: number;
  /** ヒット時に攻撃側が得る AP */
  readonly apGainOnHit?: number;
  /** ヒットストップ秒 */
  readonly hitStop?: Seconds;
  /** 無敵時間（回避など） */
  readonly invincible?: TimeWindow;
  /** スーパーアーマー（怯まない）区間 */
  readonly superArmor?: TimeWindow;
  /** 次の入力（コンボ・回避）でキャンセルできる区間 */
  readonly cancelWindow?: TimeWindow;
  /** 移動量（前方へ）。回避ロール・踏み込みなど */
  readonly moveDistance?: Meters;
}

export type MotionSet<A extends string = string> = {
  readonly id: MotionSetId;
  readonly actions: { readonly [K in A]: ActionDefinition };
};

// ============================================================================
// 5. アビリティ・AP
// ============================================================================

export type AbilityId = 'strike' | 'bolt' | 'heal';

interface AbilityBase {
  readonly id: AbilityId;
  readonly name: string;
  /** 読み仮名 */
  readonly kana: string;
  readonly description: string;
  readonly apCost: number;
  readonly cooldown: Seconds;
  /** 対応するモーション */
  readonly action: PlayerActionId;
}

/** 近接強撃 */
export interface MeleeStrikeAbility extends AbilityBase {
  readonly kind: 'melee_strike';
  readonly multiplier: number;
  readonly stagger: number;
}

/** 遠距離魔法弾 */
export interface ProjectileAbility extends AbilityBase {
  readonly kind: 'projectile';
  readonly multiplier: number;
  readonly projectileSpeed: number;
  readonly maxRange: Meters;
  /** ロックオン中のホーミング旋回速度（度/秒） */
  readonly homingTurnRate: Degrees;
}

/** 回復 */
export interface HealAbility extends AbilityBase {
  readonly kind: 'heal';
  /** 最大HPに対する回復割合 */
  readonly healRatio: Ratio;
  /** 詠唱時間。この間に被弾すると中断され、AP は消費済みのまま */
  readonly castTime: Seconds;
}

export type AbilityDefinition = MeleeStrikeAbility | ProjectileAbility | HealAbility;

/** AP（アビリティポイント）の増減ルール */
export interface ApRules {
  /** エリア入場・リトライ時の AP（最大値に対する割合） */
  readonly startRatio: Ratio;
  /** 非戦闘時の自然回復（AP/秒） */
  readonly regenOutOfCombat: number;
  /** 戦闘中の自然回復（AP/秒） */
  readonly regenInCombat: number;
  /** 最後に敵と交戦してから非戦闘とみなすまでの秒数 */
  readonly combatTimeout: Seconds;
  /** ジャスト回避成功時の AP 獲得 */
  readonly gainOnJustDodge: number;
  /** 敵撃破時の AP 獲得 */
  readonly gainOnKill: number;
}

// ============================================================================
// 6. 回避・ロックオン・カメラ
// ============================================================================

export interface DodgeRules {
  readonly duration: Seconds;
  readonly distance: Meters;
  readonly invincible: TimeWindow;
  /** 無敵時間の先頭からこの秒数以内に攻撃が重なればジャスト回避 */
  readonly justWindow: Seconds;
  /** ジャスト回避時のスローモーション */
  readonly justSlowScale: number;
  readonly justSlowDuration: Seconds;
  /** 回避終了後、次の回避を受け付けるまで */
  readonly cooldown: Seconds;
}

export interface LockOnRules {
  /** ロックオン開始できる最大距離 */
  readonly acquireRange: Meters;
  /** カメラ正面からこの角度以内の敵を候補にする */
  readonly acquireAngle: Degrees;
  /** この距離を超えたら解除 */
  readonly breakRange: Meters;
  /** 視線が遮られてから解除するまで */
  readonly lostSightTimeout: Seconds;
  /** ターゲット切り替え入力の連続受付間隔 */
  readonly switchInterval: Seconds;
}

export interface CameraRules {
  readonly fov: Degrees;
  readonly distance: Meters;
  readonly minDistance: Meters;
  readonly heightOffset: Meters;
  readonly pitchMin: Degrees;
  readonly pitchMax: Degrees;
  /** 追従の遅れ（指数減衰の係数。大きいほど速く追従） */
  readonly followDamping: number;
  /** 回転感度（度/秒・スティック最大時） */
  readonly yawSpeed: Degrees;
  readonly pitchSpeed: Degrees;
  /** 無操作でプレイヤーの背後に回り込むまでの秒数 */
  readonly autoRecenterDelay: Seconds;
}

export type CameraMode = 'follow' | 'lock_on' | 'top_down' | 'cutscene';

export interface HitReactionRules {
  /** 被弾硬直 */
  readonly playerHurtStun: Seconds;
  /** 被弾後の無敵時間 */
  readonly playerPostHitInvincible: Seconds;
  /** 怯み時の硬直（敵） */
  readonly enemyStaggerStun: Seconds;
  /** 怯み値が自然に 0 へ戻るまでの秒数 */
  readonly staggerDecay: Seconds;
}

// ============================================================================
// 7. 裏灯・持ち運び・光と影（謎解きを支えるシステム）
// ============================================================================

/** 裏灯ゲージ（docs/spec.md 7.1）。puzzles.json の urabiGauge と同じ形 */
export interface UrabiGauge {
  readonly maxSeconds: Seconds;
  readonly drainWhile: 'ura';
  readonly regenWhile: 'omote';
  readonly onEmpty: 'force_omote';
}

/** フィールド能力（謎解きで要求される能力） */
export type FieldAbility =
  | 'attack'
  | 'jump'
  | 'pickup_throw'
  | 'lift_carry'
  | 'urabi_toggle'
  | 'urabi_beam';

/** 日時計の6方向（時計回り。0 = 北） */
export type SundialDirection = 0 | 1 | 2 | 3 | 4 | 5;

export interface CarryRules {
  readonly moveSpeedMultiplier: number;
  readonly throwDistance: Meters;
  /** 持ち上げ中は攻撃・アビリティ・回避が使えない */
  readonly blocksCombat: true;
}

// ============================================================================
// 8. プレイヤー・敵・ボス
// ============================================================================

/** 戦闘に参加するキャラクター共通の実行時状態 */
export interface CombatantState {
  hp: number;
  position: Vec3;
  /** Y軸回転（ラジアン） */
  facing: number;
  layer: WorldLayer;
  currentAction: string | null;
  actionElapsed: Seconds;
  staggerAccum: number;
  invincibleUntil: Seconds;
}

export interface PlayerState extends CombatantState {
  readonly kind: 'player';
  stats: PlayerStats;
  ap: number;
  comboStep: 0 | 1 | 2 | 3;
  abilityCooldowns: Record<AbilityId, Seconds>;
  /** 戦闘中とみなす残り秒数（0 で非戦闘） */
  combatTimer: Seconds;
  lockOnTargetId: string | null;
  urabiActive: boolean;
  /** 裏灯ゲージ残量（秒） */
  urabiRemaining: Seconds;
  /** 持ち上げ中のオブジェクト */
  carrying: string | null;
}

/** 表／裏それぞれでの見た目・声（伏線F05） */
export interface LayerAppearance {
  readonly appearsAs: 'beast' | 'human' | 'none';
  readonly voice: 'cry' | 'speech' | 'none';
  readonly hostile: boolean;
}

export interface EnemyDefinition {
  readonly id: EnemyId;
  readonly name: string;
  readonly chapter: ChapterId;
  readonly stats: BaseStats;
  readonly motionSet: MotionSetId;
  readonly layers: { readonly omote: LayerAppearance; readonly ura: LayerAppearance };
  /** 撃破時に目録へ登録する項目 */
  readonly bestiaryId?: BestiaryEntryId;
  /** 索敵距離 */
  readonly aggroRange: Meters;
  readonly moveSpeed: number;
}

export interface EnemyState extends CombatantState {
  readonly kind: 'enemy';
  readonly definitionId: EnemyId;
  aiState: 'idle' | 'chase' | 'attack' | 'stagger' | 'dead';
}

// --- ボス（docs/story/data/bosses.json） ---

export type BossBehaviorType = 'positional_constraint' | 'reaction' | 'attack' | 'special' | 'moveset';

export interface BossBehavior {
  readonly id: string;
  readonly type: BossBehaviorType;
  readonly description: string;
  /** HP割合などで発動する特殊行動 */
  readonly trigger?: { readonly hp_below: Ratio };
  /** 1戦闘あたりの使用回数上限 */
  readonly uses?: number;
  readonly foreshadowing?: ForeshadowingId;
}

export type BossLineTrigger = 'battle_start' | 'hp_below' | 'behavior' | 'player_low_hp' | 'defeat';

interface BossLineBase {
  readonly speaker: SpeakerId;
  readonly text: string;
  /** cry = 鳴き声表示（表レイヤーの影獣・守護者）。省略時は通常の台詞 */
  readonly display?: 'cry' | 'speech';
  readonly foreshadowing?: ForeshadowingId;
}

/** ボス戦中の台詞。同じ trigger・同じ閾値の台詞は配列順に再生する */
export type BossLine =
  | (BossLineBase & { readonly trigger: 'battle_start' | 'player_low_hp' | 'defeat' })
  | (BossLineBase & { readonly trigger: 'hp_below'; readonly value: Ratio })
  | (BossLineBase & { readonly trigger: 'behavior'; readonly behaviorId: string });

export interface BossPhase {
  readonly phase: number;
  /** [開始HP割合, 終了HP割合] */
  readonly hpRange: readonly [Ratio, Ratio];
  readonly description: string;
  readonly uiOverride?: { readonly key: UiTextKey; readonly text: string };
  readonly grantAbility?: 'night_lamp';
  readonly foreshadowing?: ForeshadowingId;
}

export type BossReward =
  | { readonly fragment: Exclude<FragmentId, 'true_name'>; readonly vision: string }
  | { readonly fragment: 'true_name'; readonly value: string };

export interface BossDefinition {
  readonly id: BossId;
  readonly chapter: ChapterId;
  readonly name: string;
  readonly title: string;
  readonly arena: ArenaId;
  /** 'player' ならプレイヤーと同じモーションセットを使う（ユウ） */
  readonly motionSet?: MotionSetId;
  readonly behaviors?: readonly BossBehavior[];
  readonly phases?: readonly BossPhase[];
  readonly lines: readonly BossLine[];
  readonly reward: BossReward;
  readonly postEvents?: readonly GameEvent[];
}

export interface BossState extends CombatantState {
  readonly kind: 'boss';
  readonly definitionId: BossId;
  phase: number;
  behaviorUses: Record<string, number>;
  /** 再生済みの台詞（lines の index） */
  playedLines: number[];
}

// ============================================================================
// 9. イベント（会話・カットシーン・フラグ操作）
// ============================================================================

/** ボス撃破後・謎解き成功後などに順番に実行するイベント */
export type GameEvent =
  | { readonly type: 'dialogue'; readonly speaker: SpeakerId; readonly text: string; readonly foreshadowing?: readonly ForeshadowingId[] }
  | { readonly type: 'cutscene'; readonly id: CutsceneId; readonly notes?: string }
  | { readonly type: 'sfx'; readonly id: SfxId; readonly notes?: string }
  | { readonly type: 'set_flag'; readonly flag: FlagId; readonly value: FlagValue }
  | { readonly type: 'ui_text'; readonly key: UiTextKey; readonly text: string }
  | { readonly type: 'bestiary_entry_append'; readonly target: BestiaryEntryId; readonly text: string }
  | { readonly type: 'open'; readonly target: DoorId }
  | { readonly type: 'grant_field_ability'; readonly ability: FieldAbility }
  | { readonly type: 'give_item'; readonly itemId: ItemId; readonly count: number }
  | { readonly type: 'advance_chapter_phase'; readonly chapter: ChapterId; readonly phase: ChapterPhase };

// ============================================================================
// 10. アイテム図鑑・目録（伏線フレーバーテキスト）
// ============================================================================

/**
 * 条件で切り替わるテキスト。variants は上から評価し、最初に条件を満たしたものを表示する。
 * どれも満たさなければ default。
 */
export interface FlavorText {
  readonly default: string;
  readonly variants?: readonly { readonly condition: Condition; readonly text: string }[];
}

export type ItemCategory = 'consumable' | 'key' | 'fragment' | 'equipment';

export type ItemEffect =
  | { readonly kind: 'heal_hp_ratio'; readonly ratio: Ratio }
  | { readonly kind: 'restore_ap'; readonly amount: number }
  | { readonly kind: 'restore_urabi'; readonly seconds: Seconds }
  | { readonly kind: 'none' };

export interface ItemDefinition {
  readonly id: ItemId;
  readonly name: string;
  readonly category: ItemCategory;
  readonly effect: ItemEffect;
  readonly maxStack: number;
  /** 図鑑の説明文（伏線を仕込む場所） */
  readonly flavor: FlavorText;
  /** 使用時の演出テキスト（白露の雫の「傷が白く塞がる」など）。表示は FlavorText と同じ規則 */
  readonly useText?: FlavorText;
  readonly foreshadowing?: readonly ForeshadowingId[];
}

/** アイテム図鑑の1項目（実行時） */
export interface ItemCatalogState {
  readonly itemId: ItemId;
  discovered: boolean;
  /** 一度でも表示した variant の index（新しい記述が増えたときに「!」を出す） */
  seenVariants: number[];
}

export type BestiaryEntryId = EnemyId | BossId;

/**
 * 目録（敵図鑑）の1項目。名前・説明は上書き後のもの。
 * trueName は裏灯中に目録を開いたときだけ薄く透けて見える（4章の謎解き）。
 */
export interface BestiaryEntryDefinition {
  readonly id: BestiaryEntryId;
  readonly name: string;
  readonly description: FlavorText;
  readonly trueName?: string;
  readonly foreshadowing?: readonly ForeshadowingId[];
}

export interface BestiaryEntryState {
  readonly id: BestiaryEntryId;
  recorded: boolean;
  defeatCount: number;
  /** bestiary_entry_append イベントで追記された文（サラナの「観測対象：守護者・個体番号 2」など） */
  appendedTexts: string[];
}

// ============================================================================
// 11. UI文言（定数化とフラグによる差し替え）
// ============================================================================

/**
 * UI文言の差し替え（foreshadowing.json の uiTextSwap）。
 * condition を満たせば after、満たさなければ before を表示する。before が null のキーは条件成立時のみ表示。
 */
export interface UiTextSwap {
  readonly key: UiTextKey;
  readonly before: string | null;
  readonly after: string;
  readonly condition: Condition;
}

// ============================================================================
// 12. 伏線（docs/story/data/foreshadowing.json）
// ============================================================================

export type ForeshadowingMedium = 'ui' | 'item' | 'npc_line' | 'boss_behavior' | 'environment';

export interface ForeshadowingPoint {
  readonly chapter: ChapterId;
  readonly scene: string;
  readonly text: string;
  readonly speaker?: SpeakerId;
  readonly itemId?: ItemId;
  readonly bossId?: BossId;
  readonly puzzleId?: PuzzleId;
  /** 前振りになるシーン */
  readonly setup?: readonly string[];
}

export interface ForeshadowingItem {
  readonly id: ForeshadowingId;
  readonly medium: ForeshadowingMedium;
  readonly plant: ForeshadowingPoint;
  readonly payoff: ForeshadowingPoint;
  readonly extraPayoff?: ForeshadowingPoint;
}

// ============================================================================
// 13. 謎解き（docs/story/data/puzzles.json）
// ============================================================================

/** ヒント段階。0 = まだヒントなし */
export type HintStage = 0 | 1 | 2 | 3;

export interface HintPolicy {
  readonly speaker: SpeakerId;
  readonly stages: readonly {
    readonly stage: Exclude<HintStage, 0>;
    readonly afterSeconds: Seconds;
    /** この回数失敗しても段階が進む。null なら時間のみ */
    readonly orFailures: number | null;
  }[];
}

export interface Stele {
  readonly id: SteleId;
  readonly name: string;
  readonly text: string;
  readonly type?: 'stele' | 'mural';
  /** 鏡文字（会話ウィンドウで左右反転表示） */
  readonly mirrored?: boolean;
  /** 正しく読むための手段 */
  readonly readableVia?: 'lake_reflection';
  /** false なら解法に不要な伏線用の碑 */
  readonly requiredForSolution?: boolean;
  readonly foreshadowing?: readonly ForeshadowingId[];
}

// --- 謎解きの構成要素（type で判別） ---

export type PuzzleElement =
  | {
      readonly id: string;
      readonly type: 'sluice_gate';
      readonly initial: 'open' | 'closed';
      readonly interact: 'attack_toggle';
      readonly leadsTo: string;
      readonly decoy?: boolean;
    }
  | { readonly id: string; readonly type: 'channel'; readonly visual: string; readonly blockedBy?: string }
  | {
      readonly id: string;
      readonly type: 'hanging_obstacle';
      readonly initial: 'hanging';
      readonly interact: 'attack_cut_vine';
      readonly afterInteract: 'dropped';
    }
  | { readonly id: string; readonly type: 'throwable'; readonly purpose: string }
  | { readonly id: string; readonly type: 'goal'; readonly onSolved: string }
  | { readonly id: string; readonly type: 'sundial_gnomon' }
  | {
      readonly id: string;
      readonly type: 'sundial_marks';
      /** 時計回りの6刻印。index が SundialDirection */
      readonly clockwise: readonly [string, string, string, string, string, string];
    }
  | { readonly id: string; readonly type: 'lamp_socket_ring'; readonly count: 6; readonly placement: 'opposite_each_mark' }
  | { readonly id: string; readonly type: 'carryable_light_source' }
  | {
      readonly id: string;
      readonly type: 'rising_sand';
      readonly maxSeconds: Seconds;
      readonly effect: 'slow_movement';
      readonly resetWhen: string;
    }
  | {
      readonly id: string;
      readonly type: 'rotating_platform';
      readonly initialPeriodSeconds: Seconds;
      readonly slowdownPerFailure: Seconds;
    }
  | { readonly id: string; readonly type: 'player_anchor'; readonly playerLocked: boolean }
  | {
      readonly id: string;
      readonly type: 'specimen';
      readonly overwrittenName: string;
      readonly trueName: string;
      readonly trace: string;
      readonly bestiaryText: string;
    };

export type PuzzleElementType = PuzzleElement['type'];

/** 要素ID → 状態名（"open" / "closed" / "dropped" など） */
export type ElementStateMap = { readonly [elementId: string]: string };

export type PuzzleSolution =
  | { readonly type: 'state'; readonly conditions: ElementStateMap; readonly orderMatters: boolean }
  | {
      readonly type: 'placement';
      readonly object: string;
      readonly target: string;
      readonly resolvedSocketOutsideMark: string;
      readonly shadowPointsTo: string;
    }
  | { readonly type: 'reach'; readonly target: string }
  | { readonly type: 'sequence'; readonly action: string; readonly order: readonly string[] };

/** 失敗条件。オブジェクトなら要素状態の一致、文字列なら名前付きの失敗イベント（"fall_into_lake" など） */
export type PuzzleFailureTrigger = ElementStateMap | string;

export interface PuzzleFailure {
  readonly when: PuzzleFailureTrigger;
  readonly result?: string;
  readonly effect: string;
  /** 数値ならそのまま、'small' は最大HPの 10%（docs/spec.md 8.5） */
  readonly damage?: number | 'small';
  readonly autoReset?: readonly string[];
  readonly enemyId?: EnemyId;
  readonly count?: number;
  readonly spawn?: { readonly enemyId: EnemyId; readonly count: number };
  readonly resetWhen?: readonly string[];
  readonly then?: string;
}

export interface PuzzleHint {
  readonly stage: Exclude<HintStage, 0>;
  readonly text: string;
}

export interface LayerRule {
  readonly solidPlatforms: WorldLayer;
  readonly enemiesAppearAs: 'beast' | 'human';
  readonly enemyVoice: 'cry' | 'speech';
  readonly hostile?: boolean;
}

export interface PuzzleSection {
  readonly id: string;
  /** 表で実体になる足場 */
  readonly omote: readonly string[];
  /** 裏で実体になる足場 */
  readonly ura: readonly string[];
  readonly tutorial?: boolean;
  readonly pattern?: string;
  /** "ura:pull gate_lever" のような「レイヤー:操作 対象」 */
  readonly sequence?: readonly string[];
}

export interface AmbientLine {
  readonly layer: WorldLayer;
  readonly speaker: SpeakerId;
  readonly text: string;
  readonly type?: 'song';
}

export interface PuzzleDefinition {
  readonly id: PuzzleId;
  readonly chapter: ChapterId;
  readonly areaId: AreaId;
  readonly name: string;
  readonly requiredAbilities: readonly FieldAbility[];
  /** エリアに入ったときに付与される能力（3章の裏灯） */
  readonly abilityGrantedOnEnter?: FieldAbility;
  readonly steles: readonly Stele[];
  readonly elements?: readonly PuzzleElement[];
  readonly rules?: { readonly shadowDirection: 'opposite_of_light'; readonly note?: string };
  readonly worldLayers?: { readonly omote: LayerRule; readonly ura: LayerRule };
  readonly urabiGauge?: UrabiGauge;
  readonly sections?: readonly PuzzleSection[];
  readonly overlook?: { readonly id: string; readonly purpose: string };
  readonly solution: PuzzleSolution;
  readonly failures: readonly PuzzleFailure[];
  readonly camera?: { readonly topDownToggleNear: string };
  readonly visual?: { readonly shadowColor: string };
  readonly hints: readonly PuzzleHint[];
  readonly ambientLines?: readonly AmbientLine[];
  /** 裏灯中に目録を開くと本当の名が透ける */
  readonly bestiaryUrabiReveal?: boolean;
  readonly onSolvedEvents?: readonly GameEvent[];
  readonly foreshadowing: readonly ForeshadowingId[];
}

/** 謎解きの進行段階 */
export type PuzzleStatus = 'inactive' | 'active' | 'solved';

/** 謎解きの実行時状態（セーブ対象） */
export interface PuzzleState {
  readonly puzzleId: PuzzleId;
  status: PuzzleStatus;
  /** 要素ID → 現在の状態名 */
  elementStates: Record<string, string>;
  /** sequence 型の解法で、正しく実行済みの要素ID */
  sequenceProgress: string[];
  /** 謎解き開始からの経過秒（会話・メニュー・戦闘中は止める） */
  elapsedSeconds: Seconds;
  failureCount: number;
  hintStage: HintStage;
  /** 読んだ石碑・壁画 */
  readSteles: SteleId[];
}

// ============================================================================
// 14. 章の進行とフラグ
// ============================================================================

/**
 * 章の進行段階。王道の冒険サイクル（到達 → 謎解き → 守護者戦 → 真実の断片）に対応する。
 * 順序は CHAPTER_PHASE_ORDER の通りで、逆戻りしない。
 */
export type ChapterPhase =
  | 'locked'
  | 'arrived'
  | 'puzzle_solved'
  | 'boss_defeated'
  | 'fragment_obtained'
  | 'completed';

export const CHAPTER_PHASE_ORDER: readonly ChapterPhase[] = [
  'locked',
  'arrived',
  'puzzle_solved',
  'boss_defeated',
  'fragment_obtained',
  'completed',
];

/** 章の結びで灯台がどうなったか（1・2章は点灯、3章は破壊、4章は消灯） */
export type BeaconOutcome = 'none' | 'lit' | 'broken' | 'extinguished';

export interface ChapterProgress {
  readonly chapter: ChapterId;
  phase: ChapterPhase;
  beacon: BeaconOutcome;
  /** 守護者戦の挑戦回数（記録・バランス検証用） */
  bossAttempts: number;
}

export type FlagValue = boolean | number;

/**
 * 既知のフラグ。新しいフラグを足すときはここと docs/spec.md 8.2 の表に追加する。
 * 命名: 章固有は `flag.ch{n}.{camelCase}`、全体は `flag.{camelCase}`。
 */
export type KnownFlagId =
  | 'flag.truthRevealed'
  | 'flag.ch1.beaconLit'
  | 'flag.ch1.askedAboutBeasts'
  | 'flag.ch1.answeredNight'
  | 'flag.ch1.readHimoriStele'
  | 'flag.ch2.beaconLit'
  | 'flag.ch3.beaconBroken'
  | 'flag.ch4.namesRecalled'
  | 'flag.shiratsuyu.usedAfterReveal'
  | 'flag.ending.reached';

export type GameFlags = Record<FlagId, FlagValue>;

// ============================================================================
// 15. セーブデータ（栞の頁）
// ============================================================================

export interface InventorySlot {
  readonly itemId: ItemId;
  count: number;
}

export interface SaveData {
  /** セーブ形式のバージョン。形を変えたら上げてマイグレーションを書く */
  readonly version: 1;
  readonly savedAt: string;
  currentChapter: ChapterId;
  /** 再開地点（栞の頁＝セーブポイントのID） */
  checkpointId: string;
  chapters: Record<ChapterId, ChapterProgress>;
  puzzles: Partial<Record<PuzzleId, PuzzleState>>;
  flags: GameFlags;
  fragments: FragmentId[];
  fieldAbilities: FieldAbility[];
  abilities: AbilityId[];
  inventory: InventorySlot[];
  itemCatalog: ItemCatalogState[];
  bestiary: BestiaryEntryState[];
  player: {
    hp: number;
    ap: number;
  };
  /** 累計プレイ秒 */
  playSeconds: Seconds;
}

// ============================================================================
// 16. 調整用データ（数値は docs/spec.md の表を正とし、src/data/ に置く）
// ============================================================================

export interface BalanceData {
  readonly playerGrowth: PlayerGrowthTable;
  readonly playerMotions: MotionSet<PlayerActionId>;
  readonly abilities: {
    readonly strike: MeleeStrikeAbility;
    readonly bolt: ProjectileAbility;
    readonly heal: HealAbility;
  };
  readonly ap: ApRules;
  readonly dodge: DodgeRules;
  readonly lockOn: LockOnRules;
  readonly camera: CameraRules;
  readonly hitReaction: HitReactionRules;
  readonly carry: CarryRules;
  readonly urabi: UrabiGauge & { readonly regenPerSecond: number; readonly beamDrainMultiplier: number };
  readonly bosses: { readonly [id: BossId]: BaseStats };
  readonly enemies: { readonly [id: EnemyId]: BaseStats };
  /** ダメージ式の定数（docs/spec.md 4.3） */
  readonly damage: {
    readonly defenseConstant: number;
    readonly varianceMin: number;
    readonly varianceMax: number;
    readonly minDamage: number;
  };
}

// ============================================================================
// 17. 物語データファイルのルート（docs/story/data/*.json）
// ============================================================================

/** 確定版スキーマ。JSON 側の schemaVersion を "1.0" にしたら読み込み可能 */
export type StorySchemaVersion = '1.0';

export interface BossDataFile {
  readonly schemaVersion: StorySchemaVersion;
  readonly note?: string;
  readonly triggers?: readonly BossLineTrigger[];
  readonly bosses: readonly BossDefinition[];
}

export interface PuzzleDataFile {
  readonly schemaVersion: StorySchemaVersion;
  readonly note?: string;
  readonly hintPolicy: HintPolicy;
  readonly puzzles: readonly PuzzleDefinition[];
}

export interface ForeshadowingDataFile {
  readonly schemaVersion: StorySchemaVersion;
  readonly note?: string;
  readonly revealFlag: FlagId;
  readonly uiTextSwap: readonly UiTextSwap[];
  readonly items: readonly ForeshadowingItem[];
}

export interface ItemDataFile {
  readonly schemaVersion: StorySchemaVersion;
  readonly note?: string;
  readonly items: readonly ItemDefinition[];
}

export interface BestiaryDataFile {
  readonly schemaVersion: StorySchemaVersion;
  readonly note?: string;
  readonly entries: readonly BestiaryEntryDefinition[];
}
