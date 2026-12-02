# PROGRESS.md

> セッション開始時はこのファイルだけを最初に読むこと。タスクを完了するたびに更新すること。

最終更新: 2026-12-02（第1章の物語テキストと会話UI）

## 現在の状態

初期セットアップ完了。`npm run dev` で3DS風の低解像度（400×240）テストシーン（地面＋回転するローポリのプレイヤー仮モデル）が表示される。
ストーリー（全4章プロット）・伏線表・各章の謎解き仕様を `docs/story/` に作成済み（構造化データは `docs/story/data/`）。
バトル・成長・進行管理の仕様（`docs/spec.md`）と共有型（`src/types/game.ts`）を確定済み。物語 JSON のスキーマは 1.0 として型に合わせた（JSON 側の小修正待ち）。
**第1章が導入から結びまで通しで遊べる。** `npm run dev` でタイトル →（灯ノ里）成人の儀・長老の見送り・里の子の問い →（苔の谷）到着・根の碑の調査・大根が持ち上がる →（大根の洞）守護者戦前の会話 → 根の翁戦 → 真実の断片①の映像 → 灯台の点灯（画面の彩度が落ちる）→ 第1章 完。M キーでいつでも記録（アーカイブ）画面を開ける。
物語を飛ばして守護者戦だけを遊ぶときは `?skipStory` を付ける（例: http://localhost:5173/?skipStory）。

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

- [x] `action-core-dev` / `world-ui-dev`: 第1章のフィールドと基本バトルシステム（MVP）を実装（2026-12-02）
  - `src/data/balance.ts`：spec 4〜6章の数値を `BalanceData` として定数化（未実装アクションは仮値）。spec にない値（歩行速度・ジャンプ・マウス感度・根の翁のAI）は `MOVEMENT` / `CAMERA_EXTRA` / `NENOOKINA_*` に「仮」として分離
  - `src/data/arena_ch1.ts`：アリーナの配置（床半径・柱・大根・洞の位置）。当たり判定と描画の両方が読む
  - `src/core/`：60Hz 固定ステップの戦闘ループ（`battle.ts`）、キーボード＋マウス／ゲームパッド入力と先行入力（`input.ts`）、三人称カメラ（追従・自動回り込み・壁めり込み防止・ロックオン時の回り込み、`camera.ts`）、ロックオン（スコア選択・切替・距離/視線での解除・撃破後の移行、`lockOn.ts`）、ダメージ式（`damage.ts`）
  - `src/entities/player.ts`：WASD 移動（ロックオン中は旋回移動）、ジャンプ、通常攻撃3段コンボ（キャンセル区間・踏み込み・3段目後の0.5秒）、灯撃（スーパーアーマー）・灯弾（ロックオン追尾）・灯癒（詠唱中断あり）、AP（ヒット・撃破・ジャスト回避で増加、戦闘中/非戦闘の自然回復、不足時は不発）、回避ロール（無敵 0.05〜0.35秒・ジャスト回避で AP+15 と 0.5倍速スロー）、被弾硬直と被弾後無敵
  - `src/entities/bossNenookina.ts`：根の翁の状態機械（咆哮→待機→接近→攻撃→怯み→撃破）。接近攻撃 `root_sweep`（扇形の予兆）、予兆付き範囲攻撃 `root_burst`（プレイヤー周囲に円の予兆→根が噴出。HP50%未満で数が増え予兆が短くなる）。`guard_hollow`（洞から7m以上離れず、遠い相手には洞の前へ戻って範囲攻撃）と `body_block`（洞の方向への攻撃を体で受け、被ダメ1.5倍）で伏線F06を表現。台詞は `bosses.json` から実行時に検証して読み込む
  - `src/scene/`：400×240 の低解像度描画。石畳の円形舞台（1ドローコール）、光る紋様、柱6本（うち2本は折れている）、外周の石垣、大根と洞（奥に眠る小さな影）、樹冠・森のシルエット・星空・立ちのぼる光の粒、月光＋ランタンの暖色光。プレイヤー（フード・マント・ランタン）と根の翁（幹の胴・苔の冠・枝の腕・根の脚）の仮モデルとポーズ、攻撃の予兆・根の噴出・ランタンの軌跡・火花・魔法弾・回復・回避の残像・ジャスト回避の波紋
  - `src/ui/`：HP/AP ゲージ（遅れて減る帯・HP低下の点滅・AP不足の赤点滅）、アビリティパレット（キー・AP消費・クールダウン）、ロックオンマーカー（頭上の菱形）、ボスHP（50%の目盛り・フェーズ2で色変化）、ダメージ数字、台詞字幕（鳴き声表示）、開始・勝利・敗北画面。文言は `text.ts` のキー参照（spec 7.5）
  - `src/types/battle.ts`：core → scene/ui の状態（`BattleView`）とイベント（`BattleEvent`）、アリーナ配置、仮ルールの型を追加
  - `tsconfig.json` に `resolveJsonModule` を追加（`docs/story/data/*.json` を import するため）
  - ヘッドレスブラウザで移動・ロックオン・コンボ・灯撃・灯弾・灯癒・回避・ボスの両攻撃・撃破・リトライが動くことを確認

- [x] `narrative-designer` / `world-ui-dev`: 第1章の物語テキストと会話UIを実装（2026-12-02）
  - `src/data/chapter1_story.ts`（narrative-designer）：第1章の会話シーン7つ（成人の儀・里の子の問い・谷への到着・根が持ち上がる・守護者戦の前・戦闘後の断片・灯台点灯）、選択肢2か所（フラグで記録画面の文が変わる）、石碑3つ（灯守りの碑・根の碑・苔に埋もれた碑。うち2つは任意）、アイテム図鑑5件（導きの灯・白露の雫・栞の頁・黒い硝子のかけら①・翁の苔玉）、目録2件（苔影・根の翁）、真実の断片1件、記録画面の項目16件（世界4・人物4・手記8）、章の進行台本。伏線 F01〜F06・F10 を仕込み、回収後の文は `variants`（`flag.truthRevealed` など）に記述済み
  - `src/types/story.ts`（新規）：会話シーン（行・選択肢・イベント・条件分岐）、石碑（`Stele` + 場所・読後の会話）、記録画面の項目、断片、章の進行台本の型。行・イベント・アイテム・目録・条件式は `game.ts` の型をそのまま使用
  - `src/types/game.ts`：`KnownFlagId` に `flag.ch1.askedAboutBeasts` / `flag.ch1.answeredNight` / `flag.ch1.readHimoriStele` を追加（`docs/spec.md` 8.2 の表にも追記）
  - `src/core/story.ts`（新規）：`StoryProgress`（フラグ・章の段階・所持品・目録・既読の石碑・断片、`Condition` と `FlavorText` の評価）と `StoryDirector`（進行台本を順に実行。表示は `StoryPresenter`、戦闘は `BattleHost` に任せる）
  - `src/ui/storyUi.ts` + `story.css`：会話ウィンドウ（文字送り・句読点の間・話者名・鳴き声/心の声/地の文の見分け・選択肢）、場所の見出し、場面の2D背景（灯ノ里・苔の谷・大根・灯台）、断片の映像（暗い空と星）、石碑調査モーダル（縦書きで1文字ずつ彫り出す・鏡文字と「水面に映す」切り替え対応）、タイトル、章の終わり、入手・記録の通知。キーボード（Enter/Space/J/Z・↑↓・M）、クリック、ゲームパッド（A/B/十字/Select）対応。会話中のキーは戦闘入力に流さない
  - `src/ui/archive.ts` + `archive.css`：記録画面（世界・人物・手記・石碑・図鑑・目録・断片の7タブ）。未入手は「？？？」、新しい／書き換わった項目に印。裏灯中は目録に本当の名が透ける（spec 9.2）。伏線IDは画面に出さない
  - `src/main.ts`：会話・石碑・記録画面が開いている間は戦闘を止める。物語中の勝利は字幕が終わってから戦闘後の会話へ進む（リトライさせない）。`flag.ch1.beaconLit` でキャンバスの彩度を下げる
  - `src/ui/hud.ts`：会話中は HUD を隠す（`setVisible`）、勝利画面のリトライ案内の出し分け、字幕が終わったかの判定
  - `docs/story/foreshadowing.md`：「第1章の設置箇所（実装テキスト）」を追加
  - ヘッドレスブラウザでタイトルから第1章の終わりまで通しで進み、選択肢・石碑・入手・目録登録・記録画面が動くこと、コンソールエラーがないことを確認

## 次にやること

1. `game-architect`: 今回追加した `src/types/battle.ts` をレビューし、spec に未定義だった値を追記する。
   - 歩行速度 5.0m/秒、旋回 720°/秒、ジャンプ初速 8・重力 25、灯撃の持続 0.10秒・ヒットストップ 0.10秒、灯弾のヒットストップ 0.03秒（`src/data/balance.ts` の「仮」）
   - 根の翁の攻撃（`NENOOKINA_MOTIONS`）と AI（`NENOOKINA_AI`）の数値を spec 4.6 に表として追加
   - ボスの攻撃モーションを `BalanceData` に含めるか（今は `BalanceData` の外の定数）
2. `narrative-designer`: `bosses.json` の根の翁に、実装した範囲攻撃 `root_burst`（地面の予兆のあと根が噴き出す）を behaviors として追記する。`moss_spores`（視界を曇らせる胞子）は未実装。
3. `narrative-designer`: `docs/spec.md` 11章に沿って JSON を修正する。
   - 3ファイルの `schemaVersion` を `"1.0"` に
   - `foreshadowing.json` の `uiTextSwap[].condition` を構造化した条件式に（対応表は spec 11章）
   - （任意）ユウの台詞の `hp_below` 0.69 を 0.7 に（同じ閾値は配列順に再生する仕様にした）
   - `items.json`（型 `ItemDataFile`、白露の雫ほか）と `bestiary.json`（型 `BestiaryDataFile`、苔影・砂影・霧影・星影・守護者）を新規作成
4. ~~`narrative-designer`: 第1章のイベント会話データ~~ → `src/data/chapter1_story.ts` として作成済み。`items.json` / `bestiary.json` を作るときは、ここの第1章分（`ITEMS` / `BESTIARY`）を正本として移すか、TS を正本にするかを `game-architect` と決める。
   - `game-architect`: `src/types/story.ts`（会話シーン・石碑・記録画面・進行台本の型）をレビューし、spec に「会話データ」の節を足す。`ArchiveEntry` の `unlock` に「石碑を読んだ」「シーンを見た」条件（`Condition` の新しい種類）があると、`flag.ch1.readHimoriStele` のようなフラグを減らせる。
5. `action-core-dev`: 第1章の通常の敵（苔影）と謎解き「根に水を還す」（spec 8.3 の状態判定）を実装し、アリーナの手前に苔の谷のフィールドをつなぐ。ボスの `moss_spores` と、ユウ用に `Player` をAIから操作できる入力インターフェースを用意する。
6. `world-ui-dev`: 苔の谷のフィールド背景（今は会話シーンの2D背景で代用）、効果音・ヨルの子守歌（`sfx.lullaby_humming`）。`uiTextSwap` による文言差し替えを `src/ui/text.ts` に組み込む（`StoryProgress.evaluate` が使える）。
   - `action-core-dev` の謎解き「根に水を還す」ができたら、進行台本の `ev.ch1.root_rises`（語りによる代替）を謎解きの成功イベント（`onSolvedEvents`）に置き換える。石碑は台本の順ではなく、フィールドで近づいて「調べる」から `StoryUi.showStele` を呼ぶ形にする。
7. `qa-balancer`: 根の翁の撃破時間（目安3〜5分）と被ダメージを実機で検証する。テスト基盤（例: Vitest）を導入し、ビルド確認と「物語 JSON が型に合うか」のテストを自動化する。

## 既知の問題・メモ

- 物語の進行・記録画面の既読・フラグは**セーブされない**（再読み込みでタイトルから）。spec 10章の `SaveData` に `StoryProgress` を載せる作業が残っている。
- 記録画面と会話は 1章分のデータ（`CHAPTER1_STORY`）だけを読む。2章以降を足すときは章ごとのデータを束ねる入れ物が必要。
- 白露の雫は入手できるが、まだ使えない（アイテム使用のUIと戦闘への組み込みが未実装）。
- 会話シーンの背景は CSS の2D背景。灯ノ里・谷・灯台の3Dシーンはまだない。

- `npm run build` で three.js を含むチャンクが 500kB を超える警告が出る（動作には影響なし。必要になったらコード分割を検討）。
- テストランナーは未導入。
- バトルMVP: ゲームパッドは標準マッピングのみ対応（未実機確認）。ポインタロックが使えない環境ではマウスでカメラを回せない（キーボード操作とロックオンは使える）。
- バトルMVP: 根の翁は洞を背に守るため、正面から攻撃するとほぼ常に `body_block`（1.5倍）になる。物語上は意図どおりだが、撃破時間が短くなりすぎないか `qa-balancer` で確認が必要。
- バトルMVP: 敵は根の翁1体のため、ロックオン対象の切り替え（Q/E・ホイール）は実装済みだが未検証。
- バトルMVP: 効果音・BGM なし。
- `docs/story/data/*.json` はまだ `schemaVersion: 0.1-draft`。`foreshadowing.json` の `condition` が文字列のままなので、修正されるまで `ForeshadowingDataFile` 型では読み込めない。
- JSON を型付きで読み込むとき、`import` した JSON は文字列リテラル型にならない。実行時の検証関数か、`as const satisfies` で型付けした TS 定数への変換が必要（`action-core-dev` / `qa-balancer` で方式を決める）。
- spec の数値はすべて初期値（未調整）。敵ID（`enemy.koke_kage` など）は仮で、`bestiary.json` 作成時に `narrative-designer` と合わせる。
- `world-ui-dev` 向けメモ: 浄化済みエリアの彩度を下げる演出、会話ウィンドウの鏡文字（左右反転）表示オプションが必要。
