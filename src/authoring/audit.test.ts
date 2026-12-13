import { chmodSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it } from "vite-plus/test";

import { createCliFixture, write } from "../test/cli-fixture.ts";

it("audits invocation policies and reports unpublished edits", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails, git, commit } = fixture;
  git(home, "init", "-q", "-b", "main");
  write(join(home, ".gitignore"), "bin/\n");
  const dir = join(home, "skills/custom/example");
  write(
    join(dir, "SKILL.md"),
    "---\nname: example\ndescription: Example\ndisable-model-invocation: true\n---\n",
  );
  write(join(dir, "agents/openai.yaml"), "policy:\n  allow_implicit_invocation: false\n");
  commit(home);
  const publishOk = join(home, "bin/gh");
  write(publishOk, "#!/bin/sh\nexit 0\n");
  chmodSync(publishOk, 0o755);
  const ghEnv = { PATH: `${dirname(publishOk)}:${process.env["PATH"]}` };
  expect(cli(["audit", "--repo", home], ghEnv)).toContain("audit: OK");
  expect(cli(["pending", "--repo", home, "--no-network"])).toBe("");

  write(join(dir, "agents/openai.yaml"), "policy:\n  allow_implicit_invocation: true\n");
  expect(cliFails(["audit", "--repo", home], "", ghEnv)).toContain("disable-model-invocation");
  expect(cliFails(["pending", "--repo", home, "--no-network"], "")).toContain("openai.yaml");

  write(join(dir, "SKILL.md"), '---\nname: example\ndescription: "  "\n---\n');
  expect(cliFails(["audit", "--repo", home], "", ghEnv)).toContain("description");
});
