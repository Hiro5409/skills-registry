import { RegistryError } from "../errors.ts";
import type { Manifest, TargetOs } from "./schema.ts";

function cloneManifest(manifest: Manifest): Manifest {
  return structuredClone(manifest);
}

function mergeSortedUnique(
  existing: readonly string[] | undefined,
  toAdd: readonly string[],
): string[] {
  return [...new Set([...(existing ?? []), ...toAdd])].sort();
}

function removeSorted(
  existing: readonly string[] | undefined,
  toRemove: readonly string[],
): string[] {
  const drop = new Set(toRemove);
  return (existing ?? []).filter((item) => !drop.has(item)).sort();
}

export function addSkillsToSet(
  manifest: Manifest,
  setName: string,
  skills: readonly string[],
): Manifest {
  const next = cloneManifest(manifest);
  const existing = next.sets[setName];
  if (!existing) {
    throw new RegistryError("INVALID_ARGUMENT", `Unknown set '${setName}'.`, {
      hint: "Create it first with `skills-registry set add <name> <skill>...`.",
    });
  }
  existing.skills = mergeSortedUnique(existing.skills, skills);
  return next;
}

export function addSkillsToProfileTarget(
  manifest: Manifest,
  profileName: string,
  targetName: string,
  skills: readonly string[],
): Manifest {
  const next = cloneManifest(manifest);
  const profile = next.profiles[profileName];
  if (!profile) {
    throw new RegistryError("PROFILE_ERROR", `Unknown profile '${profileName}'.`);
  }
  if (!(targetName in next.targets)) {
    throw new RegistryError("INVALID_ARGUMENT", `Unknown target '${targetName}'.`);
  }
  const entry = profile.targets[targetName] ?? {};
  entry.skills = mergeSortedUnique(entry.skills, skills);
  if (entry.exclude) {
    const remainingExclude = removeSorted(entry.exclude, skills);
    if (remainingExclude.length > 0) entry.exclude = remainingExclude;
    else delete entry.exclude;
  }
  profile.targets[targetName] = entry;
  return next;
}

export function removeSkillsFromSet(
  manifest: Manifest,
  setName: string,
  skills: readonly string[],
): Manifest {
  const next = cloneManifest(manifest);
  const existing = next.sets[setName];
  if (!existing) {
    throw new RegistryError("INVALID_ARGUMENT", `Unknown set '${setName}'.`);
  }
  existing.skills = removeSorted(existing.skills, skills);
  return next;
}

export function removeSkillsFromProfileTarget(
  manifest: Manifest,
  profileName: string,
  targetName: string,
  skills: readonly string[],
): Manifest {
  const next = cloneManifest(manifest);
  const profile = next.profiles[profileName];
  if (!profile) {
    throw new RegistryError("PROFILE_ERROR", `Unknown profile '${profileName}'.`);
  }
  const entry = profile.targets[targetName];
  if (!entry) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      `Target '${targetName}' is not assigned in profile '${profileName}'.`,
    );
  }
  if (entry.skills) {
    const remaining = removeSorted(entry.skills, skills);
    if (remaining.length > 0) entry.skills = remaining;
    else delete entry.skills;
  }
  const fromSets = new Set<string>();
  for (const setName of entry.sets ?? []) {
    const setDef = next.sets[setName];
    if (setDef) {
      for (const s of setDef.skills) fromSets.add(s);
    }
  }
  const toExclude = skills.filter((s) => fromSets.has(s));
  if (toExclude.length > 0) {
    entry.exclude = mergeSortedUnique(entry.exclude, toExclude);
  }
  return next;
}

export function upsertTarget(
  manifest: Manifest,
  name: string,
  path: string,
  os?: readonly TargetOs[],
): Manifest {
  const next = cloneManifest(manifest);
  next.targets[name] = os && os.length > 0 ? { path, os: [...new Set(os)] } : { path };
  return next;
}

export function removeTarget(manifest: Manifest, name: string): Manifest {
  const next = cloneManifest(manifest);
  if (!(name in next.targets)) {
    throw new RegistryError("INVALID_ARGUMENT", `Unknown target '${name}'.`);
  }
  for (const [pname, profile] of Object.entries(next.profiles)) {
    if (name in profile.targets) {
      throw new RegistryError(
        "INVALID_ARGUMENT",
        `Target '${name}' is still referenced by profile '${pname}'.`,
      );
    }
  }
  delete next.targets[name];
  return next;
}

export function upsertSet(
  manifest: Manifest,
  name: string,
  skills: readonly string[],
  os?: readonly TargetOs[],
): Manifest {
  const next = cloneManifest(manifest);
  const existing = next.sets[name];
  const mergedSkills = mergeSortedUnique(existing?.skills, skills);
  const nextOs = os && os.length > 0 ? [...new Set(os)] : existing?.os;
  next.sets[name] =
    nextOs && nextOs.length > 0 ? { os: nextOs, skills: mergedSkills } : { skills: mergedSkills };
  return next;
}

export function removeFromSet(
  manifest: Manifest,
  name: string,
  skills: readonly string[],
): Manifest {
  const next = cloneManifest(manifest);
  const existing = next.sets[name];
  if (!existing) {
    throw new RegistryError("INVALID_ARGUMENT", `Unknown set '${name}'.`);
  }
  if (skills.length > 0) {
    existing.skills = removeSorted(existing.skills, skills);
    return next;
  }
  for (const [pname, profile] of Object.entries(next.profiles)) {
    for (const [tname, pt] of Object.entries(profile.targets)) {
      if (pt.sets?.includes(name)) {
        throw new RegistryError(
          "INVALID_ARGUMENT",
          `Set '${name}' is still referenced by profiles.${pname}.targets.${tname}.`,
        );
      }
    }
  }
  delete next.sets[name];
  return next;
}
