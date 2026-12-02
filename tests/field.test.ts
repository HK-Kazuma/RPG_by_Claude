/**
 * フィールドの操作で謎解きが実際に解けるか（qa-balancer）。
 * 攻撃の当たり判定と水門・蔓の位置が噛み合っているか、押し流しや解決後の流れが止まらないかを、入力を流して確かめる。
 */
import { describe, expect, it } from 'vitest';
import { Field } from '../src/core/field';
import { VALLEY_CH1 } from '../src/data/valley_ch1';
import { loadPuzzleRules } from '../src/entities/puzzleData';
import { FakeInput } from './helpers';

const DT = 1 / 60;

const setup = (): { field: Field; input: FakeInput } => ({ field: new Field(VALLEY_CH1, loadPuzzleRules('puzzle.ch1.root_water')), input: new FakeInput() });

const run = (field: Field, input: FakeInput, seconds: number): void => {
  for (let t = 0; t < seconds; t += DT) field.step(DT, input.asInput());
};

/** 要素の手前 1.6m に立って向き、攻撃を1回押す */
const strike = (field: Field, input: FakeInput, elementId: string): void => {
  const t = VALLEY_CH1.targets.find((x) => x.elementId === elementId)!;
  // 入口側（+Z 寄り）から近づく
  const dirX = 0;
  const dirZ = 1;
  field.player.pos.x = t.x + dirX * (t.radius + 1.0);
  field.player.pos.z = t.z + dirZ * (t.radius + 1.0);
  field.player.state.facing = Math.atan2(t.x - field.player.pos.x, t.z - field.player.pos.z);
  input.pressed.add('attack');
  run(field, input, 1.0);
};

describe('フィールド: 根に水を還す', () => {
  it('攻撃で水門・蔓を叩いて解ける', () => {
    const { field, input } = setup();
    strike(field, input, 'fallen_log');
    expect(field.puzzle.elementState('fallen_log')).toBe('dropped');
    strike(field, input, 'gate_a');
    expect(field.puzzle.elementState('gate_a')).toBe('closed');
    strike(field, input, 'gate_c');
    expect(field.puzzle.solved).toBe(true);
    run(field, input, 6);
    expect(field.finished).toBe(true);
    expect(field.view().rootRise).toBe(1);
  });

  it('水門Bで押し流されると入口に戻り、水門Bは閉じ、また操作できる', () => {
    const { field, input } = setup();
    strike(field, input, 'gate_b');
    run(field, input, 3);
    const cp = VALLEY_CH1.checkpoint;
    expect(Math.hypot(field.player.pos.x - cp.x, field.player.pos.z - cp.z)).toBeLessThan(0.5);
    expect(field.puzzle.elementState('gate_b')).toBe('closed');
    expect(field.puzzle.state.failureCount).toBe(1);
    strike(field, input, 'gate_a');
    expect(field.puzzle.elementState('gate_a')).toBe('closed');
  });

  it('3段コンボで叩いても、同じ水門が開け閉めを繰り返さない', () => {
    const { field, input } = setup();
    const t = VALLEY_CH1.targets.find((x) => x.elementId === 'gate_a')!;
    field.player.pos.x = t.x;
    field.player.pos.z = t.z + t.radius + 1.0;
    field.player.state.facing = Math.PI;
    for (let i = 0; i < 3; i++) {
      input.pressed.add('attack');
      run(field, input, 0.3);
    }
    run(field, input, 1);
    expect(field.puzzle.elementState('gate_a')).toBe('closed');
  });

  it('石碑の前で「調べる」と石碑の表示を求め、苔の葉の山では葉が流れる', () => {
    const { field, input } = setup();
    const stele = VALLEY_CH1.interactables.find((i) => i.kind === 'stele')!;
    field.player.pos.x = stele.x;
    field.player.pos.z = stele.z + 1.5;
    run(field, input, 0.1);
    expect(field.view().prompt?.action).toBe('interact');
    input.pressed.add('interact');
    run(field, input, 0.1);
    expect(field.takeSteleRequest()).toBe('stele.ch1.root');
    expect(field.takeSteleRequest()).toBeNull();

    const pile = VALLEY_CH1.interactables.find((i) => i.kind === 'leaf_pile')!;
    field.player.pos.x = pile.x;
    field.player.pos.z = pile.z + 1.2;
    input.pressed.add('interact');
    run(field, input, 0.2);
    expect(field.view().leaves.length).toBe(1);
    field.drainEvents();
    run(field, input, 15);
    const lines = field.drainEvents().field.filter((e) => e.type === 'line').map((e) => (e.type === 'line' ? e.text : ''));
    expect(lines.some((l) => l.includes('滝'))).toBe(true);
  });

  it('「栞に聞く」は段階0でも何か答える', () => {
    const { field, input } = setup();
    run(field, input, 0.1);
    field.drainEvents();
    input.pressed.add('hint');
    run(field, input, 0.1);
    expect(field.drainEvents().field.some((e) => e.type === 'line')).toBe(true);
  });

  it('叩ける要素・調べられるものは、歩ける範囲の中にあり、障害物に埋まっていない', () => {
    const r = VALLEY_CH1.ground.floorRadius;
    for (const p of [...VALLEY_CH1.targets, ...VALLEY_CH1.interactables]) {
      expect(Math.hypot(p.x, p.z), JSON.stringify(p)).toBeLessThan(r - 1);
    }
    for (const it of VALLEY_CH1.interactables) {
      for (const o of VALLEY_CH1.ground.obstacles) {
        // 調べる範囲のどこかに立てる（障害物が覆い尽くしていない）
        expect(Math.hypot(it.x - o.x, it.z - o.z) + it.reach, it.id).toBeGreaterThan(o.radius + 0.5);
      }
    }
  });
});
