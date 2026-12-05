import { isMap, isPair, isScalar, parseDocument, Scalar, YAMLMap } from "yaml";
import type { Pair } from "yaml";

import { RegistryError } from "../errors.ts";

const FRONTMATTER_RE = /^---(\r?\n)([\s\S]*?)\r?\n---\r?\n/;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseYamlMapping(text: string): Record<string, unknown> | null {
  const doc = parseDocument(text);
  if (doc.errors.length > 0) return null;
  const js: unknown = doc.toJS();
  return isRecord(js) ? js : null;
}

export function parseFrontmatter(text: string): Record<string, unknown> | null {
  const match = FRONTMATTER_RE.exec(text);
  if (!match?.[2]) return null;
  return parseYamlMapping(match[2]);
}

function scalarKeyName(pair: Pair): string | null {
  if (isScalar(pair.key) && typeof pair.key.value === "string") {
    return pair.key.value;
  }
  return null;
}

function isNullishNode(node: unknown): boolean {
  return node === null || node === undefined || (isScalar(node) && node.value === null);
}

export function normalizeIntakeFrontmatter(skillMdText: string): string {
  const match = FRONTMATTER_RE.exec(skillMdText);
  if (!match || match[1] === undefined || match[2] === undefined) {
    throw new RegistryError("AUDIT_FAILED", "SKILL.md is missing valid YAML frontmatter.");
  }

  const eol = match[1];
  const yamlText = match[2];
  const body = skillMdText.slice(match[0].length);
  const doc = parseDocument(yamlText);
  if (doc.errors.length > 0 || !isMap(doc.contents)) {
    throw new RegistryError("AUDIT_FAILED", "SKILL.md frontmatter is not a valid YAML mapping.");
  }

  const rootMap = doc.contents;
  const metaVal = rootMap.get("metadata", true);
  let metaMap: YAMLMap;
  if (isNullishNode(metaVal)) {
    metaMap = new YAMLMap();
    doc.set("metadata", metaMap);
  } else if (isMap(metaVal)) {
    metaMap = metaVal;
  } else {
    throw new RegistryError("AUDIT_FAILED", "SKILL.md frontmatter 'metadata' must be a mapping.");
  }
  metaMap.flow = false;

  const movedGithub: Array<{ key: string; value: unknown }> = [];
  for (const item of metaMap.items) {
    if (!isPair(item)) continue;
    const key = scalarKeyName(item);
    if (key && key.startsWith("github-")) {
      movedGithub.push({ key, value: item.value });
    }
  }
  for (const entry of movedGithub) {
    metaMap.delete(entry.key);
  }

  metaMap.set(new Scalar("origin"), new Scalar("external-gh-skill"));

  const existingUpstream = metaMap.get("upstream", true);
  if (movedGithub.length > 0 || existingUpstream !== undefined) {
    let upstreamMap: YAMLMap;
    if (isNullishNode(existingUpstream)) {
      upstreamMap = new YAMLMap();
      metaMap.set(new Scalar("upstream"), upstreamMap);
    } else if (isMap(existingUpstream)) {
      upstreamMap = existingUpstream;
    } else {
      throw new RegistryError(
        "AUDIT_FAILED",
        "SKILL.md frontmatter 'metadata.upstream' must be a mapping.",
      );
    }
    upstreamMap.flow = false;
    for (const entry of movedGithub) {
      upstreamMap.set(new Scalar(entry.key), entry.value);
    }
    if (upstreamMap.items.length === 0) {
      metaMap.delete("upstream");
    }
  }

  let serialized: string;
  try {
    serialized = doc.toString({ lineWidth: 0 }).replace(/\r?\n$/, "");
  } catch (cause) {
    const detail = cause instanceof Error ? ` ${cause.message}` : "";
    throw new RegistryError("INVALID_ARGUMENT", `Cannot normalize SKILL.md frontmatter.${detail}`, {
      cause,
      hint: "Expand YAML anchors and aliases in SKILL.md frontmatter before running intake.",
    });
  }
  const verified = parseDocument(serialized);
  if (verified.errors.length > 0 || !isMap(verified.contents)) {
    throw new RegistryError(
      "AUDIT_FAILED",
      "Normalized SKILL.md frontmatter failed YAML validation.",
    );
  }

  const normalizedYaml = eol === "\r\n" ? serialized.replaceAll("\n", "\r\n") : serialized;
  return `---${eol}${normalizedYaml}${eol}---${eol}${body}`;
}
