import { RegistryError } from "../errors.ts";
import type { Profile } from "../manifest/profiles.ts";
import { generateAstryx } from "./astryx.ts";
import { bundledSkillDir } from "./bundled.ts";
import { repositorySkills } from "./repository.ts";

export interface ResolvedTarget {
  name: string;
  path: string;
  skills: Array<{ name: string; source: string; exclude: string[] }>;
}

export function resolveTargets(profile: Profile, dir: string): ResolvedTarget[] {
  const names = profile.targets.flatMap((target) =>
    target.skills.filter((skill) => skill.kind === "repository").map((skill) => skill.name),
  );
  const repository = repositorySkills(profile.roots, new Set(names));
  let generated: string | undefined;
  let bundled: string | undefined;

  return profile.targets.map(({ name: targetName, path, skills }) => ({
    name: targetName,
    path,
    skills: skills.map((skill) => {
      const { name } = skill;
      switch (skill.kind) {
        case "repository": {
          const source = repository.get(name);
          if (!source) throw new RegistryError("SKILL_NOT_FOUND", `Missing skill '${name}'.`);
          return { name, ...source };
        }
        case "bundled":
          return { name, source: (bundled ??= bundledSkillDir()), exclude: [] };
        case "generated":
          return { name, source: (generated ??= generateAstryx(dir)), exclude: [] };
      }
    }),
  }));
}
