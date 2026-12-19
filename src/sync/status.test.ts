import { chmodSync, existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

it("reports the manifest, source repo and working clone it resolved, even before the first sync", () => {
  const fixture = createCliFixture();
  const { home, cliFails } = fixture;
  const { config, manifest, status } = createRegistryFixture(fixture);
  const clone = join(home, "nowhere");

  const report = cliFails(status("personal"), "", { SKILLS_REGISTRY_REPO: clone });
  expect(report).toContain("status: UNKNOWN");
  expect(report).toContain("Published checkout");
  expect(report).toContain("profile: personal");
  expect(report).toContain(`manifest: ${config}`);
  expect(report).toContain(`source repo: ${manifest.repository.url}`);
  expect(report).toContain(`working clone: ${clone} (missing)`);
  expect(cliFails(status("personal"), "")).toContain(
    "working clone: not set (SKILLS_REGISTRY_REPO)",
  );
});

it("warns about unmanaged skills and links in each target without failing or changing them", () => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { sync, status } = createRegistryFixture(fixture);
  const manual = join(home, "first/gamma/SKILL.md");
  const linked = join(home, "second/local");
  write(manual, skill("gamma", "installed by hand"));
  write(join(home, "first/notes/README.md"), "notes");
  write(join(home, "local/SKILL.md"), skill("local"));
  cli(sync("personal"));
  write(join(home, "first/README.md"), "notes");
  symlinkSync("broken", join(home, "first/broken"));
  symlinkSync(join(home, "local"), linked);

  const report = cli(status("personal"));
  expect(report).toContain("status: OK");
  expect(report.split("\n").filter((line) => line.startsWith("warning:"))).toEqual([
    "warning: unmanaged skill ~/first/gamma (target: first)",
    "warning: unmanaged skill ~/second/local (target: second)",
  ]);
  expect(readFileSync(manual, "utf8")).toBe(skill("gamma", "installed by hand"));
  expect(readFileSync(join(linked, "SKILL.md"), "utf8")).toBe(skill("local"));
});

it("silences only the named unmanaged skill in the selected profile and target", () => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { manifest, save, sync, status } = createRegistryFixture(fixture);
  manifest.profiles.personal.targets.first.unmanaged = ["editor"];
  save();
  const installed = join(home, "first/editor/SKILL.md");
  write(installed, skill("editor", "installed by the app"));
  write(join(home, "first/editor-tools/SKILL.md"), skill("editor-tools"));
  write(join(home, "second/editor/SKILL.md"), skill("editor"));

  cli(sync("personal"));
  const report = cli(status("personal"));
  expect(report.split("\n").filter((line) => line.startsWith("warning:"))).toEqual([
    "warning: unmanaged skill ~/first/editor-tools (target: first)",
    "warning: unmanaged skill ~/second/editor (target: second)",
  ]);
  cli(sync("work"));
  expect(cli(status("work"))).toContain("warning: unmanaged skill ~/first/editor (target: first)");
  expect(readFileSync(installed, "utf8")).toBe(skill("editor", "installed by the app"));
});

it("still warns through another target that shares the same folder", () => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { manifest, save, sync, status } = createRegistryFixture(fixture);
  manifest.profiles.personal.targets.first.unmanaged = ["editor"];
  save();
  write(join(home, "first/editor/SKILL.md"), skill("editor"));
  symlinkSync("first", join(home, "second"));
  cli(sync("personal"));

  const report = cli(status("personal"));
  expect(report).toContain("warning: unmanaged skill ~/second/editor");
  expect(report).not.toContain("warning: unmanaged skill ~/first/editor");
});

it.each(["first", "alias"])("recognizes skills pending removal through ~/%s", (target) => {
  const fixture = createCliFixture();
  const { home, cli, cliFails } = fixture;
  const { manifest, save, sync, status } = createRegistryFixture(fixture);
  cli(sync("personal"));
  if (target === "alias") symlinkSync("first", join(home, "alias"));
  manifest.targets.first.path = `~/${target}`;
  manifest.sets.common = ["alpha"];
  save();
  write(join(home, "first/local/SKILL.md"), skill("local"));

  const report = cliFails(status("personal"), "");
  expect(report).toContain("status: OUT OF SYNC");
  expect(report).toContain("/beta/SKILL.md (pending removal)");
  expect(report).toContain(`warning: unmanaged skill ~/${target}/local`);
  expect(report).not.toContain(`warning: unmanaged skill ~/${target}/beta`);
});

it("respects filesystem case sensitivity and reports separate links to managed skills", () => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { sync, status } = createRegistryFixture(fixture);
  write(join(home, "first/Alpha/SKILL.md"), skill("alpha"));
  const sameFolder = existsSync(join(home, "first/alpha"));
  cli(sync("work"));
  symlinkSync("alpha", join(home, "first/shortcut"));

  const report = cli(status("work"));
  expect(report.includes("warning: unmanaged skill ~/first/Alpha")).toBe(!sameFolder);
  expect(report).toContain("warning: unmanaged skill ~/first/shortcut");
});

it("warns about inaccessible entries and continues checking the target", (context) => {
  const fixture = createCliFixture();
  const { home, cli } = fixture;
  const { manifest, save, sync, status } = createRegistryFixture(fixture);
  manifest.profiles.work.targets.first.unmanaged = ["locked"];
  save();
  cli(sync("work"));
  const locked = join(home, "first/locked");
  write(join(locked, "SKILL.md"), skill("locked"));
  write(join(home, "first/manual/SKILL.md"), skill("manual"));
  chmodSync(locked, 0);
  try {
    context.skip(existsSync(join(locked, "SKILL.md")), "The current user bypasses permissions");
    const report = cli(status("work"));
    expect(report).toContain("warning: could not inspect ~/first/locked");
    expect(report).toContain("warning: unmanaged skill ~/first/manual");
  } finally {
    chmodSync(locked, 0o700);
  }
});
