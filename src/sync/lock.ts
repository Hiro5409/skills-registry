import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { RegistryError } from "../errors.ts";

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

function createLock(lock: string): boolean {
  try {
    writeFileSync(lock, `${process.pid}\n`, { flag: "wx" });
    return true;
  } catch (cause) {
    if (isErrno(cause, "EEXIST")) return false;
    throw new RegistryError("IO_ERROR", `Failed to create ${lock}.`, { cause });
  }
}

function lockHolder(lock: string): number | undefined {
  try {
    const pid = Number.parseInt(readFileSync(lock, "utf8"), 10);
    return pid > 0 ? pid : undefined;
  } catch {
    return undefined;
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !isErrno(error, "ESRCH");
  }
}

function lockHeld(lock: string, holder?: number): RegistryError {
  return new RegistryError(
    "IO_ERROR",
    `Another sync${holder === undefined ? "" : ` (PID ${holder})`} holds ${lock}.`,
    { hint: `If no sync is running, remove ${lock} and retry.` },
  );
}

// A process killed by a signal or a reboot never reaches its finally block, so the next one takes
// over a lock whose holder is gone.
export function withLock<T>(lock: string, fn: () => T): T {
  mkdirSync(dirname(lock), { recursive: true });
  if (!createLock(lock)) {
    const holder = lockHolder(lock);
    if (holder === undefined || isRunning(holder)) throw lockHeld(lock, holder);
    rmSync(lock, { force: true });
    if (!createLock(lock)) throw lockHeld(lock);
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}
