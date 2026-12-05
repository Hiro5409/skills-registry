import { define } from "gunshi";
import { args, boolean, merge } from "gunshi/combinators";

import { runPending } from "../authoring/pending.ts";
import { noPositionals, repoArg } from "./args.ts";

export function createPendingCommand(setExitCode: (code: number) => void) {
  return define({
    name: "pending",
    description:
      "List external skills that changed upstream and unpublished work in the skills repository",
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
      const pending = runPending(ctx.values.repo, ctx.values.network !== false);
      if (pending.length > 0) setExitCode(1);
      return pending.join("\n");
    },
  });
}
