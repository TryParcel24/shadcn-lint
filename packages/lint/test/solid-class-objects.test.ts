// Solid v2's `class` takes what clsx does: a string, an array, or an
// object keyed by class and valued by a condition. JSX parses the same
// for React, where an object on a class prop is a classNames map, so
// the keyed reading is opted into with settings.shadcn.framework.

import parser from "@typescript-eslint/parser"
import { Linter } from "eslint"
import { afterEach, beforeEach, describe, expect, test } from "vitest"

import { plugin } from "../src/index"
import { resetWarnings, setWarningSink } from "../src/project/warn"
import { noArbitraryValues } from "../src/rules/no-arbitrary-values"
import { button, createTester, PAGE, PROJECT } from "./helpers"

const SOLID = { shadcn: { framework: "solid" } }

const ALL_RULES = Object.fromEntries(
  [
    "no-restyle",
    "no-raw-colors",
    "no-arbitrary-values",
    "no-inline-styles",
    "no-unknown-classes",
    "require-static-classes",
  ].map((rule) => [`shadcn/${rule}`, "error"])
)

const card = `import { Card } from "@/components/ui/card"`

function lint(code: string, settings?: object) {
  return new Linter({ cwd: PROJECT })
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
          ...(settings ? { settings } : {}),
          rules: ALL_RULES,
        },
      ] as any,
      { filename: PAGE }
    )
    .map((m) => ({
      rule: m.ruleId?.replace("shadcn/", ""),
      at: `${m.line}:${m.column}`,
      message: m.message,
    }))
}

// The rule and the quoted class of each finding, in report order.
function found(code: string, settings: object | undefined = SOLID) {
  return lint(code, settings).map(
    (m) => `${m.rule} ${m.message.match(/^"([^"]+)"/)?.[1] ?? m.message}`
  )
}

const warnings: string[] = []
beforeEach(() => {
  warnings.length = 0
  resetWarnings()
  setWarningSink((m) => warnings.push(m))
})
afterEach(() => setWarningSink((m) => console.warn(m)))

describe("solid class objects", () => {
  test("keys on an intrinsic element are classes, located at the key", () => {
    const code = `export const A = (props: any) => (
  <div class={{ "bg-red-500 flex": props.on(), "p-[13px]": true, "flex-cols": props.x }} />
)`
    expect(lint(code, SOLID)).toEqual([
      expect.objectContaining({ rule: "no-raw-colors", at: "2:17" }),
      expect.objectContaining({ rule: "no-arbitrary-values", at: "2:48" }),
      expect.objectContaining({ rule: "no-unknown-classes", at: "2:66" }),
    ])
    expect(lint(code, SOLID).map((m) => m.message)).toEqual([
      expect.stringMatching(/^"bg-red-500" uses the raw Tailwind palette/),
      expect.stringMatching(/^"p-\[13px\]" hardcodes an off-token value/),
      expect.stringMatching(/^"flex-cols" is not a class/),
    ])
  })

  test("keys on an imported component are judged by its contract", () => {
    expect(
      found(
        `${button}\nexport const A = (props: any) => <Button class={{ "bg-blue-500": props.on() }}>Go</Button>`
      )
    ).toEqual(["no-restyle bg-blue-500", "no-raw-colors bg-blue-500"])
  })

  test("valid classes pass", () => {
    expect(
      found(
        `export const A = (props: any) => <div class={{ "bg-primary text-primary-foreground": props.on(), flex: props.x, "mt-4": true }} />`
      )
    ).toEqual([])
  })

  test("a key on a component is judged as the same class in a string", () => {
    const of = (value: string) =>
      found(
        `${card}\nexport const A = (props: any) => <Card class=${value}>Hi</Card>`
      )
    expect(of(`{{ "mt-4 bg-primary": props.on(), rounded: true }}`)).toEqual(
      of(`"mt-4 bg-primary rounded"`)
    )
    expect(of(`"mt-4 bg-primary rounded"`)).not.toEqual([])
  })

  test("a reactive condition is static; a computed class name is not", () => {
    expect(
      found(
        `${button}\nexport const A = (props: any) => <>
  <Button class={{ "mt-2": props.active(), "mb-2": props.open && !props.busy }}>Go</Button>
  <Button class={{ [props.name]: props.active() }}>Go</Button>
  <Button class={{ ...props.classes }}>Go</Button>
</>`,
        { shadcn: { framework: "solid" } }
      ).filter((line) => line.startsWith("require-static-classes"))
    ).toEqual([
      "require-static-classes Dynamically built class on <Button> cannot be checked. Use static class strings.",
      "require-static-classes Dynamically built class on <Button> cannot be checked. Use static class strings.",
    ])
  })

  test("literal, template and identifier keys, arrays, branches, consts and spreads", () => {
    const code = `${button}
const base = { "bg-red-600": true }
const tone = { ...base, "text-[#abcdef]": true }
export const A = (props: any) => <>
  <div class={{ [\`bg-red-400\`]: props.on, ["text-red-300"]: true, flex: props.x }} />
  <div class={["mt-2", props.on && "bg-red-200", { "p-[13px]": props.x }]} />
  <div class={props.on ? { "bg-red-100": true } : "text-red-50"} />
  <div class={tone} />
</>`
    // Findings come in source order: the consts first.
    expect(found(code)).toEqual([
      "no-raw-colors bg-red-600",
      "no-arbitrary-values text-[#abcdef]",
      "no-raw-colors bg-red-400",
      "no-raw-colors text-red-300",
      "no-raw-colors bg-red-200",
      "no-arbitrary-values p-[13px]",
      "no-raw-colors bg-red-100",
      "no-raw-colors text-red-50",
    ])
  })

  test("a suggestion rewrites the key in place", () => {
    createTester().run("no-arbitrary-values", noArbitraryValues as any, {
      valid: [],
      invalid: [
        {
          filename: PAGE,
          settings: SOLID,
          code: `export const A = (on: boolean) => <div class={{ "p-[14px]": on }} />`,
          errors: [
            {
              messageId: "arbitraryValueWithScale",
              suggestions: [
                {
                  messageId: "useScale",
                  data: { replacement: "p-3.5" },
                  output: `export const A = (on: boolean) => <div class={{ "p-3.5": on }} />`,
                },
              ],
            },
          ],
        },
      ],
    })
  })
})

describe("react stays as it was", () => {
  const code = `${button}\nexport const A = (props: any) => <>
  <div class={{ "bg-red-500": props.on }} />
  <Button class={{ "bg-blue-500": props.on }}>Go</Button>
  <Button className={{ root: "p-2" }}>Go</Button>
  <Button className="bg-red-500">Go</Button>
</>`

  test("without the setting an object on a class prop is a classNames map", () => {
    const before = lint(code)
    expect(before.map((m) => `${m.rule} ${m.at}`)).toEqual([
      // The keys are not read as classes: the plain element is silent,
      // and the component's condition reads as a dynamic class.
      "require-static-classes 4:35",
      "no-restyle 5:30",
      "no-restyle 6:21",
      "no-raw-colors 6:21",
    ])
    expect(lint(code, { shadcn: { framework: "react" } })).toEqual(before)
  })

  test("className stays a classNames map under solid", () => {
    expect(
      found(
        `${button}\nexport const A = () => <Button className={{ root: "p-2" }}>Go</Button>`
      )
    ).toEqual(["no-restyle p-2"])
  })

  test("an unknown framework warns once and reads as react", () => {
    const settings = { shadcn: { framework: "preact" } }
    expect(lint(code, settings)).toEqual(lint(code))
    expect(warnings).toEqual([
      '[@shadcn/lint] settings.shadcn.framework must be "react" or "solid"; "preact" is ignored.',
    ])
  })
})
