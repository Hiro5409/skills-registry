import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

import { RegistryError } from "./errors.ts";

export const CHECKOUT = "~/.local/share/skills-registry";
export const BUNDLED_SKILL_NAME = "skills-registry";

function home(): string {
  return resolve(process.env["HOME"] || homedir());
}

export function expandPath(raw: string): string {
  if (raw === "~") return home();
  if (raw.startsWith("~/")) return join(home(), raw.slice(2));
  return resolve(raw);
}

export function defaultRegistryPath(): string {
  const configHome = process.env["XDG_CONFIG_HOME"] || join(home(), ".config");
  return join(configHome, "skills-registry", "registry.json");
}

export function workingClone(): string | undefined {
  const configured = process.env["SKILLS_REGISTRY_REPO"]?.trim();
  return configured ? expandPath(configured) : undefined;
}

export function stateRoot(): string {
  const stateHome = process.env["XDG_STATE_HOME"] || join(home(), ".local", "state");
  return join(stateHome, "skills-registry");
}

export function realPathAllowMissing(targetPath: string): string {
  let ancestor = resolve(targetPath);
  const missing: string[] = [];
  while (!existsSync(ancestor) && dirname(ancestor) !== ancestor) {
    missing.unshift(basename(ancestor));
    ancestor = dirname(ancestor);
  }
  return join(existsSync(ancestor) ? realpathSync(ancestor) : ancestor, ...missing);
}

export function pathsOverlap(a: string, b: string): boolean {
  const inside = (child: string, parent: string) => {
    const rel = relative(parent, child);
    return !rel.startsWith("..") && !isAbsolute(rel);
  };
  return inside(a, b) || inside(b, a);
}

export function atomicWriteText(dest: string, content: string): void {
  mkdirSync(dirname(dest), { recursive: true });
  const tmpPath = join(dirname(dest), `.tmp-${randomBytes(8).toString("hex")}`);
  try {
    writeFileSync(tmpPath, content, "utf8");
    renameSync(tmpPath, dest);
  } catch (error) {
    rmSync(tmpPath, { force: true });
    throw new RegistryError("IO_ERROR", `Failed to write ${dest}`, { cause: error });
  }
}
