import { define } from "gunshi";
import { merge } from "gunshi/combinators";

import { invalidArgument } from "../errors.ts";
import { loadManifest, saveManifest } from "../manifest/io.ts";
import { removeFromSet, upsertSet } from "../manifest/mutate.ts";
import { defaultRegistryPath } from "../paths.ts";
import { configArg, extraPositionals, osMultiArg, parseOsFlags } from "./args.ts";

const setAdd = define({
  name: "add",
  description: "Create or update a set: set add <name> <skill>... [--os macos|linux]",
  args: merge(configArg, osMultiArg),
  run: (ctx) => {
    const pos = extraPositionals(ctx);
    const name = pos[0];
    const skills = pos.slice(1);
    if (!name || skills.length === 0) {
      invalidArgument("Usage: skills-registry set add <name> <skill>... [--os macos|linux]");
    }
    const configPath = ctx.values.config ?? defaultRegistryPath();
    const manifest = loadManifest(configPath);
    const updated = upsertSet(manifest, name, skills, parseOsFlags(ctx.values.os));
    saveManifest(configPath, updated);
    return `updated ${configPath}`;
  },
});

const setRemove = define({
  name: "remove",
  description:
    "Remove skills from a set, or delete an unreferenced set: set remove <name> [<skill>...]",
  args: configArg,
  run: (ctx) => {
    const pos = extraPositionals(ctx);
    const name = pos[0];
    if (!name) {
      invalidArgument("Usage: skills-registry set remove <name> [<skill>...]");
    }
    const skills = pos.slice(1);
    const configPath = ctx.values.config ?? defaultRegistryPath();
    const manifest = loadManifest(configPath);
    const updated = removeFromSet(manifest, name, skills);
    saveManifest(configPath, updated);
    return `updated ${configPath}`;
  },
});

export const setCommand = define({
  name: "set",
  description: "Manage reusable skill sets in registry.json",
  subCommands: {
    add: setAdd,
    remove: setRemove,
  },
  run: () => 'Run "skills-registry set --help" for usage information.',
});
