import { define } from "gunshi";

import { readBundledSkillMd } from "../self-skill/bundled.ts";
import { assertNoPositionals } from "./args.ts";

const skillPrint = define({
  name: "print",
  description: "Print the bundled skills-registry SKILL.md",
  run: (ctx) => {
    assertNoPositionals(ctx);
    return readBundledSkillMd().trimEnd();
  },
});

export const skillCommand = define({
  name: "skill",
  description: "Inspect the bundled skills-registry skill (distributed automatically by sync)",
  subCommands: {
    print: skillPrint,
  },
  run: () => 'Run "skills-registry skill --help" for usage information.',
});
