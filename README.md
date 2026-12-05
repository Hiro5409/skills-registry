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

`skills-registry` syncs personal agent skills one way from a Git repository's published `main` to the folders your agents read. It keeps one source for your skills and lets each machine declare what it receives. [mise](https://mise.jdx.dev/) does the copying.

## Install

With mise 2026.11.8+ and Git on your PATH, install the CLI from GitHub Releases. Builds are published for macOS arm64 and Linux x64 and arm64.

```sh
mise use -g github:Hiro5409/skills-registry
```

## Set up a machine

Create the manifest at `~/.config/skills-registry/registry.json` from the [example](examples/registry.json): set the source URL and skill roots to your repository, then choose the targets and skills for each profile.

Select the machine's profile in its environment. On a machine where you edit skills, also point to the working clone of your source repo:

```sh
export SKILLS_REGISTRY_PROFILE=personal
export SKILLS_REGISTRY_REPO=~/src/skills
```

`skills-registry status` shows the profile, manifest, source repo and working clone in use.

## First sync

```sh
skills-registry sync --dry-run
```

skills-registry takes over each skill folder a profile declares, and the first sync replaces what it holds. Review the planned changes, then run `skills-registry sync` to apply them.
