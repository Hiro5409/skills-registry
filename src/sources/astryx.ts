import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

import { RegistryError } from "../errors.ts";
import { invalidSkillFields, parseFrontmatter } from "../frontmatter.ts";

// Resolve the machine's tools before switching HOME. Project dependencies and shims
// on the caller's PATH must not choose the version of a computer-wide skill.
function which(tool: string, cwd: string): string {
  const result = spawnSync("mise", ["which", tool], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, MISE_CEILING_PATHS: cwd },
  });
  const path = result.status === 0 ? result.stdout.trim() : "";
  if (!isAbsolute(path)) {
    throw new RegistryError("EXTERNAL_COMMAND_ERROR", `Could not resolve ${tool} with mise.`, {
      hint: "Install Node.js and @astryxdesign/cli globally with mise for generated:astryx.",
      cause: result.error,
    });
  }
  return path;
}

export function generateAstryx(dir: string): string {
  const cli = which("astryx", dir);
  const node = which("node", dir);
  const home = join(dir, "home");
  const output = join(dir, "skills");
  mkdirSync(home);
  // Resolve the public API from the installed package's own scope. Its bin
  // entry also starts a background installer, even for one-off copies.
  const result = spawnSync(node, ["--input-type=module", "-", output], {
    cwd: dirname(realpathSync(cli)),
    input: `import { init } from "@astryxdesign/cli/api";
      process.chdir(process.env.HOME);
      await init({ to: process.argv[2], once: true });`,
    encoding: "utf8",
    timeout: 30_000,
    env: { HOME: home, TMPDIR: home, CI: "1", PATH: `${dirname(node)}:/usr/bin:/bin` },
  });
  if (result.status !== 0 || result.error) {
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      `Astryx skill generation failed: ${result.error?.message ?? (result.stderr.trim() || result.stdout.trim())}`,
      { cause: result.error },
    );
  }
  const source = join(output, "astryx");
  const file = join(source, "SKILL.md");
  const metadata =
    lstatSync(source, { throwIfNoEntry: false })?.isDirectory() &&
    lstatSync(file, { throwIfNoEntry: false })?.isFile()
      ? parseFrontmatter(readFileSync(file, "utf8"))
      : null;
  if (!metadata || invalidSkillFields(metadata).length || metadata["name"] !== "astryx") {
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      "Astryx did not produce a valid astryx/SKILL.md.",
    );
  }
  return source;
}
