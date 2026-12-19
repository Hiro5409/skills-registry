import { define } from "gunshi";
import { merge } from "gunshi/combinators";

import { runStatus } from "../sync/status.ts";
import { configArg, noPositionals, profileArg } from "./args.ts";

export function createStatusCommand(setExitCode: (code: number) => void) {
  return define({
    name: "status",
    description:
      "Run selected generators, compare managed skills with the profile and warn about unmanaged skills",
    args: merge(configArg, profileArg),
    run: (ctx) => {
      noPositionals(ctx);
      const report = runStatus({ configPath: ctx.values.config, profile: ctx.values.profile });
      if (report.status !== "OK") setExitCode(1);
      const clone = report.workingClone;
      return [
        `status: ${report.status}`,
        `profile: ${report.profile}`,
        `manifest: ${report.manifest}`,
        `source repo: ${report.repository}`,
        `working clone: ${clone ? `${clone.path}${clone.exists ? "" : " (missing)"}` : "not set (SKILLS_REGISTRY_REPO)"}`,
        ...report.warnings.map((warning) => `warning: ${warning}`),
        ...report.problems.map((problem) => `  ${problem}`),
        ...(report.diff ? [report.diff] : []),
        ...(report.status !== "OK"
          ? ["Run `skills-registry sync --dry-run` to preview changes."]
          : []),
      ].join("\n");
    },
  });
}
