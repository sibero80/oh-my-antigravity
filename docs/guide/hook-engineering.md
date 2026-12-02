# Hook Engineering Guide

OmA provides a plugin-native hook layer for deterministic orchestration and safer autonomy loops.

## Why This Layer Exists

- Prevent repeated regressions in long `exec -> verify -> fix` loops
- Detect stall/drift signals earlier
- Apply guardrails without inflating the base prompt every turn

## Where Hooks Live

A plugin's hooks load from **`hooks.json` at the plugin root**. `hooks/hooks.json` is never read. Each top-level key is a hook name; its value maps event names to handlers:

```json
{
  "oma-learn-signal": {
    "PreInvocation": [
      { "type": "command", "command": "node ./hooks/scripts/learn.js", "timeout": 10 }
    ]
  }
}
```

Handlers run in the plugin folder, so reference bundled scripts with a relative path. `PLUGIN_ROOT` and `PLUGIN_DATA` exist as environment variables, but `${PLUGIN_ROOT}` must not be used inside `command` — the validator warns, and older CLI versions do not set it.

## Native Events

| Event | When it fires | Shape | Matcher |
| --- | --- | --- | --- |
| `SessionStart` | Once when a new session starts | flat list | ignored |
| `PreInvocation` | Before the model is called | flat list | ignored |
| `PostInvocation` | After *each model invocation* completes | flat list | ignored |
| `PreToolUse` | Before a tool step executes | matcher group | tool name |
| `PostToolUse` | After a tool step completes | matcher group | tool name |
| `Stop` | When the execution loop terminates | flat list | ignored |

There is no `BeforeModel` or `AfterAgent` event. A hook cannot change which model a turn uses, which is why OmA's old model router is retired.

## Contracts That Matter

- **`SessionStart` / `PreInvocation`** can inject `{"injectSteps":[{"systemMessage":{"systemMessage":"…"}}]}` — user-visible, non-blocking. OmA's learn signal uses `PreInvocation`. Injected steps **stay in history**, so inject only when the content changed.
- **`PreToolUse`** must return an explicit `decision`: `allow`, `auto_approve`, `deny`, `ask`, `force_ask`, or `deny_unless_prior_grant`. An empty `{}` **denies** the tool. It can also rewrite arguments with `overwrite` and grant scoped access with `permissionOverrides`. OmA ships no `PreToolUse` hook; if you add one, test every decision path.
- **`PostToolUse`** returns `{}` by default. Since 1.5.21 it may return `overwriteResult` to replace what the model sees, and plugin hooks returning `additional_context` now take effect.
- **`Stop`** returns `{"decision":"continue","reason":"…"}` to block the stop. That costs a full extra model turn, and on a transport error it can loop. Guard on `continuationActive` **and** `executionNum`; `continuationActive` alone was observed staying `false` across forced continuations. Also respect `fullyIdle: false`, which means background tasks are still running and the stop is not final. Never use `Stop` for a cosmetic nudge.
- A hook that throws must still print a valid JSON object for its event; OmA's scripts fail open.

## Derived Signals

Derived signals are state-driven mappings over native events:

- `session-start`: from `SessionStart`.
- `stage-transition`: from `Stop`.
- `blocker-raised`: from `Stop`.
- `agent-blocked`: from `PostToolUse` or `Stop`.
- `agent-finished-early`: from `Stop`.
- `pre-verify`: from `PreToolUse`.
- `post-verify`: from `PostToolUse`.
- `checkpoint-save`: from `PostToolUse` when state is persisted.
- `blocker-repeat`: from `Stop` when the same blocker persists.
- `loop-stall`: from `Stop` when a loop fails to progress.
- `risk-spike`: from `PreToolUse` on high failure density.
- `context-drift`: from `PreInvocation` when context grows without progress.
- `token-burst`: from `PreInvocation` when usage crosses a threshold.

## Deterministic Lanes

Use a fixed lane order to keep behavior predictable:

1. `P0-safety`
2. `P1-quality`
3. `P2-optimization`

Recommended behavior:

- `P0-safety`: fail-closed only for explicit safety violations
- `P1-quality`: retryable, with bounded timeout/debounce
- `P2-optimization`: fail-open to avoid blocking delivery

## Efficiency Controls

- Idempotency key per `(event, task, stage)` tuple
- Debounce repeated triggers in noisy loops
- Timeout budgets per lane
- Cooldown for repeatedly failing hooks

## Runtime Knobs

- `OMG_HOOKS_QUIET=1`: suppresses non-essential learn-signal messages while keeping state updates and fail-open behavior.
- `OMG_STATE_ROOT=<dir>`: overrides the default `.omg/state` location for retained hook state such as `learn-watch.json`.
- `OMG_HOOK_PROFILE=minimal|balanced|strict`: `minimal` suppresses learn nudges.
- `OMG_DISABLED_HOOKS=learn`: disables only the learn-signal hook.
- `OMG_DISABLED_HOOKS=spend`: disables only the spend ledger written by the same hook.
- `OMG_MODEL_ROUTING`, `OMG_MODEL_ROUTING_TRACE`: legacy from the retired router; no effect.

## Spend Ledger (`learn.js`, `PreInvocation`)

`hooks/scripts/learn.js` keeps two state files from one transcript read:

- `.omg/state/learn-watch.json`: learn nudge state (unchanged schema).
- `.omg/state/spend.json`: count-based ledger with `schema`, `sessions`, and `totals`.
  Each session row carries `turns`, `steps`, `tool_calls`, `thinking`, `bytes`, `tools` (top 12 by
  count), and `updated_at`; `totals` sums the retained sessions (last 20 by `updated_at`).

Design rules that keep it cheap and trustworthy:

- It emits nothing, so it adds no tokens to the invocation; it runs before every learn-only early return.
- Counts are recomputed from the transcript and merged with `max()`, so a retried turn or a repeated
  pass cannot double-count, and a truncated transcript cannot lower the total.
- It never invents token usage. `/usage` remains authoritative for quota.
- Delegated subagent turns are skipped, matching the learn nudge, so lane work is not counted twice.

Disable all OmA hooks with `agy plugin disable oma`. Use `/usage` and `agy models` for authoritative usage and model status.

## Team Safety Policy

In delegated/worker sub-agent turns:

- Side-effect hooks stay disabled by default
- Read-only diagnostics and guardrail hooks remain available
- Side effects require explicit user opt-in

## Suggested Workflow

1. `/oma-hooks-init`
2. `/oma-hooks`
3. `/oma-hooks-validate`
4. `/oma-hooks-test`

Then run `/oma-autopilot` or `/oma-loop` with validated hook policy.
