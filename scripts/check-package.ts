import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(tmpdir(), "skills-registry-package-"));

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: directory, encoding: "utf8", timeout: 120_000 });
  if (result.error) throw result.error;
  return result;
}

try {
  assert.equal(
    spawnSync("bun", ["pm", "pack", "--ignore-scripts", "--destination", directory], { cwd: root })
      .status,
    0,
  );
  const artifact = readdirSync(directory).find((name) => name.endsWith(".tgz"));
  assert.ok(artifact, "Missing package tarball");
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({
      private: true,
      dependencies: { "@hiro5409/skills-registry": `file:./${artifact}` },
    }),
  );
  assert.equal(run("bun", ["install", "--ignore-scripts", "--production"]).status, 0);

  const binary = join(directory, "node_modules", ".bin", "skills-registry");
  assert.match(run(process.execPath, [binary, "--version"]).stdout, /\b\d+\.\d+\.\d+\b/);
  const invalid = run(process.execPath, [binary, "invalid"]);
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /^INVALID_ARGUMENT: /);
  const packaged = join(directory, "node_modules", "@hiro5409", "skills-registry");
  assert.ok(
    existsSync(join(packaged, "skill", "skills-registry", "SKILL.md")),
    "Missing bundled skill",
  );

  const destination = process.argv[2];
  if (destination) {
    mkdirSync(destination, { recursive: true });
    copyFileSync(join(directory, artifact), join(destination, artifact));
  }
  console.log("Packed CLI installs and runs with Node.js.");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
