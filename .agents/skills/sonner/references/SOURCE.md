# Sonner source notes

These notes pin the implementation reference used for the Codex port.

- Repository: [`emilkowalski/sonner`](https://github.com/emilkowalski/sonner)
- Commit: `8e4662b39255120b62138312058f5d77c0139a5e`
- Upstream package: React toast component, MIT licensed; see `sonner-LICENSE.md`.
- API guidance: [`API.md`](API.md), adapted from the author's `ask-sonner` skill.

Design details checked in the upstream stylesheet include an 8px corner radius,
16px padding, a quiet border and shadow, polite live announcements, and a single
root-level toast host with desktop and mobile offsets. Toasts can persist until
dismissed (`duration: Infinity`) and expose explicit action and cancel buttons.
The original component uses 400ms transitions for its stack; use that timing only
when it fits the host application's personality and motion preferences.

Scorebug does not use React. Its update notification follows these interaction
patterns in the existing HTML, CSS, and JavaScript rather than importing the
React package.
