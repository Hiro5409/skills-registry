import { define } from "gunshi";
import { args, boolean, merge, string } from "gunshi/combinators";

import { runAudit } from "../authoring/audit.ts";
import { extraPositionals, formatArg } from "./args.ts";

export function createAuditCommand(setExitCode: (code: number) => void) {
  return define({
    name: "audit",
    description:
      "Audit skill package structure, unique names, invocation parity, and gh skill publish",
    args: merge(
      formatArg,
      args({
        repo: string({ description: "Path to skills git repository (default: current git root)" }),
        roots: string({
          description: "Comma-separated relative roots (default: skills/custom,skills/external)",
        }),
        "no-gh-publish": boolean({ description: "Skip `gh skill publish --dry-run`" }),
      }),
    ),
    run: (ctx) => {
      const paths = extraPositionals(ctx);
      const roots = ctx.values.roots
        ? ctx.values.roots
            .split(",")
            .map((r) => r.trim())
            .filter(Boolean)
        : undefined;
      const report = runAudit({
        paths,
        repoRoot: ctx.values.repo,
        roots,
        runGhPublish: !(ctx.values["no-gh-publish"] ?? false),
      });
      if (!report.ok) setExitCode(1);
      if (ctx.values.format === "json") {
        return JSON.stringify(report, null, 2);
      }
      if (report.ok) return "audit: OK";
      return report.findings.join("\n");
    },
  });
}
