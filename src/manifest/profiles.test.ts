import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill } from "../test/cli-fixture.ts";

it("rejects inherited profile names before sync can prune managed skills", () => {
  const fixture = createCliFixture();
  const { cli, cliFails, home } = fixture;
  const { sync, status } = createRegistryFixture(fixture);
  cli(sync("work"));
  cliFails(sync("constructor"), "PROFILE_ERROR");
  cliFails(status("toString"), "PROFILE_ERROR");
  expect(readFileSync(join(home, "first/alpha/SKILL.md"), "utf8")).toBe(skill("alpha"));
});
