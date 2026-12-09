# Scorebug design direction

## Product feel

Scorebug should stay quiet until the game gives people a reason to look. The
screen around it is calm, familiar and easy to scan; the Blades score display
keeps the density and energy of a real broadcast graphic. Sports are the color
and motion. Controls should explain themselves without promotional copy or
decoration competing with a score.

## Visual rules

- Use Apple platform conventions for spacing, typography, focus, controls and
  direct manipulation. Do not imitate Liquid Glass.
- Keep surfaces neutral and flat. Use borders to separate real groups; avoid
  cards, pills, gradients and shadows unless they communicate state or affordance.
- Use tabular numerals for scores, times and points. Keep team colors inside the
  Blades score panels and apply selected team color only where the user enabled it.
- Red-zone feedback is a subtle edge cue in Game Center only. Never draw a glow
  around a scorebug or around the Game Center scorebug itself.
- Support system, light and dark appearance with readable contrast in both.
- Keep each page focused on its task. Watch opens with live games and the
  selected matchup. Multiview has independent games and saved layouts. Game
  Center has Overview, Stats and Play-by-play. Settings groups related options.
- Keep the Blades renderer as the only selectable scorebug. Retain hidden legacy
  renderer definitions and their regression coverage until a later cleanup is
  explicitly scoped.
- Make custom designs editable in place, with unique IDs, an explicit save
  action, import validation, and a twelve-design limit.

## Interaction and motion

- Every control should give immediate, visible feedback. Prefer direct edits and
  stable layouts to transitions.
- Keyboard-triggered and high-frequency score/data updates are instant. Reduce
  decorative hover movement and repeated polling animation.
- Preserve meaningful, brief score-event and red-zone edge feedback. Respect
  `prefers-reduced-motion` and clean up timers/listeners when a view closes.
- Use visible focus, semantic controls, keyboard support, and at least 44px
  touch targets for primary mobile actions. Never block zoom.
- Toasts should be brief, readable, dismissible, and actionable. Update prompts
  stay inside the application window.

## Product scope

- Active competitions: NFL, NBA and college football. Active scorebug: Blades.
- Active native desktop target: Windows. Keep Safari, WebKit, iPhone, iPad and
  Add to Home Screen web behavior supported.
- Preserve multi-game selection, the four-game floating/snap board, Game Center,
  favorites, fantasy alerts, and custom Blades themes.
- Never fill missing feed values with invented scores, clocks, possession,
  stats, logos, or plays. Show the source state and last update clearly.

## Taste learned from Aarav's feedback

- Keep the scorebug itself clean: no extra labels or writing around it.
- Remove the blue outline/glow from floating and Game Center scorebugs.
- Team color may follow home team, possession, or a chosen custom color.
- Red-zone emphasis belongs only at the outer edge of the Game Center window.
- Normal floating views may stack or sit side by side; side snaps remain side by
  side. Side snaps keep a single-column, side-oriented scorebug.
- NBA needs room between the scores, eight timeouts in two groups of four, and a
  bonus indicator only when the provider reports it.
- Keep updates in-app, with saved preferences carried between versions.
- Keep college football alongside NFL and NBA.

## Engineering constraints

- Keep vanilla JavaScript, CSS, HTML, Node and Electron. Do not add React,
  Next.js, Tailwind or a notification framework to solve local UI problems.
- Share one release-capability model between browser UI, APIs, desktop UI and
  release checks. Keep legacy sports/styles available only to regression tests.
- Maintain request coalescing, caching, bounded retries, provider identity,
  freshness labels and independent multiview cards.
- Escape team/provider content in HTML and SVG. Validate API inputs and imported
  designs. Preserve a restrictive content security policy.
- Changes to GitHub main, public releases and production deploys require Aarav's
  explicit approval. Work on a feature branch and keep screenshots/reports local
  until they are reviewed.
