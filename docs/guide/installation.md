# oh-my-antigravity Installation Guide (Antigravity CLI)

This fork continues the upstream 0.9.2 line as a native Antigravity CLI (`agy`)
plugin. Upstream has since diverged to v1.x with a different design; `agy-native`
is this fork's default branch, and the tree URL pins it explicitly.

## Prerequisites

- Antigravity CLI `1.5.21` or newer (`agy --version`)
- Git (for a local checkout)
- Node.js 20+ for the learn hook; without it the hook fails open and only the nudge is lost. Node is also needed for the repository checks (`npm test`).

## Step 1: Install as an agy plugin

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity
```

To pin the branch so the install cannot follow a future default-branch change:

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity/tree/agy-native
```

Prefer a local checkout? Clone the branch and install the folder:

```bash
git clone --branch agy-native https://github.com/sibero80/oh-my-antigravity.git
agy plugin install ./oh-my-antigravity
```

## Step 2: Remove an older imported copy

If you previously imported the Gemini CLI extension, remove that copy first so
skills and agents do not load twice:

```bash
agy plugin uninstall oh-my-antigravity
```

## Step 3: Verify what loaded

```bash
agy plugin list
```

With a local checkout, also run the loader check:

```bash
agy plugin validate ./oh-my-antigravity --strict
```

Expected component counts:

| Component | Count |
| --- | --- |
| Skills | 56 (45 migrated commands + 11 retained skills) |
| Agents | 14 |
| Hooks | 1 (`oma-learn-signal` on `PreInvocation`) |
| Rules | 1 (`rules/oma-core.md`) |
| MCP servers | 0 |

`agy plugin validate --strict` must report 0 errors and 0 warnings.

## Step 4: Smoke test

Start a session in any repository and run:

```text
/oma-status
```

Then try a staged workflow:

```text
/oma-team-assemble "Add a health endpoint and verify it with tests"
```

Team assembly stops at its approval gate before autonomous execution.

## Step 5: Optional hook controls

The learn signal is the only shipped hook. It is fail-open and can be tuned
without editing files:

```bash
export OMG_DISABLED_HOOKS=learn   # disable only this hook
export OMG_HOOKS_QUIET=1          # keep state updates, stay silent
export OMG_HOOK_PROFILE=minimal   # suppress nudges
export OMG_STATE_ROOT=...         # relocate learn-watch.json
```

Disable all OmA hooks with `agy plugin disable oma`.

## Upgrading

```bash
cd oh-my-antigravity
git pull --ff-only
agy plugin install .
```

Check `agy plugin list` afterwards; the old and new copies must not both be
enabled.

## Uninstalling

```bash
agy plugin disable oma
agy plugin uninstall oma
```

Project state under `.omg/` is yours; the uninstall never touches it.

## Legacy: Gemini CLI

`gemini-extension.json` is kept as a legacy marker. Gemini CLI users can still
install the extension:

```bash
gemini extensions install https://github.com/sibero80/oh-my-antigravity
```

What changed for Gemini CLI:

- `/oma:<name>` commands are now `/oma-<name>` skills (see the migration table
  in the README).
- Hooks are agy hooks (`hooks.json` at the plugin root, `PreInvocation`). Gemini
  CLI's `BeforeModel` and `AfterAgent` hooks are retired.
- The always-on context is `rules/oma-core.md` (referenced by
  `gemini-extension.json` as `contextFileName`).

## Troubleshooting

- Plugin missing from `agy plugin list`: reinstall from the local path and check
  `agy plugin validate`.
- A skill does not load: run `npm run test:skills` and
  `agy plugin validate . --strict`; the usual cause is non-YAML frontmatter or a
  duplicate skill name.
- A hook does not fire: keep it in the root `hooks.json`; `hooks/hooks.json` is
  never read.
- Details on the packaging decisions: [agy Phase 0 findings](../specs/agy-findings.md).
