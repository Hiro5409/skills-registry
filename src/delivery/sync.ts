import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { RegistryError } from "../errors.ts";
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
import { cleanupObsoleteEmptyRoots, planSkillRealPaths } from "./cleanup.ts";
import {
  checkoutMismatch,
  getMiseDotStatus,
  parseEditedCopyLines,
  runMiseOrThrow,
} from "./mise.ts";
import { renderBootstrapConfig, renderMiseConfig, resolveCheckoutRaw } from "./render.ts";
import {
  commitCompletedPlan,
  loadDeliveryState,
  verifiedRecordedSkillDirs,
  withSyncLock,
} from "./state.ts";

export interface SyncOptions {
  configPath?: string;
  profile?: string;
  dryRun?: boolean;
  force?: boolean;
  runtime?: RuntimeEnv;
  selfSkillDirOverride?: string;
}

export interface SyncResult {
  profile: string;
  os: "macos" | "linux";
  dryRun: boolean;
  targets: Array<{
    name: string;
    path: string;
    skills: string[];
  }>;
  plannedActions: string[];
  collisions: string[];
  editedCopies: string[];
  orphanedChanged: string[];
  removedEmptyDirs: string[];
  nonEmptyLeftovers: string[];
  blocked: boolean;
}

function withTempDir<T>(prefix: string, fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function runSync(options: SyncOptions = {}): SyncResult {
  const runtime = options.runtime;
  const configPath = options.configPath ?? defaultRegistryPath(runtime);
  const manifest = loadManifest(configPath, runtime);
  const profile = resolveProfile(manifest, options.profile, runtime);
  const activeOs = currentOs(runtime);
  const selections = resolveTargetSelections(manifest, profile, activeOs);
  const checkoutDir = expandPath(resolveCheckoutRaw(manifest), runtime);

  return withSyncLock(runtime, () => {
    withTempDir("skills-registry-bootstrap-", (bootDir) => {
      writeFileSync(join(bootDir, "config.toml"), renderBootstrapConfig(manifest, profile), "utf8");
      runMiseOrThrow(["bootstrap", "repos", "apply", "--yes"], bootDir, runtime);
      // A successful fast-forward pull can leave a checkout ahead of the remote.
      const mismatch = checkoutMismatch(bootDir, resolveRealPathAllowMissing(checkoutDir), runtime);
      if (mismatch) {
        throw new RegistryError("MISE_ERROR", mismatch, {
          hint: "Preserve any local work before restoring the checkout from published main, then re-run sync.",
        });
      }
    });

    const selfDir = options.selfSkillDirOverride ?? bundledSkillDir();
    const plan = resolveDeploymentPlan(manifest, selections, checkoutDir, selfDir, runtime);
    const renderedConfig = renderMiseConfig(manifest, profile, activeOs, plan);

    const previousState = loadDeliveryState(runtime);
    const trackedReal = verifiedRecordedSkillDirs(previousState, runtime);
    const desiredReal = planSkillRealPaths(plan);

    const collisions: string[] = [];
    for (const [realDir] of [...desiredReal.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (!trackedReal.has(realDir) && existsSync(realDir)) {
        collisions.push(realDir);
      }
    }

    const applyBaseArgs = ["dot", "apply", "--prune", ...(options.force ? ["--force"] : [])];

    return withTempDir("skills-registry-sync-", (tmpConfigDir) => {
      writeFileSync(join(tmpConfigDir, "config.toml"), renderedConfig, "utf8");

      const dryRes = runMiseOrThrow([...applyBaseArgs, "--dry-run"], tmpConfigDir, runtime);
      const preStatus = getMiseDotStatus(tmpConfigDir, runtime);

      const plannedActions = dryRes.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const editedCopies = parseEditedCopyLines(dryRes.stdout);
      const orphanedChanged = preStatus.orphaned
        .filter((entry) => entry.state === "orphaned_changed")
        .map((entry) => entry.target);

      const hasSafetyIssues =
        collisions.length > 0 || editedCopies.length > 0 || orphanedChanged.length > 0;

      const targetSummaries = plan.map((t) => ({
        name: t.name,
        path: t.path,
        skills: t.skills.map((s) => s.name),
      }));

      if (options.dryRun) {
        return {
          profile,
          os: activeOs,
          dryRun: true,
          targets: targetSummaries,
          plannedActions,
          collisions,
          editedCopies,
          orphanedChanged,
          removedEmptyDirs: [],
          nonEmptyLeftovers: [],
          blocked: !options.force && hasSafetyIssues,
        };
      }

      if (!options.force) {
        if (collisions.length > 0) {
          throw new RegistryError(
            "COLLISION_ERROR",
            `Found existing skill folders that skills-registry does not track yet; stopped to avoid overwriting untracked contents:\n  - ${collisions.join("\n  - ")}`,
            {
              hint: `Run \`skills-registry sync --profile ${profile} --dry-run\` to review planned changes and inspect those folders. Remove them, or run \`skills-registry sync --profile ${profile} --force\` to overwrite them and bring them under skills-registry.`,
            },
          );
        }
        if (editedCopies.length > 0 || orphanedChanged.length > 0) {
          const lines = [
            ...editedCopies.map((line) => `edited: ${line}`),
            ...orphanedChanged.map((path) => `edited orphan: ${path}`),
          ];
          throw new RegistryError(
            "EDITED_COPY",
            `Locally edited skill copies detected; aborting sync:\n  - ${lines.join("\n  - ")}`,
            {
              hint: "Move edits to the canonical skills repository, or pass --force to overwrite.",
            },
          );
        }
      }

      runMiseOrThrow([...applyBaseArgs, "--yes"], tmpConfigDir, runtime);

      const postStatus = getMiseDotStatus(tmpConfigDir, runtime);
      const unapplied = postStatus.files.filter((file) => file.state !== "applied");
      const reportedAppliedReal = new Set(
        postStatus.files
          .filter((file) => file.state === "applied")
          .map((file) => resolveRealPathAllowMissing(expandPath(file.target, runtime))),
      );
      const missingFromReport: string[] = [];
      for (const [realDir, display] of desiredReal.entries()) {
        if (!reportedAppliedReal.has(realDir)) {
          missingFromReport.push(display);
        }
      }

      if (unapplied.length > 0 || postStatus.orphaned.length > 0 || missingFromReport.length > 0) {
        const details = [
          ...unapplied.map((f) => `${f.target} (${f.state}${f.reason ? `: ${f.reason}` : ""})`),
          ...postStatus.orphaned.map((o) => `${o.target} (${o.state})`),
          ...missingFromReport.map((p) => `${p} (missing from mise status report)`),
        ];
        throw new RegistryError(
          "PRUNE_FAILED",
          `Post-apply verification failed; targets are not clean:\n  - ${details.join("\n  - ")}`,
          { hint: "Check file permissions or edited copies left behind by mise." },
        );
      }

      const cleanup = cleanupObsoleteEmptyRoots(previousState, plan, runtime);
      commitCompletedPlan(profile, plan, runtime);

      return {
        profile,
        os: activeOs,
        dryRun: false,
        targets: targetSummaries,
        plannedActions,
        collisions,
        editedCopies,
        orphanedChanged,
        removedEmptyDirs: cleanup.removedDirs,
        nonEmptyLeftovers: cleanup.nonEmptyDirs,
        blocked: false,
      };
    });
  });
}
