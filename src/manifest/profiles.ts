import { RegistryError } from "../errors.ts";
import { parseRef } from "./refs.ts";
import type { SkillRef } from "./refs.ts";
import type { Manifest } from "./schema.ts";

export interface Profile {
  name: string;
  url: string;
  roots: string[];
  targets: readonly {
    name: string;
    path: string;
    skills: readonly SkillRef[];
    unmanaged: ReadonlySet<string>;
  }[];
}

export function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

export function buildProfiles(manifest: Manifest): Map<string, Profile> {
  const errors: string[] = [];
  for (const set of Object.values(manifest.sets))
    for (const ref of set) parseRef(ref, manifest.generators);
  const profiles = new Map<string, Profile>();
  for (const [name, profile] of Object.entries(manifest.profiles)) {
    const targets: Profile["targets"][number][] = [];
    for (const [key, entry] of Object.entries(profile.targets)) {
      const location = `profiles.${name}.targets.${key}`;
      const target = own(manifest.targets, key);
      if (!target) {
        errors.push(`${location}: unknown target`);
        continue;
      }
      const refs = new Set(entry.skills);
      for (const setName of entry.sets ?? []) {
        const set = own(manifest.sets, setName);
        if (!set) {
          errors.push(`${location}: unknown set '${setName}'`);
          continue;
        }
        for (const ref of set) refs.add(ref);
      }
      const path = target.path.replace(/\/+$/, "");
      const skills = [...refs].sort().map((ref) => parseRef(ref, manifest.generators));
      targets.push({ name: key, path, skills, unmanaged: new Set(entry.unmanaged) });
    }
    targets.sort((a, b) => a.name.localeCompare(b.name));
    profiles.set(name, {
      name,
      targets,
      roots: manifest.repository.roots,
      url: profile.repository_url ?? manifest.repository.url,
    });
  }
  if (errors.length) {
    throw new RegistryError(
      "MANIFEST_INVALID",
      `Invalid registry manifest:\n  - ${errors.join("\n  - ")}`,
    );
  }
  return profiles;
}

export function resolveProfile(
  profiles: ReadonlyMap<string, Profile>,
  chosen: string | undefined,
): Profile {
  const profile = chosen && profiles.get(chosen);
  if (profile) return profile;
  const declared = [...profiles.keys()].sort().join(", ") || "none";
  const message = chosen ? `Unknown profile '${chosen}'` : "No profile specified";
  throw new RegistryError("PROFILE_ERROR", `${message} (declared: ${declared}).`, {
    hint: "Pass --profile <name> or set SKILLS_REGISTRY_PROFILE.",
  });
}
