---
"@shadcn/lint": minor
---

Support Solid v2: with `settings.shadcn.framework` set to `"solid"`, the keys of `class={{ "bg-primary": active() }}` are checked as classes and their conditions are not reported as dynamic, and findings name the prop `class`. Wrappers that forward `class` through `props.class`, or through `merge` and `omit` from solid-js, are judged by the component they wrap.
