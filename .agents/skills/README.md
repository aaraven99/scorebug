# Scorebug Codex skills

These project skills use the Codex `SKILL.md` format under `.agents/skills/`.
They preserve the upstream guidance while removing Claude-specific startup
responses and adapting examples to Scorebug's existing browser and Electron
stack.

## Installed skills

- `emil-design-eng` comes from [`emilkowalski/skills`](https://github.com/emilkowalski/skills/tree/main/skills/emil-design-eng) at commit `f2a50de0df80919bea4a498af1c7d2b38bce5ebf`. Its `choreograph` reference is included locally.
- `sonner` adapts the upstream [`ask-sonner` skill](https://github.com/emilkowalski/skills/tree/main/skills/ask-sonner) from that same commit and uses [`emilkowalski/sonner`](https://github.com/emilkowalski/sonner) at commit `8e4662b39255120b62138312058f5d77c0139a5e` as its library reference.

Both upstreams are MIT licensed. Each skill folder contains the upstream license
notice. The Sonner API reference is inside
`.agents/skills/sonner/references/API.md`.

The Sonner skill distinguishes library usage from design guidance: Scorebug is
plain HTML, CSS, and JavaScript, so use the notification principles with its
existing UI instead of adding React or the React-only package.
