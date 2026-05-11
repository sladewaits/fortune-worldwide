import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { broadcast } from "./broadcast.js";

const projectsRoot = () =>
  process.env.NOVA_PROJECTS_ROOT
    ? path.resolve(process.env.NOVA_PROJECTS_ROOT.replace(/^~/, os.homedir()))
    : path.join(os.homedir(), "NovaProjects");

function slug(s: string) {
  return s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "untitled";
}

/**
 * Interprets free-form text into concrete, local actions.
 * Extend this file to add integrations (APIs, git, build runners).
 */
export async function runTaskFromText(id: string, text: string) {
  const t = text.trim();
  const lower = t.toLowerCase();

  broadcast({
    id,
    type: "log",
    level: "info",
    message: "Parsing intent…",
  });

  const projectMatch = t.match(
    /(?:create|new|start|make|build)\s+(?:a\s+)?(?:project|app|repo|site)\s+(?:called|named)?\s*["']?([^"'\n]+?)["']?\s*$/i
  );
  if (projectMatch) {
    const name = projectMatch[1].trim();
    await createProject(id, name, t);
    return;
  }

  if (/^help\b|^commands\b/i.test(t)) {
    broadcast({
      id,
      type: "log",
      level: "info",
      message:
        "Commands: say “create project My Idea” to scaffold a folder under ~/NovaProjects (or NOVA_PROJECTS_ROOT). Anything else is saved as a mission note.",
    });
    broadcast({ id, type: "task_done", summary: "Listed built-in commands." });
    return;
  }

  if (lower.startsWith("shell:") || lower.startsWith("run:")) {
    broadcast({
      id,
      type: "log",
      level: "warn",
      message:
        "Shell from remote text is disabled by default. Use your Mac terminal or set NOVA_ALLOW_SHELL=1 after reviewing security implications.",
    });
    broadcast({ id, type: "task_done", summary: "Shell blocked (safety)." });
    return;
  }

  await saveMissionNote(id, t);
}

async function createProject(id: string, displayName: string, fullBrief: string) {
  const root = projectsRoot();
  const dir = path.join(root, slug(displayName));
  broadcast({ id, type: "log", level: "info", message: `Workspace: ${dir}` });

  await fs.mkdir(dir, { recursive: true });
  const readme = `# ${displayName}

Started from Nova Command Center.

## Brief (from your message)

${fullBrief}

## Next steps

- [ ] Define scope
- [ ] Choose stack
- [ ] First commit
`;
  const brief = `# Mission brief

${fullBrief}

_Generated ${new Date().toISOString()}_
`;
  await fs.writeFile(path.join(dir, "README.md"), readme, "utf8");
  await fs.writeFile(path.join(dir, "BRIEF.md"), brief, "utf8");

  broadcast({ id, type: "log", level: "success", message: `Created project scaffold: ${dir}` });
  broadcast({
    id,
    type: "task_done",
    summary: `Project “${displayName}” created with README and BRIEF.`,
  });
}

async function saveMissionNote(id: string, text: string) {
  const inbox = path.join(projectsRoot(), "_inbox");
  await fs.mkdir(inbox, { recursive: true });
  const file = path.join(inbox, `note-${Date.now()}.md`);
  await fs.writeFile(file, `# Inbox note\n\n${text}\n`, "utf8");
  broadcast({
    id,
    type: "log",
    level: "success",
    message: `Saved mission note: ${file}`,
  });
  broadcast({
    id,
    type: "task_done",
    summary: "Stored as inbox note (no project keyword detected).",
  });
}
