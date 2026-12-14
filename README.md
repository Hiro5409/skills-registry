<p align="center">
  <img src="./assets/skills-registry-hero.png" alt="skills-registry" width="100%">
</p>

<h1 align="center">skills-registry</h1>

<p align="center">
  <a href="https://github.com/Hiro5409/skills-registry/releases/latest">
    <img src="https://img.shields.io/github/v/release/Hiro5409/skills-registry" alt="Latest release">
  </a>
  <a href="https://github.com/Hiro5409/skills-registry/actions/workflows/ci.yml">
    <img src="https://github.com/Hiro5409/skills-registry/actions/workflows/ci.yml/badge.svg" alt="CI">
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT">
  </a>
</p>

`skills-registry` syncs personal agent skills to the folders your agents read. Each machine selects a profile that declares skills from published `main`, the CLI package, or a local generator. [mise](https://mise.jdx.dev/) does the copying.

## Install

With mise 2026.11.8+ and Git on your PATH, install the CLI from GitHub Releases. Builds are published for macOS arm64 and Linux x64 and arm64.

```sh
mise use -g github:Hiro5409/skills-registry
```

## Set up a machine

Create the manifest at `~/.config/skills-registry/registry.json` from the [example](examples/registry.json): set `repository.url` and `repository.roots`, then choose the targets and skills for each profile. A profile can override the URL with `repository_url`.

Select the machine's profile in its environment. On a machine where you edit skills, also point to the working clone of your source repo:

```sh
export SKILLS_REGISTRY_PROFILE=personal
export SKILLS_REGISTRY_REPO=~/src/skills
```

`skills-registry status` shows the profile, manifest, source repo and working clone in use.

## Choose skills

Use the same references in a set or a target's `skills` list.

| Reference           | Source                              | Target folder      |
| ------------------- | ----------------------------------- | ------------------ |
| `code-review`       | Source repo's published `main`      | `code-review/`     |
| `skills-registry`   | Bundled with this CLI               | `skills-registry/` |
| `generated:example` | Manifest entry `generators.example` | `example/`         |

### Generated skills

Use a generator when the skill should follow a locally installed tool. Put the recipe in your trusted machine configuration. A generator runs with your user permissions, including during `status` and `sync --dry-run`. Inspect commands and scripts before using a manifest from someone else.

For example, if an installer writes `.agents/skills/rex` under its home directory, add this top-level field to the manifest:

```json
{
  "generators": {
    "rex": {
      "command": ["rex", "skill", "setup", "--agent", "pi"],
      "output": ".agents/skills/rex"
    }
  }
}
```

Select `generated:rex` in a set or target. A plain `rex` selects the repository copy. Each target can select only one source per skill.

- `command` is an executable followed by literal arguments. A leading `~/` in any argument expands to your home before execution. There is no shell interpolation. Use an absolute executable path or install it in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin` or `/bin`.
- Each selected generator runs once per operation with a private temporary working directory, HOME and TMPDIR. The environment includes PATH, CI=1 and DO_NOT_TRACK=1. Commands have 30 seconds to finish. Temporary directories keep ordinary installer writes separate but cannot sandbox code.
- `output` names a directory relative to that temporary home. Use ordinary path components without `.` or `..`. The tree must contain only regular files and directories. Its SKILL.md needs a matching name and a nonempty description.
- For version checks, renaming or API calls, use a script you maintain, such as `["/bin/sh", "~/.config/skills-registry/generators/example.sh"]`. Keep it outside the published checkout. Exit nonzero if the result cannot be trusted.
- Generation may need network access. A failed command or invalid result stops the operation before copying or pruning. All selected targets share the same result. Only `sync` writes to targets.

## First sync

```sh
skills-registry sync --dry-run
```

skills-registry takes over each skill folder a profile declares, and the first sync replaces what it holds. Review the planned changes, then run `skills-registry sync` to apply them.
