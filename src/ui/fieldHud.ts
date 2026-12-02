/**
 * フィールド（謎解き）の HUD: 目的・近くの「できること」・栞の台詞・操作説明・押し流されたときの暗転。
 * Field（core/field.ts）の FieldView と FieldEvent を読むだけ。
 */
import './fieldHud.css';
import type { FieldEvent, FieldView } from '../types/field';
import type { ScreenPoint } from '../scene/battleScene';
import { speakerName, t } from './text';

/** 1行を出しておく秒数（文字数に応じて伸ばす） */
const LINE_BASE = 2.4;
const LINE_PER_CHAR = 0.06;
/** 次の台詞が来たとき、表示中の台詞を残す最短の秒数 */
const LINE_PREEMPT = 0.8;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

export class FieldHud {
  private readonly root: HTMLDivElement;
  private readonly objective: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private readonly promptKey: HTMLSpanElement;
  private readonly promptLabel: HTMLSpanElement;
  private readonly subtitle: HTMLDivElement;
  private readonly subSpeaker: HTMLSpanElement;
  private readonly subText: HTMLSpanElement;
  private readonly fade: HTMLDivElement;
  private queue: { speaker: string; text: string }[] = [];
  private lineTimer = 0;

  constructor(container: HTMLElement, objective: string) {
    this.root = el('div', 'field-hud hidden-all', container);
    this.objective = el('div', 'field-objective', this.root);
    el('b', '', this.objective, t('ui.objective'));
    this.objective.append(objective);
    this.prompt = el('div', 'field-prompt', this.root);
    this.promptKey = el('span', 'key', this.prompt);
    this.promptLabel = el('span', 'label', this.prompt);
    this.subtitle = el('div', 'field-subtitle', this.root);
    this.subSpeaker = el('span', 'speaker', this.subtitle);
    this.subText = el('span', 'text', this.subtitle);
    el('div', 'field-controls', this.root, t('ui.fieldControls'));
    this.fade = el('div', 'field-fade', this.root);
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden-all', !visible);
  }

  /** 台詞がすべて流れ終わったか */
  get idle(): boolean {
    return this.lineTimer <= 0 && this.queue.length === 0;
  }

  update(view: FieldView, events: readonly FieldEvent[], dt: number, project: (p: { x: number; y: number; z: number }) => ScreenPoint): void {
    for (const ev of events) {
      if (ev.type !== 'line') continue;
      // 同じ台詞を続けて積まない（連打した「栞に聞く」など）
      if (this.lineTimer > 0 && this.queue.length === 0 && this.subText.textContent === ev.text) continue;
      // 新しい出来事への反応を優先する: 待っている台詞は差し替え、表示中の台詞は早めに切り上げる
      this.queue = [{ speaker: speakerName(ev.speaker), text: ev.text }];
      this.lineTimer = Math.min(this.lineTimer, LINE_PREEMPT);
    }

    // 台詞
    if (this.lineTimer > 0) {
      this.lineTimer -= dt;
      if (this.lineTimer <= 0) this.subtitle.classList.remove('show');
    } else {
      const next = this.queue.shift();
      if (next) {
        this.subSpeaker.textContent = next.speaker;
        this.subText.textContent = next.text;
        this.subtitle.classList.add('show');
        this.lineTimer = LINE_BASE + next.text.length * LINE_PER_CHAR;
      }
    }

    // 近くの「できること」
    const p = view.prompt;
    const s = p ? project(p.position) : null;
    if (p && s?.visible) {
      this.prompt.style.display = 'block';
      this.prompt.style.left = `${s.x * 100}%`;
      this.prompt.style.top = `${Math.max(8, s.y * 100)}%`;
      this.promptKey.textContent = t(p.action === 'interact' ? 'ui.promptInteract' : 'ui.promptAttack');
      this.promptLabel.textContent = p.label;
    } else {
      this.prompt.style.display = 'none';
    }

    this.objective.style.display = view.solved ? 'none' : 'block';
    this.fade.style.opacity = `${view.fade}`;
  }
}
