import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { define } from "gunshi";
import { args, merge, string } from "gunshi/combinators";

import { resolveCheckoutRaw } from "../delivery/render.ts";
import { loadManifest } from "../manifest/io.ts";
import { assertNoReservedSkillInRepo } from "../manifest/resolve.ts";
import { defaultRegistryPath, expandPath } from "../paths.ts";
import { assertNoPositionals, configArg, formatArg } from "./args.ts";

export const validateCommand = define({
  name: "validate",
  description: "Validate registry.json against the schema, cross-references, and source conflicts",
  args: merge(
    configArg,
    formatArg,
    args({
      repo: string({
        description: "Optional skills repository path to check for reserved skill conflicts",
      }),
    }),
  ),
  run: (ctx) => {
    assertNoPositionals(ctx);
    const configPath = ctx.values.config ?? defaultRegistryPath();
    const manifest = loadManifest(configPath);
    const repoToCheck = ctx.values.repo
      ? resolve(ctx.values.repo)
      : expandPath(resolveCheckoutRaw(manifest));
    if (existsSync(repoToCheck) && statSync(repoToCheck).isDirectory()) {
      assertNoReservedSkillInRepo(repoToCheck, manifest.source.roots);
    }
    if (ctx.values.format === "json") {
      return JSON.stringify({ ok: true, config: configPath }, null, 2);
    }
    return `validate: OK (${configPath})`;
  },
});
