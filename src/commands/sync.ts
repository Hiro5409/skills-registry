import { define } from "gunshi";
import { args, boolean, merge } from "gunshi/combinators";

import { runSync } from "../delivery/sync.ts";
import { configArg, noPositionals, profileArg } from "./args.ts";

export function createSyncCommand(setExitCode: (code: number) => void) {
  return define({
    name: "sync",
    description: "Fetch published main and deliver the profile's skills to its targets",
    args: merge(
      configArg,
      profileArg,
      args({
        "dry-run": boolean({
          short: "n",
          description: "Show planned changes without writing targets",
        }),
        force: boolean({ description: "Overwrite or remove delivered copies that were edited" }),
      }),
    ),
    run: (ctx) => {
      noPositionals(ctx);
      const dryRun = ctx.values["dry-run"] ?? false;
      const result = runSync({
        configPath: ctx.values.config,
        profile: ctx.values.profile,
        dryRun,
        force: ctx.values.force ?? false,
      });
      if (result.editedCopies.length > 0) setExitCode(1);
      const lines = [`sync${dryRun ? " (dry-run)" : ": OK"} (profile=${result.profile})`];
      lines.push(...result.actions.map((action) => `  ${action}`));
      if (result.editedCopies.length > 0)
        lines.push("Edited copies block this sync; see the lines marked edited.");
      if (result.removedEmptyDirs.length > 0)
        lines.push(`removed empty dirs: ${result.removedEmptyDirs.join(", ")}`);
      return lines.join("\n");
    },
  });
}
