import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { createCliFixture, createRegistryFixture, skill, write } from "../test/cli-fixture.ts";

let fixture: ReturnType<typeof createCliFixture>;

beforeEach(() => {
  fixture = createCliFixture();
});

afterEach(() => fixture.cleanup());

describe("skill delivery", { timeout: 30_000 }, () => {
  it("previews published skills, applies profile changes and reports upstream drift", () => {
    const { home, cli, cliError, commit } = fixture;
    const { config, source, sync, status } = createRegistryFixture(fixture);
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
    const { home, cli, cliError, commit } = fixture;
    const { sync } = createRegistryFixture(fixture);
    cli(sync("work"));
    const checkout = join(home, "checkout");
    write(join(checkout, "skills/alpha/SKILL.md"), skill("alpha", "not published"));
    commit(checkout);

    cliError(sync("work"), 1, "MISE_ERROR");
    expect(readFileSync(join(home, "first/alpha/SKILL.md"), "utf8")).toBe(skill("alpha"));
  });

  it("rejects a source with only a main tag", () => {
    const { home, cliError, git } = fixture;
    const { source, sync } = createRegistryFixture(fixture);
    git(source, "tag", "main", "refs/heads/main");
    git(source, "switch", "--detach");
    git(source, "update-ref", "-d", "refs/heads/main");

    cliError(sync("work"), 1, "MISE_ERROR");
    expect(existsSync(join(home, "first"))).toBe(false);
  });

  it("treats an identical manual copy as unmanaged until explicitly adopted", () => {
    const { home, cli, cliError } = fixture;
    const { config, sync, status } = createRegistryFixture(fixture);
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
    const { home, cli, cliError } = fixture;
    const { config, sync } = createRegistryFixture(fixture);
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
    const { home, cli } = fixture;
    const { manifest, save, sync } = createRegistryFixture(fixture);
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
    const { home, cli, cliError } = fixture;
    const { sync } = createRegistryFixture(fixture);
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
