import { existsSync } from "node:fs";

import { bundledSkillDir } from "../bundled-skill.ts";
import { loadManifest } from "../manifest/manifest.ts";
import { resolveTargets, resolveProfile, sourceUrl } from "../manifest/resolve.ts";
import { CHECKOUT, defaultRegistryPath, expandPath, workingClone } from "../paths.ts";
import { checkoutProblem, unappliedFiles, withMise } from "./mise.ts";
import { renderMiseConfig } from "./render.ts";

export interface StatusReport {
  profile: string;
  manifest: string;
  source: string;
  workingClone: { path: string; exists: boolean } | undefined;
  problems: string[];
  diff: string;
}

export function runStatus(options: { configPath?: string; profile?: string }): StatusReport {
  const manifestPath = expandPath(options.configPath ?? defaultRegistryPath());
  const manifest = loadManifest(manifestPath);
  const profile = resolveProfile(manifest, options.profile);
  const clone = workingClone();
  const setup = {
    profile,
    manifest: manifestPath,
    source: sourceUrl(manifest, profile),
    workingClone: clone ? { path: clone, exists: existsSync(clone) } : undefined,
  };
  if (!existsSync(expandPath(CHECKOUT))) {
    return {
      ...setup,
      problems: [`Published checkout ${CHECKOUT} is missing; run sync.`],
      diff: "",
    };
  }

  return withMise((mise) => {
    mise.writeConfig(renderMiseConfig(setup.source));
    const problem = checkoutProblem(mise);
    if (problem) return { ...setup, problems: [problem], diff: "" };

    mise.writeConfig(
      renderMiseConfig(setup.source, resolveTargets(manifest, profile, bundledSkillDir())),
    );
    const problems = unappliedFiles(mise);
    const diff = problems.length > 0 ? mise.run(["dot", "diff"]).stdout.trim() : "";
    return { ...setup, problems, diff };
  });
}
