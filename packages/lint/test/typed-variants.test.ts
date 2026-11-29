// Variants without a factory: props typed as literal unions, including
// through `Component<Props>`, extended interfaces and type imports, and
// lookups a prop indexes. Messages offer what the source declares, and
// nothing when it declares nothing readable.

import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import parser from "@typescript-eslint/parser"
import { Linter } from "eslint"
import { describe, expect, test } from "vitest"

import { plugin } from "../src/index"
import { resetFsMemo } from "../src/project/fs"
import {
  extractVariantDefinitions,
  variantDefinitionsOf,
  variantNamesFor,
} from "../src/project/variants"

const axes = (source: string) =>
  extractVariantDefinitions(source).map((d) => [d.name, d.axes])

describe("typed variant axes", () => {
  test("a props type a typed variable names", () => {
    for (const type of ["Component", "ParentComponent", "React.FC"]) {
      expect(
        axes(
          `type P = { variant?: "a" | "b" }\nexport const Button: ${type}<P> = (props) => <button />`
        )
      ).toEqual([["Button", { variant: ["a", "b"] }]])
    }
    // A lowercase name is not a component.
    expect(
      axes(
        `type P = { variant?: "a" | "b" }\nconst render: Fn<P> = (props) => null`
      )
    ).toEqual([])
  })

  test("an interface and the same-file interfaces it extends", () => {
    expect(
      axes(
        `interface Base { variant?: "a" | "b" }\ninterface P extends Base, JSX.HTMLAttributes<HTMLElement> { size?: "sm" }\nexport function Button(props: P) { return <button /> }`
      )
    ).toEqual([["Button", { variant: ["a", "b"], size: ["sm"] }]])
  })

  test("a lookup indexed by a prop lists that prop's values", () => {
    expect(
      axes(
        `const tones = { info: "x", danger: "y" }\nexport function Badge(props: { tone?: string }) { return <span class={tones[props.tone ?? "info"]} /> }`
      )
    ).toEqual([["Badge", { tone: ["info", "danger"] }]])
    expect(
      axes(
        `const sizes = { sm: "h-7", lg: "h-9" }\nexport function Badge({ size = "sm" }: { size?: string }) { return <span class={sizes[size]} /> }`
      )
    ).toEqual([["Badge", { size: ["sm", "lg"] }]])
  })

  test("lookups agree on what both have; an unreadable one gives no list", () => {
    expect(
      axes(
        `const a = { x: "1", y: "2", z: "3" }\nconst b = { x: "1", y: "2" }\nexport function Badge(props: { tone?: string }) { return <span class={cn(a[props.tone!], b[props.tone ?? "x"])} /> }`
      )
    ).toEqual([["Badge", { tone: ["x", "y"] }]])
    expect(
      axes(
        `const a = { x: "1" }\nexport function Badge(props: { tone?: string }) { return <span class={cn(a[props.tone!], other[props.tone!])} /> }`
      )
    ).toEqual([])
    expect(
      axes(
        `const a = { x: "1", ...more }\nexport function Badge(props: { tone?: string }) { return <span class={a[props.tone!]} /> }`
      )
    ).toEqual([])
  })

  test("the declared type wins over a lookup", () => {
    expect(
      axes(
        `const t = { x: "1", y: "2" }\nexport function Badge(props: { tone?: "x" }) { return <span class={t[props.tone!]} /> }`
      )
    ).toEqual([["Badge", { tone: ["x"] }]])
  })

  test("classes built from a prop declare nothing", () => {
    expect(
      axes(
        `export function Chip(props: { variant?: string }) { return <span class={"chip-" + props.variant} /> }`
      )
    ).toEqual([])
  })

  test("a lookup is a last resort: an imported factory wins over it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadcn-lint-lookup-"))
    try {
      fs.writeFileSync(
        path.join(dir, "alert-variants.ts"),
        `import { cva } from "class-variance-authority"\nexport const alertVariants = cva("p-4", { variants: { variant: { default: "a", destructive: "b", warning: "c" } } })\n`
      )
      const alert = path.join(dir, "alert.tsx")
      // An icon map that skips the default is not the list of variants.
      fs.writeFileSync(
        alert,
        `import { alertVariants } from "./alert-variants"\nconst icons = { destructive: "!", warning: "?" }\nexport function Alert({ variant, className }: { variant?: string; className?: string }) { return <div className={alertVariants({ variant, className })}>{icons[variant!]}</div> }\n`
      )
      expect(variantNamesFor(alert, "Alert")).toEqual([
        "default",
        "destructive",
        "warning",
      ])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test("a nested function that rebinds the props is not read", () => {
    expect(
      axes(
        `const icons = { a: "1" }\nexport function List(props: { items: any[] }) { return <ul>{props.items.map((props) => <li>{icons[props.variant]}</li>)}</ul> }`
      )
    ).toEqual([])
    // A callback that leaves them alone still reads the component's props.
    expect(
      axes(
        `const tones = { a: "1", b: "2" }\nexport function List(props: { tone?: string; items: any[] }) { return <ul>{props.items.map((item) => <li class={tones[props.tone!]}>{item}</li>)}</ul> }`
      )
    ).toEqual([["List", { tone: ["a", "b"] }]])
  })

  test("a type two files away refreshes every file that reads it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadcn-lint-types2-"))
    try {
      const c = path.join(dir, "c.ts")
      fs.writeFileSync(c, `export type V = "a" | "b"\n`)
      fs.writeFileSync(
        path.join(dir, "b.ts"),
        `import type { V } from "./c"\nexport type W = V\n`
      )
      const readers = ["x.tsx", "y.tsx"].map((name) => {
        const file = path.join(dir, name)
        fs.writeFileSync(
          file,
          `import type { W } from "./b"\nexport function Button(props: { variant?: W }) { return <button /> }\n`
        )
        return file
      })
      for (const file of readers) {
        expect(variantDefinitionsOf(file)[0]?.axes.variant).toEqual(["a", "b"])
      }
      fs.writeFileSync(c, `export type V = "a" | "b" | "c"\n`)
      const later = new Date(Date.now() + 5000)
      fs.utimesSync(c, later, later)
      resetFsMemo()
      for (const file of readers) {
        expect(variantDefinitionsOf(file)[0]?.axes.variant).toEqual([
          "a",
          "b",
          "c",
        ])
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test("an imported type is read from its file, and re-read when it changes", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadcn-lint-types-"))
    try {
      const types = path.join(dir, "types.ts")
      const button = path.join(dir, "button.tsx")
      fs.writeFileSync(types, `export type Variant = "a" | "b"\n`)
      fs.writeFileSync(
        button,
        `import type { Variant } from "./types"\nexport function Button(props: { variant?: Variant }) { return <button /> }\n`
      )
      expect(variantDefinitionsOf(button).map((d) => d.axes)).toEqual([
        { variant: ["a", "b"] },
      ])
      fs.writeFileSync(types, `export type Variant = "a" | "b" | "c"\n`)
      const later = new Date(Date.now() + 5000)
      fs.utimesSync(types, later, later)
      // File stats are memoized for a second; a linter run sees the edit after.
      resetFsMemo()
      expect(variantDefinitionsOf(button).map((d) => d.axes)).toEqual([
        { variant: ["a", "b", "c"] },
      ])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("messages from typed variants", () => {
  const ROOT = path.join(__dirname, "fixtures/solid")
  const HEADER = `import { Alert } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Chip } from "@/components/ui/chip"
`
  function lint(body: string, restyle: unknown = "error") {
    return new Linter({ cwd: ROOT })
      .verify(
        `${HEADER}export const A = () => <>${body}</>`,
        [
          {
            files: ["**/*.tsx"],
            languageOptions: {
              parser,
              parserOptions: { ecmaFeatures: { jsx: true } },
            },
            plugins: { shadcn: plugin },
            settings: { shadcn: { framework: "solid" } },
            rules: { "shadcn/no-restyle": restyle },
          },
        ] as any,
        { filename: path.join(ROOT, "app/page.tsx") }
      )
      .map((m) => m.message)
  }

  test("a tone axis is offered as props, with the sizes", () => {
    expect(lint(`<Badge class="bg-red-500 px-8">x</Badge>`)).toEqual([
      expect.stringContaining(
        'Use a variant: tone="info", tone="success", tone="danger". Add a new variant in components/ui/badge.tsx'
      ),
      expect.stringContaining("Use a size (sm, md)"),
    ])
  })

  test("a lookup's keys are the variants", () => {
    expect(lint(`<Alert class="bg-red-500">x</Alert>`)).toEqual([
      expect.stringContaining("Use a variant: default, destructive."),
    ])
  })

  test("no readable metadata, no invented choices", () => {
    expect(lint(`<Chip class="bg-red-500 px-8">x</Chip>`)).toEqual([
      '"bg-red-500" is not allowed on <Chip>: <Chip> owns its color. Add a variant in components/ui/chip.tsx only if the design explicitly calls for this treatment.',
      expect.stringMatching(
        /^"px-8" is not allowed on <Chip>: <Chip> owns its spacing\. For space around it/
      ),
    ])
  })

  test("a contract's own words still interpolate the choices", () => {
    expect(
      lint(`<Badge class="bg-red-500">x</Badge>`, [
        "error",
        {
          contracts: [
            { pattern: "^Badge$", message: "Pick one of {{variants}}." },
          ],
        },
      ])
    ).toEqual(['Pick one of tone="info", tone="success", tone="danger".'])
  })
})
