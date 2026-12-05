import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import { resolveCheckoutRaw } from "../delivery/render.ts";
import { RegistryError } from "../errors.ts";
import { loadManifest } from "../manifest/io.ts";
import { defaultRegistryPath, expandPath } from "../paths.ts";
import type { RuntimeEnv } from "../paths.ts";
import { checkRepoPackages, DEFAULT_AUDIT_ROOTS, findGitRoot } from "./audit.ts";
import { isRecord, parseFrontmatter } from "./frontmatter.ts";

const GITHUB_REPO_RE = /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/;

export interface PendingOptions {
  repoRoot?: string;
  configPath?: string;
  roots?: readonly string[];
  noNetwork?: boolean;
  runtime?: RuntimeEnv;
}

export interface PendingReport {
  hasPending: boolean;
  upstreamDrift: string[];
  unpublished: string[];
}

function ghApiJson(endpoint: string): unknown {
  const res = spawnSync("gh", ["api", endpoint], {
    encoding: "utf8",
    timeout: 60_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (res.error) {
    throw new RegistryError("EXTERNAL_COMMAND_ERROR", `Failed to invoke gh api ${endpoint}`, {
      cause: res.error,
    });
  }
  if (res.status !== 0) {
    if (res.stderr.includes("HTTP 404")) return null;
    throw new RegistryError("EXTERNAL_COMMAND_ERROR", `gh api ${endpoint}: ${res.stderr.trim()}`);
  }
  return JSON.parse(res.stdout);
}

function listSkillMdFiles(root: string, roots: readonly string[]): string[] {
  const out: string[] = [];
  for (const relRoot of roots) {
    const dir = join(root, relRoot);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (!entry.isDirectory()) continue;
      const skillMd = join(dir, entry.name, "SKILL.md");
      if (existsSync(skillMd) && statSync(skillMd).isFile()) {
        out.push(skillMd);
      }
    }
  }
  return out;
}

function checkUpstreamDrift(scanRoot: string, roots: readonly string[]): string[] {
  const ghCheck = spawnSync("gh", ["--version"], { stdio: "ignore" });
  if (ghCheck.error) return [];

  interface PkgEntry {
    name: string;
    directory: string;
    recordedSha: string;
    taken: string;
  }

  const groups = new Map<string, { repo: string; ref: string; parent: string; pkgs: PkgEntry[] }>();
  const refCache = new Map<string, string>();

  for (const skillMd of listSkillMdFiles(scanRoot, roots)) {
    const fm = parseFrontmatter(readFileSync(skillMd, "utf8"));
    const meta = fm?.["metadata"];
    if (!isRecord(meta)) continue;
    const upstream = meta["upstream"];
    if (!isRecord(upstream)) continue;
    if (meta["origin"] !== "external-gh-skill") continue;

    const repoUrl = typeof upstream["github-repo"] === "string" ? upstream["github-repo"] : "";
    const repoMatch = GITHUB_REPO_RE.exec(repoUrl);
    if (!repoMatch?.[1]) continue;

    const repo = repoMatch[1];
    const recordedRef = typeof upstream["github-ref"] === "string" ? upstream["github-ref"] : "";
    const kind = recordedRef.startsWith("refs/tags/") ? "tag" : "branch";
    const cacheKey = `${repo}::${kind}`;
    let targetRef = refCache.get(cacheKey);
    if (!targetRef) {
      if (kind === "tag") {
        const rel = ghApiJson(`repos/${repo}/releases/latest`);
        targetRef = isRecord(rel) && typeof rel["tag_name"] === "string" ? rel["tag_name"] : "HEAD";
      } else {
        targetRef = "HEAD";
      }
      refCache.set(cacheKey, targetRef);
    }

    const ghPath = typeof upstream["github-path"] === "string" ? upstream["github-path"] : "";
    const slashIdx = ghPath.lastIndexOf("/");
    const parent = slashIdx === -1 ? "" : ghPath.slice(0, slashIdx);
    const directory = slashIdx === -1 ? ghPath : ghPath.slice(slashIdx + 1);
    const recordedSha =
      typeof upstream["github-tree-sha"] === "string" ? upstream["github-tree-sha"] : "";

    const groupKey = `${repo}::${targetRef}::${parent}`;
    const group = groups.get(groupKey) ?? { repo, ref: targetRef, parent, pkgs: [] };
    group.pkgs.push({
      name: basename(dirname(skillMd)),
      directory,
      recordedSha,
      taken: recordedRef,
    });
    groups.set(groupKey, group);
  }

  const drifted: string[] = [];
  for (const key of [...groups.keys()].sort()) {
    const group = groups.get(key);
    if (!group) continue;
    const treeJson = ghApiJson(`repos/${group.repo}/git/trees/${group.ref}:${group.parent}`);
    const trees = new Map<string, string>();
    if (isRecord(treeJson) && Array.isArray(treeJson["tree"])) {
      for (const item of treeJson["tree"]) {
        if (
          isRecord(item) &&
          item["type"] === "tree" &&
          typeof item["path"] === "string" &&
          typeof item["sha"] === "string"
        ) {
          trees.set(item["path"], item["sha"]);
        }
      }
    }

    const against = group.ref === "HEAD" ? "the default branch" : `release ${group.ref}`;
    for (const pkg of group.pkgs) {
      const currentSha = trees.get(pkg.directory);
      if (currentSha === pkg.recordedSha) continue;
      const takenDisp = pkg.taken.startsWith("refs/tags/")
        ? pkg.taken.slice("refs/tags/".length)
        : pkg.taken.slice(0, 7);

      let state: string;
      if (currentSha === undefined) {
        const fullPath = group.parent ? `${group.parent}/${pkg.directory}` : pkg.directory;
        const query =
          `repos/${group.repo}/commits?path=${encodeURIComponent(fullPath)}&per_page=1` +
          (group.ref === "HEAD" ? "" : `&sha=${encodeURIComponent(group.ref)}`);
        const commits = ghApiJson(query);
        let byStr = "";
        if (Array.isArray(commits) && commits.length > 0 && isRecord(commits[0])) {
          const sha = typeof commits[0]["sha"] === "string" ? commits[0]["sha"].slice(0, 7) : "";
          const commitObj = commits[0]["commit"];
          const msg =
            isRecord(commitObj) && typeof commitObj["message"] === "string"
              ? (commitObj["message"].split(/\r?\n/)[0] ?? "")
              : "";
          if (sha) byStr = ` by ${sha} "${msg}"`;
        }
        state = `removed at ${against}${byStr}`;
      } else {
        state = `differs at ${against}`;
      }
      drifted.push(`${pkg.name} (${group.repo}): taken at ${takenDisp || "(none)"}, ${state}`);
    }
  }

  return drifted;
}

function checkUnpublished(devClone: string, roots: readonly string[], fetch: boolean): string[] {
  if (fetch) {
    spawnSync("git", ["-C", devClone, "fetch", "--quiet", "origin", "main"], {
      stdio: "ignore",
    });
  }
  const wtRes = spawnSync("git", ["-C", devClone, "worktree", "list", "--porcelain"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (wtRes.status !== 0) return [];

  const entries: string[] = [];
  for (const line of wtRes.stdout.split(/\r?\n/)) {
    if (!line.startsWith("worktree ")) continue;
    const wt = line.slice("worktree ".length).trim();
    if (!existsSync(wt) || !statSync(wt).isDirectory()) continue;

    const parts: string[] = [];
    const st = spawnSync("git", ["-C", wt, "status", "--short"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (st.stdout.trim()) parts.push(st.stdout.trimEnd());

    const log = spawnSync("git", ["-C", wt, "log", "--oneline", "origin/main..HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (log.status === 0 && log.stdout.trim()) parts.push(log.stdout.trimEnd());

    const pkgIssues = checkRepoPackages(wt, roots).findings;
    if (pkgIssues.length > 0) parts.push(pkgIssues.join("\n"));

    if (parts.length > 0) {
      entries.push(`== ${wt}\n${parts.join("\n")}`);
    }
  }
  return entries;
}

export function runPending(options: PendingOptions = {}): PendingReport {
  const runtime = options.runtime;
  const configPath = options.configPath ?? defaultRegistryPath(runtime);
  let checkoutDir: string | null = null;
  let roots: readonly string[] =
    options.roots && options.roots.length > 0 ? options.roots : DEFAULT_AUDIT_ROOTS;

  if (existsSync(configPath) && statSync(configPath).isFile()) {
    const manifest = loadManifest(configPath, runtime);
    checkoutDir = expandPath(resolveCheckoutRaw(manifest), runtime);
    if (!options.roots || options.roots.length === 0) {
      roots = manifest.source.roots;
    }
  }

  const devClone = options.repoRoot ? resolve(options.repoRoot) : findGitRoot(process.cwd());
  const scanRoot =
    checkoutDir && existsSync(checkoutDir) && statSync(checkoutDir).isDirectory()
      ? checkoutDir
      : devClone;

  const upstreamDrift = !options.noNetwork && scanRoot ? checkUpstreamDrift(scanRoot, roots) : [];
  const unpublished = devClone ? checkUnpublished(devClone, roots, !options.noNetwork) : [];

  return {
    hasPending: upstreamDrift.length > 0 || unpublished.length > 0,
    upstreamDrift,
    unpublished,
  };
}
