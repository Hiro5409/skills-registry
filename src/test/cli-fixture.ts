import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { expect } from "vite-plus/test";

const entry = fileURLToPath(new URL("../main.ts", import.meta.url));

export function createCliFixture() {
  const home = mkdtempSync(join(tmpdir(), "skills-registry-cli-"));
  const env: NodeJS.ProcessEnv = {
    HOME: home,
    PATH: process.env["PATH"],
    TMPDIR: home,
    GIT_CONFIG_GLOBAL: process.env["GIT_CONFIG_GLOBAL"],
    GIT_CONFIG_NOSYSTEM: process.env["GIT_CONFIG_NOSYSTEM"],
    SKILLS_REGISTRY_OS: "macos",
  };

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
    const error: unknown = JSON.parse(stderr);
    expect(error).toMatchObject({ error: { code, exitCode } });
  }

  function git(cwd: string, ...args: string[]) {
    const result = command("git", args, cwd);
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

  const cleanup = () => rmSync(home, { recursive: true, force: true });
  return { home, env, cli, cliError, git, commit, cleanup };
}

export function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

export function skill(name: string, body = name) {
  return `---\nname: ${name}\ndescription: A sample skill\n---\n${body}\n`;
}

export function createRegistryFixture({ home, git, commit }: ReturnType<typeof createCliFixture>) {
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
