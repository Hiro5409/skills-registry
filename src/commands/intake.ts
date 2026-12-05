import { define } from "gunshi";
import { args, boolean, merge, string } from "gunshi/combinators";

import { runIntake } from "../authoring/intake.ts";
import { invalidArgument } from "../errors.ts";
import { extraPositionals, formatArg } from "./args.ts";

export const intakeCommand = define({
  name: "intake",
  description: "Adopt or update a pinned external skill via `gh skill install --pin <ref>`",
  args: merge(
    formatArg,
    args({
      pin: string({ description: "Git tag or commit SHA to pin (alternative to <skill>@<ref>)" }),
      repo: string({ description: "Path to skills git repository (default: current git root)" }),
      dest: string({
        description: "Relative destination root inside repo (default: skills/external)",
      }),
      "no-audit": boolean({ description: "Skip running audit on the staged package" }),
    }),
  ),
  run: (ctx) => {
    const pos = extraPositionals(ctx);
    const sourceRepo = pos[0];
    const skillSpec = pos[1];
    if (!sourceRepo || !skillSpec || pos.length !== 2) {
      invalidArgument("Usage: skills-registry intake <owner/repo> <skill>@<ref> [options]");
    }
    const result = runIntake({
      sourceRepo,
      skillSpec,
      pin: ctx.values.pin,
      repoRoot: ctx.values.repo,
      destRelDir: ctx.values.dest,
      noAudit: ctx.values["no-audit"] ?? false,
    });
    if (ctx.values.format === "json") {
      return JSON.stringify(result, null, 2);
    }
    const lines: string[] = [];
    if (result.diffStat) lines.push(result.diffStat);
    lines.push(`intake: placed ${result.destDir}`);
    lines.push("Review the diff, commit and push to main, then run `skills-registry sync`.");
    return lines.join("\n");
  },
});
