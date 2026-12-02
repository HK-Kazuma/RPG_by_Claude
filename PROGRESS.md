# PROGRESS.md

> セッション開始時はこのファイルだけを最初に読むこと。タスクを完了するたびに更新すること。

最終更新: 2026-12-02

## 現在の状態

初期セットアップ完了。`npm run dev` で3DS風の低解像度（400×240）テストシーン（地面＋回転するローポリのプレイヤー仮モデル）が表示される。
ストーリー（全4章プロット）・伏線表・各章の謎解き仕様を `docs/story/` に作成済み（構造化データは `docs/story/data/`）。
バトル・成長・進行管理の仕様（`docs/spec.md`）と共有型（`src/types/game.ts`）を確定済み。物語 JSON のスキーマは 1.0 として型に合わせた（JSON 側の小修正待ち）。

## 完了したタスク

- [x] Vite（Vanilla TypeScript テンプレート）でプロジェクトを初期化
- [x] Three.js（`three`）と型定義（`@types/three`）を導入
- [x] `src/main.ts` に動作確認用の最小3Dシーンを作成
- [x] `CLAUDE.md` / `PROGRESS.md` を作成
- [x] `.claude/agents/` にサブエージェント5種を定義
  - `narrative-designer`（opus）/ `game-architect`（sonnet）/ `action-core-dev`（sonnet）/ `world-ui-dev`（sonnet）/ `qa-balancer`（haiku）
- [x] 担当ディレクトリの雛形を作成（`docs/story/`, `src/types/`, `src/core/`, `src/entities/`, `src/scene/`, `src/ui/`, `tests/`）
- [x] `npm run build` の成功を確認
- [x] `narrative-designer`: ストーリーと謎解き仕様を作成（2026-12-02）
  - `docs/story/plot_outline.md`：テーマ・世界観（表／裏）・全4章の起承転結（仮題『灯守りと白の天蓋』）
  - `docs/story/foreshadowing.md`：伏線10件（F01〜F10）と回収タイミングの対応表
  - `docs/story/puzzles.md`：各章1つの観察・推理型ギミック（根に水を還す／影の日時計／表に橋なく、裏に橋あり／目録の欠落）
  - `docs/story/data/`：`puzzles.json` / `bosses.json` / `foreshadowing.json`（暫定スキーマ）

- [x] `game-architect`: 仕様書と共有型を作成（2026-12-02）
  - `docs/spec.md`：操作、三人称カメラ（通常／ロックオン／俯瞰）、ステータスと章クリア型の成長、ダメージ式、通常攻撃3段コンボ、アビリティ3種（灯撃・灯弾・灯癒）、APシステム、回避（無敵0.30秒・ジャスト回避）、ロックオン、裏灯ゲージ、持ち運び、日時計の影判定、ヒントタイマー、UI文言差し替え、章の進行段階・フラグ・謎解き状態の管理、図鑑と目録、セーブ
  - `src/types/game.ts`：プレイヤー・敵・ボス・アビリティ・モーションセット・アイテム図鑑（条件付きフレーバーテキスト）・目録・章の進行段階・フラグ・謎解き状態・セーブデータ・調整用データ（`BalanceData`）・物語データファイルの型
  - `narrative-designer` の仕様化依頼6件はすべて `docs/spec.md` 7章で確定
  - 現行の `docs/story/data/*.json` を型に当てて確認済み（`schemaVersion` と `uiTextSwap[].condition` 以外はそのまま読み込める）

## 次にやること

1. `narrative-designer`: `docs/spec.md` 11章に沿って JSON を修正する。
   - 3ファイルの `schemaVersion` を `"1.0"` に
   - `foreshadowing.json` の `uiTextSwap[].condition` を構造化した条件式に（対応表は spec 11章）
   - （任意）ユウの台詞の `hp_below` 0.69 を 0.7 に（同じ閾値は配列順に再生する仕様にした）
   - `items.json`（型 `ItemDataFile`、白露の雫ほか）と `bestiary.json`（型 `BestiaryDataFile`、苔影・砂影・霧影・星影・守護者）を新規作成
2. `narrative-designer`: 第1章のイベント会話データ（灯ノ里・長老・栞・目録テキスト）を JSON で作成する。
3. `action-core-dev`: spec 4〜8章の数値を `src/data/balance.ts`（型 `BalanceData`）に定数化し、プレイヤーの3D移動と追従カメラを実装する。アクションは `MotionSet<PlayerActionId>` として作り、ユウ・白の母と共有できるようにする。続いてロックオン・攻撃・回避・AP。
4. `world-ui-dev`: 最初のエリアの3D背景と基本HUD（HP・AP）を作る。UI文言はキー参照（spec 7.5）にする。
5. `qa-balancer`: テスト基盤（例: Vitest）を導入し、ビルド確認と「物語 JSON が型に合うか」のテストを自動化する。

## 既知の問題・メモ

- `npm run build` で three.js を含むチャンクが 500kB を超える警告が出る（動作には影響なし。必要になったらコード分割を検討）。
- テストランナーは未導入。
- `docs/story/data/*.json` はまだ `schemaVersion: 0.1-draft`。`foreshadowing.json` の `condition` が文字列のままなので、修正されるまで `ForeshadowingDataFile` 型では読み込めない。
- JSON を型付きで読み込むとき、`import` した JSON は文字列リテラル型にならない。実行時の検証関数か、`as const satisfies` で型付けした TS 定数への変換が必要（`action-core-dev` / `qa-balancer` で方式を決める）。
- spec の数値はすべて初期値（未調整）。敵ID（`enemy.koke_kage` など）は仮で、`bestiary.json` 作成時に `narrative-designer` と合わせる。
- `world-ui-dev` 向けメモ: 浄化済みエリアの彩度を下げる演出、会話ウィンドウの鏡文字（左右反転）表示オプションが必要。
