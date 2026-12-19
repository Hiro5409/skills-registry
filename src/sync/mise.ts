import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as v from "valibot";

import { RegistryError } from "../errors.ts";
import { CHECKOUT, expandPath, realPathAllowMissing, stateRoot } from "../paths.ts";

export interface Mise {
  readonly dir: string;
  run(args: readonly string[]): { exitCode: number; stdout: string; stderr: string };
  ok(args: readonly string[]): string;
  writeConfig(content: string): void;
}

export function withMise<T>(fn: (mise: Mise) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "skills-registry-"));
  const config = join(dir, "config.toml");
  const env: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("MISE_")),
  );
  Object.assign(env, {
    MISE_CONFIG_DIR: dir,
    MISE_GLOBAL_CONFIG_FILE: config,
    MISE_SYSTEM_CONFIG_FILE: join(dir, "none.toml"),
    MISE_SYSTEM_CONFIG_DIR: join(dir, "none"),
    MISE_CEILING_PATHS: dir,
    MISE_TRUSTED_CONFIG_PATHS: dir,
    MISE_STATE_DIR: join(stateRoot(), "mise-state"),
    MISE_DATA_DIR: join(stateRoot(), "mise-data"),
    MISE_CACHE_DIR: join(stateRoot(), "mise-cache"),
  });

  const mise: Mise = {
    dir,
    run(args) {
      const result = spawnSync("mise", [...args], { cwd: dir, env, encoding: "utf8" });
      if (result.error) {
        throw new RegistryError("MISE_ERROR", `Failed to run mise ${args.join(" ")}`, {
          cause: result.error,
          hint: "Install mise 2026.11.8 or later and put it on PATH.",
        });
      }
      return { exitCode: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    },
    ok(args) {
      const result = mise.run(args);
      if (result.exitCode !== 0) {
        const detail = [result.stderr.trim(), result.stdout.trim()].filter(Boolean).join("\n");
        throw new RegistryError("MISE_ERROR", `mise ${args.join(" ")} failed:\n${detail}`);
      }
      return result.stdout;
    },
    writeConfig(content) {
      writeFileSync(config, content, "utf8");
    },
  };

  try {
    return fn(mise);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function parseJson<T extends v.GenericSchema>(
  mise: Mise,
  args: string[],
  schema: T,
): v.InferOutput<T> {
  const parsed = v.safeParse(schema, JSON.parse(mise.ok(args)));
  if (!parsed.success) {
    throw new RegistryError("MISE_ERROR", `Unexpected output from mise ${args.join(" ")}.`);
  }
  return parsed.output;
}

export function checkoutProblem(mise: Mise): string | undefined {
  const { repos } = parseJson(
    mise,
    ["bootstrap", "repos", "status", "--json"],
    v.looseObject({
      repos: v.array(
        v.looseObject({ path: v.string(), state: v.string(), reason: v.optional(v.string()) }),
      ),
    }),
  );
  const checkout = realPathAllowMissing(expandPath(CHECKOUT));
  const repo = repos.find((entry) => realPathAllowMissing(expandPath(entry.path)) === checkout);
  if (repo?.state === "current") return undefined;
  const detail = repo ? `${repo.state}${repo.reason ? `, ${repo.reason}` : ""}` : "missing";
  return `Published checkout ${CHECKOUT} is not current with published main (${detail}).`;
}

export function dotStatus(mise: Mise) {
  const { files, orphaned } = parseJson(
    mise,
    ["dot", "status", "--json"],
    v.looseObject({
      files: v.array(v.looseObject({ target: v.string(), state: v.string() })),
      orphaned: v.optional(v.array(v.looseObject({ target: v.string(), state: v.string() })), []),
    }),
  );
  return {
    orphaned: orphaned.map((entry) => entry.target),
    unapplied: [
      ...files
        .filter((file) => file.state !== "applied")
        .map((file) => `${file.target} (${file.state})`),
      ...orphaned.map(
        ({ target, state }) =>
          `${target} (${state === "orphaned_changed" ? "local edit blocks removal" : "pending removal"})`,
      ),
    ],
  };
}
