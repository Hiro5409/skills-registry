import type { ResolvedTarget } from "../manifest/resolve.ts";
import type { Manifest, TargetOs } from "../manifest/schema.ts";
import { DEFAULT_CHECKOUT } from "../paths.ts";

const MISE_MIN_VERSION = "2026.11.8";
const PUBLISHED_REF = "refs/heads/main";

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function resolveSourceUrl(manifest: Manifest, profileName: string): string {
  return manifest.profiles[profileName]?.source_url ?? manifest.source.url;
}

export function resolveCheckoutRaw(manifest: Manifest): string {
  return (manifest.source.checkout ?? DEFAULT_CHECKOUT).replace(/\/+$/, "");
}

export function renderBootstrapConfig(manifest: Manifest, profileName: string): string {
  const checkout = resolveCheckoutRaw(manifest);
  const url = resolveSourceUrl(manifest, profileName);
  return [
    `min_version = ${tomlString(MISE_MIN_VERSION)}`,
    "",
    "[bootstrap.repos]",
    `${tomlString(checkout)} = { url = ${tomlString(url)}, ref = ${tomlString(PUBLISHED_REF)} }`,
    "",
  ].join("\n");
}

export function renderMiseConfig(
  manifest: Manifest,
  profileName: string,
  activeOs: TargetOs,
  targets: readonly ResolvedTarget[],
): string {
  const checkout = resolveCheckoutRaw(manifest);
  const url = resolveSourceUrl(manifest, profileName);

  const lines: string[] = [
    `# Generated in memory by skills-registry (profile=${profileName}, os=${activeOs}).`,
    `min_version = ${tomlString(MISE_MIN_VERSION)}`,
    "",
    "[bootstrap.repos]",
    `${tomlString(checkout)} = { url = ${tomlString(url)}, ref = ${tomlString(PUBLISHED_REF)} }`,
  ];

  for (const target of targets) {
    if (target.skills.length === 0) continue;
    lines.push(
      "",
      `[dotfile_groups.${target.name}]`,
      `root = ${tomlString(checkout)}`,
      `target = ${tomlString(target.path)}`,
      'mode = "copy"',
      'exclude = ["/*"]',
      "",
      `[dotfile_groups.${target.name}.entries]`,
    );
    for (const skill of target.skills) {
      const dest = `${target.path}/${skill.name}`;
      const manifestPart = skill.isGit ? ', manifest = "git"' : "";
      lines.push(`${tomlString(dest)} = { source = ${tomlString(skill.source)}${manifestPart} }`);
    }
  }

  return `${lines.join("\n")}\n`;
}
