# CLAUDE.md

3DS風の3DアクションRPGを **TypeScript + Vite + Three.js** で開発するプロジェクトです。

## 最重要ルール

1. **セッション開始時は `PROGRESS.md` のみを最初に読むこと。** 他のファイルは、作業に必要になった時点で必要な分だけ読む（コンテキスト節約のため）。
2. **タスクを1つ完了するごとに、必ず `PROGRESS.md` を更新すること。** 「完了したこと」「次にやること」「既知の問題」を最新に保つ。

## 技術スタック

- TypeScript（`strict` 相当の型チェックは `tsc` で実施）
- Vite（Vanilla TypeScript テンプレート）
- Three.js（`three` / `@types/three`）

## コマンド

| コマンド | 内容 |
| --- | --- |
| `npm install` | 依存関係のインストール |
| `npm run dev` | 開発サーバー起動（http://localhost:5173） |
| `npm run build` | 型チェック（`tsc`）＋本番ビルド |
| `npm run preview` | ビルド結果のプレビュー |
| `npm test` | テストの型チェック＋自動テスト（Vitest、`tests/`） |

## ディレクトリ構成と担当サブエージェント

| パス | 内容 | 担当 |
| --- | --- | --- |
| `docs/story/` | 世界観・プロット・伏線管理・謎解き設計・会話データ | `narrative-designer` |
| `docs/spec.md` | バトル仕様・ステータス・データ構造の仕様書 | `game-architect` |
| `src/types/` | 共有型定義 | `game-architect` |
| `src/core/` | ゲームループ、入力、3D移動、カメラ、ロックオン、攻撃・回避 | `action-core-dev` |
| `src/entities/` | プレイヤー・敵・敵AI・ギミック | `action-core-dev` |
| `src/scene/` | 3D背景、ライティング、エフェクト | `world-ui-dev` |
| `src/ui/` | HUD、会話ウィンドウ、図鑑UI | `world-ui-dev` |
| `tests/` | ビルド確認、進行不能バグ・ダメージバランス検証 | `qa-balancer` |

サブエージェント定義は `.claude/agents/` にあります。各エージェントは自分の担当パス以外を原則編集しません。担当外の変更が必要なときは、担当エージェントへの依頼内容を `PROGRESS.md` に書き残してください。

## 開発の流れ

1. `narrative-designer` が物語・謎解き・会話を設計し、構造化データ（JSON）として出力する。
2. `game-architect` が仕様と型（`src/types/`）を確定させる。
3. `action-core-dev` と `world-ui-dev` が型に沿って実装する。
4. `qa-balancer` がビルドと進行・バランスを検証し、問題を `PROGRESS.md` に記録する。

## 3DS風の表現方針

- 内部解像度は低め（例: 400×240）で描画し、拡大表示してドット感を残す。
- ローポリ・フラットシェーディング・フォグで奥行きを演出する。
- 外部アセットに頼りすぎず、可能な範囲でコード生成のジオメトリ・テクスチャを使う。

## コーディング規約

- 型は `src/types/` に集約し、`any` は使わない。
- マジックナンバー（ダメージ倍率、速度など）は定数またはデータファイルに切り出す。
- コミット前に `npm run build` が通ることを確認する。
