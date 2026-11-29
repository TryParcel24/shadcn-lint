// Solid v2 components keep their props whole: they read `props.class`,
// derive with `merge` and `omit` from solid-js, and spread the result.
// The wrappers in fixtures/solid forward `class` each of those ways, and
// a class set on one is judged by the component it reaches, once.

import * as fs from "node:fs"
import * as path from "node:path"
import parser from "@typescript-eslint/parser"
import { Linter } from "eslint"
import { describe, expect, test } from "vitest"

import { plugin } from "../src/index"

const ROOT = path.join(__dirname, "fixtures/solid")
const PAGE = path.join(ROOT, "app/page.tsx")
const SOLID = { shadcn: { framework: "solid" } }

const HEADER = `import { Button } from "@/components/ui/button"
import { Button as Action } from "@/components/ui/button"
import * as UI from "@/components/ui/button"
import { Card, CardTitle } from "@/components/ui/card"
import { FixedButton, GhostButton, LabeledButton, MergedButton, NamespaceButton, OutlineButton, SaveButton, Section } from "@/components/wrappers"
import { cn } from "@/lib/utils"
import { merge, omit } from "solid-js"
`

function lint(
  code: string,
  {
    settings = SOLID as object,
    filename = PAGE,
    restyle = "error" as unknown,
  } = {}
) {
  return new Linter({ cwd: ROOT })
    .verify(
      code,
      [
        {
          files: ["**/*.tsx"],
          languageOptions: {
            parser,
            parserOptions: { ecmaFeatures: { jsx: true } },
          },
          plugins: { shadcn: plugin },
          settings,
          rules: {
            "shadcn/no-restyle": restyle,
            "shadcn/require-static-classes": "error",
          },
        },
      ] as any,
      { filename }
    )
    .map((m) => `${m.ruleId?.replace("shadcn/", "")}: ${m.message}`)
}

// The part of each message up to the component that owns the class.
function owners(body: string, options?: Parameters<typeof lint>[1]) {
  return lint(
    `${HEADER}export const A = (props: any) => <>${body}</>`,
    options
  ).map(
    (m) =>
      m.match(
        /^[^:]+: "[^"]+" is not allowed on <[^>]+>: (<[^>]+> forwards \w+ to <[^>]+>|<[^>]+>)/
      )?.[1] ?? m
  )
}

describe("solid components", () => {
  test("direct, aliased and namespace imports reach the component", () => {
    expect(
      owners(`
        <Button class="rounded-full">Go</Button>
        <Action class="rounded-full">Go</Action>
        <UI.Button class="rounded-full">Go</UI.Button>
        <CardTitle class={{ "text-2xl": props.on }}>Hi</CardTitle>`)
    ).toEqual(["<Button>", "<Button>", "<Button>", "<CardTitle>"])
  })

  test("wrappers forward class through props.class, merge, omit and spreads", () => {
    const wrappers = [
      "SaveButton",
      "OutlineButton",
      "LabeledButton",
      "NamespaceButton",
      "GhostButton",
      "MergedButton",
    ]
    expect(
      owners(
        wrappers
          .map((name) => `<${name} label="x" class="rounded-full">Go</${name}>`)
          .join("\n")
      )
    ).toEqual(wrappers.map((name) => `<${name}> forwards class to <Button>`))
  })

  test("a wrapper that drops class, or lands it on an element, owns nothing", () => {
    expect(
      owners(`
        <FixedButton class="rounded-full">Go</FixedButton>
        <Section class="rounded-full">Go</Section>`)
    ).toEqual([])
  })

  test("a restyle is reported once, against the component it reaches", () => {
    expect(
      lint(
        `${HEADER}export const A = () => <SaveButton class="rounded-full">Go</SaveButton>`
      )
    ).toEqual([
      expect.stringMatching(
        /^no-restyle: "rounded-full" is not allowed on <SaveButton>: <SaveButton> forwards class to <Button>, which owns its shape\./
      ),
    ])
  })

  test("layout a contract allows passes; the appearance next to it does not", () => {
    expect(
      owners(
        `<SaveButton class="mt-2">Go</SaveButton>
        <Button class={{ "mt-2 w-full": props.on, "bg-red-500": props.on }}>Go</Button>`,
        { restyle: ["error", { allow: ["layout"] }] }
      )
    ).toEqual(["<Button>"])
  })

  // The wrappers set layout on Button, which the contract allows.
  test("a component's own styling is not a restyle", () => {
    for (const file of [
      "components/ui/button.tsx",
      "components/ui/card.tsx",
      "components/wrappers.tsx",
    ]) {
      const filename = path.join(ROOT, file)
      const restyle = ["error", { allow: ["layout"] }]
      expect(
        lint(fs.readFileSync(filename, "utf-8"), { filename, restyle })
      ).toEqual([])
    }
  })
})

describe("solid props in the linted file", () => {
  const dynamic =
    "require-static-classes: Dynamically built class on <Button> cannot be checked. Use static class strings."
  const run = (body: string) =>
    lint(`${HEADER}export const A = (props: any) => { ${body} }`)

  test("a received class stays opaque, through props, omit and merge", () => {
    expect(
      run(`return <Button {...props} class={props.class}>Go</Button>`)
    ).toEqual([])
    expect(
      run(`return <Button class={cn("w-full", props.class)}>Go</Button>`)
    ).toEqual([expect.stringMatching(/^no-restyle: "w-full"/)])
    expect(
      run(
        `const rest = omit(props, "label"); return <Button {...rest} class={rest.class}>Go</Button>`
      )
    ).toEqual([])
    expect(
      run(
        `const merged = merge({ size: "sm" }, props); return <Button class={merged.class}>Go</Button>`
      )
    ).toEqual([])
    // Through a chain of derivations.
    expect(
      run(
        `const merged = merge({ size: "sm" }, props); const rest = omit(merged, "label"); return <Button class={rest.class}>Go</Button>`
      )
    ).toEqual([])
  })

  test("a class merge puts behind the props is authored here", () => {
    expect(
      run(
        `const merged = merge({ class: "bg-red-500" }, props); return <Button class={merged.class}>Go</Button>`
      )
    ).toEqual([
      expect.stringMatching(
        /^no-restyle: "bg-red-500" is not allowed on <Button>/
      ),
    ])
  })

  test("what cannot be followed safely is dynamic", () => {
    // omit took class out: rest.class is not the received class.
    expect(
      run(
        `const rest = omit(props, "class"); return <Button class={rest.class}>Go</Button>`
      )
    ).toEqual([dynamic])
    // A later argument may override the props.
    expect(
      run(
        `const merged = merge(props, { size: "sm" }); return <Button class={merged.class}>Go</Button>`
      )
    ).toEqual([dynamic])
    // Not solid-js's merge.
    expect(
      lint(
        `import { Button } from "@/components/ui/button"\nimport { merge } from "./merge"\nexport const A = (props: any) => { const m = merge({}, props); return <Button class={m.class}>Go</Button> }`
      )
    ).toEqual([dynamic])
    // A helper call nested inside another is not followed.
    expect(
      run(
        `const rest = omit(merge({ size: "sm" }, props), "label"); return <Button class={rest.class}>Go</Button>`
      )
    ).toEqual([dynamic])
  })

  test("a React wrapper's props.class is not its className", () => {
    const PROJECT = path.join(__dirname, "fixtures/project")
    const found = new Linter({ cwd: PROJECT })
      .verify(
        `import { Fancy } from "@/components/class-prop-wrapper"\nexport const A = () => <Fancy className="bg-red-500 px-8" />`,
        [
          {
            files: ["**/*.tsx"],
            languageOptions: {
              parser,
              parserOptions: { ecmaFeatures: { jsx: true } },
            },
            plugins: { shadcn: plugin },
            rules: { "shadcn/no-restyle": "error" },
          },
        ] as any,
        { filename: path.join(PROJECT, "app/page.tsx") }
      )
      .map((m) => m.message)
    expect(found).toEqual([])
  })

  test("react keeps reading a class key as an unknown prop", () => {
    expect(
      lint(
        `${HEADER}export const A = (props: any) => <Button class={props.class}>Go</Button>`,
        { settings: {} }
      )
    ).toEqual([
      "require-static-classes: Dynamically built className on <Button> cannot be checked. Use static class strings.",
    ])
  })
})
