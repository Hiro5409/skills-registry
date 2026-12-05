import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  rmdirSync,
  rmSync,
  writeSync,
} from "node:fs";
import { dirname, join } from "node:path";

import { bundledSkillDir } from "../bundled-skill.ts";
import { RegistryError } from "../errors.ts";
import { loadManifest } from "../manifest/manifest.ts";
import { resolveTargets, resolveProfile, sourceUrl } from "../manifest/resolve.ts";
import { defaultRegistryPath, expandPath, stateRoot } from "../paths.ts";
import { checkoutProblem, unappliedFiles, orphanedFiles, withMise } from "./mise.ts";
import { renderMiseConfig } from "./render.ts";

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

function withLock<T>(fn: () => T): T {
  mkdirSync(stateRoot(), { recursive: true });
  const lock = join(stateRoot(), "sync.lock");
  let fd: number;
  try {
    fd = openSync(lock, "wx");
  } catch (cause) {
    throw new RegistryError("IO_ERROR", `Another sync holds ${lock}.`, {
      cause,
      hint: `If no sync is running, remove ${lock} and retry.`,
    });
  }
  try {
    writeSync(fd, `${process.pid}\n`);
    closeSync(fd);
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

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
  const manifest = loadManifest(options.configPath ?? defaultRegistryPath());
  const profile = resolveProfile(manifest, options.profile);
  const url = sourceUrl(manifest, profile);

  return withLock(() =>
    withMise((mise) => {
      mise.writeConfig(renderMiseConfig(url));
      mise.ok(["bootstrap", "repos", "apply", "--yes"]);
      const problem = checkoutProblem(mise);
      if (problem) throw new RegistryError("MISE_ERROR", problem);

      const targets = resolveTargets(manifest, profile, bundledSkillDir());
      mise.writeConfig(renderMiseConfig(url, targets));
      const apply = ["dot", "apply", "--prune", ...(options.force ? ["--force"] : [])];
      const actions = mise
        .ok([...apply, "--dry-run"])
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const localEdits = options.force ? [] : actions.filter((line) => LOCAL_EDIT_LINE.test(line));
      const result = { profile, actions, localEdits, removedEmptyDirs: [] };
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
        removedEmptyDirs: removeEmptySkillDirs(
          pruned,
          Object.values(manifest.targets).map((target) => target.path),
        ),
      };
    }),
  );
}
