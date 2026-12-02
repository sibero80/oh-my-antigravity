# Cost efficiency review

- **Date:** 2026-12-02
- **Branch:** `cost-efficiency` (from `agy-native`, tag `v0.9.2-agy.2`)
- **Scope:** make the same scoped results cost fewer tokens. No workflow contract,
  state schema, agent role, or command name changes.

## 1. What actually costs tokens in a harness

Every request carries, in order: the system prompt and tool definitions, the
always-on rules, the loaded skill descriptions/agent metadata, the conversation
so far (including every skill body that was expanded and every tool result), and
the current turn. Only the last part is task work.

Measured on this repository (bytes ÷ 4 as a rough token estimate; bytes are the
honest unit at build time):

| Surface | Before | After | Notes |
| --- | --- | --- | --- |
| `rules/oma-core.md` (always-on) | 7,509 B | 5,238 B | re-sent on every request |
| Skill `name` + `description` (56 skills) | 5,412 B | 5,412 B | always listed; bodies load only when invoked |
| Agent frontmatter (14 agents) | 1,431 B | 1,431 B | always listed |
| **Always-on prefix** | **14.0 KB (~3,589 tokens)** | **11.8 KB (~3,014 tokens)** | measured by `node scripts/check-budget.js` |

The prefix is the cheapest thing to fix and the only one whose growth is silent,
because nobody reads the rule file per request.

## 2. What comparable projects do

| Project / report | Move | Reported effect |
| --- | --- | --- |
| Cursor, dynamic context discovery | Keep tool *names* in context, load full descriptions on demand | −46.9% total agent tokens in sessions that called an MCP tool (vendor A/B) |
| Cursor, harness rework (Sep 2026) | Trim the static prompt, move built-in tool definitions out of the static block, explicit cache breakpoints | system prompt ~66% shorter, static tool-description tokens −60%, token cost −7%, cache misses −20% |
| Anthropic, optimizing for cost | Cache the repeated prefix; defer unused tool definitions; trim input | prompt caching cut cost 4.8–7.2× on a research agent; tool search −45% with 500 tools attached; input trimming a further 21–26% |
| TokenEconomizer (Microsoft Research) | Learn per-repository waste and inject leaned-down guidance | −18.4% to −30.9% cost across 277 bug-fixing tasks, success broadly stable |
| Delegation in general (Superpowers-style harnesses) | Move volume into isolated subagents | only the handoff returns to the controller, so a 30-line brief replaces a transcript; the parent's context is the bill |
| Counter-example | Aggressively truncate tool output | one measured harness paid more after cutting output bytes, because the agent re-read the same files |

Three lessons transfer directly:

1. **Prefix size and stability dominate.** Anthropic's caching guidance is
   explicit that cache reads must be byte-exact across the prefix, and that a
   dynamic timestamp or ID in the prompt breaks the cache. A stable, small
   prefix is worth more than any single prompt trick.
2. **Deferral beats deletion.** Moving detail later (load on demand) keeps
   correctness; deleting it makes the agent fetch it again.
3. **Delegation only pays if the handoff is small.** A subagent that returns a
   transcript moves the cost, it does not remove it.

## 3. Changes applied

| # | Change | Where |
| --- | --- | --- |
| 1 | Trim the always-on rule (redundant safety/state bullets, duplicated headings) | `context/oma-core.md` → `rules/oma-core.md` (generated) |
| 2 | Make run length an explicit budget: `max_cycles` + `max_slices`, flags `--cycles=N` / `--slices=N`, default from `mode.json` `max_autonomous_cycles`, reported every response | `loop`, `goal`, `autopilot`, `ralph`, `team-exec`, `status` |
| 3 | Cap worker and stage output: 30-line handoffs, 20-line findings, one acceptance row per criterion, failing lines only | `team-exec`, `team-verify`, `team-fix`, `team-assemble`, `team` |
| 4 | Stage-level tier/effort table (advisory, mapped to native `/model` + `/effort`; no model IDs) | `team-assemble`, `team` |
| 5 | Repeated-failure stop rule: same normalized failure signature twice, or an unchanged patch, is a blocker | `loop`, `goal`, `autopilot`, `ralph`, `team`, `team-verify`, `team-fix`, core rule |
| 6 | Count-based spend ledger from the existing `PreInvocation` transcript pass (no emit, no extra spawn) | `hooks/scripts/learn.js` → `.omg/state/spend.json`, reported by `status` |
| 7 | CI guards: prefix byte ceiling + volatile-content check (dates, absolute paths, hostnames) that would break a byte-exact cached prefix | `scripts/check-budget.js`, `npm run test:budget`, CI step |

### Deliberately not done

- **Per-agent `model:` frontmatter or per-agent effort.** agy accepts a tier
  (`pro`/`flash`/`inherit`) but has no per-agent effort field; pinning tiers
  removes the Orchestrator's ability to pick the model that actually runs and
  encodes a policy in a file nobody re-reads. The stage table stays advisory.
- **Dynamic skill/tool loading.** The plugin format lists skill descriptions
  up front; there is no per-invocation tool registry to defer to. Descriptions
  are already ~95 B each (max 125 B), so the win would be small and invented
  machinery would be larger than the saving.
- **Truncating tool output.** The one measured counter-example above: agents
  re-read what was cut, so the saving is negative. Worker budgets cap *handoffs*
  instead of deleting evidence.
- **Token estimates.** The ledger counts work, not tokens; `/usage` stays the
  authority for quota.

## 4. How to measure the effect

`agy -p --output-format json` returns `usage`, `num_turns`, and `conversation_id`
(see `docs/specs/agy-findings.md`, item 33); `.omg/state/spend.json` adds counts
per conversation. Use one task set, two configs, fixed effort:

| Task | Shape | What it stresses |
| --- | --- | --- |
| T1 | single-file bug fix with a failing test | exec slice cost, verification turns |
| T2 | cross-file feature with acceptance criteria | plan/prd/verify share, rework rate |
| T3 | deliberately failing build (bad dependency) | loop stopping (budget, repeated signature) |

For each run record: `usage` totals, `num_turns`, `finished_reason`, acceptance
pass/fail, and `totals` from the ledger. Compare `v0.9.2-agy.2` with this branch.

Expectations, stated before measuring:

- T1/T2: prefix saving is a fixed ~575 tokens per request, so the relative win
  grows with turn count; expect single-digit percent on short runs.
- T3: the stop rules should dominate — fewer wasted cycles matter more than any
  prefix byte.
- Any regression in task success invalidates the change; a cheaper wrong answer
  is not a saving.

Caveats: `agy` usage figures are not comparable across model versions, and n=1
per task is noise. Run each cell at least three times before quoting a number,
and quote an external percentage only with the source below.

## 5. Sources

- Cursor, dynamic context discovery: https://cursor.com/blog/dynamic-context-discovery
- Cursor, improved token efficiency: https://cursor.com/blog/improved-token-efficiency
- Anthropic, optimizing for cost and intelligence: https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence
- Anthropic, prompt caching (byte-exact prefix, volatile values): https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- Microsoft Research, TokenEconomizer: https://www.microsoft.com/en-us/research/blog/tokeneconomizer-learning-from-experience-to-make-ai-coding-agents-more-efficient/
- This repository's measurements: `node scripts/check-budget.js`
