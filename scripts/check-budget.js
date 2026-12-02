// Guard the always-on context budget.
//
// Everything measured here is re-sent with every request, whether or not the
// user invokes anything: always-on rules, skill descriptions, and agent
// frontmatter. Bytes are the only honest unit at build time (tokens depend on
// the active model), so the budget is expressed in bytes with a rough token
// estimate for orientation.
//
// The second guard covers content that silently defeats prompt caching: a rule
// that carries a date, a machine-local path, or a hostname changes per machine
// or per day, so the cached prefix stops matching.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const exists = (relative) => fs.existsSync(path.join(root, relative));

// Ceilings, not targets. Raise them deliberately, with a measurement in the
// commit message; never to make a failing check pass.
const LIMITS = {
  rule: 7600, // single always-on rule body
  prefix: 14500, // rules + skill descriptions + agent frontmatter
  skillDescription: 220, // one skill description
};

// Content that makes the always-on prefix machine-specific or time-specific.
const VOLATILE = [
  { pattern: /\b20\d\d-\d\d-\d\d\b/, label: "date literal" },
  { pattern: /(?:\/home\/|\/mnt\/|\/Users\/|[A-Za-z]:\\\\|~\/)/, label: "absolute path" },
  { pattern: /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0)\b/, label: "loopback host" },
  { pattern: /\b[\w.-]+\.lan\b/, label: "machine-local hostname" },
  { pattern: /\{\{|\}\}|<INSERT|<TODO>/, label: "unfilled placeholder" },
];

function frontmatter(source) {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---/.exec(normalized);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(trimmed);
    if (!kv) continue;
    let value = kv[2].trim();
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value);
      } catch {
        // Keep the raw value; check-package already rejects invalid quoting.
      }
    }
    fields[kv[1]] = value;
  }
  return { fields, body: normalized.slice(match[0].length) };
}

const bytes = (text) => Buffer.byteLength(text, "utf8");
const kb = (value) => `${(value / 1024).toFixed(1)} KB`;
const tokens = (value) => `~${Math.round(value / 4).toLocaleString("en-US")} tokens`;

const errors = [];
const rows = [];
let prefixBytes = 0;

// rules/ always-on
let ruleBytes = 0;
const rulesRoot = path.join(root, "rules");
if (fs.existsSync(rulesRoot)) {
  for (const entry of fs.readdirSync(rulesRoot, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const relative = `rules/${entry.name}`;
    const parsed = frontmatter(read(relative));
    if (!parsed) continue; // check-package reports malformed rules
    if (parsed.fields.trigger !== "always_on") continue;
    const size = bytes(parsed.body);
    ruleBytes += size;
    rows.push({ surface: relative, detail: "always-on rule", size });
    if (size > LIMITS.rule) {
      errors.push(
        `${relative}: ${size} bytes of always-on rule, over the ${LIMITS.rule}-byte budget${size > 24000 ? " (and over the 24000-byte loader limit)" : ""}`,
      );
    }
    let lineNumber = 0;
    for (const line of parsed.body.split("\n")) {
      lineNumber += 1;
      for (const { pattern, label } of VOLATILE) {
        if (!pattern.test(line)) continue;
        errors.push(
          `${relative}:${lineNumber}: ${label} in always-on context breaks prompt caching (${line.trim().slice(0, 80)})`,
        );
      }
    }
  }
}
prefixBytes += ruleBytes;

// skills/ descriptions
const skillsRoot = path.join(root, "skills");
if (exists("skills")) {
  let descriptionBytes = 0;
  for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const relative = `skills/${entry.name}/SKILL.md`;
    if (!exists(relative)) continue;
    const parsed = frontmatter(read(relative));
    if (!parsed) continue; // check-skill-metadata reports malformed skills
    const description = parsed.fields.description ?? "";
    const size = bytes(parsed.fields.name ?? "") + bytes(description);
    descriptionBytes += size;
    if (bytes(description) > LIMITS.skillDescription) {
      errors.push(
        `${relative}: description is ${bytes(description)} bytes, over the ${LIMITS.skillDescription}-byte budget (shorten it; the body is only read when invoked)`,
      );
    }
  }
  rows.push({ surface: "skills/*/SKILL.md", detail: "name + description", size: descriptionBytes });
  prefixBytes += descriptionBytes;
}

// agents/ frontmatter
const agentsRoot = path.join(root, "agents");
if (exists("agents")) {
  let agentBytes = 0;
  for (const entry of fs.readdirSync(agentsRoot, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const parsed = frontmatter(read(`agents/${entry.name}`));
    if (!parsed) continue;
    agentBytes += bytes(parsed.fields.name ?? "") + bytes(parsed.fields.description ?? "");
  }
  rows.push({ surface: "agents/*.md", detail: "name + description", size: agentBytes });
  prefixBytes += agentBytes;
}

rows.push({ surface: "TOTAL", detail: "always-on prefix", size: prefixBytes });

if (prefixBytes > LIMITS.prefix) {
  errors.push(
    `always-on prefix is ${prefixBytes} bytes, over the ${LIMITS.prefix}-byte budget (${tokens(prefixBytes - LIMITS.prefix)} of avoidable prefix per request)`,
  );
}

const width = Math.max(...rows.map((row) => row.surface.length));
for (const row of rows) {
  const size = kb(row.size).padStart(8);
  console.log(`${row.surface.padEnd(width)}  ${size}  ${row.detail}`);
}
console.log(`${"".padEnd(width)}  ${tokens(prefixBytes).padStart(8)}  re-sent on every request`);

if (errors.length > 0) {
  console.error("Context budget check failed:");
  for (const message of errors) console.error(`- ${message}`);
  process.exit(1);
}
console.log("Context budget check passed.");
