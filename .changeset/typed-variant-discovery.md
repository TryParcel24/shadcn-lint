---
"@shadcn/lint": minor
---

Find variants without a factory in more places: props typed through `Component<Props>` or `FC<Props>`, interfaces that extend another, unions imported from another file, and lookups a prop indexes such as `tones[props.tone]`. A component with no `variant` prop offers its `tone`, `intent` or similar prop instead.
