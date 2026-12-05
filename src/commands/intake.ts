import { define } from "gunshi";

import { runIntake } from "../authoring/intake.ts";
import { invalidArgument } from "../errors.ts";
import { positionals, repoArg } from "./args.ts";

export const intakeCommand = define({
  name: "intake",
  description:
    "Take in or update an external skill pinned with gh skill: intake <owner/repo> <skill>@<ref>",
  args: repoArg,
  run: (ctx) => {
    const [sourceRepo, skillSpec, ...rest] = positionals(ctx);
    if (!sourceRepo || !skillSpec || rest.length > 0) {
      invalidArgument("Usage: skills-registry intake <owner/repo> <skill>@<ref>");
    }
    const { destDir, diffStat } = runIntake(sourceRepo, skillSpec, ctx.values.repo);
    return [
      ...(diffStat ? [diffStat] : []),
      `intake: placed ${destDir}`,
      "Review the diff, commit and push to main, then run `skills-registry sync`.",
    ].join("\n");
  },
});
