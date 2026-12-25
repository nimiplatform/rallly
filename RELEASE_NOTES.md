# Release Notes — Rallly 4.18.2

- Delivered Rallly Companion (adapted from `lukevella/rallly`, AGPL-3.0-or-later) as a Nimi Native Desktop client (`windows-x86_64`, `macos-aarch64`) connecting directly to self-hosted Rallly v4+ servers (or Rallly Cloud Pro spaces) over the official OpenAPI v1 REST API.
- Protected Space API keys via Electron `safeStorage` (never stored in plaintext, with session-only memory fallback) and an origin-allowlisted main-process proxy supporting live poll and vote inspection, shareable voting links, explicitly confirmed poll creation, scheduling, deletion, and `.ics` calendar invite export.
- Adopted Nimi App Shell 0.28.0, SDK 0.27.1, Kit 0.27.0, and App Tools 0.18.1 with canonical `snapshot.revoked` and per-view `snapshot.view.viewKey` isolation and an on-demand **AI Scheduling Assistant** (`scheduler` slot) for consensus summaries, confirmation drafts, and review-before-create poll drafting.
- Version bumped from `4.18.0` to `4.18.1` for the Nimi Desktop release to avoid colliding with the existing upstream `v4.18.0` Git tag.
- Release 4.18.2: configured dedicated Apple Silicon macOS build workflow and upgraded `@nimiplatform/app-tools` to `0.18.4` for dual-platform desktop packaging.
