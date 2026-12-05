import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";

import * as v from "valibot";

import { RegistryError } from "../errors.ts";
import type { ResolvedTarget } from "../manifest/resolve.ts";
import {
  assertContainedPath,
  atomicWriteText,
  expandPath,
  resolveRealPathAllowMissing,
  stateFile,
  stateRoot,
} from "../paths.ts";
import type { RuntimeEnv } from "../paths.ts";

const TargetStateSchema = v.strictObject({
  path: v.string(),
  realPath: v.string(),
  skills: v.array(v.string()),
});

const DeliveryStateSchema = v.strictObject({
  version: v.literal(1),
  profile: v.string(),
  targets: v.record(v.string(), TargetStateSchema),
});

type TargetStateMap = Record<string, { path: string; realPath: string; skills: string[] }>;
export type DeliveryState = v.InferOutput<typeof DeliveryStateSchema>;

function readLockPid(lockPath: string): string | undefined {
  try {
    const text = readFileSync(lockPath, "utf8").trim();
    return /^[1-9]\d*$/.test(text) ? text : undefined;
  } catch {
    return undefined;
  }
}

export function withSyncLock<T>(runtime: RuntimeEnv | undefined, fn: () => T): T {
  const dir = stateRoot(runtime);
  mkdirSync(dir, { recursive: true });
  const lockPath = join(dir, "sync.lock");
  let fd: number;
  try {
    fd = openSync(lockPath, "wx");
  } catch (cause) {
    if (cause instanceof Error && "code" in cause && cause.code === "EEXIST") {
      const pid = readLockPid(lockPath);
      const owner = pid ? ` (PID ${pid})` : "";
      throw new RegistryError("IO_ERROR", `Sync lock exists at ${lockPath}${owner}.`, {
        cause,
        hint: `Wait for any active sync to finish. If it was interrupted, confirm the sync and its mise and Git child processes have stopped, then remove ${lockPath} and retry.`,
      });
    }
    throw new RegistryError("IO_ERROR", `Failed to acquire sync lock ${lockPath}.`, { cause });
  }

  try {
    try {
      writeSync(fd, `${process.pid}\n`);
    } finally {
      closeSync(fd);
    }
    return fn();
  } finally {
    rmSync(lockPath, { force: true });
  }
}

export function loadDeliveryState(runtime?: RuntimeEnv): DeliveryState | null {
  const path = stateFile(runtime);
  if (!existsSync(path) || !statSync(path).isFile()) {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new RegistryError("IO_ERROR", `Corrupt state file ${path}`, { cause: error });
  }
  const parsed = v.safeParse(DeliveryStateSchema, raw);
  if (!parsed.success) {
    throw new RegistryError("IO_ERROR", `Invalid state schema in ${path}`);
  }
  return parsed.output;
}

export function verifiedRecordedSkillDirs(
  state: DeliveryState | null,
  runtime?: RuntimeEnv,
): Map<string, string> {
  const out = new Map<string, string>();
  if (!state) return out;

  for (const [tname, tstate] of Object.entries(state.targets)) {
    const expanded = expandPath(tstate.path, runtime);
    if (existsSync(expanded) && lstatSync(expanded).isSymbolicLink()) {
      throw new RegistryError(
        "IO_ERROR",
        `Recorded target '${tname}' (${tstate.path}) is now a symlink; refusing to transfer ownership or clean up.`,
      );
    }
    const currentReal = resolveRealPathAllowMissing(expanded);
    if (currentReal !== tstate.realPath) {
      throw new RegistryError(
        "IO_ERROR",
        `Recorded target '${tname}' (${tstate.path}) now resolves to ${currentReal} instead of recorded ${tstate.realPath}; refusing to transfer ownership or clean up.`,
      );
    }
    for (const skill of tstate.skills) {
      const rawDir = join(expanded, skill);
      const realDir = assertContainedPath(rawDir, tstate.realPath, `recorded target '${tname}'`);
      out.set(realDir, rawDir);
    }
  }

  return out;
}

function targetMapFromPlan(targets: readonly ResolvedTarget[]): TargetStateMap {
  const map: TargetStateMap = {};
  for (const target of targets) {
    map[target.name] = {
      path: target.path,
      realPath: target.realPath,
      skills: target.skills.map((s) => s.name).sort(),
    };
  }
  return map;
}

export function commitCompletedPlan(
  profile: string,
  targets: readonly ResolvedTarget[],
  runtime?: RuntimeEnv,
): void {
  const state: DeliveryState = {
    version: 1,
    profile,
    targets: targetMapFromPlan(targets),
  };
  atomicWriteText(stateFile(runtime), `${JSON.stringify(state, null, 2)}\n`);
}
