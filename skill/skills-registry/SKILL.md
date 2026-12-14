---
name: skills-registry
description: Use when choosing which personal skills each target receives, syncing them across machines, investigating sync conflicts, or vendoring external skills into the source repo.
license: MIT
---

# skills-registry

- Run `skills-registry status` first. It names this machine's profile, manifest, source repo, and working clone, and shows drift.
- Custom and vendored skills come from the source repo's published `main`. Edit skills in the working clone and sync after publication. When no working clone is set, ask the user where to clone the source repo before editing. Treat managed skills in targets and the published checkout at `~/.local/share/skills-registry` as disposable; machine configuration may run scripts from that checkout, since pruning never touches it. Carry useful local edits back to the working clone before replacing them.
- Choose the profile for the intended machine and declare which targets receive each skill. Leave unmanaged skills to the tool that installed them. Declare the bundled `skills-registry` skill where agents need this workflow.
- Use `generated:cua-driver` for the official skill pack matching the installed Cua Driver CLI. Keep wrappers separate. Each operation downloads the pack from GitHub Releases.
- Use `generated:gwscli` for the official Google Workspace skill packaged in `~/.local/bin/gwscli`.
- Use `generated:rex` for the Rex CLI guide and `generated:todoist` for the installed td CLI. Preserve Rex hooks. Retire direct `todoist-cli` installs after checking for edits. The registry distributes that skill as `todoist` to avoid td overwriting it on upgrade.
- Use `generated:astryx` for the computer-wide skill from the global mise installation. Check for Astryx-managed copies and links before taking ownership. Keep `astryx-project` in its project.
- Preview changes before applying them. Declaring a skill for a target makes that folder a managed skill, and the first sync replaces what it holds. Sync stops when a managed skill has local edits, including one it would remove; compare it with the source, carry useful edits back, then rerun with `--force`.
- Review an external skill's instructions and scripts before vendoring it. Vendor it at a pinned ref to retain provenance. Review upstream changes before moving the pin and keep local adaptations in a separate custom skill.
- Audit the working clone before publication and check sync status afterward. Read `skills-registry --help` and the relevant subcommand's help for usage.
