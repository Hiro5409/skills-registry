import { existsSync, lstatSync } from "node:fs";

import * as v from "valibot";

import { RegistryError } from "../errors.ts";
import {
  DEFAULT_CHECKOUT,
  expandPath,
  pathsOverlap,
  resolveRealPathAllowMissing,
  stateRoot,
} from "../paths.ts";
import type { RuntimeEnv } from "../paths.ts";
import { ManifestSchema } from "./schema.ts";
import type { Manifest } from "./schema.ts";

function checkUnique(values: readonly string[], ctx: string, errors: string[]): void {
  const seen = new Set<string>();
  for (const item of values) {
    if (seen.has(item)) {
      errors.push(`${ctx}: duplicate item '${item}'`);
    }
    seen.add(item);
  }
}

function normalizeRoot(root: string): string {
  return root.replace(/\/+$/, "");
}

function validateManifestSemantics(manifest: Manifest, runtime?: RuntimeEnv): string[] {
  const errors: string[] = [];

  checkUnique(manifest.source.roots.map(normalizeRoot), "source.roots", errors);

  const declaredTargets = new Set(Object.keys(manifest.targets));
  const declaredSets = new Set(Object.keys(manifest.sets));

  const checkoutReal = resolveRealPathAllowMissing(
    expandPath(manifest.source.checkout ?? DEFAULT_CHECKOUT, runtime),
  );
  const stateReal = resolveRealPathAllowMissing(stateRoot(runtime));

  const resolvedTargets: Array<{ name: string; real: string }> = [];
  for (const [name, target] of Object.entries(manifest.targets)) {
    if (target.os) checkUnique(target.os, `targets.${name}.os`, errors);
    const expanded = expandPath(target.path, runtime);
    if (existsSync(expanded) && lstatSync(expanded).isSymbolicLink()) {
      errors.push(
        `targets.${name}.path: symlink target directories are not supported (${expanded})`,
      );
    }
    const real = resolveRealPathAllowMissing(expanded);
    if (pathsOverlap(real, checkoutReal)) {
      errors.push(
        `targets.${name}.path overlaps with source.checkout (${real} vs ${checkoutReal})`,
      );
    }
    if (pathsOverlap(real, stateReal)) {
      errors.push(
        `targets.${name}.path overlaps with skills-registry state directory (${real} vs ${stateReal})`,
      );
    }
    resolvedTargets.push({ name, real });
  }

  for (let i = 0; i < resolvedTargets.length; i += 1) {
    const left = resolvedTargets[i];
    if (!left) continue;
    for (let j = i + 1; j < resolvedTargets.length; j += 1) {
      const right = resolvedTargets[j];
      if (!right) continue;
      if (pathsOverlap(left.real, right.real)) {
        errors.push(
          `targets.${left.name}.path and targets.${right.name}.path overlap (${left.real} vs ${right.real})`,
        );
      }
    }
  }

  for (const [name, setDef] of Object.entries(manifest.sets)) {
    if (setDef.os) checkUnique(setDef.os, `sets.${name}.os`, errors);
    checkUnique(setDef.skills, `sets.${name}.skills`, errors);
  }

  for (const [pname, profile] of Object.entries(manifest.profiles)) {
    if (profile.os) checkUnique(profile.os, `profiles.${pname}.os`, errors);
    for (const [tname, pt] of Object.entries(profile.targets)) {
      if (!declaredTargets.has(tname)) {
        errors.push(`profiles.${pname}.targets.${tname}: unknown target '${tname}'`);
      }
      if (pt.os) checkUnique(pt.os, `profiles.${pname}.targets.${tname}.os`, errors);
      if (pt.sets) {
        checkUnique(pt.sets, `profiles.${pname}.targets.${tname}.sets`, errors);
        for (const sname of pt.sets) {
          if (!declaredSets.has(sname)) {
            errors.push(`profiles.${pname}.targets.${tname}.sets: unknown set '${sname}'`);
          }
        }
      }
      if (pt.skills) checkUnique(pt.skills, `profiles.${pname}.targets.${tname}.skills`, errors);
      if (pt.exclude) checkUnique(pt.exclude, `profiles.${pname}.targets.${tname}.exclude`, errors);
    }
  }

  return errors;
}

export function parseAndValidateManifest(raw: unknown, runtime?: RuntimeEnv): Manifest {
  const parsed = v.safeParse(ManifestSchema, raw);
  if (!parsed.success) {
    const issues = parsed.issues.map((issue) => {
      const pathStr = issue.path?.map((segment) => String(segment.key)).join(".") || "root";
      return `${pathStr}: ${issue.message}`;
    });
    throw new RegistryError(
      "MANIFEST_INVALID",
      `Manifest schema validation failed:\n  - ${issues.join("\n  - ")}`,
    );
  }
  const semanticErrors = validateManifestSemantics(parsed.output, runtime);
  if (semanticErrors.length > 0) {
    throw new RegistryError(
      "MANIFEST_INVALID",
      `Manifest validation failed:\n  - ${semanticErrors.join("\n  - ")}`,
    );
  }
  return parsed.output;
}
