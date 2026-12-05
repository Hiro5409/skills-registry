---
name: skills-registry
description: Use when choosing which personal skills an agent receives, syncing them across machines, investigating delivery conflicts, or adopting or updating external skills in the canonical repository.
license: MIT
---

# skills-registry

- The personal skills repository's published `main` is the source of truth. Make changes in that repository and sync after publication. Treat destination copies and the delivery checkout as disposable. Carry useful local edits back to the source before replacing them.
- Choose the profile for the intended machine and declare which agents receive each skill. Keep skills installed by another tool under that tool's ownership. Declare the bundled `skills-registry` skill where agents need this workflow.
- Preview changes before applying them. For a conflict, inspect the reported destination and compare it with the source. A failed sync can leave partial copies, so inspect them on retry too. Preserve useful files and confirm which folders can be replaced before forcing an overwrite.
- Review an external skill's instructions and scripts before adopting it. Use pinned intake in the canonical repository to retain provenance. Review upstream changes before updating the pin and keep local adaptations in a separate custom skill.
- Audit the canonical repository before publication and check delivery status afterward. Read `skills-registry --help` and the relevant subcommand's help for usage.
