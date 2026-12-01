# Decisions

- 2026-12-01: The workspace was empty, so v0.2 is implemented as a clean TypeScript/React/Vite PWA rather than a migration. Initial timbres use deterministic Web Audio synthesis while no licensed sample pack is present; the manifest makes this replaceable.
- 2026-12-01: Audio and learner data remain local. Optional research export excludes recorded voice by default. Cloud AI, synchronization, and licensed corpus based expectation analysis remain disconnected or disabled.
- 2026-12-01: Browser APIs are isolated behind audio and recording modules; unsupported microphones do not block other study tracks.
- 2026-12-01: Onboarding age, A4 input bounds, and selectable daily session targets live in `config/onboarding.ts`; the hash includes these values. The defaults are UX bounds because v0.2 does not specify them.
- 2026-12-02: An interrupted AP session is followed by a 12-trial confirmation; scores below 80% return the learner to the relevant feedback stage. These values are configurable in `config/ap.ts`.
- 2026-12-02: VexFlow's core and Bravura font load only with the composer page. The service worker ignores response `Vary` metadata when matching same-origin, bundled app assets so offline requests use the cached copy.
- 2026-12-02: Fading-stage progress is exported with the rest of the local learning log. User voice audio remains excluded from the default export.
