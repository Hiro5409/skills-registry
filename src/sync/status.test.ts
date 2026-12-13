import { join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture } from "../test/cli-fixture.ts";

it("reports the manifest, source repo and working clone it resolved, even before the first sync", () => {
  const fixture = createCliFixture();
  const { home, cliFails } = fixture;
  const { config, manifest, status } = createRegistryFixture(fixture);
  const clone = join(home, "nowhere");

  const report = cliFails(status("personal"), "", { SKILLS_REGISTRY_REPO: clone });
  expect(report).toContain("profile: personal");
  expect(report).toContain(`manifest: ${config}`);
  expect(report).toContain(`repository: ${manifest.repository.url}`);
  expect(report).toContain(`working clone: ${clone} (missing)`);
  expect(cliFails(status("personal"), "")).toContain(
    "working clone: not set (SKILLS_REGISTRY_REPO)",
  );
});
