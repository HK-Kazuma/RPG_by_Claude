/**
 * エントリーポイント: 第1章 守護者戦（バトルMVP）。
 * ロジックは 60Hz 固定ステップ（core）、描画（scene）と HUD（ui）は可変フレームで状態を読むだけ。
 */
import './style.css';
import { Battle } from './core/battle';
import { Input } from './core/input';
import { ARENA_CH1 } from './data/arena_ch1';
import { BattleScene } from './scene/battleScene';
import type { BattleEvent } from './types/battle';
import { Hud } from './ui/hud';

const FIXED_STEP = 1 / 60;
/** タブ復帰などで溜まりすぎた時間は捨てる */
const MAX_FRAME_TIME = 0.25;

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app が見つかりません');

const world = new BattleScene(app, ARENA_CH1);
const hud = new Hud(app);
const input = new Input(world.canvas);
let battle = new Battle();

let last = performance.now();
let acc = 0;
let realTime = 0;

const frame = (now: number): void => {
  const frameDt = Math.min(MAX_FRAME_TIME, (now - last) / 1000);
  last = now;
  realTime += frameDt;
  acc += frameDt;
  input.pollGamepad();

  const events: BattleEvent[] = [];
  while (acc >= FIXED_STEP) {
    battle.step(FIXED_STEP, input);
    events.push(...battle.drainEvents());
    acc -= FIXED_STEP;
  }

  if (battle.retryRequested) {
    battle = new Battle();
    world.reset();
    hud.reset();
    events.length = 0;
  }

  const view = battle.view();
  world.update(view, events, frameDt, realTime);
  hud.update(view, events, frameDt, (p) => world.project(p), input.pointerLocked || input.interacted);
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// 開発中の確認用（ブラウザのコンソールから状態を見る）
if (import.meta.env.DEV) {
  Object.assign(window, { __battle: () => battle });
}
