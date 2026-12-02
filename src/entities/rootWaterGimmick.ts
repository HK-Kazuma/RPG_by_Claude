/**
 * 第1章「根に水を還す」の水の流れ（どの水路に水が通っているか、苔の葉がどこへ流れるか）。
 * 成否の判定は PuzzleRuntime（core/puzzle.ts）が puzzles.json の規則で行い、ここは「見える結果」だけを計算する。
 * 水路の ID は src/data/valley_ch1.ts の channels と対応する。
 */
import type { VALLEY_CH1_TEXT } from '../data/valley_ch1';
import type { FieldLayout, WaterFlow } from '../types/field';

type States = Readonly<Record<string, string>>;

/** 区間ごとの水量。水門A と水門C が両方開いていると、旧水路は細い流れ（0.5）になる */
export const waterFlow = (s: States, lowerFlooding: boolean): WaterFlow => {
  const aOpen = s.gate_a === 'open';
  const cOpen = s.gate_c === 'open';
  const logDropped = s.fallen_log === 'dropped';
  const oldAmount = cOpen ? (aOpen ? 0.5 : 1) : 0;
  return {
    feed: 1,
    current: aOpen ? 1 : 0,
    lower: s.gate_b === 'open' || lowerFlooding ? 1 : 0,
    old_upper: oldAmount,
    old_lower: logDropped ? oldAmount : 0,
  };
};

export interface LeafRoute {
  readonly path: readonly { x: number; z: number }[];
  readonly ending: keyof typeof VALLEY_CH1_TEXT.leaf;
}

const pointsOf = (layout: FieldLayout, id: string): readonly { x: number; z: number }[] =>
  layout.channels.find((c) => c.id === id)?.points ?? [];

/**
 * 泉の脇に落とした苔の葉が流れていく道筋。
 * 水の大半が流れる方へ行く: 水門A（滝）→ 水門C（旧水路）→ 水門B（下段）の順に、開いている水門を選ぶ。
 */
export const routeLeaf = (layout: FieldLayout, s: States): LeafRoute => {
  const feed = pointsOf(layout, 'feed');
  const after = (id: string): { x: number; z: number }[] => [...feed, ...pointsOf(layout, id).slice(1)];
  if (s.gate_a === 'open') return { path: after('current'), ending: 'waterfall' };
  if (s.gate_c === 'open') {
    if (s.fallen_log !== 'dropped') return { path: after('old_upper'), ending: 'dammed' };
    return { path: [...after('old_upper'), ...pointsOf(layout, 'old_lower').slice(1)], ending: 'root' };
  }
  if (s.gate_b === 'open') return { path: after('lower'), ending: 'lower' };
  return { path: [...feed], ending: 'stopped' };
};
