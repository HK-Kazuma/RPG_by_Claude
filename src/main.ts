/**
 * エントリーポイント: 第1章（導入会話 → 苔の谷の謎解き「根に水を還す」→ 守護者戦 → 真実の断片 → 灯台）。
 * ロジックは 60Hz 固定ステップ（core）、描画（scene）と HUD・物語 UI（ui）は可変フレームで状態を読むだけ。
 * 会話・石碑・記録画面が開いている間は、フィールドも戦闘も止める（ヒントタイマーも止まる）。
 *
 * 開発用: `?skipStory` を付けると、物語を飛ばして守護者戦だけを遊べる（バトルMVP と同じ動き）。
 */
import './style.css';
import { Battle } from './core/battle';
import { Field } from './core/field';
import { Input } from './core/input';
import { StoryDirector, StoryProgress, type BattleHost, type FieldHost } from './core/story';
import { ARENA_CH1 } from './data/arena_ch1';
import { CHAPTER1_STORY } from './data/chapter1_story';
import { VALLEY_CH1, VALLEY_CH1_TEXT } from './data/valley_ch1';
import { loadPuzzleRules } from './entities/puzzleData';
import { BattleScene } from './scene/battleScene';
import type { BattleEvent, ConsumableBag } from './types/battle';
import type { ItemId } from './types/game';
import { FieldHud } from './ui/fieldHud';
import { Hud } from './ui/hud';
import { StoryUi } from './ui/storyUi';
import { tf } from './ui/text';

const FIXED_STEP = 1 / 60;
/** タブ復帰などで溜まりすぎた時間は捨てる */
const MAX_FRAME_TIME = 0.25;
/** 勝利して字幕が終わってから、戦闘後の会話に移るまでの秒数 */
const VICTORY_TO_STORY_DELAY = 1.5;
/** 謎解きが解けて栞の台詞が終わってから、物語に戻るまで */
const SOLVED_TO_STORY_DELAY = 0.6;
const SKIP_STORY = new URLSearchParams(window.location.search).has('skipStory');
/** 戦闘で使える回復アイテム */
const BATTLE_ITEM: ItemId = 'item.shiratsuyu';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app が見つかりません');

const world = new BattleScene(app, ARENA_CH1);
const hud = new Hud(app);
const fieldHud = new FieldHud(app, VALLEY_CH1_TEXT.objective);
const input = new Input(world.canvas);

const progress = new StoryProgress(CHAPTER1_STORY.items);
const storyUi = new StoryUi(app, CHAPTER1_STORY, progress);

// 白露の雫（持ち物は StoryProgress。敗北してやり直すときは戦闘開始時の数に戻す）
const itemDef = CHAPTER1_STORY.items.find((i) => i.id === BATTLE_ITEM);
const bag: ConsumableBag = {
  name: itemDef?.name ?? BATTLE_ITEM,
  count: () => progress.inventory.get(BATTLE_ITEM) ?? 0,
  use: () => {
    if (!itemDef || itemDef.effect?.kind !== 'heal_hp_ratio' || !progress.consumeItem(BATTLE_ITEM)) return null;
    const useText = itemDef.useText ? progress.resolve(itemDef.useText) : '';
    if (useText) storyUi.notify(useText, 'item');
    return itemDef.effect.ratio;
  },
};
let itemCountAtBattleStart = 0;

let battle = new Battle(bag);
let field: Field | null = null;

let victoryWaiter: { resolve: () => void; timer: number } | null = null;
let solvedWaiter: { resolve: () => void; timer: number } | null = null;
let steleOpen = false;

const resetBattle = (): void => {
  battle = new Battle(bag);
  world.reset();
  hud.reset();
};

const battleHost: BattleHost = {
  fightUntilVictory: () =>
    new Promise<void>((resolve) => {
      itemCountAtBattleStart = bag.count();
      resetBattle();
      victoryWaiter = { resolve, timer: 0 };
    }),
};

const fieldHost: FieldHost = {
  solvePuzzle: (puzzleId) =>
    new Promise<void>((resolve) => {
      world.openField(VALLEY_CH1);
      field = new Field(VALLEY_CH1, loadPuzzleRules(puzzleId));
      solvedWaiter = { resolve, timer: 0 };
    }),
};

const director = new StoryDirector(CHAPTER1_STORY, progress, storyUi, battleHost, fieldHost);
director.itemObtainedText = (name) => tf('ui.itemObtained', { name });

if (SKIP_STORY) {
  progress.giveItem(BATTLE_ITEM, itemDef?.maxStack ?? 3);
  itemCountAtBattleStart = bag.count();
  director.mode = 'free';
} else {
  void storyUi
    .showTitle(CHAPTER1_STORY.label, CHAPTER1_STORY.title)
    .then(() => director.run())
    .then(() => {
      // 章の終わりの「もう一度守護者に挑む」
      itemCountAtBattleStart = bag.count();
      resetBattle();
    });
}

let last = performance.now();
let acc = 0;
let realTime = 0;
let wasPaused = true;

const frame = (now: number): void => {
  const frameDt = Math.min(MAX_FRAME_TIME, (now - last) / 1000);
  last = now;
  realTime += frameDt;
  storyUi.update(frameDt);

  const mode = director.mode;
  const fighting = (mode === 'battle' || mode === 'free') && !storyUi.blocking;
  const exploring = mode === 'field' && field !== null && !storyUi.blocking;
  const events: BattleEvent[] = [];
  const fieldEvents: ReturnType<Field['drainEvents']> = { field: [], action: [] };

  if (!fighting && !exploring) {
    // 止めている間の入力は捨てる（会話を送ったキーで攻撃・リトライしないように）
    input.takePressed();
    input.takeMouseDelta();
    acc = 0;
    wasPaused = true;
  } else {
    if (wasPaused) {
      input.takePressed();
      input.takeMouseDelta();
      wasPaused = false;
    }
    acc += frameDt;
    input.pollGamepad();
    while (acc >= FIXED_STEP) {
      if (exploring && field) {
        field.step(FIXED_STEP, input);
        const d = field.drainEvents();
        fieldEvents.field.push(...d.field);
        fieldEvents.action.push(...d.action);
      } else {
        battle.step(FIXED_STEP, input);
        events.push(...battle.drainEvents());
      }
      acc -= FIXED_STEP;
    }
  }

  // フィールド: 石碑を調べる・解けたら物語へ戻る
  if (field) {
    const steleId = exploring ? field.takeSteleRequest() : null;
    if (steleId && !steleOpen) {
      steleOpen = true;
      const f = field;
      void director.examineFieldStele(steleId).then(() => {
        f.markSteleRead(steleId);
        steleOpen = false;
      });
    }
    if (solvedWaiter && field.finished && fieldHud.idle) {
      solvedWaiter.timer += frameDt;
      if (solvedWaiter.timer >= SOLVED_TO_STORY_DELAY) {
        const w = solvedWaiter;
        solvedWaiter = null;
        field = null;
        world.closeField();
        w.resolve();
      }
    }
  }

  // 物語の途中の勝利では、リトライせずに戦闘後の会話へ進む
  if (battle.retryRequested && mode === 'battle' && battle.currentResult === 'victory') battle.retryRequested = false;
  if (battle.retryRequested) {
    // 前の頁から再開: 戦闘中に使った白露の雫も戻す
    progress.setItemCount(BATTLE_ITEM, itemCountAtBattleStart);
    resetBattle();
    events.length = 0;
  }

  if (victoryWaiter && fighting && battle.currentResult === 'victory') {
    if (hud.subtitlesIdle) victoryWaiter.timer += frameDt;
    if (victoryWaiter.timer >= VICTORY_TO_STORY_DELAY) {
      const w = victoryWaiter;
      victoryWaiter = null;
      w.resolve();
    }
  }

  hud.setVisible(fighting);
  hud.setRetryOffered(mode === 'free');
  fieldHud.setVisible(exploring);
  world.canvas.classList.toggle('purified', progress.flagOn('flag.ch1.beaconLit'));

  if (field) {
    // 謎解き中（石碑を読んでいる間も、後ろにフィールドを描く）
    const view = field.view();
    world.updateField(view, fieldEvents.field, fieldEvents.action, frameDt, realTime);
    fieldHud.update(view, fieldEvents.field, exploring ? frameDt : 0, (p) => world.project(p));
  } else {
    const view = battle.view();
    world.update(view, events, frameDt, realTime);
    hud.update(view, events, frameDt, (p) => world.project(p), input.pointerLocked || input.interacted);
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// 開発中の確認用（ブラウザのコンソールから状態を見る）
if (import.meta.env.DEV) {
  Object.assign(window, { __battle: () => battle, __field: () => field, __story: director });
}
