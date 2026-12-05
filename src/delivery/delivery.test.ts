import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

let fixture: ReturnType<typeof createCliFixture>;

beforeEach(() => {
  fixture = createCliFixture();
});

afterEach(() => fixture.cleanup());

describe("skill delivery", { timeout: 30_000 }, () => {
  it("delivers a profile's skills from published main and follows changes to it", () => {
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
    cliFails(status("personal"), "");
    cli(sync("work"));
    expect(readFileSync(alpha, "utf8")).toBe(skill("alpha", "published update"));
    for (const removed of ["first/beta", "first/skills-registry", "second/gamma"]) {
      expect(existsSync(join(home, removed))).toBe(false);
    }
    expect(cli(status("work"))).toContain("status: OK");
  });

  it("takes over existing copies of declared skills", () => {
    const { home, cli } = fixture;
    const { sync, status } = createRegistryFixture(fixture);
    write(join(home, "first/alpha/SKILL.md"), skill("alpha"));
    write(join(home, "first/beta/SKILL.md"), skill("beta", "an older delivery"));

    cli(sync("personal"));
    expect(readFileSync(join(home, "first/beta/SKILL.md"), "utf8")).toBe(skill("beta"));
    expect(cli(status("personal"))).toContain("status: OK");
  });

  it("keeps edits to delivered copies until forced", () => {
    const { home, cli, cliFails } = fixture;
    const { config, sync } = createRegistryFixture(fixture);
    cli(sync("personal"));
    const beta = join(home, "first/beta/SKILL.md");
    const edited = skill("beta", "an edit made in place");
    write(beta, edited);

    cliFails(sync("personal"), "EDITED_COPY");
    expect(readFileSync(beta, "utf8")).toBe(edited);

    cli(["remove", "beta", "--config", config, "--set", "common"]);
    cliFails(sync("personal"), "NOT_CLEAN");
    expect(readFileSync(beta, "utf8")).toBe(edited);

    cli(sync("personal", "--force"));
    expect(existsSync(join(home, "first/beta"))).toBe(false);
  });
});
