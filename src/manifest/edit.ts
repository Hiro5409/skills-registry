import { RegistryError } from "../errors.ts";
import { own } from "./profiles.ts";
import type { Manifest } from "./schema.ts";

export type Scope = { set: string } | { profile: string; target: string };

export function addSkills(manifest: Manifest, scope: Scope, skills: readonly string[]): Manifest {
  const next = structuredClone(manifest);
  if ("set" in scope) {
    const set = own(next.sets, scope.set);
    if (!set) throw new RegistryError("INVALID_ARGUMENT", `Unknown set '${scope.set}'.`);
    set.push(...skills);
    return next;
  }
  const profile = own(next.profiles, scope.profile);
  if (!profile) throw new RegistryError("PROFILE_ERROR", `Unknown profile '${scope.profile}'.`);
  if (!own(next.targets, scope.target))
    throw new RegistryError("INVALID_ARGUMENT", `Unknown target '${scope.target}'.`);
  const entry = (profile.targets[scope.target] ??= {});
  entry.skills = [...(entry.skills ?? []), ...skills];
  return next;
}

export function removeSkills(
  manifest: Manifest,
  scope: Scope,
  skills: readonly string[],
): Manifest {
  const next = structuredClone(manifest);
  const drop = (list: string[] | undefined) => list?.filter((skill) => !skills.includes(skill));
  if ("set" in scope) {
    const set = own(next.sets, scope.set);
    if (!set) throw new RegistryError("INVALID_ARGUMENT", `Unknown set '${scope.set}'.`);
    next.sets[scope.set] = drop(set) ?? [];
    return next;
  }
  const profile = own(next.profiles, scope.profile);
  const entry = profile && own(profile.targets, scope.target);
  if (!entry) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      `Target '${scope.target}' is not assigned in profile '${scope.profile}'.`,
    );
  }
  const viaSets = (entry.sets ?? []).filter((set) =>
    next.sets[set]?.some((skill) => skills.includes(skill)),
  );
  if (viaSets.length > 0) {
    throw new RegistryError(
      "INVALID_ARGUMENT",
      `Some of these skills come from set(s) ${viaSets.join(", ")}; remove them with --set instead.`,
    );
  }
  entry.skills = drop(entry.skills);
  return next;
}
