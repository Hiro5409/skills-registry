import { cli, define } from "gunshi";
import { renderHeader } from "gunshi/renderer";

import { addCommand } from "./commands/add.ts";
import { createAuditCommand } from "./commands/audit.ts";
import { intakeCommand } from "./commands/intake.ts";
import { createPendingCommand } from "./commands/pending.ts";
import { removeCommand } from "./commands/remove.ts";
import { schemaCommand } from "./commands/schema.ts";
import { setCommand } from "./commands/set.ts";
import { skillCommand } from "./commands/skill.ts";
import { createStatusCommand } from "./commands/status.ts";
import { createSyncCommand } from "./commands/sync.ts";
import { targetCommand } from "./commands/target.ts";
import { validateCommand } from "./commands/validate.ts";
import { invalidArgument } from "./errors.ts";
import { errorFormat, printError } from "./output.ts";

const root = define({
  name: "skills-registry",
  description: "One-way personal agent skills distribution CLI backed by mise",
  run: () => 'Run "skills-registry --help" for usage information.',
});

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let commandExitCode = 0;
  const setExitCode = (code: number) => {
    commandExitCode = code;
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
        validate: validateCommand,
        schema: schemaCommand,
        add: addCommand,
        remove: removeCommand,
        target: targetCommand,
        set: setCommand,
        intake: intakeCommand,
        audit: createAuditCommand(setExitCode),
        pending: createPendingCommand(setExitCode),
        skill: skillCommand,
      },
      renderHeader: (ctx) => (ctx.values.help ? renderHeader(ctx) : Promise.resolve("")),
      renderValidationErrors: null,
      onBeforeCommand: (ctx) => {
        if (ctx.commandPath.length === 0 && ctx.positionals.length > 0) {
          invalidArgument(`Unknown command: ${ctx.positionals[0]}`);
        }
        if (ctx.rest.length > 0) {
          invalidArgument(`Unexpected trailing arguments: ${ctx.rest.join(" ")}`);
        }
      },
      onAfterCommand: (ctx, result) => {
        if (!ctx.values.help && !ctx.values.version && result) {
          console.log(result);
        }
      },
    });
    return commandExitCode;
  } catch (error) {
    return printError(error, errorFormat(argv));
  }
}
