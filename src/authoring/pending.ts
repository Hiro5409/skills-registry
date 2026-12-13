import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { RegistryError } from "../errors.ts";
import { isRecord, parseFrontmatter } from "../frontmatter.ts";
import { skillFindings } from "./audit.ts";
import { repoRoot, SKILL_ROOTS } from "./repository.ts";

interface Upstream {
  name: string;
  repo: string;
  ref: string;
  parent: string;
  directory: string;
  treeSha: string;
}

function ghApi(endpoint: string): unknown {
  const result = spawnSync("gh", ["api", endpoint], { encoding: "utf8", timeout: 60_000 });
  if (result.error || result.status !== 0) {
    if (result.stderr.includes("HTTP 404")) return null;
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      `gh api ${endpoint} failed: ${result.stderr.trim()}`,
      {
        cause: result.error,
      },
    );
  }
  return JSON.parse(result.stdout);
}

function upstreams(root: string): Upstream[] {
  const found: Upstream[] = [];
  for (const skillRoot of SKILL_ROOTS) {
    const dir = join(root, skillRoot);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      const skillMd = join(dir, name, "SKILL.md");
      if (!existsSync(skillMd)) continue;
      const metadata = parseFrontmatter(readFileSync(skillMd, "utf8"))?.["metadata"];
      const upstream = isRecord(metadata) ? metadata["upstream"] : undefined;
      if (!isRecord(metadata) || metadata["origin"] !== "external-gh-skill" || !isRecord(upstream))
        continue;
      const text = (key: string) => (typeof upstream[key] === "string" ? upstream[key] : "");
      const repo = /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(
        text("github-repo"),
      )?.[1];
      if (!repo) continue;
      const path = text("github-path");
      const slash = path.lastIndexOf("/");
      found.push({
        name,
        repo,
        ref: text("github-ref"),
        parent: slash === -1 ? "" : path.slice(0, slash),
        directory: path.slice(slash + 1),
        treeSha: text("github-tree-sha"),
      });
    }
  }
  return found;
}

function outdatedSkills(root: string): string[] {
  const latestRef = new Map<string, string>();
  const trees = new Map<string, Map<string, string>>();
  const outdated: string[] = [];
  for (const skill of upstreams(root)) {
    const pinnedToTag = skill.ref.startsWith("refs/tags/");
    const refKey = `${skill.repo}:${pinnedToTag}`;
    if (!latestRef.has(refKey)) {
      const release = pinnedToTag ? ghApi(`repos/${skill.repo}/releases/latest`) : null;
      latestRef.set(
        refKey,
        isRecord(release) && typeof release["tag_name"] === "string" ? release["tag_name"] : "HEAD",
      );
    }
    const ref = latestRef.get(refKey) ?? "HEAD";
    const treeKey = `${skill.repo}:${ref}:${skill.parent}`;
    if (!trees.has(treeKey)) {
      const json = ghApi(`repos/${skill.repo}/git/trees/${ref}:${skill.parent}`);
      const entries = isRecord(json) && Array.isArray(json["tree"]) ? json["tree"] : [];
      trees.set(
        treeKey,
        new Map(
          entries
            .filter(isRecord)
            .filter((item) => item["type"] === "tree")
            .map((item) => [String(item["path"]), String(item["sha"])]),
        ),
      );
    }
    const current = trees.get(treeKey)?.get(skill.directory);
    if (current === skill.treeSha) continue;
    const against = ref === "HEAD" ? "the default branch" : `release ${ref}`;
    outdated.push(
      `${skill.name} (${skill.repo}): ${current ? "differs" : "removed"} at ${against}`,
    );
  }
  return outdated;
}

function unpublished(root: string, fetch: boolean): string[] {
  const git = (cwd: string, ...args: string[]) =>
    spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  if (fetch) git(root, "fetch", "--quiet", "origin", "main");
  const entries: string[] = [];
  for (const line of git(root, "worktree", "list", "--porcelain").stdout.split("\n")) {
    if (!line.startsWith("worktree ")) continue;
    const worktree = line.slice("worktree ".length);
    const parts = [
      git(worktree, "status", "--short").stdout.trimEnd(),
      git(worktree, "log", "--oneline", "origin/main..HEAD").stdout.trimEnd(),
      ...skillFindings(worktree),
    ].filter(Boolean);
    if (parts.length > 0) entries.push(`== ${worktree}\n${parts.join("\n")}`);
  }
  return entries;
}

export function runPending(explicitRepo: string | undefined, network: boolean) {
  const root = repoRoot(explicitRepo);
  return { outdated: network ? outdatedSkills(root) : [], unpublished: unpublished(root, network) };
}
