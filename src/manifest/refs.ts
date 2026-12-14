import * as v from "valibot";

import { BUNDLED_SKILL_NAME } from "../paths.ts";

const generators = ["astryx", "cua-driver", "gwscli", "rex", "todoist"] as const;
export type Generator = (typeof generators)[number];
const SkillName = v.pipe(
  v.string(),
  v.regex(/^[a-z0-9][a-z0-9._-]*$/, "Must match ^[a-z0-9][a-z0-9._-]*$"),
);
export const SkillList = v.array(
  v.union([SkillName, v.picklist(generators.map((name) => `generated:${name}`))]),
);

export function parseRef(ref: string) {
  const name = generators.find((key) => ref === `generated:${key}`);
  if (name) return { kind: "generated", name } as const;
  if (ref === BUNDLED_SKILL_NAME) return { kind: "bundled", name: ref } as const;
  return { kind: "repository", name: ref } as const;
}

export type SkillRef = ReturnType<typeof parseRef>;
