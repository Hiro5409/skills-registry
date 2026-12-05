import { define } from "gunshi";
import { merge } from "gunshi/combinators";

import { runStatus } from "../delivery/status.ts";
import { configArg, noPositionals, profileArg } from "./args.ts";

export function createStatusCommand(setExitCode: (code: number) => void) {
  return define({
    name: "status",
    description: "Check that targets match published main (read-only)",
    args: merge(configArg, profileArg),
    run: (ctx) => {
      noPositionals(ctx);
      const report = runStatus({ configPath: ctx.values.config, profile: ctx.values.profile });
      if (report.problems.length > 0) setExitCode(1);
      return [
        `status: ${report.problems.length === 0 ? "OK" : "DRIFT"} (profile=${report.profile})`,
        ...report.problems.map((problem) => `  ${problem}`),
        ...(report.diff ? [report.diff] : []),
      ].join("\n");
    },
  });
}
