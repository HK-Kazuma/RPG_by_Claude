/**
 * 記録（アーカイブ）画面。いつでも開いて、世界観・人物・手記（伏線のヒント）・石碑・図鑑・目録・真実の断片を読み返せる。
 *
 * - 中身は src/data/chapter1_story.ts、状態は StoryProgress（src/core/story.ts）から読むだけ。
 * - 文は FlavorText の条件で書き換わる。書き換わった項目には「新しい」印を付ける（docs/spec.md 9.1 の「！」）。
 * - 伏線ID（F01〜）は画面に出さない。
 */
import './archive.css';
import type { StoryProgress } from '../core/story';
import type { UiTextKey } from '../types/game';
import type { ArchiveCategory, ChapterStoryData } from '../types/story';
import { t } from './text';

type TabId = ArchiveCategory | 'steles' | 'items' | 'bestiary' | 'fragments';

const TABS: readonly TabId[] = ['world', 'people', 'notes', 'steles', 'items', 'bestiary', 'fragments'];
const TAB_LABEL: Readonly<Record<TabId, UiTextKey>> = {
  world: 'ui.archive.world',
  people: 'ui.archive.people',
  notes: 'ui.archive.notes',
  steles: 'ui.archive.steles',
  items: 'ui.archive.items',
  bestiary: 'ui.archive.bestiary',
  fragments: 'ui.archive.fragments',
};

interface Entry {
  readonly key: string;
  readonly title: string;
  readonly locked: boolean;
  /** 文の中身。変わったら「新しい」になる */
  readonly signature: string;
  readonly render: (into: HTMLElement) => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

export class ArchiveScreen {
  private readonly root: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly detailEl: HTMLDivElement;
  private tab: TabId = 'notes';
  private index = 0;
  /** 項目キー → 最後に読んだときの signature */
  private readonly seen = new Map<string, string>();
  private openFlag = false;
  private readonly data: ChapterStoryData;
  private readonly progress: StoryProgress;
  onClose: () => void = () => undefined;

  constructor(container: HTMLElement, data: ChapterStoryData, progress: StoryProgress) {
    this.data = data;
    this.progress = progress;
    this.root = el('div', 'archive', container);
    const book = el('div', 'archive-book', this.root);
    const head = el('div', 'archive-head', book);
    el('div', 'archive-title', head, t('ui.archiveTitle'));
    el('div', 'archive-help', head, t('ui.archiveHelp'));
    const close = el('button', 'archive-close', head, t('ui.archiveClose'));
    close.addEventListener('click', () => this.close());
    this.tabsEl = el('div', 'archive-tabs', book);
    const body = el('div', 'archive-body', book);
    this.listEl = el('div', 'archive-list', body);
    this.detailEl = el('div', 'archive-detail', body);
    // 背景のクリックで閉じる
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  get isOpen(): boolean {
    return this.openFlag;
  }

  open(): void {
    this.openFlag = true;
    this.root.classList.add('show');
    this.render();
  }

  close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.root.classList.remove('show');
    this.onClose();
  }

  /** キー入力（KeyboardEvent.code）。処理したら true */
  handleKey(code: string): boolean {
    switch (code) {
      case 'Escape':
      case 'KeyM':
      case 'Backspace':
        this.close();
        return true;
      case 'ArrowLeft':
      case 'KeyA':
      case 'KeyQ':
        this.moveTab(-1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
      case 'KeyE':
        this.moveTab(1);
        return true;
      case 'ArrowUp':
      case 'KeyW':
        this.moveIndex(-1);
        return true;
      case 'ArrowDown':
      case 'KeyS':
        this.moveIndex(1);
        return true;
      default:
        return true; // 開いている間は他の操作に流さない
    }
  }

  /** まだ読んでいない（または書き換わった）項目の数 */
  unseenCount(): number {
    let n = 0;
    for (const tab of TABS) n += this.entries(tab).filter((e) => this.isNew(e)).length;
    return n;
  }

  /** ゲーム開始時の項目は「新しい」扱いにしない */
  markAllSeen(): void {
    for (const tab of TABS) for (const e of this.entries(tab)) if (!e.locked) this.seen.set(e.key, e.signature);
  }

  private isNew(e: Entry): boolean {
    return !e.locked && this.seen.get(e.key) !== e.signature;
  }

  private moveTab(d: number): void {
    const i = TABS.indexOf(this.tab);
    this.selectTab(TABS[(i + d + TABS.length) % TABS.length]!);
  }

  /** タブを開くと、最初の記録済みの項目を選ぶ */
  private selectTab(tab: TabId): void {
    this.tab = tab;
    this.index = Math.max(0, this.entries(tab).findIndex((e) => !e.locked));
    this.render();
  }

  private moveIndex(d: number): void {
    const n = this.entries(this.tab).length;
    if (n === 0) return;
    this.index = (this.index + d + n) % n;
    this.render();
  }

  private render(): void {
    // タブ
    this.tabsEl.replaceChildren();
    for (const tab of TABS) {
      const node = el('div', 'archive-tab', this.tabsEl, t(TAB_LABEL[tab]));
      node.classList.toggle('selected', tab === this.tab);
      node.classList.toggle('has-new', tab !== this.tab && this.entries(tab).some((e) => this.isNew(e)));
      node.addEventListener('click', () => this.selectTab(tab));
    }

    // 一覧
    const entries = this.entries(this.tab);
    this.index = Math.min(this.index, Math.max(0, entries.length - 1));
    this.listEl.replaceChildren();
    this.detailEl.replaceChildren();
    if (entries.length === 0) {
      el('div', 'archive-empty', this.listEl, t('ui.archiveEmpty'));
      return;
    }
    entries.forEach((e, i) => {
      const node = el('div', 'archive-item', this.listEl, e.locked ? t('ui.locked') : e.title);
      node.classList.toggle('selected', i === this.index);
      node.classList.toggle('locked', e.locked);
      node.classList.toggle('new', i !== this.index && this.isNew(e));
      node.addEventListener('click', () => {
        this.index = i;
        this.render();
      });
      if (i === this.index) node.scrollIntoView({ block: 'nearest' });
    });

    // 詳細（表示したら既読）
    const cur = entries[this.index]!;
    const wrap = el('div', 'archive-detail-wrap', this.detailEl);
    if (cur.locked) {
      el('h3', '', wrap, t('ui.locked'));
      el('div', 'archive-text', wrap, t('ui.notRecorded'));
    } else {
      cur.render(wrap);
      this.seen.set(cur.key, cur.signature);
    }
  }

  /** タブごとの項目一覧 */
  private entries(tab: TabId): Entry[] {
    const p = this.progress;
    const d = this.data;
    switch (tab) {
      case 'world':
      case 'people':
      case 'notes':
        return d.archive
          .filter((a) => a.category === tab && p.evaluate(a.unlock))
          .map((a) => {
            const text = p.resolve(a.text);
            return {
              key: a.id,
              title: a.title,
              locked: false,
              signature: text,
              render: (into) => {
                el('h3', '', into, a.title);
                el('div', 'archive-text', into, text);
              },
            };
          });
      case 'steles':
        return d.steles
          .filter((s) => p.readSteles.has(s.id))
          .map((s) => ({
            key: s.id,
            title: s.name,
            locked: false,
            signature: s.text,
            render: (into) => {
              el('h3', '', into, s.name);
              el('div', 'archive-meta', into, s.location);
              const stone = el('div', 'archive-stele', into, s.text);
              stone.classList.toggle('mirrored', s.mirrored === true);
              if (s.condition) el('div', 'archive-text', into, s.condition);
            },
          }));
      case 'items':
        return d.items.map((item) => {
          const locked = !p.discoveredItems.has(item.id);
          const flavor = p.resolve(item.flavor);
          return {
            key: item.id,
            title: item.name,
            locked,
            signature: flavor,
            render: (into) => {
              el('h3', '', into, item.name);
              el('div', 'archive-meta', into, `${t(`ui.item.${item.category}`)}　${t('ui.itemCount')} ${p.inventory.get(item.id) ?? 0}／${item.maxStack}`);
              el('div', 'archive-text', into, flavor);
            },
          };
        });
      case 'bestiary':
        return d.bestiary.map((b) => {
          const state = p.bestiary.get(b.id);
          const locked = !state?.recorded;
          const desc = p.resolve(b.description);
          return {
            key: b.id,
            title: b.name,
            locked,
            signature: desc + (state?.appendedTexts.join('|') ?? ''),
            render: (into) => {
              // 裏灯中は本当の名が透ける（docs/spec.md 9.2）
              if (b.trueName && p.layer === 'ura') el('div', 'archive-truename', into, b.trueName);
              el('h3', '', into, b.name);
              el('div', 'archive-meta', into, `${t('ui.defeatCount')} ${state?.defeatCount ?? 0}`);
              el('div', 'archive-text', into, desc);
              for (const extra of state?.appendedTexts ?? []) el('div', 'archive-appended', into, extra);
            },
          };
        });
      case 'fragments':
        return d.fragments.map((f) => {
          const locked = !p.fragments.includes(f.id);
          const note = p.resolve(f.note);
          return {
            key: f.id,
            title: f.name,
            locked,
            signature: note,
            render: (into) => {
              el('h3', '', into, f.name);
              el('div', 'archive-meta', into, t('ui.vision'));
              el('div', 'archive-quote', into, `「${f.vision}」`);
              el('div', 'archive-text', into, note);
            },
          };
        });
    }
  }
}
