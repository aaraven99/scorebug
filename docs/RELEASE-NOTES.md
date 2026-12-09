# Scorebug 2.2.1

- **Background favorite monitoring** is enabled by default in the Windows desktop app. Scorebug starts hidden at sign-in, stays in the tray when its window closes, and shows the floating board when a favorite game goes live. Existing installs migrate to the new default once; Settings still lets you turn it off.

# Scorebug 2.2.0

- **Simpler Watch and Styles views** give the game picker one league control and
  keep animation demos with the scorebug preview in Styles.
- **Appearance settings** support system, light, and dark themes with consistent
  application and Game Center surfaces.
- **Custom Blades designs** have safer creation, import validation, persistence,
  and save-failure feedback.
- **Windows-only native desktop support** keeps installer, portable build,
  updater verification, and native smoke coverage. The release workflow now
  publishes only when manually dispatched with its publish option enabled.
- **Release capabilities** keep NFL, NBA, college football, and Blades as the
  current selectable catalog while retaining historical renderer fixtures for
  regression checks.

Older entries below document past releases and their original artifacts. They
are historical records; current product pages and future releases cover Windows
desktop and browser versions.

# Scorebug 2.1.21

- **Update notifications** now appear as a persistent toast inside Scorebug Settings, with in-app update and Later actions instead of a separate system dialog.

# Scorebug 2.1.20

- **Scorebug framing** no longer adds a theme-colored outline or glow to floating scorebugs, Game Center, or Multiview. Team colors remain on the surrounding app surfaces.
- **Red-zone cue** remains a gradient only at the Game Center window edges when a fresh football feed reports the ball in the red zone. It never appears around a scorebug or in a floating window.

# Scorebug 2.1.19

- **Red-zone edge** appears only at the Game Center screen edges when a fresh football feed reports the ball in the red zone. It never outlines a scorebug.
- **Floating games** can sit side by side or stack vertically. Side-snapped views always keep games side by side, including in the vertical orientation.
- **NBA Blades** has more room between scores, eight timeout indicators in two columns per team, and a bonus label when the feed reports it. Timeout totals remain tied to the source data.
- **Compact labels** above floating scorebugs are now hidden visually while remaining available to screen readers.
- **Favorite game monitoring** can keep the desktop app in the tray, start it hidden at login, and show live favorite games on the floating board.

# Scorebug 2.1.18

- **Theme settings** color the app and game surfaces from the team with possession, the home team, or a custom color. Scorebugs get a matching edge; choices sync to floating games and Multiview.
- **Red-zone edge** can be turned on or off. When a football feed reports the ball at or inside the opponent’s 20-yard line, a red gradient appears around that game’s scorebug.

# Scorebug 2.1.17

- **Floating multi-game view** shows up to four NFL, NBA, or college football matchups in the snapped scorebug. Add games from Watch; all saved feeds update and the board stays saved on your device. The separate Multiview page remains available.
- **NFL, college football, and NBA** are the supported leagues, with Blades as the only built-in scorebug.
- **Custom designs** let you save up to twelve Blades looks with your own team panels, colors, shape, type, and logo setting. Export and import JSON designs to share them with someone else.
- **Game Center** follows the team in possession for its field and background colors. It uses the home team's colors when possession is unavailable.
- **NFL fantasy lineup** is under Favorites. Add players from ESPN rosters to see touchdown and big-play alerts in Watch or the floating scorebug. Reported box scores are used for full PPR with four-point passing touchdowns. Custom fantasy league rules are excluded.
- **Updates** keep your saved preferences and lineup. Installed Windows copies download updates in the background and can prompt you to restart. Mac copies can notify you of a new release and open the download for your Mac. Portable Windows copies use manual downloads.
- **Feed refresh** checks every floating game when you press Refresh. Failed requests retain the last confirmed scores and reconnect automatically.

Desktop downloads come in Windows x64, Apple Silicon, and Intel Mac editions.
