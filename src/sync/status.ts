import { existsSync, lstatSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { isErrno } from "../errors.ts";
import type { Profile } from "../manifest/profiles.ts";
import { loadProfile } from "../manifest/schema.ts";
import { CHECKOUT, defaultRegistryPath, expandPath, workingClone } from "../paths.ts";
import { resolveTargets } from "../sources/resolve.ts";
import { renderMiseConfig } from "./mise-config.ts";
import { checkoutProblem, dotStatus, withMise } from "./mise.ts";

export interface StatusReport {
  status: "OK" | "OUT OF SYNC" | "UNKNOWN";
  profile: string;
  manifest: string;
  repository: string;
  workingClone: { path: string; exists: boolean } | undefined;
  warnings: string[];
  problems: string[];
  diff: string;
}

function targetWarnings(profile: Profile, orphaned: readonly string[]): string[] {
  const warnings: string[] = [];

  function inspect<T>(path: string, read: (absolute: string) => T): T | undefined {
    try {
      return read(expandPath(path));
    } catch (error) {
      if (!isErrno(error, "ENOENT", "ENOTDIR", "ELOOP"))
        warnings.push(`could not inspect ${path} (${String(error)})`);
    }
  }

  // lstat follows aliases of the target root but keeps a link to a skill distinct.
  function entryId(dir: string): string | undefined {
    const entry = inspect(dir, (path) => lstatSync(path, { bigint: true, throwIfNoEntry: false }));
    if (!entry || !(entry.isDirectory() || entry.isSymbolicLink())) return;
    return entry.dev && entry.ino ? `${entry.dev}:${entry.ino}` : dir;
  }

  const managed = new Set<string>();
  for (const { path, skills } of profile.targets)
    for (const { name } of skills) managed.add(join(path, name));
  for (const file of orphaned) if (basename(file) === "SKILL.md") managed.add(dirname(file));

  const seen = new Set(Array.from(managed, entryId));
  for (const { name: target, path, unmanaged } of profile.targets) {
    const names = inspect(path, (root) => readdirSync(root));
    for (const name of names?.sort() ?? []) {
      const dir = join(path, name);
      if (managed.has(dir)) continue;
      const id = entryId(dir);
      if (!id || seen.has(id)) continue;
      const file = inspect(dir, (root) =>
        statSync(join(root, "SKILL.md"), { throwIfNoEntry: false }),
      );
      if (file?.isFile() && !unmanaged.has(name)) {
        seen.add(id);
        warnings.push(`unmanaged skill ${dir} (target: ${target})`);
      }
    }
  }
  return warnings;
}

export function runStatus(options: { configPath?: string; profile?: string }): StatusReport {
  const manifestPath = expandPath(options.configPath ?? defaultRegistryPath());
  const { profile } = loadProfile(manifestPath, options.profile);
  const clone = workingClone();
  const setup = {
    profile: profile.name,
    manifest: manifestPath,
    repository: profile.url,
    workingClone: clone ? { path: clone, exists: existsSync(clone) } : undefined,
  };
  const notCompared = (reason: string): StatusReport => ({
    ...setup,
    status: "UNKNOWN",
    problems: [reason],
    warnings: [],
    diff: "",
  });
  if (!existsSync(expandPath(CHECKOUT)))
    return notCompared(`Published checkout ${CHECKOUT} is missing.`);

  return withMise((mise) => {
    mise.writeConfig(renderMiseConfig(setup.repository));
    const problem = checkoutProblem(mise);
    if (problem) return notCompared(problem);

    mise.writeConfig(renderMiseConfig(setup.repository, resolveTargets(profile, mise.dir)));
    const { unapplied, orphaned } = dotStatus(mise);
    return {
      ...setup,
      status: unapplied.length ? "OUT OF SYNC" : "OK",
      problems: unapplied,
      diff: unapplied.length ? mise.run(["dot", "diff"]).stdout.trim() : "",
      warnings: targetWarnings(profile, orphaned),
    };
  });
}
