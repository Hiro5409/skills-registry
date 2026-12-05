import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { RegistryError } from "../errors.ts";
import { SELF_SKILL_NAME } from "../paths.ts";
import { auditSkillDir, repoRoot } from "./audit.ts";
import { isRecord, normalizeIntakeFrontmatter, parseFrontmatter } from "./frontmatter.ts";

export interface IntakeResult {
  destDir: string;
  diffStat: string;
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error) {
    throw new RegistryError("EXTERNAL_COMMAND_ERROR", `Failed to run ${command}`, {
      cause: result.error,
    });
  }
  return result;
}

// gh skill install writes every file without its executable bit; restore it from the upstream tree.
function restoreExecutableBits(staged: string, sourceRepo: string): void {
  const metadata = parseFrontmatter(readFileSync(join(staged, "SKILL.md"), "utf8"))?.["metadata"];
  const upstream = isRecord(metadata) ? metadata["upstream"] : undefined;
  const treeSha = isRecord(upstream) ? upstream["github-tree-sha"] : undefined;
  if (typeof treeSha !== "string") return;
  const tree = run("gh", [
    "api",
    `repos/${sourceRepo}/git/trees/${treeSha}?recursive=1`,
    "--jq",
    '.tree[] | select(.mode == "100755") | .path',
  ]);
  if (tree.status !== 0) {
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      `Failed to read file modes of ${sourceRepo}:\n${tree.stderr.trim()}`,
    );
  }
  for (const path of tree.stdout.split("\n").filter(Boolean)) {
    chmodSync(join(staged, path), 0o755);
  }
}

export function runIntake(
  sourceRepo: string,
  skillSpec: string,
  explicitRepo?: string,
): IntakeResult {
  const at = skillSpec.lastIndexOf("@");
  const skill = at > 0 ? skillSpec.slice(0, at) : "";
  const ref = at > 0 ? skillSpec.slice(at + 1) : "";
  if (!skill || !ref) {
    throw new RegistryError("INVALID_ARGUMENT", "Pin the skill to a tag or commit: <skill>@<ref>.");
  }
  const destBase = join(repoRoot(explicitRepo), "skills", "external");

  const stage = mkdtempSync(join(tmpdir(), "skills-registry-intake-"));
  try {
    const install = run("gh", [
      "skill",
      "install",
      sourceRepo,
      skill,
      "--pin",
      ref,
      "--dir",
      stage,
    ]);
    if (install.status !== 0) {
      throw new RegistryError(
        "EXTERNAL_COMMAND_ERROR",
        `gh skill install failed:\n${install.stderr.trim()}`,
      );
    }
    const installed = readdirSync(stage).filter((name) =>
      existsSync(join(stage, name, "SKILL.md")),
    );
    const name = installed[0];
    if (installed.length !== 1 || !name) {
      throw new RegistryError(
        "EXTERNAL_COMMAND_ERROR",
        `Expected one installed skill, found ${installed.length}.`,
      );
    }
    if (name === SELF_SKILL_NAME) {
      throw new RegistryError(
        "AUDIT_FAILED",
        `'${SELF_SKILL_NAME}' ships with the CLI and cannot be taken in.`,
      );
    }

    const staged = join(stage, name);
    const skillMd = join(staged, "SKILL.md");
    writeFileSync(skillMd, normalizeIntakeFrontmatter(readFileSync(skillMd, "utf8")));
    restoreExecutableBits(staged, sourceRepo);
    const findings = auditSkillDir(staged);
    if (findings.length > 0) {
      throw new RegistryError(
        "AUDIT_FAILED",
        `Audit findings in ${name}:\n  - ${findings.join("\n  - ")}`,
      );
    }

    const destDir = join(destBase, name);
    const diffStat = existsSync(destDir)
      ? run("git", ["diff", "--no-index", "--stat", destDir, staged]).stdout.trim()
      : "";
    rmSync(destDir, { recursive: true, force: true });
    cpSync(staged, destDir, { recursive: true });
    return { destDir, diffStat };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
