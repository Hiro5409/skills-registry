import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, posix } from "node:path";

import { RegistryError } from "../errors.ts";
import { CHECKOUT, expandPath, BUNDLED_SKILL_NAME } from "../paths.ts";

function assertNoReservedSkill(repoDir: string, roots: readonly string[]): void {
  const conflicts = roots
    .map((root) => `${root}/${BUNDLED_SKILL_NAME}`)
    .filter((rel) => existsSync(join(repoDir, rel, "SKILL.md")));
  if (conflicts.length > 0) {
    throw new RegistryError(
      "MANIFEST_INVALID",
      `The source repo contains '${BUNDLED_SKILL_NAME}' (${conflicts.join(", ")}), which ships with the CLI.`,
      { hint: "Remove it from the source repo." },
    );
  }
}

// Repository selectors a Git hook exports; mise strips the same ones before it runs Git.
const GIT_CONTEXT_ENV = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
];

// Machines run scripts from the published checkout, so it gathers files that published main does
// not track. One Git call lists them for every skill, where mise's Git manifest runs Git per skill.
function untrackedPaths(checkout: string): string[] {
  const env = { ...process.env };
  for (const key of GIT_CONTEXT_ENV) delete env[key];
  const result = spawnSync("git", ["-C", checkout, "ls-files", "-z", "--others", "--directory"], {
    encoding: "utf8",
    env,
  });
  if (result.status !== 0) {
    throw new RegistryError(
      "IO_ERROR",
      `Failed to list untracked files in ${CHECKOUT}: ${result.stderr.trim() || result.error?.message}`,
    );
  }
  return result.stdout.split("\0").filter(Boolean);
}

// mise matches exclude patterns with Rust's glob crate; this is its Pattern::escape.
const escapeGlob = (path: string) => path.replace(/[*?[\]]/g, "[$&]");

// Git on macOS reports names precomposed, while mise matches the decomposed names a file may have
// on disk.
const spellings = (path: string) =>
  process.platform === "darwin" ? [...new Set([path, path.normalize("NFD")])] : [path];

export function repositorySkills(roots: readonly string[], names: ReadonlySet<string>) {
  const checkout = expandPath(CHECKOUT);
  assertNoReservedSkill(checkout, roots);
  const untracked = untrackedPaths(checkout);
  // Git lists an untracked directory, or a symlink to one, as a prefix of everything inside it.
  const tracked = (path: string) =>
    !untracked.some((other) => path === other || path.startsWith(other.replace(/\/?$/, "/")));

  const missing: string[] = [];
  const skills = new Map<string, { source: string; exclude: string[] }>();
  for (const name of names) {
    const matches = roots.filter((root) => {
      const skillFile = posix.join(root, name, "SKILL.md");
      return existsSync(join(checkout, skillFile)) && tracked(skillFile);
    });
    const [root] = matches;
    if (root === undefined || matches.length > 1) {
      missing.push(matches.length === 0 ? name : `${name} (in ${matches.join(", ")})`);
      continue;
    }
    const dir = posix.join(root, name);
    const exclude = untracked
      .filter((path) => path.startsWith(`${dir}/`))
      .flatMap((path) => spellings(path.slice(dir.length + 1).replace(/\/$/, "")))
      .map((path) => `/${escapeGlob(path)}`);
    skills.set(name, { source: `${CHECKOUT}/${dir}`, exclude });
  }

  if (missing.length > 0) {
    throw new RegistryError(
      "SKILL_NOT_FOUND",
      `Skills missing from published main or found under more than one root: ${missing.join(", ")}`,
      { hint: "Run `skills-registry audit` in the source repo." },
    );
  }
  return skills;
}
