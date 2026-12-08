# Scorebug project instructions

## Product scope

- Active leagues are NFL, NBA, and college football. Blades is the only built-in
  scorebug. Historical catalogs may remain for renderer regression coverage.
- Preserve the user's saved teams, custom designs, fantasy lineup, game choices,
  and window preferences. Never invent provider scores, clocks, possession, or
  statistics.
- Supported native desktop is Windows. Desktop browsers and mobile browsers
  remain supported, including Safari and WebKit. Do not restore native macOS
  packaging or platform-specific app behavior.
- Preserve multiple-game floating views, Multiview, Game Center, red-zone edge
  behavior, custom Blades designs, and NFL fantasy alerts.

## Verification

The project asks for full regression checks on every change. Inspect the scripts
in `package.json` and follow `docs/QA.md`. Run applicable unit/data tests, desktop
tests, production build, Chromium QA, and WebKit phone flows. Do not remove,
skip, weaken, or hide valid checks to get a passing result. If the environment
cannot run a browser or native gate, report the precise limitation.

Use the historical renderer matrix where applicable, but distinguish its
synthetic combinations and layout trials from active product choices. Exercise
real workflows for the changed surface, inspect representative screenshots,
and report what was visually inspected. Keep test output and screenshot evidence
under `test-results/qa/`.

Native Windows smoke tests must run on Windows to substantiate OS behavior.
Browser emulation cannot prove native window behavior or physical-device mobile
behavior. Preserve Safari/WebKit browser compatibility checks.

## Engineering and release boundaries

- Keep web and desktop package versions and lockfiles consistent when preparing
  a release. Preserve Windows packaging, updater integrity, release checksums,
  version validation, and native smoke checks.
- Main branch CI verifies browser and Windows builds. Public release publication
  is a separate manual workflow dispatch with its publish input enabled.
- Do not merge changes into `main`, publish a public release, or deploy to
  production without the user's explicit approval. Feature-branch work and local
  verification can continue autonomously.
- Preserve unrelated user files and changes. Keep historical release records
  intact; update current product claims and links to match the active release.

Use plain, concise product copy. Keep the surrounding interface quiet and the
scorebug artwork distinct. Treat live data as untrusted and validate values at
the API and renderer boundaries.
