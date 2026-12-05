import { existsSync } from "node:fs";

import { loadManifest } from "../manifest/manifest.ts";
import { resolveDelivery, resolveProfile, sourceUrl } from "../manifest/resolve.ts";
import { CHECKOUT, defaultRegistryPath, expandPath } from "../paths.ts";
import { bundledSkillDir } from "../self-skill/bundled.ts";
import { checkoutProblem, leftovers, withMise } from "./mise.ts";
import { renderMiseConfig } from "./render.ts";

export interface StatusReport {
  profile: string;
  problems: string[];
  diff: string;
}

export function runStatus(options: { configPath?: string; profile?: string }): StatusReport {
  const manifest = loadManifest(options.configPath ?? defaultRegistryPath());
  const profile = resolveProfile(manifest, options.profile);
  if (!existsSync(expandPath(CHECKOUT))) {
    return {
      profile,
      problems: [`Published checkout ${CHECKOUT} is missing; run sync.`],
      diff: "",
    };
  }

  const url = sourceUrl(manifest, profile);
  return withMise((mise) => {
    mise.writeConfig(renderMiseConfig(url, resolveDelivery(manifest, profile, bundledSkillDir())));
    const problems = [checkoutProblem(mise), ...leftovers(mise)].filter(
      (problem): problem is string => problem !== undefined,
    );
    const diff = mise.run(["dot", "diff"]);
    if (diff.exitCode !== 0 || diff.stdout.trim())
      problems.push("Delivered copies differ from published main.");
    return { profile, problems, diff: diff.stdout.trim() };
  });
}
