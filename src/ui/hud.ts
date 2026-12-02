/**
 * HUD（DOM オーバーレイ）: HP/AP ゲージ、アビリティパレット、ロックオンマーカー、ボスHP、台詞字幕、
 * ダメージ表示、開始・結果画面。状態は core の BattleView / BattleEvent から受け取るだけ。
 */
import './hud.css';
import type { AbilityId } from '../types/game';
import type { BattleEvent, BattleView } from '../types/battle';
import { speakerName, t } from './text';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}
export type Projector = (p: { x: number; y: number; z: number }) => ScreenPoint;

const ABILITY_KEYS: Readonly<Record<AbilityId, string>> = { strike: '1', bolt: '2', heal: '3' };
const ABILITY_GLYPH: Readonly<Record<AbilityId, string>> = { strike: '撃', bolt: '弾', heal: '癒' };
/** 字幕1行の表示時間 */
const LINE_DURATION = 3.2;
const FLOAT_DURATION = 0.9;
/** ゲージの遅れて減る部分の速さ（割合/秒） */
const TRAIL_SPEED = 0.6;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

interface Gauge {
  readonly root: HTMLDivElement;
  readonly fill: HTMLDivElement;
  readonly trail: HTMLDivElement;
  readonly value: HTMLSpanElement;
  trailRatio: number;
}

const makeGauge = (parent: HTMLElement, cls: string, label: string): Gauge => {
  const row = el('div', `gauge-row ${cls}`, parent);
  el('span', 'gauge-label', row, label);
  const root = el('div', 'gauge', row);
  const trail = el('div', 'gauge-trail', root);
  const fill = el('div', 'gauge-fill', root);
  const value = el('span', 'gauge-value', row);
  return { root, fill, trail, value, trailRatio: 1 };
};

const setGauge = (g: Gauge, cur: number, max: number, dt: number, showValue = true): void => {
  const r = Math.max(0, Math.min(1, cur / max));
  g.fill.style.width = `${r * 100}%`;
  g.trailRatio = r > g.trailRatio ? r : Math.max(r, g.trailRatio - TRAIL_SPEED * dt);
  g.trail.style.width = `${g.trailRatio * 100}%`;
  if (showValue) g.value.textContent = `${Math.ceil(cur)}`;
};

interface FloatText {
  readonly node: HTMLDivElement;
  readonly world: { x: number; y: number; z: number };
  life: number;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly hp: Gauge;
  private readonly ap: Gauge;
  private readonly bossPanel: HTMLDivElement;
  private readonly bossHp: Gauge;
  private readonly bossName: HTMLDivElement;
  private readonly slots = new Map<AbilityId, { root: HTMLDivElement; cd: HTMLDivElement }>();
  private readonly marker: HTMLDivElement;
  private readonly subtitle: HTMLDivElement;
  private readonly subtitleSpeaker: HTMLSpanElement;
  private readonly subtitleText: HTMLSpanElement;
  private readonly overlay: HTMLDivElement;
  private readonly vignette: HTMLDivElement;
  private readonly floats: FloatText[] = [];
  private lineQueue: { speaker: string; text: string; cry: boolean }[] = [];
  private lineTimer = 0;
  private apFlash = 0;
  private hurtFlash = 0;
  private justFlash = 0;
  /** null = 次の update で必ず描き直す（リトライ直後に前の結果画面を残さない） */
  private overlayKey: string | null = null;
  private readonly itemSlot: HTMLDivElement;
  private readonly itemCount: HTMLSpanElement;
  /** false のあいだ勝利画面に「もう一度挑む」を出さない（物語の続きがあるとき） */
  private retryOffered = true;

  constructor(container: HTMLElement) {
    this.root = el('div', 'hud', container);

    const playerPanel = el('div', 'panel player-panel', this.root);
    el('div', 'panel-name', playerPanel, t('ui.playerName'));
    this.hp = makeGauge(playerPanel, 'hp', t('ui.hp'));
    this.ap = makeGauge(playerPanel, 'ap', t('ui.ap'));

    this.bossPanel = el('div', 'panel boss-panel', this.root);
    this.bossName = el('div', 'boss-name', this.bossPanel);
    this.bossHp = makeGauge(this.bossPanel, 'boss-hp', '');
    el('div', 'phase-tick', this.bossHp.root);

    const palette = el('div', 'palette', this.root);
    for (const id of ['strike', 'bolt', 'heal'] as const) {
      const slot = el('div', 'slot', palette);
      el('span', 'slot-key', slot, ABILITY_KEYS[id]);
      el('span', 'slot-glyph', slot, ABILITY_GLYPH[id]);
      el('span', 'slot-name', slot);
      el('span', 'slot-cost', slot);
      const cd = el('div', 'slot-cd', slot);
      this.slots.set(id, { root: slot, cd });
    }
    // 白露の雫（アビリティの隣。所持数を出す）
    this.itemSlot = el('div', 'slot item-slot', palette);
    el('span', 'slot-key', this.itemSlot, '4');
    el('span', 'slot-glyph', this.itemSlot, t('ui.itemSlot'));
    el('span', 'slot-name', this.itemSlot, t('ui.itemUsed'));
    this.itemCount = el('span', 'slot-cost', this.itemSlot);

    this.marker = el('div', 'lock-marker', this.root);
    this.subtitle = el('div', 'subtitle', this.root);
    this.subtitleSpeaker = el('span', 'subtitle-speaker', this.subtitle);
    this.subtitleText = el('span', 'subtitle-text', this.subtitle);
    el('div', 'controls', this.root, t('ui.controls'));
    this.vignette = el('div', 'vignette', this.root);
    this.overlay = el('div', 'overlay', this.root);
  }

  /** 会話シーンなどのあいだ HUD ごと隠す */
  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden-all', !visible);
  }

  setRetryOffered(offered: boolean): void {
    if (this.retryOffered === offered) return;
    this.retryOffered = offered;
    this.overlayKey = null;
  }

  /** 字幕の再生がすべて終わったか */
  get subtitlesIdle(): boolean {
    return this.lineTimer <= 0 && this.lineQueue.length === 0;
  }

  reset(): void {
    for (const f of this.floats) f.node.remove();
    this.floats.length = 0;
    this.lineQueue = [];
    this.lineTimer = 0;
    this.subtitle.classList.remove('show');
    this.overlayKey = null;
    this.hp.trailRatio = 1;
    this.bossHp.trailRatio = 1;
  }

  update(view: BattleView, events: readonly BattleEvent[], dt: number, project: Projector, started: boolean): void {
    for (const ev of events) this.handleEvent(ev);
    const p = view.player;
    const b = view.boss;

    // ゲージ
    setGauge(this.hp, p.hp, p.maxHp, dt);
    setGauge(this.ap, p.ap, p.maxAp, dt);
    this.hp.root.classList.toggle('low', p.hp / p.maxHp < 0.3);
    this.apFlash = Math.max(0, this.apFlash - dt);
    this.ap.root.classList.toggle('flash', this.apFlash > 0);

    // ボス
    this.bossName.textContent = `${b.title}　${b.name}`;
    setGauge(this.bossHp, b.hp, b.maxHp, dt, false);
    this.bossPanel.classList.toggle('phase2', b.phase >= 2);
    this.bossPanel.classList.toggle('hidden', b.aiState === 'dead' && b.deadElapsed > 2.5);

    // アビリティパレット
    for (const a of p.abilities) {
      const slot = this.slots.get(a.id);
      if (!slot) continue;
      slot.root.classList.toggle('disabled', p.ap < a.apCost);
      slot.root.classList.toggle('ready', a.usable);
      const name = slot.root.querySelector('.slot-name');
      const cost = slot.root.querySelector('.slot-cost');
      if (name) name.textContent = a.name;
      if (cost) cost.textContent = `${a.apCost}`;
      slot.cd.style.height = `${(a.cooldownRemaining / a.cooldown) * 100}%`;
      slot.root.classList.toggle('casting', p.action === `ability_${a.id}`);
    }

    // 白露の雫
    const item = view.consumable;
    this.itemSlot.style.display = item ? '' : 'none';
    if (item) {
      this.itemCount.textContent = `×${item.count}`;
      this.itemSlot.classList.toggle('disabled', item.count <= 0);
      this.itemSlot.classList.toggle('ready', item.count > 0);
    }

    // ロックオンマーカー（ターゲット頭上の小さな菱形）
    if (view.lockOnTargetId && b.aiState !== 'dead') {
      const s = project({ x: b.position.x, y: b.position.y + b.markerHeight, z: b.position.z });
      this.marker.style.display = s.visible ? 'block' : 'none';
      this.marker.style.left = `${s.x * 100}%`;
      this.marker.style.top = `${Math.max(4, s.y * 100)}%`;
    } else {
      this.marker.style.display = 'none';
    }

    this.updateFloats(dt, project);
    this.updateSubtitle(dt);

    // 画面効果
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.justFlash = Math.max(0, this.justFlash - dt);
    this.vignette.className = 'vignette';
    if (this.justFlash > 0 || view.slowMotion) this.vignette.classList.add('just');
    else if (this.hurtFlash > 0) this.vignette.classList.add('hurt');

    this.updateOverlay(view, started);
  }

  private handleEvent(ev: BattleEvent): void {
    switch (ev.type) {
      case 'damage':
        this.spawnFloat(`${ev.amount}`, ev.position, ev.target === 'player' ? 'dmg-player' : ev.bodyBlock ? 'dmg-block' : ev.staggered ? 'dmg-big' : 'dmg');
        if (ev.target === 'player') this.hurtFlash = 0.25;
        break;
      case 'ap_insufficient':
        this.apFlash = 0.5;
        this.spawnFloat(t('ui.apShort'), null, 'notice warn');
        break;
      case 'just_dodge':
        this.justFlash = 0.35;
        this.spawnFloat(t('ui.justDodge'), null, 'notice just');
        break;
      case 'heal':
        this.spawnFloat(`+${ev.amount}`, { x: ev.position.x, y: ev.position.y + 1.8, z: ev.position.z }, 'heal');
        break;
      case 'item_used':
        this.spawnFloat(`+${ev.amount}`, { x: ev.position.x, y: ev.position.y + 1.8, z: ev.position.z }, 'heal');
        this.spawnFloat(ev.name, null, 'notice');
        break;
      case 'item_none':
        this.spawnFloat(t('ui.itemNone'), null, 'notice warn');
        break;
      case 'heal_interrupted':
        this.spawnFloat(t('ui.healInterrupted'), null, 'notice warn');
        break;
      case 'line':
        this.lineQueue.push({ speaker: speakerName(ev.speaker), text: ev.text, cry: ev.display === 'cry' });
        break;
      default:
        break;
    }
  }

  /** world = null なら画面中央に出す通知 */
  private spawnFloat(text: string, world: { x: number; y: number; z: number } | null, cls: string): void {
    const node = el('div', `float ${cls}`, this.root, text);
    if (!world) {
      node.style.left = '50%';
      node.style.top = '36%';
    }
    this.floats.push({ node, world: world ? { ...world } : { x: NaN, y: NaN, z: NaN }, life: FLOAT_DURATION });
  }

  private updateFloats(dt: number, project: Projector): void {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]!;
      f.life -= dt;
      if (f.life <= 0) {
        f.node.remove();
        this.floats.splice(i, 1);
        continue;
      }
      const p = 1 - f.life / FLOAT_DURATION;
      if (!Number.isNaN(f.world.x)) {
        const s = project(f.world);
        f.node.style.display = s.visible ? 'block' : 'none';
        f.node.style.left = `${s.x * 100}%`;
        f.node.style.top = `${s.y * 100 - p * 6}%`;
      }
      f.node.style.opacity = `${p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3}`;
    }
  }

  private updateSubtitle(dt: number): void {
    if (this.lineTimer > 0) {
      this.lineTimer -= dt;
      if (this.lineTimer <= 0) this.subtitle.classList.remove('show');
      return;
    }
    const next = this.lineQueue.shift();
    if (!next) return;
    this.subtitleSpeaker.textContent = next.cry ? `${next.speaker}（${t('ui.cry')}）` : next.speaker;
    this.subtitleText.textContent = next.text;
    this.subtitle.classList.toggle('cry', next.cry);
    this.subtitle.classList.add('show');
    this.lineTimer = LINE_DURATION;
  }

  private updateOverlay(view: BattleView, started: boolean): void {
    let key = '';
    if (view.result === 'victory') key = 'victory';
    else if (view.result === 'gameover') key = 'gameover';
    else if (!started) key = 'start';
    if (key === this.overlayKey) return;
    this.overlayKey = key;
    this.overlay.replaceChildren();
    this.overlay.className = `overlay ${key}`;
    if (key === 'start') {
      el('div', 'overlay-title', this.overlay, t('ui.clickToStart'));
      el('div', 'overlay-sub', this.overlay, t('ui.clickToStartSub'));
    } else if (key === 'victory') {
      el('div', 'overlay-title', this.overlay, t('ui.enemyDefeated'));
      el('div', 'overlay-sub', this.overlay, t('ui.fragmentObtained'));
      el('div', 'overlay-vision', this.overlay, `「${view.boss.rewardVision}」`);
      if (this.retryOffered) el('div', 'overlay-hint', this.overlay, `${t('ui.retryAgain')}（${t('ui.retryHint')}）`);
    } else if (key === 'gameover') {
      el('div', 'overlay-title', this.overlay, t('ui.gameOver'));
      el('div', 'overlay-hint', this.overlay, `${t('ui.retry')}（${t('ui.retryHint')}）`);
    }
  }
}
