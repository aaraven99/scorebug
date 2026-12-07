# Scorebug

Keep a live score above your other apps. Follow NFL, college football, and NBA games with the Blades scorebug and save your favorite teams.

**[Open Scorebug in your browser](https://sports-scorebug.vercel.app/)**

## Download the app

| Your computer | Download |
| --- | --- |
| Windows | **[Windows installer](https://github.com/aaraven99/scorebug/releases/latest/download/Scorebug-Setup-Windows.exe)** |
| Mac with an M-series chip | **[Mac — Apple silicon](https://github.com/aaraven99/scorebug/releases/latest/download/Scorebug-Mac-Apple-Silicon.dmg)** |
| Mac with an Intel processor | **[Mac — Intel](https://github.com/aaraven99/scorebug/releases/latest/download/Scorebug-Mac-Intel.dmg)** |

**Windows:** quit an older copy if it is running, open the installer, then open Scorebug. Future versions download automatically and install when you quit. You can also choose **Restart to update** in Settings. Your preferences carry over.

**Mac:** requires macOS 13 or newer. Open the DMG and drag Scorebug into Applications. Check **Apple menu → About This Mac** if you are unsure which download to use. This first Mac release is not Apple-notarized. If macOS blocks it and you trust the download, try opening the app, then go to **System Settings → Privacy & Security → Open Anyway**. Scorebug alerts you when a Mac update is ready. Download it and replace the app in Applications. Your preferences stay saved.

Prefer a Windows app without an installer? [Download the portable ZIP](https://github.com/aaraven99/scorebug/releases/latest/download/Scorebug-Portable-Windows.zip), extract it, and open the Scorebug-Portable application. Portable copies need manual updates.

If a download does not start, [open the latest release](https://github.com/aaraven99/scorebug/releases/latest) and expand **Assets**. Choose the file for your computer. No PowerToys, Python, Node.js, or Vercel setup is needed to use the app.

## Start watching

1. **Choose NFL, college football, or NBA.** Use **Automatic** to follow a live game, or choose a matchup to pin it.
2. **Save your teams.** Open **Favorites → Add team** and search by name. The **Your teams** list in Watch shows your favorites’ live games.
3. **Place the scorebug.** Drag the desktop scorebug to an edge to snap it. Side positions use the vertical layout. On the website, choose **Normal** or **Side**, then use the floating scorebug button.

Hover a logo, timeout marks, or the clock to see available stats. **Game center** brings together the score, player stats, and play history. The field or in-play panel uses the color of the team with reported possession and falls back to the home team’s color.

## Watch multiple games

Use **Add to floating view** in Watch to keep up to four matchups visible in the snapped desktop scorebug or browser floating window. You can add games from NFL, college football, and NBA; the board saves on this device and updates each league's feed. Use **Multiview** to open the separate full-page board, where each card has its own league, date, and matchup. **Game stats** opens a card’s Game Center.

On a phone, turn it sideways for a wider view. **Keep screen awake**, **Dim display**, and **Hide controls** help when using it as a dedicated scoreboard. On iPhone you can also use Safari’s **Share → Add to Home Screen**.

Games from the same league and date share one update stream. An interrupted feed keeps the last confirmed score visible with a delayed label.

## Create a scorebug look

Open **Styles → Build your scorebug** to save up to twelve Blades designs. Change the team or custom panel colors, center color, highlight, text, panel shape, type, and whether team logos appear. A saved look is used in Watch, Game Center, Multiview, and the floating view. Designs stay on this device; **Export** and **Import design** share them as JSON files.

## Follow your fantasy lineup

Open **Favorites → NFL fantasy lineup**, pick a team, and add players from its ESPN roster. Touchdowns and big plays from your lineup can animate in Watch and on the floating scorebug, including plays from a game other than the one on screen.

Scorebug calculates full PPR from reported passing, rushing, receiving, and fumble stats using four points per passing touchdown. The lineup shows available weekly game totals, and alerts show the play's points when the feed identifies the play and yardage. Custom league settings and bonuses are excluded.

## Live data

The selected game checks for updates about every **2 seconds**. Other leagues containing your favorites check about every **5 seconds**. Nothing needs a page refresh. Your computer must stay awake and online; an ordinary browser tab can slow down in the background.

Providers can be slower than these checks or than your TV. Scorebug shows the clock the source reports. If a source fails, it tries the available backups. If all sources fail, the last received score remains visible with a delayed label. Missing stats stay unavailable.

## Put your own copy on Vercel

Import [aaraven99/scorebug](https://github.com/aaraven99/scorebug) and use these settings:

| Setting | Value |
| --- | --- |
| Framework | Other |
| Root directory | `./` |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node.js | 24.x |
| Production branch | `main` |
| Required environment variables | None |

OpenF1 credentials are optional; [setup details are here](docs/DATA.md#formula-1-timing). The desktop app works independently of Vercel.

Visitor counting is included. Enable **Web Analytics** in the Vercel project, then deploy to production. Only production website pages are counted.

## For contributors

[Run from source and test](docs/DEVELOPMENT.md) · [Deep QA checks](docs/QA.md) · [Publish an app update](docs/GITHUB-ACCESS.md) · [Fonts and artwork](docs/ASSETS.md)

Unofficial fan project. Not affiliated with the broadcasters, leagues, teams, or data providers whose names appear in the app.
