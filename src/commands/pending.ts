import { define } from "gunshi";
import { args, boolean, merge } from "gunshi/combinators";

import { runPending } from "../authoring/pending.ts";
import { noPositionals, repoArg } from "./args.ts";

export function createPendingCommand(setExitCode: (code: number) => void) {
  return define({
    name: "pending",
    description: "List outdated external skills and unpublished work in the source repo",
    args: merge(
      repoArg,
      args({
        network: boolean({
          negatable: true,
          description: "Check upstream on GitHub and fetch worktrees (default: on)",
        }),
      }),
    ),
    run: (ctx) => {
      noPositionals(ctx);
      const { outdated, unpublished } = runPending(ctx.values.repo, ctx.values.network !== false);
      if (outdated.length + unpublished.length > 0) setExitCode(1);
      return [
        ...(outdated.length > 0 ? ["Outdated external skills:", ...outdated] : []),
        ...(unpublished.length > 0 ? ["Unpublished work:", ...unpublished] : []),
      ].join("\n");
    },
  });
}
