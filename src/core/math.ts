/** XZ 平面の計算ヘルパー（core / entities 共通） */
import type { ArenaLayout, CylinderObstacle } from '../types/battle';

export const DEG = Math.PI / 180;

export interface MutableVec3 {
  x: number;
  y: number;
  z: number;
}

export const vec3 = (x = 0, y = 0, z = 0): MutableVec3 => ({ x, y, z });

export const distXZ = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
  Math.hypot(b.x - a.x, b.z - a.z);

/** a から b を向く Y 軸回転（facing = 0 で +Z を向く） */
export const yawTo = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
  Math.atan2(b.x - a.x, b.z - a.z);

/** 角度を -PI〜PI に正規化 */
export const wrapAngle = (a: number): number => {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
};

/** current から target へ最大 maxStep だけ回す */
export const turnToward = (current: number, target: number, maxStep: number): number => {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return wrapAngle(current + Math.sign(diff) * maxStep);
};

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** 指数減衰による追従（spec 3.1） */
export const damp = (current: number, target: number, k: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-k * dt));

/** 円（XZ）をアリーナの床と障害物から押し出す */
export const resolveArenaCollision = (pos: MutableVec3, radius: number, arena: ArenaLayout): void => {
  for (const o of arena.obstacles) pushOutOfCylinder(pos, radius, o);
  const r = Math.hypot(pos.x, pos.z);
  const limit = arena.floorRadius - radius;
  if (r > limit) {
    pos.x *= limit / r;
    pos.z *= limit / r;
  }
};

export const pushOutOfCylinder = (pos: MutableVec3, radius: number, o: CylinderObstacle): void => {
  const dx = pos.x - o.x;
  const dz = pos.z - o.z;
  const d = Math.hypot(dx, dz);
  const min = radius + o.radius;
  if (d < min && d > 1e-6) {
    pos.x = o.x + (dx / d) * min;
    pos.z = o.z + (dz / d) * min;
  }
};

/**
 * 線分 a→b（XZ）が円と交わる最初の割合 t（0〜1）。交わらなければ null
 */
export const segmentCircleT = (
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, r: number,
): number | null => {
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return null;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  const t2 = (-b + s) / (2 * a);
  if (c < 0 && t2 >= 0) return 0; // 始点が円の中
  return null;
};

/** 2点間の視線が障害物で遮られているか（高さ height 以下の目線） */
export const isLineBlocked = (
  a: { x: number; z: number }, b: { x: number; z: number }, arena: ArenaLayout, eyeHeight: number,
): boolean =>
  arena.obstacles.some(
    (o) => o.height > eyeHeight && segmentCircleT(a.x, a.z, b.x, b.z, o.x, o.z, o.radius) !== null,
  );
