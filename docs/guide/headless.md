# Running OmA headlessly

Antigravity CLI can run one prompt without the interactive UI. OmA commands are
skills, and `-p` expands slash commands, so `/oma-goal` works the same way it
does in a session — including its verification loop.

## Basic goal run

```bash
agy -p '/oma-goal "Add pagination to the users endpoint and prove it with tests"' \
  --output-format json \
  --print-timeout 45m
```

- `--print-timeout` takes a Go duration (`90s`, `45m`, `2h`); the default `0s`
  waits until the turn completes.
- Exit codes and `status` reflect the run, not the goal: read the JSON body for
  the goal's own ship/blocked decision.
- OmA still stops at its approval gate. In a headless run there is no one to
  click "yes", so pass the intent in the prompt (for example
  `"/oma-goal --intent=\"...\" approve routine non-destructive work"`) or run
  `/oma-team-assemble` interactively first and hand the approved plan to the
  headless run.

## Reading the result

```json
{
  "conversation_id": "031ad3f6-...",
  "status": "SUCCESS",
  "response": "…",
  "duration_seconds": 92.4,
  "num_turns": 14,
  "usage": { "total_tokens": 81234 }
}
```

- `status` is the run outcome (`SUCCESS`, `ERROR`, …).
- `finished_reason` is present when a run ends abnormally — for example
  `"error"` on a quota or transport failure. A successful run omits it. Treat
  any `finished_reason` as a failed automation step and inspect `response` /
  `error` before retrying.
- `usage` is informational; OmA never estimates quota itself.

## Continuing and inspecting

```bash
agy -r <conversation_id> -p '/oma-status'
agy conversations list
```

`-r` / `--conversation` resumes a saved conversation, which is useful for a
`team-exec` slice that needs a follow-up verification pass.

## Guardrails

- Never add `--dangerously-skip-permissions` to an OmA automation. Approval and
  Tool Permission stay the operator's decision.
- Headless runs cannot answer permission prompts, so a denied action is a
  blocker by design: OmA reports it instead of retrying.
- To send a literal prompt that begins with `/` (not a skill), add
  `--disable-slash-commands`.
- Use `--mode plan` when you want the run to stop at a reviewable plan.
