// Installs the packed @shadcn/lint into a real Solid v2 + Tailwind v4
// project outside the workspace and checks it end to end:
//
// 1. The fixture typechecks against the pinned Solid v2 packages, so the
//    patterns the tests rely on are real Solid v2, not look-alikes.
// 2. Oxlint and ESLint, from the installed tarball with framework set
//    to "solid", report exactly test/fixtures/solid/matrix.expected.json
//    on app/matrix.tsx, under Node and, when it is on PATH, Bun.
// 3. The installed package's exports, types, and Tailwind worker are
//    there, and its types compile in the downstream project.
// 4. Each run is timed twice, first and second run.
//
// Needs a build and network access. Run: node scripts/smoke-solid.mjs
// Check a tarball made elsewhere, such as one from scripts/pack-fork.mjs,
// with --tarball <file>. Keep the project for inspection with --keep.

import { execSync, spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const FIXTURE = path.join(PKG_DIR, "test/fixtures/solid")
const keep = process.argv.includes("--keep")
const tarballFlag = process.argv.indexOf("--tarball")
const givenTarball =
  tarballFlag > 0 ? path.resolve(process.argv[tarballFlag + 1]) : null

// Pinned so a result names exactly what it ran against.
const VERSIONS = {
  "solid-js": "2.0.4",
  "@solidjs/web": "2.0.4",
  "class-variance-authority": "0.7.1",
  typescript: "5.9.3",
  tailwindcss: "4.3.3",
  eslint: "9.39.5",
  "@typescript-eslint/parser": "8.69.0",
  oxlint: "1.81.0",
}

const SETTINGS = { shadcn: { framework: "solid" } }
const RULES = {
  "shadcn/no-restyle": ["error", { allow: ["layout"] }],
  "shadcn/no-raw-colors": "error",
  "shadcn/no-arbitrary-values": "error",
  "shadcn/no-inline-styles": "error",
  "shadcn/no-unknown-classes": "error",
  "shadcn/require-static-classes": "error",
}
const FILE = "app/matrix.tsx"

const expected = JSON.parse(
  fs.readFileSync(path.join(FIXTURE, "matrix.expected.json"), "utf-8")
).findings.map((f) => `${f.rule} ${f.at}`)
expected.sort()

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadcn-lint-solid-smoke-"))
const run = (cmd, cwd = dir) =>
  execSync(cmd, { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf-8" })

let failures = 0
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}`)
  if (!ok) {
    failures++
    if (detail) console.log(detail.replace(/^/gm, "     "))
  }
}

function lintWith(runtime, bin, args) {
  const started = performance.now()
  const result = spawnSync(runtime, [bin, ...args], {
    cwd: dir,
    encoding: "utf-8",
    timeout: 120_000,
  })
  const ms = Math.round(performance.now() - started)
  if (result.error) throw result.error
  return { stdout: result.stdout, stderr: result.stderr, ms }
}

function eslintPlaces(out) {
  return JSON.parse(out)
    .flatMap((file) => file.messages)
    .map(
      (m) =>
        `${(m.ruleId ?? "fatal").replace("shadcn/", "")} ${m.line}:${m.column}`
    )
    .sort()
}

function oxlintPlaces(out) {
  return JSON.parse(out)
    .diagnostics.filter((d) => d.code?.startsWith("shadcn("))
    .map((d) => {
      const { line, column } = d.labels[0].span
      return `${d.code.slice("shadcn(".length, -1)} ${line}:${column}`
    })
    .sort()
}

try {
  // 1. Pack the build and copy the fixture.
  const tarball =
    givenTarball ??
    run(`pnpm pack --pack-destination ${JSON.stringify(dir)}`, PKG_DIR)
      .trim()
      .split("\n")
      .pop()
  for (const entry of ["app", "components", "lib", "components.json"]) {
    fs.cpSync(path.join(FIXTURE, entry), path.join(dir, entry), {
      recursive: true,
    })
  }
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "solid-smoke", private: true, type: "module" })
  )
  fs.writeFileSync(
    path.join(dir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        jsx: "preserve",
        jsxImportSource: "@solidjs/web",
        module: "ESNext",
        moduleResolution: "Bundler",
        target: "ES2022",
        noEmit: true,
        skipLibCheck: true,
        baseUrl: ".",
        paths: { "@/*": ["./*"] },
      },
      include: ["**/*.ts", "**/*.tsx"],
      exclude: ["node_modules"],
    })
  )
  fs.writeFileSync(
    path.join(dir, "eslint.config.mjs"),
    `import { plugin as shadcn } from "@shadcn/lint"
import parser from "@typescript-eslint/parser"

export default [
  {
    files: ["**/*.tsx"],
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { shadcn },
    settings: ${JSON.stringify(SETTINGS)},
    rules: ${JSON.stringify(RULES)},
  },
]
`
  )
  fs.writeFileSync(
    path.join(dir, ".oxlintrc.json"),
    JSON.stringify({
      jsPlugins: ["@shadcn/lint"],
      categories: { correctness: "off" },
      settings: SETTINGS,
      rules: RULES,
    })
  )

  // 2. Install the tarball beside the pinned Solid v2 project.
  run(
    `pnpm add -D --ignore-workspace ${JSON.stringify(tarball)} ${Object.entries(
      VERSIONS
    )
      .map(([name, version]) => `${name}@${version}`)
      .join(" ")}`
  )
  const installed = JSON.parse(
    fs.readFileSync(
      path.join(dir, "node_modules/@shadcn/lint/package.json"),
      "utf-8"
    )
  )
  console.log(
    `installed @shadcn/lint ${installed.version} from ${path.basename(tarball)}`
  )
  for (const name of Object.keys(VERSIONS)) {
    const pkg = JSON.parse(
      fs.readFileSync(
        path.join(dir, "node_modules", name, "package.json"),
        "utf-8"
      )
    )
    console.log(`  ${name} ${pkg.version}`)
  }

  // The package as a project meets it: exports, types, the worker.
  const pkgDir = path.join(dir, "node_modules/@shadcn/lint")
  for (const file of [
    "dist/index.js",
    "dist/index.d.ts",
    "dist/tailwind-worker.js",
  ]) {
    check(`the package has ${file}`, fs.existsSync(path.join(pkgDir, file)))
  }
  const ruleIds = JSON.parse(
    spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { plugin } from "@shadcn/lint"; console.log(JSON.stringify(Object.keys(plugin.rules).sort()))`,
      ],
      { cwd: dir, encoding: "utf-8" }
    ).stdout || "[]"
  )
  check(
    "the package exports the six rules",
    JSON.stringify(ruleIds) ===
      JSON.stringify(
        Object.keys(RULES)
          .map((r) => r.slice(7))
          .sort()
      ),
    JSON.stringify(ruleIds)
  )
  fs.writeFileSync(
    path.join(dir, "lint-types.ts"),
    `import { plugin } from "@shadcn/lint"\nexport const ruleNames: string[] = Object.keys(plugin.rules)\n`
  )

  // 3. The fixture is real Solid v2, and the package's types compile.
  const tsc = spawnSync(
    process.execPath,
    [path.join(dir, "node_modules/typescript/bin/tsc"), "-p", "."],
    { cwd: dir, encoding: "utf-8" }
  )
  check(
    "the fixture and the package types typecheck against Solid v2",
    tsc.status === 0,
    tsc.stdout
  )

  // 4. Every linter and runtime reports the matrix, cold and warm.
  const bun = spawnSync("bun", ["--version"], { encoding: "utf-8" })
  const runtimes = [["node", process.execPath, process.version]]
  if (bun.status === 0) runtimes.push(["bun", "bun", bun.stdout.trim()])
  else console.log("skip bun: not on PATH")
  const linters = [
    [
      "oxlint",
      path.join(dir, "node_modules/oxlint/bin/oxlint"),
      ["--format", "json", FILE],
      oxlintPlaces,
    ],
    [
      "eslint",
      path.join(dir, "node_modules/eslint/bin/eslint.js"),
      ["--format", "json", FILE],
      eslintPlaces,
    ],
  ]
  const timings = []
  for (const [runtimeName, runtime, version] of runtimes) {
    for (const [linterName, bin, args, places] of linters) {
      const label = `${linterName} on ${runtimeName} ${version}`
      const cold = lintWith(runtime, bin, args)
      const warm = lintWith(runtime, bin, args)
      const found = places(cold.stdout)
      check(
        `${label} reports the matrix`,
        JSON.stringify(found) === JSON.stringify(expected),
        `expected ${JSON.stringify(expected)}\nfound    ${JSON.stringify(found)}\n${cold.stderr}`
      )
      check(
        `${label} runs without a fallback warning`,
        !`${cold.stderr}${warm.stderr}`.includes("[@shadcn/lint]"),
        cold.stderr
      )
      timings.push({ label, cold: cold.ms, warm: warm.ms })
    }
  }
  console.log(
    "\ntimings (ms, one file, process start included; cold is the first run):"
  )
  for (const { label, cold, warm } of timings) {
    console.log(
      `  ${label.padEnd(34)} cold ${String(cold).padStart(5)}  warm ${String(warm).padStart(5)}`
    )
  }
} finally {
  if (keep) console.log(`\nkept ${dir}`)
  else fs.rmSync(dir, { recursive: true, force: true })
}

if (failures) {
  console.log(`\n${failures} check(s) failed`)
  process.exit(1)
}
console.log("\nall checks passed")
