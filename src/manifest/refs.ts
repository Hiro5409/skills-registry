import * as v from "valibot";

import { RegistryError } from "../errors.ts";
import { BUNDLED_SKILL_NAME } from "../paths.ts";
import type { Manifest } from "./schema.ts";

export const SkillName = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9._-]*$/));
export const SkillList = v.array(
  v.pipe(v.string(), v.regex(/^(generated:)?[a-z0-9][a-z0-9._-]*$/)),
);

export function parseRef(ref: string, generators: Manifest["generators"]) {
  if (ref.startsWith("generated:")) {
    const name = ref.slice("generated:".length);
    if (name === BUNDLED_SKILL_NAME)
      throw new RegistryError(
        "MANIFEST_INVALID",
        `Reserved bundled skill name. Use '${name}' directly.`,
      );
    const generator = generators && Object.hasOwn(generators, name) && generators[name];
    if (!generator)
      throw new RegistryError(
        "MANIFEST_INVALID",
        `Define generators.${name} before using '${ref}'.`,
      );
    return { kind: "generated", name, generator } as const;
  }
  if (ref === BUNDLED_SKILL_NAME) return { kind: "bundled", name: ref } as const;
  return { kind: "repository", name: ref } as const;
}

export type SkillRef = ReturnType<typeof parseRef>;
