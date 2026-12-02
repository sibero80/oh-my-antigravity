# oh-my-antigravity (OmA)

[![Version](https://img.shields.io/badge/version-0.9.2--agy.1-0d8a83)](https://github.com/sibero80/oh-my-antigravity/releases/tag/v0.9.2-agy.1)
[![Checks](https://img.shields.io/github/actions/workflow/status/sibero80/oh-my-antigravity/version-check.yml?branch=agy-native&label=checks)](https://github.com/sibero80/oh-my-antigravity/actions/workflows/version-check.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](../LICENSE)

[English](../README.md) | [한국어](./README_ko.md) | [日本語](./README_ja.md) | [Français](./README_fr.md) | **中文** | [Español](./README_es.md)

Antigravity CLI（`agy`）的原生插件，把会话变成结构化、按角色分工的工程工作流：14 个专家 agent、56 个 skills、基于文件的共享状态、显式审批门，以及由验证结果支撑的完成判定。

> [!NOTE]
> 本页是翻译摘要。始终最新且具有权威性的是[英文 README](../README.md)，完整的命令、hooks、迁移与故障排查表格都在那里。

本仓库是基于 upstream **v0.9.2** 的 [oh-my-antigravity](https://github.com/Joonghyun-Lee-Frieren/oh-my-antigravity) fork。upstream 已转向设计不同的 v1.x 系列，本分支保留 0.9.2 的工作流契约。

## 安装

需要 **Antigravity CLI 1.5.21+**（`agy --version`）和 **Node.js 20+**（learn hook 运行在 Node 上；缺失时 hook 会 fail-open，只会丢失提示）。

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity
```

若想固定分支、不跟随未来默认分支的变化，请使用 tree URL：

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity/tree/agy-native
```

确认已加载：

```bash
agy plugin list
# - oma (enabled, 0.9.2-agy.1)
#     Components: 56 skills, 14 agents, 1 rule, 1 hook
```

如果之前导入过 Gemini CLI 扩展，请先移除，避免 skills 与 agents 重复加载：

```bash
agy plugin uninstall oh-my-antigravity
```

打开会话后运行：

```text
/oma-status
/oma-team-assemble "添加一个 health 端点并用测试验证"
```

团队装配会在任何自主执行之前停在审批门。若需要无人值守交付：

```text
/oma-goal "实现要求的改动，更新测试并验证验收标准"
```

升级只需重新执行安装命令；`agy plugin list` 应只显示一个 `oma` 条目。禁用或移除用 `agy plugin disable oma` / `agy plugin uninstall oma`。

## 0.9.2-agy.1 更新内容

- **agy 原生插件**：根目录的 `plugin.json` 与 `hooks.json`，使 `agy plugin install` 把 OmA 作为一等插件加载（56 skills、14 agents、1 hook、1 rule）。
- **命令即 skills**：所有 `/oma:x` 变为 `/oma-x`，由 `npm run build:skills` 从 `protocols/oma/*.toml` 生成。没有丢弃任何功能。
- **规则而非根上下文**：常驻上下文生成到 `rules/oma-core.md`，只在 agy 的规则预算内加载一次。
- **基于原生事件的 hooks**：learn-signal 运行在 `PreInvocation` 上，发送非阻塞消息。`BeforeModel` 路由器已退役。
- **用 tier 而非模型 ID**：不固定任何带日期的模型 ID，lane 使用 `pro` / `flash` / `inherit`。

## 一览

| 项目 | 摘要 |
| --- | --- |
| 交付形态 | Antigravity CLI 原生插件（`plugin.json` + `hooks.json`）；`gemini-extension.json` 保留为遗留标记 |
| 核心构件 | `rules/`、`agents/`、`skills/`、`protocols/`、`context/`、`hooks/` |
| 主要用途 | 需要“规划 -> 执行 -> 审查”循环的复杂实现任务 |
| 控制面 | `/oma-*` 斜杠 skill（45 个迁移命令）+ 11 个保留 skill（含 `oma-plan`）+ 原生 subagent 委派 |
| 默认模型策略 | `/oma-model` 仅提供建议：`pro` tier 对应原生 Orchestrator 的 Planner 角色，`flash` tier 对应 Executor 角色，实际模型由 `/model` 决定 |

## 模型与 effort 属于原生能力

- 模型和 effort 由原生 Orchestrator 决定，而不是 OmA。`/oma-model` 与 `/oma-reasoning` 只把 OmA 的意图映射到这些设置并报告偏差。
- 有效 effort 名称为 `low`、`medium`、`high`、`xhigh`、`max`，但并非所有模型都开放全部级别。
- `/effort` 与 `--effort` 无法调整 Orchestrator，其 effort 需在 `/model` 中按角色设置。
- agy 没有按 agent 的 effort，因此 OmA 的 teammate override 只是姿态声明，不是运行时设置。

## 命令重命名

唯一有意的改名是 `/oma:<name>` -> `/oma-<name>`，因为 agy 的 skill 以斜杠调用。`.omg/`、`oma-*` agent、`OMG_*` 环境变量以及 `.omg/state/` 下的状态 schema 都没有变化。

保留 skill 名称不变：`/plan`、`/oma-plan`、`/execute`、`/prd`、`/ralplan`、`/research`、`/deep-dive`、`/blueprint`、`/ultragoal`、`/context-optimize`、`/learn`。`plan` 与 `learn` 同时也是 agy 原生命令，直接输入裸名时原生命令优先；需要 OmA 行为时请使用 `/oma-plan` 和 `/oma-learn`。

## 文档

- [安装指南](./guide/installation.md)
- [上下文工程](./guide/context-engineering.md)
- [Agent 团队装配](./guide/agent-team-assembly.md)
- [内存管理](./guide/memory-management.md)
- [Hook 工程](./guide/hook-engineering.md)
- [无头运行](./guide/headless.md)
- [agy 阶段 0 结论](./specs/agy-findings.md)
- [历史](./history.md)

## 许可证

MIT
