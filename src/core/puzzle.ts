/**
 * 謎解きの状態判定（docs/spec.md 8.3）とヒントタイマー（7.4）。
 * 描画や入力は持たない。要素の状態を変える操作は Field（field.ts）が呼ぶ。
 */
import type { ElementStateMap, HintStage, PuzzleFailure, PuzzleState, SteleId } from '../types/game';
import type { PuzzleCheckResult, PuzzleRuleSet } from '../types/field';

const matches = (when: ElementStateMap, states: Readonly<Record<string, string>>): boolean =>
  Object.entries(when).every(([id, s]) => states[id] === s);

export class PuzzleRuntime {
  readonly rules: PuzzleRuleSet;
  readonly state: PuzzleState;

  constructor(rules: PuzzleRuleSet) {
    this.rules = rules;
    this.state = {
      puzzleId: rules.id,
      status: 'active',
      elementStates: { ...rules.initial },
      sequenceProgress: [],
      elapsedSeconds: 0,
      failureCount: 0,
      hintStage: 0,
      readSteles: [],
    };
  }

  get solved(): boolean {
    return this.state.status === 'solved';
  }

  elementState(id: string): string | undefined {
    return this.state.elementStates[id];
  }

  /**
   * 要素の状態を変え、失敗 → 解法の順に判定する（8.3 の 1〜4）。
   * 解決済みなら何もしない（要素は解決時の状態で固定）。
   */
  setElement(id: string, value: string): PuzzleCheckResult {
    if (this.state.status !== 'active') return { kind: 'none' };
    if (this.state.elementStates[id] === value) return { kind: 'none' };
    this.state.elementStates[id] = value;
    return this.check();
  }

  /** 名前付きの失敗イベント（"fall_into_lake" など）をエンティティ側から発火する */
  fireNamedFailure(name: string): PuzzleCheckResult {
    if (this.state.status !== 'active') return { kind: 'none' };
    const index = this.rules.failures.findIndex((f) => f.when === name);
    const failure = this.rules.failures[index];
    if (!failure) return { kind: 'none' };
    this.applyFailure(failure);
    return { kind: 'failure', failure, index };
  }

  private check(): PuzzleCheckResult {
    const states = this.state.elementStates;
    for (let i = 0; i < this.rules.failures.length; i++) {
      const f = this.rules.failures[i];
      if (!f || typeof f.when === 'string') continue;
      if (matches(f.when, states)) {
        this.applyFailure(f);
        return { kind: 'failure', failure: f, index: i };
      }
    }
    const sol = this.rules.solution;
    if (sol.type === 'state' && matches(sol.conditions, states)) {
      this.state.status = 'solved';
      return { kind: 'solved' };
    }
    return { kind: 'none' };
  }

  private applyFailure(f: PuzzleFailure): void {
    this.state.failureCount++;
    for (const id of f.autoReset ?? []) {
      const init = this.rules.initial[id];
      if (init !== undefined) this.state.elementStates[id] = init;
    }
  }

  markSteleRead(id: SteleId): void {
    if (!this.state.readSteles.includes(id)) this.state.readSteles.push(id);
  }

  /**
   * 経過時間を進め、ヒント段階が上がったらそのヒントを返す（段階は下がらない。7.4）。
   * 会話・メニュー中は呼ばない（時間を止める）。
   */
  tick(dt: number): { stage: HintStage; text: string } | null {
    if (this.state.status !== 'active') return null;
    this.state.elapsedSeconds += dt;
    let next: HintStage = this.state.hintStage;
    for (const s of this.rules.hintPolicy.stages) {
      const byTime = this.state.elapsedSeconds >= s.afterSeconds;
      const byFail = s.orFailures !== null && this.state.failureCount >= s.orFailures;
      if ((byTime || byFail) && s.stage > next) next = s.stage;
    }
    if (next === this.state.hintStage) return null;
    this.state.hintStage = next;
    const hint = this.currentHint();
    return hint ? { stage: next, text: hint } : null;
  }

  /** 今の段階のヒント（「栞に聞く」用）。段階 0 なら null */
  currentHint(): string | null {
    const stage = this.state.hintStage;
    if (stage === 0) return null;
    return this.rules.hints.find((h) => h.stage === stage)?.text ?? null;
  }
}
