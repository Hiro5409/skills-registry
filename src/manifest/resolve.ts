import { existsSync } from "node:fs";
import { join } from "node:path";

import { RegistryError } from "../errors.ts";
import { CHECKOUT, expandPath, BUNDLED_SKILL_NAME } from "../paths.ts";
import type { Manifest } from "./manifest.ts";

export interface ResolvedTarget {
  name: string;
  path: string;
  skills: Array<{ name: string; source: string; isGit: boolean }>;
}

export function resolveProfile(manifest: Manifest, explicit: string | undefined): string {
  const chosen = explicit?.trim() || process.env["SKILLS_REGISTRY_PROFILE"]?.trim();
  const declared = Object.keys(manifest.profiles).sort().join(", ") || "none";
  if (!chosen) {
    throw new RegistryError("PROFILE_ERROR", `No profile specified (declared: ${declared}).`, {
      hint: "Pass --profile <name> or set SKILLS_REGISTRY_PROFILE.",
    });
  }
  if (!(chosen in manifest.profiles)) {
    throw new RegistryError(
      "PROFILE_ERROR",
      `Unknown profile '${chosen}' (declared: ${declared}).`,
    );
  }
  return chosen;
}

export function sourceUrl(manifest: Manifest, profile: string): string {
  return manifest.profiles[profile]?.source_url ?? manifest.source.url;
}

function assertNoReservedSkill(repoDir: string, roots: readonly string[]): void {
  const conflicts = roots
    .map((root) => `${root}/${BUNDLED_SKILL_NAME}`)
    .filter((rel) => existsSync(join(repoDir, rel, "SKILL.md")));
  if (conflicts.length > 0) {
    throw new RegistryError(
      "MANIFEST_INVALID",
      `The source repo contains '${BUNDLED_SKILL_NAME}' (${conflicts.join(", ")}), which ships with the CLI.`,
      { hint: "Remove it from the source repo." },
    );
  }
}

export function resolveTargets(
  manifest: Manifest,
  profile: string,
  bundledDir: string,
): ResolvedTarget[] {
  const checkout = expandPath(CHECKOUT);
  const { roots } = manifest.source;
  assertNoReservedSkill(checkout, roots);

  const missing = new Set<string>();
  const sourceOf = (name: string) => {
    if (name === BUNDLED_SKILL_NAME) return { source: bundledDir, isGit: false };
    const matches = roots.filter((root) => existsSync(join(checkout, root, name, "SKILL.md")));
    if (matches.length !== 1) {
      missing.add(matches.length === 0 ? name : `${name} (in ${matches.join(", ")})`);
      return { source: "", isGit: true };
    }
    return { source: `${CHECKOUT}/${matches[0]}/${name}`, isGit: true };
  };

  const targets = Object.entries(manifest.profiles[profile]?.targets ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, entry]) => {
      const names = new Set([
        ...(entry.sets ?? []).flatMap((set) => manifest.sets[set] ?? []),
        ...(entry.skills ?? []),
      ]);
      return {
        name,
        path: (manifest.targets[name]?.path ?? "").replace(/\/+$/, ""),
        skills: [...names].sort().map((skill) => ({ name: skill, ...sourceOf(skill) })),
      };
    });

  if (missing.size > 0) {
    throw new RegistryError(
      "SKILL_NOT_FOUND",
      `Skills missing from published main or found under more than one root: ${[...missing].join(", ")}`,
      { hint: "Run `skills-registry audit` in the source repo." },
    );
  }
  return targets;
}
