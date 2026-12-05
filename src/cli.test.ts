import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";

const entry = fileURLToPath(new URL("./main.ts", import.meta.url));
let home: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "skills-registry-cli-"));
  env = {
    HOME: home,
    PATH: process.env["PATH"],
    TMPDIR: home,
    GIT_CONFIG_GLOBAL: process.env["GIT_CONFIG_GLOBAL"],
    GIT_CONFIG_NOSYSTEM: process.env["GIT_CONFIG_NOSYSTEM"],
    SKILLS_REGISTRY_OS: "macos",
  };
});

afterEach(() => rmSync(home, { recursive: true, force: true }));

function command(executable: string, args: string[], cwd = home, environment = env) {
  const result = spawnSync(executable, args, {
    cwd,
    env: environment,
    encoding: "utf8",
    timeout: 20_000,
  });
  if (result.error) throw result.error;
  return result;
}

function cli(args: string[], exitCode = 0, overrides: NodeJS.ProcessEnv = {}) {
  const result = command(process.execPath, [entry, ...args], home, { ...env, ...overrides });
  expect(result.status, result.stderr || result.stdout).toBe(exitCode);
  return result;
}

function cliError(args: string[], exitCode: number, code: string, overrides?: NodeJS.ProcessEnv) {
  const { stdout, stderr } = cli([...args, "--format", "json"], exitCode, overrides);
  expect(stdout).toBe("");
  expect(JSON.parse(stderr)).toMatchObject({ error: { code, exitCode } });
}

function git(cwd: string, ...args: string[]) {
  const result = command("git", args, cwd);
  expect(result.status, result.stderr).toBe(0);
}

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function skill(name: string, body = name) {
  return `---\nname: ${name}\ndescription: A sample skill\n---\n${body}\n`;
}

function commit(repo: string) {
  git(repo, "add", ".");
  git(
    repo,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-m",
    "Save skills",
  );
}

function delivery() {
  const source = join(home, "published");
  mkdirSync(source);
  git(source, "init", "-b", "main");
  for (const name of ["alpha", "beta", "gamma"]) {
    write(join(source, "skills", name, "SKILL.md"), skill(name));
  }
  commit(source);

  const config = join(home, "registry.json");
  const manifest = {
    schema_version: 1,
    source: { url: pathToFileURL(source).href, roots: ["skills"], checkout: "~/checkout" },
    targets: { primary: { path: "~/first" }, secondary: { path: "~/second" } },
    sets: {
      common: { skills: ["alpha", "beta"] },
      linux_only: { skills: ["gamma"], os: ["linux"] },
    },
    profiles: {
      personal: {
        targets: {
          primary: { sets: ["common", "linux_only"], skills: ["skills-registry"] },
          secondary: { skills: ["gamma"] },
        },
      },
      work: { targets: { primary: { skills: ["alpha"] } } },
    },
  };
  const save = () => write(config, JSON.stringify(manifest));
  save();

  const sync = (profile: string, ...flags: string[]) => [
    "sync",
    "--config",
    config,
    "--profile",
    profile,
    ...flags,
  ];
  const status = (profile: string) => [
    "status",
    "--config",
    config,
    "--profile",
    profile,
    "--format",
    "json",
  ];
  return { source, config, manifest, save, sync, status };
}

describe("skill delivery", { timeout: 30_000 }, () => {
  it("previews published skills, applies profile changes and reports upstream drift", () => {
    const { config, source, sync, status } = delivery();
    const first = join(home, "first");
    const alpha = join(first, "alpha", "SKILL.md");
    const bundled = join(first, "skills-registry", "SKILL.md");

    cliError(["sync", "--config", config], 2, "PROFILE_ERROR", { MISE_ENV: "personal" });
    const previewArgs = sync("personal", "--dry-run", "--format", "json");
    const preview = cli(previewArgs);
    const plan = JSON.parse(preview.stdout);
    expect(plan.targets).toContainEqual(
      expect.objectContaining({
        name: "primary",
        skills: expect.arrayContaining(["alpha", "beta", "skills-registry"]),
      }),
    );
    expect(plan.plannedActions).toContainEqual(expect.stringContaining("/alpha"));
    const linux = cli(previewArgs, 0, { SKILLS_REGISTRY_OS: "linux" });
    expect(JSON.parse(linux.stdout).targets).toContainEqual(
      expect.objectContaining({ name: "primary", skills: expect.arrayContaining(["gamma"]) }),
    );
    expect(existsSync(first)).toBe(false);
    expect(existsSync(join(home, "second"))).toBe(false);

    cli(sync("personal"));
    expect(readFileSync(alpha, "utf8")).toBe(skill("alpha"));
    expect(readFileSync(bundled, "utf8")).toMatch(/^name: skills-registry$/m);
    expect(existsSync(join(first, "gamma"))).toBe(false);
    expect(readFileSync(join(home, "second/gamma/SKILL.md"), "utf8")).toBe(skill("gamma"));
    expect(existsSync(join(home, "second/skills-registry"))).toBe(false);
    expect(JSON.parse(cli(status("personal")).stdout).ok).toBe(true);

    const updated = skill("alpha", "published update");
    write(join(source, "skills/alpha/SKILL.md"), updated);
    commit(source);
    expect(JSON.parse(cli(status("personal"), 1).stdout).reposCurrent).toBe(false);
    expect(readFileSync(alpha, "utf8")).toBe(skill("alpha"));

    const obsolete = join(first, "beta");
    chmodSync(obsolete, 0o555);
    try {
      cliError(sync("work"), 1, "PRUNE_FAILED");
      expect(readFileSync(join(obsolete, "SKILL.md"), "utf8")).toBe(skill("beta"));
    } finally {
      chmodSync(obsolete, 0o755);
    }

    cli(sync("work"));
    expect(readFileSync(alpha, "utf8")).toBe(updated);
    for (const pruned of ["first/beta", "first/skills-registry", "second/gamma"]) {
      expect(existsSync(join(home, pruned))).toBe(false);
    }
    expect(JSON.parse(cli(status("work")).stdout).ok).toBe(true);
  });

  it("rejects unpublished checkout commits before updating deployed copies", () => {
    const { sync } = delivery();
    cli(sync("work"));
    const checkout = join(home, "checkout");
    write(join(checkout, "skills/alpha/SKILL.md"), skill("alpha", "not published"));
    commit(checkout);

    cliError(sync("work"), 1, "MISE_ERROR");
    expect(readFileSync(join(home, "first/alpha/SKILL.md"), "utf8")).toBe(skill("alpha"));
  });

  it("rejects a source with only a main tag", () => {
    const { source, sync } = delivery();
    git(source, "tag", "main", "refs/heads/main");
    git(source, "switch", "--detach");
    git(source, "update-ref", "-d", "refs/heads/main");

    cliError(sync("work"), 1, "MISE_ERROR");
    expect(existsSync(join(home, "first"))).toBe(false);
  });

  it("treats an identical manual copy as unmanaged until explicitly adopted", () => {
    const { config, sync, status } = delivery();
    cli(sync("work"));
    cli(["add", "beta", "--config", config, "--profile", "work", "--target", "primary"]);
    const beta = join(home, "first/beta/SKILL.md");
    write(beta, skill("beta"));
    expect(JSON.parse(cli(status("work"), 1).stdout).ok).toBe(false);

    const edit = skill("beta", "keep this manual edit");
    write(beta, edit);
    cliError(sync("work"), 1, "COLLISION_ERROR");
    expect(readFileSync(beta, "utf8")).toBe(edit);

    cli(sync("work", "--force"));
    expect(readFileSync(beta, "utf8")).toBe(skill("beta"));
    expect(JSON.parse(cli(status("work")).stdout).ok).toBe(true);
  });

  it("protects local edits from overwrite and prune until forced", () => {
    const { config, sync } = delivery();
    cli(sync("personal"));
    const beta = join(home, "first/beta/SKILL.md");
    const edited = skill("beta", "keep this tracked edit");
    write(beta, edited);
    cliError(sync("personal"), 1, "EDITED_COPY");
    expect(readFileSync(beta, "utf8")).toBe(edited);

    cli(["remove", "beta", "--config", config, "--profile", "personal", "--target", "primary"]);
    cliError(sync("personal"), 1, "EDITED_COPY");
    expect(readFileSync(beta, "utf8")).toBe(edited);

    const localFolder = join(home, "first/beta/my-notes");
    mkdirSync(localFolder);
    cli(sync("personal", "--dry-run", "--force"));
    expect(readFileSync(beta, "utf8")).toBe(edited);
    cli(sync("personal", "--force"));
    expect(existsSync(beta)).toBe(false);
    expect(existsSync(localFolder)).toBe(true);
  });

  it("protects a manual copy at a new destination after interrupted delivery", () => {
    const { manifest, save, sync } = delivery();
    cli(sync("work"));
    manifest.targets.primary.path = "~/moved";
    manifest.sets.common.skills = ["beta"];
    save();

    const second = join(home, "second");
    mkdirSync(second, { mode: 0o555 });
    try {
      cli(sync("personal"), 1);
    } finally {
      chmodSync(second, 0o755);
    }

    const alpha = join(home, "moved/alpha/SKILL.md");
    const manual = skill("alpha", "unmanaged");
    write(alpha, manual);
    manifest.sets.common.skills.push("alpha");
    save();

    const { stdout } = cli(sync("personal", "--dry-run", "--format", "json"), 1);
    expect(JSON.parse(stdout).collisions).toEqual(
      expect.arrayContaining([expect.stringMatching(/\/moved\/alpha$/)]),
    );
    expect(readFileSync(alpha, "utf8")).toBe(manual);
  });

  it("rejects a deployed target replaced with a symlink even with force", () => {
    const { sync } = delivery();
    cli(sync("work"));
    const outside = join(home, "unrelated");
    const alpha = join(outside, "alpha/SKILL.md");
    const manual = skill("alpha", "unrelated");
    write(alpha, manual);
    rmSync(join(home, "first"), { recursive: true });
    symlinkSync(outside, join(home, "first"));

    cliError(sync("work", "--force"), 2, "MANIFEST_INVALID");
    expect(readFileSync(alpha, "utf8")).toBe(manual);
  });
});

describe("registry and authoring", () => {
  it("rejects a target overlapping the checkout and a source using the bundled skill name", () => {
    const { config, manifest, save, source, sync } = delivery();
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

  it("adopts a pinned skill with its provenance and preserves it on invalid input", () => {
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
