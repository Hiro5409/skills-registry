import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { RegistryError } from "../errors.ts";
import { invalidSkillFields, parseFrontmatter } from "../frontmatter.ts";
import type { SkillRef } from "../manifest/refs.ts";
import { expandPath } from "../paths.ts";

export function generateSkill(
  { name, generator }: Extract<SkillRef, { kind: "generated" }>,
  dir: string,
): string {
  const home = mkdtempSync(join(dir, "generator-"));
  const [command, ...args] = generator.command.map((arg) =>
    arg.startsWith("~/") ? expandPath(arg) : arg,
  );
  if (!command) throw new RegistryError("MANIFEST_INVALID", `Missing command for ${name}`);
  const result = spawnSync(command, args, {
    cwd: home,
    encoding: "utf8",
    timeout: 30_000,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      HOME: home,
      TMPDIR: home,
      CI: "1",
      DO_NOT_TRACK: "1",
      PATH: expandPath("~/.local/bin") + ":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin",
    },
  });
  if (result.status !== 0 || result.error) {
    const reason = result.signal ? `signal ${result.signal}` : `exit ${result.status}`;
    const detail = result.error?.message || result.stderr.trim() || result.stdout.trim();
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      `${name} generation failed: ${detail || reason}`,
      { cause: result.error },
    );
  }

  // Check each parent before descending so an intermediate link cannot escape HOME.
  let source = home;
  try {
    for (const part of generator.output.split("/")) {
      source = join(source, part);
      if (!lstatSync(source).isDirectory()) throw new Error("Expected a directory");
    }
    const files = readdirSync(source, { recursive: true, withFileTypes: true });
    if (files.some((file) => !file.isFile() && !file.isDirectory()))
      throw new Error("Only regular files and directories are allowed");
    const metadata = parseFrontmatter(readFileSync(join(source, "SKILL.md"), "utf8"));
    if (!metadata || invalidSkillFields(metadata).length || metadata["name"] !== name)
      throw new Error(`Expected SKILL.md with name '${name}' and a description`);
  } catch (cause) {
    throw new RegistryError(
      "EXTERNAL_COMMAND_ERROR",
      `Invalid output for ${name} at ${generator.output}: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
  }
  return source;
}
