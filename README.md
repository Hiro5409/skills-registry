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

## Read the status

`skills-registry status` shows the profile, manifest, source repo and working clone in use. It checks the published checkout before running selected generators and comparing managed skills.

- `OK` means the managed skills match the profile.
- `OUT OF SYNC` means managed files differ, are missing or await removal.
- `UNKNOWN` means the published checkout is missing or out of date, so the comparison could not run. Use `skills-registry sync --dry-run` to refresh the checkout and preview changes.

`OUT OF SYNC` and `UNKNOWN` exit with code 1. Warnings leave the exit code unchanged.

### Unmanaged skills

`status` warns about unmanaged skills, including links to skill folders. If an app updates its own skill, list its exact folder name under `unmanaged` for that profile and target. The [example manifest](examples/registry.json) sets `profiles.personal.targets.claude.unmanaged` to `["editor"]`. Other targets and profiles still warn about unexpected copies.

A skill listed under `unmanaged` can be absent. Listing it silences the warning and leaves installation and updates to the app. Selecting it for the same folder through `skills` or `sets` is a manifest error.

When handing a skill over to an app, preview the change first. Sync removes previously managed files that the profile no longer selects, even if you list the name under `unmanaged`.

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

#### Reusing downloaded skills

If a generator repeatedly downloads the same release, check whether the tool can reuse its own cache across temporary homes. Otherwise, a wrapper can use [mise’s experimental task cache](https://mise.jdx.dev/tasks/caching.html) when the inputs fully determine the output.

Pass a dedicated cache directory such as `~/.cache/skills-registry/example` to the wrapper as a command argument. Set `MISE_TASK_CACHE_DIR` to that path and run the task with `--task-cache local-only`. Keep secrets out of cached files and logs.

- Include the export script in `sources`, the skill directory under temporary HOME in `outputs`, and the CLI version command in `cache.command_inputs`.
- Verify the downloaded release inside the task and exit nonzero on a mismatch. On a cache hit, mise runs the version command to compute the key, then restores the files without running the export script or repeating its release check. The registry still validates the restored skill’s name, description and file types.

If the publisher replaces a release under the same version, move the generator’s dedicated cache directory aside, then run `skills-registry sync --dry-run` to fetch a fresh copy. Review the changes before running `skills-registry sync`. The registry’s `sync --force` can overwrite local edits and does not refresh the cache.

## First sync

```sh
skills-registry sync --dry-run
```

The first sync takes over each skill folder selected through `skills` or `sets` and replaces its contents. Review the preview, then run `skills-registry sync` to apply the changes.
