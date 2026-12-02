/**
 * UI 文言（docs/spec.md 7.5）。画面に出す文言はすべてキーで参照する。
 * フラグによる差し替え（foreshadowing.json の uiTextSwap）は今後ここに組み込む。
 */
import { CHAPTER1_STORY } from '../data/chapter1_story';
import type { UiTextKey } from '../types/game';

const UI_TEXT: Readonly<Record<UiTextKey, string>> = {
  'ui.playerName': 'リオ',
  'ui.hp': 'HP',
  'ui.ap': 'AP',
  'ui.enemyDefeated': '浄化完了',
  'ui.fragmentObtained': '真実の断片を手に入れた',
  'ui.gameOver': '記録が途切れた',
  'ui.retry': '前の頁から再開する',
  'ui.retryAgain': 'もう一度挑む',
  'ui.retryHint': 'Enter / クリック',
  'ui.clickToStart': 'クリックで開始',
  'ui.clickToStartSub': 'マウスでカメラ操作（Esc で解除）',
  'ui.apShort': 'APが足りない',
  'ui.justDodge': 'ジャスト回避',
  'ui.healInterrupted': '詠唱が途切れた',
  'ui.lockOn': 'ロックオン',
  'ui.cry': '鳴き声',
  // 物語（会話・石碑・記録画面）
  'ui.titleName': '灯守りと白の天蓋',
  'ui.titleStart': 'クリック / Enter ではじめる',
  'ui.titleNote': '会話: Enter・Space・クリックで送る ／ M: 記録',
  'ui.itemObtained': '{name}を手に入れた',
  'ui.newRecord': '記録に新しい頁が加わった（M）',
  'ui.examine': '調べる',
  'ui.steleClose': '読み終える',
  'ui.steleReflect': '水面に映す',
  'ui.archiveButton': '記録',
  'ui.archiveTitle': '記録',
  'ui.archiveClose': '閉じる',
  'ui.archiveHelp': '← → 分類 ／ ↑ ↓ 項目 ／ M・Esc 閉じる',
  'ui.archiveEmpty': 'まだ何も記されていない。',
  'ui.archive.world': '世界',
  'ui.archive.people': '人物',
  'ui.archive.notes': '手記',
  'ui.archive.steles': '石碑',
  'ui.archive.items': '図鑑',
  'ui.archive.bestiary': '目録',
  'ui.archive.fragments': '断片',
  'ui.locked': '？？？',
  'ui.notRecorded': 'まだ記録されていない。',
  'ui.itemCount': '所持数',
  'ui.defeatCount': '記録回数',
  'ui.item.consumable': '消耗品',
  'ui.item.key': 'だいじなもの',
  'ui.item.fragment': '真実の断片',
  'ui.item.equipment': '装備',
  'ui.vision': '映像',
  'ui.chapterEndArchive': '記録を読み返す',
  'ui.chapterEndRetry': 'もう一度守護者に挑む',
  'ui.chapterEndRestart': 'はじめから遊ぶ',
  'ui.controls':
    'WASD 移動 ／ マウス カメラ ／ 左クリック・J 攻撃 ／ 1・2・3 アビリティ ／ 4 白露の雫 ／ Space 回避 ／ Shift ジャンプ ／ 右クリック・Tab ロックオン',
  // フィールド（謎解き）
  'ui.fieldControls': 'WASD 移動 ／ マウス カメラ ／ 左クリック・J 叩く ／ F・Enter 調べる ／ H 栞に聞く ／ M 記録',
  'ui.objective': '目的',
  'ui.promptInteract': 'F',
  'ui.promptAttack': 'J',
  // 白露の雫
  'ui.itemSlot': '雫',
  'ui.itemNone': '白露の雫がない',
  'ui.itemUsed': '白露の雫',
};

const SPEAKER_NAME: Readonly<Record<string, string>> = {
  player: 'リオ',
  'npc.shiori': '栞',
  'boss.nenookina': '根の翁',
  ...CHAPTER1_STORY.speakers,
};

export const t = (key: UiTextKey): string => UI_TEXT[key] ?? key;

/** `{name}` のような差し込みを埋める */
export const tf = (key: UiTextKey, vars: Readonly<Record<string, string | number>>): string =>
  t(key).replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

export const speakerName = (id: string): string => SPEAKER_NAME[id] ?? id;
