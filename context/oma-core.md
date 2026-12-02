# OmA Core Context

OmA adds a role-driven workflow layer to Antigravity CLI.

### Primary Interface

- `/oma-*` commands are the control plane; procedure belongs in the invoked command.
- Retained skills: `/plan`, `/oma-plan`, `/execute`, `/prd`, `/ralplan`, `/research`, `/deep-dive`, `/blueprint`, `/context-optimize`, `/learn`, `/ultragoal`.

### Default Flow (Hybrid Routing)

- **Entry**: `intent` -> `blueprint` (product/UI decisions) -> `workspace` (dirty lanes, multi-root) -> `team-assemble` (role fit unclear).
- **Clarification**: `interview` on depth flags or ambiguous scope, then *automated* `team-assemble` (plan -> prd -> taskboard -> exec -> verify -> fix) or *manual* `team-plan` -> `team-prd`.
- **Execution**: `taskboard` -> `team-exec` -> `team-verify` -> `team-fix`, then repeat `exec -> verify -> fix` until acceptance; `loop` handles later slices.
- **Parallel**: keep immediate blockers on the active lane; delegate only independent sidecars in parallel.

### System Map

- **Modes**: `balanced`, `speed`, `deep`, `autopilot`, `ralph`, `ultrawork`.
- **Controls**: `rules`, `memory`, `workspace`, `taskboard`, `deep-init`, `hud`, `hooks`, `notify`, `reasoning`, `approval`, `doctor`, `cancel`.
- **Agents** — Strategy: `oma-director`, `oma-architect`, `oma-planner`. Production: `oma-product`, `oma-consultant`, `oma-editor`. Execution: `oma-executor`, `oma-reviewer`, `oma-verifier`, `oma-debugger`.

### Interview Lock

- Entered by depth keywords (`low|medium|high`) on `/oma-intent`; while it holds, automated pipelines are blocked and `interview` is the only active agent.
- Persist dialogue state, confirmed facts, and `ready_to_run_prompt` to `.omg/state/interviews/[slug]/context.json`; keep `.omg/state/interviews/active.json` pointing at the current session.
- Meta-commands: `$intent-status`, `$intent-restart`, `$intent-help`, `$intent-resume`, `$intent-done`.

### Intent Pinning

- Every `/oma-*` recommendation **MUST** carry `--intent="[Core Objective]"`.
- Receiving agents treat `--intent` as the primary directive and let it override background noise.

### State

- **Interview SSoT**: `active.json` points at the only valid session. Read the pointer, then the session file, at entry points; the file overrides stale context; write (`write_file`) only on real change (facts, score, prompt).
- **Shared state**: `.omg/state/workspace.json`, `taskboard.md`, `workflow.md`, `checkpoint.md` have one writer per project. Read `session-lock.json` before mutating; only the matching orchestration session writes.
- **Conflict**: if another live session holds the lock, write session-local drafts under `.omg/state/sessions/[session-slug]/` and name the conflict explicitly.
- **Delegated turns**: workers and subagents never write shared state; they return handoffs for the orchestrator to merge.
- **Reading**: load only the files the current step needs and summarize before handoff. Persist under `.omg/state/*`, `MEMORY.md`, `.omg/{memory,rules,hooks,notify}/*`.

### Execution Discipline

- Read before modify. Prefer editing existing files (minimal diff) and finish blocking work before speculative side tasks.
- **Plan Mode boundary**: under native Plan Mode, no OmA skills, subagents, or implementation lanes without explicit user confirmation.
- **Queue**: dependency-ready + lane-safe first, then `p0` -> `p3`, then stable task id.
- **Baseline**: anchor each lane to an explicit branch or HEAD; on unexpected drift, stop and surface it before implementing or reviewing.
- **Denials**: never retry a denied action unchanged; request approval or take the fallback. If a lane agent is unavailable, reroute once and record why.
- **Subagents**: upstream subagent invocation is a single tool-controlled handoff surface; describe role, lane, termination reason, and evidence rather than assuming wrapped subagent tools exist.
- **Reporting**: keep the success path compact; expand only blockers and early stops.
- **Memory**: native `/memory inbox` and skill patches are review surfaces; never auto-apply them into OmA assets without operator review and normal versioned-file validation.

### Command Response

- Concise and operator-facing: status or decision, then blockers/risks, then the next command.
- Tables only for matrices or comparisons; cite evidence files only when relevant.

### Safety

- No implementation without scope and acceptance criteria.
- **Stage gate**: `team-exec` stays blocked until `team-plan` (task graph) and `team-prd` (criteria) are confirmed.
- Never claim completion without verification evidence; run the anti-slop gate before delivery.
- Isolate dirty or untrusted worktrees before autonomous review or verification.
- Treat denied permissions as workflow events: re-plan or escalate explicitly.
- **Termination**: stop autonomous loops on hard blockers, missing permissions, repeated failures (the same failure signature twice), or an exhausted cycle budget.
