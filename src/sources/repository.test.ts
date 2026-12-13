import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

it("leaves ignored files in the published checkout out of targets", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails, commit } = fixture;
  const { source, manifest, save, sync, status } = createRegistryFixture(fixture);
  write(join(source, ".gitignore"), ".venv/\n__pycache__/\n*draft*\n");
  write(join(source, "skills/alpha/scripts/run.py"), "print('alpha')\n");
  commit(source);
  cli(sync("personal"));

  const checkout = join(home, ".local/share/skills-registry/skills/alpha");
  const untracked = [
    ".venv/bin/python",
    "scripts/__pycache__/run.pyc",
    "notes [draft].md",
    "ログ draft.md".normalize("NFD"),
  ];
  for (const file of untracked) write(join(checkout, file), "machine-local\n");

  expect(cli(status("personal"))).toContain("status: OK");
  cli(sync("personal"));
  expect(readFileSync(join(home, "first/alpha/scripts/run.py"), "utf8")).toBe("print('alpha')\n");
  for (const file of untracked) expect(existsSync(join(home, "first/alpha", file))).toBe(false);

  write(join(checkout, "../draft/SKILL.md"), skill("draft"));
  manifest.profiles.personal.targets.second.skills.push("draft");
  save();
  cliFails(sync("personal"), "SKILL_NOT_FOUND");
});
