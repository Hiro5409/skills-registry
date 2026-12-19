import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture } from "../test/cli-fixture.ts";

it("records skill assignments and refuses to remove a skill a set provides", () => {
  const fixture = createCliFixture();
  const { cli, cliFails } = fixture;
  const { config, manifest, save } = createRegistryFixture(fixture);
  manifest.profiles.work.targets.first.unmanaged = ["editor"];
  save();
  cli(["add", "gamma", "beta", "--config", config, "--profile", "work", "--target", "first"]);
  const saved = JSON.parse(readFileSync(config, "utf8"));
  expect(saved.profiles.work.targets.first.skills).toEqual(["alpha", "beta", "gamma"]);
  expect(saved.profiles.work.targets.first.unmanaged).toEqual(["editor"]);

  cliFails(
    ["remove", "alpha", "--config", config, "--profile", "personal", "--target", "first"],
    "INVALID_ARGUMENT",
  );
});

it("keeps skill references explicit and rejects conflicting sources without saving", () => {
  const fixture = createCliFixture();
  const { cli, cliFails } = fixture;
  const { config, manifest, save } = createRegistryFixture(fixture);
  manifest.generators.sample = { command: ["sample", "export"], output: "out" };
  save();
  const common = ["--config", config, "--set", "common"];
  cli(["add", "generated:sample", ...common]);
  const saved = readFileSync(config, "utf8");
  expect(JSON.parse(saved).generators).toEqual(manifest.generators);
  expect(JSON.parse(saved).sets.common).toContain("generated:sample");
  cliFails(["add", "generated:unknown", ...common], "MANIFEST_INVALID");
  cliFails(
    ["add", "sample", "--config", config, "--profile", "personal", "--target", "first"],
    "MANIFEST_INVALID",
  );
  expect(readFileSync(config, "utf8")).toBe(saved);
  cli(["remove", "generated:sample", ...common]);
  expect(JSON.parse(readFileSync(config, "utf8")).sets.common).toEqual(["alpha", "beta"]);
});

it("rejects inherited keys without changing the manifest", () => {
  const fixture = createCliFixture();
  const { config } = createRegistryFixture(fixture);
  const original = readFileSync(config, "utf8");
  const add = ["add", "gamma", "--config", config];
  fixture.cliFails([...add, "--profile", "constructor", "--target", "first"], "PROFILE_ERROR");
  fixture.cliFails([...add, "--profile", "work", "--target", "constructor"], "INVALID_ARGUMENT");
  fixture.cliFails([...add, "--set", "constructor"], "INVALID_ARGUMENT");
  expect(readFileSync(config, "utf8")).toBe(original);
});
