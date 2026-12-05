import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";
import { loadManifest } from "./manifest.ts";

let fixture: ReturnType<typeof createCliFixture>;

beforeEach(() => {
  fixture = createCliFixture();
});

afterEach(() => fixture.cleanup());

describe("registry manifest", { timeout: 30_000 }, () => {
  it("accepts the README's example manifest", () => {
    expect(
      loadManifest(join(import.meta.dirname, "../../examples/registry.json")).profiles,
    ).toHaveProperty("personal");
  });

  it("records skill assignments and refuses to remove a skill a set provides", () => {
    const { cli, cliFails } = fixture;
    const { config } = createRegistryFixture(fixture);
    cli(["add", "gamma", "beta", "--config", config, "--profile", "work", "--target", "first"]);
    const saved = JSON.parse(readFileSync(config, "utf8"));
    expect(saved.profiles.work.targets.first.skills).toEqual(["alpha", "beta", "gamma"]);

    cliFails(
      ["remove", "alpha", "--config", config, "--profile", "personal", "--target", "first"],
      "INVALID_ARGUMENT",
    );
  });

  it("refuses targets inside the checkout and a source shipping the bundled skill", () => {
    const { home, cliFails, commit } = fixture;
    const { manifest, save, source, sync } = createRegistryFixture(fixture);
    manifest.targets.first.path = "~/.local/share/skills-registry/skills";
    save();
    cliFails(sync("personal"), "MANIFEST_INVALID");

    manifest.targets.first.path = "~/first";
    save();
    write(join(source, "skills/skills-registry/SKILL.md"), skill("skills-registry"));
    commit(source);
    cliFails(sync("personal"), "MANIFEST_INVALID");
    expect(existsSync(join(home, "first"))).toBe(false);
  });
});
