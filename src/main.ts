/**
 * エントリーポイント: 第1章（導入会話 → 石碑 → 守護者戦 → 真実の断片 → 灯台）。
 * ロジックは 60Hz 固定ステップ（core）、描画（scene）と HUD・物語 UI（ui）は可変フレームで状態を読むだけ。
 * 会話・石碑・記録画面が開いている間は戦闘を止める。
 *
 * 開発用: `?skipStory` を付けると、物語を飛ばして守護者戦だけを遊べる（バトルMVP と同じ動き）。
 */
import './style.css';
import { Battle } from './core/battle';
import { Input } from './core/input';
import { StoryDirector, StoryProgress, type BattleHost } from './core/story';
import { ARENA_CH1 } from './data/arena_ch1';
import { CHAPTER1_STORY } from './data/chapter1_story';
import { BattleScene } from './scene/battleScene';
import type { BattleEvent } from './types/battle';
import { Hud } from './ui/hud';
import { StoryUi } from './ui/storyUi';
import { tf } from './ui/text';

const FIXED_STEP = 1 / 60;
/** タブ復帰などで溜まりすぎた時間は捨てる */
const MAX_FRAME_TIME = 0.25;
/** 勝利して字幕が終わってから、戦闘後の会話に移るまでの秒数 */
const VICTORY_TO_STORY_DELAY = 1.5;
const SKIP_STORY = new URLSearchParams(window.location.search).has('skipStory');

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app が見つかりません');

const world = new BattleScene(app, ARENA_CH1);
const hud = new Hud(app);
const input = new Input(world.canvas);
let battle = new Battle();

const progress = new StoryProgress(CHAPTER1_STORY.items);
const storyUi = new StoryUi(app, CHAPTER1_STORY, progress);

let victoryWaiter: { resolve: () => void; timer: number } | null = null;
const battleHost: BattleHost = {
  fightUntilVictory: () =>
    new Promise<void>((resolve) => {
      victoryWaiter = { resolve, timer: 0 };
    }),
};
const director = new StoryDirector(CHAPTER1_STORY, progress, storyUi, battleHost);
director.itemObtainedText = (name) => tf('ui.itemObtained', { name });

const resetBattle = (): void => {
  battle = new Battle();
  world.reset();
  hud.reset();
};

if (SKIP_STORY) {
  director.mode = 'free';
} else {
  void storyUi
    .showTitle(CHAPTER1_STORY.label, CHAPTER1_STORY.title)
    .then(() => director.run())
    .then(() => resetBattle());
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
  const events: BattleEvent[] = [];

  if (!fighting) {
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
      battle.step(FIXED_STEP, input);
      events.push(...battle.drainEvents());
      acc -= FIXED_STEP;
    }
  }

  // 物語の途中の勝利では、リトライせずに戦闘後の会話へ進む
  if (battle.retryRequested && mode === 'battle' && battle.currentResult === 'victory') battle.retryRequested = false;
  if (battle.retryRequested) {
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
  world.canvas.classList.toggle('purified', progress.flagOn('flag.ch1.beaconLit'));

  const view = battle.view();
  world.update(view, events, frameDt, realTime);
  hud.update(view, events, frameDt, (p) => world.project(p), input.pointerLocked || input.interacted);
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// 開発中の確認用（ブラウザのコンソールから状態を見る）
if (import.meta.env.DEV) {
  Object.assign(window, { __battle: () => battle, __story: director });
}
