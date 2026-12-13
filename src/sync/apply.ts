import { existsSync, readdirSync, rmdirSync } from "node:fs";
import { dirname, join } from "node:path";

import { RegistryError } from "../errors.ts";
import { loadProfile } from "../manifest/schema.ts";
import { defaultRegistryPath, expandPath, stateRoot } from "../paths.ts";
import { resolveTargets } from "../sources/resolve.ts";
import { withLock } from "./lock.ts";
import { renderMiseConfig } from "./mise-config.ts";
import { checkoutProblem, unappliedFiles, orphanedFiles, withMise } from "./mise.ts";

export interface SyncOptions {
  configPath?: string;
  profile?: string;
  dryRun?: boolean;
  force?: boolean;
}

export interface SyncResult {
  profile: string;
  actions: string[];
  localEdits: string[];
  removedEmptyDirs: string[];
}

const LOCAL_EDIT_LINE = /\(\d+ edited since mise last wrote them\)/;

// mise prunes a removed skill's files and nested folders but leaves the skill folder itself.
function removeEmptySkillDirs(pruned: readonly string[], targetPaths: readonly string[]): string[] {
  const roots = new Set(targetPaths.map(expandPath));
  const removed = new Set<string>();
  for (const file of pruned) {
    let dir = dirname(expandPath(file));
    while (!roots.has(dir) && existsSync(dir) && readdirSync(dir).length === 0) {
      rmdirSync(dir);
      removed.add(dir);
      dir = dirname(dir);
    }
  }
  return [...removed];
}

export function runSync(options: SyncOptions): SyncResult {
  const { profile, targetPaths } = loadProfile(
    options.configPath ?? defaultRegistryPath(),
    options.profile,
  );
  const url = profile.url;

  return withLock(join(stateRoot(), "sync.lock"), () =>
    withMise((mise) => {
      mise.writeConfig(renderMiseConfig(url));
      mise.ok(["bootstrap", "repos", "apply", "--yes"]);
      const problem = checkoutProblem(mise);
      if (problem) throw new RegistryError("MISE_ERROR", problem);

      const targets = resolveTargets(profile, mise.dir);
      mise.writeConfig(renderMiseConfig(url, targets));
      const apply = ["dot", "apply", "--prune", ...(options.force ? ["--force"] : [])];
      const actions = mise
        .ok([...apply, "--dry-run"])
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const localEdits = options.force ? [] : actions.filter((line) => LOCAL_EDIT_LINE.test(line));
      const result = { profile: profile.name, actions, localEdits, removedEmptyDirs: [] };
      if (options.dryRun) return result;

      if (localEdits.length > 0) {
        throw new RegistryError(
          "LOCAL_EDIT",
          `Managed skills have local edits since the last sync:\n  - ${localEdits.join("\n  - ")}`,
          { hint: "Move the edits into the source repo, or pass --force to overwrite them." },
        );
      }
      const pruned = orphanedFiles(mise);
      mise.ok([...apply, "--yes"]);
      const remaining = unappliedFiles(mise);
      if (remaining.length > 0) {
        throw new RegistryError(
          "NOT_CLEAN",
          `Files remain that sync could not apply or remove:\n  - ${remaining.join("\n  - ")}`,
          {
            hint: "Local edits to removed skills stay until you move them or pass --force.",
          },
        );
      }
      return {
        ...result,
        removedEmptyDirs: removeEmptySkillDirs(pruned, targetPaths),
      };
    }),
  );
}
