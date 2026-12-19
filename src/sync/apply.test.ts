import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

it("syncs a profile's skills from published main and follows changes to it", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails, commit } = fixture;
  const { config, source, sync, status } = createRegistryFixture(fixture);
  const alpha = join(home, "first/alpha/SKILL.md");

  cliFails(["sync", "--config", config], "PROFILE_ERROR");
  expect(cli(sync("personal", "--dry-run"))).toContain("/alpha");
  expect(existsSync(join(home, "first"))).toBe(false);

  cli(sync("personal"));
  expect(readFileSync(alpha, "utf8")).toBe(skill("alpha"));
  expect(readFileSync(join(home, "first/skills-registry/SKILL.md"), "utf8")).toMatch(
    /^name: skills-registry$/m,
  );
  expect(readFileSync(join(home, "second/gamma/SKILL.md"), "utf8")).toBe(skill("gamma"));
  expect(cli(status("personal"))).toContain("status: OK");

  write(join(source, "skills/alpha/SKILL.md"), skill("alpha", "published update"));
  commit(source);
  expect(cliFails(status("personal"), "")).toContain("status: UNKNOWN");
  cli(sync("work"));
  expect(readFileSync(alpha, "utf8")).toBe(skill("alpha", "published update"));
  for (const removed of ["first/beta", "first/skills-registry", "second/gamma"]) {
    expect(existsSync(join(home, removed))).toBe(false);
  }
  expect(cli(status("work"))).toContain("status: OK");
});

it("takes over existing copies of declared skills", () => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { sync, status } = createRegistryFixture(fixture);
  write(join(home, "first/alpha/SKILL.md"), skill("alpha"));
  write(join(home, "first/beta/SKILL.md"), skill("beta", "an older version"));

  cli(sync("personal"));
  expect(readFileSync(join(home, "first/beta/SKILL.md"), "utf8")).toBe(skill("beta"));
  expect(cli(status("personal"))).toContain("status: OK");
});

it("removes a previously synced copy before leaving the replacement to its installer", () => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { manifest, save, sync, status } = createRegistryFixture(fixture);
  const file = join(home, "first/beta/SKILL.md");
  cli(sync("personal"));

  manifest.sets.common = ["alpha"];
  manifest.profiles.personal.targets.first.unmanaged = ["beta"];
  save();
  expect(cli(sync("personal", "--dry-run"))).toContain("first/beta/SKILL.md");
  expect(existsSync(file)).toBe(true);
  cli(sync("personal"));
  expect(existsSync(file)).toBe(false);

  write(file, skill("beta", "installed by the app"));
  cli(sync("personal"));
  expect(readFileSync(file, "utf8")).toBe(skill("beta", "installed by the app"));
  expect(cli(status("personal"))).not.toContain("warning: unmanaged skill ~/first/beta");
});

it("keeps local edits to managed skills until forced", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails } = fixture;
  const { config, sync, status } = createRegistryFixture(fixture);
  cli(sync("personal"));
  const beta = join(home, "first/beta/SKILL.md");
  const edited = skill("beta", "an edit made in place");
  write(beta, edited);

  expect(cliFails(status("personal"), "")).toContain("status: OUT OF SYNC");
  cliFails(sync("personal"), "LOCAL_EDIT");
  expect(readFileSync(beta, "utf8")).toBe(edited);

  cli(["remove", "beta", "--config", config, "--set", "common"]);
  expect(cliFails(status("personal"), "")).toContain("/beta/SKILL.md (local edit blocks removal)");
  cliFails(sync("personal"), "NOT_CLEAN");
  expect(readFileSync(beta, "utf8")).toBe(edited);

  cli(sync("personal", "--force"));
  expect(existsSync(join(home, "first/beta"))).toBe(false);
});
