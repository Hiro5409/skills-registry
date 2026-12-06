import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

let fixture: ReturnType<typeof createCliFixture>;

beforeEach(() => {
  fixture = createCliFixture();
});

afterEach(() => fixture.cleanup());

describe("skill sync", { timeout: 30_000 }, () => {
  it("syncs a profile's skills from published main and follows changes to it", () => {
    const { home, cli, cliFails, commit } = fixture;
    const { config, source, sync, status } = createRegistryFixture(fixture);
    const alpha = join(home, "first/alpha/SKILL.md");

    cliFails(["sync", "--config", config], "PROFILE_ERROR");
    expect(cli(sync("personal", "--dry-run"))).toContain("/alpha");
    expect(existsSync(join(home, "first"))).toBe(false);

    cli(sync("personal"));
    expect(readFileSync(alpha, "utf8")).toBe(skill("alpha"));
    expect(readFileSync(join(home, "first/skills-registry/SKILL.md"), "utf8")).toMatch(
      /^name: skills-registry$/m,
    );
    expect(readFileSync(join(home, "second/gamma/SKILL.md"), "utf8")).toBe(skill("gamma"));
    expect(cli(status("personal"))).toContain("status: OK");

    write(join(source, "skills/alpha/SKILL.md"), skill("alpha", "published update"));
    commit(source);
    cliFails(status("personal"), "");
    cli(sync("work"));
    expect(readFileSync(alpha, "utf8")).toBe(skill("alpha", "published update"));
    for (const removed of ["first/beta", "first/skills-registry", "second/gamma"]) {
      expect(existsSync(join(home, removed))).toBe(false);
    }
    expect(cli(status("work"))).toContain("status: OK");
  });

  it("reports the manifest, source repo and working clone it resolved, even before the first sync", () => {
    const { home, cliFails } = fixture;
    const { config, manifest, status } = createRegistryFixture(fixture);
    const clone = join(home, "nowhere");

    const report = cliFails(status("personal"), "", { SKILLS_REGISTRY_REPO: clone });
    expect(report).toContain("profile: personal");
    expect(report).toContain(`manifest: ${config}`);
    expect(report).toContain(`source: ${manifest.source.url}`);
    expect(report).toContain(`working clone: ${clone} (missing)`);
    expect(cliFails(status("personal"), "")).toContain(
      "working clone: not set (SKILLS_REGISTRY_REPO)",
    );
  });

  it("leaves ignored files in the published checkout out of targets", () => {
    const { home, cli, cliFails, commit } = fixture;
    const { source, manifest, save, sync, status } = createRegistryFixture(fixture);
    write(join(source, ".gitignore"), ".venv/\n__pycache__/\n*draft*\n");
    write(join(source, "skills/alpha/scripts/run.py"), "print('alpha')\n");
    commit(source);
    cli(sync("personal"));

    const checkout = join(home, ".local/share/skills-registry/skills/alpha");
    const untracked = [
      ".venv/bin/python",
      "scripts/__pycache__/run.pyc",
      "notes [draft].md",
      "ログ draft.md".normalize("NFD"),
    ];
    for (const file of untracked) write(join(checkout, file), "machine-local\n");

    expect(cli(status("personal"))).toContain("status: OK");
    cli(sync("personal"));
    expect(readFileSync(join(home, "first/alpha/scripts/run.py"), "utf8")).toBe("print('alpha')\n");
    for (const file of untracked) expect(existsSync(join(home, "first/alpha", file))).toBe(false);

    write(join(checkout, "../draft/SKILL.md"), skill("draft"));
    manifest.profiles.personal.targets.second.skills.push("draft");
    save();
    cliFails(sync("personal"), "SKILL_NOT_FOUND");
  });

  it("takes over existing copies of declared skills", () => {
    const { home, cli } = fixture;
    const { sync, status } = createRegistryFixture(fixture);
    write(join(home, "first/alpha/SKILL.md"), skill("alpha"));
    write(join(home, "first/beta/SKILL.md"), skill("beta", "an older version"));

    cli(sync("personal"));
    expect(readFileSync(join(home, "first/beta/SKILL.md"), "utf8")).toBe(skill("beta"));
    expect(cli(status("personal"))).toContain("status: OK");
  });

  it("keeps local edits to managed skills until forced", () => {
    const { home, cli, cliFails } = fixture;
    const { config, sync } = createRegistryFixture(fixture);
    cli(sync("personal"));
    const beta = join(home, "first/beta/SKILL.md");
    const edited = skill("beta", "an edit made in place");
    write(beta, edited);

    cliFails(sync("personal"), "LOCAL_EDIT");
    expect(readFileSync(beta, "utf8")).toBe(edited);

    cli(["remove", "beta", "--config", config, "--set", "common"]);
    cliFails(sync("personal"), "NOT_CLEAN");
    expect(readFileSync(beta, "utf8")).toBe(edited);

    cli(sync("personal", "--force"));
    expect(existsSync(join(home, "first/beta"))).toBe(false);
  });

  it("takes over a lock left by a sync that died, and refuses one held by a running sync", () => {
    const { home, cli, cliFails } = fixture;
    const { sync } = createRegistryFixture(fixture);
    const lock = join(home, ".local/state/skills-registry/sync.lock");

    write(lock, `${process.pid}\n`);
    cliFails(sync("personal"), `PID ${process.pid}`);
    expect(existsSync(lock)).toBe(true);
    expect(existsSync(join(home, "first"))).toBe(false);

    write(lock, `${spawnSync("true").pid}\n`);
    cli(sync("personal"));
    expect(readFileSync(join(home, "first/alpha/SKILL.md"), "utf8")).toBe(skill("alpha"));
    expect(existsSync(lock)).toBe(false);
  });
});
