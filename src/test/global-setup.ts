import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { stage } from "../../scripts/package.ts";

// The CLI tests run the executable that ships, built for this machine.
export default function setup() {
  const dir = mkdtempSync(join(tmpdir(), "skills-registry-binary-"));
  stage(`${process.platform}-${process.arch}`, dir);
  process.env.SKILLS_REGISTRY_TEST_BINARY = join(dir, "skills-registry");
  return () => rmSync(dir, { recursive: true, force: true });
}
