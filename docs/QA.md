# Browser checks

These checks run the actual Scorebug pages and SVG renderer in a browser. Every matchup score, clock, race gap and classification position in this suite is synthetic test data, not a reported sporting result. Team and competitor identities come from the audited league directories; the fixed Formula 1 grid additionally keeps the Kimi Antonelli regression. Controlled scores and API failures make results repeatable without needing a real game to be on.

## Run them

Use the Node version declared in `package.json`, then install the locked dependencies and both browsers:

```sh
npm ci
npx playwright install --with-deps chromium webkit
```

Run the complete Chromium checks and the phone checks in WebKit:

```sh
npm run qa
npm run qa:mobile
```

The server starts inside the test process on a free local port. You do not need to run `npm start` separately.

Useful smaller commands:

```sh
npm run qa:matrix
npm run qa:flows
node scripts/qa-scorebug.mjs --suite matrix --browser chromium --passes 1 --case-limit 180 --output /tmp/scorebug-qa-diagnostic
```

`--case-limit` is a diagnostic option. Its report is labelled as a partial run and cannot replace the release checks. Release commands repeat the entire suite three times. A missing browser, missing audited directory, exception, failed assertion, or unexpected browser error produces a failing exit status; it is not counted as a pass.

Normally, use the Playwright browser installed above. `SCOREBUG_QA_CHROMIUM_EXECUTABLE` can point to a separately installed Chromium for a local environment where the browser download is blocked. The report records that override and the actual browser version. Release CI installs the normal Playwright browsers.

## What the counts mean

The full historical renderer regression matrix has **30 league fixtures × 84 catalog designs × 2 orientations × 3 complete passes = 15,120 cases**. This exercises the full renderer library even though the app currently exposes only NFL, NBA, college football, and Blades. Every case is rendered at three widths, for **45,360 layout trials**:

| Orientation | Widths |
| --- | --- |
| Normal | 600, 420, 300 pixels |
| Side | 160, 144, 112 pixels |

All three passes repeat the same combinations and widths. A pass is not just a different screen size.

The browser measures real layout after loading the bundled fonts. It checks game, league, style and orientation identifiers; SVG references; keyboard-accessible detail targets; finite geometry; text staying within the SVG; score, clock and sport-specific situation labels; classification order; critical logo/score/caption/possession/name/gap overlaps; and timeout corners staying inside visible team panels. Logo checks use the visible artwork bounds. Text overlap checks use actual glyph measurements, so empty font padding is not mistaken for a collision. Critical text colors are checked against the actual painted background, with outlined text handled separately.

The interaction suite uses actual controls to select NFL, NBA, and college football, and confirms Blades is the only selectable built-in scorebug in Chromium and WebKit. Animation demos are exercised in Styles over the matching Blades preview. Both engines also check that older league and style links fall back to the current choices. The exhaustive historical renderer matrix runs in Chromium. Reports count renders, workflows, and assertions individually.

Each pass also covers team and league favorites, global search, saved settings, shared pop-out preferences, side layout, the full historical racing grid, Game Center, supported sports' demo menus, animation entry and exit, failed feeds, stale snapshots, recovery, and listener/timer stability. It saves and reloads a custom design, exports and reimports its JSON, then adds four NFL/NBA/college football games to the floating snap and verifies each feed can refresh. All demo kinds must enter and complete a real CSS exit. Natural timeout is checked separately without shortening its hold.

Rapid real selections and immediate reloads also check the shared URL updater in settings, Game Center and pop-outs. The related unit tests cover Safari history throttling, explicit shared links and cache-quota recovery. User choices can evict only the disposable directory and scoreboard caches when an actual quota error occurs; blocked storage still reports a failed save.

A delayed-navigation regression holds the actual Game Center reload response while the outgoing page updates its URL after each game change. The reloaded page must keep the newest saved selection, including when more than one URL update happens during the delay. A fresh shared link must still open the selection in that link.

An image-failure scenario aborts the actual remote logo requests, checks that the broken image is hidden and replaced by a readable abbreviation, then verifies that a fresh successful image load removes the fallback. The successful response in that scenario uses the app icon as a PNG fixture; it proves loading recovery, not the accuracy of an external crest. Bundled real logos are separately decoded. Contact-sheet reports record which external images loaded and which show text replacements.

A separate favorite-removal check holds a real logo request and first requires the page to finish loading while that image is still pending. It presses Remove, then fails the image request. The button must keep its exact bounds and the original pointer release must remove the favorite. The check also verifies a second removal and saved preferences after a reload; its diagnostics retain scroll and layout measurements if the gesture fails. Decorative favorite logos load independently of the page so a slow logo cannot postpone reload scroll restoration until the middle of a click.

The team-search corpus is in `tests/fixtures/directory-audit/`. The report lists the source coverage and number of available teams or competitors for each league. Every available name is searched globally and within its league using the real browser search module. The UI adds a representative favorite from each of the three supported leagues. An event entrant list is not called a complete worldwide athlete directory, and an empty provider directory is not filled with invented entrants for this coverage count.

## Multiview

Desktop checks add games from Watch, verify separate scorebugs, and reload the saved Multiview board. The snapped floating window also saves four games from multiple supported leagues, lays them out at a compact size, and refreshes their independent league feeds. Game Center checks follow a possession change and the home-color fallback. Phone checks use portrait and landscape viewports, including a small 320 × 568 screen and its landscape counterpart. They exercise four independent cards, saved choices, remove/add, hiding controls, keyboard recovery, dimming, pooled polling, page hide/show, and visibility changes.

Quiet landscape is checked for all four cards fitting on the screen. A short portrait display may scroll vertically to keep the cards readable; the checks still reject horizontal overflow and content escaping its card.

Wake Lock and Fullscreen permission outcomes are simulated through browser API mocks so success, denial, unsupported APIs, operating-system release, pause and resume can all be tested every time. The report does not claim those mocks prove that an actual iPhone will grant a wake lock. Real-browser rendering and input still run in Chromium and WebKit.

## Reports and screenshots

Outputs are written to:

```text
test-results/qa/chromium/
test-results/qa/webkit/
```

Open `report.html` for the summary and failures. `report.json` contains the browser version, source commit/tree, whether the working tree was dirty, counts, timing, coverage and network/lifecycle results. `matrix-cases.json` contains every matrix case and width profile. Screenshots include contact sheets of all styles, league examples, phone views and failures.

The report also shows a `browserDiagnostics` count. [Playwright issue #43120](https://github.com/microsoft/playwright/issues/43120) documents WebKit reporting cancelled requests from an outgoing document as access-control page errors. Our repeated browser probes reproduced this without any cross-origin request or uncaught application error. The suite separates only the exact native WebKit signature for the observed `/api/scoreboard` and `/api/game` endpoint/caller pairs, during an explicit reload between its actual main-document request and first commit. The complete errors and navigation ledger remain in the JSON. Other engines, origins, endpoints, callers, error signatures and times still fail the gate.

Native `ErrorEvent` and `unhandledrejection` listeners run independently and persist their records across reloads. Every such error fails the run, including a deliberately thrown message that resembles the native diagnostic. Unavailable error telemetry also fails. The screen-permission mocks follow trusted browser visibility events, so they cannot restart polling after a real `pagehide`.

Generated screenshots are not automatically marked as manually reviewed. A reviewer should open the relevant sheets, inspect the failures and representative layouts, and record which images they inspected. Do not describe 45,360 automated layouts as 45,360 manual visual reviews.

## Reference Atlas visual audit

With the supplied Atlas PDF, `pdfimages`, ImageMagick, and the Chromium Playwright browser installed, generate per-style source crops, horizontal and vertical renderer screenshots, normalized overlays, difference images, and machine-readable SVG panel/text measurements:

```sh
node scripts/scorebug-visual-audit.mjs \
  --reference-pdf /path/to/Scorebug_Reference_Atlas.pdf \
  --repo "$PWD" \
  --output test-results/scorebug-visual-audit
```

The audit maps each historical style to its reference league and uses a clearly labeled deterministic cricket fixture because cricket has no selectable league feed in the current catalog. It excludes Atlas #67 (F1 TV multiview is an interface, not a scorebug) and includes the separate Pitwall fan design without claiming a historical source. Reference crops are not treated as traced panel outlines: `panelMeasurements` and similarity ratings remain unset until a human isolates the scorebug artwork and reviews each comparison. Its raw image ratios and measured values describe the current renderer only; they are not historical accuracy claims.

The first full matrix on the development machine took about one minute. UI runs take longer because actual interactions, animation exits and polling/visibility intervals are exercised. Use each report's elapsed time for that machine rather than treating the first timing as a performance guarantee.

## What remains separate

Keep the unit tests, build, and native release gates:

```sh
npm test
npm run build
npm --prefix desktop test
```

The release workflow runs the source checks, native smoke test, installer build, portable build, and updater verification on Windows. Native Windows behavior still needs a Windows runner; browser checks cannot prove transparent windows, snapping, taskbar integration, installer behavior, or automatic updates. Safari and WebKit remain browser targets and do not imply native macOS app support.

The deterministic suite also cannot prove that a public feed is currently live, complete or fast. Read `docs/DATA.md` for actual provider coverage and limits. Unexpected API failures in production need a separate live investigation; a deliberately injected 503 in the QA report is expected only in its failure/recovery scenario.
