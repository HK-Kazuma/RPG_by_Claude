/**
 * 物語の進行（会話・石碑・守護者戦の順番）と、その状態（フラグ・章の段階・入手物・目録・既読の石碑）。
 *
 * - データ: src/data/chapter1_story.ts（ChapterStoryData）
 * - 表示は StoryPresenter（src/ui/storyUi.ts）に任せ、ここは「次に何を見せるか」と状態の更新だけを行う。
 * - 条件式（Condition）と FlavorText の評価もここで行う（docs/spec.md 7.5・9章）。
 */
import type {
  BestiaryEntryId,
  BestiaryEntryState,
  ChapterId,
  ChapterPhase,
  Condition,
  FlagId,
  FlagValue,
  FlavorText,
  FragmentId,
  GameEvent,
  ItemDefinition,
  ItemId,
  PuzzleId,
  SteleId,
  WorldLayer,
} from '../types/game';
import { CHAPTER_PHASE_ORDER } from '../types/game';
import type {
  ChapterStoryData,
  DialogueChoice,
  DialogueLine,
  DialogueScene,
  DialogueStep,
  SceneBackdrop,
  SteleRecord,
} from '../types/story';

// ============================================================================
// 状態
// ============================================================================

export class StoryProgress {
  readonly flags: Partial<Record<FlagId, FlagValue>> = {};
  readonly chapterPhase: Record<ChapterId, ChapterPhase> = { 1: 'locked', 2: 'locked', 3: 'locked', 4: 'locked' };
  layer: WorldLayer = 'omote';
  readonly inventory = new Map<ItemId, number>();
  readonly discoveredItems = new Set<ItemId>();
  readonly bestiary = new Map<BestiaryEntryId, BestiaryEntryState>();
  readonly readSteles = new Set<SteleId>();
  readonly fragments: FragmentId[] = [];
  readonly solvedPuzzles = new Set<PuzzleId>();
  /** 状態が変わるたびに増える（UI が描き直すかどうかの判定に使う） */
  revision = 0;

  private readonly items: readonly ItemDefinition[];

  constructor(items: readonly ItemDefinition[]) {
    this.items = items;
  }

  private touch(): void {
    this.revision++;
  }

  flagOn(flag: FlagId): boolean {
    const v = this.flags[flag];
    return v !== undefined && v !== false && v !== 0;
  }

  setFlag(flag: FlagId, value: FlagValue): void {
    this.flags[flag] = value;
    this.touch();
  }

  /** 章の段階は一方向にしか進まない（docs/spec.md 8.1） */
  advancePhase(chapter: ChapterId, phase: ChapterPhase): void {
    const cur = CHAPTER_PHASE_ORDER.indexOf(this.chapterPhase[chapter]);
    const next = CHAPTER_PHASE_ORDER.indexOf(phase);
    if (next > cur) {
      this.chapterPhase[chapter] = phase;
      this.touch();
    }
  }

  giveItem(itemId: ItemId, count: number): void {
    const def = this.items.find((i) => i.id === itemId);
    const max = def?.maxStack ?? 99;
    this.inventory.set(itemId, Math.min(max, (this.inventory.get(itemId) ?? 0) + count));
    this.discoveredItems.add(itemId);
    if (def?.category === 'fragment') {
      // かけらの番号は名前の末尾の①②③で決めず、データの対応表で決める
      const fragment = FRAGMENT_OF_ITEM[itemId];
      if (fragment && !this.fragments.includes(fragment)) this.fragments.push(fragment);
    }
    this.touch();
  }

  /** 1つ減らす。持っていなければ false */
  consumeItem(itemId: ItemId): boolean {
    const n = this.inventory.get(itemId) ?? 0;
    if (n <= 0) return false;
    this.inventory.set(itemId, n - 1);
    this.touch();
    return true;
  }

  /** 所持数をそのまま戻す（敗北して「前の頁から再開する」とき） */
  setItemCount(itemId: ItemId, count: number): void {
    this.inventory.set(itemId, count);
    this.touch();
  }

  recordDefeat(id: BestiaryEntryId): void {
    const cur = this.bestiary.get(id) ?? { id, recorded: false, defeatCount: 0, appendedTexts: [] };
    cur.recorded = true;
    cur.defeatCount++;
    this.bestiary.set(id, cur);
    this.touch();
  }

  /** 謎解きが解けた（章を puzzle_solved へ進める。docs/spec.md 8.3 の 4） */
  solvePuzzle(id: PuzzleId, chapter: ChapterId): void {
    this.solvedPuzzles.add(id);
    this.advancePhase(chapter, 'puzzle_solved');
    this.touch();
  }

  markSteleRead(id: SteleId): void {
    this.readSteles.add(id);
    this.touch();
  }

  /** GameEvent のうち状態を変えるものを適用する（会話・演出系は presenter 側） */
  apply(ev: GameEvent): void {
    switch (ev.type) {
      case 'set_flag':
        this.setFlag(ev.flag, ev.value);
        break;
      case 'give_item':
        this.giveItem(ev.itemId, ev.count);
        break;
      case 'advance_chapter_phase':
        this.advancePhase(ev.chapter, ev.phase);
        break;
      case 'bestiary_entry_append': {
        const cur = this.bestiary.get(ev.target) ?? { id: ev.target, recorded: false, defeatCount: 0, appendedTexts: [] };
        cur.appendedTexts.push(ev.text);
        this.bestiary.set(ev.target, cur);
        this.touch();
        break;
      }
      default:
        break;
    }
  }

  evaluate(c: Condition): boolean {
    switch (c.kind) {
      case 'always':
        return true;
      case 'flag':
        return c.equals === undefined ? this.flagOn(c.flag) : this.flags[c.flag] === c.equals;
      case 'chapterAtLeast':
        return ALL_CHAPTERS.some((ch) => ch >= c.chapter && this.chapterPhase[ch] !== 'locked');
      case 'chapterPhaseAtLeast':
        return CHAPTER_PHASE_ORDER.indexOf(this.chapterPhase[c.chapter]) >= CHAPTER_PHASE_ORDER.indexOf(c.phase);
      case 'layer':
        return this.layer === c.layer;
      case 'puzzleSolved':
        return this.solvedPuzzles.has(c.puzzleId);
      case 'all':
        return c.conditions.every((x) => this.evaluate(x));
      case 'any':
        return c.conditions.some((x) => this.evaluate(x));
      case 'not':
        return !this.evaluate(c.condition);
    }
  }

  /** variants を上から評価し、最初に条件を満たした文を返す（docs/spec.md 9.1） */
  resolve(text: FlavorText): string {
    for (const v of text.variants ?? []) if (this.evaluate(v.condition)) return v.text;
    return text.default;
  }
}

const ALL_CHAPTERS: readonly ChapterId[] = [1, 2, 3, 4];

/** アイテム → 真実の断片 */
const FRAGMENT_OF_ITEM: Readonly<Partial<Record<ItemId, FragmentId>>> = {
  'item.black_glass_1': 'fragment_1',
  'item.black_glass_2': 'fragment_2',
  'item.black_glass_3': 'fragment_3',
};

// ============================================================================
// 表示側とのやりとり
// ============================================================================

/** 会話・石碑・章の終わりを見せる UI。すべて「閉じたら resolve する」Promise を返す */
export interface StoryPresenter {
  openScene(scene: Pick<DialogueScene, 'location' | 'backdrop'>): void;
  closeScene(): Promise<void>;
  showLine(line: DialogueLine): Promise<void>;
  /** 選んだ選択肢の index を返す */
  choose(choices: readonly DialogueChoice[], prompt?: string): Promise<number>;
  showStele(stele: SteleRecord): Promise<void>;
  /** 入手などの短い通知（待たない） */
  notify(text: string, kind: 'item' | 'record'): void;
  showChapterEnd(title: string, sub: string): Promise<void>;
}

/** 守護者戦の開始と終了を main（ゲームループ）に任せる */
export interface BattleHost {
  /** 戦闘を開始し、勝利して演出が落ち着いたら resolve する（敗北・リトライは main 側で繰り返す） */
  fightUntilVictory(): Promise<void>;
}

/** フィールドの謎解きを main（ゲームループ）に任せる */
export interface FieldHost {
  /** フィールドを開き、謎解きが解けて演出が終わったら resolve する。石碑の「調べる」は examineFieldStele で受ける */
  solvePuzzle(puzzleId: PuzzleId): Promise<void>;
}

export type StoryMode = 'idle' | 'story' | 'field' | 'battle' | 'free';

// ============================================================================
// 進行台本の実行
// ============================================================================

export class StoryDirector {
  readonly progress: StoryProgress;
  mode: StoryMode = 'idle';
  /** 入手通知の文面を作る（UI 文言はキー参照なので外から渡す） */
  itemObtainedText: (name: string) => string = (name) => name;

  readonly data: ChapterStoryData;
  private readonly ui: StoryPresenter;
  private readonly battle: BattleHost;
  private readonly field: FieldHost;
  /** フィールドで今調べられる石碑 */
  private fieldSteles: readonly SteleId[] = [];

  constructor(data: ChapterStoryData, progress: StoryProgress, ui: StoryPresenter, battle: BattleHost, field: FieldHost) {
    this.data = data;
    this.progress = progress;
    this.ui = ui;
    this.battle = battle;
    this.field = field;
  }

  /**
   * フィールドで石碑を調べた（謎解き中だけ受け付ける）。読み終えたら resolve。
   * 調べている間は mode = 'story' にしてフィールドを止める。
   */
  async examineFieldStele(id: SteleId): Promise<void> {
    if (this.mode !== 'field' || !this.fieldSteles.includes(id)) return;
    const stele = this.data.steles.find((s) => s.id === id);
    if (!stele) throw new Error(`石碑がありません: ${id}`);
    this.mode = 'story';
    try {
      await this.examineStele(stele, false, undefined, 'field');
    } finally {
      this.mode = 'field';
    }
  }

  /** 章の最初から最後までを順に進める */
  async run(): Promise<void> {
    this.mode = 'story';
    for (const step of this.data.flow) {
      switch (step.kind) {
        case 'scene':
          await this.playScene(step.sceneId);
          break;
        case 'stele': {
          const stele = this.data.steles.find((s) => s.id === step.steleId);
          if (!stele) throw new Error(`石碑がありません: ${step.steleId}`);
          await this.examineStele(stele, step.optional ?? false, step.prompt, step.backdrop ?? 'arena');
          break;
        }
        case 'puzzle':
          this.fieldSteles = step.steleIds;
          this.mode = 'field';
          await this.field.solvePuzzle(step.puzzleId);
          this.fieldSteles = [];
          this.progress.solvePuzzle(step.puzzleId, this.data.chapter);
          this.mode = 'story';
          if (step.postSceneId) await this.playScene(step.postSceneId);
          break;
        case 'battle':
          if (step.preSceneId) await this.playScene(step.preSceneId);
          this.mode = 'battle';
          await this.battle.fightUntilVictory();
          this.progress.recordDefeat(step.bossId);
          this.mode = 'story';
          if (step.postSceneId) await this.playScene(step.postSceneId);
          break;
        case 'chapter_end':
          await this.ui.showChapterEnd(step.title, step.sub);
          break;
      }
    }
    this.mode = 'free';
  }

  private findScene(id: string): DialogueScene {
    const scene = this.data.scenes.find((s) => s.id === id);
    if (!scene) throw new Error(`会話シーンがありません: ${id}`);
    return scene;
  }

  async playScene(id: string): Promise<void> {
    const scene = this.findScene(id);
    this.ui.openScene(scene);
    await this.runSteps(scene.steps);
    await this.ui.closeScene();
  }

  private async examineStele(stele: SteleRecord, optional: boolean, prompt: string | undefined, backdrop: SceneBackdrop): Promise<void> {
    this.ui.openScene({ location: stele.location, backdrop });
    if (optional) {
      if (prompt) await this.ui.showLine({ kind: 'line', speaker: 'narration', text: prompt, style: 'narration' });
      const picked = await this.ui.choose([
        { text: '調べる', steps: [] },
        { text: '先へ進む', steps: [] },
      ]);
      if (picked !== 0) {
        await this.ui.closeScene();
        return;
      }
    }
    await this.ui.showStele(stele);
    this.progress.markSteleRead(stele.id);
    if (stele.afterRead) await this.runSteps(stele.afterRead);
    await this.ui.closeScene();
  }

  async runSteps(steps: readonly DialogueStep[]): Promise<void> {
    for (const step of steps) {
      switch (step.kind) {
        case 'line':
          await this.ui.showLine(step);
          break;
        case 'choice': {
          const i = await this.ui.choose(step.choices, step.prompt);
          const picked = step.choices[i];
          if (picked) await this.runSteps(picked.steps);
          break;
        }
        case 'event':
          this.progress.apply(step.event);
          if (step.event.type === 'give_item') {
            const itemId = step.event.itemId;
            const def = this.data.items.find((x) => x.id === itemId);
            if (def) this.ui.notify(this.itemObtainedText(def.name), 'item');
          }
          break;
        case 'if':
          await this.runSteps(this.progress.evaluate(step.condition) ? step.steps : step.otherwise ?? []);
          break;
      }
    }
  }
}
