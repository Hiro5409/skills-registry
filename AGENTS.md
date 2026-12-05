# skills-registry

Keep the CLI focused on one-way delivery from a personal skill repository's published `main`.

- Verify the checkout against the published branch before resolving skills, including for previews. Select profiles explicitly so host configuration cannot silently change what gets delivered.
- Delegate acquisition, copying, pruning, and edit detection to public mise commands with isolated, temporary configuration. Keep registry state limited to ownership by real path and record it only after a successful apply and verification. A content match alone cannot establish ownership.
- Keep external intake pinned through `gh skill` to preserve upstream provenance. Leave installer-managed skills and destination permissions with the tools and agents that own them.
- Resolve the bundled `skills-registry` skill from the CLI package for targets that declare it. Keep its name reserved in source repositories so each skill has one owner.
- Keep the manifest schema in code and command details in CLI help. Exercise delivery against a local Git fixture and a temporary HOME so tests stay independent of live agent directories.
