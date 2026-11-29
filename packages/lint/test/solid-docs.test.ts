// The configurations docs/solid.md tells people to copy, run as written
// against the Solid fixture: the Oxlint and ESLint blocks have to report
// the six-rule matrix. Needs a build.

import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import { createRequire } from "node:module"
import * as os from "node:os"
import * as path from "node:path"
import { pathToFileURL } from "node:url"
import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { binOf, buildUsable, PKG_DIR, plugin } from "./built"

const ROOT = path.join(PKG_DIR, "test/fixtures/solid")
const DOC = path.join(PKG_DIR, "../../docs/solid.md")
const FILE = "app/matrix.tsx"

const expected = JSON.parse(
  fs.readFileSync(path.join(ROOT, "matrix.expected.json"), "utf-8")
)
  .findings.map((f: any) => `${f.rule} ${f.at}`)
  .sort()

// The first fenced block of `lang` under the `## heading` section.
function blockUnder(heading: string, lang: string) {
  const doc = fs.readFileSync(DOC, "utf-8")
  const section = doc.slice(doc.indexOf(`\n## ${heading}\n`))
  const match = section.match(new RegExp("```" + lang + "\\n([\\s\\S]*?)```"))
  if (!match) throw new Error(`no ${lang} block under ## ${heading}`)
  return match[1]
}

const resolve = createRequire(import.meta.url).resolve
const url = (file: string) => JSON.stringify(pathToFileURL(file).href)

describe.skipIf(!buildUsable)(
  "docs/solid.md configurations",
  { timeout: 120_000 },
  () => {
    let dir: string
    beforeAll(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadcn-lint-solid-docs-"))
    })
    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

    const run = (bin: string, args: string[]) => {
      const result = spawnSync(process.execPath, [bin, ...args], {
        cwd: ROOT,
        encoding: "utf-8",
        timeout: 60_000,
      })
      if (result.error) throw result.error
      return result.stdout
    }

    test("the Oxlint block", () => {
      const config = JSON.parse(blockUnder("Oxlint", "json"))
      // The package name resolves in a project; here it is the build.
      config.jsPlugins = [plugin]
      const file = path.join(dir, ".oxlintrc.json")
      fs.writeFileSync(file, JSON.stringify(config))
      const out = JSON.parse(
        run(binOf("oxlint"), ["-f", "json", "-c", file, FILE])
      )
      const found = out.diagnostics
        .filter((d: any) => d.code?.startsWith("shadcn("))
        .map(
          (d: any) =>
            `${d.code.slice(7, -1)} ${d.labels[0].span.line}:${d.labels[0].span.column}`
        )
        .sort()
      expect(found).toEqual(expected)
    })

    test("the ESLint block", () => {
      const source = blockUnder("ESLint", "js")
        .replace(`"@shadcn/lint"`, url(plugin))
        .replace(
          `"@typescript-eslint/parser"`,
          url(resolve("@typescript-eslint/parser"))
        )
        .replace(`"eslint/config"`, url(resolve("eslint/config")))
      const file = path.join(dir, "eslint.config.mjs")
      fs.writeFileSync(file, source)
      const out = JSON.parse(
        run(binOf("eslint"), ["-f", "json", "-c", file, FILE])
      )
      const found = out
        .flatMap((f: any) => f.messages)
        .map(
          (m: any) =>
            `${m.ruleId?.replace("shadcn/", "")} ${m.line}:${m.column}`
        )
        .sort()
      expect(found).toEqual(expected)
    })
  }
)
