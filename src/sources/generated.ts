import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

import { RegistryError } from "../errors.ts";
import { invalidSkillFields, isRecord, parseFrontmatter } from "../frontmatter.ts";
import type { Generator } from "../manifest/refs.ts";
import { expandPath } from "../paths.ts";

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
      hint: `Install ${tool} globally with mise.`,
      cause: result.error,
    });
  }
  return path;
}

export function generateSkill(name: Generator, dir: string): string {
  const home = join(dir, name);
  mkdirSync(home);
  const node = name === "astryx" || name === "todoist" ? which("node", dir) : "";
  const options = {
    cwd: home,
    encoding: "utf8",
    timeout: 30_000,
    env: {
      HOME: home,
      TMPDIR: home,
      CI: "1",
      PATH: node ? `${dirname(node)}:/usr/bin:/bin` : "/usr/bin:/bin",
    },
  } as const;
  const output = join(home, name === "astryx" ? "export" : ".agents/skills");
  let cuaVersion: string | undefined;
  function install() {
    if (name === "cua-driver") {
      const env = {
        ...options.env,
        PATH: expandPath("~/.local/bin") + ":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin",
        DO_NOT_TRACK: "1",
      };
      const run = (args: string[]) => spawnSync(name, args, { ...options, env });
      const version = run(["--version"]);
      if (version.status !== 0) return version;
      cuaVersion = /^cua-driver (\S+)$/.exec(version.stdout.trim())?.[1];
      if (!cuaVersion)
        throw new RegistryError("EXTERNAL_COMMAND_ERROR", "Cannot determine cua-driver version.");
      return run(["skills", "install"]);
    }
    if (name === "gwscli") {
      return spawnSync(
        expandPath("~/.local/bin/gwscli"),
        ["skills", "install", "--dir", output],
        options,
      );
    }
    if (name === "rex") {
      // Pi uses the shared skill directory and has no command hooks.
      return spawnSync(
        expandPath("~/.local/bin/rex"),
        ["skill", "setup", "--agent", "pi"],
        options,
      );
    }
    if (name === "todoist") {
      return spawnSync(which("td", dir), ["skill", "install", "universal", "--local"], options);
    }
    // Resolve the public API from the installed package. The bin starts a background installer.
    return spawnSync(node, ["--input-type=module", "-", output], {
      ...options,
      cwd: dirname(realpathSync(which("astryx", dir))),
      input: `import { init } from "@astryxdesign/cli/api";
        process.chdir(process.env.HOME);
        await init({ to: process.argv[2], once: true });`,
    });
  }
  const result = install();
  if (result.status !== 0 || result.error) {
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      `${name} skill generation failed: ${result.error?.message ?? (result.stderr.trim() || result.stdout.trim())}`,
      { cause: result.error },
    );
  }

  const original = name === "todoist" ? "todoist-cli" : name;
  const source =
    name === "cua-driver" ? join(home, ".cua-driver/skills/cua-driver") : join(output, original);
  const file = join(source, "SKILL.md");
  const text =
    lstatSync(source, { throwIfNoEntry: false })?.isDirectory() &&
    lstatSync(file, { throwIfNoEntry: false })?.isFile()
      ? readFileSync(file, "utf8")
      : "";
  // td refreshes every todoist-cli/SKILL.md on its first command after an upgrade.
  const content =
    name === "todoist"
      ? text.replace(/^(---\r?\n)name: todoist-cli(?=\r?\n)/, "$1name: todoist")
      : text;
  const metadata = parseFrontmatter(content);
  if (!metadata || invalidSkillFields(metadata).length || metadata["name"] !== name) {
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      `${name} did not produce a valid ${original}/SKILL.md.`,
    );
  }
  if (cuaVersion) {
    const info = metadata["metadata"];
    if (!isRecord(info) || info["version"] !== cuaVersion)
      throw new RegistryError(
        "EXTERNAL_COMMAND_ERROR",
        `Expected a cua-driver ${cuaVersion} skill pack.`,
      );
  }
  if (content !== text) writeFileSync(file, content);
  return source;
}
