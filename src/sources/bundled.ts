import { existsSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

import { RegistryError } from "../errors.ts";

// A release keeps the skill next to the executable.
export function bundledSkillDir(): string {
  const dir = join(dirname(realpathSync(process.execPath)), "skill", "skills-registry");
  if (!existsSync(join(dir, "SKILL.md")))
    throw new RegistryError("IO_ERROR", "The bundled skills-registry skill is missing.");
  return dir;
}
