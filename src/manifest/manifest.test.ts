import { existsSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

let fixture: ReturnType<typeof createCliFixture>;

beforeEach(() => {
  fixture = createCliFixture();
});

afterEach(() => fixture.cleanup());

describe("registry manifest", () => {
  it("rejects a target overlapping the checkout and a source using the bundled skill name", () => {
    const { home, cli, cliError, commit } = fixture;
    const { config, manifest, save, source, sync } = createRegistryFixture(fixture);
    const validate = ["validate", "--config", config, "--repo", source];
    expect(JSON.parse(cli([...validate, "--format", "json"]).stdout).ok).toBe(true);

    manifest.targets.primary.path = "~/checkout/subfolder";
    save();
    cliError(validate, 2, "MANIFEST_INVALID");

    manifest.targets.primary.path = "~/first";
    save();
    write(join(source, "skills/skills-registry/SKILL.md"), skill("skills-registry"));
    commit(source);
    cliError(sync("personal"), 1, "SKILL_AMBIGUOUS");
    expect(existsSync(join(home, "first"))).toBe(false);
  });
});
