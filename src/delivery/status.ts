import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadManifest } from "../manifest/io.ts";
import {
  resolveDeploymentPlan,
  resolveProfile,
  resolveTargetSelections,
} from "../manifest/resolve.ts";
import {
  currentOs,
  defaultRegistryPath,
  expandPath,
  resolveRealPathAllowMissing,
} from "../paths.ts";
import type { RuntimeEnv } from "../paths.ts";
import { bundledSkillDir } from "../self-skill/bundled.ts";
import { planSkillRealPaths } from "./cleanup.ts";
import { checkoutMismatch, getMiseDotStatus, runMise } from "./mise.ts";
import type { MiseDotFile, MiseDotOrphan } from "./mise.ts";
import { renderMiseConfig, resolveCheckoutRaw } from "./render.ts";
import { loadDeliveryState, verifiedRecordedSkillDirs } from "./state.ts";

export interface StatusOptions {
  configPath?: string;
  profile?: string;
  runtime?: RuntimeEnv;
  selfSkillDirOverride?: string;
}

export interface StatusReport {
  ok: boolean;
  profile: string;
  os: "macos" | "linux";
  checkoutExists: boolean;
  reposCurrent: boolean;
  stateClean: boolean;
  dotFilesClean: boolean;
  diffClean: boolean;
  unapplied: MiseDotFile[];
  orphaned: MiseDotOrphan[];
  diffOutput: string;
  errors: string[];
}

export function runStatus(options: StatusOptions = {}): StatusReport {
  const runtime = options.runtime;
  const configPath = options.configPath ?? defaultRegistryPath(runtime);
  const manifest = loadManifest(configPath, runtime);
  const profile = resolveProfile(manifest, options.profile, runtime);
  const activeOs = currentOs(runtime);
  const selections = resolveTargetSelections(manifest, profile, activeOs);
  const checkoutDir = expandPath(resolveCheckoutRaw(manifest), runtime);
  const checkoutReal = resolveRealPathAllowMissing(checkoutDir);

  const errors: string[] = [];
  const checkoutExists = existsSync(checkoutDir) && statSync(checkoutDir).isDirectory();
  if (!checkoutExists) {
    errors.push(`Published checkout not found: ${checkoutDir}`);
  }

  let reposCurrent = false;
  let stateClean = false;
  let dotFilesClean = false;
  let diffClean = false;
  let unapplied: MiseDotFile[] = [];
  let orphaned: MiseDotOrphan[] = [];
  let diffOutput = "";

  const savedState = loadDeliveryState(runtime);

  if (checkoutExists) {
    const selfDir = options.selfSkillDirOverride ?? bundledSkillDir();
    const plan = resolveDeploymentPlan(manifest, selections, checkoutDir, selfDir, runtime);
    const renderedConfig = renderMiseConfig(manifest, profile, activeOs, plan);
    const desiredReal = planSkillRealPaths(plan);

    if (!savedState) {
      errors.push("No recorded sync state; run `skills-registry sync`.");
    } else if (savedState.profile !== profile) {
      errors.push(
        `State profile mismatch (synced '${savedState.profile}', requested '${profile}').`,
      );
    } else {
      try {
        const recordedReal = verifiedRecordedSkillDirs(savedState, runtime);
        const untrackedInState = [...desiredReal.entries()]
          .filter(([realDir]) => !recordedReal.has(realDir))
          .map(([, display]) => display);
        const extraInState = [...recordedReal.keys()].filter(
          (realDir) => !desiredReal.has(realDir),
        );
        if (untrackedInState.length > 0 || extraInState.length > 0) {
          errors.push(
            "Manifest deployment plan differs from recorded sync state; run `skills-registry sync`.",
          );
        } else {
          stateClean = true;
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    const tmpConfigDir = mkdtempSync(join(tmpdir(), "skills-registry-status-"));
    try {
      writeFileSync(join(tmpConfigDir, "config.toml"), renderedConfig, "utf8");

      try {
        const mismatch = checkoutMismatch(tmpConfigDir, checkoutReal, runtime);
        reposCurrent = mismatch === undefined;
        if (mismatch) errors.push(`${mismatch} Run \`skills-registry sync\`.`);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }

      try {
        const dotStatus = getMiseDotStatus(tmpConfigDir, runtime);
        unapplied = dotStatus.files.filter((f) => f.state !== "applied");
        orphaned = dotStatus.orphaned;
        const reportedAppliedReal = new Set(
          dotStatus.files
            .filter((f) => f.state === "applied")
            .map((f) => resolveRealPathAllowMissing(expandPath(f.target, runtime))),
        );
        const missingFromReport = [...desiredReal.entries()]
          .filter(([realDir]) => !reportedAppliedReal.has(realDir))
          .map(([, display]) => display);

        dotFilesClean =
          unapplied.length === 0 && orphaned.length === 0 && missingFromReport.length === 0;
        if (!dotFilesClean) {
          if (unapplied.length > 0) {
            errors.push(`${unapplied.length} dotfile target(s) are not applied.`);
          }
          if (orphaned.length > 0) {
            errors.push(`${orphaned.length} orphaned file(s) remain.`);
          }
          if (missingFromReport.length > 0) {
            errors.push(`Missing from mise status: ${missingFromReport.join(", ")}`);
          }
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }

      const diffRes = runMise(["dot", "diff"], tmpConfigDir, runtime);
      diffOutput = diffRes.stdout.trim();
      diffClean = diffRes.exitCode === 0 && diffOutput.length === 0;
      if (!diffClean) {
        if (diffRes.exitCode !== 0) {
          errors.push(`mise dot diff failed (exit ${diffRes.exitCode}).`);
        } else {
          errors.push("Pending diffs detected by `mise dot diff`.");
        }
      }
    } finally {
      rmSync(tmpConfigDir, { recursive: true, force: true });
    }
  }

  const ok =
    checkoutExists &&
    reposCurrent &&
    stateClean &&
    dotFilesClean &&
    diffClean &&
    errors.length === 0;

  return {
    ok,
    profile,
    os: activeOs,
    checkoutExists,
    reposCurrent,
    stateClean,
    dotFilesClean,
    diffClean,
    unapplied,
    orphaned,
    diffOutput,
    errors,
  };
}
