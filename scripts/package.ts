import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const platforms = ["darwin-arm64", "linux-x64", "linux-arm64"];

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

// The executable finds its bundled skill next to itself, so an install is this folder as is.
export function stage(platform: string, dir: string) {
  run("bun", [
    "build",
    "src/main.ts",
    "--compile",
    `--target=bun-${platform}`,
    "--no-compile-autoload-dotenv",
    "--no-compile-autoload-bunfig",
    `--outfile=${join(dir, "skills-registry")}`,
  ]);
  cpSync(join(root, "skill", "skills-registry"), join(dir, "skill", "skills-registry"), {
    recursive: true,
  });
  copyFileSync(join(root, "LICENSE"), join(dir, "LICENSE"));
}

if (import.meta.main) {
  const outDir = resolve(process.argv[2] ?? "dist");
  mkdirSync(outDir, { recursive: true });
  for (const platform of platforms) {
    const dir = mkdtempSync(join(tmpdir(), "skills-registry-package-"));
    try {
      stage(platform, dir);
      run("tar", [
        "-czf",
        join(outDir, `skills-registry-${platform}.tar.gz`),
        "-C",
        dir,
        ...readdirSync(dir),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
