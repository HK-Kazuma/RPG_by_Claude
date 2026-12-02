/**
 * 根の翁のダメージバランス（qa-balancer。docs/spec.md 4.3 の式と balance.ts の数値から算出）。
 * 撃破時間の目安 3〜5 分（spec）と比べる。実際の時間は回避や位置取りで変わるので、ここでは
 * 「攻撃し続けた場合の純粋な攻撃時間」と「プレイヤーが何回まで被弾できるか」を数値で残す。
 */
import { describe, expect, it } from 'vitest';
import { calcDamage } from '../src/core/damage';
import { BALANCE, NENOOKINA_AI, NENOOKINA_MOTIONS } from '../src/data/balance';

const mid = (): number => 0.5;
const player = BALANCE.playerGrowth[0];
const boss = BALANCE.bosses['boss.nenookina']!;
const motions = BALANCE.playerMotions.actions;

const hit = (mult: number, receiver = 1): number =>
  calcDamage({ kind: 'physical', power: player.attack, multiplier: mult, defense: boss.defense, sameLayer: true, receiverMultiplier: receiver }, mid);

/** 3段コンボ1回の時間（各段のキャンセル開始で次へつなぐ + 3段目は最後まで） */
const comboSeconds = (motions.attack_1.cancelWindow?.from ?? 0.25) + (motions.attack_2.cancelWindow?.from ?? 0.25) +
  motions.attack_3.startup + motions.attack_3.active + motions.attack_3.recovery;

describe('根の翁のバランス', () => {
  // 既知の不合格（2026-12-02）: 想定撃破時間 0.7〜2.1 分で、目安 3〜5 分より短い。
  // 数値（根の翁の HP 600・body_block 1.5倍）を変えるかは game-architect の判断待ち（PROGRESS.md）。
  // 調整して目安に入ったら it.fails を it に戻すこと（入ったのに it.fails のままだとこのテストが落ちて知らせる）。
  it.fails('3段コンボで倒すのに必要な回数と、純粋な攻撃時間（撃破時間の目安 3〜5 分）', () => {
    const side = hit(motions.attack_1.multiplier ?? 1) + hit(motions.attack_2.multiplier ?? 1) + hit(motions.attack_3.multiplier ?? 1);
    const front = hit(motions.attack_1.multiplier ?? 1, NENOOKINA_AI.bodyBlockMultiplier) +
      hit(motions.attack_2.multiplier ?? 1, NENOOKINA_AI.bodyBlockMultiplier) +
      hit(motions.attack_3.multiplier ?? 1, NENOOKINA_AI.bodyBlockMultiplier);
    const combosSide = Math.ceil(boss.maxHp / side);
    const combosFront = Math.ceil(boss.maxHp / front);
    const secondsFront = combosFront * comboSeconds;
    const secondsSide = combosSide * comboSeconds;
    console.info(`[balance] コンボ1回: 側面 ${side} / 正面(body_block) ${front} ダメージ、${comboSeconds.toFixed(2)} 秒`);
    console.info(`[balance] 撃破に必要なコンボ: 側面 ${combosSide} 回（攻撃し続けて ${secondsSide.toFixed(0)} 秒）/ 正面 ${combosFront} 回（${secondsFront.toFixed(0)} 秒）`);
    // 攻撃の機会が戦闘時間の 20〜40% と仮定したときに 3〜5 分の範囲と重なるか
    const minMinutes = secondsFront / 0.4 / 60;
    const maxMinutes = secondsSide / 0.2 / 60;
    console.info(`[balance] 想定撃破時間: ${minMinutes.toFixed(1)}〜${maxMinutes.toFixed(1)} 分（目安 3〜5 分）`);
    expect(maxMinutes).toBeGreaterThan(3);
    expect(minMinutes).toBeLessThan(5);
  });

  it('プレイヤーは根の翁の攻撃を数回は耐えられ、白露の雫で立て直せる', () => {
    const def = player.defense;
    const dmg = (id: keyof typeof NENOOKINA_MOTIONS.actions): number =>
      calcDamage({ kind: 'physical', power: boss.attack, multiplier: NENOOKINA_MOTIONS.actions[id].multiplier ?? 1, defense: def, sameLayer: true }, mid);
    const sweep = dmg('root_sweep');
    const burst = dmg('root_burst');
    const hitsToDie = Math.ceil(player.maxHp / Math.max(sweep, burst));
    console.info(`[balance] 被ダメージ: なぎ払い ${sweep} / 根の噴出 ${burst}、最大HP ${player.maxHp} で ${hitsToDie} 回目に倒れる`);
    expect(hitsToDie).toBeGreaterThanOrEqual(4);
    expect(hitsToDie).toBeLessThanOrEqual(10);
  });
});
