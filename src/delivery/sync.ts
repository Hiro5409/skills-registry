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
import { join, relative, sep } from "node:path";

import { RegistryError } from "../errors.ts";
import { loadManifest } from "../manifest/manifest.ts";
import { resolveDelivery, resolveProfile, sourceUrl } from "../manifest/resolve.ts";
import { defaultRegistryPath, expandPath, stateRoot } from "../paths.ts";
import { bundledSkillDir } from "../self-skill/bundled.ts";
import { checkoutProblem, leftovers, orphanedFiles, withMise } from "./mise.ts";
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
  editedCopies: string[];
  removedEmptyDirs: string[];
}

const EDITED_COPY = /\(\d+ edited since mise last wrote them\)/;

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
function removeEmptySkillDirs(
  pruned: readonly { target: string; group: string }[],
  targetPaths: Readonly<Record<string, { path: string }>>,
): string[] {
  const skillDirs = new Set<string>();
  for (const file of pruned) {
    const root = targetPaths[file.group]?.path;
    if (root === undefined) continue;
    const base = expandPath(root);
    skillDirs.add(join(base, relative(base, expandPath(file.target)).split(sep)[0] ?? ""));
  }
  return [...skillDirs].filter((dir) => {
    if (!existsSync(dir) || readdirSync(dir).length > 0) return false;
    rmdirSync(dir);
    return true;
  });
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

      const targets = resolveDelivery(manifest, profile, bundledSkillDir());
      mise.writeConfig(renderMiseConfig(url, targets));
      const apply = ["dot", "apply", "--prune", ...(options.force ? ["--force"] : [])];
      const actions = mise
        .ok([...apply, "--dry-run"])
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const editedCopies = options.force ? [] : actions.filter((line) => EDITED_COPY.test(line));
      const result = { profile, actions, editedCopies, removedEmptyDirs: [] };
      if (options.dryRun) return result;

      if (editedCopies.length > 0) {
        throw new RegistryError(
          "EDITED_COPY",
          `Delivered copies were edited after delivery:\n  - ${editedCopies.join("\n  - ")}`,
          { hint: "Move the edits into the skills repository, or pass --force to overwrite them." },
        );
      }
      const pruned = orphanedFiles(mise);
      mise.ok([...apply, "--yes"]);
      const remaining = leftovers(mise);
      if (remaining.length > 0) {
        throw new RegistryError(
          "NOT_CLEAN",
          `Files remain that sync could not apply or remove:\n  - ${remaining.join("\n  - ")}`,
          {
            hint: "Edited copies of removed skills stay until you move the edits or pass --force.",
          },
        );
      }
      return {
        ...result,
        removedEmptyDirs: removeEmptySkillDirs(pruned, manifest.targets),
      };
    }),
  );
}
