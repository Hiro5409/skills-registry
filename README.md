# skills-registry

`skills-registry` copies personal agent skills from a Git repository's published `main` to the agents you use. It keeps one source for your skills and lets each machine declare what it receives. [mise](https://mise.jdx.dev/) handles the copies.

## Install

With mise 2026.11.8+ and Git on your PATH, install the CLI from GitHub Releases. Builds are published for macOS arm64 and Linux x64 and arm64.

```sh
mise use -g github:Hiro5409/skills-registry
```

## First sync

Use the [example manifest](examples/registry.json) to create a `registry.json`. Set the source URL and skill roots to your repository, then choose the targets and skills for the `personal` profile.

```sh
skills-registry sync --config registry.json --profile personal --dry-run
```

Each skill folder a profile declares belongs to the registry, and the first sync replaces what it holds. Review the planned changes, then run the same command without `--dry-run` to apply them.
