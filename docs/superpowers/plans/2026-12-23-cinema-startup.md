# Cinema and startup splash Implementation Plan

**Goal:** Implement the approved mobile/web cinema feature and Render-aware startup.
**Architecture:** Independent cinema metadata endpoint + existing UI; local startup overlay, readiness signal and static launcher with PWA cache, Android native loading overlay.
**Tech Stack:** Node/Express, React, CSS, vanilla browser JS, Android Java.
**Spec:** docs/superpowers/specs/2026-12-23-cinema-startup-design.md

## Constraint and review focus
- No hardcoded token, no fabricated online availability or actual showtimes, no automatic autoplay.
- Never report ready on generic HTTP 200 HTML, transient 429 or failed requests; no synthetic 100% while waiting.
- Keep film id/type routing, back, share, existing HLS, saved films, and old domain storage.
- Android APK update must retain package/signature; no signing key available is a release blocker, not proof of installed behavior.
- New first-visit launcher requires hosting independent of sleeping backend.

## Task 1: Cinema
- [ ] Write failing tests for region/language mapping, token absence, official trailer preference, cache/errors and UI routing.
- [ ] Run tests (red).
- [ ] Implement optional TMDB backend with 6-hour caching and labeled cinema data; reuse existing cinema catalog, detail rendering and trailer UI; preserve existing playback paths.
- [ ] Run focused tests and full suite; build and check mobile/desktop UI.
- [ ] Commit isolated cinema changes.

## Task 2: Startup
- [ ] Write failing tests for readiness, progress cap, offline/timeout/retry, PWA cache and native splash lifecycle.
- [ ] Run tests (red).
- [ ] Implement inline startup splash and content-ready handoff; static launcher separate from backend, same old destination origin; use native overlay before remote Android navigation.
- [ ] Run focused tests and full suite; verify browser cold/warm mock and Android compile if available.
- [ ] Commit isolated startup changes.

## Task 3: Integration
- [ ] Integrate both feature commits on feat/cinema-startup-splash from main, resolve shared-file changes.
- [ ] Inspect diff and verify full CI-equivalent build and tests; smoke real local entry points using controlled data.
- [ ] Push feature branch, create PR, wait CI, merge main on green checks; verify merged commit and Render deployment separately.
- [ ] Report live/config/release distinctions and any pending setup.
