# PROGRESS.md

> セッション開始時はこのファイルだけを最初に読むこと。タスクを完了するたびに更新すること。

最終更新: 2026-12-02

## 現在の状態

初期セットアップ完了。`npm run dev` で3DS風の低解像度（400×240）テストシーン（地面＋回転するローポリのプレイヤー仮モデル）が表示される。
ストーリー（全4章プロット）・伏線表・各章の謎解き仕様を `docs/story/` に作成済み（構造化データは `docs/story/data/`、スキーマは暫定）。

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

## 次にやること

1. `game-architect`: `docs/spec.md` にバトル仕様・ステータス・データ構造を定義し、`src/types/` に型を作る。あわせて `docs/story/data/*.json` の暫定スキーマを型に落とし込む（不一致があれば `narrative-designer` が JSON 側を修正）。
   - `narrative-designer` からの仕様化依頼:
     - 光源と影の向きの判定（2章・日時計。6方向の離散判定で可）
     - 表／裏の2レイヤー世界切り替え（3章・4章。足場・敵の見た目・台詞をレイヤーごとに持つ）と灯ゲージ
     - 持ち上げて運ぶアクション（2章）
     - ヒントタイマー（経過秒数と失敗回数でヒント段階を進める）
     - UI文言の定数化とフラグによる差し替え（`flag.truthRevealed` で「浄化完了」→「上書き完了」など）
     - ボス `ユウ` がプレイヤーと同じモーションセットを使える構造
2. `narrative-designer`: 第1章のイベント会話データ（灯ノ里・長老・栞・目録テキスト）を JSON で作成する。
3. `action-core-dev`: プレイヤーの3D移動と追従カメラを実装する。
4. `world-ui-dev`: 最初のエリアの3D背景と基本HUD（HP表示）を作る。
5. `qa-balancer`: テスト基盤（例: Vitest）を導入し、ビルド確認を自動化する。

## 既知の問題・メモ

- `npm run build` で three.js を含むチャンクが 500kB を超える警告が出る（動作には影響なし。必要になったらコード分割を検討）。
- テストランナーは未導入。
- `docs/story/data/*.json` のスキーマは `docs/spec.md` 未作成のため暫定（`schemaVersion: 0.1-draft`）。
- `world-ui-dev` 向けメモ: 浄化済みエリアの彩度を下げる演出、会話ウィンドウの鏡文字（左右反転）表示オプションが必要。
