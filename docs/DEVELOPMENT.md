# Develop and verify Scorebug

[Back to setup](../README.md) · [Data coverage](DATA.md) · [Release workflow](GITHUB-ACCESS.md)

## Run the web app

Install Node.js 22 or newer, then run:

```sh
git clone https://github.com/aaraven99/scorebug.git
cd scorebug
npm ci
npm run dev
```

Open `http://localhost:3000`. The app uses the same API handlers locally and on
Vercel. Basic score feeds do not need an API key. Current product support is
NFL, NBA, and college football, with Blades as the only built-in style.

## Run the Windows desktop app

On Windows, install desktop dependencies and start the app:

```powershell
npm ci --prefix desktop
npm run desktop
```

Native desktop support is Windows only. Native smoke checks must run on Windows;
browser previews cannot verify window transparency, snapping, taskbar controls,
or updater behavior. Native macOS packaging is discontinued. Safari and WebKit
remain supported as browsers.

## Verify a change

```sh
npm test
npm test --prefix desktop
npm run build
npx playwright install --with-deps chromium webkit
npm run qa
npm run qa:mobile
```

The test suite covers data validation, feed behavior, events, custom designs,
preferences, style rendering, Multiview, Game Center, hover details, and Windows
update logic. The historical renderer matrix remains broader than the current
product catalog to detect regressions in dormant designs. Browser reports and
screenshots go under `test-results/qa/`; see [QA.md](QA.md) for the counts and
their limits.

On Windows, also run the native smoke and packaging gates:

```powershell
npm run test:smoke --prefix desktop
npm run dist:win --prefix desktop
python scripts/package_windows_release.py
```

The smoke run opens real windows and records preload access, positioning,
snapping, transparency, statistics, and full-screen behavior. It does not prove
multi-monitor or device combinations that are unavailable on the machine.

## API examples

All API routes accept `GET` and `HEAD`. League identifiers are validated against
the enabled product list; omitting a league selects NFL. Dates use `YYYYMMDD`.

| Request | Returns |
| --- | --- |
| `/api/scoreboard?league=nfl` | Current NFL games |
| `/api/scoreboard?league=nba&date=20261208` | NBA games for a selected date |
| `/api/scoreboard?league=cfb` | College football games |
| `/api/game?league=nba&id=nba:401000001` | One game's statistics and events |
| `/api/teams?league=nfl` | NFL teams available for favorites |

Use an actual identifier from an API response. Requests reject disabled leagues,
invalid dates, and mismatched game identities.

The client polls live scores and selected-game details without reloading the
page. Requests do not overlap, failures back off, and stale data retains its
original timestamp. The provider can update later than the polling interval.
See [DATA.md](DATA.md) for provider coverage and limits.

## Main code areas

| Area | Main files |
| --- | --- |
| Enabled leagues and release flags | `public/release-capabilities.json`, `public/sports.js`, `lib/` |
| Blades and historical renderers | `public/scorebug-styles.js`, `public/scorebug.js`, `public/scorebug-variants.js`, `public/scorebug.css` |
| Preferences and polling | `public/preferences-model.js`, `public/score-client.js`, `public/game-details-client.js` |
| Custom designs | `public/custom-scorebugs.js`, custom design UI in `public/app.js` |
| Favorites and fantasy | `public/favorites.js`, `public/fantasy-*.js`, `public/favorite-search.js` |
| Events and animation | `public/sport-events.js`, `public/game-activity.js`, `public/score-animation.js` |
| Game Center | `public/game.html`, `public/game.js`, `public/game-view.js`, `public/sport-view.js` |
| Browser Multiview and floating scorebug | `public/standby.*`, `public/widget.*`, `public/widget-layout.js` |
| Browser QA | `scripts/qa-scorebug.mjs`, `tests/qa/`, `docs/QA.md` |
| Windows desktop and releases | `desktop/`, `.github/workflows/desktop.yml`, `scripts/package_windows_release.py` |

Keep game and team identifiers league-scoped. Never fill missing live stats with
sample values. Label sample games and animation demos as previews.
