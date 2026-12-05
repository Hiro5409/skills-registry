import { spawnSync } from "node:child_process";
import { join } from "node:path";

import * as v from "valibot";

import { RegistryError } from "../errors.ts";
import {
  expandPath,
  getEnv,
  getHome,
  miseCacheDir,
  miseDataDir,
  miseStateDir,
  resolveRealPathAllowMissing,
} from "../paths.ts";
import type { RuntimeEnv } from "../paths.ts";

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

const MiseDotFileSchema = v.looseObject({
  target: v.string(),
  state: v.string(),
  reason: v.optional(v.string()),
});

const MiseDotOrphanSchema = v.looseObject({
  target: v.string(),
  group: v.optional(v.string()),
  state: v.string(),
});

const MiseDotStatusSchema = v.looseObject({
  files: v.array(MiseDotFileSchema),
  orphaned: v.optional(v.array(MiseDotOrphanSchema), []),
});

const MiseBootstrapRepoSchema = v.looseObject({
  path: v.string(),
  state: v.string(),
  reason: v.optional(v.string(), ""),
});

const MiseBootstrapReposStatusSchema = v.looseObject({
  repos: v.array(MiseBootstrapRepoSchema),
});

export type MiseDotFile = v.InferOutput<typeof MiseDotFileSchema>;
export type MiseDotOrphan = v.InferOutput<typeof MiseDotOrphanSchema>;
export type MiseDotStatus = v.InferOutput<typeof MiseDotStatusSchema>;

function buildMiseEnv(configDir: string, runtime?: RuntimeEnv): NodeJS.ProcessEnv {
  const base: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(getEnv(runtime))) {
    if (key.startsWith("MISE_")) continue;
    base[key] = value;
  }
  base["HOME"] = getHome(runtime);
  base["MISE_CONFIG_DIR"] = configDir;
  base["MISE_GLOBAL_CONFIG_FILE"] = join(configDir, "config.toml");
  base["MISE_SYSTEM_CONFIG_FILE"] = join(configDir, "nonexistent-system.toml");
  base["MISE_SYSTEM_CONFIG_DIR"] = join(configDir, "nonexistent-system-dir");
  base["MISE_CEILING_PATHS"] = configDir;
  base["MISE_TRUSTED_CONFIG_PATHS"] = configDir;
  base["MISE_STATE_DIR"] = miseStateDir(runtime);
  base["MISE_DATA_DIR"] = miseDataDir(runtime);
  base["MISE_CACHE_DIR"] = miseCacheDir(runtime);
  return base;
}

export function runMise(
  args: readonly string[],
  configDir: string,
  runtime?: RuntimeEnv,
): CommandResult {
  const result = spawnSync("mise", [...args], {
    cwd: configDir,
    env: buildMiseEnv(configDir, runtime),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    const err = result.error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      throw new RegistryError("MISE_ERROR", "Required command not found: mise", {
        cause: err,
        hint: "Install mise 2026.11.8 or later and ensure it is on PATH.",
      });
    }
    throw new RegistryError("MISE_ERROR", `Failed to execute mise ${args.join(" ")}`, {
      cause: err,
    });
  }
  return {
    exitCode: result.status ?? 1,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

export function runMiseOrThrow(
  args: readonly string[],
  configDir: string,
  runtime?: RuntimeEnv,
): CommandResult {
  const res = runMise(args, configDir, runtime);
  if (res.exitCode !== 0) {
    const detail = [res.stderr.trim(), res.stdout.trim()].filter(Boolean).join("\n");
    throw new RegistryError(
      "MISE_ERROR",
      `mise ${args.join(" ")} failed (exit ${res.exitCode})${detail ? `:\n${detail}` : ""}`,
    );
  }
  return res;
}

export function getMiseDotStatus(configDir: string, runtime?: RuntimeEnv): MiseDotStatus {
  const res = runMiseOrThrow(["dot", "status", "--json"], configDir, runtime);
  let raw: unknown;
  try {
    raw = JSON.parse(res.stdout);
  } catch (error) {
    throw new RegistryError("MISE_ERROR", "Failed to parse JSON from `mise dot status --json`.", {
      cause: error,
    });
  }
  const parsed = v.safeParse(MiseDotStatusSchema, raw);
  if (!parsed.success) {
    throw new RegistryError("MISE_ERROR", "Unexpected JSON shape from `mise dot status --json`.");
  }
  return parsed.output;
}

export function checkoutMismatch(
  configDir: string,
  checkoutReal: string,
  runtime?: RuntimeEnv,
): string | undefined {
  const res = runMiseOrThrow(["bootstrap", "repos", "status", "--json"], configDir, runtime);
  let raw: unknown;
  try {
    raw = JSON.parse(res.stdout);
  } catch (error) {
    throw new RegistryError(
      "MISE_ERROR",
      "Failed to parse JSON from `mise bootstrap repos status --json`.",
      { cause: error },
    );
  }
  const parsed = v.safeParse(MiseBootstrapReposStatusSchema, raw);
  if (!parsed.success) {
    throw new RegistryError(
      "MISE_ERROR",
      "Unexpected JSON shape from `mise bootstrap repos status --json`.",
    );
  }
  const matched = parsed.output.repos.find(
    (repo) => resolveRealPathAllowMissing(expandPath(repo.path, runtime)) === checkoutReal,
  );
  if (!matched) {
    return `Checkout ${checkoutReal} was not reported by \`mise bootstrap repos status\`.`;
  }
  if (matched.state === "current") return undefined;
  const reason = matched.reason ? `, ${matched.reason}` : "";
  return `Checkout ${checkoutReal} is not current with published main (${matched.state}${reason}).`;
}

// mise 2026.12.2 does not expose edited-copy state in `dot status --json`,
// so edited-copy detection is isolated here using `dot apply --dry-run` output.
const EDITED_COPY_LINE_RE = /\(\d+\s+edited since mise last wrote them\)/;

export function parseEditedCopyLines(dryRunStdout: string): string[] {
  return dryRunStdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && EDITED_COPY_LINE_RE.test(line));
}
