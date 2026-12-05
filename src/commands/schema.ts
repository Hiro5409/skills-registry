import { define } from "gunshi";

import { buildManifestJsonSchema } from "../manifest/schema.ts";
import { assertNoPositionals } from "./args.ts";

export const schemaCommand = define({
  name: "schema",
  description: "Print the generated JSON Schema (Draft 2020-12) for registry.json",
  run: (ctx) => {
    assertNoPositionals(ctx);
    return JSON.stringify(buildManifestJsonSchema(), null, 2);
  },
});
