import { chmodSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it } from "vite-plus/test";
import { parse } from "yaml";

import { createCliFixture, write } from "../test/cli-fixture.ts";

it("vendors a pinned skill into the working clone with its provenance and keeps the old copy on invalid input", () => {
  const fixture = createCliFixture();
  const { home, cli, cliFails, git } = fixture;
  const repo = join(home, "skills");
  git(home, "init", "-q", repo);
  const upstream = join(home, "upstream/demo");
  const fakeGh = join(home, "bin/gh");
  write(
    fakeGh,
    `#!/bin/sh\nset -eu\n[ "$*" = "skill install owner/repo demo --pin v1 --dir $8" ]\ncp -R "${upstream}" "$8/demo"\n`,
  );
  chmodSync(fakeGh, 0o755);
  const ghEnv = { PATH: `${dirname(fakeGh)}:${process.env["PATH"]}`, SKILLS_REGISTRY_REPO: repo };
  const vendor = ["vendor", "owner/repo", "demo@v1"];
  const frontmatter = "---\nname: demo\ndescription: Demo\nmetadata:\n";
  const body = "A body with  exact spacing.\n";
  write(
    join(upstream, "SKILL.md"),
    `${frontmatter}  github-repo: https://github.com/owner/repo\n  github-ref: v1\n---\n${body}`,
  );
  write(join(upstream, "guide.txt"), "Supporting file\n");

  cliFails(["vendor", "owner/repo", "demo", "--repo", repo], "INVALID_ARGUMENT", ghEnv);
  cli(vendor, ghEnv);
  const installed = join(repo, "skills/external/demo");
  const markdown = readFileSync(join(installed, "SKILL.md"), "utf8");
  const [, metadata, markdownBody] = markdown.split(/^---\n/m);
  expect(parse(metadata ?? "").metadata).toEqual({
    origin: "external-gh-skill",
    upstream: { "github-repo": "https://github.com/owner/repo", "github-ref": "v1" },
  });
  expect(markdownBody).toBe(body);
  expect(readFileSync(join(installed, "guide.txt"), "utf8")).toBe("Supporting file\n");

  write(
    join(upstream, "SKILL.md"),
    `${frontmatter}  github-ref: &ref v1\n  alias-ref: *ref\n---\nChanged\n`,
  );
  cliFails(vendor, "INVALID_ARGUMENT", ghEnv);
  expect(readFileSync(join(installed, "SKILL.md"), "utf8")).toBe(markdown);
});
