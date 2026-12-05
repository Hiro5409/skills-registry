import { define } from "gunshi";
import { merge } from "gunshi/combinators";

import { runStatus } from "../delivery/status.ts";
import type { StatusReport } from "../delivery/status.ts";
import { assertNoPositionals, configArg, formatArg, profileArg } from "./args.ts";

function formatStatusText(report: StatusReport): string {
  const lines: string[] = [
    `status: ${report.ok ? "OK" : "DRIFT"} (profile=${report.profile}, os=${report.os})`,
  ];
  for (const file of report.unapplied) {
    lines.push(
      `  unapplied: ${file.target} (${file.state}${file.reason ? `: ${file.reason}` : ""})`,
    );
  }
  for (const orph of report.orphaned) {
    lines.push(`  orphaned: ${orph.target} (${orph.state})`);
  }
  if (report.diffOutput) {
    lines.push(report.diffOutput);
  }
  for (const err of report.errors) {
    lines.push(`  error: ${err}`);
  }
  return lines.join("\n");
}

export function createStatusCommand(setExitCode: (code: number) => void) {
  return define({
    name: "status",
    description: "Inspect checkout freshness and mise target state (read-only)",
    args: merge(configArg, profileArg, formatArg),
    run: (ctx) => {
      assertNoPositionals(ctx);
      const report = runStatus({
        configPath: ctx.values.config,
        profile: ctx.values.profile,
      });
      if (!report.ok) setExitCode(1);
      return ctx.values.format === "json"
        ? JSON.stringify(report, null, 2)
        : formatStatusText(report);
    },
  });
}
