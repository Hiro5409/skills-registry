import { existsSync, lstatSync, readdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";

import type { ResolvedTarget } from "../manifest/resolve.ts";
import type { RuntimeEnv } from "../paths.ts";
import { verifiedRecordedSkillDirs } from "./state.ts";
import type { DeliveryState } from "./state.ts";

export interface CleanupResult {
  removedDirs: string[];
  nonEmptyDirs: string[];
}

export function planSkillRealPaths(targets: readonly ResolvedTarget[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const target of targets) {
    for (const skill of target.skills) {
      const realDir = join(target.realPath, skill.name);
      map.set(realDir, `${target.path}/${skill.name}`);
    }
  }
  return map;
}

/**
 * mise `--prune` removes deployed files and any nested subdirectories it emptied,
 * leaving only the top-level skill root directory behind.
 */
export function cleanupObsoleteEmptyRoots(
  previous: DeliveryState | null,
  targets: readonly ResolvedTarget[],
  runtime?: RuntimeEnv,
): CleanupResult {
  const removedDirs: string[] = [];
  const nonEmptyDirs: string[] = [];

  const prevDirs = verifiedRecordedSkillDirs(previous, runtime);
  const desiredRealDirs = planSkillRealPaths(targets);

  for (const [realDir, rawDir] of [...prevDirs.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (desiredRealDirs.has(realDir)) continue;
    if (!existsSync(rawDir)) continue;
    const stat = lstatSync(rawDir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
    if (readdirSync(rawDir).length === 0) {
      rmdirSync(rawDir);
      removedDirs.push(rawDir);
    } else {
      nonEmptyDirs.push(rawDir);
    }
  }

  return { removedDirs, nonEmptyDirs };
}
