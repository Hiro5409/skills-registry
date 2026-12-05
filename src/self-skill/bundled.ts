import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { RegistryError } from "../errors.ts";

export function bundledSkillDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, "..", "skill", "skills-registry"),
    resolve(here, "..", "..", "skill", "skills-registry"),
  ];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, "SKILL.md"))) {
      return candidate;
    }
  }
  throw new RegistryError("IO_ERROR", "Bundled skills-registry SKILL.md was not found.");
}

export function readBundledSkillMd(): string {
  return readFileSync(join(bundledSkillDir(), "SKILL.md"), "utf8");
}
