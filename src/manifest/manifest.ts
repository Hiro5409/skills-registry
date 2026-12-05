import { existsSync, readFileSync } from "node:fs";

import * as v from "valibot";

import { RegistryError } from "../errors.ts";
import {
  atomicWriteText,
  CHECKOUT,
  expandPath,
  pathsOverlap,
  realPathAllowMissing,
} from "../paths.ts";

const Name = v.pipe(v.string(), v.regex(/^[a-z][a-z0-9_-]*$/, "Must match ^[a-z][a-z0-9_-]*$"));
const SkillName = v.pipe(
  v.string(),
  v.regex(/^[a-z0-9][a-z0-9._-]*$/, "Must match ^[a-z0-9][a-z0-9._-]*$"),
);
const SkillList = v.array(SkillName);

const ManifestSchema = v.strictObject({
  source: v.strictObject({
    url: v.pipe(v.string(), v.minLength(1)),
    roots: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
  }),
  targets: v.record(
    Name,
    v.strictObject({
      path: v.pipe(v.string(), v.regex(/^(~\/|\/).+$/, "Must start with ~/ or /")),
    }),
  ),
  sets: v.optional(v.record(Name, SkillList), {}),
  profiles: v.record(
    Name,
    v.strictObject({
      source_url: v.optional(v.pipe(v.string(), v.minLength(1))),
      targets: v.record(
        Name,
        v.strictObject({ sets: v.optional(v.array(Name)), skills: v.optional(SkillList) }),
      ),
    }),
  ),
});

export type Manifest = v.InferOutput<typeof ManifestSchema>;

function semanticErrors(manifest: Manifest): string[] {
  const errors: string[] = [];
  const checkout = realPathAllowMissing(expandPath(CHECKOUT));
  for (const [name, target] of Object.entries(manifest.targets)) {
    if (pathsOverlap(realPathAllowMissing(expandPath(target.path)), checkout)) {
      errors.push(`targets.${name}.path overlaps the published checkout ${checkout}`);
    }
  }
  for (const [pname, profile] of Object.entries(manifest.profiles)) {
    for (const [tname, entry] of Object.entries(profile.targets)) {
      if (!(tname in manifest.targets)) {
        errors.push(`profiles.${pname}.targets.${tname}: unknown target`);
      }
      for (const set of entry.sets ?? []) {
        if (!(set in manifest.sets))
          errors.push(`profiles.${pname}.targets.${tname}: unknown set '${set}'`);
      }
    }
  }
  return errors;
}

function parse(raw: unknown): Manifest {
  const parsed = v.safeParse(ManifestSchema, raw);
  const errors = parsed.success
    ? semanticErrors(parsed.output)
    : parsed.issues.map((issue) => `${v.getDotPath(issue) ?? "root"}: ${issue.message}`);
  if (!parsed.success || errors.length > 0) {
    throw new RegistryError(
      "MANIFEST_INVALID",
      `Invalid registry manifest:\n  - ${errors.join("\n  - ")}`,
    );
  }
  return parsed.output;
}

export function loadManifest(path: string): Manifest {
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
    source: manifest.source,
    targets: sortedRecord(manifest.targets, (target) => target),
    sets: sortedRecord(manifest.sets, sortedUnique),
    profiles: sortedRecord(manifest.profiles, (profile) => ({
      ...(profile.source_url ? { source_url: profile.source_url } : {}),
      targets: sortedRecord(profile.targets, (entry) => ({
        ...(entry.sets?.length ? { sets: sortedUnique(entry.sets) } : {}),
        ...(entry.skills?.length ? { skills: sortedUnique(entry.skills) } : {}),
      })),
    })),
  });
  atomicWriteText(path, `${JSON.stringify(canonical, null, 2)}\n`);
}
