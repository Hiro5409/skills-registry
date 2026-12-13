import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

import { RegistryError } from "../errors.ts";
import { workingClone } from "../paths.ts";

export const SKILL_ROOTS = ["skills/custom", "skills/external"] as const;

export function repoRoot(explicit: string | undefined): string {
  const configured = explicit ? resolve(explicit) : workingClone();
  if (configured) return configured;
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
  const root = result.status === 0 ? result.stdout.trim() : "";
  if (!root) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      "Run inside the working clone, pass --repo <path>, or set SKILLS_REGISTRY_REPO.",
    );
  }
  return root;
}
