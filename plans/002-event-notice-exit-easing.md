# 002 — Make event-notice exits respond immediately

- **Status**: TODO
- **Commit**: 5580334
- **Severity**: MEDIUM
- **Category**: Easing, choreography
- **Estimated scope**: 1 CSS file, about 5 lines

## Problem

The announcement content moves out with `ease-in`, which starts slowly at the moment a sports notice is leaving. The active declaration is `public/widget.css:99`:

```css
.score-animation.is-exiting .score-animation-content{animation:score-content-exit .22s ease-in both}
```

This is a one-shot UI exit, so `ease-in` delays the visible response. The notice itself is a purposeful signal for a real score or game event and should stay.

## Target

Keep the 220ms duration and existing exit keyframe, but use the repo's strong UI exit curve, `cubic-bezier(0.23, 1, 0.32, 1)`:

```css
.score-animation.is-exiting .score-animation-content{animation:score-content-exit .22s cubic-bezier(.23,1,.32,1) both}
```

The exit remains bounded by the existing parent animation and `animationend`/watchdog lifecycle. Do not add a second animation or modify notice hold duration.

## Repo conventions to follow

- `public/product-layout.css:27` already uses `cubic-bezier(0.23, 1, 0.32, 1)` for responsive press feedback.
- `public/score-animation.js:104–175` coordinates exits and has WebKit-safe bounded cleanup. Leave that lifecycle unchanged.

## Steps

1. Change only the active `.score-animation.is-exiting .score-animation-content` declaration in `public/widget.css` to the exact target curve.
2. Confirm the earlier duplicate rule at `public/widget.css:41` is either removed as dead duplicate CSS or made consistent in the same diff; do not leave contradictory `ease-in` declarations.
3. Verify the exit at full speed and in DevTools slow motion, then verify rapid demo replacement and reduced-motion behavior.

## Boundaries

- Do NOT retune the actual play-event entrance or its hold duration.
- Do NOT change event queueing, stale-event rejection, or watchdog timers.
- Do NOT add or restore decorative glow, sheen, or a score-number animation.
- Do NOT change CSS specificity to override the reduced-motion rule.

## Verification

- **Mechanical**: run the focused `tests/score-animation-watchdog.test.mjs` and the complete `npm test` suite, followed by `npm run qa`.
- **Feel check**: capture a touchdown or turnover announcement, wait for its natural exit, and inspect the 220ms exit at 10% playback. The content should begin moving promptly, leave with the parent notice, and never restart from the entrance frame when a demo is replaced.
- **Done when**: no active or duplicate exit declaration uses `ease-in`, event identity and hold timing are unchanged, and all lifecycle/reduced-motion checks pass.
