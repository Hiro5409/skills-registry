import { toJsonSchema } from "@valibot/to-json-schema";
import * as v from "valibot";

const IdentifierSchema = v.pipe(
  v.string(),
  v.regex(/^[a-z][a-z0-9_-]*$/, "Must match ^[a-z][a-z0-9_-]*$"),
);

const SkillNameSchema = v.pipe(
  v.string(),
  v.regex(/^[a-z0-9][a-z0-9._-]*$/, "Must match ^[a-z0-9][a-z0-9._-]*$"),
);

const HomeOrAbsPathSchema = v.pipe(v.string(), v.regex(/^(~\/|\/).+$/, "Must start with ~/ or /"));

const RelativeRootSchema = v.pipe(
  v.string(),
  v.minLength(1),
  v.regex(/^(?!\/)(?!~\/)(?!.*\.\.(?:\/|$)).+$/, "Must be a clean relative path"),
);

const OsSchema = v.picklist(["macos", "linux"]);
const OsListSchema = v.pipe(v.array(OsSchema), v.minLength(1));

const SourceSchema = v.strictObject({
  url: v.pipe(v.string(), v.minLength(1)),
  roots: v.pipe(v.array(RelativeRootSchema), v.minLength(1)),
  checkout: v.optional(HomeOrAbsPathSchema),
});

const TargetSchema = v.strictObject({
  path: HomeOrAbsPathSchema,
  os: v.optional(OsListSchema),
});

const SkillSetSchema = v.strictObject({
  os: v.optional(OsListSchema),
  skills: v.array(SkillNameSchema),
});

const ProfileTargetSchema = v.strictObject({
  os: v.optional(OsListSchema),
  sets: v.optional(v.array(IdentifierSchema)),
  skills: v.optional(v.array(SkillNameSchema)),
  exclude: v.optional(v.array(SkillNameSchema)),
});

const ProfileSchema = v.strictObject({
  os: v.optional(OsListSchema),
  source_url: v.optional(v.pipe(v.string(), v.minLength(1))),
  targets: v.record(IdentifierSchema, ProfileTargetSchema),
});

export const ManifestSchema = v.strictObject({
  $schema: v.optional(v.pipe(v.string(), v.minLength(1))),
  schema_version: v.literal(1),
  source: SourceSchema,
  targets: v.record(IdentifierSchema, TargetSchema),
  sets: v.optional(v.record(IdentifierSchema, SkillSetSchema), {}),
  profiles: v.record(IdentifierSchema, ProfileSchema),
});

export type TargetOs = v.InferOutput<typeof OsSchema>;
export type Manifest = v.InferOutput<typeof ManifestSchema>;

export function buildManifestJsonSchema() {
  return toJsonSchema(ManifestSchema, {
    target: "draft-2020-12",
    typeMode: "input",
    errorMode: "throw",
  });
}
