/**
 * UI 文言（docs/spec.md 7.5）。画面に出す文言はすべてキーで参照する。
 * フラグによる差し替え（foreshadowing.json の uiTextSwap）は今後ここに組み込む。
 */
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
  'ui.controls':
    'WASD 移動 ／ マウス カメラ ／ 左クリック・J 攻撃 ／ 1・2・3 アビリティ ／ Space 回避 ／ Shift ジャンプ ／ 右クリック・Tab ロックオン',
};

const SPEAKER_NAME: Readonly<Record<string, string>> = {
  player: 'リオ',
  'npc.shiori': '栞',
  'boss.nenookina': '根の翁',
};

export const t = (key: UiTextKey): string => UI_TEXT[key] ?? key;

export const speakerName = (id: string): string => SPEAKER_NAME[id] ?? id;
