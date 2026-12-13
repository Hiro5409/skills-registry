# skills-registry

Keep the CLI focused on one-way sync from the sources a profile declares. [GLOSSARY.md](GLOSSARY.md) holds the domain language; use it in code, help, and docs.

- Keep the published checkout at `~/.local/share/skills-registry`: machines run scripts from it because pruning never touches it. Verify it against the published branch before resolving skills, including for previews. Select profiles explicitly so host configuration cannot silently change what gets synced.
- Delegate acquisition, copying, pruning, and edit detection to public mise commands with isolated, temporary configuration. mise's state is the only sync record: a skill folder a profile declares is a managed skill, so the first sync takes over whatever it holds, and local edits stop the sync until forced.
- Vendor external skills through `gh skill` at a pinned ref to preserve upstream provenance. Leave unmanaged skills and target permissions with the tools and agents that own them.
- Resolve the bundled `skills-registry` skill from the CLI package for targets that declare it. Keep its name reserved in the source repo so each skill has one owner.
- Generate each selected skill once in its own temporary home with the machine's tools. Keep generation separate from target writes and stop before pruning if generation fails.
- Keep the manifest schema in code and command details in CLI help. Exercise sync against a local Git fixture and a temporary HOME whose targets already hold copies, so tests stay independent of live agent directories and still meet a lived-in machine.
