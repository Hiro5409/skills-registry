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

| Reference              | Source                         | Target folder      |
| ---------------------- | ------------------------------ | ------------------ |
| `code-review`          | Source repo's published `main` | `code-review/`     |
| `skills-registry`      | Bundled with this CLI          | `skills-registry/` |
| `generated:astryx`     | Global Astryx CLI              | `astryx/`          |
| `generated:cua-driver` | Cua Driver release             | `cua-driver/`      |
| `generated:gwscli`     | Google Workspace CLI           | `gwscli/`          |
| `generated:rex`        | Rex CLI                        | `rex/`             |
| `generated:todoist`    | Todoist CLI                    | `todoist/`         |

### Generated skills

Each operation generates one copy per selected tool in a separate temporary home. Only `sync` writes to agent directories. Keep agent hooks in their host applications.

- **Cua Driver** runs `cua-driver skills install` in a temporary home and checks the pack version against `cua-driver --version`. Install the CLI in `~/.local/bin`, a standard Homebrew bin directory, or the system path. Sync, previews and status require access to GitHub Releases.
- **Google Workspace** uses `~/.local/bin/gwscli skills install --dir` to extract the official skill without signing in.
- **Rex** uses `~/.local/bin/rex skill setup --agent pi`. Pi writes the shared skill without installing hooks. The skill reads the installed Rex guide at use time.
- **Todoist** uses the global mise installations of Node.js and `npm:@todoist/cli`. It runs `td skill install universal --local` in a temporary folder. The skill name and directory are `todoist` because td refreshes `todoist-cli/SKILL.md` on upgrade. Back up existing `todoist-cli` copies and remove any direct installation hooks before switching.
- **Astryx** uses its public API as described below.

### Astryx setup

Install Node.js and `npm:@astryxdesign/cli` in the machine's global mise configuration. Pin the same versions across machines when you want matching releases. Confirm that `mise which node` and `mise which astryx` resolve outside a project.

The global Astryx CLI can maintain its own skill and links. Before handing those folders to skills-registry, review and back up any edits. Astryx's `astryx init --user --remove-agents` removes its managed computer skill and links and disables its automatic installation. Run it only if you want that removal. Keep project-specific `astryx-project` skills in their projects.

```sh
skills-registry add generated:astryx --profile personal --target codex
```

For a profile that selects it, `sync`, `sync --dry-run` and `status` each use the installed CLI’s public `@astryxdesign/cli/api` entry to call `init({ to, once: true })` in a temporary home. The API runs without the global CLI’s background installer. All selected targets share that run's output. A missing tool, unavailable API or invalid skill stops the operation before any target changes. A plain `astryx` selects a source repo skill. Each target can select only one of the two.

## First sync

```sh
skills-registry sync --dry-run
```

skills-registry takes over each skill folder a profile declares, and the first sync replaces what it holds. Review the planned changes, then run `skills-registry sync` to apply them.
