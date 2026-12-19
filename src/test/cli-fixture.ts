import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { expect, onTestFinished } from "vite-plus/test";

export function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

export function skill(name: string, body = name) {
  return `---\nname: ${name}\ndescription: A sample skill\n---\n${body}\n`;
}

function testBinary(): string {
  const binary = process.env.SKILLS_REGISTRY_TEST_BINARY;
  if (!binary) throw new Error("The test binary is missing; run the tests through vp test.");
  return binary;
}

export function createCliFixture() {
  const binary = testBinary();
  const home = mkdtempSync(join(tmpdir(), "skills-registry-cli-"));
  onTestFinished(() => rmSync(home, { recursive: true, force: true }));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, TMPDIR: home };
  for (const key of Object.keys(env)) {
    if (
      key.startsWith("MISE_") ||
      key.startsWith("XDG_") ||
      key === "SKILLS_REGISTRY_PROFILE" ||
      key === "SKILLS_REGISTRY_REPO"
    )
      delete env[key];
  }

  function run(executable: string, args: string[], cwd: string, extraEnv: NodeJS.ProcessEnv = {}) {
    const result = spawnSync(executable, args, {
      cwd,
      env: { ...env, ...extraEnv },
      encoding: "utf8",
      timeout: 20_000,
    });
    if (result.error) throw result.error;
    return result;
  }

  function cli(args: string[], extraEnv?: NodeJS.ProcessEnv) {
    const result = run(binary, args, home, extraEnv);
    expect(result.status, result.stderr || result.stdout).toBe(0);
    return result.stdout;
  }

  function cliFails(args: string[], code: string, extraEnv?: NodeJS.ProcessEnv) {
    const result = run(binary, args, home, extraEnv);
    expect(result.status, result.stdout).not.toBe(0);
    expect(result.stderr).toContain(code);
    return result.stdout;
  }

  function git(cwd: string, ...args: string[]) {
    const result = run("git", args, cwd);
    expect(result.status, result.stderr).toBe(0);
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

  return {
    home,
    cli,
    cliFails,
    git,
    commit,
  };
}

export function createRegistryFixture({ home, git, commit }: ReturnType<typeof createCliFixture>) {
  const source = join(home, "published");
  mkdirSync(source);
  git(source, "init", "-b", "main");
  for (const name of ["alpha", "beta", "gamma"])
    write(join(source, "skills", name, "SKILL.md"), skill(name));
  commit(source);

  const config = join(home, "registry.json");
  const manifest = {
    repository: { url: pathToFileURL(source).href, roots: ["skills"] },
    targets: { first: { path: "~/first" }, second: { path: "~/second" } },
    generators: {} as Record<string, { command: string[]; output: string }>,
    sets: { common: ["alpha", "beta"] },
    profiles: {
      personal: {
        targets: {
          first: { sets: ["common"], skills: ["skills-registry"], unmanaged: [] as string[] },
          second: { skills: ["gamma"] },
        },
      },
      work: { targets: { first: { skills: ["alpha"], unmanaged: [] as string[] } } },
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
  const status = (profile: string) => ["status", "--config", config, "--profile", profile];
  return { source, config, manifest, save, sync, status };
}
