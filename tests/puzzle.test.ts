/**
 * 謎解き「根に水を還す」の進行不能チェック（qa-balancer。docs/spec.md 8.3「進行不能の禁止」）。
 * 操作（水門の開閉・蔓を切る）で到達できるすべての状態から、解決に必ずたどり着けるかを総当たりで調べる。
 */
import { describe, expect, it } from 'vitest';
import { PuzzleRuntime } from '../src/core/puzzle';
import { VALLEY_CH1 } from '../src/data/valley_ch1';
import { loadPuzzleRules } from '../src/entities/puzzleData';
import { routeLeaf, waterFlow } from '../src/entities/rootWaterGimmick';

const rules = loadPuzzleRules('puzzle.ch1.root_water');

type States = Record<string, string>;
const key = (s: States): string => JSON.stringify(Object.keys(s).sort().map((k) => [k, s[k]]));

/** プレイヤーができる操作（field.ts の strikeTarget と同じ） */
const moves = (s: States): [string, string][] => {
  const out: [string, string][] = [];
  for (const id of ['gate_a', 'gate_b', 'gate_c']) out.push([id, s[id] === 'open' ? 'closed' : 'open']);
  if (s.fallen_log === 'hanging') out.push(['fallen_log', 'dropped']);
  return out;
};

/** 状態 s から1手打った結果（失敗の autoReset も反映） */
const apply = (s: States, id: string, value: string): { next: States; solved: boolean; failure: string | null } => {
  const rt = new PuzzleRuntime(rules);
  Object.assign(rt.state.elementStates, s);
  const r = rt.setElement(id, value);
  return {
    next: { ...rt.state.elementStates },
    solved: r.kind === 'solved',
    failure: r.kind === 'failure' ? (r.failure.result ?? r.failure.effect) : null,
  };
};

describe('根に水を還す: データ', () => {
  it('puzzles.json から初期状態・解法・失敗・ヒントを読める', () => {
    expect(rules.initial).toEqual({ gate_a: 'open', gate_b: 'closed', gate_c: 'closed', fallen_log: 'hanging' });
    expect(rules.solution.type).toBe('state');
    expect(rules.failures.length).toBe(3);
    expect(rules.hints.map((h) => h.stage)).toEqual([1, 2, 3]);
    expect(rules.hintPolicy.stages.length).toBe(3);
  });

  it('フィールドの叩ける要素と puzzles.json の要素が一致する', () => {
    const fieldIds = VALLEY_CH1.targets.map((t) => t.elementId).sort();
    expect(fieldIds).toEqual(Object.keys(rules.initial).sort());
  });
});

describe('根に水を還す: 進行不能がない', () => {
  it('到達できるすべての状態から解決できる', () => {
    const start = { ...rules.initial };
    const seen = new Map<string, States>([[key(start), start]]);
    const edges = new Map<string, string[]>();
    const solvedFrom = new Set<string>();
    const queue: States[] = [start];
    while (queue.length) {
      const s = queue.shift()!;
      const k = key(s);
      const out: string[] = [];
      for (const [id, v] of moves(s)) {
        const r = apply(s, id, v);
        if (r.solved) {
          solvedFrom.add(k);
          continue;
        }
        const nk = key(r.next);
        out.push(nk);
        if (!seen.has(nk)) {
          seen.set(nk, r.next);
          queue.push(r.next);
        }
      }
      edges.set(k, out);
    }
    // 後ろ向きに「解決できる状態」を広げる
    const canSolve = new Set(solvedFrom);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [k, out] of edges) {
        if (!canSolve.has(k) && out.some((n) => canSolve.has(n))) {
          canSolve.add(k);
          grew = true;
        }
      }
    }
    const stuck = [...seen.keys()].filter((k) => !canSolve.has(k));
    expect(stuck).toEqual([]);
    // 水門A・C × 倒木の 8 通りから解決状態を除いた 7 通り（水門B は開けても自動で閉じる）
    expect(seen.size).toBe(7);
  });

  it('正解の3手はどの順番でも解ける（orderMatters: false）', () => {
    const steps: [string, string][] = [['fallen_log', 'dropped'], ['gate_a', 'closed'], ['gate_c', 'open']];
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const p of perms) {
      const rt = new PuzzleRuntime(rules);
      let last = '';
      for (const i of p) last = rt.setElement(...steps[i]!).kind;
      expect(last, p.join(',')).toBe('solved');
      expect(rt.solved).toBe(true);
    }
  });

  it('水門B（囮）を開くと失敗し、水門Bは自動で閉じる（押し流されても詰まない）', () => {
    const r = apply({ ...rules.initial }, 'gate_b', 'open');
    expect(r.failure).toBe('flood_lower_terrace');
    expect(r.next.gate_b).toBe('closed');
  });

  it('倒木が残ったまま水門Cを開くと「せき止め」、倒木を落として水門Aが開いたままだと「水量不足」', () => {
    const dam = apply({ ...rules.initial }, 'gate_c', 'open');
    expect(dam.failure).toBe('water_dammed');
    const thin = apply(dam.next, 'fallen_log', 'dropped');
    expect(thin.failure).toBe('insufficient_water');
    const ok = apply(thin.next, 'gate_a', 'closed');
    expect(ok.solved).toBe(true);
  });

  it('解決したあとは要素が固定される', () => {
    const rt = new PuzzleRuntime(rules);
    rt.setElement('fallen_log', 'dropped');
    rt.setElement('gate_a', 'closed');
    rt.setElement('gate_c', 'open');
    expect(rt.setElement('gate_a', 'open').kind).toBe('none');
    expect(rt.elementState('gate_a')).toBe('closed');
  });
});

describe('根に水を還す: ヒントタイマー（spec 7.4）', () => {
  it('時間で段階が上がり、下がらない', () => {
    const rt = new PuzzleRuntime(rules);
    expect(rt.tick(89)).toBeNull();
    expect(rt.tick(1)?.stage).toBe(1);
    expect(rt.tick(1)).toBeNull();
    expect(rt.currentHint()).toContain('葉っぱ');
    rt.tick(90);
    expect(rt.state.hintStage).toBe(2);
  });

  it('失敗回数でも段階が上がる', () => {
    const rt = new PuzzleRuntime(rules);
    rt.setElement('gate_b', 'open');
    rt.setElement('gate_b', 'open');
    expect(rt.state.failureCount).toBe(2);
    expect(rt.tick(91)?.stage).toBe(2);
  });
});

describe('根に水を還す: 水の流れと葉の行き先', () => {
  it('初期状態では水は滝へ、葉も滝へ流れる', () => {
    const s = { ...rules.initial };
    expect(waterFlow(s, false)).toMatchObject({ current: 1, old_upper: 0, old_lower: 0 });
    expect(routeLeaf(VALLEY_CH1, s).ending).toBe('waterfall');
  });
  it('解決した状態では旧水路が満ちて、葉は大根まで届く', () => {
    const s = { gate_a: 'closed', gate_b: 'closed', gate_c: 'open', fallen_log: 'dropped' };
    expect(waterFlow(s, false)).toMatchObject({ current: 0, old_upper: 1, old_lower: 1 });
    expect(routeLeaf(VALLEY_CH1, s).ending).toBe('root');
  });
  it('倒木が残っていると葉は倒木で止まる', () => {
    expect(routeLeaf(VALLEY_CH1, { gate_a: 'closed', gate_b: 'closed', gate_c: 'open', fallen_log: 'hanging' }).ending).toBe('dammed');
  });
});
