---
name: skills-registry
description: Use when choosing which skills agents receive, configuring generators, investigating unmanaged skills or sync conflicts, setting up machine profiles, or vendoring external skills.
license: MIT
---

# skills-registry

- Inspect generator commands in unfamiliar manifests before running `skills-registry status` or `sync --dry-run`. Both can run code with the user's permissions and access the network.

## Choose a source

- If an app already installs and updates a skill in a target, leave it unmanaged there. A second installer can overwrite updates or create duplicate copies.
  - List the exact folder name in `profiles.<profile>.targets.<target>.unmanaged` to silence its warning. Check `skills` and `sets` for conflicting selections.
  - When switching to an app, preview first. Sync still removes previously managed files you deselect, even if you list the skill under `unmanaged`.
- Keep personal rules in a separate wrapper so the official skill can update independently.
- **Custom** — maintain the skill in the source repo under `skills/custom/`.
- **External** — review upstream instructions and scripts, then vendor a pinned ref into `skills/external/`. Check upstream changes before moving the pin. A wrapper maintained in another repo belongs here too.
- **Generated** — choose `generated:<name>` when the instructions should follow an installed tool. Keep the recipe in the user's manifest and any helper scripts in trusted dotfiles. The generated files go straight from a temporary home to the selected targets.
- **Bundled** — select `skills-registry` to distribute this guide with the CLI.

## Configure a generator

- Inspect the installed tool's help and official docs. Prefer a CLI that exports the skill to a directory you specify in one command. Try it in a temporary HOME and working directory. Check the emitted name, version, extra files and any hooks or links before adopting it.
- Define `generators.<name>` in the manifest. For example, `"rex": {"command": ["rex", "skill", "setup", "--agent", "pi"], "output": ".agents/skills/rex"}` uses Pi setup to avoid agent hooks. Add `generated:rex` to the intended set or target.
- Pass literal arguments. A leading `~/` expands to the user's home. Point `output` at the skill directory relative to temporary HOME. Use a trusted script for renaming, version checks or APIs. Fail on mismatches. Keep installer writes inside temporary HOME.
- Each selected generator runs once per operation. A failure stops sync before pruning.
- For repeated downloads, prefer the tool’s own cache if it works across temporary homes. Otherwise, consider mise’s experimental task cache when the inputs fully determine the output. Keep the cache outside synced dotfiles. On a hit, mise evaluates command inputs and skips the task’s release check.
- Verify that a second run skips the download and changing an input triggers a fresh export. Repeat a failed export to confirm it retries and leaves targets intact.
- To refresh a stale release, move only that generator’s dedicated cache directory aside and preview with `skills-registry sync --dry-run`. Reserve `sync --force` for overwriting local edits.

## Publish and sync

- For custom and external skills, edit the working clone, audit it and publish to `main`. If no clone is configured, ask where to clone it. Use plain skill names for both sources.
- Keep the manifest and generator scripts together in machine configuration. Declare profiles and their targets in the manifest. Each machine selects its own profile and runs `skills-registry sync` locally.
- Treat the published checkout at `~/.local/share/skills-registry` and managed target copies as replaceable. Machine configuration can run scripts from the checkout because pruning never touches it.
- Preview with `skills-registry sync --dry-run`. The first sync replaces the contents of each selected skill folder. Preserve useful local edits before using `--force` to overwrite or remove files.
- Check `skills-registry status` after sync. Review managed file differences under `OUT OF SYNC`. For `UNKNOWN`, inspect the published checkout and preview again.
- Investigate unexpected unmanaged skills even when status is `OK`.
- Use `skills-registry pending` in the working clone for upstream changes and unpublished work.
