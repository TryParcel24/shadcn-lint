// The Solid v2 regression matrix: fixtures/solid/app/matrix.tsx has a
// failing and a passing case for each of the six rules. In process, the
// findings are asserted exactly. Then the built plugin lints the same
// file under ESLint and Oxlint, on Node and on Bun, and every run has to
// report the same rules at the same places.

import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import { createRequire } from "node:module"
import * as os from "node:os"
import * as path from "node:path"
import { pathToFileURL } from "node:url"
import parser from "@typescript-eslint/parser"
import { Linter } from "eslint"
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { plugin as source } from "../src/index"
import { binOf, buildUsable, PKG_DIR, plugin } from "./built"

const ROOT = path.join(PKG_DIR, "test/fixtures/solid")
const FILE = "app/matrix.tsx"
const SETTINGS = { shadcn: { framework: "solid" } }
const RULES = {
  "shadcn/no-restyle": ["error", { allow: ["layout"] }],
  "shadcn/no-raw-colors": "error",
  "shadcn/no-arbitrary-values": "error",
  "shadcn/no-inline-styles": "error",
  "shadcn/no-unknown-classes": "error",
  "shadcn/require-static-classes": "error",
}

// rule, line:column, and how the message begins. Shared with
// scripts/smoke-solid.mjs, which lints a real Solid v2 install.
const EXPECTED: [string, string, string][] = JSON.parse(
  fs.readFileSync(path.join(ROOT, "matrix.expected.json"), "utf-8")
).findings.map((f: any) => [f.rule, f.at, f.message])

const places = EXPECTED.map(([rule, at]) => `${rule} ${at}`).sort()

describe("solid v2 matrix", () => {
  test("each rule fails where marked and passes elsewhere (ESLint, in process)", () => {
    const filename = path.join(ROOT, FILE)
    const found = new Linter({ cwd: ROOT })
      .verify(
        fs.readFileSync(filename, "utf-8"),
        [
          {
            files: ["**/*.tsx"],
            languageOptions: {
              parser,
              parserOptions: { ecmaFeatures: { jsx: true } },
            },
            plugins: { shadcn: source },
            settings: SETTINGS,
            rules: RULES,
          },
        ] as any,
        { filename }
      )
      .map((m) => [
        m.ruleId?.replace("shadcn/", "") ?? "",
        `${m.line}:${m.column}`,
        m.message,
      ])
      // Rules at one place report in configuration order.
      .sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : 0))
    expect(found).toHaveLength(EXPECTED.length)
    EXPECTED.forEach(([rule, at, start], i) => {
      expect(found[i][0]).toBe(rule)
      expect(found[i][1]).toBe(at)
      expect(found[i][2]?.startsWith(start)).toBe(true)
    })
    // All six rules are exercised.
    expect(new Set(found.map(([rule]) => rule)).size).toBe(6)
  })
})

const RUN_TIMEOUT = 60_000
const bunAvailable = spawnSync("bun", ["--version"]).status === 0

describe.skipIf(!buildUsable)(
  "solid v2 matrix across linters and runtimes",
  { timeout: RUN_TIMEOUT * 4 },
  () => {
    let dir: string
    let eslintConfig: string
    let oxlintConfig: string

    beforeAll(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadcn-lint-solid-"))
      const tsParser = createRequire(import.meta.url).resolve(
        "@typescript-eslint/parser"
      )
      eslintConfig = path.join(dir, "eslint.config.mjs")
      fs.writeFileSync(
        eslintConfig,
        `import parser from ${JSON.stringify(pathToFileURL(tsParser).href)}
import { plugin } from ${JSON.stringify(pathToFileURL(plugin).href)}

export default [
  {
    files: ["**/*.tsx"],
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { shadcn: plugin },
    settings: ${JSON.stringify(SETTINGS)},
    rules: ${JSON.stringify(RULES)},
  },
]
`
      )
      oxlintConfig = path.join(dir, ".oxlintrc.json")
      fs.writeFileSync(
        oxlintConfig,
        JSON.stringify({
          jsPlugins: [plugin],
          settings: SETTINGS,
          rules: RULES,
        })
      )
    })

    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

    function run(runtime: string, args: string[]) {
      const result = spawnSync(runtime, args, {
        cwd: ROOT,
        encoding: "utf-8",
        timeout: RUN_TIMEOUT,
      })
      if (result.error) throw result.error
      // A Tailwind worker that failed would fall back with a warning.
      expect(result.stderr).not.toContain("[@shadcn/lint]")
      return result.stdout
    }

    function eslint(runtime: string) {
      const out = run(runtime, [
        binOf("eslint"),
        "--format",
        "json",
        "-c",
        eslintConfig,
        FILE,
      ])
      return JSON.parse(out)
        .flatMap((file: any) => file.messages)
        .map(
          (m: any) => `${m.ruleId.replace("shadcn/", "")} ${m.line}:${m.column}`
        )
        .sort()
    }

    function oxlint(runtime: string) {
      const out = run(runtime, [
        binOf("oxlint"),
        "--format",
        "json",
        "-c",
        oxlintConfig,
        FILE,
      ])
      return JSON.parse(out)
        .diagnostics.filter((d: any) => d.code?.startsWith("shadcn("))
        .map((d: any) => {
          const { line, column } = d.labels[0].span
          return `${d.code.slice("shadcn(".length, -1)} ${line}:${column}`
        })
        .sort()
    }

    test("ESLint on Node", () => {
      expect(eslint(process.execPath)).toEqual(places)
    })

    test("Oxlint on Node", () => {
      expect(oxlint(process.execPath)).toEqual(places)
    })

    test.skipIf(!bunAvailable)("ESLint on Bun", () => {
      expect(eslint("bun")).toEqual(places)
    })

    test.skipIf(!bunAvailable)("Oxlint on Bun", () => {
      expect(oxlint("bun")).toEqual(places)
    })
  }
)
