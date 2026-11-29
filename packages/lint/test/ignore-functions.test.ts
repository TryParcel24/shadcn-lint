// settings.shadcn.ignoreFunctions: a built-in helper name that is
// something else in a project, such as a translation function called
// `tv`, stops being read as classes. A name the project lists itself in
// mergeFunctions or variantFunctions still counts.

import parser from "@typescript-eslint/parser"
import { Linter } from "eslint"
import { describe, expect, test } from "vitest"

import { plugin } from "../src/index"
import { PAGE, PROJECT } from "./helpers"

const RULES = {
  "shadcn/no-unknown-classes": "error",
  "shadcn/no-raw-colors": "error",
}

function lint(code: string, settings?: object, rules: object = RULES) {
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
          rules,
        },
      ] as any,
      { filename: PAGE }
    )
    .map(
      (m) =>
        `${m.ruleId?.replace("shadcn/", "")} ${m.message.match(/^"([^"]+)"/)?.[1]}`
    )
}

// A translator bound to `tv`, the way a project names its own helper.
const translated = `declare function translator(scope: string): (key: string) => string
const tv = translator("record")
export const A = () => <p title={tv("noAccess")}>{tv("back")}</p>`

describe("ignoreFunctions", () => {
  test("without it, a project's own tv is read as tailwind-variants", () => {
    expect(lint(translated)).toEqual([
      "no-unknown-classes noAccess",
      "no-unknown-classes back",
    ])
  })

  test("a built-in name it lists is not a helper", () => {
    expect(lint(translated, { shadcn: { ignoreFunctions: ["tv"] } })).toEqual(
      []
    )
    // As a rule option too, which wins over the setting.
    expect(
      lint(translated, undefined, {
        "shadcn/no-unknown-classes": ["error", { ignoreFunctions: ["tv"] }],
      })
    ).toEqual([])
  })

  test("the other built-in helpers still read classes", () => {
    const code = `import { cn } from "@/lib/utils"\nexport const A = () => <p className={cn("bg-red-500")} />`
    expect(lint(code, { shadcn: { ignoreFunctions: ["tv"] } })).toEqual([
      "no-raw-colors bg-red-500",
    ])
  })

  test("a name the project lists itself still counts", () => {
    const code = `import { tv } from "tailwind-variants"\nconst tone = tv({ base: "bg-red-500" })\nexport const A = () => <p className={tone()} />`
    expect(
      lint(code, {
        shadcn: { ignoreFunctions: ["tv"], variantFunctions: ["tv"] },
      })
    ).toEqual(["no-raw-colors bg-red-500"])
  })
})
