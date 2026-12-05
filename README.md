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

## First sync

Use the [example manifest](examples/registry.json) to create a `registry.json`. Set the source URL and skill roots to your repository, then choose the targets and skills for the `personal` profile.

```sh
skills-registry sync --config registry.json --profile personal --dry-run
```

skills-registry takes over each skill folder a profile declares, and the first sync replaces what it holds. Review the planned changes, then run the same command without `--dry-run` to apply them.
