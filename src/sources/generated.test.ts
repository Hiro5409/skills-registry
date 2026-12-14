import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

function setup() {
  const fixture = createCliFixture();
  const registry = createRegistryFixture(fixture);
  const { manifest, save } = registry;
  const script = join(fixture.home, "my generator.sh");
  manifest.generators.sample = {
    command: ["/bin/sh", "~/my generator.sh", "literal $HOME"],
    output: ".local/sample",
  };
  manifest.generators.unused = { command: ["does-not-exist"], output: "unused" };
  manifest.sets.common.push("generated:sample");
  manifest.profiles.personal.targets.second.skills.push("generated:sample");
  save();
  write(
    script,
    `set -eu
[ "$1" = 'literal $HOME' ]
mkdir -p "$HOME/.local/sample"
echo "$HOME" > .local/sample/origin
cat > .local/sample/SKILL.md <<'END'
${skill("sample")}END
`,
  );
  return { ...fixture, ...registry, script };
}

it("previews, shares one isolated result across targets and detects changed output", () => {
  const { home, cli, cliFails, sync, status, script } = setup();
  const first = join(home, "first/sample");
  expect(cli(sync("personal", "--dry-run"))).toContain("/sample");
  expect(existsSync(first)).toBe(false);
  cli(sync("personal"));
  const origin = readFileSync(join(first, "origin"), "utf8");
  expect(origin).toBe(readFileSync(join(home, "second/sample/origin"), "utf8"));
  expect(existsSync(join(home, ".local/sample"))).toBe(false);
  const stable = readFileSync(script, "utf8").replace('echo "$HOME"', "echo stable");
  write(script, stable);
  cli(sync("personal"));
  expect(cli(status("personal"))).toContain("status: OK");
  write(script, stable.replace("A sample skill", "Different"));
  expect(cliFails(status("personal"), "")).toContain("/sample/SKILL.md");
  expect(readFileSync(join(first, "SKILL.md"), "utf8")).toBe(skill("sample"));
});

it("keeps managed files on generation failure and prunes without executing deselected tools", () => {
  const { home, cli, cliFails, sync, script, manifest, save } = setup();
  cli(sync("personal"));
  manifest.sets.common = ["generated:sample"];
  save();
  const original = readFileSync(script, "utf8");
  for (const bad of [
    "exit 1",
    original.replace("name: sample", "name: other"),
    original + "ln -s / .local/sample/link",
    "ln -s / .local",
  ]) {
    write(script, bad);
    cliFails(sync("personal", "--force"), "EXTERNAL_COMMAND_ERROR");
    expect(readFileSync(join(home, "first/beta/SKILL.md"), "utf8")).toBe(skill("beta"));
  }
  cli(sync("work"));
  expect(existsSync(join(home, "first/sample"))).toBe(false);
});

it("validates unused declarations and rejects missing generators before running any command", () => {
  const { cliFails, sync, manifest, save } = setup();
  for (const output of ["", "/outside", "a/../outside"]) {
    manifest.generators.unused = { command: ["sample"], output };
    save();
    cliFails(sync("work"), "MANIFEST_INVALID");
  }
  manifest.generators.unused = { command: [], output: "out" };
  save();
  cliFails(sync("work"), "MANIFEST_INVALID");
  delete manifest.generators.unused;
  delete manifest.generators.sample;
  save();
  cliFails(sync("work"), "MANIFEST_INVALID");
});

it.each([
  ["echo 'missing tool data'; exit 1", "missing tool data"],
  ["kill -TERM $$", "SIGTERM"],
])("reports generator failures for %s", (command, diagnostic) => {
  const { script, cliFails, sync } = setup();
  write(script, command);
  cliFails(sync("personal"), diagnostic);
});

it("explains why a generator cannot supply the bundled skill", () => {
  const { manifest, save, cliFails, sync } = setup();
  manifest.sets.common.push("generated:skills-registry");
  save();
  cliFails(sync("personal"), "Reserved bundled skill name");
});
