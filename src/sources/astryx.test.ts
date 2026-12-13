import { chmodSync, existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

// Use mise's path backend for a local executable whose output and failures we control.
function installAstryx(home: string, content: string) {
  const tools = join(home, "tools");
  const cli = join(tools, "bin/astryx");
  write(join(home, ".config/mise/config.toml"), `[tools]\nnode = "path:${tools}"\n`);

  const api = join(tools, "api.mjs");
  write(
    join(tools, "package.json"),
    JSON.stringify({
      name: "@astryxdesign/cli",
      exports: { "./api": "./api.mjs" },
    }),
  );
  write(cli, "#!/bin/sh\nexit 1\n");
  chmodSync(cli, 0o755);
  write(
    api,
    `import { mkdirSync, writeFileSync } from "node:fs";
    import { join } from "node:path";
    export function init({to, once}) {
      if (!once) throw new Error("Expected a one-off copy");
      const dir = join(to, "astryx");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "SKILL.md"), ${JSON.stringify(content)});
      const user = join(process.env.HOME, ".agents/skills/astryx");
      mkdirSync(user, { recursive: true });
      writeFileSync(join(user, "SKILL.md"), "automatic");
    }`,
  );
  const node = join(tools, "bin/node");
  if (!existsSync(node)) symlinkSync(process.execPath, node);
}

it("previews, applies and checks the global skill without changing Astryx's own home files", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails } = fixture;
  const { manifest, sync, status, save } = createRegistryFixture(fixture);
  manifest.sets.common.push("generated:astryx");
  manifest.profiles.personal.targets.second.skills.push("generated:astryx");
  save();
  const first = join(home, "first/astryx/SKILL.md");
  const second = join(home, "second/astryx/SKILL.md");
  const unmanaged = join(home, ".agents/skills/astryx/SKILL.md");
  write(unmanaged, "mine");
  installAstryx(home, skill("astryx", "v1"));
  expect(cli(sync("personal", "--dry-run"))).toContain("/astryx");
  expect(existsSync(first)).toBe(false);
  cli(sync("personal"));
  expect(readFileSync(first, "utf8")).toBe(skill("astryx", "v1"));
  expect(readFileSync(second, "utf8")).toBe(skill("astryx", "v1"));
  expect(cli(status("personal"))).toContain("status: OK");

  installAstryx(home, skill("astryx", "v2"));
  expect(cliFails(status("personal"), "")).toContain("astryx");
  expect(readFileSync(first, "utf8")).toBe(skill("astryx", "v1"));
  cli(sync("personal"));
  expect(readFileSync(first, "utf8")).toBe(skill("astryx", "v2"));
  expect(readFileSync(unmanaged, "utf8")).toBe("mine");
});

it("stops before pruning on failed or invalid generation, and prunes without Astryx when deselected", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails } = fixture;
  const { manifest, sync, save } = createRegistryFixture(fixture);
  manifest.sets.common.push("generated:astryx");
  save();
  installAstryx(home, skill("astryx"));
  cli(sync("personal"));
  const first = join(home, "first/astryx/SKILL.md");
  manifest.sets.common = ["generated:astryx"];
  save();
  installAstryx(home, skill("astryx-project"));
  cliFails(sync("personal", "--force"), "EXTERNAL_COMMAND_ERROR");
  write(join(home, "tools/api.mjs"), 'throw new Error("generation failed");\n');
  cliFails(sync("personal"), "EXTERNAL_COMMAND_ERROR");
  expect(readFileSync(first, "utf8")).toBe(skill("astryx"));
  expect(readFileSync(join(home, "first/beta/SKILL.md"), "utf8")).toBe(skill("beta"));
  cli(sync("work"));
  expect(existsSync(first)).toBe(false);
});
