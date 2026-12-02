/**
 * docs/story/data/puzzles.json から、謎解きの状態判定に必要な分（初期状態・解法・失敗・ヒント）を実行時に検証して取り出す。
 * import した JSON は文字列リテラル型にならないため、bossData.ts と同じくここで型へ絞り込む。
 */
import puzzlesJson from '../../docs/story/data/puzzles.json';
import type { HintPolicy, HintStage, PuzzleFailure, PuzzleHint, PuzzleId, PuzzleSolution, SteleId } from '../types/game';
import type { PuzzleRuleSet } from '../types/field';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const toStateMap = (v: unknown): Record<string, string> | null => {
  if (!isRecord(v)) return null;
  const out: Record<string, string> = {};
  for (const [k, x] of Object.entries(v)) {
    if (typeof x !== 'string') return null;
    out[k] = x;
  }
  return out;
};

const toSolution = (v: unknown): PuzzleSolution | null => {
  if (!isRecord(v) || v.type !== 'state') return null;
  const conditions = toStateMap(v.conditions);
  if (!conditions) return null;
  return { type: 'state', conditions, orderMatters: v.orderMatters === true };
};

const toFailure = (v: unknown): PuzzleFailure | null => {
  if (!isRecord(v) || typeof v.effect !== 'string') return null;
  const when = typeof v.when === 'string' ? v.when : toStateMap(v.when);
  if (when === null) return null;
  const autoReset = Array.isArray(v.autoReset) ? v.autoReset.filter((x): x is string => typeof x === 'string') : undefined;
  return {
    when,
    effect: v.effect,
    ...(typeof v.result === 'string' ? { result: v.result } : {}),
    ...(typeof v.damage === 'number' || v.damage === 'small' ? { damage: v.damage } : {}),
    ...(autoReset ? { autoReset } : {}),
  };
};

const isHintStage = (v: unknown): v is Exclude<HintStage, 0> => v === 1 || v === 2 || v === 3;

const toHint = (v: unknown): PuzzleHint | null =>
  isRecord(v) && isHintStage(v.stage) && typeof v.text === 'string' ? { stage: v.stage, text: v.text } : null;

const toHintPolicy = (v: unknown): HintPolicy => {
  const fallback: HintPolicy = { speaker: 'npc.shiori', stages: [] };
  if (!isRecord(v) || !Array.isArray(v.stages)) return fallback;
  const stages: HintPolicy['stages'][number][] = [];
  for (const s of v.stages) {
    if (!isRecord(s) || !isHintStage(s.stage) || typeof s.afterSeconds !== 'number') continue;
    stages.push({ stage: s.stage, afterSeconds: s.afterSeconds, orFailures: typeof s.orFailures === 'number' ? s.orFailures : null });
  }
  const speaker = typeof v.speaker === 'string' && v.speaker.startsWith('npc.') ? (v.speaker as `npc.${string}`) : 'npc.shiori';
  return { speaker, stages };
};

const isPuzzleId = (v: unknown): v is PuzzleId => typeof v === 'string' && /^puzzle\.ch[1-4]\./.test(v);
const isSteleId = (v: unknown): v is SteleId => typeof v === 'string' && (v.startsWith('stele.') || v.startsWith('mural.'));

/** 謎解きを1つ読み込む。データが壊れていたら例外（進行不能を黙って起こさない） */
export const loadPuzzleRules = (id: PuzzleId): PuzzleRuleSet => {
  const root: unknown = puzzlesJson;
  if (!isRecord(root) || !Array.isArray(root.puzzles)) throw new Error('puzzles.json の形が不正です');
  const found: unknown = root.puzzles.find((p: unknown) => isRecord(p) && p.id === id);
  if (!isRecord(found) || !isPuzzleId(found.id)) throw new Error(`謎解きがありません: ${id}`);

  const initial: Record<string, string> = {};
  if (Array.isArray(found.elements)) {
    for (const e of found.elements) {
      if (isRecord(e) && typeof e.id === 'string' && typeof e.initial === 'string') initial[e.id] = e.initial;
    }
  }
  const solution = toSolution(found.solution);
  if (!solution) throw new Error(`${id}: solution が state 型として読めません`);
  const failures = Array.isArray(found.failures) ? found.failures.map(toFailure).filter((f): f is PuzzleFailure => f !== null) : [];
  const hints = Array.isArray(found.hints) ? found.hints.map(toHint).filter((h): h is PuzzleHint => h !== null) : [];
  const steles = Array.isArray(found.steles)
    ? found.steles.map((s: unknown) => (isRecord(s) && isSteleId(s.id) ? s.id : null)).filter((s): s is SteleId => s !== null)
    : [];
  return {
    id: found.id,
    name: typeof found.name === 'string' ? found.name : id,
    initial,
    solution,
    failures,
    hints,
    hintPolicy: toHintPolicy(root.hintPolicy),
    steles,
  };
};
