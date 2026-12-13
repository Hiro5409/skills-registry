import * as v from "valibot";

import { BUNDLED_SKILL_NAME } from "../paths.ts";

const generated = "generated:astryx";
const SkillName = v.pipe(
  v.string(),
  v.regex(/^[a-z0-9][a-z0-9._-]*$/, "Must match ^[a-z0-9][a-z0-9._-]*$"),
);
export const SkillList = v.array(v.union([SkillName, v.literal(generated)]));

export function parseRef(ref: string) {
  if (ref === generated) return { kind: "generated", name: "astryx" } as const;
  if (ref === BUNDLED_SKILL_NAME) return { kind: "bundled", name: ref } as const;
  return { kind: "repository", name: ref } as const;
}

export type SkillRef = ReturnType<typeof parseRef>;
