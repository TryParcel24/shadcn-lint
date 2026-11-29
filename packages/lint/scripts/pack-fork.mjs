// Fork only: packs @shadcn/lint from a clean checkout as a prerelease
// that names its commit, so it is never mistaken for an official
// release of the same version. The tarball is byte-reproducible for a
// given commit and lockfile, so its checksum pins it. Nothing is
// published. See FORK.md.
//
// Run: node scripts/pack-fork.mjs [--out <dir>]   (default: ../../artifacts)

import { execSync } from "node:child_process"
import { createHash } from "node:crypto"
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const ROOT = path.resolve(PKG_DIR, "../..")
const outFlag = process.argv.indexOf("--out")
const out = path.resolve(
  outFlag > 0 ? process.argv[outFlag + 1] : path.join(ROOT, "artifacts")
)
const run = (cmd, cwd = PKG_DIR) =>
  execSync(cmd, {
    cwd,
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf-8",
  })

if (run("git status --porcelain", ROOT).trim()) {
  console.error("The working tree has changes. Commit or stash them first.")
  process.exit(1)
}
const sha = run("git rev-parse --short=7 HEAD", ROOT).trim()
const manifestPath = path.join(PKG_DIR, "package.json")
const original = fs.readFileSync(manifestPath, "utf-8")
const manifest = JSON.parse(original)
// A letter first: a semver identifier that is all digits may not start
// with a zero, and a short SHA can.
const version = `${manifest.version}-solid.g${sha}`

fs.mkdirSync(out, { recursive: true })
run("pnpm build")
let tarball
try {
  fs.writeFileSync(
    manifestPath,
    JSON.stringify({ ...manifest, version }, null, 2) + "\n"
  )
  tarball = run(`pnpm pack --pack-destination ${JSON.stringify(out)}`)
    .trim()
    .split("\n")
    .pop()
} finally {
  fs.writeFileSync(manifestPath, original)
}

const bytes = fs.readFileSync(tarball)
const sha256 = createHash("sha256").update(bytes).digest("hex")
const integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`
console.log(`commit     ${run("git rev-parse HEAD", ROOT).trim()}`)
console.log(`version    ${version}`)
console.log(`tarball    ${tarball}`)
console.log(`sha256     ${sha256}`)
console.log(`integrity  ${integrity}`)
console.log(
  `\nCheck it: node scripts/smoke-solid.mjs --tarball ${JSON.stringify(tarball)}`
)
