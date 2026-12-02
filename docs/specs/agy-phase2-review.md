# Phase 2 review: native agy capabilities (1.5.21)

Date: 2026-12-02
Runtime: Antigravity CLI `1.5.21` (latest at review time; `agy changelog` starts at 1.5.21)
Scope: skills, hooks, subagents, model names, effort levels, and native commands that OmA should lean on.

This review re-checks the Phase 2 decisions against Google's current public documentation. It is evidence for the fixes in the same commit, not a change to the workflow contract.

## Sources

- Models and Orchestrator: https://antigravity.google/docs/models
- Effort: https://antigravity.google/docs/cli/commands/effort
- Custom subagents: https://antigravity.google/docs/subagents
- Agents panel: https://antigravity.google/docs/cli/commands/agents
- Skills: https://antigravity.google/docs/skills
- Hooks: https://antigravity.google/docs/hooks
- Slash command catalog: https://antigravity.google/docs/slash-commands
- Installed binary release notes: `agy changelog` (authoritative for 1.5.21-only behavior)

## Confirmed native facts

### Models

The reasoning model roster has moved on from "Pro/Flash family". Current selectable models are **Gemini 4 Neon**, **Gemini 4 Carbon**, **Gemini 4 Hydrogen**, **Gemini 4 Argon**, older Flash/Pro rows, and **Claude Sonnet 5.5 / Opus 5.5** (plan-dependent). "Pro" and "flash" survive only as **agent definition tiers**, not as model names.

Orchestrator pairs two roles in one conversation:

| Role | Responsibility | Supported models (current) |
| --- | --- | --- |
| Planner | Explore, plan, review progress | Gemini 4 Neon (default), Gemini 4 Carbon, Claude Opus 5.5 |
| Executor | Search, edit, build, test | Gemini 4 Hydrogen (default), Gemini 4 Neon, Claude Sonnet 5.5 |

- Gemini Enterprise fixes Orchestrator to Carbon (High) + Hydrogen (High).
- In the CLI, `/model` -> Orchestrator selects Planner, and since 1.5.14 Tab selects Executor plus per-role effort.
- Same model and same effort in both roles runs single-agent (1.5.17).
- `agy models` is the authoritative list for the signed-in account.

### Effort

- Valid names: `low`, `medium`, `high`, `xhigh`, `max`.
- Not every model exposes every level. Most adjustable models offer low/medium/high; Neon and Hydrogen add `xhigh` ("Extra" in the selector); `max` exists only where the model publishes a max variant (custom models accept `xhigh`/`max` since 1.5.20).
- `/effort <level>` persists a session default; `--effort` overrides one invocation; `agy -p "/effort"` prints the active model's adjustable levels.
- **Orchestrator effort is not adjustable through `/effort`/`--effort`** — it is set per role inside `/model`. Default planner/executor effort is `high` when available (1.5.15).
- There is **no per-agent effort field**. OmA teammate effort overrides therefore describe posture, not a runtime setting.

### Subagents and custom agents

Frontmatter accepted for custom agents (plugin agents live in `agents/`; workspace/global agents are `agents/<name>.md` or `agents/<name>/agent.md`):

| Field | Default | Notes |
| --- | --- | --- |
| `name`, `description` | required | Planner uses description to decide delegation |
| `model` | `inherit` | `inherit`, `flash`, `pro`; not a model ID |
| `tools` | `[]` | Exact tool names; misspelled names can hang the subagent (documented known issue) |
| `mainAgent` | `true` | Selectable as primary agent in `/agents` |
| `subagent` | `true` | Invocable through `invoke_subagent` |
| `commandExecutionPolicy` | `sandbox` | `off`, `auto`, `eager`, `sandbox` |
| `mcpServers`, `skills`/`plugins` | `[]` | Per-agent MCP servers and skill paths |

- `invoke_subagent` takes `Subagents[]` with `Prompt`, `Role`, `TypeName`, and optional `Workspace` (`inherit`, `branch`, `share`).
- Built-in subagents: `research`, `browser`, `self`. Nesting depth is capped at 10; permissions bubble to the parent.
- Agent switching forks the conversation; `/agents` also monitors, inspects, and kills background subagents (Alt+J teleports to the next approval).

### Skills

- `SKILL.md` frontmatter supports only `name` and `description`. There is no model, effort, or tool-restriction field for skills.
- Every skill becomes a slash command automatically; `/skills reload` picks up edits without a restart.
- Versioned skill directories load only the `stable` or highest SemVer version (1.5.21).

### Hooks

- Events: `SessionStart`, `PreInvocation`, `PostInvocation`, `PreToolUse`, `PostToolUse`, `Stop`.
- `PreToolUse` decisions: `allow`, `auto_approve`, `deny`, `ask`, `force_ask`, `deny_unless_prior_grant`; plus `overwrite` (shallow merge into args) and `permissionOverrides`.
- `PreInvocation`/`SessionStart` can inject `systemMessage`/`userMessage` steps; **injected steps persist in history**, so inject only when content changes.
- `PreInvocation` can terminate before the model call via `terminationBehavior: "terminate"` plus an `errorMessage`.
- `PostInvocation` can return `terminate` or `force_continue`.
- `Stop` can return `{"decision":"continue"}`; it must also account for `fullyIdle` (background tasks may still run) and `continuationActive`.
- `PostToolUse` output is `{}` in the web contract, but 1.5.21 added `overwriteResult` and honors plugin `additional_context`. The web doc lags the binary here.

### Native commands worth deferring to

| Native | OmA relationship |
| --- | --- |
| `/model` (Orchestrator), `/effort`, `/usage`, `/statusline`, `/context` | Authoritative runtime state; OmA reports, never overrides |
| `/plan` | Native plan artifact; OmA keeps its own task graph/state |
| `/goal` | Native autonomous loop; OmA keeps gates/checkpoints |
| `/grill-me` | Native one-question interview; OmA interview persists answers into state |
| `/boost`, `/swarm`, `/teamwork` | Native multi-agent pipelines; operator-invoked options, never auto-started |
| `/run-workflow` | Native dynamic workflows (Python orchestration of agents) |
| `/agents`, `/tasks` | Live subagent and background-task monitoring |
| `/learn` | Native rule/skill proposal loop; OmA learn hook complements it |
| `/agy-customizations` | Authoritative, version-matched customization schema reference |
| `/hooks`, `/skills`, `/plugin` | Native inspectors/managers for the same assets OmA ships |
| `/btw`, `/codesearch` | Read-only side question and code search without polluting the lane |
| `/antigravity-guide` | Native product/CLI help |

## Findings

| ID | Area | Finding | Severity | Action |
| --- | --- | --- | --- | --- |
| F1 | Effort | `/oma-reasoning` listed only `low/medium/high/xhigh`, missing `max`, and implied runtime control of teammate effort | High | Fixed: added `max`, availability caveat, advisory boundary |
| F2 | Models | `/oma-model` and README mapped lanes to "Pro-family" and "Flash-family" models; that roster no longer exists | High | Fixed: role-based Planner/Executor wording plus current families |
| F3 | Orchestrator | Docs did not say `/effort` cannot adjust Orchestrator | Medium | Fixed in model/reasoning guidance |
| F4 | Delegation | `team-assemble` assigned "model tiers" as if they selected Orchestrator models | Medium | Fixed: tiers apply to agent definitions; lane models are chosen in `/model` |
| F5 | Delegation | `team-assemble` referenced a `run_workflow` tool; native mechanism is `/run-workflow` | Medium | Fixed: correct native name, keep never-auto-start rules |
| F6 | Delegation | Native built-in `research` subagent was unused for codebase sweeps | Low | Adopted as an optional front for `oma-researcher` |
| F7 | Native skills | `/boost`, `/grill-me`, `/teamwork` overlaps were undocumented | Medium | Added boundaries where they matter (consensus, interview, team) |
| F8 | Doctor | `/oma-doctor` still checked `GEMINI.md`, `commands/oma`, `v0.38.0+`, `gemini extensions`, and `/memory inbox` | High | Rewritten to agy assets, `1.5.21+`, `agy plugin`, native inspectors |
| F9 | Doctor/status | Both recommended `OMG_MODEL_ROUTING_TRACE=1`, which is a no-op after the router retired | High | Removed; point to `/model`, `/effort`, `/usage` |
| F10 | Hooks | `hooks.toml` listed only `allow/deny/ask` decisions and no `overwrite`/`permissionOverrides` | Medium | Completed the contract |
| F11 | Hooks | Guide said `PostInvocation` fires "after tool calls finish"; it fires after each model invocation | Medium | Corrected |
| F12 | Hooks | No warning that injected steps stay in history; `Stop` guard omitted `fullyIdle` | Medium | Added |
| F13 | HUD | Claimed "Gemini Extensions cannot patch terminal statusline hooks"; native `/statusline` now exists | Low | Reworded to "user-owned, OmA does not overwrite" |
| F14 | Workspace | Worktree guidance keyed off "Gemini CLI v0.36.0+" | Low | Reworded to native subagent workspaces |
| F15 | Plan | Referenced `GEMINI_PLANS_DIR` | Low | Replaced with `/plan` reference |
| F16 | Memory | Treated `/memory inbox` as an existing native surface | Low | Replaced with native `/learn` proposals |
| F17 | Ultragoal | Called `/goal` "Gemini CLI's native" and still showed `/oma:goal` | Low | Corrected (skills already normalized the rename) |

## Leverage decisions

**Adopted now (no contract change)**

- Native Orchestrator as the only model-selection surface; OmA stays advisory.
- `max` effort plus honest per-model availability, and the Orchestrator exception.
- `/run-workflow` for parallel research fan-out when the agent can invoke it.
- Native `research` subagent for codebase sweeps, with `oma-researcher` owning synthesis and handoff.
- `/boost` as an operator option for hard problems; OmA consensus still produces the decision record.
- `/grill-me` named as the lightweight interview; OmA interview remains the stateful one.
- `/learn`, `/agy-customizations`, `/hooks`, `/skills`, `/plugin`, `/usage`, `/statusline`, `/context`, `/btw`, `/codesearch` referenced where they replace guesswork.

**Deliberately not adopted**

- **Per-agent `model: pro|flash`.** It is supported, but it would silently change cost and override a user's primary-agent choice. Agents keep the `inherit` default; `model.json` remains intent, not enforcement.
- **`tools:` allow-lists.** The documented misspelling hang risk plus the need to enumerate every read/test tool makes this too sharp an edge for a minimal review. Candidate for a future opt-in.
- **`commandExecutionPolicy` changes.** No workflow reason to loosen the sandbox default.
- **New hook events (`SessionStart`, `PostToolUse`).** The learn signal works on `PreInvocation`; adding hooks would expand surface without a demonstrated failure.
- **Delegating the pipeline to `/teamwork`, `/boost`, or `/swarm`.** OmA's essence is its own state, gates, and verification ledger. Those are operator-invoked accelerators, not replacements.

## Verification

- `agy plugin validate . --strict`
- `node scripts/build-skills.mjs --check`
- `npm test` (version, skills, generated, package)
