#!/usr/bin/env node
/**
 * OmA Learn Signal Hook (Antigravity CLI)
 *
 * Safety-hardened learn nudger:
 * - runs on PreInvocation and injects a non-blocking system message
 * - skips informational-only sessions
 * - suppresses nudges while the deep-interview lock is active
 * - enforces cross-session cooldown to reduce repeat nudges
 * - deduplicates repeated transcript snapshots
 * - sanitizes legacy state before reuse
 *
 * The Antigravity CLI renders `injectSteps[].systemMessage`, so the nudge stays
 * visible without blocking the turn. A `Stop` hook has no such channel: its
 * only visible output is `reason`, which is delivered by returning `continue`
 * and therefore costs an extra model turn.
 *
 * The same pass also maintains the count-based spend ledger
 * (`.omg/state/spend.json`): turns, steps, tool calls, thinking steps, and
 * transcript bytes per conversation, aggregated into totals. It is computed
 * from the transcript, so it never drifts, and it emits nothing, so it costs no
 * tokens. Disable it with `OMG_DISABLED_HOOKS=spend` without losing the nudge.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const QUIET_HOOKS_ENV = "OMG_HOOKS_QUIET";
const STATE_ROOT_ENV = "OMG_STATE_ROOT";
const HOOK_PROFILE_ENV = "OMG_HOOK_PROFILE";
const DISABLED_HOOKS_ENV = "OMG_DISABLED_HOOKS";
const ALLOW_DELEGATED_HOOKS_ENV = "OMG_ALLOW_DELEGATED_HOOKS";
const DEFAULT_STATE_RELATIVE_PATH = path.join(".omg", "state", "learn-watch.json");
const DEFAULT_SPEND_RELATIVE_PATH = path.join(".omg", "state", "spend.json");
const SPEND_SCHEMA = 1;
const SPEND_SESSION_LIMIT = 20;
const SPEND_TOOL_LIMIT = 12;
const DEFAULT_DEEP_INTERVIEW_STATE_RELATIVE_PATH = path.join(
  ".omg",
  "state",
  "deep-interview.json",
);

const ACTION_KEYWORDS = [
  "build",
  "implement",
  "fix",
  "refactor",
  "test",
  "write",
  "add",
  "remove",
  "optimize",
  "migrate",
  "debug",
  "ship",
];

const INFORMATIONAL_PREFIXES = [
  "what is",
  "what are",
  "why is",
  "why are",
  "how does",
  "how do",
  "explain",
  "define",
  "difference between",
  "compare",
];

const LEARN_HOOK_KEYS = new Set([
  "learn",
  "learn-signal",
  "oma-learn-signal",
]);

const SPEND_HOOK_KEYS = new Set([
  "spend",
  "spend-ledger",
  "oma-spend-ledger",
]);

function readStdinText() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => {
      resolve(data);
    });
    process.stdin.on("error", () => {
      resolve("");
    });
  });
}

function safeJsonParse(text, fallback = null) {
  try {
    const normalized =
      typeof text === "string" ? text.replace(/^\uFEFF/, "") : text;
    return JSON.parse(normalized);
  } catch {
    return fallback;
  }
}

function isTruthy(value) {
  if (typeof value !== "string") {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseCsvEnv(value) {
  if (typeof value !== "string") {
    return [];
  }
  return value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function isDelegatedSubagentTurn(hookInput) {
  const metadata = isObject(hookInput?.metadata) ? hookInput.metadata : {};
  const lane = typeof hookInput?.lane === "string" ? hookInput.lane.trim().toLowerCase() : "";
  const subagent =
    typeof hookInput?.subagent === "string"
      ? hookInput.subagent.trim().toLowerCase()
      : typeof metadata?.subagent === "string"
        ? metadata.subagent.trim().toLowerCase()
        : "";

  if (subagent && !["main", "primary", "root", "orchestrator", "director"].includes(subagent)) {
    return true;
  }

  if (lane && !["main", "primary", "root", "orchestration"].includes(lane)) {
    return true;
  }

  return [
    hookInput?.delegated,
    hookInput?.is_delegated,
    hookInput?.worker,
    hookInput?.is_worker,
    metadata?.delegated,
    metadata?.is_delegated,
    metadata?.worker,
    metadata?.is_worker,
  ].some((value) => value === true);
}

function resolveSessionCwd(hookInput) {
  const rawCwd =
    typeof hookInput?.cwd === "string" && hookInput.cwd.trim()
      ? hookInput.cwd.trim()
      : "";
  if (!rawCwd) {
    return null;
  }

  const resolved = path.resolve(rawCwd);
  try {
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      return resolved;
    }
  } catch {
    return null;
  }

  return null;
}

function resolveHookProfile() {
  const raw =
    typeof process.env[HOOK_PROFILE_ENV] === "string"
      ? process.env[HOOK_PROFILE_ENV].trim().toLowerCase()
      : "";
  if (raw === "minimal" || raw === "balanced" || raw === "strict") {
    return raw;
  }
  return "balanced";
}

function isHookDisabled(disabledHooks, candidates) {
  for (const candidate of candidates) {
    if (disabledHooks.includes(candidate)) {
      return true;
    }
  }
  return false;
}

function resolveStatePath(cwd) {
  const customStateRoot = process.env[STATE_ROOT_ENV];
  if (typeof customStateRoot === "string" && customStateRoot.trim()) {
    const stateRoot = path.isAbsolute(customStateRoot)
      ? customStateRoot.trim()
      : cwd
        ? path.join(cwd, customStateRoot.trim())
        : "";
    if (!stateRoot) {
      return null;
    }
    return path.join(stateRoot, "learn-watch.json");
  }
  if (!cwd) {
    return null;
  }
  return path.join(cwd, DEFAULT_STATE_RELATIVE_PATH);
}

function resolveDeepInterviewStatePath(cwd) {
  const customStateRoot = process.env[STATE_ROOT_ENV];
  if (typeof customStateRoot === "string" && customStateRoot.trim()) {
    const stateRoot = path.isAbsolute(customStateRoot)
      ? customStateRoot.trim()
      : cwd
        ? path.join(cwd, customStateRoot.trim())
        : "";
    if (!stateRoot) {
      return null;
    }
    return path.join(stateRoot, "deep-interview.json");
  }
  if (!cwd) {
    return null;
  }
  return path.join(cwd, DEFAULT_DEEP_INTERVIEW_STATE_RELATIVE_PATH);
}

function hashText(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function buildEventKey(sessionId, transcriptPath, transcriptRaw) {
  const sessionPart = typeof sessionId === "string" && sessionId ? sessionId : "unknown";
  if (typeof transcriptRaw === "string") {
    return `${sessionPart}:transcript:${hashText(transcriptRaw)}`;
  }
  const sourcePart = typeof transcriptPath === "string" && transcriptPath ? transcriptPath : "missing";
  return `${sessionPart}:transcript-missing:${sourcePart}`;
}

function normalizeState(state) {
  if (!state || typeof state !== "object") {
    return {};
  }
  return {
    last_session_id: typeof state.last_session_id === "string" ? state.last_session_id : "",
    last_event_key: typeof state.last_event_key === "string" ? state.last_event_key : "",
    last_prompted_session_id:
      typeof state.last_prompted_session_id === "string" ? state.last_prompted_session_id : "",
    last_reason: typeof state.last_reason === "string" ? state.last_reason : "",
    last_prompted_at:
      typeof state.last_prompted_at === "string" ? state.last_prompted_at : "",
    last_user_message_count: Number.isFinite(Number(state.last_user_message_count))
      ? Number(state.last_user_message_count)
      : 0,
    last_actionable_message_count: Number.isFinite(Number(state.last_actionable_message_count))
      ? Number(state.last_actionable_message_count)
      : 0,
  };
}

function readState(statePath) {
  if (!statePath) {
    return {};
  }
  try {
    const raw = fs.readFileSync(statePath, "utf8");
    return normalizeState(safeJsonParse(raw, {}));
  } catch {
    return {};
  }
}

function readDeepInterviewState(statePath) {
  if (!statePath) {
    return null;
  }
  try {
    const raw = fs.readFileSync(statePath, "utf8");
    const parsed = safeJsonParse(raw, null);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function parseTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isDeepInterviewLockActive(state, nowMs = Date.now()) {
  if (!state || typeof state !== "object") {
    return false;
  }

  if (state.active === false || state.locked === false) {
    return false;
  }

  if (typeof state.released_at === "string" && state.released_at.trim()) {
    return false;
  }

  const expiresAt = parseTimestamp(state.expires_at);
  if (expiresAt !== null && expiresAt <= nowMs) {
    return false;
  }

  if (state.active === true || state.locked === true) {
    return true;
  }

  const status =
    typeof state.status === "string" ? state.status.trim().toLowerCase() : "";
  if (["active", "locked", "in-progress", "running", "interviewing"].includes(status)) {
    return true;
  }
  if (
    [
      "done",
      "completed",
      "released",
      "inactive",
      "idle",
      "stopped",
      "failed",
      "cancelled",
      "canceled",
    ].includes(status)
  ) {
    return false;
  }

  // Backward-compatible fallback: treat recently updated lock snapshots as active
  // even when no explicit boolean/status flag exists.
  const updatedAt = parseTimestamp(state.updated_at);
  if (updatedAt !== null && nowMs - updatedAt <= 2 * 60 * 60 * 1000) {
    return true;
  }

  return false;
}

function writeState(statePath, state) {
  if (!statePath) {
    return;
  }
  try {
    const dir = path.dirname(statePath);
    fs.mkdirSync(dir, { recursive: true });
    const tempPath = path.join(
      dir,
      `${path.basename(statePath)}.${process.pid}.${Date.now()}.tmp`,
    );
    fs.writeFileSync(tempPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    fs.renameSync(tempPath, statePath);
  } catch {
    // Fail-open: learn hook must never block the parent workflow.
  }
}

function resolveSpendPath(cwd) {
  const customStateRoot = process.env[STATE_ROOT_ENV];
  if (typeof customStateRoot === "string" && customStateRoot.trim()) {
    const stateRoot = path.isAbsolute(customStateRoot)
      ? customStateRoot.trim()
      : cwd
        ? path.join(cwd, customStateRoot.trim())
        : "";
    if (!stateRoot) {
      return null;
    }
    return path.join(stateRoot, "spend.json");
  }
  if (!cwd) {
    return null;
  }
  return path.join(cwd, DEFAULT_SPEND_RELATIVE_PATH);
}

// Counts are derived from the transcript on every pass, so they cannot drift:
// the file is the ledger, not an accumulator that could double-count a retried
// turn. Only shapes we can read defensively are counted.
function summarizeTranscript(transcriptRaw) {
  const summary = {
    turns: 0,
    steps: 0,
    tool_calls: 0,
    thinking: 0,
    bytes: Buffer.byteLength(transcriptRaw, "utf8"),
    tools: {},
  };

  for (const line of transcriptRaw.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    const step = safeJsonParse(line, null);
    if (!isObject(step)) {
      continue;
    }
    summary.steps += 1;
    if (step.type === "USER_INPUT") {
      summary.turns += 1;
    }
    if (step.type === "THINKING" || typeof step.thinking === "string") {
      summary.thinking += 1;
    }
    const calls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
    summary.tool_calls += calls.length;
    for (const call of calls) {
      const name =
        typeof call?.name === "string"
          ? call.name
          : typeof call?.tool_name === "string"
            ? call.tool_name
            : "";
      if (name) {
        summary.tools[name] = (summary.tools[name] || 0) + 1;
      }
    }
  }

  return summary;
}

function topTools(tools) {
  const entries = Object.entries(tools).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return Object.fromEntries(entries.slice(0, SPEND_TOOL_LIMIT));
}

function mergeCounts(previous, current) {
  return Math.max(Number(previous) || 0, Number(current) || 0);
}

function writeSpendLedger({ spendPath, sessionId, transcriptPath, summary, nowIso }) {
  if (!spendPath) {
    return;
  }
  let previous = {};
  try {
    previous = safeJsonParse(fs.readFileSync(spendPath, "utf8"), {}) || {};
  } catch {
    previous = {};
  }

  const sessions = isObject(previous.sessions) ? { ...previous.sessions } : {};
  const key = typeof sessionId === "string" && sessionId ? sessionId : "unknown";
  const prior = isObject(sessions[key]) ? sessions[key] : {};
  const priorTools = isObject(prior.tools) ? prior.tools : {};
  const tools = { ...priorTools };
  for (const [name, count] of Object.entries(summary.tools)) {
    tools[name] = mergeCounts(priorTools[name], count);
  }

  sessions[key] = {
    transcript: path.basename(transcriptPath),
    turns: mergeCounts(prior.turns, summary.turns),
    steps: mergeCounts(prior.steps, summary.steps),
    tool_calls: mergeCounts(prior.tool_calls, summary.tool_calls),
    thinking: mergeCounts(prior.thinking, summary.thinking),
    bytes: mergeCounts(prior.bytes, summary.bytes),
    tools: topTools(tools),
    updated_at: nowIso,
  };

  const ordered = Object.entries(sessions).sort(
    (a, b) => Date.parse(b[1]?.updated_at || 0) - Date.parse(a[1]?.updated_at || 0),
  );
  for (const [staleKey] of ordered.slice(SPEND_SESSION_LIMIT)) {
    delete sessions[staleKey];
  }

  const totals = { sessions: 0, turns: 0, steps: 0, tool_calls: 0, thinking: 0, bytes: 0 };
  for (const session of Object.values(sessions)) {
    totals.sessions += 1;
    totals.turns += Number(session.turns) || 0;
    totals.steps += Number(session.steps) || 0;
    totals.tool_calls += Number(session.tool_calls) || 0;
    totals.thinking += Number(session.thinking) || 0;
    totals.bytes += Number(session.bytes) || 0;
  }

  writeState(spendPath, {
    schema: SPEND_SCHEMA,
    source: "oma-spend-ledger",
    updated_at: nowIso,
    sessions,
    totals,
  });
}

// Antigravity CLI contract: `injectSteps` with a nested `systemMessage` object.
// An empty object means "no change".
function emitInject(systemMessage) {
  if (!systemMessage) {
    process.stdout.write("{}");
    return;
  }
  const output = {
    injectSteps: [
      {
        systemMessage: {
          systemMessage,
        },
      },
    ],
  };
  process.stdout.write(JSON.stringify(output));
}

function normalizeText(text) {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function containsAny(text, terms) {
  for (const term of terms) {
    if (text.includes(term)) {
      return true;
    }
  }
  return false;
}

function isInformationalOnlyQuery(text) {
  for (const prefix of INFORMATIONAL_PREFIXES) {
    if (text.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

// Antigravity transcripts are JSONL (`transcript_full.jsonl`), one step per
// line. User turns are `type: "USER_INPUT"` with the prompt wrapped in
// <USER_REQUEST> plus metadata blocks.
function stripUserStepContent(content) {
  if (typeof content !== "string") {
    return "";
  }
  const request = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/.exec(content);
  const body = request ? request[1] : content;
  return body
    .replace(/<[A-Z0-9_]+>[\s\S]*?<\/[A-Z0-9_]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function readUserTexts(transcriptRaw) {
  const userTexts = [];
  for (const line of transcriptRaw.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    const step = safeJsonParse(line, null);
    if (!step || step.type !== "USER_INPUT") {
      continue;
    }
    userTexts.push(stripUserStepContent(step.content));
  }
  return userTexts;
}

function classifySession(userTexts) {
  let nonEmptyCount = 0;
  let actionableCount = 0;
  let informationalCount = 0;

  for (const rawText of userTexts) {
    const text = normalizeText(rawText);
    if (!text) {
      continue;
    }
    nonEmptyCount += 1;

    const hasAction = containsAny(text, ACTION_KEYWORDS);
    if (hasAction) {
      actionableCount += 1;
      continue;
    }

    if (isInformationalOnlyQuery(text)) {
      informationalCount += 1;
    }
  }

  return {
    nonEmptyCount,
    actionableCount,
    informationalOnly:
      nonEmptyCount > 0 && actionableCount === 0 && informationalCount === nonEmptyCount,
  };
}

function loadLearnConfig(cwd) {
  const defaults = {
    minSessionLength: 10,
    learnedSkillsPath: ".omg/rules/learned/",
    promptOncePerSession: true,
    promptCooldownMinutes: 45,
  };
  if (!cwd) {
    return defaults;
  }
  const configPath = path.join(cwd, ".omg", "rules", "learn.json");
  if (!fs.existsSync(configPath)) {
    return defaults;
  }

  const config = safeJsonParse(fs.readFileSync(configPath, "utf8"), {});
  if (!config || typeof config !== "object") {
    return defaults;
  }

  const minSessionLength =
    Number.isFinite(Number(config.min_session_length)) && Number(config.min_session_length) > 0
      ? Number(config.min_session_length)
      : defaults.minSessionLength;
  const learnedSkillsPath =
    typeof config.learned_skills_path === "string" && config.learned_skills_path.trim()
      ? config.learned_skills_path.trim()
      : defaults.learnedSkillsPath;
  const promptOncePerSession =
    typeof config.prompt_once_per_session === "boolean"
      ? config.prompt_once_per_session
      : defaults.promptOncePerSession;
  const promptCooldownMinutes =
    Number.isFinite(Number(config.prompt_cooldown_minutes)) &&
    Number(config.prompt_cooldown_minutes) >= 0
      ? Number(config.prompt_cooldown_minutes)
      : defaults.promptCooldownMinutes;

  return {
    minSessionLength,
    learnedSkillsPath,
    promptOncePerSession,
    promptCooldownMinutes,
  };
}

function isPromptCooldownActive(state, cooldownMinutes, nowMs = Date.now()) {
  if (!Number.isFinite(cooldownMinutes) || cooldownMinutes <= 0) {
    return false;
  }

  const lastPromptedAt = parseTimestamp(state?.last_prompted_at);
  if (lastPromptedAt === null) {
    return false;
  }

  return nowMs - lastPromptedAt < cooldownMinutes * 60 * 1000;
}

async function main() {
  const rawInput = await readStdinText();
  const hookInput = safeJsonParse(rawInput, {});

  // Only the pre-model event can inject a non-blocking message.
  if (hookInput?.hookEventName && hookInput.hookEventName !== "PreInvocation") {
    emitInject("");
    return;
  }

  const sessionCwd = resolveSessionCwd(hookInput);
  const sessionId =
    typeof hookInput?.conversationId === "string" && hookInput.conversationId
      ? hookInput.conversationId
      : "unknown";
  const transcriptPath =
    typeof hookInput?.transcriptPath === "string" && hookInput.transcriptPath
      ? hookInput.transcriptPath
      : "";
  const quietHooks = isTruthy(process.env[QUIET_HOOKS_ENV]);
  const hookProfile = resolveHookProfile();
  const disabledHooks = parseCsvEnv(process.env[DISABLED_HOOKS_ENV]);
  const statePath = resolveStatePath(sessionCwd);
  const deepInterviewStatePath = resolveDeepInterviewStatePath(sessionCwd);
  const prevState = readState(statePath);
  const config = loadLearnConfig(sessionCwd);
  const deepInterviewState = readDeepInterviewState(deepInterviewStatePath);
  const deepInterviewLockActive = isDeepInterviewLockActive(deepInterviewState);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const learnHookDisabled =
    hookProfile === "minimal" || isHookDisabled(disabledHooks, [...LEARN_HOOK_KEYS]);
  const allowDelegatedHooks = isTruthy(process.env[ALLOW_DELEGATED_HOOKS_ENV]);
  const delegatedTurn = !allowDelegatedHooks && isDelegatedSubagentTurn(hookInput);
  const spendHookDisabled =
    hookProfile === "minimal" ||
    isHookDisabled(disabledHooks, [...SPEND_HOOK_KEYS]) ||
    delegatedTurn;

  // The ledger is written before any learn-only early return: disabling the
  // nudge must not silently disable the counters.
  const transcriptRaw =
    !spendHookDisabled && transcriptPath && fs.existsSync(transcriptPath)
      ? fs.readFileSync(transcriptPath, "utf8")
      : null;
  if (transcriptRaw) {
    writeSpendLedger({
      spendPath: resolveSpendPath(sessionCwd),
      sessionId,
      transcriptPath,
      summary: summarizeTranscript(transcriptRaw),
      nowIso,
    });
  }

  if (learnHookDisabled) {
    emitInject("");
    return;
  }
  if (delegatedTurn) {
    emitInject("");
    return;
  }

  if (!statePath) {
    emitInject("");
    return;
  }

  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    const eventKey = buildEventKey(sessionId, transcriptPath, null);
    const duplicateEvent =
      prevState.last_session_id === sessionId && prevState.last_event_key === eventKey;
    if (duplicateEvent) {
      emitInject("");
      return;
    }
    writeState(statePath, {
      ...prevState,
      last_session_id: sessionId,
      last_event_key: eventKey,
      last_reason: "missing-transcript",
      updated_at: new Date().toISOString(),
    });
    emitInject("");
    return;
  }

  const transcriptBody = transcriptRaw ?? fs.readFileSync(transcriptPath, "utf8");
  const eventKey = buildEventKey(sessionId, transcriptPath, transcriptBody);
  const duplicateEvent =
    prevState.last_session_id === sessionId && prevState.last_event_key === eventKey;
  if (duplicateEvent) {
    emitInject("");
    return;
  }

  const userTexts = readUserTexts(transcriptBody);
  const messageCount = userTexts.filter((text) => normalizeText(text).length > 0).length;
  const classification = classifySession(userTexts);
  let reason = "";
  let shouldPrompt = false;

  if (messageCount < config.minSessionLength) {
    reason = "short-session";
  } else if (deepInterviewLockActive) {
    reason = "deep-interview-lock-active";
  } else if (isPromptCooldownActive(prevState, config.promptCooldownMinutes, nowMs)) {
    reason = "prompt-cooldown-active";
  } else if (classification.informationalOnly) {
    reason = "informational-only";
  } else if (
    config.promptOncePerSession &&
    prevState.last_prompted_session_id === sessionId
  ) {
    reason = "already-prompted-this-session";
  } else {
    shouldPrompt = true;
    reason = "actionable-session-detected";
  }

  const systemMessage =
    shouldPrompt && !quietHooks
      ? `[OMA][Learn] Actionable session signals detected (${classification.actionableCount}/${messageCount}). Run '/oma-learn' to extract reusable patterns into ${config.learnedSkillsPath}. The native '/learn' command is an equivalent review surface.`
      : "";

  writeState(statePath, {
    ...prevState,
    last_session_id: sessionId,
    last_event_key: eventKey,
    last_prompted_session_id: shouldPrompt ? sessionId : prevState.last_prompted_session_id || "",
    last_prompted_at: shouldPrompt ? nowIso : prevState.last_prompted_at || "",
    last_reason: reason,
    last_user_message_count: messageCount,
    last_actionable_message_count: classification.actionableCount,
    deep_interview_lock_active: deepInterviewLockActive,
    deep_interview_lock_source: deepInterviewStatePath,
    updated_at: nowIso,
  });

  emitInject(systemMessage);
}

main().catch((err) => {
  const quietHooks = isTruthy(process.env[QUIET_HOOKS_ENV]);
  emitInject(
    quietHooks ? "" : `[OMA][Learn] monitor-hook error: ${err?.message || String(err)}`,
  );
});
