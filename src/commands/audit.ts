import { define } from "gunshi";

import { runAudit } from "../authoring/audit.ts";
import { noPositionals, repoArg } from "./args.ts";

export function createAuditCommand(setExitCode: (code: number) => void) {
  return define({
    name: "audit",
    description:
      "Check the skills repository's packages, names, invocation policies and gh skill publish",
    args: repoArg,
    run: (ctx) => {
      noPositionals(ctx);
      const findings = runAudit(ctx.values.repo);
      if (findings.length > 0) setExitCode(1);
      return findings.length === 0 ? "audit: OK" : findings.join("\n");
    },
  });
}
