/**
 * 第1章の進行（qa-balancer）: 開始 → 石碑の謎解き → 守護者戦 → 断片 → 灯台 → 章の終わり が、
 * データの参照切れや段階の逆戻りなしに最後まで通るか。
 */
import { describe, expect, it } from 'vitest';
import { StoryDirector, StoryProgress, type BattleHost, type FieldHost } from '../src/core/story';
import { CHAPTER1_STORY } from '../src/data/chapter1_story';
import { loadPuzzleRules } from '../src/entities/puzzleData';
import type { ChapterPhase, PuzzleId } from '../src/types/game';
import { CHAPTER_PHASE_ORDER } from '../src/types/game';
import { FakePresenter } from './helpers';

const data = CHAPTER1_STORY;

describe('第1章の台本データ', () => {
  it('台本が参照する会話・石碑・謎解きがすべて存在する', () => {
    const sceneIds = new Set(data.scenes.map((s) => s.id));
    const steleIds = new Set(data.steles.map((s) => s.id));
    for (const step of data.flow) {
      switch (step.kind) {
        case 'scene':
          expect(sceneIds.has(step.sceneId), step.sceneId).toBe(true);
          break;
        case 'stele':
          expect(steleIds.has(step.steleId), step.steleId).toBe(true);
          break;
        case 'puzzle': {
          const rules = loadPuzzleRules(step.puzzleId);
          for (const id of step.steleIds) expect(steleIds.has(id), id).toBe(true);
          // puzzles.json の石碑と台本の石碑が一致している（文面の二重管理のずれ検出）
          for (const id of rules.steles) expect(step.steleIds).toContain(id);
          if (step.postSceneId) expect(sceneIds.has(step.postSceneId)).toBe(true);
          break;
        }
        case 'battle':
          if (step.preSceneId) expect(sceneIds.has(step.preSceneId)).toBe(true);
          if (step.postSceneId) expect(sceneIds.has(step.postSceneId)).toBe(true);
          break;
        case 'chapter_end':
          break;
      }
    }
  });

  it('謎解き → 守護者戦 → 章の終わり の順に並んでいる（王道の冒険サイクル）', () => {
    const kinds = data.flow.map((s) => s.kind);
    const puzzle = kinds.indexOf('puzzle');
    const battle = kinds.indexOf('battle');
    const end = kinds.indexOf('chapter_end');
    expect(puzzle).toBeGreaterThan(-1);
    expect(battle).toBeGreaterThan(puzzle);
    expect(end).toBe(kinds.length - 1);
  });

  it('石碑「根の碑」の文面が puzzles.json と台本で同じ', async () => {
    const json = (await import('../docs/story/data/puzzles.json')).default as unknown as {
      puzzles: { id: string; steles: { id: string; text: string }[] }[];
    };
    const p = json.puzzles.find((x) => x.id === 'puzzle.ch1.root_water');
    const fromJson = p?.steles.find((s) => s.id === 'stele.ch1.root')?.text;
    const fromTs = data.steles.find((s) => s.id === 'stele.ch1.root')?.text;
    expect(fromJson).toBe(fromTs);
  });
});

/** 進行台本を最後まで実行する（戦闘・謎解きは即座に勝ち／解けたことにする） */
const playThrough = async (pick: (n: number) => number): Promise<{ progress: StoryProgress; ui: FakePresenter; phases: ChapterPhase[]; order: string[] }> => {
  const progress = new StoryProgress(data.items);
  const ui = new FakePresenter((choices) => pick(choices.length));
  const phases: ChapterPhase[] = [];
  const order: string[] = [];
  const battle: BattleHost = {
    fightUntilVictory: () => {
      order.push('battle');
      phases.push(progress.chapterPhase[1]);
      return Promise.resolve();
    },
  };
  const field: FieldHost = {
    solvePuzzle: (id: PuzzleId) => {
      order.push(`puzzle:${id}`);
      phases.push(progress.chapterPhase[1]);
      // フィールドの石碑を読む
      return director.examineFieldStele('stele.ch1.root');
    },
  };
  const director: StoryDirector = new StoryDirector(data, progress, ui, battle, field);
  await director.run();
  phases.push(progress.chapterPhase[1]);
  expect(director.mode).toBe('free');
  return { progress, ui, phases, order };
};

describe('第1章を通しで進める', () => {
  for (const [label, pick] of [
    ['いつも最初の選択肢', () => 0],
    ['いつも最後の選択肢', (n: number) => n - 1],
  ] as const) {
    it(`${label}を選んでも最後まで進み、段階が逆戻りしない`, async () => {
      const { progress, ui, phases, order } = await playThrough(pick);
      expect(order).toEqual(['puzzle:puzzle.ch1.root_water', 'battle']);
      // 謎解きの開始時は「到着」、守護者戦の開始時は「謎解き済み」
      expect(phases[0]).toBe('arrived');
      expect(phases[1]).toBe('puzzle_solved');
      expect(phases[2]).toBe('completed');
      for (let i = 1; i < phases.length; i++) {
        expect(CHAPTER_PHASE_ORDER.indexOf(phases[i]!)).toBeGreaterThanOrEqual(CHAPTER_PHASE_ORDER.indexOf(phases[i - 1]!));
      }
      expect(progress.solvedPuzzles.has('puzzle.ch1.root_water')).toBe(true);
      expect(progress.flagOn('flag.ch1.beaconLit')).toBe(true);
      expect(progress.fragments).toContain('fragment_1');
      expect(progress.bestiary.get('boss.nenookina')?.recorded).toBe(true);
      expect(progress.readSteles.has('stele.ch1.root')).toBe(true);
      expect(ui.steles).toContain('stele.ch1.root');
      expect(ui.chapterEnds).toBe(1);
      // 白露の雫は戦闘で使えるだけ持っている
      expect(progress.inventory.get('item.shiratsuyu')).toBe(3);
    });
  }

  it('謎解きの外（フィールド以外）では石碑の「調べる」を受け付けない', async () => {
    const progress = new StoryProgress(data.items);
    const ui = new FakePresenter();
    const director = new StoryDirector(data, progress, ui, { fightUntilVictory: () => Promise.resolve() }, { solvePuzzle: () => Promise.resolve() });
    await director.examineFieldStele('stele.ch1.root');
    expect(ui.steles).toEqual([]);
  });
});

describe('白露の雫', () => {
  it('使うと減り、敗北のやり直しで戦闘開始時の数に戻せる', () => {
    const progress = new StoryProgress(data.items);
    progress.giveItem('item.shiratsuyu', 3);
    expect(progress.consumeItem('item.shiratsuyu')).toBe(true);
    expect(progress.inventory.get('item.shiratsuyu')).toBe(2);
    progress.setItemCount('item.shiratsuyu', 3);
    expect(progress.inventory.get('item.shiratsuyu')).toBe(3);
    progress.setItemCount('item.shiratsuyu', 0);
    expect(progress.consumeItem('item.shiratsuyu')).toBe(false);
  });
});
