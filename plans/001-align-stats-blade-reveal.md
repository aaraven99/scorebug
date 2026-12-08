# 001 — Align the stats blade reveal with its trigger

- **Status**: TODO
- **Commit**: 5580334
- **Severity**: MEDIUM
- **Category**: Physicality, accessibility, cohesion
- **Estimated scope**: 4–6 files, about 60 lines

## Problem

The details panel is one physical object joined to the scorebug, but the mask and inner content start on separate timelines. `public/details.css:5,13–14` currently contains:

```css
.blade-reveal{position:absolute;inset:0;clip-path:inset(0);transition:clip-path 240ms cubic-bezier(.22,.72,.24,1);will-change:clip-path}
.blade-content{...;opacity:1;transform:none;transition:opacity 120ms ease 65ms,transform 220ms ease 45ms}
.details-page:is([data-phase=closed],[data-phase=closing]) .blade-content{opacity:0;transform:var(--content-shift);transition-delay:0ms;transition-duration:90ms}
```

The content begins 45ms/65ms after the blade, and its opacity and translation settle at different times. `will-change` is permanent although no performance recording shows a layer-promotion shift. Keyboard activation goes through the same animated path: `public/details-hover.js:239–243` calls `open(...,{focus:true})`; that flag currently means focus retention only.

The native Windows details surface uses a separate IPC path: `desktop/preload.cjs:45` sends `scorebug:details:show`, and `desktop/main.cjs:1071` opens details with focus. Keep that path in sync. Do not alter browser Safari/WebKit compatibility or Windows positioning.

## Target

- A pointer/touch reveal remains physically connected to the score panel and is one short, interruptible transition.
- The mask and content begin together with one curve: `cubic-bezier(0.23, 1, 0.32, 1)`. The opening lasts 200ms; closing is faster at 160ms. Content opacity and translation use the same family and no artificial delay.
- Remove permanent `will-change`; add it only if a recording demonstrates a visible layer hand-off.
- Keyboard activation displays the panel without animation and still moves/restores focus correctly.
- A repeated open/close or team switch retargets from the currently displayed state. Reduced motion remains immediate.

## Repo conventions to follow

- The panel lifecycle lives in `public/details-hover.js`; its embedded content is in `public/details-runtime.js` and `public/details.css`.
- Native IPC is explicitly allowlisted in `desktop/preload.cjs`; renderer-supplied values must be validated in `desktop/main.cjs` before use.
- Current interruption handling in `public/details-hover.js:187–205` clears timers and keeps only the latest queued team side. Preserve this lifecycle instead of adding another animation timer.

## Steps

1. In `public/details-hover.js`, pass an explicit input source (`keyboard` or `pointer`) with the side when opening the browser details panel; keep keyboard focus and the pointer dwell behavior intact.
2. Carry the same source through `desktop/preload.cjs` and the `scorebug:details:show` handler in `desktop/main.cjs`, with strict enum validation. Hover opens must remain `pointer`; context-menu and keyboard opens must remain `keyboard`.
3. Set a validated input-source state on the details document. For keyboard, show the open state without entering the animated phase. For pointer/touch, retain the seam reveal.
4. In `public/details.css`, use one shared `--ease-out`-equivalent curve (`cubic-bezier(0.23, 1, 0.32, 1)`) across the reveal and content. Target 200ms opening and 160ms closing; remove the 45ms/65ms delays and permanent `will-change`.
5. Add regression coverage for browser keyboard activation, pointer-open reveal, rapid close/reopen, reduced motion, invalid IPC input, and native menu/keyboard details opening.

## Boundaries

- Do NOT remove the useful scorebug-to-details spatial relationship for pointer/touch.
- Do NOT animate keyboard-triggered details opening.
- Do NOT add a motion library or new timer-driven lifecycle.
- Do NOT change data refresh, game selection, hover-dwell thresholds, details contents, focus restoration, or native window geometry.
- Do NOT weaken the preload allowlist or IPC sender validation.
- If the native and browser paths do not share a safe validated input-source contract, stop and report the mismatch rather than guessing.

## Verification

- **Mechanical**: run `npm test`, `npm --prefix desktop test`, and `npm run qa`; expected result is no new failures.
- **Feel check**: open team stats with pointer hover and keyboard Enter/Space. The pointer reveal should join the scorebug seam without a content lag; keyboard activation should be immediate. Reverse close/open halfway through the transition and verify it continues from the current presentation state. Repeat with `prefers-reduced-motion` enabled.
- **Native check**: run the Windows desktop source and packaged smoke checks when a Windows runner is available; verify keyboard and context-menu opens are still usable.
- **Done when**: source and native paths distinguish keyboard from pointer, content and mask share the stated timing, reduced motion remains immediate, and there is no regression in focus or geometry tests.
