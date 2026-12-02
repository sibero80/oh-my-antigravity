# Phase 0 findings: OmA on Antigravity CLI

- **Date:** 2026-12-02
- **Repo:** `sibero80/oh-my-antigravity`, branch `agy-native`, from tag `v0.9.2`
- **Runtime:** `agy 1.5.21` (spec was written against 1.5.20), Node `v24.23.0`
- **Method:** `agy plugin validate` (incl. `--strict`), `agy plugin list --json`, `agy agents`, `agy models`, a temporary probe plugin that dumped real hook payloads during a headless `agy -p` run, the built-in `agy-customizations` / `antigravity-guide` skills, the public CLI changelog, and the reference build `upstream/main` (v1.2.1) validated in a scratch folder.

## Baseline state of v0.9.2

`agy plugin validate .` on the tag fails with one error: *"no plugin.json found ... This looks like a Gemini CLI extension"*.
`agy plugin install` + `agy plugin import gemini` already produced a working conversion
(`agy plugin list`: 45 skills, 14 agents, 1 hook), but with three defects:

1. Imported commands become skills **named after their folder**, i.e. `status`, `goal`, `plan`,
   `learn`, … — no `oma-` prefix, so they shadow/overlap native commands and the retained skills.
2. The retained `skills/*/SKILL.md` files use **TOML-style frontmatter** (`name = "plan"`), which
   agy rejects as invalid YAML. All 11 are skipped by the loader (`skills 0` in validate), and the
   duplicate names hide the loss in `agy plugin list`.
3. `hooks/hooks.json` keeps the Gemini shape (`{"hooks": {"BeforeModel": …, "AfterAgent": …}}`).
   agy loads it as **one hook literally named `hooks`** with two unknown events, so neither hook runs.

## Section 3 assumptions

| # | Assumption | Verdict | Evidence |
|---|---|---|---|
| 1 | Plugins install to `~/.gemini/antigravity-cli/plugins/<name>/` | **refuted** | Installed to `~/.gemini/config/plugins/<name>/` (`agy plugin list --json` → `path`). `~/.gemini/antigravity-cli/plugin_data/<name>` exists but holds plugin data, not code. |
| 2 | `agy plugin install <github-url>` | **confirmed** | `agy plugin install /tmp/probe-plugin` succeeded; GitHub URLs are accepted (validate fetched a `tree/<branch>` URL). Branch tree URLs work, default-branch URLs work. |
| 3 | `agy plugin import gemini` | **confirmed** | Already run in this profile; reports `Source: gemini-cli`. |
| 4 | `agy plugin validate <folder\|zip\|url\|github-tree-url>` | **confirmed** | All four forms documented by `validate --help`; directory, default URL and `tree/<branch>` URL exercised. |
| 5 | `plugin.json` needs Agent Plugins `$schema` + `extensions["com.google.antigravity"]` | **refuted** | `extensions` is not a known field; any key inside it warns `unknown field … is ignored`. The reference build's manifest is only `$schema` + `name` + `description`. |
| 6 | `name` must be lowercase kebab-case | **confirmed (by loader)** | `oh-my-antigravity` and `zz-probe` load; `omg`/`oma` fine. No warning for kebab names. |
| 7 | Fields checked: `author`, `homepage`, `repository`, `logo`, `category` | **confirmed** | Objects and strings accepted for `author`/`repository`; `category` accepted without warning; unknown top-level keys warn. Missing `version` warns ("plugin marketplace … doesn't list a plugin without one"); missing `logo` is a note, not a warning. |
| 8 | UTF-8 BOM breaks loading | **unknown** | Not exercised; avoided by generating BOM-free files. |
| 9 | `commands/` and `workflows/` are not plugin components; validator warns | **confirmed** | `⚠ commands: never loaded: plugins have no commands.` Imported commands become skills named after their folder (docs + observed import). |
| 10 | `SKILL.md` needs frontmatter `name` (matching folder) + `description` | **confirmed** | Missing/invalid frontmatter is an **error** (file skipped); `name` ≠ folder and missing `description` are warnings. |
| 11 | Skill body limit 24 KB | **confirmed** | 25,000-byte body → `⚠ … only the first 24000 are loaded`. |
| 12 | Duplicate skill names: first wins, rest dropped | **confirmed** | `agy plugin list --json` showed fewer skills than `skills/` folders after import. Prefixing command skills with `oma-` removes all duplicates. |
| 13 | `agents/*.md` with frontmatter `name` + `description`; `agent.json` ignored | **confirmed** | 14 agents counted. Missing `description` is an error; duplicate names warn. No reserved-name collision for `oma-*`. |
| 14 | Dynamic subagent definitions are Markdown, not JSON | **confirmed** | Changelog 1.1.x: dynamically defined subagents now write Markdown. |
| 15 | Rules `rules/*.md` with frontmatter `trigger`; `model_decision` needs `description`; `glob` needs `globs` | **confirmed, with a correction** | `trigger: always_on / model_decision / glob / manual` accepted. `globs` must be a **single string** (`"**/*.js,**/*.ts"`); a YAML list is an error (`cannot unmarshal !!seq into string`). Rules also load from `rules/AGENTS.md` without frontmatter. |
| 16 | `GEMINI.md` / `AGENTS.md` at plugin root are not loaded | **confirmed** | `⚠ GEMINI.md: never loaded: plugins load rules only from rules/`. A root copy makes `--strict` fail. |
| 17 | 24 KB per rule; ~20,000-token rules budget | **confirmed** | Built-in `agy-customizations` rules doc: 24,000 bytes per file, 20,000-token aggregate budget, over-budget rules demoted to path pointers. OmA's always-on text is ~7.4 KB, far below both. |
| 18 | `hooks.json` at plugin root only | **confirmed** | `⚠ hooks/hooks.json: never loaded: plugin hooks are read only from hooks.json at the plugin root`. |
| 19 | Hook shape: named hooks at top level, each with event arrays | **confirmed** | `{"<hook-name>": {"<Event>": [...]}}`. A top-level `"hooks"` key loads as a single hook named `hooks` (changelog confirms). |
| 20 | Events `PreInvocation`, `PreToolUse`, `PostToolUse`, `Stop`, `SessionStart` | **confirmed** | All fired in the probe run. `PostInvocation` exists too. **`BeforeModel` and `AfterAgent` do not exist.** |
| 21 | `Stop` stdin has `continuation_active` | **confirmed** | Observed camelCase `"continuationActive": false`. |
| 22 | stdin has `hookEventName`, `cwd`, `toolCall.id`, `lastUserInput`, model name | **confirmed** | Also `conversationId`, `transcriptPath`, `artifactDirectoryPath`, `workspacePaths`, `stepIdx`/`invocationNum`/`executionNum`/`terminationReason` per event. IDs are camelCase, not snake_case. |
| 23 | Plugin hooks get `PLUGIN_ROOT`/`PLUGIN_DATA` and run in the plugin folder; use relative paths | **confirmed** | Docs + changelog: validator **warns** when a hook command contains `${PLUGIN_ROOT}` ("older CLI versions do not set"). Relative paths only. |
| 24 | `PostToolUse` failures no longer fail the tool | **unknown** | Not exercised. |
| 25 | Tool-name matchers use native names (`run_command`, not `Bash`) | **confirmed** | Observed `read_file`, `run_command` tool names. |
| 26 | Async, background subagents; `/agents`, `/tasks`, live tray | **confirmed** | Native slash command list includes `/agents` (Agent Manager) and `/tasks` (Task Manager); changelog describes the live status tray. |
| 27 | `run_workflow` fans work out to subagents (bundled Python) | **confirmed** | Changelog: tool for everyone, Python bundled with the CLI. |
| 28 | `/swarm` is preview, quota-heavy, user-invoked only | **confirmed** | Changelog: agents could start a swarm on their own; fixed by no longer offering the swarm skill to the agent. `agy models`/quota behavior matches "quota heavy". |
| 29 | `/model` Orchestrator row with Planner and Executor roles and per-role effort | **confirmed** | Changelog entries for the Orchestrator row, `planner`/`executor` effort, saved under `"orchestrator"` in `settings.json`. |
| 30 | Model families change quickly; `agy models` lists the account's models | **confirmed** | `agy models` returned Gemini 4 Neon/Carbon/Hydrogen, Orchestrator (Neon/Carbon/Argon), Claude Opus 5.5 / Sonnet 5.5. No dated Gemini 3 preview IDs at all. |
| 31 | Agent Modes default/accept-edits/plan/auto; `/permissions`; admin policy not bypassable | **confirmed** | `agy --help` has `--mode (accept-edits, auto, plan)`; changelog covers `/permissions` and admin-managed model entries. Hook `auto_approve` cannot override admin policy. |
| 32 | Native commands that may collide: `/goal`, `/learn`, `/plan`, `/compact`, `/btw`, `/rewind`, `/fork`, `/resume`, `/context`, `/teamwork` | **confirmed** | Official CLI command reference lists `/goal`, `/learn`, `/plan`, `/teamwork`, `/agents`, `/tasks`, `/plugin`, `/statusline`, `/usage`, plus more. |
| 33 | Headless `-p`, `--output-format json`, `--print-timeout`, `finished_reason`, `-r/--conversation` | **confirmed** | `agy --help`; JSON output also carries `conversation_id`, `status`, `num_turns`, `usage`. `finished_reason` appeared on an error run; on success the field is absent. |
| 34 | `agy inspect` shows what the agent loaded | **refuted** | `agy inspect` → `Error: unexpected argument "inspect"`. Loaded state is observable via `agy plugin list --json`, `agy agents`, `agy models`, and in-session `/skills`, `/plugin`, `/agents`, `/hooks`. |
| 35 | Per-agent model field accepts a tier alias | **confirmed, narrowed** | `model:` is supported. Valid values found: `pro`, `flash`, `inherit` (default). Dated IDs and other guesses (`fast`, `lite`, `auto`, `planner`, `executor`, `high`, …) are **errors**: *"Invalid model tier"*. OmA 0.9.2 agents set no model, i.e. inherit. |

## Hook payloads observed (real `agy -p` run)

```json
SessionStart  {conversationId, cwd, hookEventName, lastUserInput, modelName,
               transcriptPath, artifactDirectoryPath, workspacePaths}
PreInvocation {…, invocationNum, initialNumSteps, lastUserInput}
PreToolUse    {…, stepIdx, toolCall:{id, name:"read_file", args:{Path:…}}}
Stop          {…, executionNum, terminationReason:"NO_TOOL_CALL", fullyIdle,
               continuationActive:false, error:""}
```

Two operational traps found the hard way:

- **An empty `{}` return from `PreToolUse` denies the tool.** A hook must emit an explicit
  `{"decision":"allow"}` to let a call through. OmA ships no `PreToolUse` hook, so this only matters
  if one is added later; it is recorded here to prevent that mistake.
- **`continuationActive` was `false` for all 10 forced continuations** in the failure path below.
  The doc says it turns `true` once a `Stop` hook keeps the agent going, but in a run where every
  continuation ended in a transport error it stayed `false` while `executionNum` climbed 0→8. The
  reliable loop guard is therefore **`executionNum > 0` (and/or `continuationActive`)**, not
  `continuationActive` alone.

Because a `Stop` hook has no non-blocking message channel (its only visible output is `reason`,
injected when it returns `continue`), porting the old `AfterAgent` learn nudge to `Stop` would cost
one extra model turn per nudge and, on transport errors, produced exactly the 10-turn loop above.
The learn signal was therefore ported to **`PreInvocation`** (`injectSteps[].systemMessage`), which
is user-visible, non-blocking and loop-free. See the deviation table in the final report.

## Transcript format

`transcriptPath` points at
`~/.gemini/antigravity-cli/brain/<conversationId>/.system_generated/logs/transcript_full.jsonl`.
It is **JSONL**, one step per line (`step_index`, `source`, `type`, `status`, `created_at`, then
`content`/`tool_calls`/`thinking`). User turns are `type: "USER_INPUT"`, `source: "USER_EXPLICIT"`,
with the prompt wrapped in `<USER_REQUEST>…</USER_REQUEST>` plus `<ADDITIONAL_METADATA>` /
`<USER_SETTINGS_CHANGE>` blocks. It is not the `{"messages":[…]}` JSON the 0.9.2 learn hook expects.

## Command source format in 0.9.2

`commands/oma/<name>.toml`:

```toml
description = "One-line description."
prompt = """
…multi-line prompt, may use $ARGUMENTS and /oma:other-command…
"""
```

The reference build keeps these TOML sources in `protocols/oma/`, generates
`skills/oma-<name>/SKILL.md` with `npm run build:skills`, and checks drift with `--check`. It also
keeps the full prompt in `references/protocol.md` to stay well under the 24 KB body limit. OmA's
largest prompt is ~3.4 KB, so this build inlines the prompt in `SKILL.md` and still generates it,
so there is exactly one source of truth and no `commands/` directory for the loader to warn about.

## Decisions taken from the open list (section 10)

| Decision | Choice | Basis |
|---|---|---|
| Plugin name | `oma`; skills `oma-<command>` | Default. Kebab-case, no native command starts with `oma-`. |
| `gemini-extension.json` | Kept as a legacy marker | Default. `contextFileName` repointed to the generated rule file because a root `GEMINI.md` fails `--strict`. |
| Model router | Retired (tombstone) | No `BeforeModel` event and no hook channel that sets the model; native Orchestrator covers it. |
| `/oma:goal` vs `/goal` | Keep both, document | Default; `/oma-goal` keeps verification + blocker tracking. |
| HUD deprecation | Not in this release | Default. |
| Version label | `0.9.2-agy.1` | `git ls-remote --tags origin` and `upstream` show no such tag; `v1.2.0` is the highest upstream tag. |
| Branch | `agy-native` from `v0.9.2` | Done. |

## Collisions

With the `oma-` prefix, no generated skill collides with a native command or with a retained skill
(`agy plugin list --json` after a local install shows 56 distinct skills). Two **retained** skills
share a name with native slash commands: `plan` (native `/plan` = implementation plan) and `learn`
(native `/learn` = capture corrections). Neither is removed: `/oma-plan` and `/oma-learn` are the
migrated commands that always resolve to OmA behavior, and the README keeps its existing guidance
to use `/oma-plan`. The skill bodies remain loadable by name/description.

## Component counts for this build

- skills: 11 retained + 45 migrated = 56
- agents: 14 (`oma-architect`, `oma-consensus`, `oma-consultant`, `oma-debugger`, `oma-director`,
  `oma-editor`, `oma-executor`, `oma-interview`, `oma-planner`, `oma-product`, `oma-quick`,
  `oma-researcher`, `oma-reviewer`, `oma-verifier`). The spec says "13" but lists 13 of these 14 and
  omits `oma-interview`; the repo has always shipped `agents/interview.md`, and the interview
  workflow in `context/oma-core.md` depends on it. Dropping it would break invariant 1, so the build
  keeps 14 and this is reported as a spec count correction, not a feature addition.
- hooks: 1 (`oma-learn-signal` on `PreInvocation`)
- rules: 1 (`rules/oma-core.md`, generated, `trigger: always_on`)
