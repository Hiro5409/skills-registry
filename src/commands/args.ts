import { args, choice, multiple, short, string, withDefault } from "gunshi/combinators";

import { invalidArgument } from "../errors.ts";
import type { TargetOs } from "../manifest/schema.ts";

export const configArg = args({
  config: string({
    description: "Path to registry.json (default: ~/.config/skills-registry/registry.json)",
  }),
});

export const formatArg = args({
  format: withDefault(
    short(choice(["text", "json"] as const, { description: "Output format" }), "f"),
    "text",
  ),
});

export const profileArg = args({
  profile: string({
    description: "Profile name (or set SKILLS_REGISTRY_PROFILE; never reads MISE_ENV)",
  }),
});

export const osMultiArg = args({
  os: multiple(choice(["macos", "linux"] as const, { description: "Restrict to OS (repeatable)" })),
});

export function extraPositionals(ctx: { positionals: string[]; commandPath: string[] }): string[] {
  return ctx.positionals.slice(ctx.commandPath.length);
}

export function assertNoPositionals(ctx: { positionals: string[]; commandPath: string[] }): void {
  const extra = extraPositionals(ctx);
  if (extra.length > 0) {
    invalidArgument(`Unexpected positional arguments: ${extra.join(", ")}`);
  }
}

export function parseOsFlags(
  raw: readonly ("macos" | "linux")[] | undefined,
): TargetOs[] | undefined {
  if (!raw || raw.length === 0) return undefined;
  return [...new Set(raw)];
}
