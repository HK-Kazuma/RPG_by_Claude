/**
 * 物語 UI: 会話ウィンドウ（文字送り・話者名・選択肢）、石碑調査モーダル、真実の断片の映像、
 * タイトル・章の終わりの画面、入手通知、記録画面の呼び出し。
 *
 * StoryPresenter（src/core/story.ts）を実装する。何を見せるかは StoryDirector が決め、ここは見せ方だけを持つ。
 * 入力: Enter / Space / J / Z / クリック = 送る・決定、↑↓ / W S = 選択、M = 記録画面、ゲームパッド A・B・十字・Select。
 */
import './story.css';
import type { StoryPresenter, StoryProgress } from '../core/story';
import type { ChapterStoryData, DialogueChoice, DialogueLine, DialogueScene, DialogueStyle, SteleRecord } from '../types/story';
import { ArchiveScreen } from './archive';
import { speakerName, t } from './text';

/** 文字送りの速さ（文字/秒） */
const CHARS_PER_SECOND = 42;
const VISION_CHARS_PER_SECOND = 16;
/** 句読点のあとに置く間（秒） */
const PUNCTUATION_PAUSE = 0.12;
/** 石碑の文字が彫り出される間隔（秒/文字） */
const STELE_CHAR_INTERVAL = 0.035;
/** 場所の見出しを出しておく秒数 */
const LOCATION_SHOW_SECONDS = 2.6;
/** 章の終わりの画面で、決定を受け付けるまでの秒数 */
const CHAPTER_END_INPUT_DELAY = 1.2;
const TOAST_SECONDS = 3;
/** 「記録に新しい頁が加わった」を続けて出さない間隔（秒） */
const RECORD_TOAST_COOLDOWN = 12;
const PUNCTUATION = new Set(['。', '、', '…', '！', '？', '—']);

const CONFIRM_KEYS = new Set(['Enter', 'NumpadEnter', 'Space', 'KeyJ', 'KeyZ']);
const UP_KEYS = new Set(['ArrowUp', 'KeyW']);
const DOWN_KEYS = new Set(['ArrowDown', 'KeyS']);

/** 標準マッピングのゲームパッド → キーコード */
const PAD_TO_KEY: readonly (readonly [number, string])[] = [
  [0, 'Enter'], // A
  [1, 'Escape'], // B
  [8, 'KeyM'], // Select / Back
  [12, 'ArrowUp'],
  [13, 'ArrowDown'],
  [14, 'ArrowLeft'],
  [15, 'ArrowRight'],
];

/** 章の終わりの選択肢: 記録を読み返す／もう一度守護者に挑む／はじめから遊ぶ */
const CHAPTER_END_OPTIONS = 3;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

type Modal =
  | { kind: 'none' }
  | { kind: 'title'; resolve: () => void }
  | { kind: 'line'; resolve: () => void }
  | { kind: 'choice'; choices: readonly DialogueChoice[]; selected: number; resolve: (i: number) => void }
  | { kind: 'stele'; revealAt: number; resolve: () => void }
  | { kind: 'chapterEnd'; selected: number; readyAt: number; resolve: () => void };

export class StoryUi implements StoryPresenter {
  private readonly root: HTMLDivElement;
  private readonly backdrop: HTMLDivElement;
  private readonly visionLayer: HTMLDivElement;
  private readonly visionText: HTMLDivElement;
  private readonly location: HTMLDivElement;
  private readonly dialogue: HTMLDivElement;
  private readonly nameEl: HTMLDivElement;
  private readonly textEl: HTMLDivElement;
  private readonly choicesEl: HTMLDivElement;
  private readonly steleModal: HTMLDivElement;
  private readonly titleScreen: HTMLDivElement;
  private readonly endScreen: HTMLDivElement;
  private readonly toasts: HTMLDivElement;
  private readonly archiveButton: HTMLButtonElement;
  readonly archive: ArchiveScreen;

  private modal: Modal = { kind: 'none' };
  private sceneOpen = false;
  /** 文字送り中の行 */
  private typing: { full: string; shown: number; wait: number; cps: number; target: HTMLElement } | null = null;
  private locationTimer = 0;
  private time = 0;
  private padPrev: boolean[] = [];
  private lastRevision = -1;
  private lastUnseen = 0;
  private archiveEnabled = false;
  private lastRecordToast = -Infinity;
  private readonly progress: StoryProgress;

  constructor(container: HTMLElement, data: ChapterStoryData, progress: StoryProgress) {
    this.progress = progress;
    this.root = el('div', 'story', container);
    this.backdrop = el('div', 'story-backdrop', this.root);
    this.visionLayer = el('div', 'story-vision', this.root);
    this.visionText = el('div', 'vision-text', this.visionLayer);
    this.location = el('div', 'story-location', this.root);

    this.dialogue = el('div', 'dialogue', this.root);
    this.nameEl = el('div', 'dialogue-name', this.dialogue);
    this.textEl = el('div', 'dialogue-text', this.dialogue);
    el('div', 'dialogue-next', this.dialogue, '▼');
    this.dialogue.addEventListener('click', () => this.confirm());
    this.visionLayer.addEventListener('click', () => this.confirm());
    this.choicesEl = el('div', 'dialogue-choices', this.root);

    this.steleModal = el('div', 'stele-modal', this.root);
    this.titleScreen = el('div', 'story-screen title', this.root);
    this.titleScreen.addEventListener('click', () => this.confirm());
    this.endScreen = el('div', 'story-screen chapter-end', this.root);
    this.toasts = el('div', 'story-toasts', this.root);

    this.archiveButton = el('button', 'story-button archive-button', this.root, `${t('ui.archiveButton')} [M]`);
    this.archiveButton.addEventListener('click', () => this.toggleArchive());
    this.archive = new ArchiveScreen(this.root, data, progress);
    this.archive.onClose = () => this.refreshArchiveBadge();

    // 物語 UI が操作を受け取っている間は、戦闘の入力（core/input.ts）にキーを流さない
    window.addEventListener('keydown', (e) => {
      if (this.handleKey(e.code, e.repeat)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, { capture: true });
  }

  /** 会話・モーダル・記録画面のどれかが開いていて、戦闘を止めるべきか */
  get blocking(): boolean {
    return this.sceneOpen || this.modal.kind !== 'none' || this.archive.isOpen;
  }

  // ==========================================================================
  // StoryPresenter
  // ==========================================================================

  showTitle(chapterLabel: string, chapterTitle: string): Promise<void> {
    this.titleScreen.replaceChildren();
    el('div', 'title-name', this.titleScreen, t('ui.titleName'));
    el('div', 'title-chapter', this.titleScreen, `${chapterLabel}　${chapterTitle}`);
    el('div', 'title-start', this.titleScreen, t('ui.titleStart'));
    el('div', 'title-note', this.titleScreen, t('ui.titleNote'));
    this.titleScreen.classList.add('show', 'active');
    return new Promise((resolve) => {
      this.modal = {
        kind: 'title',
        resolve: () => {
          this.titleScreen.classList.remove('show', 'active');
          this.archiveEnabled = true;
          this.archive.markAllSeen();
          this.lastUnseen = 0;
          this.archiveButton.classList.add('show');
          resolve();
        },
      };
    });
  }

  openScene(scene: Pick<DialogueScene, 'location' | 'backdrop'>): void {
    this.sceneOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.backdrop.className = `story-backdrop ${scene.backdrop} show`;
    this.location.textContent = scene.location;
    this.location.classList.add('show');
    this.locationTimer = LOCATION_SHOW_SECONDS;
  }

  closeScene(): Promise<void> {
    this.sceneOpen = false;
    this.dialogue.classList.remove('show', 'active', 'done');
    this.backdrop.classList.remove('show');
    this.visionLayer.classList.remove('show', 'active');
    this.location.classList.remove('show');
    return Promise.resolve();
  }

  showLine(line: DialogueLine): Promise<void> {
    const style: DialogueStyle = line.style ?? (line.speaker === 'narration' ? 'narration' : 'speech');
    if (style === 'vision') {
      this.dialogue.classList.remove('show', 'active');
      this.visionLayer.classList.add('show', 'active');
      this.startTyping(line.text, this.visionText, VISION_CHARS_PER_SECOND);
    } else {
      this.visionLayer.classList.remove('show', 'active');
      this.dialogue.className = `dialogue show active ${style}`;
      const name = line.speaker === 'narration' ? '' : speakerName(line.speaker);
      this.nameEl.textContent = style === 'cry' ? `${name}（${t('ui.cry')}）` : name;
      this.startTyping(line.text, this.textEl, CHARS_PER_SECOND);
    }
    return new Promise((resolve) => {
      this.modal = { kind: 'line', resolve };
    });
  }

  choose(choices: readonly DialogueChoice[], prompt?: string): Promise<number> {
    this.choicesEl.replaceChildren();
    if (prompt) el('div', 'choice-prompt', this.choicesEl, prompt);
    choices.forEach((c, i) => {
      const node = el('div', 'choice', this.choicesEl, c.text);
      node.addEventListener('mouseenter', () => this.selectChoice(i));
      node.addEventListener('click', () => {
        this.selectChoice(i);
        this.confirm();
      });
    });
    this.choicesEl.classList.add('show', 'active');
    // 直前の行は残したまま（▼ は消す）
    this.dialogue.classList.remove('done');
    return new Promise((resolve) => {
      this.modal = { kind: 'choice', choices, selected: 0, resolve };
      this.selectChoice(0);
    });
  }

  showStele(stele: SteleRecord): Promise<void> {
    this.dialogue.classList.remove('show', 'active');
    this.steleModal.replaceChildren();
    const stone = el('div', 'stele-stone', this.steleModal);
    el('div', 'stele-name', stone, stele.name);
    el('div', 'stele-location', stone, stele.location);
    const text = el('div', 'stele-text', stone);
    text.classList.toggle('mirrored', stele.mirrored === true);
    // 1文字ずつ彫り出す
    let i = 0;
    for (const ch of stele.text) {
      if (ch === '\n') {
        text.appendChild(document.createElement('br'));
        continue;
      }
      const span = el('span', 'ch', text, ch);
      span.style.animationDelay = `${(i++ * STELE_CHAR_INTERVAL).toFixed(3)}s`;
    }
    if (stele.condition) el('div', 'stele-condition', stone, stele.condition);
    const buttons = el('div', 'stele-buttons', stone);
    if (stele.readableVia === 'lake_reflection') {
      const flip = el('button', 'story-button', buttons, t('ui.steleReflect'));
      flip.addEventListener('click', () => text.classList.toggle('mirrored'));
    }
    const close = el('button', 'story-button selected', buttons, t('ui.steleClose'));
    close.addEventListener('click', () => this.confirm());
    this.steleModal.classList.add('show', 'active');
    const revealAt = this.time + i * STELE_CHAR_INTERVAL + 0.4;
    return new Promise((resolve) => {
      this.modal = {
        kind: 'stele',
        revealAt,
        resolve: () => {
          this.steleModal.classList.remove('show', 'active');
          resolve();
        },
      };
    });
  }

  notify(text: string, kind: 'item' | 'record'): void {
    const node = el('div', `story-toast ${kind}`, this.toasts, text);
    window.setTimeout(() => node.remove(), TOAST_SECONDS * 1000);
  }

  showChapterEnd(title: string, sub: string): Promise<void> {
    if (document.pointerLockElement) document.exitPointerLock();
    this.endScreen.replaceChildren();
    el('div', 'chapter-end-title', this.endScreen, title);
    el('div', 'chapter-end-sub', this.endScreen, sub);
    const buttons = el('div', 'chapter-end-buttons', this.endScreen);
    const archive = el('button', 'story-button', buttons, t('ui.chapterEndArchive'));
    const retry = el('button', 'story-button', buttons, t('ui.chapterEndRetry'));
    const restart = el('button', 'story-button', buttons, t('ui.chapterEndRestart'));
    archive.addEventListener('click', () => this.archive.open());
    retry.addEventListener('click', () => {
      if (this.modal.kind === 'chapterEnd') {
        this.modal.selected = 1;
        this.confirm();
      }
    });
    restart.addEventListener('click', () => {
      if (this.modal.kind === 'chapterEnd') {
        this.modal.selected = 2;
        this.confirm();
      }
    });
    this.endScreen.classList.add('show', 'active');
    return new Promise((resolve) => {
      this.modal = {
        kind: 'chapterEnd',
        selected: 1,
        readyAt: this.time + CHAPTER_END_INPUT_DELAY,
        resolve: () => {
          this.endScreen.classList.remove('show', 'active');
          resolve();
        },
      };
      this.renderEndSelection();
    });
  }

  // ==========================================================================
  // 毎フレーム
  // ==========================================================================

  update(dt: number): void {
    this.time += dt;
    this.pollGamepad();

    if (this.locationTimer > 0) {
      this.locationTimer -= dt;
      if (this.locationTimer <= 0) this.location.classList.remove('show');
    }

    // 文字送り
    const ty = this.typing;
    if (ty) {
      ty.wait -= dt;
      while (ty.wait <= 0 && ty.shown < ty.full.length) {
        const ch = ty.full[ty.shown]!;
        ty.shown++;
        ty.wait += 1 / ty.cps + (PUNCTUATION.has(ch) ? PUNCTUATION_PAUSE : 0);
      }
      ty.target.textContent = ty.full.slice(0, ty.shown);
      if (ty.shown >= ty.full.length) this.finishTyping();
    }

    if (this.modal.kind === 'stele' && this.time >= this.modal.revealAt) {
      this.steleModal.querySelector('.stele-text')?.classList.add('revealed');
    }

    // 記録が増えたら知らせる
    if (this.archiveEnabled && this.progress.revision !== this.lastRevision) {
      this.lastRevision = this.progress.revision;
      this.refreshArchiveBadge();
    }
  }

  private refreshArchiveBadge(): void {
    const unseen = this.archive.unseenCount();
    if (unseen > this.lastUnseen && !this.archive.isOpen && this.time - this.lastRecordToast >= RECORD_TOAST_COOLDOWN) {
      this.notify(t('ui.newRecord'), 'record');
      this.lastRecordToast = this.time;
    }
    this.lastUnseen = unseen;
    this.archiveButton.classList.toggle('has-new', unseen > 0);
  }

  // ==========================================================================
  // 入力
  // ==========================================================================

  private pollGamepad(): void {
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === 'standard') ?? null;
    if (!pad) return;
    const now = pad.buttons.map((b) => b.pressed);
    for (const [index, code] of PAD_TO_KEY) {
      if (now[index] && !this.padPrev[index]) this.handleKey(code, false);
    }
    this.padPrev = now;
  }

  /** 処理したら true（戦闘の入力には流さない） */
  private handleKey(code: string, repeat: boolean): boolean {
    if (this.archive.isOpen) return this.archive.handleKey(code);
    if (code === 'KeyM' && this.archiveEnabled) {
      if (!repeat) this.toggleArchive();
      return true;
    }
    const m = this.modal;
    if (m.kind === 'none') return this.sceneOpen;
    if (repeat && m.kind !== 'choice') return true;
    if (CONFIRM_KEYS.has(code)) {
      this.confirm();
      return true;
    }
    if (m.kind === 'choice') {
      if (UP_KEYS.has(code)) this.selectChoice((m.selected - 1 + m.choices.length) % m.choices.length);
      if (DOWN_KEYS.has(code)) this.selectChoice((m.selected + 1) % m.choices.length);
    }
    if (m.kind === 'chapterEnd' && (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD')) {
      const dir = code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1;
      m.selected = (m.selected + dir + CHAPTER_END_OPTIONS) % CHAPTER_END_OPTIONS;
      this.renderEndSelection();
    }
    return true;
  }

  private toggleArchive(): void {
    if (!this.archiveEnabled) return;
    if (this.archive.isOpen) {
      this.archive.close();
    } else {
      if (document.pointerLockElement) document.exitPointerLock();
      this.archive.open();
    }
  }

  /** 決定・送る */
  private confirm(): void {
    if (this.archive.isOpen) return;
    const m = this.modal;
    switch (m.kind) {
      case 'title':
        this.modal = { kind: 'none' };
        m.resolve();
        break;
      case 'line':
        if (this.typing) {
          this.finishTyping();
          return;
        }
        this.modal = { kind: 'none' };
        m.resolve();
        break;
      case 'choice':
        this.choicesEl.classList.remove('show', 'active');
        this.modal = { kind: 'none' };
        m.resolve(m.selected);
        break;
      case 'stele': {
        const text = this.steleModal.querySelector('.stele-text');
        if (text && !text.classList.contains('revealed')) {
          text.classList.add('revealed');
          m.revealAt = this.time;
          return;
        }
        this.modal = { kind: 'none' };
        m.resolve();
        break;
      }
      case 'chapterEnd':
        // 会話を送った勢いの連打で、章の終わりを読み飛ばさない
        if (this.time < m.readyAt) return;
        if (m.selected === 0) {
          this.archive.open();
          return;
        }
        if (m.selected === 2) {
          // 物語の状態はセーブしていないので、読み込み直してタイトルから
          window.location.reload();
          return;
        }
        this.modal = { kind: 'none' };
        m.resolve();
        break;
      case 'none':
        break;
    }
  }

  private selectChoice(i: number): void {
    if (this.modal.kind !== 'choice') return;
    this.modal.selected = i;
    this.choicesEl.querySelectorAll('.choice').forEach((node, j) => node.classList.toggle('selected', j === i));
  }

  private renderEndSelection(): void {
    if (this.modal.kind !== 'chapterEnd') return;
    const sel = this.modal.selected;
    this.endScreen.querySelectorAll('.story-button').forEach((node, j) => node.classList.toggle('selected', j === sel));
  }

  private startTyping(text: string, target: HTMLElement, cps: number): void {
    this.typing = { full: text, shown: 0, wait: 0, cps, target };
    target.textContent = '';
    this.dialogue.classList.remove('done');
  }

  private finishTyping(): void {
    if (!this.typing) return;
    this.typing.target.textContent = this.typing.full;
    this.typing = null;
    this.dialogue.classList.add('done');
  }
}
