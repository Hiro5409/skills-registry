import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

it("takes over a lock left by a sync that died, and refuses one held by a running sync", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails } = fixture;
  const { sync } = createRegistryFixture(fixture);
  const lock = join(home, ".local/state/skills-registry/sync.lock");

  write(lock, `${process.pid}\n`);
  cliFails(sync("personal"), `PID ${process.pid}`);
  expect(existsSync(lock)).toBe(true);
  expect(existsSync(join(home, "first"))).toBe(false);

  write(lock, `${spawnSync("true").pid}\n`);
  cli(sync("personal"));
  expect(readFileSync(join(home, "first/alpha/SKILL.md"), "utf8")).toBe(skill("alpha"));
  expect(existsSync(lock)).toBe(false);
});
