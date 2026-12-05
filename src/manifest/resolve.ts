import { existsSync, statSync } from "node:fs";
import { join } from "node:path";

import { RegistryError } from "../errors.ts";
import {
  assertContainedPath,
  DEFAULT_CHECKOUT,
  expandPath,
  getEnv,
  resolveRealPathAllowMissing,
  SELF_SKILL_NAME,
} from "../paths.ts";
import type { RuntimeEnv } from "../paths.ts";
import type { Manifest, TargetOs } from "./schema.ts";

export interface TargetSkillSelection {
  name: string;
  path: string;
  skills: string[];
}

interface ResolvedSkill {
  name: string;
  source: string;
  isGit: boolean;
}

export interface ResolvedTarget {
  name: string;
  path: string;
  realPath: string;
  skills: ResolvedSkill[];
}

function osMatches(allowed: readonly TargetOs[] | undefined, activeOs: TargetOs): boolean {
  return allowed === undefined || allowed.includes(activeOs);
}

export function resolveProfile(
  manifest: Manifest,
  explicit: string | undefined,
  runtime?: RuntimeEnv,
): string {
  const declared = Object.keys(manifest.profiles).sort();
  const envProfile = getEnv(runtime)["SKILLS_REGISTRY_PROFILE"]?.trim();
  const chosen = explicit?.trim() || envProfile;

  if (!chosen) {
    throw new RegistryError(
      "PROFILE_ERROR",
      `No profile specified (declared: ${declared.join(", ") || "none"}).`,
      { hint: "Pass --profile <name> or set SKILLS_REGISTRY_PROFILE." },
    );
  }
  if (!(chosen in manifest.profiles)) {
    throw new RegistryError(
      "PROFILE_ERROR",
      `Unknown profile '${chosen}' (declared: ${declared.join(", ") || "none"}).`,
    );
  }
  return chosen;
}

export function resolveTargetSelections(
  manifest: Manifest,
  profileName: string,
  activeOs: TargetOs,
): TargetSkillSelection[] {
  const profile = manifest.profiles[profileName];
  if (!profile) {
    throw new RegistryError("PROFILE_ERROR", `Unknown profile '${profileName}'.`);
  }
  if (!osMatches(profile.os, activeOs)) {
    throw new RegistryError(
      "PROFILE_ERROR",
      `Profile '${profileName}' does not apply to current OS '${activeOs}'.`,
    );
  }

  const results: TargetSkillSelection[] = [];
  for (const tname of Object.keys(profile.targets).sort()) {
    const targetDef = manifest.targets[tname];
    const profileTarget = profile.targets[tname];
    if (!targetDef || !profileTarget) continue;
    if (!osMatches(targetDef.os, activeOs) || !osMatches(profileTarget.os, activeOs)) {
      continue;
    }

    const skills = new Set<string>();
    for (const setName of profileTarget.sets ?? []) {
      const setDef = manifest.sets[setName];
      if (setDef && osMatches(setDef.os, activeOs)) {
        for (const s of setDef.skills) skills.add(s);
      }
    }
    for (const s of profileTarget.skills ?? []) {
      skills.add(s);
    }
    for (const s of profileTarget.exclude ?? []) {
      skills.delete(s);
    }

    results.push({
      name: tname,
      path: targetDef.path.replace(/\/+$/, ""),
      skills: [...skills].sort(),
    });
  }

  return results;
}

export function assertNoReservedSkillInRepo(repoDir: string, roots: readonly string[]): void {
  const conflicts: string[] = [];
  for (const rawRoot of roots) {
    const cleanRoot = rawRoot.replace(/\/+$/, "");
    const rel = `${cleanRoot}/${SELF_SKILL_NAME}`;
    const skillMd = join(repoDir, rel, "SKILL.md");
    if (existsSync(skillMd) && statSync(skillMd).isFile()) {
      conflicts.push(rel);
    }
  }
  if (conflicts.length > 0) {
    throw new RegistryError(
      "SKILL_AMBIGUOUS",
      `Repository contains reserved skill '${SELF_SKILL_NAME}' (${conflicts.join(", ")}).`,
      {
        hint: `'${SELF_SKILL_NAME}' is bundled with the CLI; remove it from the skills repository.`,
      },
    );
  }
}

export function resolveDeploymentPlan(
  manifest: Manifest,
  selections: readonly TargetSkillSelection[],
  checkoutDir: string,
  selfSkillDir: string,
  runtime?: RuntimeEnv,
): ResolvedTarget[] {
  assertNoReservedSkillInRepo(checkoutDir, manifest.source.roots);

  const checkoutRaw = (manifest.source.checkout ?? DEFAULT_CHECKOUT).replace(/\/+$/, "");
  const repoSkillNames = new Set<string>();
  for (const sel of selections) {
    for (const name of sel.skills) {
      if (name !== SELF_SKILL_NAME) repoSkillNames.add(name);
    }
  }

  const repoSources = new Map<string, string>();
  const missing: string[] = [];
  const ambiguous: string[] = [];

  for (const name of [...repoSkillNames].sort()) {
    const matches: string[] = [];
    for (const rawRoot of manifest.source.roots) {
      const cleanRoot = rawRoot.replace(/\/+$/, "");
      const rel = `${cleanRoot}/${name}`;
      const skillMd = join(checkoutDir, rel, "SKILL.md");
      if (existsSync(skillMd) && statSync(skillMd).isFile()) {
        matches.push(rel);
      }
    }
    if (matches.length === 0) {
      missing.push(name);
    } else if (matches.length > 1) {
      ambiguous.push(`${name} (${matches.join(", ")})`);
    } else if (matches[0]) {
      repoSources.set(name, `${checkoutRaw}/${matches[0]}`);
    }
  }

  if (missing.length > 0) {
    throw new RegistryError(
      "SKILL_NOT_FOUND",
      `Skills missing from published checkout ${checkoutDir}: ${missing.join(", ")}`,
    );
  }
  if (ambiguous.length > 0) {
    throw new RegistryError(
      "SKILL_AMBIGUOUS",
      `Ambiguous skill names across source.roots: ${ambiguous.join(", ")}`,
      { hint: "Run `skills-registry audit` in the skills repository to resolve duplicate names." },
    );
  }

  return selections.map((sel) => {
    const expandedTarget = expandPath(sel.path, runtime);
    const realPath = resolveRealPathAllowMissing(expandedTarget);
    const skills: ResolvedSkill[] = sel.skills.map((name) => {
      assertContainedPath(join(expandedTarget, name), realPath, `target '${sel.name}'`);
      if (name === SELF_SKILL_NAME) {
        return { name, source: selfSkillDir, isGit: false };
      }
      const source = repoSources.get(name);
      if (!source) {
        throw new RegistryError("SKILL_NOT_FOUND", `Unresolved skill '${name}'.`);
      }
      return { name, source, isGit: true };
    });
    return {
      name: sel.name,
      path: sel.path,
      realPath,
      skills,
    };
  });
}
