/**
 * 戦闘シーンの描画。3DS風に低解像度（400×240）で描き、CSS で拡大してドット感を残す。
 * core の BattleView とイベントを受け取り、モデル・エフェクト・カメラに反映するだけでロジックは持たない。
 */
import * as THREE from 'three';
import { BALANCE } from '../data/balance';
import type { ArenaLayout, BattleEvent, BattleView } from '../types/battle';
import type { FieldEvent, FieldLayout, FieldView } from '../types/field';
import { ArenaCh1 } from './arenaCh1';
import { ValleyCh1 } from './valleyCh1';
import { Effects } from './effects';
import { BossModel, PlayerModel } from './models';

export const INTERNAL_WIDTH = 400;
export const INTERNAL_HEIGHT = 240;

export interface ScreenPoint {
  /** 0〜1（左上が 0） */
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

export class BattleScene {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly arena: ArenaCh1;
  private readonly player: PlayerModel;
  private readonly boss: BossModel;
  private readonly effects: Effects;
  private readonly tmp = new THREE.Vector3();
  /** フィールド（谷）の描画。守護者の間とは別のシーンに置き、カメラとレンダラーは共有する */
  private field: { scene: THREE.Scene; valley: ValleyCh1; player: PlayerModel; effects: Effects } | null = null;

  constructor(container: HTMLElement, layout: ArenaLayout) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(INTERNAL_WIDTH, INTERNAL_HEIGHT, false);
    this.canvas = this.renderer.domElement;
    this.canvas.classList.add('game-canvas');
    container.appendChild(this.canvas);

    this.camera = new THREE.PerspectiveCamera(BALANCE.camera.fov, INTERNAL_WIDTH / INTERNAL_HEIGHT, 0.1, 160);
    this.arena = new ArenaCh1(this.scene, layout);
    this.player = new PlayerModel(this.scene);
    this.boss = new BossModel(this.scene);
    this.effects = new Effects(this.scene);
  }

  reset(): void {
    this.effects.clear();
  }

  private applyCamera(cam: BattleView['camera']): void {
    this.camera.position.set(cam.position.x, cam.position.y, cam.position.z);
    this.camera.lookAt(cam.lookAt.x, cam.lookAt.y, cam.lookAt.z);
    if (this.camera.fov !== cam.fov) {
      this.camera.fov = cam.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** フィールドを用意する（初回だけ作る） */
  openField(layout: FieldLayout): void {
    if (this.field) return;
    const scene = new THREE.Scene();
    this.field = { scene, valley: new ValleyCh1(scene, layout), player: new PlayerModel(scene), effects: new Effects(scene) };
  }

  /** フィールドを片付ける（謎解きが終わったら呼ぶ） */
  closeField(): void {
    if (!this.field) return;
    this.field.valley.dispose();
    this.field.player.dispose();
    this.field.effects.dispose();
    this.field = null;
  }

  updateField(view: FieldView, fieldEvents: readonly FieldEvent[], actionEvents: readonly BattleEvent[], dt: number, realTime: number): void {
    const f = this.field;
    if (!f) return;
    for (const ev of actionEvents) this.handleEvent(ev, f.effects);
    for (const ev of fieldEvents) {
      if (ev.type === 'element_changed') f.effects.sparks(ev.position.x, ev.position.y, ev.position.z, false, true);
      else if (ev.type === 'leaf_dropped') f.effects.burst(ev.position.x, 0.3, ev.position.z);
    }
    this.applyCamera(view.camera);
    f.valley.update(view, realTime, dt);
    f.player.update(view.player, realTime);
    f.effects.updateTelegraphs([], realTime);
    f.effects.updateBolts(view.projectiles, realTime);
    f.effects.update(dt);
    this.renderer.render(f.scene, this.camera);
  }

  update(view: BattleView, events: readonly BattleEvent[], dt: number, realTime: number): void {
    for (const ev of events) this.handleEvent(ev, this.effects);
    this.applyCamera(view.camera);

    this.arena.update(realTime, dt);
    this.player.update(view.player, realTime);
    this.boss.update(view.boss, realTime, dt);
    this.effects.updateTelegraphs(view.telegraphs, realTime);
    this.effects.updateBolts(view.projectiles, realTime);
    this.effects.update(view.slowMotion ? dt * BALANCE.dodge.justSlowScale : dt);
    this.renderer.render(this.scene, this.camera);
  }

  private handleEvent(ev: BattleEvent, effects: Effects): void {
    switch (ev.type) {
      case 'swing': {
        const d = BALANCE.playerMotions.actions[ev.action];
        if (d.hitbox?.shape === 'arc') {
          effects.slash(ev.action, ev.position.x, ev.position.y, ev.position.z, ev.facing, d.hitbox.range, d.hitbox.angle, d.startup);
        }
        break;
      }
      case 'damage':
        if (ev.target === 'boss') {
          this.boss.hitFlash();
          effects.sparks(ev.position.x, ev.position.y, ev.position.z, ev.bodyBlock, ev.staggered);
        } else {
          effects.sparks(ev.position.x, ev.position.y, ev.position.z, false, false);
        }
        break;
      case 'projectile_hit':
        effects.burst(ev.position.x, ev.position.y, ev.position.z);
        break;
      case 'heal':
      case 'item_used':
        effects.heal(ev.position.x, ev.position.z);
        break;
      case 'dodge':
        effects.ghost(ev.position.x, ev.position.z, ev.facing);
        break;
      case 'just_dodge':
        effects.justDodge(ev.position.x, ev.position.z);
        break;
      default:
        break;
    }
  }

  /** ワールド座標 → 画面上の位置（HUD のロックオンマーカー・ダメージ表示用） */
  project(p: { x: number; y: number; z: number }): ScreenPoint {
    this.tmp.set(p.x, p.y, p.z).project(this.camera);
    return {
      x: (this.tmp.x + 1) / 2,
      y: (1 - this.tmp.y) / 2,
      visible: this.tmp.z < 1 && Math.abs(this.tmp.x) <= 1.1 && Math.abs(this.tmp.y) <= 1.1,
    };
  }

  dispose(): void {
    this.closeField();
    this.effects.dispose();
    this.player.dispose();
    this.boss.dispose();
    this.arena.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
