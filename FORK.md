# About this fork

This is a temporary fork of [shadcn-ui/lint](https://github.com/shadcn-ui/lint)
that adds first-class Solid v2 support to `@shadcn/lint`. The licence
(MIT), attribution, architecture, and public plugin API are upstream's,
unchanged. Every change is meant to go upstream; this file,
`packages/lint/scripts/pack-fork.mjs`, and the `artifacts/` ignore line
are the only fork-only parts and are never part of an upstream PR.

Base: upstream `main` at `529de36` (`@shadcn/lint` 0.2.5).

## What it adds

- `settings.shadcn.framework: "solid"`: Solid v2 class objects
  (`class={{ "bg-primary": active() }}`) and string styles are checked,
  received `props.class` is accepted, findings name the prop `class`.
- Wrappers that forward `class` through `props.class`, or through `merge`
  and `omit` from `solid-js`, are judged by the component they wrap.
- Variants without a factory, for every framework: `Component<Props>` and
  `FC<Props>`, extended interfaces, imported unions, prop-indexed lookups,
  and a `tone`-style axis when there is no `variant`.
- A six-rule Solid v2 regression matrix across ESLint and Oxlint on Node
  and Bun, a smoke test against a real Solid 2.0.4 install, and
  [docs/solid.md](./docs/solid.md).

React, Vue, Svelte, and Astro behave as upstream: without the setting,
the registry corpus counts and every pre-existing test are unchanged.

## Build a pinned artifact

Do not install this fork from git: the build output (`dist/`) is not
committed, so a git dependency has no plugin to load. Install a packed
tarball instead.

```bash
git checkout <commit>
pnpm install --frozen-lockfile
pnpm --filter @shadcn/lint exec node scripts/pack-fork.mjs
```

The script requires a clean tree, builds, and packs into `artifacts/` as
`@shadcn/lint@<upstream version>-solid.g<short sha>`, for example
`0.2.5-solid.g1a2b3c4`, so the fork is never mistaken for an official
release. It prints the commit, the SHA-256, and the npm integrity. The
tarball is byte-reproducible: the same commit and lockfile produce the
same checksum, so the checksum pins the artifact.

Verify it in a clean Solid v2 project before handing it on:

```bash
pnpm --filter @shadcn/lint exec node scripts/smoke-solid.mjs --tarball artifacts/shadcn-lint-<version>.tgz
```

This installs the tarball beside pinned Solid v2, Tailwind v4, ESLint,
and Oxlint versions, checks the exports, types, and Tailwind worker, and
checks that both linters report the six rule IDs with the expected
findings under Node and Bun.

## Use it in a project

Keep the package name `@shadcn/lint`, so configurations, `jsPlugins`
entries, and imports stay exactly as upstream documents them. Three ways
to provide the tarball, none of which requires publishing to a registry:

- **A GitHub release of this fork (preferred).** Attach the tarball to a
  prerelease tagged `v<version>`, for example
  `gh release create v0.2.5-solid.g1a2b3c4 artifacts/shadcn-lint-0.2.5-solid.g1a2b3c4.tgz --target <commit> --prerelease --latest=false`,
  and depend on the asset's URL:

  ```json
  {
    "devDependencies": {
      "@shadcn/lint": "https://github.com/TryParcel24/shadcn-lint/releases/download/v0.2.5-solid.g1a2b3c4/shadcn-lint-0.2.5-solid.g1a2b3c4.tgz"
    }
  }
  ```

  The lockfile records the asset's integrity, so a replaced asset fails
  the install. Never delete a release a project still installs from.

- **Vendored tarball.** For a project that must install without
  network access to github.com: commit the tarball, for example to
  `vendor/shadcn-lint-0.2.5-solid.g1a2b3c4.tgz`, and depend on
  `"file:vendor/shadcn-lint-0.2.5-solid.g1a2b3c4.tgz"`. A Docker build
  must then copy `vendor/` before its install.

- **A private registry, if you have one.** Publish the same tarball
  under a scope you own and alias it:
  `"@shadcn/lint": "npm:@your-scope/shadcn-lint@0.2.5-solid.g1a2b3c4"`.
  Publishing is a separate decision; nothing here does it.

Then run the package manager so the lockfile records the tarball and its
integrity, and commit both. Compare the integrity in the lockfile with
the one `pack-fork.mjs` printed. An existing Oxlint pipeline keeps its
command and `.oxlintrc.json`; add the setting:

```json
{
  "jsPlugins": ["@shadcn/lint"],
  "settings": { "shadcn": { "framework": "solid" } }
}
```

To upgrade, build a new artifact from a newer commit, release it, and
update the dependency and lockfile in one change.

## Adoption checklist for a Solid v2 project

1. On the current setup, record a baseline: the lint output and the time
   `oxlint` (or your lint script) takes.
2. Install the artifact and add `"framework": "solid"`. Keep every
   existing rule option and contract.
3. Run the linter. Sort the new findings into genuine design-system
   defects (restyles inside class objects, raw colors in keys, string
   styles) and anything that looks wrong. Report the second kind against
   this fork with a minimal snippet; do not loosen a rule to hide it.
4. Fix the genuine defects with the variants, tokens, and sizes the
   messages name.
5. Run the project's existing checks and compare the lint time with the
   baseline. Use the existing pipeline; do not add a second one.

## Roll back

Replace the dependency with the official release and update the
lockfile:

```bash
npm install -D @shadcn/lint@<official version>
```

Remove `settings.shadcn.framework` or leave it: the official release
ignores it, and Solid class-object keys then go unchecked again. No other
configuration changes.

## Stay in sync with upstream

```bash
git remote add upstream https://github.com/shadcn-ui/lint.git
git fetch upstream
git rebase upstream/main
pnpm install --frozen-lockfile && pnpm test && pnpm corpus:check
pnpm --filter @shadcn/lint exec node scripts/smoke-solid.mjs
```

Rebase rather than merge, so each change stays a separate commit that
can be offered upstream. Drop a commit once its upstream PR lands.
Changesets stay as files; the fork never runs the release workflow.

## Upstream contribution plan

Upstream has no open issues or PRs about Solid (checked at the base
commit). Its requirements are in [CONTRIBUTING.md](./CONTRIBUTING.md):
`pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm lint`,
`pnpm format:check`, and `pnpm corpus:check` must pass, with a changeset
per user-facing change. Proposed slices, each its own PR, in order:

1. **Typed variants without a factory** (framework-neutral; helps React
   today): `Component<Props>`/`FC<Props>`, extended interfaces, imported
   unions, prop-indexed lookups, and the `tone` fallback in messages.
   Needs its fixtures moved out of `test/fixtures/solid`, or lands after
   slice 3.
2. **The `framework` setting and Solid class objects**: the Solid reader,
   the README setting, and `test/solid-class-objects.test.ts`.
3. **Solid class forwarding and received props**: `merge`/`omit`
   carriers, `props.class`, `class` in messages, and `test/fixtures/solid`.
4. **Solid string styles, the regression matrix, and `smoke-solid.mjs`**.
5. **`docs/solid.md`** and the framework table, with the docs test.

Open each as an issue first to agree on the `framework` setting's name
and scope, since it is new public configuration. Record the upstream
links here as they are opened.

| Slice | Upstream issue | Upstream PR | Status     |
| ----- | -------------- | ----------- | ---------- |
| 1     |                |             | not opened |
| 2     |                |             | not opened |
| 3     |                |             | not opened |
| 4     |                |             | not opened |
| 5     |                |             | not opened |

## When to retire the fork

Return to the official package when an official release contains slices
2 to 4 (or equivalent support), passes `scripts/smoke-solid.mjs`, and
reports the same findings on the downstream projects as the last fork
artifact. Then follow [Roll back](#roll-back) and archive this fork.
