import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(tmpdir(), "skills-registry-package-"));

function run(command: string, args: string[], cwd: string) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 120_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${command} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

try {
  run("bun", ["pm", "pack", "--ignore-scripts", "--destination", directory], root);
  const artifact = readdirSync(directory).find((name) => name.endsWith(".tgz"));
  assert.ok(artifact, "Missing package tarball");
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({
      private: true,
      dependencies: { "@hiro5409/skills-registry": `file:./${artifact}` },
    }),
  );
  run("bun", ["install", "--ignore-scripts", "--production"], directory);
  const binary = join(directory, "node_modules", ".bin", "skills-registry");
  assert.match(run(process.execPath, [binary, "--version"], directory), /\b\d+\.\d+\.\d+\b/);
  const skillOut = run(process.execPath, [binary, "skill", "print"], directory);
  assert.match(skillOut, /^---\nname: skills-registry\n/m);

  const invalid = spawnSync(process.execPath, [binary, "invalid", "--format", "json"], {
    cwd: directory,
    encoding: "utf8",
    timeout: 10_000,
  });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  const output: unknown = JSON.parse(invalid.stderr);
  assert.ok(output && typeof output === "object" && "error" in output);
  const error = output.error;
  assert.ok(error && typeof error === "object" && "code" in error && "exitCode" in error);
  assert.equal(error.code, "INVALID_ARGUMENT");
  assert.equal(error.exitCode, 2);
  const destination = process.argv[2];
  if (destination) {
    mkdirSync(destination, { recursive: true });
    copyFileSync(join(directory, artifact), join(destination, artifact));
  }
  console.log("Packed CLI installs and runs with Node.js.");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
