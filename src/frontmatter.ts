import { parseDocument } from "yaml";

export const FRONTMATTER_RE = /^---(\r?\n)([\s\S]*?)\r?\n---\r?\n/;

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

export function invalidSkillFields(metadata: Record<string, unknown>): string[] {
  return ["name", "description"].filter((key) => {
    const value = metadata[key];
    return typeof value !== "string" || !value.trim();
  });
}
