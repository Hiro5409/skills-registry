import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { RegistryError } from "../errors.ts";
import { SELF_SKILL_NAME } from "../paths.ts";
import { isRecord, parseFrontmatter, parseYamlMapping } from "./frontmatter.ts";

export const DEFAULT_AUDIT_ROOTS = ["skills/custom", "skills/external"] as const;

export interface AuditOptions {
  paths?: readonly string[];
  repoRoot?: string;
  roots?: readonly string[];
  runGhPublish?: boolean;
}

export interface AuditReport {
  ok: boolean;
  findings: string[];
}

export function findGitRoot(startDir: string): string | null {
  const res = spawnSync("git", ["-C", startDir, "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (res.status === 0 && res.stdout.trim()) {
    return res.stdout.trim();
  }
  return null;
}

export function auditSkillDir(skillDir: string): string[] {
  const findings: string[] = [];
  const skillMd = join(skillDir, "SKILL.md");
  if (!existsSync(skillMd) || !statSync(skillMd).isFile()) {
    return [`${skillDir}: missing SKILL.md`];
  }

  const text = readFileSync(skillMd, "utf8");
  const fm = parseFrontmatter(text);
  if (!fm) {
    return [`${skillMd}: invalid or missing YAML frontmatter`];
  }
  if (!fm["name"]) {
    findings.push(`${skillMd}: missing frontmatter 'name'`);
  }
  if (!fm["description"]) {
    findings.push(`${skillMd}: missing frontmatter 'description'`);
  }

  return [
    ...findings,
    ...invocationPolicyFindings(skillMd, fm["disable-model-invocation"] === true),
    ...strayGithubMetadataFindings(skillMd, fm["metadata"]),
  ];
}

function invocationPolicyFindings(skillMd: string, claudeExplicit: boolean): string[] {
  const openaiYaml = join(dirname(skillMd), "agents", "openai.yaml");
  const openaiConfig =
    existsSync(openaiYaml) && statSync(openaiYaml).isFile()
      ? parseYamlMapping(readFileSync(openaiYaml, "utf8"))
      : null;
  const policy = openaiConfig?.["policy"];
  const codexExplicit =
    (isRecord(policy) && policy["allow_implicit_invocation"] === false) ||
    openaiConfig?.["allow_implicit_invocation"] === false;

  if (claudeExplicit === codexExplicit) return [];
  return [
    `${skillMd}: invocation policy mismatch (disable-model-invocation=${claudeExplicit}, allow_implicit_invocation=${!codexExplicit})`,
  ];
}

function strayGithubMetadataFindings(skillMd: string, metadata: unknown): string[] {
  if (!isRecord(metadata)) return [];
  return Object.keys(metadata)
    .filter((key) => key.startsWith("github-"))
    .sort()
    .map((key) => `${skillMd}: stray metadata.${key} (move under metadata.upstream.*)`);
}

export function checkRepoPackages(
  repoRoot: string,
  roots: readonly string[] = DEFAULT_AUDIT_ROOTS,
): { findings: string[]; skillDirs: string[] } {
  const findings: string[] = [];
  const skillDirs: string[] = [];
  const seen = new Map<string, string>();
  const isGit = existsSync(join(repoRoot, ".git"));

  for (const rawRoot of roots) {
    const rootDir = join(repoRoot, rawRoot);
    if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) continue;

    for (const entry of readdirSync(rootDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (!entry.isDirectory()) continue;
      const pkgDir = join(rootDir, entry.name);
      const relPkg = relative(repoRoot, pkgDir);
      const relSkill = join(relPkg, "SKILL.md");

      if (isGit) {
        const tracked = spawnSync(
          "git",
          ["-C", repoRoot, "ls-files", "--error-unmatch", "--", relSkill],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        );
        if (tracked.status !== 0) {
          findings.push(
            `Not a committed package: ${relPkg}/ (leftover of a move or removal, or unfinished intake)`,
          );
        }
      }

      const prev = seen.get(entry.name);
      if (entry.name === SELF_SKILL_NAME) {
        findings.push(
          `reserved package name '${SELF_SKILL_NAME}' in ${relPkg} (bundled with the CLI; remove it from the repository)`,
        );
      } else if (prev) {
        findings.push(`duplicate package name '${entry.name}' in ${prev} and ${relPkg}`);
      } else {
        seen.set(entry.name, relPkg);
      }

      if (existsSync(join(pkgDir, "SKILL.md"))) {
        skillDirs.push(pkgDir);
      }
    }
  }

  return { findings, skillDirs };
}

function hasCommand(cmd: string): boolean {
  const res = spawnSync(cmd, ["--version"], { stdio: "ignore" });
  return !res.error;
}

export function runAudit(options: AuditOptions = {}): AuditReport {
  const explicitPaths = (options.paths ?? []).map((p) => resolve(p));
  const roots = options.roots && options.roots.length > 0 ? options.roots : DEFAULT_AUDIT_ROOTS;
  const repoRoot =
    explicitPaths.length === 0
      ? options.repoRoot
        ? resolve(options.repoRoot)
        : findGitRoot(process.cwd())
      : null;

  if (explicitPaths.length === 0 && !repoRoot) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      "Pass one or more skill directories, or run inside a skills git repository.",
    );
  }

  const findings: string[] = [];
  let skillDirs: string[];
  if (repoRoot && explicitPaths.length === 0) {
    const repoCheck = checkRepoPackages(repoRoot, roots);
    findings.push(...repoCheck.findings);
    skillDirs = repoCheck.skillDirs;
  } else {
    skillDirs = explicitPaths;
  }

  for (const dir of skillDirs) {
    findings.push(...auditSkillDir(dir));
  }

  if (
    repoRoot &&
    explicitPaths.length === 0 &&
    options.runGhPublish !== false &&
    hasCommand("gh")
  ) {
    const pub = spawnSync("gh", ["skill", "publish", "--dry-run"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (pub.status !== 0) {
      const detail = [pub.stdout.trim(), pub.stderr.trim()].filter(Boolean).join("\n");
      findings.push(`gh skill publish --dry-run failed:\n${detail}`);
    }
  }

  return {
    ok: findings.length === 0,
    findings,
  };
}
