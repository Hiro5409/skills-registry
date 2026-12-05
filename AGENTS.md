# skills-registry

Keep the CLI focused on one-way delivery from a personal skill repository's published `main`.

- Keep the checkout at `~/.local/share/skills-registry`: machines run scripts from it because pruning never touches it. Verify it against the published branch before resolving skills, including for previews. Select profiles explicitly so host configuration cannot silently change what gets delivered.
- Delegate acquisition, copying, pruning, and edit detection to public mise commands with isolated, temporary configuration. mise's state is the only delivery record: a skill folder a profile declares belongs to the registry, so the first sync takes over whatever it holds, and edits made after delivery stop the sync until forced.
- Keep external intake pinned through `gh skill` to preserve upstream provenance. Leave installer-managed skills and destination permissions with the tools and agents that own them.
- Resolve the bundled `skills-registry` skill from the CLI package for targets that declare it. Keep its name reserved in source repositories so each skill has one owner.
- Keep the manifest schema in code and command details in CLI help. Exercise delivery against a local Git fixture and a temporary HOME whose targets already hold copies, so tests stay independent of live agent directories and still meet a lived-in machine.
