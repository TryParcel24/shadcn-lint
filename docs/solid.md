# Solid

`@shadcn/lint` reads Solid v2 JSX under Oxlint and under ESLint. Solid's
JSX parses like React's, so both linters see every component, class, and
style. Solid v1 is not covered: this page describes Solid 2.0 and later,
whose `class` takes objects and arrays, with `merge` and `omit` from
`solid-js` and its JSX types in `@solidjs/web`.

The examples enable all six rules and allow layout classes such as `mt-4`
and `w-full`. Requires Node.js 20.19 or later.

## Framework setting

JSX does not say which framework it was written for, and an object on a
class prop means different things in React and Solid. Set
`settings.shadcn.framework` to `"solid"`:

```json
{ "settings": { "shadcn": { "framework": "solid" } } }
```

With it:

- The keys of `class={{ "bg-primary": active() }}` are checked as
  classes, and their conditions are not. A reactive condition is never
  reported as a dynamic class.
- `props.class`, and the props `merge` and `omit` derive, are the
  component's received class.
- `style="color: red"` is read as a style, as an object style is.
- Findings name the prop `class`, not `className`.

Without it, files are read as React: an object on `class` is a
`classNames` map, so its keys are not checked. `"react"` is the default.
Any other value warns once and reads as React.

In a repository with React and Solid code, set it for the Solid files
only. Under ESLint, put it in the config block whose `files` match them.
Oxlint's `overrides` do not accept `settings`; give the Solid directory
its own `.oxlintrc.json` with the setting instead, and run `oxlint`
without `-c` so nested configs are found.

## Oxlint

Requires Oxlint 1.80 or later.

```bash
npm install -D @shadcn/lint oxlint
```

Create `.oxlintrc.json`:

```json
{
  "jsPlugins": ["@shadcn/lint"],
  "settings": { "shadcn": { "framework": "solid" } },
  "rules": {
    "shadcn/no-restyle": ["error", { "allow": ["layout"] }],
    "shadcn/no-raw-colors": "error",
    "shadcn/no-arbitrary-values": "error",
    "shadcn/no-inline-styles": "error",
    "shadcn/no-unknown-classes": "error",
    "shadcn/require-static-classes": "error"
  }
}
```

```bash
npx oxlint
```

## ESLint

Requires ESLint 9.30 or later.

```bash
npm install -D @shadcn/lint eslint @typescript-eslint/parser
```

Create `eslint.config.mjs`. If you already use `eslint-plugin-solid`,
keep its setup and add the plugin, setting, and rules to that block.

```js
import { plugin as shadcn } from "@shadcn/lint"
import tsParser from "@typescript-eslint/parser"
import { defineConfig } from "eslint/config"

export default defineConfig([
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { shadcn },
    settings: { shadcn: { framework: "solid" } },
    rules: {
      "shadcn/no-restyle": ["error", { allow: ["layout"] }],
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-inline-styles": "error",
      "shadcn/no-unknown-classes": "error",
      "shadcn/require-static-classes": "error",
    },
  },
])
```

```bash
npx eslint .
```

Both configurations are tested against this repository's Solid fixture.

## Without components.json

Without `components.json`, the theme is the stylesheet that imports
Tailwind, and components are whatever `componentImports` or `ui` names:

```json
{
  "settings": {
    "shadcn": {
      "framework": "solid",
      "ui": "@/components/ui"
    }
  }
}
```

See [Settings](../README.md#settings) for the full list, and
[Design systems](./design-systems.md) for contracts and your own words in
messages.

## Example

```tsx
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardTitle } from "@/components/ui/card"

export function Billing(props: { active: () => boolean }) {
  return (
    <Card class="mt-4">
      <CardTitle class="text-2xl">Billing</CardTitle>
      <Badge class="bg-emerald-500">Paid</Badge>
      <Button class={{ "bg-primary": props.active() }}>Save</Button>
    </Card>
  )
}
```

```text
"text-2xl" is not allowed on <CardTitle>: <CardTitle> owns its
typography. Add a variant in components/ui/card.tsx only if the design
explicitly calls for this treatment.

"bg-emerald-500" is not allowed on <Badge>: <Badge> owns its color. Use a
variant: tone="info", tone="success", tone="danger". Add a new variant in
components/ui/badge.tsx only if the design explicitly calls for a
treatment none of these provides.

"bg-emerald-500" uses the raw Tailwind palette and no declared theme
color is close to it. Use one of: accent, background, border, card, ...

"bg-primary" is not allowed on <Button>: <Button> owns its color. Use a
variant: default, outline, ghost. Add a new variant in
components/ui/button.tsx only if the design explicitly calls for a
treatment none of these provides.
```

`mt-4` on `<Card>` passes: the contract allows layout.

## What is read

| Solid v2                                   | Read as                                |
| ------------------------------------------ | -------------------------------------- |
| `class="p-4"`                              | a static class string                  |
| `class={active() ? "a" : "b"}`             | an expression, both branches           |
| `class={cn(base, props.class)}`            | a helper call, `base` resolved one hop |
| `class={["a", active() && "b"]}`           | an array                               |
| `class={{ "bg-primary px-2": active() }}`  | an object, keys as classes             |
| ``class={{ flex: on, [`gap-2`]: true }}``  | identifier and constant computed keys  |
| `class={tone}` with `const tone = { ... }` | a same-file object, one hop            |
| `{...{ class: "p-4" }}`                    | a spread                               |
| `style={{ "background-color": "#fff" }}`   | a style object, kebab-case keys        |
| `style={{ "--accent": "#123456" }}`        | a custom property, checked for colors  |
| `style="color: red"`, ``style={`...`}``    | a style string, property by property   |

**Received props** are accepted. `props.class` is the component's own
input, and so is `rest.class` after `const rest = omit(props, "label")`
or `merged.class` after `const merged = merge({ size: "sm" }, props)`. A
class in `merge`'s defaults, such as `merge({ class: "rounded-full" },
props)`, is written in this file and is checked here.

**Wrappers** work across files. A component that hands `props.class` to
a design-system component's `class`, or spreads `props`, or spreads what
`merge` or `omit` from `solid-js` derive from them, gets that component's
contract. Findings on it say `<SaveButton> forwards class to <Button>`.
An `omit` that names `class` drops it, so that wrapper owns nothing, and
neither does one that puts `class` on a plain element.

**Variants** come from `cva` and `tv`, and from typed props without a
factory: a literal union on the props, through `Component<Props>` or
`ParentComponent<Props>`, an interface that extends another, or a union
imported with `import type` from the file that declares it. A prop typed
as `string` that indexes a same-file lookup, such as
`tones[props.tone ?? "info"]`, has that lookup's keys as its values
when no union or factory gives them. A
component with no `variant` prop offers its `tone`, `intent`, or similar
prop, spelled as props: `Use a variant: tone="info", tone="danger"`. When
no list can be read, none is invented. See
[Variants](./how-it-works.md#variants).

## What it cannot see

- **Computed class names** such as `class={{ [props.tone]: true }}` or an
  object spread it cannot read. `require-static-classes` reports them on
  design-system components; plain elements are left alone.
- **Nested props helpers** such as `omit(merge(defaults, props), "x")`, a
  `merge` with an argument after the props, or with several defaults.
  The class reads as dynamic. Name each step:
  `const merged = merge(defaults, props); const rest = omit(merged, "x")`.
- **Helpers from elsewhere.** Only `merge` and `omit` imported from
  `solid-js` are followed. `splitProps` and `mergeProps` are Solid 1 APIs
  and are not read.
- **`<Dynamic component={...}>`**, `dynamic()`, and other polymorphic
  rendering. No
  known component, so `no-restyle` does not apply. Token rules still
  check its classes.
- **`classList`**, which Solid 2 removed. It is not a class attribute.
- **A type re-exported through a barrel** is not followed for variants;
  import the union from the file that declares it, or write a contract
  message.
- **`<style>` blocks** in `.css` files. Use a CSS linter.

Everything in [What it cannot see](./how-it-works.md#what-it-cannot-see)
applies too.

## For agents

Every finding says what to do. In a Solid file:

- **`no-restyle`**: use the variant, tone, or size the message lists, as
  a prop: `<Badge tone="danger">`, not `class="bg-red-500"`. Layout on
  the element is allowed when the contract allows it. A wrapper finding
  names the component that owns the look; change that component's
  variants only if the design calls for it.
- **`no-raw-colors`** and **`no-arbitrary-values`**: replace the class
  with the token or scale value the message names, inside the object key
  too: `class={{ "p-3.25": on() }}`.
- **`no-inline-styles`**: move the property to a class. Keep a dynamic
  value in a custom property: ``style={{ "--progress": `${value()}%` }}``.
- **`no-unknown-classes`**: fix the spelling the message suggests.
- **`require-static-classes`**: write the class names out. Keep reactive
  conditions as object values, `class={{ "w-full": wide() }}`, not as
  computed keys.

## Compatibility

Verified with `scripts/smoke-solid.mjs`, which installs the packed build
into a Solid v2 project, and with `test/solid-matrix.test.ts`, which runs
every rule's failing and passing case through each linter and runtime.

| Component    | Verified                                        |
| ------------ | ----------------------------------------------- |
| Solid        | `solid-js` 2.0.4, `@solidjs/web` 2.0.4          |
| Tailwind CSS | 4.3.3                                           |
| TypeScript   | 5.9.3 (the fixture typechecks against Solid 2)  |
| Oxlint       | 1.81.0, on Node.js 24.13 and 26.13, and Bun 1.4 |
| ESLint       | 9.39.5 with `@typescript-eslint/parser` 8.69    |
| Not covered  | Solid 1, Windows (not run for Solid)            |

On the one-file fixture, a run including process start took 430 to 590
ms under Oxlint and 550 to 800 ms under ESLint on Node, and 330 to 370 ms
under Oxlint and 440 to 1390 ms under ESLint on Bun, first and second
run. The Tailwind worker started without falling back on every
combination. The setting adds no measurable time to React projects: the
shadcn/ui registry benchmark and a generated 3,000-file wrapper project
report the same findings as before, within run-to-run noise.
