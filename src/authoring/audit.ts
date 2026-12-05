import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { RegistryError } from "../errors.ts";
import { BUNDLED_SKILL_NAME, workingClone } from "../paths.ts";
import { isRecord, parseFrontmatter, parseYamlMapping } from "./frontmatter.ts";

export const SKILL_ROOTS = ["skills/custom", "skills/external"] as const;

export function repoRoot(explicit: string | undefined): string {
  const configured = explicit ? resolve(explicit) : workingClone();
  if (configured) return configured;
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
  const root = result.status === 0 ? result.stdout.trim() : "";
  if (!root) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      "Run inside the working clone, pass --repo <path>, or set SKILLS_REGISTRY_REPO.",
    );
  }
  return root;
}

export function auditSkillDir(skillDir: string): string[] {
  const skillMd = join(skillDir, "SKILL.md");
  if (!existsSync(skillMd)) return [`${skillDir}: missing SKILL.md`];
  const frontmatter = parseFrontmatter(readFileSync(skillMd, "utf8"));
  if (!frontmatter) return [`${skillMd}: invalid or missing YAML frontmatter`];

  const findings = ["name", "description"]
    .filter((key) => !frontmatter[key])
    .map((key) => `${skillMd}: missing frontmatter '${key}'`);

  const openaiYaml = join(skillDir, "agents", "openai.yaml");
  const openai = existsSync(openaiYaml) ? parseYamlMapping(readFileSync(openaiYaml, "utf8")) : null;
  const policy = openai?.["policy"];
  const codexExplicit = isRecord(policy) && policy["allow_implicit_invocation"] === false;
  const claudeExplicit = frontmatter["disable-model-invocation"] === true;
  if (claudeExplicit !== codexExplicit) {
    findings.push(
      `${skillMd}: disable-model-invocation (${claudeExplicit}) disagrees with agents/openai.yaml policy.allow_implicit_invocation (${!codexExplicit})`,
    );
  }

  const metadata = frontmatter["metadata"];
  if (isRecord(metadata)) {
    for (const key of Object.keys(metadata).filter((k) => k.startsWith("github-"))) {
      findings.push(`${skillMd}: move metadata.${key} under metadata.upstream`);
    }
  }
  return findings;
}

export function skillFindings(root: string): string[] {
  const findings: string[] = [];
  const seen = new Map<string, string>();
  for (const skillRoot of SKILL_ROOTS) {
    const dir = join(root, skillRoot);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const rel = `${skillRoot}/${entry.name}`;
      const tracked = spawnSync(
        "git",
        ["-C", root, "ls-files", "--error-unmatch", `${rel}/SKILL.md`],
        {
          stdio: "ignore",
        },
      );
      if (tracked.status !== 0) findings.push(`${rel}: SKILL.md is not committed`);
      if (entry.name === BUNDLED_SKILL_NAME) {
        findings.push(
          `${rel}: '${BUNDLED_SKILL_NAME}' ships with the CLI; remove it from the repository`,
        );
      }
      const earlier = seen.get(entry.name);
      if (earlier) findings.push(`${rel}: duplicate skill name, also in ${earlier}`);
      seen.set(entry.name, rel);
      findings.push(...auditSkillDir(join(root, rel)));
    }
  }
  return findings;
}

export function runAudit(explicitRepo: string | undefined): string[] {
  const root = repoRoot(explicitRepo);
  const findings = skillFindings(root);
  const publish = spawnSync("gh", ["skill", "publish", "--dry-run"], {
    cwd: root,
    encoding: "utf8",
  });
  if (!publish.error && publish.status !== 0) {
    findings.push(`gh skill publish --dry-run failed:\n${publish.stdout}${publish.stderr}`.trim());
  }
  return findings;
}
