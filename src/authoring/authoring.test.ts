import { chmodSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";

import { createCliFixture, skill, write } from "../test/cli-fixture.ts";

let fixture: ReturnType<typeof createCliFixture>;

beforeEach(() => {
  fixture = createCliFixture();
});

afterEach(() => fixture.cleanup());

describe("skill authoring", () => {
  it("adopts a pinned skill with its provenance and preserves it on invalid input", () => {
    const { home, env, cli, cliError } = fixture;
    const repo = join(home, "local-skills");
    mkdirSync(repo);
    const upstream = join(home, "upstream/demo");
    const source = join(upstream, "SKILL.md");
    const fakeGh = join(home, "bin/gh");
    write(
      fakeGh,
      [
        "#!/bin/sh",
        "set -eu",
        '[ "$1 $2 $3 $4" = "skill install owner/repo demo" ]',
        "shift 4",
        'while [ "$#" -gt 0 ]; do',
        '  case "$1" in',
        "    --dir) dir=$2 ;;",
        "    --pin) ref=$2 ;;",
        "    *) exit 1 ;;",
        "  esac",
        "  shift 2",
        "done",
        '[ "$ref" = "v1" ]',
        'cp -R "$UPSTREAM_SKILL" "$dir/demo"',
      ].join("\n"),
    );
    chmodSync(fakeGh, 0o755);
    const upstreamEnv = { PATH: `${dirname(fakeGh)}:${env["PATH"]}`, UPSTREAM_SKILL: upstream };
    const intake = ["intake", "owner/repo", "demo@v1", "--repo", repo];
    const body = "A body with  exact spacing.\n";
    const frontmatter = "---\nname: demo\ndescription: Demo\nmetadata:\n";
    write(
      source,
      `${frontmatter}  github-repo: https://github.com/owner/repo\n  github-ref: v1\n---\n${body}`,
    );
    write(join(upstream, "guide.txt"), "Supporting file\n");

    cliError(["intake", "owner/repo", "demo", "--repo", repo], 2, "INVALID_ARGUMENT", upstreamEnv);
    cliError([...intake, "--dest", "../outside"], 1, "IO_ERROR", upstreamEnv);
    expect(existsSync(join(home, "outside"))).toBe(false);
    cli(intake, 0, upstreamEnv);
    const installed = join(repo, "skills/external/demo");
    const markdown = readFileSync(join(installed, "SKILL.md"), "utf8");
    const [, metadata, markdownBody] = markdown.split(/^---\n/m);
    expect(parse(metadata ?? "").metadata).toEqual({
      origin: "external-gh-skill",
      upstream: { "github-repo": "https://github.com/owner/repo", "github-ref": "v1" },
    });
    expect(markdownBody).toBe(body);
    expect(readFileSync(join(installed, "guide.txt"), "utf8")).toBe("Supporting file\n");

    write(source, `${frontmatter}  github-ref: &ref v1\n  alias-ref: *ref\n---\nChanged body\n`);
    cliError(intake, 2, "INVALID_ARGUMENT", upstreamEnv);
    expect(readFileSync(join(installed, "SKILL.md"), "utf8")).toBe(markdown);
  });

  it("reports a skill whose invocation policies disagree", () => {
    const { home, cli } = fixture;
    const dir = join(home, "example");
    write(
      join(dir, "SKILL.md"),
      "---\nname: example\ndescription: Example\ndisable-model-invocation: true\n---\n",
    );
    const policy = join(dir, "agents/openai.yaml");
    write(policy, "policy:\n  allow_implicit_invocation: false\n");
    const audit = ["audit", dir, "--format", "json"];
    expect(JSON.parse(cli(audit).stdout).findings).toEqual([]);

    write(policy, "policy:\n  allow_implicit_invocation: true\n");
    const { stdout } = cli(audit, 1);
    expect(JSON.parse(stdout).findings).toContainEqual(expect.stringContaining("SKILL.md"));
  });

  it("reports edits in a previously clean skills worktree without network access", () => {
    const { home, cli, git, commit } = fixture;
    git(home, "init", "-b", "main");
    const file = "skills/custom/demo/SKILL.md";
    write(join(home, file), skill("demo"));
    commit(home);

    const pending = ["pending", "--repo", home, "--no-network", "--format", "json"];
    expect(JSON.parse(cli(pending).stdout).hasPending).toBe(false);
    write(join(home, file), skill("demo", "unpublished edit"));
    const { stdout } = cli(pending, 1);
    expect(JSON.parse(stdout).unpublished).toContainEqual(expect.stringContaining(file));
  });
});
