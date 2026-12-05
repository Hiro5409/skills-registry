import { define } from "gunshi";
import { args, merge, string } from "gunshi/combinators";

import { invalidArgument } from "../errors.ts";
import { loadManifest, saveManifest } from "../manifest/io.ts";
import { addSkillsToProfileTarget, addSkillsToSet } from "../manifest/mutate.ts";
import { defaultRegistryPath } from "../paths.ts";
import { configArg, extraPositionals } from "./args.ts";

export const addCommand = define({
  name: "add",
  description: "Add skill(s) to a profile target or to an existing set",
  args: merge(
    configArg,
    args({
      profile: string({ description: "Profile name (use with --target)" }),
      target: string({ description: "Target name (use with --profile)" }),
      set: string({
        description: "Existing set name (mutually exclusive with --profile/--target)",
      }),
    }),
  ),
  run: (ctx) => {
    const skills = extraPositionals(ctx);
    if (skills.length === 0) {
      invalidArgument("Specify at least one skill name to add.");
    }
    const configPath = ctx.values.config ?? defaultRegistryPath();
    const manifest = loadManifest(configPath);
    let updated;
    if (ctx.values.set) {
      if (ctx.values.profile || ctx.values.target) {
        invalidArgument("Cannot combine --set with --profile/--target.");
      }
      updated = addSkillsToSet(manifest, ctx.values.set, skills);
    } else {
      if (!ctx.values.profile || !ctx.values.target) {
        invalidArgument("Specify --profile and --target, or --set.");
      }
      updated = addSkillsToProfileTarget(manifest, ctx.values.profile, ctx.values.target, skills);
    }
    saveManifest(configPath, updated);
    return `updated ${configPath}`;
  },
});
