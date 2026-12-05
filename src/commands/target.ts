import { define } from "gunshi";
import { merge } from "gunshi/combinators";

import { invalidArgument } from "../errors.ts";
import { loadManifest, saveManifest } from "../manifest/io.ts";
import { removeTarget, upsertTarget } from "../manifest/mutate.ts";
import { defaultRegistryPath } from "../paths.ts";
import { configArg, extraPositionals, osMultiArg, parseOsFlags } from "./args.ts";

const targetAdd = define({
  name: "add",
  description: "Add or update a target directory: target add <name> <path> [--os macos|linux]",
  args: merge(configArg, osMultiArg),
  run: (ctx) => {
    const pos = extraPositionals(ctx);
    const name = pos[0];
    const targetPath = pos[1];
    if (!name || !targetPath || pos.length !== 2) {
      invalidArgument("Usage: skills-registry target add <name> <path> [--os macos|linux]");
    }
    const configPath = ctx.values.config ?? defaultRegistryPath();
    const manifest = loadManifest(configPath);
    const updated = upsertTarget(manifest, name, targetPath, parseOsFlags(ctx.values.os));
    saveManifest(configPath, updated);
    return `updated ${configPath}`;
  },
});

const targetRemove = define({
  name: "remove",
  description: "Remove an unreferenced target: target remove <name>",
  args: configArg,
  run: (ctx) => {
    const pos = extraPositionals(ctx);
    const name = pos[0];
    if (!name || pos.length !== 1) {
      invalidArgument("Usage: skills-registry target remove <name>");
    }
    const configPath = ctx.values.config ?? defaultRegistryPath();
    const manifest = loadManifest(configPath);
    const updated = removeTarget(manifest, name);
    saveManifest(configPath, updated);
    return `updated ${configPath}`;
  },
});

export const targetCommand = define({
  name: "target",
  description: "Manage target directories in registry.json",
  subCommands: {
    add: targetAdd,
    remove: targetRemove,
  },
  run: () => 'Run "skills-registry target --help" for usage information.',
});
