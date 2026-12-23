# 11. Stage an explicit marketplace package

Status — Accepted for local evaluation. Extends [0007](0007-proof-before-release.md)
and [0008](0008-apache-2-only.md).

## Context

The repository contains development tests and generators. Loading a Mod
from a working folder can also generate machine-specific declarations.
A local directory marketplace can read directly from source, so a test
using that directory alone can miss a broken cached installation.

## Decision

Keep the catalog in `.claude-plugin/marketplace.json`. Its name is
`abstract-dex-relay`. Keep `relay` as both the catalog entry and plugin
name so the skill and permission-checked tool identifiers remain stable.
Declare the version only in the plugin manifest. Limit the host engine
range to the exact builds accepted at runtime. Staging checks that the
manifest and runtime list agree. Test each build separately.

Build a clean tree by copying an explicit list of files to a new directory.
Copy the repository's single license into the package so it survives
installation. Test the staged candidate through a local Git clone and
isolated profiles. Restrict that Git transport to local files. Inspect
the installed bytes and run the simulator on a copy.

## Consequences

Adding a runtime file requires updating the staging list. A packaged
evaluation preserves the synthetic folder guard and normal permissions.
No general-project activation, remote publishing or tagging is part of
staging. See the [remaining gates](../phase6.md).
