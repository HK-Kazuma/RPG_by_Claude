/**
 * 第1章 苔の谷ミドリ「水路の分かれ目」（area.midori_valley）の配置と、謎解き中の栞の台詞。
 * 当たり判定（core）と見た目（scene）の両方がこのデータを読む。謎解きの規則は docs/story/data/puzzles.json。
 *
 * 上から見た配置（-Z が谷の奥）:
 *
 *   [水源の泉] ─ 分かれ目 ─ 水門C ─ 旧水路（白く乾いた苔）─ [吊られた倒木] ─ [大根と洞]
 *                 │   └ 水門B ─ 下段の足場（囮）
 *               水門A ─ 現水路（濃い緑の苔）─ [滝]
 *                      [根の碑]
 *                     （谷の入口）
 */
import type { CylinderObstacle } from '../types/battle';
import type { ChannelSegment, FieldLayout } from '../types/field';

const JUNCTION = { x: -8, z: -8 } as const;
const GATE_A = { x: -11, z: -4 } as const;
const GATE_B = { x: -5.5, z: -3.5 } as const;
const GATE_C = { x: -3.5, z: -11 } as const;
const LOG = { x: 7, z: -13 } as const;
const ROOT = { x: 17, z: -17 } as const;

const CHANNELS: readonly ChannelSegment[] = [
  { id: 'feed', moss: 'wet', width: 1.6, points: [{ x: -14, z: -14 }, JUNCTION] },
  { id: 'current', moss: 'wet', width: 1.4, points: [JUNCTION, GATE_A, { x: -15, z: 2 }, { x: -21, z: 6.5 }] },
  { id: 'lower', moss: 'stone', width: 1.2, points: [JUNCTION, GATE_B, { x: -4.5, z: 3 }, { x: -6, z: 8 }] },
  { id: 'old_upper', moss: 'dry', width: 1.4, points: [JUNCTION, GATE_C, { x: 2.5, z: -13 }, LOG] },
  { id: 'old_lower', moss: 'dry', width: 1.4, points: [LOG, { x: 11.5, z: -14 }, { x: 14.5, z: -15.2 }] },
];

const VINE_TREE = { x: 9.5, z: -9.8, radius: 1.1 } as const;

const ROCKS: readonly CylinderObstacle[] = [
  { x: 14, z: 6, radius: 1.6, height: 2.4, look: 'pillar_broken' },
  { x: -17, z: -9, radius: 1.4, height: 2.2, look: 'pillar_broken' },
  { x: 5, z: 2, radius: 1.0, height: 1.6, look: 'pillar_broken' },
];

export const VALLEY_CH1: FieldLayout = {
  ground: {
    floorRadius: 24,
    playerStart: { x: 0, y: 0, z: 18 },
    // フィールドにボスはいない（ArenaLayout の必須項目を埋めるだけ）
    bossStart: { x: ROOT.x, y: 0, z: ROOT.z },
    hollowAnchor: { x: ROOT.x, y: 0, z: ROOT.z },
    obstacles: [
      // 水源の泉
      { x: -14, z: -14, radius: 3.0, height: 0.6, look: 'pillar_broken' },
      // 水門（柱ごと通れない）
      { ...GATE_A, radius: 0.8, height: 2.4, look: 'pillar' },
      { ...GATE_B, radius: 0.8, height: 2.4, look: 'pillar' },
      { ...GATE_C, radius: 0.8, height: 2.4, look: 'pillar' },
      // 大根
      { ...ROOT, radius: 4.2, height: 16, look: 'great_root' },
      // 蔓を吊る木と岩
      { ...VINE_TREE, height: 9, look: 'pillar' },
      ...ROCKS,
    ],
  },
  checkpoint: { x: 0, y: 0, z: 18 },
  checkpointFacing: Math.PI,
  spring: { x: -14, z: -14, radius: 3.0 },
  channels: CHANNELS,
  targets: [
    { elementId: 'gate_a', kind: 'gate', ...GATE_A, radius: 0.9, baseY: 0, height: 2.4, facing: Math.atan2(GATE_A.x - JUNCTION.x, GATE_A.z - JUNCTION.z), label: '水門を叩く' },
    { elementId: 'gate_b', kind: 'gate', ...GATE_B, radius: 0.9, baseY: 0, height: 2.4, facing: Math.atan2(GATE_B.x - JUNCTION.x, GATE_B.z - JUNCTION.z), label: '水門を叩く' },
    { elementId: 'gate_c', kind: 'gate', ...GATE_C, radius: 0.9, baseY: 0, height: 2.4, facing: Math.atan2(GATE_C.x - JUNCTION.x, GATE_C.z - JUNCTION.z), label: '水門を叩く' },
    // 倒木を吊る蔓は、木の根元の杭に結ばれている（ここを切る）
    { elementId: 'fallen_log', kind: 'vine', x: 7, z: -9.2, radius: 0.6, baseY: 0, height: 2.0, facing: 0, label: '蔓を切る' },
  ],
  interactables: [
    { id: 'stele.ch1.root', kind: 'stele', steleId: 'stele.ch1.root', x: -1.5, z: 5, reach: 2.6, facing: 0.3, label: '根の碑を調べる' },
    { id: 'moss_leaf', kind: 'leaf_pile', x: -9.5, z: -12.5, reach: 2.4, facing: 0, label: '苔の葉を水に流す' },
  ],
  waterfall: { x: -21, z: 6.5, facing: Math.atan2(-6, 4.5) },
  lowerTerrace: { x: -6, z: 10.5, radius: 3.6 },
  log: { ...LOG, length: 4.6, yaw: 0, hangHeight: 2.6 },
  vineTree: VINE_TREE,
  rocks: ROCKS,
  greatRoot: { ...ROOT, radius: 4.2, facing: Math.atan2(-ROOT.x, -ROOT.z) },
};

/** 謎解き中の栞・リオの台詞（narrative-designer。puzzles.json の hints とは別の、状況に応じた反応） */
export const VALLEY_CH1_TEXT = {
  objective: '大根に水を届けよう',
  enter: '水路の分かれ目だね。石碑と……水門が三つ。',
  askEmpty: 'まずは谷をよく見てみよう。水の流れと、苔の色……それと、あの石碑。',
  gateOpen: 'いまは開いている',
  gateClosed: 'いまは閉じている',
  leaf: {
    waterfall: '葉っぱ、滝のほうへ流れていったね。\n今の水は、ぜんぶ谷の外へ落ちてるみたい。',
    stopped: '流れが止まっちゃった。どの水門も閉じてるみたい。',
    dammed: '倒木のところで葉っぱが引っかかった。\nあそこで水がせき止められてるんだ。',
    root: '葉っぱが大根まで届いた！',
    lower: '下の段へ落ちていった……。',
  },
  failure: {
    flood_lower_terrace: 'わっ……！ 下の段があふれて、押し流されちゃったね。\nあの水門の先は、下へ落ちるだけみたい。',
    insufficient_water: '根が少し動いた……けど、止まっちゃった。\n水が二つに分かれて、足りないのかも。',
    water_dammed: '水が倒木でせき止められて、あふれてる。\n葉っぱもあそこに溜まってるね。',
  } as Readonly<Record<string, string>>,
  vineCut: '倒木が転がり落ちていった！',
  solved: '水が……白い苔の道を走っていく！',
} as const;
