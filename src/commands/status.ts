import { define } from "gunshi";
import { merge } from "gunshi/combinators";

import { runStatus } from "../sync/status.ts";
import { configArg, noPositionals, profileArg } from "./args.ts";

export function createStatusCommand(setExitCode: (code: number) => void) {
  return define({
    name: "status",
    description:
      "Show the profile, manifest, source repo and working clone in use, and check that targets match their declared skills (read-only)",
    args: merge(configArg, profileArg),
    run: (ctx) => {
      noPositionals(ctx);
      const report = runStatus({ configPath: ctx.values.config, profile: ctx.values.profile });
      if (report.problems.length > 0) setExitCode(1);
      const clone = report.workingClone;
      return [
        `status: ${report.problems.length === 0 ? "OK" : "DRIFT"}`,
        `profile: ${report.profile}`,
        `manifest: ${report.manifest}`,
        `repository: ${report.repository}`,
        `working clone: ${clone ? `${clone.path}${clone.exists ? "" : " (missing)"}` : "not set (SKILLS_REGISTRY_REPO)"}`,
        ...report.problems.map((problem) => `  ${problem}`),
        ...(report.diff ? [report.diff] : []),
      ].join("\n");
    },
  });
}
