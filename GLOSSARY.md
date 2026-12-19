# skills-registry

One-way sync of personal agent skills from each profile's declared sources to the folders agents read them from.

## Repositories

**Source repo**:
The Git repository that holds the owner's skills. Only its published `main` is synced.
_Avoid_: skills repository, canonical repository, personal skill repository

**Upstream**:
The third-party repository an external skill is vendored from.
_Avoid_: source, origin

**Published checkout**:
The local clone of the source repo's published `main` that sync reads from.
_Avoid_: delivery checkout, cache, mirror

**Working clone**:
A local clone of the source repo where the owner edits, vendors, and audits skills before publishing them.
_Avoid_: local repo, authoring clone

## Skills

**Custom skill**:
A skill written in the source repo.

**External skill**:
A skill vendored from an upstream at a pinned ref, with its provenance recorded.
_Avoid_: imported skill, adopted skill

**Bundled skill**:
The `skills-registry` skill that ships with the CLI.
_Avoid_: self-skill, reserved skill

**Generated skill**:
A skill produced by a command the manifest specifies.

**Managed skill**:
A skill that skills-registry syncs to a target. After the profile drops it, the skill remains managed until sync removes it.
_Avoid_: delivered copy, destination copy

**Unmanaged skill**:
A skill in a target that skills-registry leaves to its installer. A profile can identify expected unmanaged skills to silence warnings about them.
_Avoid_: external skill, generated skill

**Local edit**:
A change made to a managed skill in its target after the last sync.
_Avoid_: edited copy

## Manifest

**Manifest**:
The file that declares the source repo, targets, generators, sets, and profiles.
_Avoid_: config, registry

**Target**:
A folder agents read skills from. It can contain both managed and unmanaged skills.
_Avoid_: destination, agent

**Skill reference**:
A selection that identifies a skill and its source. Two references can name the same skill in different sources, but each target folder has one owner per skill.

**Set**:
A named list of skill references declared together.
_Avoid_: group, bundle

**Profile**:
The skills to sync and the unmanaged skills to expect in each target on one kind of machine.
_Avoid_: environment, host

## Operations

**Sync**:
Bringing managed skills in line with the selected profile, including removing skills the profile no longer selects.
_Avoid_: deliver, copy, distribute, install

**Vendor**:
Copying an external skill from its upstream at a pinned ref into the source repo, or moving its pin.
_Avoid_: intake, adopt, import

**Out of sync**:
The managed skills in a target differ from the selected profile. This includes missing files and files awaiting removal.
_Avoid_: drift, outdated

**Outdated**:
An external skill whose contents have changed or disappeared upstream since its pinned revision.
_Avoid_: out of sync

**Unpublished work**:
Changes in the source repo that are not on its published `main` yet.
