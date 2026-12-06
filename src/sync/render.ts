import type { ResolvedTarget } from "../manifest/resolve.ts";
import { CHECKOUT } from "../paths.ts";

const toml = (value: string) => JSON.stringify(value);

export function renderMiseConfig(url: string, targets: readonly ResolvedTarget[] = []): string {
  const lines = [
    'min_version = "2026.11.8"',
    "",
    "[bootstrap.repos]",
    `${toml(CHECKOUT)} = { url = ${toml(url)}, ref = "refs/heads/main" }`,
  ];
  for (const target of targets) {
    if (target.skills.length === 0) continue;
    lines.push(
      "",
      `[dotfile_groups.${target.name}]`,
      `root = ${toml(CHECKOUT)}`,
      `target = ${toml(target.path)}`,
      'mode = "copy"',
      'exclude = ["/*"]',
      "",
      `[dotfile_groups.${target.name}.entries]`,
      ...target.skills.map(
        (skill) =>
          `${toml(`${target.path}/${skill.name}`)} = { source = ${toml(skill.source)}${skill.exclude.length > 0 ? `, exclude = [${skill.exclude.map(toml).join(", ")}]` : ""} }`,
      ),
    );
  }
  return `${lines.join("\n")}\n`;
}
