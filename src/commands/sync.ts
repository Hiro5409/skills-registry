import { define } from "gunshi";
import { args, boolean, merge } from "gunshi/combinators";

import { runSync } from "../delivery/sync.ts";
import type { SyncResult } from "../delivery/sync.ts";
import { assertNoPositionals, configArg, formatArg, profileArg } from "./args.ts";

function formatSyncText(res: SyncResult): string {
  const lines: string[] = [];
  const header = res.dryRun
    ? `sync (dry-run): profile=${res.profile}, os=${res.os}`
    : `sync: OK (profile=${res.profile}, os=${res.os})`;
  lines.push(header);

  if (res.plannedActions.length > 0) {
    lines.push("planned actions:");
    for (const action of res.plannedActions) lines.push(`  ${action}`);
  } else if (res.dryRun) {
    lines.push("planned actions: none");
  }

  if (res.collisions.length > 0) {
    lines.push("unmanaged collisions:");
    for (const col of res.collisions) lines.push(`  - ${col}`);
  }
  if (res.editedCopies.length > 0) {
    lines.push("locally edited copies:");
    for (const ed of res.editedCopies) lines.push(`  - ${ed}`);
  }
  if (res.orphanedChanged.length > 0) {
    lines.push("locally edited orphans:");
    for (const orph of res.orphanedChanged) lines.push(`  - ${orph}`);
  }
  if (res.removedEmptyDirs.length > 0) {
    lines.push(`removed empty dirs: ${res.removedEmptyDirs.length}`);
  }
  if (res.nonEmptyLeftovers.length > 0) {
    lines.push("non-empty leftover dirs (kept):");
    for (const dir of res.nonEmptyLeftovers) lines.push(`  - ${dir}`);
  }
  return lines.join("\n");
}

export function createSyncCommand(setExitCode: (code: number) => void) {
  return define({
    name: "sync",
    description: "Fetch published main and sync declared skills to targets via mise copy mode",
    args: merge(
      configArg,
      profileArg,
      formatArg,
      args({
        "dry-run": boolean({
          short: "n",
          description: "Fetch published main and show planned changes without writing targets",
        }),
        force: boolean({
          short: "F",
          description: "Allow overwriting unmanaged collisions and locally edited copies",
        }),
      }),
    ),
    run: (ctx) => {
      assertNoPositionals(ctx);
      const res = runSync({
        configPath: ctx.values.config,
        profile: ctx.values.profile,
        dryRun: ctx.values["dry-run"] ?? false,
        force: ctx.values.force ?? false,
      });
      if (res.blocked) setExitCode(1);
      return ctx.values.format === "json" ? JSON.stringify(res, null, 2) : formatSyncText(res);
    },
  });
}
