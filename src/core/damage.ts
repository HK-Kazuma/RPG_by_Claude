/** ダメージ計算（docs/spec.md 4.3） */
import { BALANCE } from '../data/balance';
import type { DamageRequest } from '../types/game';

export const calcDamage = (req: DamageRequest, random: () => number = Math.random): number => {
  if (!req.sameLayer) return 0;
  const { defenseConstant, varianceMin, varianceMax, minDamage } = BALANCE.damage;
  const base = req.power * req.multiplier;
  const reduction = 1 - req.defense / (req.defense + defenseConstant);
  const variance = varianceMin + (varianceMax - varianceMin) * random();
  return Math.max(minDamage, Math.floor(base * reduction * (req.receiverMultiplier ?? 1) * variance));
};
