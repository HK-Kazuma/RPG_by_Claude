/**
 * 三人称カメラ（docs/spec.md 3.1 通常 / 3.2 ロックオン）。
 * 描画はしない。毎ステップ CameraPose を計算し、scene 側がそれを Three.js のカメラに当てる。
 */
import { BALANCE, CAMERA_EXTRA } from '../data/balance';
import type { ArenaLayout, CameraPose } from '../types/battle';
import type { CameraMode } from '../types/game';
import type { StickVector } from './input';
import { DEG, clamp, damp, segmentCircleT, turnToward, vec3, wrapAngle, yawTo, type MutableVec3 } from './math';

/** ロックオン中のピッチ（見下ろし角） */
const LOCK_ON_PITCH = 12;
/** ロックオン中の距離が最大になるプレイヤー〜ターゲット間の距離 */
const LOCK_ON_FAR = 14;
/** これより近いと、密着用に引く */
const LOCK_ON_NEAR = 8;
/** 密着時に最大距離のどれだけまで引くか */
const LOCK_ON_NEAR_PULL = 1.0;
/** ターゲットの注視点の高さ */
const TARGET_FOCUS_HEIGHT = 2.2;
const MIN_CAMERA_Y = 0.4;

export interface CameraInput {
  readonly mouse: StickVector;
  readonly stick: StickVector;
}

export class CameraController {
  mode: CameraMode = 'follow';
  /** カメラの向き（facing と同じ規約。0 で +Z を見る） */
  yaw: number;
  /** 度。+ で見下ろし */
  pitch = 15;
  private readonly pos: MutableVec3 = vec3();
  private readonly look: MutableVec3 = vec3();
  private idleTime = 0;
  private shakeTimer = 0;
  private sideSign = 1;
  private initialized = false;

  constructor(initialYaw: number) {
    this.yaw = initialYaw;
  }

  shake(): void {
    this.shakeTimer = CAMERA_EXTRA.shakeDuration;
  }

  update(
    dt: number,
    input: CameraInput,
    player: { x: number; y: number; z: number; facing: number; moving: boolean },
    target: { x: number; y: number; z: number } | null,
    arena: ArenaLayout,
  ): void {
    const cam = BALANCE.camera;
    const focus = vec3(player.x, player.y + cam.heightOffset, player.z);
    let desiredLook: MutableVec3;
    let dist = cam.distance;

    if (target) {
      this.mode = 'lock_on';
      // プレイヤーの斜め後ろ（ターゲットの反対側）へ回り込み、中点を注視する
      const toTarget = yawTo(player, target);
      const rel = wrapAngle(this.yaw - toTarget);
      if (Math.abs(rel) > 2 * DEG) this.sideSign = Math.sign(rel);
      const wantYaw = toTarget + this.sideSign * CAMERA_EXTRA.lockOnSideAngle * DEG;
      this.yaw = turnToward(this.yaw, wantYaw, Math.abs(wrapAngle(wantYaw - this.yaw)) * (1 - Math.exp(-6 * dt)));
      this.pitch = damp(this.pitch, LOCK_ON_PITCH, 6, dt);
      const pd = Math.hypot(target.x - player.x, target.z - player.z);
      // 遠いほど引く（spec 3.2）。大きな相手に密着したときも全身が入るように少し引く
      const far = clamp(pd / LOCK_ON_FAR, 0, 1);
      const near = 1 - clamp(pd / LOCK_ON_NEAR, 0, 1);
      dist = cam.distance + (CAMERA_EXTRA.lockOnMaxDistance - cam.distance) * Math.max(far, near * LOCK_ON_NEAR_PULL);
      desiredLook = vec3((focus.x + target.x) / 2, (focus.y + target.y + TARGET_FOCUS_HEIGHT) / 2, (focus.z + target.z) / 2);
      this.idleTime = 0;
    } else {
      this.mode = 'follow';
      const lookX = -input.mouse.x * CAMERA_EXTRA.mouseSensitivity - input.stick.x * cam.yawSpeed * dt;
      const lookY = input.mouse.y * CAMERA_EXTRA.mouseSensitivity + input.stick.y * cam.pitchSpeed * dt;
      if (lookX !== 0 || lookY !== 0) this.idleTime = 0;
      else this.idleTime += dt;
      this.yaw = wrapAngle(this.yaw + lookX * DEG);
      this.pitch = clamp(this.pitch + lookY, cam.pitchMin, cam.pitchMax);
      // 一定時間カメラ操作がなく、移動中なら背後へ回り込む（spec 3.1）
      if (this.idleTime > cam.autoRecenterDelay && player.moving) {
        this.yaw = turnToward(this.yaw, player.facing, CAMERA_EXTRA.recenterSpeed * DEG * dt);
      }
      desiredLook = focus;
    }

    // 理想位置: プレイヤーの頭から yaw の逆方向へ dist
    const p = this.pitch * DEG;
    const dirX = -Math.sin(this.yaw) * Math.cos(p);
    const dirZ = -Math.cos(this.yaw) * Math.cos(p);
    const dirY = Math.sin(p);
    dist = this.collide(focus, dirX, dirY, dirZ, dist, arena);
    const want = vec3(focus.x + dirX * dist, Math.max(MIN_CAMERA_Y, focus.y + dirY * dist), focus.z + dirZ * dist);

    if (!this.initialized) {
      Object.assign(this.pos, want);
      Object.assign(this.look, desiredLook);
      this.initialized = true;
    } else {
      const k = cam.followDamping;
      this.pos.x = damp(this.pos.x, want.x, k, dt);
      this.pos.y = damp(this.pos.y, want.y, k, dt);
      this.pos.z = damp(this.pos.z, want.z, k, dt);
      this.look.x = damp(this.look.x, desiredLook.x, k, dt);
      this.look.y = damp(this.look.y, desiredLook.y, k, dt);
      this.look.z = damp(this.look.z, desiredLook.z, k, dt);
    }
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
  }

  /** 壁めり込み防止: 注視点からカメラ方向へ障害物を調べ、当たったら 0.2m 手前へ（spec 3.1） */
  private collide(focus: MutableVec3, dx: number, dy: number, dz: number, dist: number, arena: ArenaLayout): number {
    const ex = focus.x + dx * dist;
    const ez = focus.z + dz * dist;
    let best = dist;
    for (const o of arena.obstacles) {
      const t = segmentCircleT(focus.x, focus.z, ex, ez, o.x, o.z, o.radius);
      if (t === null) continue;
      const y = focus.y + dy * dist * t;
      if (y > o.height) continue;
      best = Math.min(best, dist * t - CAMERA_EXTRA.collisionMargin);
    }
    return Math.max(BALANCE.camera.minDistance, best);
  }

  pose(): CameraPose {
    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      const a = CAMERA_EXTRA.shakeAmplitude * (this.shakeTimer / CAMERA_EXTRA.shakeDuration);
      sx = (Math.random() * 2 - 1) * a;
      sy = (Math.random() * 2 - 1) * a;
    }
    return {
      position: { x: this.pos.x + sx, y: this.pos.y + sy, z: this.pos.z },
      lookAt: { ...this.look },
      fov: BALANCE.camera.fov,
    };
  }

  /** 移動入力の基準になる向き（実際に見ている方向） */
  get viewYaw(): number {
    return yawTo(this.pos, this.look);
  }
}
