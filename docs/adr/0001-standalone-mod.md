# 1. Standalone TypeScript Mod and skill

Status — Accepted, 2026-12-18

## Context

A terminal monitor is useful for people inspecting many sessions. An agent
needs lifecycle access inside its own session. Requiring a separate binary
would couple those two products and duplicate host state.

## Decision

Build Relay as a separate Claude Code plugin. Use strict TypeScript for the
Mod and a skill for the handoff procedure. Use native APIs, with zero runtime
npm dependencies. Keep transition rules separate from host calls. Development
tooling may support type-checking, testing and packaging.

## Consequences

One installation can deliver the integration. Rust through WebAssembly or
a native helper would introduce a second build and a language boundary.
There is no current computation that warrants either. Relay depends on
Claude Code's Mod API and needs build-specific compatibility checks.
