import { args, string } from "gunshi/combinators";

import { invalidArgument } from "../errors.ts";

export const configArg = args({
  config: string({
    description: "Path to the manifest (default: ~/.config/skills-registry/registry.json)",
  }),
});

export const profileArg = args({
  profile: string({ description: "Profile name (default: $SKILLS_REGISTRY_PROFILE)" }),
});

export const repoArg = args({
  repo: string({
    description:
      "Path to the working clone (default: $SKILLS_REGISTRY_REPO, then current git root)",
  }),
});

export function positionals(ctx: { positionals: string[]; commandPath: string[] }): string[] {
  return ctx.positionals.slice(ctx.commandPath.length);
}

export function noPositionals(ctx: { positionals: string[]; commandPath: string[] }): void {
  const extra = positionals(ctx);
  if (extra.length > 0) invalidArgument(`Unexpected arguments: ${extra.join(" ")}`);
}
