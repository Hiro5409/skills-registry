import { define } from "gunshi";
import { args, boolean, merge, string } from "gunshi/combinators";

import { runPending } from "../authoring/pending.ts";
import { assertNoPositionals, configArg, formatArg } from "./args.ts";

export function createPendingCommand(setExitCode: (code: number) => void) {
  return define({
    name: "pending",
    description: "Check external upstream drift and unpublished worktrees",
    args: merge(
      configArg,
      formatArg,
      args({
        repo: string({ description: "Path to skills git repository (default: current git root)" }),
        "no-network": boolean({ description: "Skip GitHub API upstream checks and git fetch" }),
      }),
    ),
    run: (ctx) => {
      assertNoPositionals(ctx);
      const report = runPending({
        configPath: ctx.values.config,
        repoRoot: ctx.values.repo,
        noNetwork: ctx.values["no-network"] ?? false,
      });
      if (report.hasPending) setExitCode(1);
      if (ctx.values.format === "json") {
        return JSON.stringify(report, null, 2);
      }
      const lines = [...report.upstreamDrift, ...report.unpublished];
      return lines.join("\n");
    },
  });
}
