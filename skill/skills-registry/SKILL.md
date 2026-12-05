---
name: skills-registry
description: Use when choosing which personal skills an agent receives, syncing them across machines, investigating delivery conflicts, or adopting or updating external skills in the canonical repository.
license: MIT
---

# skills-registry

- The personal skills repository's published `main` is the source of truth. Make changes in that repository and sync after publication. Treat destination copies and the delivery checkout at `~/.local/share/skills-registry` as disposable; machine configuration may run scripts from that checkout, since pruning never touches it. Carry useful local edits back to the source before replacing them.
- Choose the profile for the intended machine and declare which agents receive each skill. Keep skills installed by another tool under that tool's ownership. Declare the bundled `skills-registry` skill where agents need this workflow.
- Preview changes before applying them. Declaring a skill for a target hands that folder to the registry, and the first sync replaces what it holds. Sync stops when a delivered copy was edited, or when an edited copy would be removed; compare it with the source, carry useful edits back, then rerun with `--force`.
- Review an external skill's instructions and scripts before adopting it. Use pinned intake in the canonical repository to retain provenance. Review upstream changes before updating the pin and keep local adaptations in a separate custom skill.
- Audit the canonical repository before publication and check delivery status afterward. Read `skills-registry --help` and the relevant subcommand's help for usage.
