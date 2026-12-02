/**
 * 第1章 守護者の間「大根の洞」（arena.great_root_hollow）の配置。
 * 当たり判定（core）と見た目（scene）の両方がこのデータを読む。
 */
import type { ArenaLayout, CylinderObstacle } from '../types/battle';

const PILLAR_RING_RADIUS = 12.5;
/** 柱の配置角（度。+Z = プレイヤー側を 0 とする）と、折れているか */
const PILLARS: readonly { readonly angle: number; readonly broken: boolean }[] = [
  { angle: 40, broken: false },
  { angle: -40, broken: true },
  { angle: 90, broken: true },
  { angle: -90, broken: false },
  { angle: 140, broken: false },
  { angle: -140, broken: false },
];

const pillarObstacles: CylinderObstacle[] = PILLARS.map(({ angle, broken }) => {
  const rad = (angle * Math.PI) / 180;
  return {
    x: Math.sin(rad) * PILLAR_RING_RADIUS,
    z: Math.cos(rad) * PILLAR_RING_RADIUS,
    radius: 0.9,
    height: broken ? 3.2 : 9,
    look: broken ? 'pillar_broken' : 'pillar',
  };
});

export const ARENA_CH1: ArenaLayout = {
  floorRadius: 18,
  playerStart: { x: 0, y: 0, z: 10 },
  bossStart: { x: 0, y: 0, z: -9 },
  hollowAnchor: { x: 0, y: 0, z: -12.5 },
  obstacles: [
    ...pillarObstacles,
    // 大根（おおね）。根の翁が背に守る洞がある
    { x: 0, z: -17.5, radius: 3.6, height: 16, look: 'great_root' },
  ],
};
