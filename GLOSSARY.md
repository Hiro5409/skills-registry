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
A skill produced once per operation by a command the user declares in the manifest. The generator defines the command and the output directory relative to its temporary home.

**Managed skill**:
A skill folder in a target that a profile declares. skills-registry owns it and replaces whatever it held.
_Avoid_: delivered copy, destination copy

**Unmanaged skill**:
A skill folder in a target that a profile does not declare. skills-registry leaves it alone.
_Avoid_: installer-managed skill

**Local edit**:
A change made to a managed skill in its target after the last sync.
_Avoid_: edited copy, drift

## Manifest

**Manifest**:
The file that declares the source repo, targets, generators, sets, and profiles.
_Avoid_: config, registry

**Target**:
A folder agents read skills from.
_Avoid_: destination, agent

**Skill reference**:
A selection that identifies a skill and its source. Two references can name the same skill in different sources, but each target folder has one owner per skill.

**Set**:
A named list of skill references declared together.
_Avoid_: group, bundle

**Profile**:
What one kind of machine receives: the sets and skills for each target.
_Avoid_: environment, host

## Operations

**Sync**:
Making each target match its declared skills, including removing managed skills a profile no longer declares.
_Avoid_: deliver, copy, distribute, install

**Vendor**:
Copying an external skill from its upstream at a pinned ref into the source repo, or moving its pin.
_Avoid_: intake, adopt, import

**Drift**:
A target that differs from its declared skills.
_Avoid_: using it for upstream changes

**Outdated**:
An external skill whose upstream has moved past its pin.
_Avoid_: upstream drift

**Unpublished work**:
Changes in the source repo that are not on its published `main` yet.
