import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { RegistryError } from "../errors.ts";

export function bundledSkillDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const found = [resolve(here, "..", "skill"), resolve(here, "..", "..", "skill")]
    .map((dir) => join(dir, "skills-registry"))
    .find((dir) => existsSync(join(dir, "SKILL.md")));
  if (!found) throw new RegistryError("IO_ERROR", "The bundled skills-registry skill is missing.");
  return found;
}
