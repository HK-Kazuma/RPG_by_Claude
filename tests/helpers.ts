/** テスト用の偽物（DOM や画面を使わずに core を動かす） */
import type { Button, Input, StickVector } from '../src/core/input';
import type { StoryPresenter } from '../src/core/story';
import type { DialogueChoice, DialogueLine } from '../src/types/story';

/** 固定ステップごとに押すボタンと移動を外から決められる入力 */
export class FakeInput {
  pressed = new Set<Button>();
  move: StickVector = { x: 0, y: 0 };
  takePressed(): Set<Button> {
    const out = this.pressed;
    this.pressed = new Set();
    return out;
  }
  takeMouseDelta(): StickVector {
    return { x: 0, y: 0 };
  }
  getStickLook(): StickVector {
    return { x: 0, y: 0 };
  }
  getMove(): StickVector {
    return this.move;
  }
  asInput(): Input {
    return this as unknown as Input;
  }
}

/** 会話を即座に送り、選択肢は choose で選ぶ UI */
export class FakePresenter implements StoryPresenter {
  lines: string[] = [];
  steles: string[] = [];
  chapterEnds = 0;
  private readonly pick: (choices: readonly DialogueChoice[]) => number;
  constructor(pick: (choices: readonly DialogueChoice[]) => number = () => 0) {
    this.pick = pick;
  }
  openScene(): void {}
  closeScene(): Promise<void> {
    return Promise.resolve();
  }
  showLine(line: DialogueLine): Promise<void> {
    this.lines.push(line.text);
    return Promise.resolve();
  }
  choose(choices: readonly DialogueChoice[]): Promise<number> {
    return Promise.resolve(this.pick(choices));
  }
  showStele(stele: { id: string }): Promise<void> {
    this.steles.push(stele.id);
    return Promise.resolve();
  }
  notify(): void {}
  showChapterEnd(): Promise<void> {
    this.chapterEnds++;
    return Promise.resolve();
  }
}
