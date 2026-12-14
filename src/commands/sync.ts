import { define } from "gunshi";
import { args, boolean, merge } from "gunshi/combinators";

import { runSync } from "../sync/apply.ts";
import { configArg, noPositionals, profileArg } from "./args.ts";

export function createSyncCommand(setExitCode: (code: number) => void) {
  return define({
    name: "sync",
    description: "Fetch published main, generate selected skills and sync the profile's targets",
    args: merge(
      configArg,
      profileArg,
      args({
        "dry-run": boolean({
          short: "n",
          description: "Run selected generators and preview changes without updating targets",
        }),
        force: boolean({ description: "Overwrite or remove managed skills that have local edits" }),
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
      if (result.localEdits.length > 0) setExitCode(1);
      const lines = [`sync${dryRun ? " (dry-run)" : ": OK"} (profile=${result.profile})`];
      lines.push(...result.actions.map((action) => `  ${action}`));
      if (result.localEdits.length > 0)
        lines.push("Local edits block this sync; see the lines marked edited.");
      if (result.removedEmptyDirs.length > 0)
        lines.push(`removed empty dirs: ${result.removedEmptyDirs.join(", ")}`);
      return lines.join("\n");
    },
  });
}
