import { chmodSync, existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

it("distributes Rex and Todoist independently and keeps installer side effects out of HOME", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails } = fixture;
  const { manifest, sync, save } = createRegistryFixture(fixture);
  manifest.sets.common.push("generated:todoist", "generated:rex");
  manifest.profiles.personal.targets.second.skills.push("generated:rex");
  save();

  const tools = join(home, "tools");
  write(join(home, ".config/mise/config.toml"), `[tools]\nnode = "path:${tools}"\n`);
  const td = join(tools, "bin/td");
  const rex = join(home, ".local/bin/rex");
  function installer(bin: string, name: string) {
    write(
      bin,
      `#!/bin/sh
set -eu
mkdir -p "$HOME/.agents/skills/${name}"
echo hook > "$HOME/side-effect"
cat > "$HOME/.agents/skills/${name}/SKILL.md" <<'END'
${skill(name, "from " + name)}END
`,
    );
    chmodSync(bin, 0o755);
  }
  installer(td, "todoist-cli");
  installer(rex, "rex");
  symlinkSync(process.execPath, join(tools, "bin/node"));
  cli(sync("personal"));
  expect(readFileSync(join(home, "first/todoist/SKILL.md"), "utf8")).toBe(
    skill("todoist", "from todoist-cli"),
  );
  for (const folder of ["first", "second"]) {
    expect(readFileSync(join(home, folder, "rex/SKILL.md"), "utf8")).toBe(skill("rex", "from rex"));
  }
  expect(existsSync(join(home, "side-effect"))).toBe(false);
  expect(existsSync(join(home, "first/todoist-cli"))).toBe(false);
  installer(td, "unrelated");
  manifest.sets.common = ["generated:todoist"];
  save();
  cliFails(sync("personal"), "EXTERNAL_COMMAND_ERROR");
  expect(existsSync(join(home, "first/rex/SKILL.md"))).toBe(true);
});

it("distributes the packaged Google Workspace skill only to the selected target", () => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { manifest, sync, save } = createRegistryFixture(fixture);
  manifest.profiles.personal.targets.second.skills.push("generated:gwscli");
  save();

  const bin = join(home, ".local/bin/gwscli");
  write(
    bin,
    `#!/bin/sh
set -eu
[ "$1 $2 $3" = "skills install --dir" ]
mkdir -p "$4/gwscli"
cat > "$4/gwscli/SKILL.md" <<'END'
${skill("gwscli", "Google Workspace CLI")}END
`,
  );
  chmodSync(bin, 0o755);
  cli(sync("personal"));
  expect(readFileSync(join(home, "second/gwscli/SKILL.md"), "utf8")).toBe(
    skill("gwscli", "Google Workspace CLI"),
  );
  expect(existsSync(join(home, "first/gwscli"))).toBe(false);
});
