# oh-my-antigravity (OmA)

[![Version](https://img.shields.io/badge/version-0.9.2--agy.2-0d8a83)](https://github.com/sibero80/oh-my-antigravity/releases/tag/v0.9.2-agy.2)
[![Checks](https://img.shields.io/github/actions/workflow/status/sibero80/oh-my-antigravity/version-check.yml?branch=agy-native&label=checks)](https://github.com/sibero80/oh-my-antigravity/actions/workflows/version-check.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](../LICENSE)

[English](../README.md) | [한국어](./README_ko.md) | **日本語** | [Français](./README_fr.md) | [中文](./README_zh.md) | [Español](./README_es.md)

Antigravity CLI (`agy`) のネイティブプラグインです。セッションを、役割で分かれた構造化エンジニアリングワークフローに変えます。14 の専門エージェント、56 の skills、ファイルベースの共有状態、明示的な承認ゲート、検証に裏付けられた完了判定を提供します。

> [!NOTE]
> このページは翻訳された要約です。常に最新で正となるのは [英語 README](../README.md) です。コマンド一覧、hooks、移行、トラブルシューティングの完全な表はそちらにあります。

これは upstream **v0.9.2** を基にした [oh-my-antigravity](https://github.com/Joonghyun-Lee-Frieren/oh-my-antigravity) の fork です。upstream は別設計の v1.x 系に進んでいるため、このブランチは 0.9.2 のワークフロー契約を維持します。

## インストール

**Antigravity CLI 1.5.21+** (`agy --version`) と **Node.js 20+** が必要です (learn hook は Node 上で動作し、無い場合は fail-open して通知だけが失われます)。

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity
```

将来のデフォルトブランチ変更に追従しないようブランチを固定する場合は、tree URL を使います。

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity/tree/agy-native
```

読み込まれたことを確認します。

```bash
agy plugin list
# - oma (enabled, 0.9.2-agy.2)
#     Components: 56 skills, 14 agents, 1 rule, 1 hook
```

以前に Gemini CLI 拡張をインポートしている場合は、skills と agents が二重にロードされないよう先に削除してください。

```bash
agy plugin uninstall oh-my-antigravity
```

セッションを開いて実行します。

```text
/oma-status
/oma-team-assemble "health エンドポイントを追加し、テストで検証する"
```

チーム編成は自律実行の前に承認ゲートで停止します。監視なしで納品する場合は次のとおりです。

```text
/oma-goal "依頼された変更を実装し、テストを更新し、受け入れ条件を検証する"
```

更新はインストールコマンドの再実行です。`agy plugin list` に `oma` エントリが 1 つだけ表示されるはずです。無効化・削除は `agy plugin disable oma` / `agy plugin uninstall oma` で行います。

## 0.9.2-agy.2 の新着

- **agy ネイティブプラグイン**: ルートの `plugin.json` と `hooks.json` により、`agy plugin install` が OmA を一級プラグインとして読み込みます (56 skills、14 agents、1 hook、1 rule)。
- **コマンドは skills**: `/oma:x` はすべて `/oma-x` になり、`protocols/oma/*.toml` から `npm run build:skills` で生成されます。失われる機能はありません。
- **root コンテキストではなくルール**: 常時有効なコンテキストは `rules/oma-core.md` に生成され、agy のルール予算内で 1 回だけ読み込まれます。
- **ネイティブイベント上の hooks**: learn-signal は `PreInvocation` で非ブロッキングのメッセージとして動作します。`BeforeModel` ルーターは廃止されました。
- **モデル ID ではなく tier**: 日付入りモデル ID は固定せず、lane は `pro` / `flash` / `inherit` を使います。

## 概要

| 項目 | 内容 |
| --- | --- |
| 提供形態 | Antigravity CLI ネイティブプラグイン (`plugin.json` + `hooks.json`)。`gemini-extension.json` は旧来のマーカーとして残存 |
| 主要構成 | `rules/`、`agents/`、`skills/`、`protocols/`、`context/`、`hooks/` |
| 主な用途 | 計画 -> 実行 -> レビューのループを必要とする複雑な実装タスク |
| 操作面 | `/oma-*` のスラッシュ skill (移行した 45 コマンド) + 11 の保持 skill (`oma-plan` を含む) + ネイティブ subagent 委譲 |
| モデル戦略 | `/oma-model` は助言のみ。`pro` tier はネイティブ Orchestrator の Planner ロール、`flash` tier は Executor ロールを示し、実際のモデルは `/model` が決めます |

## モデルと effort はネイティブ機能

- モデルと effort は OmA ではなくネイティブ Orchestrator が決めます。`/oma-model` と `/oma-reasoning` は OmA の意図をその設定に写像し、ずれを報告します。
- 有効な effort 名は `low`、`medium`、`high`、`xhigh`、`max` です。すべてのモデルがすべてのレベルを公開するわけではありません。
- `/effort` と `--effort` では Orchestrator を調整できません。role ごとに `/model` 内で設定します。
- agy にはエージェント単位の effort がないため、OmA の teammate 上書きは実行時の設定ではなく姿勢の指定です。

## コマンド名の変更

意図的な名前変更は `/oma:<name>` -> `/oma-<name>` のみです。agy の skill はスラッシュで呼び出すためです。`.omg/`、`oma-*` エージェント、`OMG_*` 環境変数、`.omg/state/` 配下の状態スキーマは変更していません。

保持 skill は名前を変えていません: `/plan`、`/oma-plan`、`/execute`、`/prd`、`/ralplan`、`/research`、`/deep-dive`、`/blueprint`、`/ultragoal`、`/context-optimize`、`/learn`。`plan` と `learn` は agy のネイティブコマンドでもあり、素の名前ではネイティブが優先されます。OmA の挙動が欲しいときは `/oma-plan` と `/oma-learn` を使ってください。

## ドキュメント

- [インストール](./guide/installation.md)
- [コンテキストエンジニアリング](./guide/context-engineering.md)
- [エージェントチーム編成](./guide/agent-team-assembly.md)
- [メモリ管理](./guide/memory-management.md)
- [フックエンジニアリング](./guide/hook-engineering.md)
- [ヘッドレス実行](./guide/headless.md)
- [agy フェーズ 0 の調査結果](./specs/agy-findings.md)
- [履歴](./history.md)

## ライセンス

MIT
