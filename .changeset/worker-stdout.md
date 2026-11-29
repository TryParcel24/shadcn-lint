---
"@shadcn/lint": patch
---

Send what a Tailwind plugin prints while it loads, such as daisyUI's banner, to stderr instead of stdout, so it no longer corrupts the linter's report under `--format json`.
