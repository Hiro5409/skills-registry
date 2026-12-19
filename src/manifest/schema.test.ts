import { existsSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";
import { loadManifest } from "./schema.ts";

it("accepts the README's example manifest", () => {
  expect(
    loadManifest(join(import.meta.dirname, "../../examples/registry.json")).profiles.has(
      "personal",
    ),
  ).toBe(true);
});

it("refuses targets inside the checkout and a source shipping the bundled skill", () => {
  const fixture = createCliFixture();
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

it("accepts only skill names for unmanaged warning exceptions", () => {
  const fixture = createCliFixture();
  const { manifest, save, status } = createRegistryFixture(fixture);
  for (const name of ["*", "editor-*", "../editor", "generated:editor"]) {
    manifest.profiles.personal.targets.first.unmanaged = [name];
    save();
    fixture.cliFails(status("personal"), "MANIFEST_INVALID");
  }
});

it("rejects unmanaged names selected through sets before writing any target", () => {
  const fixture = createCliFixture();
  const { manifest, save, sync } = createRegistryFixture(fixture);
  manifest.profiles.personal.targets.first.unmanaged = ["alpha"];
  save();
  fixture.cliFails(sync("personal"), "MANIFEST_INVALID");
  expect(existsSync(join(fixture.home, "first"))).toBe(false);
});

it("rejects a generator and an unmanaged skill assigned to the same folder", () => {
  const fixture = createCliFixture();
  const { manifest, save, status } = createRegistryFixture(fixture);
  manifest.targets.second.path = "~/first/";
  manifest.generators.sample = { command: ["sample"], output: "out" };
  manifest.profiles.personal.targets.second.skills.push("generated:sample");
  manifest.profiles.personal.targets.first.unmanaged = ["sample"];
  save();
  fixture.cliFails(status("personal"), "MANIFEST_INVALID");
});

it("rejects competing sources when two target names point to the same folder", () => {
  const fixture = createCliFixture();
  const { manifest, save, status } = createRegistryFixture(fixture);
  manifest.generators.sample = { command: ["sample"], output: "out" };
  manifest.targets.second.path = "~/first/";
  manifest.sets.common.push("generated:sample");
  manifest.profiles.personal.targets.second.skills.push("sample");
  save();
  fixture.cliFails(status("personal"), "MANIFEST_INVALID");
});
