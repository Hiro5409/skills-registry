import { existsSync, readFileSync, statSync } from "node:fs";

import { RegistryError } from "../errors.ts";
import { atomicWriteText } from "../paths.ts";
import type { RuntimeEnv } from "../paths.ts";
import type { Manifest, TargetOs } from "./schema.ts";
import { parseAndValidateManifest } from "./validate.ts";

function sortUniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

function sortUniqueOs(values: readonly TargetOs[]): TargetOs[] {
  const unique = new Set<TargetOs>(values);
  const out: TargetOs[] = [];
  if (unique.has("linux")) out.push("linux");
  if (unique.has("macos")) out.push("macos");
  return out;
}

function canonicalizeManifest(manifest: Manifest): Record<string, unknown> {
  const source: Record<string, unknown> = {
    url: manifest.source.url,
    roots: [...manifest.source.roots],
  };
  if (manifest.source.checkout !== undefined) {
    source["checkout"] = manifest.source.checkout;
  }

  const targets: Record<string, unknown> = {};
  for (const name of Object.keys(manifest.targets).sort()) {
    const t = manifest.targets[name];
    if (!t) continue;
    const entry: Record<string, unknown> = { path: t.path };
    if (t.os) entry["os"] = sortUniqueOs(t.os);
    targets[name] = entry;
  }

  const sets: Record<string, unknown> = {};
  for (const name of Object.keys(manifest.sets).sort()) {
    const s = manifest.sets[name];
    if (!s) continue;
    const entry: Record<string, unknown> = {};
    if (s.os) entry["os"] = sortUniqueOs(s.os);
    entry["skills"] = sortUniqueStrings(s.skills);
    sets[name] = entry;
  }

  const profiles: Record<string, unknown> = {};
  for (const pname of Object.keys(manifest.profiles).sort()) {
    const p = manifest.profiles[pname];
    if (!p) continue;
    const pentry: Record<string, unknown> = {};
    if (p.os) pentry["os"] = sortUniqueOs(p.os);
    if (p.source_url !== undefined) pentry["source_url"] = p.source_url;
    const ptargets: Record<string, unknown> = {};
    for (const tname of Object.keys(p.targets).sort()) {
      const pt = p.targets[tname];
      if (!pt) continue;
      const ptentry: Record<string, unknown> = {};
      if (pt.os) ptentry["os"] = sortUniqueOs(pt.os);
      if (pt.sets && pt.sets.length > 0) ptentry["sets"] = sortUniqueStrings(pt.sets);
      if (pt.skills && pt.skills.length > 0) ptentry["skills"] = sortUniqueStrings(pt.skills);
      if (pt.exclude && pt.exclude.length > 0) ptentry["exclude"] = sortUniqueStrings(pt.exclude);
      ptargets[tname] = ptentry;
    }
    pentry["targets"] = ptargets;
    profiles[pname] = pentry;
  }

  const root: Record<string, unknown> = {};
  if (manifest.$schema !== undefined) root["$schema"] = manifest.$schema;
  root["schema_version"] = 1;
  root["source"] = source;
  root["targets"] = targets;
  root["sets"] = sets;
  root["profiles"] = profiles;
  return root;
}

function formatManifestJson(manifest: Manifest): string {
  return `${JSON.stringify(canonicalizeManifest(manifest), null, 2)}\n`;
}

export function loadManifest(path: string, runtime?: RuntimeEnv): Manifest {
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new RegistryError("MANIFEST_NOT_FOUND", `Registry manifest not found: ${path}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new RegistryError("MANIFEST_INVALID", `Invalid JSON in ${path}`, { cause: error });
  }
  return parseAndValidateManifest(raw, runtime);
}

export function saveManifest(path: string, manifest: Manifest, runtime?: RuntimeEnv): void {
  const validated = parseAndValidateManifest(canonicalizeManifest(manifest), runtime);
  atomicWriteText(path, formatManifestJson(validated));
}
