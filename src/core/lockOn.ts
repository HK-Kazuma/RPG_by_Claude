/**
 * ターゲットロックオン（docs/spec.md 6.2）。
 */
import { BALANCE, MOVEMENT } from '../data/balance';
import type { ArenaLayout } from '../types/battle';
import { DEG, distXZ, isLineBlocked, wrapAngle, yawTo } from './math';

export interface LockCandidate {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly alive: boolean;
}

/** 視線判定に使う目の高さ */
const EYE_HEIGHT = 1.4;

export class LockOnSystem {
  targetId: string | null = null;
  private blockedTime = 0;
  private lastSwitch = -Infinity;
  private retargetTimer: number | null = null;

  /** 候補を選ぶ: スコア = 距離/20 + 角度/60 の最小（spec 6.2） */
  pick(
    from: { x: number; z: number }, cameraYaw: number, candidates: readonly LockCandidate[], arena: ArenaLayout,
    exclude: string | null = null,
  ): string | null {
    const { acquireRange, acquireAngle } = BALANCE.lockOn;
    let best: string | null = null;
    let bestScore = Infinity;
    for (const c of candidates) {
      if (!c.alive || c.id === exclude) continue;
      const d = distXZ(from, c.position);
      if (d > acquireRange) continue;
      const ang = Math.abs(wrapAngle(yawTo(from, c.position) - cameraYaw)) / DEG;
      if (ang > acquireAngle) continue;
      if (isLineBlocked(from, c.position, arena, EYE_HEIGHT)) continue;
      const score = d / acquireRange + ang / acquireAngle;
      if (score < bestScore) {
        bestScore = score;
        best = c.id;
      }
    }
    return best;
  }

  toggle(from: { x: number; z: number }, cameraYaw: number, candidates: readonly LockCandidate[], arena: ArenaLayout): void {
    this.targetId = this.targetId ? null : this.pick(from, cameraYaw, candidates, arena);
    this.blockedTime = 0;
    this.retargetTimer = null;
  }

  /** 左右の切り替え: 現在の対象から見て入力方向で最も近い候補へ */
  switchTarget(
    dir: -1 | 1, time: number, from: { x: number; z: number }, candidates: readonly LockCandidate[],
  ): void {
    if (!this.targetId || time - this.lastSwitch < BALANCE.lockOn.switchInterval) return;
    const current = candidates.find((c) => c.id === this.targetId);
    if (!current) return;
    this.lastSwitch = time;
    const baseYaw = yawTo(from, current.position);
    let best: string | null = null;
    let bestAng = Infinity;
    for (const c of candidates) {
      if (!c.alive || c.id === current.id) continue;
      if (distXZ(from, c.position) > BALANCE.lockOn.acquireRange) continue;
      // 右 = yaw が減る方向（facing の規約）
      const rel = -wrapAngle(yawTo(from, c.position) - baseYaw);
      if (Math.sign(rel) !== dir) continue;
      if (Math.abs(rel) < bestAng) {
        bestAng = Math.abs(rel);
        best = c.id;
      }
    }
    if (best) this.targetId = best;
  }

  /** 毎ステップの維持判定（距離・視線・撃破） */
  update(
    dt: number, from: { x: number; z: number }, cameraYaw: number, candidates: readonly LockCandidate[], arena: ArenaLayout,
  ): void {
    if (this.retargetTimer !== null) {
      this.retargetTimer -= dt;
      if (this.retargetTimer <= 0) {
        this.retargetTimer = null;
        this.targetId = this.pick(from, cameraYaw, candidates, arena);
      }
      return;
    }
    if (!this.targetId) return;
    const t = candidates.find((c) => c.id === this.targetId);
    if (!t) {
      this.targetId = null;
      return;
    }
    if (!t.alive) {
      // 撃破: 0.3秒後に次の候補へ（spec 6.2）
      this.retargetTimer = MOVEMENT.retargetDelay;
      return;
    }
    if (distXZ(from, t.position) > BALANCE.lockOn.breakRange) {
      this.targetId = null;
      return;
    }
    this.blockedTime = isLineBlocked(from, t.position, arena, EYE_HEIGHT) ? this.blockedTime + dt : 0;
    if (this.blockedTime > BALANCE.lockOn.lostSightTimeout) this.targetId = null;
  }
}
