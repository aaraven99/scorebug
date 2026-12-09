# Animation audit and implementation plans

Audit baseline: `5580334` · 2026-12-08 · plain CSS animations/transitions and JavaScript lifecycle timers; no motion library is installed. Scorebug is a frequently used, quiet sports utility. Its live scores and clocks must remain immediately readable, while the rare, meaningful play announcement keeps its broadcast identity.

## Surface inventory

| Surface | Current motion | Frequency and purpose | Decision |
| --- | --- | --- | --- |
| Floating toolbar and hint (`public/widget.css:1`) | 150ms opacity fades on pointer hover | Frequent; reveals controls | Remove the fades; state still appears immediately on hover/focus. |
| Game Center metric bars (`public/game.css:4,29`) | 300ms width transition | Repeats on live statistics refreshes | Remove; these are functional data, not a value change caused by the user. |
| Details blade (`public/details.css:5,13–14`) | Clip reveal with delayed content opacity/translation | Occasional mouse/touch; spatial connection to the scorebug | Keep the spatial reveal, align its timing, and skip it for keyboard opens. Plan 001. |
| Event announcement (`public/widget.css:37–42,95–104`) | Short score/event entrance, delayed sheen, exit, and content exit | Rare, high-emotion; confirms an actual play | Keep the play announcement. Remove the decorative sheen. Fix the content exit easing. Plan 002. |
| Game Center red-zone edge (`public/game.css:71–73`) | 280ms edge opacity transition | Occasional, state indication | Keep; it marks an actual red-zone state and is under 300ms. |
| Update toast (`public/product-layout.css:16–19`) | 400ms enter, 180ms exit | Occasional; connected notification | Keep; Sonner's documented toast timing allows a 400ms `ease` entrance and a faster exit. |
| Blades SVG and high-frequency navigation | No score transitions or page/tab entrance motion | Readable values and repeated navigation | Keep static. |

The sweep found no `transition: all`, `scale(0)`, or tab/page entrance animation. Hover rules are mostly immediate color feedback. The score animation lifecycle already bounds queue size, cancels stale items, handles reduced motion, and uses tokenized exit timers; preserve those safeguards.

## Removal-only pass

Apply after plans are written, without adding or retuning motion:

1. Remove widget toolbar and hint opacity transitions (`public/widget.css:1`).
2. Remove the repeated `width 300ms ease` transitions from Game Center metric bars (`public/game.css:4,29`).
3. Remove the `score-shine` pseudo-element and its keyframes/handlers from the event notice. Preserve the team-color notice and its meaningful event entrance/exit.
4. Make keyboard-opened details immediate; the pointer-triggered blade keeps its spatial reveal. Plan 001 specifies the shared implementation boundary.

These edits are subtraction only. The event hold time, sport-specific alert mapping, queue, interruption handling, and reduced-motion behavior are out of scope for this pass.

## Prioritized plans

| # | Title | Severity | Category | Status |
| --- | --- | --- | --- | --- |
| 001 | Align the stats blade reveal with its trigger | MEDIUM | Physicality, accessibility, cohesion | COMPLETE |
| 002 | Make event-notice exits respond immediately | MEDIUM | Easing, choreography | COMPLETE |

Recommended order: 001, then 002. Neither plan depends on the other. The product redesign may supersede exact component styling, but must preserve their behavioral targets and verification.

## Missed opportunities

None. Repeated tab switches, menu openings, list changes, score updates, and statistics refreshes should stay still. Meaningful play announcements already cover the rare sports moment that earns motion.
