import { cli, define } from "gunshi";
import { renderHeader } from "gunshi/renderer";

import { createAuditCommand } from "./commands/audit.ts";
import { addCommand, removeCommand } from "./commands/edit.ts";
import { createPendingCommand } from "./commands/pending.ts";
import { createStatusCommand } from "./commands/status.ts";
import { createSyncCommand } from "./commands/sync.ts";
import { vendorCommand } from "./commands/vendor.ts";
import { invalidArgument, printError } from "./errors.ts";

const root = define({
  name: "skills-registry",
  description:
    "One-way sync of personal agent skills from a source repo's published main, with mise",
  run: () => 'Run "skills-registry --help" for usage information.',
});

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let exitCode = 0;
  const setExitCode = (code: number) => {
    exitCode = code;
  };

  try {
    const pkg = await import("../package.json", { with: { type: "json" } });
    await cli(argv, root, {
      name: "skills-registry",
      version: pkg.default.version,
      strict: true,
      subCommands: {
        sync: createSyncCommand(setExitCode),
        status: createStatusCommand(setExitCode),
        add: addCommand,
        remove: removeCommand,
        vendor: vendorCommand,
        audit: createAuditCommand(setExitCode),
        pending: createPendingCommand(setExitCode),
      },
      renderHeader: (ctx) => (ctx.values.help ? renderHeader(ctx) : Promise.resolve("")),
      renderValidationErrors: null,
      onBeforeCommand: (ctx) => {
        if (ctx.commandPath.length === 0 && ctx.positionals.length > 0) {
          invalidArgument(`Unknown command: ${ctx.positionals[0]}`);
        }
        if (ctx.rest.length > 0) invalidArgument(`Unexpected arguments: ${ctx.rest.join(" ")}`);
      },
      onAfterCommand: (ctx, result) => {
        if (!ctx.values.help && !ctx.values.version && result) console.log(result);
      },
    });
    return exitCode;
  } catch (error) {
    return printError(error);
  }
}
