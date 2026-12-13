import { existsSync } from "node:fs";

import { loadProfile } from "../manifest/schema.ts";
import { CHECKOUT, defaultRegistryPath, expandPath, workingClone } from "../paths.ts";
import { resolveTargets } from "../sources/resolve.ts";
import { renderMiseConfig } from "./mise-config.ts";
import { checkoutProblem, unappliedFiles, withMise } from "./mise.ts";

export interface StatusReport {
  profile: string;
  manifest: string;
  repository: string;
  workingClone: { path: string; exists: boolean } | undefined;
  problems: string[];
  diff: string;
}

export function runStatus(options: { configPath?: string; profile?: string }): StatusReport {
  const manifestPath = expandPath(options.configPath ?? defaultRegistryPath());
  const { profile } = loadProfile(manifestPath, options.profile);
  const clone = workingClone();
  const setup = {
    profile: profile.name,
    manifest: manifestPath,
    repository: profile.url,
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
    mise.writeConfig(renderMiseConfig(setup.repository));
    const problem = checkoutProblem(mise);
    if (problem) return { ...setup, problems: [problem], diff: "" };

    mise.writeConfig(renderMiseConfig(setup.repository, resolveTargets(profile, mise.dir)));
    const problems = unappliedFiles(mise);
    const diff = problems.length > 0 ? mise.run(["dot", "diff"]).stdout.trim() : "";
    return { ...setup, problems, diff };
  });
}
