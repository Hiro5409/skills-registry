import { existsSync } from "node:fs";

import { bundledSkillDir } from "../bundled-skill.ts";
import { loadManifest } from "../manifest/manifest.ts";
import { resolveTargets, resolveProfile, sourceUrl } from "../manifest/resolve.ts";
import { CHECKOUT, defaultRegistryPath, expandPath } from "../paths.ts";
import { checkoutProblem, unappliedFiles, withMise } from "./mise.ts";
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
    mise.writeConfig(renderMiseConfig(url, resolveTargets(manifest, profile, bundledSkillDir())));
    const problems = [checkoutProblem(mise), ...unappliedFiles(mise)].filter(
      (problem): problem is string => problem !== undefined,
    );
    const diff = mise.run(["dot", "diff"]);
    if (diff.exitCode !== 0 || diff.stdout.trim())
      problems.push("Targets differ from published main.");
    return { profile, problems, diff: diff.stdout.trim() };
  });
}
