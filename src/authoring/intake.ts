import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { RegistryError } from "../errors.ts";
import { assertContainedPath, resolveRealPathAllowMissing, SELF_SKILL_NAME } from "../paths.ts";
import { auditSkillDir, findGitRoot } from "./audit.ts";
import { normalizeIntakeFrontmatter } from "./frontmatter.ts";

export interface IntakeOptions {
  sourceRepo: string;
  skillSpec: string;
  pin?: string;
  repoRoot?: string;
  destRelDir?: string;
  noAudit?: boolean;
  env?: NodeJS.ProcessEnv;
}

export interface IntakeResult {
  packageName: string;
  destDir: string;
  diffStat: string;
  replaced: boolean;
}

function parsePinnedSkillSpec(skillSpec: string, pinFlag?: string): { skill: string; ref: string } {
  const atIndex = skillSpec.lastIndexOf("@");
  let skill = skillSpec;
  let inlineRef: string | undefined;
  if (atIndex > 0) {
    skill = skillSpec.slice(0, atIndex);
    inlineRef = skillSpec.slice(atIndex + 1).trim();
  }
  const flagRef = pinFlag?.trim();
  if (inlineRef && flagRef && inlineRef !== flagRef) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      `Conflicting refs: '${inlineRef}' in skill spec and '--pin ${flagRef}'.`,
    );
  }
  const ref = inlineRef || flagRef;
  if (!skill || !ref) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      "A pinned ref (commit SHA or git tag) is required for intake.",
      { hint: "Pass `<skill>@<ref>` or `--pin <ref>`." },
    );
  }
  return { skill, ref };
}

function buildGhSkillInstallArgs(
  sourceRepo: string,
  skill: string,
  ref: string,
  stageDir: string,
): string[] {
  return ["skill", "install", sourceRepo, skill, "--pin", ref, "--dir", stageDir];
}

function replaceDirSafely(stagedDir: string, destBase: string, packageName: string): void {
  const destDir = join(destBase, packageName);
  const siblingTmp = mkdtempSync(join(destBase, `.intake-${packageName}-`));
  const readyCopy = join(siblingTmp, "new");
  const backupDir = join(siblingTmp, "backup");
  const cleanup = { preserveBackup: false };

  try {
    try {
      cpSync(stagedDir, readyCopy, { recursive: true });
    } catch (cause) {
      throw new RegistryError("IO_ERROR", `Failed to stage copy for ${destDir}`, { cause });
    }

    if (!existsSync(destDir)) {
      renameSync(readyCopy, destDir);
      return;
    }

    try {
      renameSync(destDir, backupDir);
    } catch (cause) {
      throw new RegistryError("IO_ERROR", `Failed to move existing ${destDir} aside`, { cause });
    }

    try {
      renameSync(readyCopy, destDir);
    } catch (replaceError) {
      try {
        renameSync(backupDir, destDir);
      } catch (rollbackError) {
        cleanup.preserveBackup = true;
        throw new RegistryError(
          "IO_ERROR",
          `Failed to replace ${destDir} and failed to restore the original from ${backupDir}.`,
          {
            cause: rollbackError,
            hint: `Original skill directory is preserved at ${backupDir}; restore it manually.`,
          },
        );
      }
      throw new RegistryError("IO_ERROR", `Failed to replace ${destDir} (original restored).`, {
        cause: replaceError,
      });
    }
  } finally {
    if (!cleanup.preserveBackup) rmSync(siblingTmp, { recursive: true, force: true });
  }
}

export function runIntake(options: IntakeOptions): IntakeResult {
  const { skill, ref } = parsePinnedSkillSpec(options.skillSpec, options.pin);
  const repoRoot = options.repoRoot ? resolve(options.repoRoot) : findGitRoot(process.cwd());
  if (!repoRoot) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      "Skills repository not found; run inside the repository or pass --repo <path>.",
    );
  }

  const repoReal = resolveRealPathAllowMissing(repoRoot);
  const destRelDir = options.destRelDir ?? "skills/external";
  const destBase = assertContainedPath(join(repoRoot, destRelDir), repoReal, "--dest");
  mkdirSync(destBase, { recursive: true });

  const stage = mkdtempSync(join(tmpdir(), "skills-registry-intake-"));
  try {
    const ghArgs = buildGhSkillInstallArgs(options.sourceRepo, skill, ref, stage);
    const res = spawnSync("gh", ghArgs, {
      env: options.env ?? process.env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (res.error) {
      const err = res.error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        throw new RegistryError("EXTERNAL_COMMAND_ERROR", "Required command not found: gh", {
          cause: err,
        });
      }
      throw new RegistryError("EXTERNAL_COMMAND_ERROR", "Failed to execute gh skill install", {
        cause: err,
      });
    }
    if (res.status !== 0) {
      const detail = [res.stdout.trim(), res.stderr.trim()].filter(Boolean).join("\n");
      throw new RegistryError("EXTERNAL_COMMAND_ERROR", `gh skill install failed:\n${detail}`);
    }

    const installedDirs = readdirSync(stage, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(stage, entry.name, "SKILL.md")))
      .map((entry) => join(stage, entry.name))
      .sort();

    if (installedDirs.length !== 1) {
      throw new RegistryError(
        "EXTERNAL_COMMAND_ERROR",
        `Expected 1 installed skill directory in staging dir, found ${installedDirs.length}.`,
      );
    }

    const stagedDir = installedDirs[0];
    if (!stagedDir) {
      throw new RegistryError("UNEXPECTED", "Missing staged skill directory.");
    }
    const packageName = stagedDir.slice(stage.length + 1);
    if (packageName === SELF_SKILL_NAME) {
      throw new RegistryError(
        "AUDIT_FAILED",
        `Cannot intake reserved package name '${SELF_SKILL_NAME}' (bundled with the CLI).`,
      );
    }

    const skillMdPath = join(stagedDir, "SKILL.md");
    const normalized = normalizeIntakeFrontmatter(readFileSync(skillMdPath, "utf8"));
    writeFileSync(skillMdPath, normalized, "utf8");

    if (!options.noAudit) {
      const findings = auditSkillDir(stagedDir);
      if (findings.length > 0) {
        throw new RegistryError(
          "AUDIT_FAILED",
          `Intake aborted; audit findings in ${packageName}:\n  - ${findings.join("\n  - ")}`,
        );
      }
    }

    const destDir = assertContainedPath(join(destBase, packageName), destBase, "intake target");
    let diffStat = "";
    const replaced = existsSync(destDir) && statSync(destDir).isDirectory();
    if (replaced) {
      const diff = spawnSync("git", ["diff", "--no-index", "--stat", destDir, stagedDir], {
        env: options.env ?? process.env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      if (diff.error) {
        throw new RegistryError("EXTERNAL_COMMAND_ERROR", "Failed to run git diff", {
          cause: diff.error,
        });
      }
      if (diff.status !== 0 && diff.status !== 1) {
        throw new RegistryError(
          "EXTERNAL_COMMAND_ERROR",
          `git diff --no-index failed (exit ${diff.status}):\n${diff.stderr.trim()}`,
        );
      }
      diffStat = diff.stdout.trim();
    }

    replaceDirSafely(stagedDir, destBase, packageName);

    return {
      packageName,
      destDir,
      diffStat,
      replaced,
    };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
