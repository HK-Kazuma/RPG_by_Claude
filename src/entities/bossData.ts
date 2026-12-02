/**
 * docs/story/data/bosses.json から、ボスの名前と戦闘中の台詞を実行時に検証して取り出す。
 * import した JSON は文字列リテラル型にならないため、ここで BossLine 型へ絞り込む。
 * （schemaVersion が 0.1-draft の間も、台詞の形さえ合っていれば読み込める）
 */
import bossesJson from '../../docs/story/data/bosses.json';
import type { BossId, BossLine, SpeakerId } from '../types/game';

export interface BossStoryData {
  readonly name: string;
  readonly title: string;
  readonly lines: readonly BossLine[];
  /** 撃破時に得る真実の断片の情景（reward.vision） */
  readonly rewardVision: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

const isSpeaker = (v: unknown): v is SpeakerId =>
  typeof v === 'string' && (v === 'player' || v.startsWith('npc.') || v.startsWith('boss.'));

const toLine = (raw: unknown): BossLine | null => {
  if (!isRecord(raw) || !isSpeaker(raw.speaker) || typeof raw.text !== 'string') return null;
  const display: 'cry' | 'speech' | undefined =
    raw.display === 'cry' || raw.display === 'speech' ? raw.display : undefined;
  const base = { speaker: raw.speaker, text: raw.text, ...(display ? { display } : {}) };
  switch (raw.trigger) {
    case 'battle_start':
    case 'player_low_hp':
    case 'defeat':
      return { ...base, trigger: raw.trigger };
    case 'hp_below':
      return typeof raw.value === 'number' ? { ...base, trigger: 'hp_below', value: raw.value } : null;
    case 'behavior':
      return typeof raw.behaviorId === 'string' ? { ...base, trigger: 'behavior', behaviorId: raw.behaviorId } : null;
    default:
      return null;
  }
};

export const loadBossStory = (id: BossId): BossStoryData => {
  const root: unknown = bossesJson;
  const bosses = isRecord(root) && Array.isArray(root.bosses) ? root.bosses : [];
  const found: unknown = bosses.find((b: unknown) => isRecord(b) && b.id === id);
  if (!isRecord(found)) return { name: id, title: '', lines: [], rewardVision: '' };
  const lines = Array.isArray(found.lines)
    ? found.lines.map(toLine).filter((l): l is BossLine => l !== null)
    : [];
  return {
    name: typeof found.name === 'string' ? found.name : id,
    title: typeof found.title === 'string' ? found.title : '',
    lines,
    rewardVision: isRecord(found.reward) && typeof found.reward.vision === 'string' ? found.reward.vision : '',
  };
};
