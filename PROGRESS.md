# PROGRESS.md

> セッション開始時はこのファイルだけを最初に読むこと。タスクを完了するたびに更新すること。

最終更新: 2026-12-02

## 現在の状態

初期セットアップ完了。`npm run dev` で3DS風の低解像度（400×240）テストシーン（地面＋回転するローポリのプレイヤー仮モデル）が表示される。

## 完了したタスク

- [x] Vite（Vanilla TypeScript テンプレート）でプロジェクトを初期化
- [x] Three.js（`three`）と型定義（`@types/three`）を導入
- [x] `src/main.ts` に動作確認用の最小3Dシーンを作成
- [x] `CLAUDE.md` / `PROGRESS.md` を作成
- [x] `.claude/agents/` にサブエージェント5種を定義
  - `narrative-designer`（opus）/ `game-architect`（sonnet）/ `action-core-dev`（sonnet）/ `world-ui-dev`（sonnet）/ `qa-balancer`（haiku）
- [x] 担当ディレクトリの雛形を作成（`docs/story/`, `src/types/`, `src/core/`, `src/entities/`, `src/scene/`, `src/ui/`, `tests/`）
- [x] `npm run build` の成功を確認

## 次にやること

1. `narrative-designer`: テーマ・世界観・起承転結プロットを `docs/story/` に作成し、伏線表 `docs/story/foreshadowing.md` を用意する。
2. `game-architect`: `docs/spec.md` にバトル仕様・ステータス・データ構造を定義し、`src/types/` に型を作る。
3. `action-core-dev`: プレイヤーの3D移動と追従カメラを実装する。
4. `world-ui-dev`: 最初のエリアの3D背景と基本HUD（HP表示）を作る。
5. `qa-balancer`: テスト基盤（例: Vitest）を導入し、ビルド確認を自動化する。

## 既知の問題・メモ

- `npm run build` で three.js を含むチャンクが 500kB を超える警告が出る（動作には影響なし。必要になったらコード分割を検討）。
- テストランナーは未導入。
