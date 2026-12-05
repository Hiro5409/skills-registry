import { define } from "gunshi";

import { runVendor } from "../authoring/vendor.ts";
import { invalidArgument } from "../errors.ts";
import { positionals, repoArg } from "./args.ts";

export const vendorCommand = define({
  name: "vendor",
  description:
    "Vendor an external skill pinned with gh skill, or move its pin: vendor <owner/repo> <skill>@<ref>",
  args: repoArg,
  run: (ctx) => {
    const [upstream, skillSpec, ...rest] = positionals(ctx);
    if (!upstream || !skillSpec || rest.length > 0) {
      invalidArgument("Usage: skills-registry vendor <owner/repo> <skill>@<ref>");
    }
    const { destDir, diffStat } = runVendor(upstream, skillSpec, ctx.values.repo);
    return [
      ...(diffStat ? [diffStat] : []),
      `vendor: placed ${destDir}`,
      "Review the diff, commit and push to main, then run `skills-registry sync`.",
    ].join("\n");
  },
});
