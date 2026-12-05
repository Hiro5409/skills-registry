import { chmodSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";

import { createCliFixture, write } from "../test/cli-fixture.ts";

let fixture: ReturnType<typeof createCliFixture>;

beforeEach(() => {
  fixture = createCliFixture();
});

afterEach(() => fixture.cleanup());

describe("skill authoring", { timeout: 30_000 }, () => {
  it("vendors a pinned skill into the working clone with its provenance and keeps the old copy on invalid input", () => {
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

  it("audits invocation policies and reports unpublished edits", () => {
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
  });
});
