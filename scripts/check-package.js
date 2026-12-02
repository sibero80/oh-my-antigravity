// Offline mirror of the checks `agy plugin validate --strict` applies to this
// plugin. CI runs it on machines without the agy binary; the authoritative gate
// is still `agy plugin validate . --strict`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const errors = [];
const warnings = [];
const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const exists = (relative) => fs.existsSync(path.join(root, relative));

function readJson(relative) {
  try {
    return JSON.parse(read(relative));
  } catch (error) {
    fail(`${relative}: ${error.message}`);
    return null;
  }
}

function frontmatter(source) {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---/.exec(normalized);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(trimmed);
    if (!kv) return null;
    let value = kv[2].trim();
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value);
      } catch {
        return null;
      }
    }
    fields[kv[1]] = value;
  }
  return { fields, body: normalized.slice(match[0].length) };
}

// plugin.json
const manifest = readJson("plugin.json");
if (manifest) {
  const allowed = ["$schema", "name", "version", "description", "author", "homepage", "repository", "logo", "category"];
  for (const key of Object.keys(manifest)) {
    if (!allowed.includes(key)) warn(`plugin.json: unknown field "${key}" is ignored`);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(manifest.name ?? "")) {
    fail(`plugin.json: name must be lowercase kebab-case, got "${manifest.name}"`);
  }
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(manifest.version ?? "")) {
    fail(`plugin.json: missing or invalid version "${manifest.version}"`);
  }
  if (!manifest.description) fail("plugin.json: missing description");
  for (const field of ["homepage", "repository"]) {
    const value = typeof manifest[field] === "string" ? manifest[field] : manifest[field]?.url;
    if (!value || !value.startsWith("https://")) fail(`plugin.json: ${field} must be an https URL`);
  }
  if (manifest.logo && !exists(manifest.logo)) fail(`plugin.json: logo "${manifest.logo}" is missing`);
  if (!manifest.logo) warn("plugin.json: no logo");
}

// Paths the agy loader never reads.
if (exists("commands")) fail("commands/: plugins have no commands; use skills/<name>/SKILL.md");
if (exists("GEMINI.md")) fail("GEMINI.md at the plugin root is never loaded; move it to rules/");
if (exists("hooks/hooks.json")) fail("hooks/hooks.json is never loaded; use hooks.json at the plugin root");

// skills/
const skillsRoot = path.join(root, "skills");
const skillNames = new Map();
let skillCount = 0;
for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const relative = `skills/${entry.name}/SKILL.md`;
  if (!exists(relative)) {
    fail(`${relative}: missing SKILL.md`);
    continue;
  }
  const parsed = frontmatter(read(relative));
  if (!parsed) {
    fail(`${relative}: invalid YAML frontmatter (the loader skips this skill)`);
    continue;
  }
  const name = parsed.fields.name;
  const description = parsed.fields.description;
  if (!name) fail(`${relative}: missing name`);
  if (!description) fail(`${relative}: missing description`);
  if (name && name !== entry.name) fail(`${relative}: name "${name}" does not match its folder`);
  if (name) {
    if (skillNames.has(name)) fail(`${relative}: duplicate skill name "${name}" (also in ${skillNames.get(name)})`);
    skillNames.set(name, entry.name);
  }
  const size = Buffer.byteLength(parsed.body, "utf8");
  if (size > 24000) fail(`${relative}: body is ${size} bytes, over the 24000-byte limit`);
  skillCount += 1;
}

// agents/
const agentsRoot = path.join(root, "agents");
let agentCount = 0;
const agentNames = new Set();
for (const entry of fs.readdirSync(agentsRoot, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".md")) {
    if (entry.isFile() && entry.name.endsWith(".json")) warn(`agents/${entry.name}: agent.json is ignored`);
    continue;
  }
  const relative = `agents/${entry.name}`;
  const parsed = frontmatter(read(relative));
  if (!parsed) {
    fail(`${relative}: invalid frontmatter`);
    continue;
  }
  if (!parsed.fields.name) fail(`${relative}: missing name`);
  if (!parsed.fields.description) fail(`${relative}: missing description`);
  if (parsed.fields.name) {
    if (agentNames.has(parsed.fields.name)) warn(`${relative}: duplicate agent name "${parsed.fields.name}"`);
    agentNames.add(parsed.fields.name);
  }
  const model = parsed.fields.model;
  if (model && !["pro", "flash", "inherit"].includes(model)) {
    fail(`${relative}: invalid model tier "${model}" (use pro, flash, or inherit)`);
  }
  agentCount += 1;
}

// rules/
const rulesRoot = path.join(root, "rules");
if (fs.existsSync(rulesRoot)) {
  for (const entry of fs.readdirSync(rulesRoot, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const relative = `rules/${entry.name}`;
    const parsed = frontmatter(read(relative));
    if (!parsed) {
      fail(`${relative}: missing frontmatter trigger`);
      continue;
    }
    const trigger = parsed.fields.trigger;
    if (!["always_on", "model_decision", "glob", "manual"].includes(trigger)) {
      fail(`${relative}: invalid trigger "${trigger}"`);
    }
    if (trigger === "model_decision" && !parsed.fields.description) {
      fail(`${relative}: model_decision rules need a description`);
    }
    if (trigger === "glob" && !parsed.fields.globs) {
      fail(`${relative}: glob rules need globs`);
    }
    if (typeof parsed.fields.globs === "string" && parsed.fields.globs.trim().startsWith("[")) {
      fail(`${relative}: globs must be one comma-separated string, not a YAML list`);
    }
    if (Buffer.byteLength(parsed.body, "utf8") > 24000) fail(`${relative}: over the 24000-byte rule limit`);
  }
}

// hooks.json
const hooks = readJson("hooks.json");
if (hooks) {
  const events = ["SessionStart", "PreInvocation", "PostInvocation", "PreToolUse", "PostToolUse", "Stop"];
  for (const [hookName, config] of Object.entries(hooks)) {
    if (config.enabled === false) continue;
    for (const [event, handlers] of Object.entries(config)) {
      if (event === "enabled") continue;
      if (!events.includes(event)) fail(`hooks.json: unknown event "${event}" in hook "${hookName}"`);
      const flat = [].concat(handlers);
      for (const group of flat) {
        const list = group.hooks ? group.hooks : [group];
        if (["PreToolUse", "PostToolUse"].includes(event) && !group.hooks) {
          fail(`hooks.json: ${event} handlers in "${hookName}" need a matcher group`);
        }
        for (const handler of list) {
          const command = handler.command ?? "";
          if (command.includes("PLUGIN_ROOT")) fail(`hooks.json: "${hookName}" uses PLUGIN_ROOT; use a relative path`);
          const script = /(?:^|\s)\.\/(\S+)/.exec(command)?.[1];
          if (script && !exists(script)) fail(`hooks.json: "${hookName}" references missing script ${script}`);
          if (!script) fail(`hooks.json: "${hookName}" must run a bundled relative script`);
        }
      }
    }
  }
}

for (const message of warnings) console.warn(`warning: ${message}`);
if (errors.length > 0) {
  console.error("Package check failed:");
  for (const message of errors) console.error(`- ${message}`);
  process.exit(1);
}
console.log(`Package check passed: ${skillCount} skills, ${agentCount} agents, ${warnings.length} warnings.`);
