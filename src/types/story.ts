/**
 * 章ごとの物語データ（会話シーン・石碑・図鑑・記録画面）の型。
 *
 * - 会話の1行・イベント・アイテム・目録・石碑は src/types/game.ts の型（GameEvent / ItemDefinition /
 *   BestiaryEntryDefinition / Stele / FlavorText / Condition）をそのまま使う。
 * - ここにあるのは、それらを「会話シーン」「章の進行台本」「記録（アーカイブ）画面」にまとめる入れ物だけ。
 * - 実データ: src/data/chapter1_story.ts（narrative-designer）
 * - レビュー待ち: game-architect（docs/spec.md への追記は PROGRESS.md を参照）
 */
import type {
  BestiaryEntryDefinition,
  BossId,
  ChapterId,
  Condition,
  CutsceneId,
  EnemyId,
  FlagId,
  FlavorText,
  ForeshadowingId,
  FragmentId,
  GameEvent,
  ItemDefinition,
  PuzzleId,
  SpeakerId,
  Stele,
  SteleId,
} from './game';

// ============================================================================
// 会話
// ============================================================================

/** 会話の話者。影獣（EnemyId）も鳴き声で話す。'narration' は地の文（話者名なし） */
export type DialogueSpeaker = SpeakerId | EnemyId | 'narration';

/**
 * 1行の見せ方。
 * - speech: 通常の台詞
 * - cry: 鳴き声（表レイヤーの影獣・守護者。話者名に「鳴き声」と添える）
 * - thought: 主人公の心の声（括弧書き・淡い色）
 * - narration: 地の文
 * - vision: 真実の断片の映像（暗い背景の中央に表示）
 */
export type DialogueStyle = 'speech' | 'cry' | 'thought' | 'narration' | 'vision';

export interface DialogueLine {
  readonly kind: 'line';
  readonly speaker: DialogueSpeaker;
  readonly text: string;
  /** 省略時は speaker が 'narration' なら narration、それ以外は speech */
  readonly style?: DialogueStyle;
  /** この行が仕込む／回収する伏線（表示には使わない。管理用） */
  readonly foreshadowing?: readonly ForeshadowingId[];
}

export interface DialogueChoice {
  readonly text: string;
  /** 選んだあとに続く行 */
  readonly steps: readonly DialogueStep[];
}

export interface DialogueChoiceStep {
  readonly kind: 'choice';
  /** 選択肢の上に出す問い（省略可） */
  readonly prompt?: string;
  readonly choices: readonly DialogueChoice[];
}

/** 会話の途中で実行するイベント（フラグ・アイテム入手・章の段階など）。表示はしない */
export interface DialogueEventStep {
  readonly kind: 'event';
  readonly event: GameEvent;
}

/** 条件を満たしたときだけ steps を再生する */
export interface DialogueBranchStep {
  readonly kind: 'if';
  readonly condition: Condition;
  readonly steps: readonly DialogueStep[];
  readonly otherwise?: readonly DialogueStep[];
}

export type DialogueStep = DialogueLine | DialogueChoiceStep | DialogueEventStep | DialogueBranchStep;

/** シーンの背景（会話ウィンドウの後ろに敷く2D背景。'arena' は3Dのアリーナをそのまま見せる） */
/** 'field' = 2D の背景を敷かず、3D のフィールドの上に会話・石碑を重ねる */
export type SceneBackdrop = 'village' | 'valley' | 'root' | 'arena' | 'vision' | 'beacon' | 'field';

export interface DialogueScene {
  readonly id: CutsceneId;
  /** 場面の見出し（画面左上に一瞬出す） */
  readonly location: string;
  readonly backdrop: SceneBackdrop;
  readonly steps: readonly DialogueStep[];
}

// ============================================================================
// 石碑
// ============================================================================

/** 石碑調査モーダルで表示する石碑。game.ts の Stele に場所と読後の会話を足したもの */
export interface SteleRecord extends Stele {
  readonly chapter: ChapterId;
  /** どこにある碑か（記録画面に表示） */
  readonly location: string;
  /** 風化などで読めない部分を含むときの補足（モーダル下部に小さく出す） */
  readonly condition?: string;
  /** 読み終えたあとに続く会話（栞・リオの感想） */
  readonly afterRead?: readonly DialogueStep[];
}

// ============================================================================
// 記録（アーカイブ）画面
// ============================================================================

/**
 * 記録画面のうち、物語データが中身を持つ分類。
 * 石碑・図鑑・目録・断片の各タブは steles / items / bestiary / fragments から作る。
 */
export type ArchiveCategory = 'world' | 'people' | 'notes';

export type ArchiveEntryId = `archive.${string}`;

export interface ArchiveEntry {
  readonly id: ArchiveEntryId;
  readonly category: ArchiveCategory;
  readonly title: string;
  /** 本文。伏線の回収後に variants で書き足される */
  readonly text: FlavorText;
  /** これを満たすと記録画面に載る */
  readonly unlock: Condition;
  /** 管理用。画面には出さない（ネタバレ防止） */
  readonly foreshadowing?: readonly ForeshadowingId[];
}

/** 真実の断片の記録（断片タブ） */
export interface FragmentRecord {
  readonly id: FragmentId;
  readonly name: string;
  /** 映像の書き起こし */
  readonly vision: string;
  /** 主人公の受け止め方（回収後に variants で変わる） */
  readonly note: FlavorText;
}

// ============================================================================
// 章の進行台本
// ============================================================================

/**
 * 章の冒険サイクル（到達 → 謎解き → 守護者戦 → 真実の断片）を、会話・石碑・戦闘の順番として並べたもの。
 * 謎解き（puzzle）は3Dのフィールドで遊ぶ。フィールドの石碑は台本の順ではなく、プレイヤーが近づいて「調べる」で読む。
 */
export type ChapterFlowStep =
  | { readonly kind: 'scene'; readonly sceneId: CutsceneId }
  /** optional = 「調べる／先へ進む」を選べる */
  | {
      readonly kind: 'stele';
      readonly steleId: SteleId;
      readonly optional?: boolean;
      readonly prompt?: string;
      /** 石碑の後ろに敷く背景（省略時は 'arena'） */
      readonly backdrop?: SceneBackdrop;
    }
  /** フィールドで謎解きを解く（解けるまで次へ進まない）。steleIds はフィールドで調べられる石碑 */
  | { readonly kind: 'puzzle'; readonly puzzleId: PuzzleId; readonly steleIds: readonly SteleId[]; readonly postSceneId?: CutsceneId }
  | { readonly kind: 'battle'; readonly bossId: BossId; readonly preSceneId?: CutsceneId; readonly postSceneId?: CutsceneId }
  | { readonly kind: 'chapter_end'; readonly title: string; readonly sub: string };

export interface ChapterStoryData {
  readonly chapter: ChapterId;
  /** 例: 「第1章　起」 */
  readonly label: string;
  readonly title: string;
  /** 話者IDの表示名（栞・長老など） */
  readonly speakers: Readonly<Partial<Record<Exclude<DialogueSpeaker, 'narration'>, string>>>;
  readonly scenes: readonly DialogueScene[];
  readonly steles: readonly SteleRecord[];
  readonly items: readonly ItemDefinition[];
  readonly bestiary: readonly BestiaryEntryDefinition[];
  readonly fragments: readonly FragmentRecord[];
  readonly archive: readonly ArchiveEntry[];
  readonly flow: readonly ChapterFlowStep[];
  /** この章で立てる会話由来のフラグ（一覧。spec 8.2 の表と対応） */
  readonly flags: readonly FlagId[];
}
