/**
 * フィールド探索と謎解き（第1章「根に水を還す」）の実行時の型。
 *
 * - `src/core/field.ts` / `src/entities/`（action-core-dev）が状態を作り、
 *   `src/scene/` / `src/ui/`（world-ui-dev）がそれを読む。
 * - 謎解きの状態判定は docs/spec.md 8.3、ヒントは 7.4 に従う。
 * - 第1章のプレイアブル版に合わせて追加した型。`game-architect` のレビュー待ち（PROGRESS.md 参照）。
 */
import type { HintPolicy, HintStage, Meters, PuzzleFailure, PuzzleHint, PuzzleId, PuzzleSolution, SpeakerId, SteleId, Vec3 } from './game';
import type { ArenaLayout, CameraPose, CylinderObstacle, PlayerView, ProjectileView } from './battle';

// ============================================================================
// 謎解きの定義（docs/story/data/puzzles.json から必要な分だけ読む）
// ============================================================================

/** 状態判定に使う分だけの謎解き定義（PuzzleDefinition の部分集合） */
export interface PuzzleRuleSet {
  readonly id: PuzzleId;
  readonly name: string;
  /** 要素ID → 初期状態 */
  readonly initial: Readonly<Record<string, string>>;
  readonly solution: PuzzleSolution;
  readonly failures: readonly PuzzleFailure[];
  readonly hints: readonly PuzzleHint[];
  readonly hintPolicy: HintPolicy;
  readonly steles: readonly SteleId[];
}

/** 要素の状態が変わったときの判定結果 */
export type PuzzleCheckResult =
  | { readonly kind: 'none' }
  | { readonly kind: 'failure'; readonly failure: PuzzleFailure; readonly index: number }
  | { readonly kind: 'solved' };

// ============================================================================
// フィールドの配置（描画と当たり判定の両方が読む）
// ============================================================================

/** 水路の区間（水が流れているかどうかで見た目が変わる） */
export interface ChannelSegment {
  readonly id: string;
  /** XZ 平面の折れ線 */
  readonly points: readonly { readonly x: number; readonly z: number }[];
  /** 見た目: 'wet' = 濃い緑の苔（今の道）、'dry' = 白く乾いた苔（かつての道）、'stone' = 苔のない石の溝 */
  readonly moss: 'wet' | 'dry' | 'stone';
  readonly width: Meters;
}

/** 叩くと状態が変わる要素（水門・蔓） */
export interface FieldTarget {
  /** 謎解きの要素ID（gate_a / fallen_log など） */
  readonly elementId: string;
  readonly kind: 'gate' | 'vine';
  readonly x: number;
  readonly z: number;
  /** 当たり判定の円柱 */
  readonly radius: Meters;
  readonly baseY: Meters;
  readonly height: Meters;
  /** 水門の向き（水の流れる向き。ラジアン） */
  readonly facing: number;
  /** 近づいたときの案内（例: 「水門を叩く」） */
  readonly label: string;
}

/** 調べられるもの（石碑・苔の葉） */
export interface FieldInteractable {
  readonly id: string;
  readonly kind: 'stele' | 'leaf_pile';
  readonly x: number;
  readonly z: number;
  /** この距離まで近づくと「調べる」が出る */
  readonly reach: Meters;
  readonly facing: number;
  readonly label: string;
  /** kind = 'stele' のとき */
  readonly steleId?: SteleId;
}

export interface FieldLayout {
  /** 歩ける範囲と障害物（プレイヤーとカメラの当たり判定は ArenaLayout をそのまま使う） */
  readonly ground: ArenaLayout;
  /** 失敗で押し流されたときに戻る位置（谷の入口側の足場） */
  readonly checkpoint: Vec3;
  readonly checkpointFacing: number;
  readonly spring: { readonly x: number; readonly z: number; readonly radius: Meters };
  readonly channels: readonly ChannelSegment[];
  readonly targets: readonly FieldTarget[];
  readonly interactables: readonly FieldInteractable[];
  /** 滝（現水路の水が谷の外へ落ちる場所） */
  readonly waterfall: { readonly x: number; readonly z: number; readonly facing: number };
  /** 下段の足場（水門Bの先。開けると水没する） */
  readonly lowerTerrace: { readonly x: number; readonly z: number; readonly radius: Meters };
  /** 吊られた倒木（蔓を切ると転がり落ちる） */
  readonly log: { readonly x: number; readonly z: number; readonly length: Meters; readonly yaw: number; readonly hangHeight: Meters };
  /** 倒木を吊る蔓が掛かった木 */
  readonly vineTree: { readonly x: number; readonly z: number; readonly radius: Meters };
  /** 飾りの岩（当たり判定は ground.obstacles にも入れる） */
  readonly rocks: readonly CylinderObstacle[];
  /** 大根と洞（水が届くと持ち上がる） */
  readonly greatRoot: { readonly x: number; readonly z: number; readonly radius: Meters; readonly facing: number };
}

// ============================================================================
// 描画・UI が読む状態
// ============================================================================

/** 区間ごとの水量（0 = 乾いている、0.5 = 細い流れ、1 = 満ちている） */
export type WaterFlow = Readonly<Record<string, number>>;

export interface FieldTargetView {
  readonly elementId: string;
  readonly state: string;
  /** 状態が変わってからの秒数（扉の開閉・倒木の落下の補間に使う） */
  readonly sinceChange: number;
}

export interface FloatingLeafView {
  readonly id: number;
  readonly position: Vec3;
  /** 0 → 1 で消える */
  readonly fade: number;
}

/** 近くにある「できること」の案内 */
export interface FieldPrompt {
  readonly action: 'interact' | 'attack';
  readonly label: string;
  readonly position: Vec3;
}

export interface FieldView {
  readonly time: number;
  readonly player: PlayerView;
  readonly camera: CameraPose;
  readonly targets: readonly FieldTargetView[];
  readonly water: WaterFlow;
  readonly leaves: readonly FloatingLeafView[];
  readonly projectiles: readonly ProjectileView[];
  /** 0 → 1: 大根が持ち上がる */
  readonly rootRise: number;
  /** 水量不足で根が少し動いたときの揺れ（0 → 1 で減衰） */
  readonly rootTwitch: number;
  /** 下段の水没（0 → 1 → 0） */
  readonly flood: number;
  /** 押し流されたときの暗転（0 → 1 → 0） */
  readonly fade: number;
  readonly prompt: FieldPrompt | null;
  readonly solved: boolean;
  readonly hintStage: HintStage;
}

// ============================================================================
// イベント（core → scene / ui）
// ============================================================================

/** フィールド固有のイベント。プレイヤーの動き（振り・回避・回復など）は BattleEvent をそのまま使う */
export type FieldEvent =
  | { readonly type: 'element_changed'; readonly elementId: string; readonly state: string; readonly position: Vec3 }
  | { readonly type: 'line'; readonly speaker: SpeakerId; readonly text: string }
  | { readonly type: 'puzzle_failure'; readonly result: string }
  | { readonly type: 'leaf_dropped'; readonly position: Vec3 }
  | { readonly type: 'solved' };
