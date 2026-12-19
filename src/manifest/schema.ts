import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import * as v from "valibot";

import { RegistryError } from "../errors.ts";
import {
  atomicWriteText,
  BUNDLED_SKILL_NAME,
  CHECKOUT,
  expandPath,
  pathsOverlap,
  realPathAllowMissing,
} from "../paths.ts";
import { buildProfiles, resolveProfile } from "./profiles.ts";
import type { Profile } from "./profiles.ts";
import { SkillList, SkillName } from "./refs.ts";

const Name = v.pipe(v.string(), v.regex(/^[a-z][a-z0-9_-]*$/, "Must match ^[a-z][a-z0-9_-]*$"));
const ManifestSchema = v.strictObject({
  repository: v.strictObject({
    url: v.pipe(v.string(), v.minLength(1)),
    roots: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
  }),
  targets: v.record(
    Name,
    v.strictObject({
      path: v.pipe(v.string(), v.regex(/^(~\/|\/).+$/, "Must start with ~/ or /")),
    }),
  ),
  generators: v.optional(
    v.record(
      v.pipe(
        SkillName,
        v.check((name) => name !== BUNDLED_SKILL_NAME, "Reserved bundled skill name"),
      ),
      v.strictObject({
        command: v.pipe(
          v.array(
            v.pipe(
              v.string(),
              v.check((arg) => !arg.includes("\0")),
            ),
          ),
          v.check(
            (args) => Boolean(args[0]?.trim()),
            "Expected an executable and optional arguments",
          ),
        ),
        output: v.pipe(
          v.string(),
          v.check(
            (path) =>
              !path.includes("\0") &&
              path.split("/").every((part) => part && part !== "." && part !== ".."),
            "Expected a relative directory inside the temporary HOME",
          ),
        ),
      }),
    ),
  ),
  sets: v.optional(v.record(Name, SkillList), {}),
  profiles: v.record(
    Name,
    v.strictObject({
      repository_url: v.optional(v.pipe(v.string(), v.minLength(1))),
      targets: v.record(
        Name,
        v.strictObject({
          sets: v.optional(v.array(Name)),
          skills: v.optional(SkillList),
          unmanaged: v.optional(v.array(SkillName)),
        }),
      ),
    }),
  ),
});

export type Manifest = v.InferOutput<typeof ManifestSchema>;

function checkPaths(manifest: Manifest, profiles: Iterable<Profile>) {
  const checkout = realPathAllowMissing(expandPath(CHECKOUT));
  for (const [name, target] of Object.entries(manifest.targets)) {
    if (pathsOverlap(realPathAllowMissing(expandPath(target.path)), checkout)) {
      throw new RegistryError(
        "MANIFEST_INVALID",
        `targets.${name}.path overlaps the published checkout ${checkout}`,
      );
    }
  }
  for (const profile of profiles) {
    const owners = new Map<string, string>();
    for (const target of profile.targets) {
      const root = realPathAllowMissing(expandPath(target.path));
      function declare(dest: string, ref: string) {
        const owner = owners.get(dest);
        if (owner && owner !== ref) {
          throw new RegistryError(
            "MANIFEST_INVALID",
            `profiles.${profile.name}.targets.${target.name}: conflicting declarations for ${dest}: ${owner} and ${ref}`,
          );
        }
        owners.set(dest, ref);
      }
      for (const { name, kind } of target.skills) {
        const ref = kind === "generated" ? `'generated:${name}'` : `'${name}'`;
        const dest = join(root, name);
        declare(dest, ref);
        const resolved = realPathAllowMissing(dest);
        if (resolved !== dest) declare(resolved, ref);
      }
      // An unmanaged name refers to the directory entry, even when it is a link.
      for (const name of target.unmanaged) declare(join(root, name), `unmanaged '${name}'`);
    }
  }
}

function parse(raw: unknown) {
  const parsed = v.safeParse(ManifestSchema, raw);
  if (!parsed.success) {
    const errors = parsed.issues.map(
      (issue) => `${v.getDotPath(issue) ?? "root"}: ${issue.message}`,
    );
    throw new RegistryError(
      "MANIFEST_INVALID",
      `Invalid registry manifest:\n  - ${errors.join("\n  - ")}`,
    );
  }
  const profiles = buildProfiles(parsed.output);
  checkPaths(parsed.output, profiles.values());
  return { manifest: parsed.output, profiles };
}

export function loadManifest(path: string) {
  if (!existsSync(path)) {
    throw new RegistryError("MANIFEST_INVALID", `Manifest not found: ${path}`, {
      hint: "Create the manifest there or pass --config <path>.",
    });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new RegistryError("MANIFEST_INVALID", `Invalid JSON in ${path}`, { cause: error });
  }
  return parse(raw);
}

export function loadProfile(path: string, explicit: string | undefined) {
  const { manifest, profiles } = loadManifest(path);
  const chosen = explicit?.trim() || process.env["SKILLS_REGISTRY_PROFILE"]?.trim();
  return {
    profile: resolveProfile(profiles, chosen),
    targetPaths: Object.values(manifest.targets).map((target) => target.path),
  };
}

const sortedUnique = (values: readonly string[]) => [...new Set(values)].sort();

function sortedRecord<T, U>(record: Record<string, T>, map: (value: T) => U): Record<string, U> {
  return Object.fromEntries(
    Object.entries(record)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => [key, map(value)]),
  );
}

export function saveManifest(path: string, manifest: Manifest): void {
  const canonical = parse({
    repository: manifest.repository,
    targets: sortedRecord(manifest.targets, (target) => target),
    generators: manifest.generators && sortedRecord(manifest.generators, (value) => value),
    sets: sortedRecord(manifest.sets, sortedUnique),
    profiles: sortedRecord(manifest.profiles, (profile) => ({
      ...(profile.repository_url ? { repository_url: profile.repository_url } : {}),
      targets: sortedRecord(profile.targets, (entry) => ({
        ...(entry.sets?.length ? { sets: sortedUnique(entry.sets) } : {}),
        ...(entry.skills?.length ? { skills: sortedUnique(entry.skills) } : {}),
        ...(entry.unmanaged?.length ? { unmanaged: sortedUnique(entry.unmanaged) } : {}),
      })),
    })),
  });
  atomicWriteText(path, `${JSON.stringify(canonical.manifest, null, 2)}\n`);
}
