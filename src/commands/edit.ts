import { define } from "gunshi";
import { args, merge, string } from "gunshi/combinators";

import { invalidArgument } from "../errors.ts";
import { addSkills, removeSkills } from "../manifest/edit.ts";
import type { Scope } from "../manifest/edit.ts";
import { loadManifest, saveManifest } from "../manifest/schema.ts";
import { defaultRegistryPath } from "../paths.ts";
import { configArg, positionals } from "./args.ts";

const scopeArgs = args({
  profile: string({ description: "Profile name (with --target)" }),
  target: string({ description: "Target name (with --profile)" }),
  set: string({ description: "Set name (instead of --profile and --target)" }),
});

function editCommand(name: "add" | "remove", edit: typeof addSkills) {
  return define({
    name,
    description: `${name === "add" ? "Add" : "Remove"} skill references (names or generated:astryx, generated:cua-driver, generated:gwscli, generated:rex, generated:todoist): ${name} <ref>... --profile <p> --target <t> | --set <s>`,
    args: merge(configArg, scopeArgs),
    run: (ctx) => {
      const skills = positionals(ctx);
      if (skills.length === 0) invalidArgument(`Name at least one skill to ${name}.`);
      const { set, profile, target } = ctx.values;
      let scope: Scope;
      if (set && !profile && !target) scope = { set };
      else if (!set && profile && target) scope = { profile, target };
      else invalidArgument("Pass --profile and --target, or --set.");
      const path = ctx.values.config ?? defaultRegistryPath();
      saveManifest(path, edit(loadManifest(path).manifest, scope, skills));
      return `updated ${path}`;
    },
  });
}

export const addCommand = editCommand("add", addSkills);
export const removeCommand = editCommand("remove", removeSkills);
