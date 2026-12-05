import { randomBytes } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

import { RegistryError } from "./errors.ts";

export const DEFAULT_CHECKOUT = "~/.local/share/skills-registry";
export const SELF_SKILL_NAME = "skills-registry";

export interface RuntimeEnv {
  env?: NodeJS.ProcessEnv;
  home?: string;
}

export function getHome(runtime?: RuntimeEnv): string {
  const fromOpt = runtime?.home;
  if (fromOpt) return resolve(fromOpt);
  const envHome = runtime?.env?.["HOME"] ?? process.env["HOME"];
  return resolve(envHome || homedir());
}

export function getEnv(runtime?: RuntimeEnv): NodeJS.ProcessEnv {
  return runtime?.env ?? process.env;
}

function xdgConfigHome(runtime?: RuntimeEnv): string {
  const env = getEnv(runtime);
  return resolve(env["XDG_CONFIG_HOME"] || join(getHome(runtime), ".config"));
}

function xdgStateHome(runtime?: RuntimeEnv): string {
  const env = getEnv(runtime);
  return resolve(env["XDG_STATE_HOME"] || join(getHome(runtime), ".local", "state"));
}

export function defaultRegistryPath(runtime?: RuntimeEnv): string {
  return join(xdgConfigHome(runtime), "skills-registry", "registry.json");
}

export function stateRoot(runtime?: RuntimeEnv): string {
  return join(xdgStateHome(runtime), "skills-registry");
}

export function miseStateDir(runtime?: RuntimeEnv): string {
  return join(stateRoot(runtime), "mise-state");
}

export function miseDataDir(runtime?: RuntimeEnv): string {
  return join(stateRoot(runtime), "mise-data");
}

export function miseCacheDir(runtime?: RuntimeEnv): string {
  return join(stateRoot(runtime), "mise-cache");
}

export function stateFile(runtime?: RuntimeEnv): string {
  return join(stateRoot(runtime), "state.json");
}

export function expandPath(raw: string, runtime?: RuntimeEnv): string {
  const home = getHome(runtime);
  if (raw === "~") return home;
  if (raw.startsWith("~/")) return join(home, raw.slice(2));
  return resolve(raw);
}

export function resolveRealPathAllowMissing(targetPath: string): string {
  let ancestor = resolve(targetPath);
  const missingSegments: string[] = [];
  while (!existsSync(ancestor)) {
    const parent = dirname(ancestor);
    if (parent === ancestor) break;
    missingSegments.unshift(basename(ancestor));
    ancestor = parent;
  }
  const realAncestor = existsSync(ancestor) ? realpathSync(ancestor) : ancestor;
  return missingSegments.length > 0 ? join(realAncestor, ...missingSegments) : realAncestor;
}

function isInsideDir(candidateReal: string, baseReal: string): boolean {
  const rel = relative(baseReal, candidateReal);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

export function pathsOverlap(aReal: string, bReal: string): boolean {
  return aReal === bReal || isInsideDir(aReal, bReal) || isInsideDir(bReal, aReal);
}

export function assertContainedPath(targetPath: string, baseReal: string, context: string): string {
  if (existsSync(targetPath) && lstatSync(targetPath).isSymbolicLink()) {
    throw new RegistryError(
      "IO_ERROR",
      `${context}: path is a symlink and cannot be managed safely (${targetPath})`,
    );
  }
  const real = resolveRealPathAllowMissing(targetPath);
  if (!isInsideDir(real, baseReal)) {
    throw new RegistryError(
      "IO_ERROR",
      `${context}: resolved path ${real} escapes allowed directory ${baseReal}`,
    );
  }
  return real;
}

export function currentOs(runtime?: RuntimeEnv): "macos" | "linux" {
  const env = getEnv(runtime);
  const override = env["SKILLS_REGISTRY_OS"];
  if (override) {
    if (override === "macos" || override === "linux") return override;
    throw new RegistryError("INVALID_ARGUMENT", `Unsupported SKILLS_REGISTRY_OS: ${override}`, {
      hint: "Supported values are macos and linux.",
    });
  }
  if (process.platform === "darwin") return "macos";
  if (process.platform === "linux") return "linux";
  throw new RegistryError("INVALID_ARGUMENT", `Unsupported OS: ${process.platform}`);
}

export function atomicWriteText(dest: string, content: string): void {
  const parent = dirname(dest);
  mkdirSync(parent, { recursive: true });
  const tmpPath = join(parent, `.tmp-${randomBytes(8).toString("hex")}`);
  try {
    writeFileSync(tmpPath, content, { encoding: "utf8" });
    renameSync(tmpPath, dest);
  } catch (error) {
    rmSync(tmpPath, { force: true });
    throw new RegistryError("IO_ERROR", `Failed to write ${dest}`, { cause: error });
  }
}
