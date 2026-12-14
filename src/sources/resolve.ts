import { RegistryError } from "../errors.ts";
import type { Profile } from "../manifest/profiles.ts";
import { bundledSkillDir } from "./bundled.ts";
import { generateSkill } from "./generated.ts";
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
  const generated = new Map<string, string>();
  let bundled: string | undefined;

  return profile.targets.map(({ name: targetName, path, skills }) => ({
    name: targetName,
    path,
    skills: skills.map((skill) => {
      const { kind, name } = skill;
      switch (kind) {
        case "repository": {
          const source = repository.get(name);
          if (!source) throw new RegistryError("SKILL_NOT_FOUND", `Missing skill '${name}'.`);
          return { name, ...source };
        }
        case "bundled":
          return { name, source: (bundled ??= bundledSkillDir()), exclude: [] };
        case "generated": {
          const source = generated.get(name) ?? generateSkill(skill, dir);
          generated.set(name, source);
          return { name, source, exclude: [] };
        }
      }
    }),
  }));
}
