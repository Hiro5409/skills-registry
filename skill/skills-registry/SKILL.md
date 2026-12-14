---
name: skills-registry
description: Use when configuring generators, choosing which personal skills each target receives, syncing them across machines, investigating sync conflicts, or vendoring external skills into the source repo.
license: MIT
---

# skills-registry

- Review unfamiliar manifests for executable commands before running `skills-registry status`. It names this machine's profile, manifest, source repo, and working clone, and shows drift.

## Choose a source

Choose by where updates come from. Keep personal rules in a separate wrapper so the official skill can update independently.

- **Custom** — maintain the skill in the source repo under `skills/custom/`.
- **External** — review upstream instructions and scripts, then vendor a pinned ref into `skills/external/`. Check upstream changes before moving the pin. A wrapper maintained in another repo belongs here too.
- **Generated** — choose `generated:<name>` when the instructions should follow an installed tool. Keep the recipe in the user's manifest and any helper scripts in trusted dotfiles. The generated files go straight from a temporary home to the selected targets.
- **Bundled** — select `skills-registry` to distribute this guide with the CLI.

## Configure a generator

- Inspect the installed tool's help and official docs. Prefer a one-shot export with a destination flag. Try it in a temporary HOME and working directory. Check the emitted name, version, extra files and any hooks or links before adopting it.
- Define `generators.<name>` in the manifest. For example, `"rex": {"command": ["rex", "skill", "setup", "--agent", "pi"], "output": ".agents/skills/rex"}` uses Pi setup to avoid agent hooks. Add `generated:rex` to the intended set or target.
- Pass literal arguments. A leading `~/` expands to the user's home. Point `output` at the skill directory relative to temporary HOME. Use a trusted script for renaming, version checks or APIs. Fail on mismatches. Keep installer writes inside temporary HOME.
- Review commands before running even status or previews on an unfamiliar manifest. They run with user privileges and may access the network. Each selected generator runs once per operation. A failure stops sync before pruning.

## Publish and sync

- For custom and external skills, edit the working clone, audit it and publish to `main`. If no clone is configured, ask where to clone it. Use plain skill names for both sources.
- Keep the manifest and generator scripts together in machine configuration. Select a profile per machine and declare its targets. Leave unmanaged skills with their installer.
- Treat the published checkout at `~/.local/share/skills-registry` and managed target copies as replaceable. Machine configuration can run scripts from the checkout because pruning never touches it.
- Preview changes before applying them. Declaring a skill for a target makes that folder a managed skill, and the first sync replaces what it holds. Sync stops when a managed skill has local edits, including one it would remove; compare it with the source, carry useful edits back, then rerun with `--force`.
- Check `skills-registry status` after sync. Consult `skills-registry --help` and subcommand help for usage.
