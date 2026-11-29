// A component's variant axes, from its cva/tv definitions and from props
// typed as a union of string literals, which is the same shape written
// without a factory. Messages list these so reuse is the first option.

import * as fs from "node:fs"
import * as path from "node:path"

import { walk } from "./ast"
import { barrelOf } from "./components"
import { mtimeOf, NODE_MODULES } from "./fs"
import { definingExportOf, exportsOf, importOf } from "./modules"
import { isSfc, parseSource } from "./parser"

export type VariantDefinition = {
  // buttonVariants, or the component whose props declare the axes.
  name: string | null
  axes: Record<string, string[]>
  // A factory stands in for any component in its file; props do not. A
  // lookup a prop indexes is the last resort: it may cover only some of
  // the values, such as an icon map that skips the default.
  source: "factory" | "props" | "lookup"
}

const cache = new Map<
  string,
  {
    mtimeMs: number
    definitions: VariantDefinition[]
    uses: Map<string, Set<string>>
    // Other files an imported type was read from, at the mtime it had.
    deps: Map<string, number | null>
  }
>()

const VARIANT_FACTORIES = new Set(["cva", "tv"])

function keyName(node: any) {
  if (node.type === "Identifier") return node.name
  if (node.type === "Literal" && typeof node.value === "string")
    return node.value
  return null
}

function axesOf(config: any) {
  const axes: Record<string, string[]> = {}
  if (config?.type !== "ObjectExpression") return axes
  const variants = config.properties.find(
    (p: any) => p.type === "Property" && keyName(p.key) === "variants"
  )
  if (variants?.value?.type !== "ObjectExpression") return axes
  for (const axis of variants.value.properties) {
    if (axis.type !== "Property") continue
    const axisName = keyName(axis.key)
    if (!axisName || axis.value?.type !== "ObjectExpression") continue
    axes[axisName] = axis.value.properties
      .filter((p: any) => p.type === "Property")
      .map((p: any) => keyName(p.key))
      .filter((k: any): k is string => typeof k === "string")
  }
  return axes
}

// A factory, a literal union, `keyof typeof`, a type import that may
// hold a union, or a lookup indexed by a prop: `tones[props.tone]`.
const MAY_DEFINE_VARIANTS =
  /\b(?:cva|tv)\s*\(|\|\s*["']|\bkeyof\s+typeof\b|\bimport\s+type\b|\btype\s+[\w$]+\s*[,}]|[\w$\]]\[\s*[\w$]+(?:\.[\w$]+)?\s*(?:\]|\?\?|\|\||!|as\b)/

// How far a type is followed through parentheses, aliases and unions
// before it is given up as unreadable.
const MAX_TYPE_DEPTH = 8

// oxc keeps parentheses in the type AST; @typescript-eslint drops them.
function unwrapType(type: any) {
  let out = type
  for (
    let depth = 0;
    out?.type === "TSParenthesizedType" && depth < MAX_TYPE_DEPTH;
    depth++
  ) {
    out = out.typeAnnotation
  }
  return out
}

// The keys of `const VARIANTS = { ... } as const`, the axis a lookup
// object declares. Null when a spread or a computed key hides one: a
// partial list of variants is worse than none.
function objectKeys(object: any) {
  if (object?.type !== "ObjectExpression") return null
  const keys: string[] = []
  for (const property of object.properties) {
    if (property.type !== "Property" || property.computed) return null
    const key = keyName(property.key)
    if (!key) return null
    keys.push(key)
  }
  return keys.length ? keys : null
}

// Null unless every member is a string literal (or undefined, for `?:`).
// A same-file alias and `keyof typeof` a lookup object name the same axis
// as an inline union, which is how a design system without cva writes it.
function literalValues(
  input: any,
  declared: Declarations,
  depth = 0
): string[] | null {
  const type = unwrapType(input)
  if (!type || depth > MAX_TYPE_DEPTH) return null
  if (type.type === "TSTypeReference" && type.typeName?.type === "Identifier") {
    const found = typeNamed(type.typeName.name, declared)
    return found ? literalValues(found.type, found.declared, depth + 1) : null
  }
  if (
    type.type === "TSTypeOperator" &&
    type.operator === "keyof" &&
    type.typeAnnotation?.type === "TSTypeQuery" &&
    type.typeAnnotation.exprName?.type === "Identifier"
  ) {
    return objectKeys(declared.objects.get(type.typeAnnotation.exprName.name))
  }
  if (type.type === "TSUnionType") {
    const values: string[] = []
    for (const member of type.types) {
      if (member.type === "TSUndefinedKeyword") continue
      const nested = literalValues(member, declared, depth + 1)
      if (!nested) return null
      values.push(...nested)
    }
    return values.length ? values : null
  }
  if (
    type.type === "TSLiteralType" &&
    type.literal?.type === "Literal" &&
    typeof type.literal.value === "string"
  ) {
    return [type.literal.value as string]
  }
  return null
}

// Follows intersections, unions and same-file aliases, so
// `React.ComponentProps<"div"> & Props` resolves.
function axesOfPropsType(
  input: any,
  declared: Declarations,
  depth = 0
): Record<string, string[]> {
  const axes: Record<string, string[]> = {}
  const type = unwrapType(input)
  if (!type || depth > MAX_TYPE_DEPTH) return axes
  if (type.type === "TSIntersectionType") {
    for (const member of type.types) {
      Object.assign(axes, axesOfPropsType(member, declared, depth + 1))
    }
    return axes
  }
  // A props union (an anchor or a button, one set of variants): only what
  // every member accepts is a variant of the component.
  if (type.type === "TSUnionType") {
    const [first, ...rest]: Record<string, string[]>[] = type.types.map(
      (member: any) => axesOfPropsType(member, declared, depth + 1)
    )
    for (const [name, values] of Object.entries(first ?? {})) {
      const shared = values.filter((value) =>
        rest.every((other) => other[name]?.includes(value))
      )
      if (shared.length) axes[name] = shared
    }
    return axes
  }
  if (type.type === "TSTypeReference" && type.typeName?.type === "Identifier") {
    const found = typeNamed(type.typeName.name, declared)
    return found ? axesOfPropsType(found.type, found.declared, depth + 1) : axes
  }
  const members =
    type.type === "TSTypeLiteral"
      ? type.members
      : type.type === "TSInterfaceBody"
        ? type.body
        : null
  if (!members) return axes
  for (const member of members) {
    if (member.type !== "TSPropertySignature") continue
    const key = keyName(member.key)
    const values = literalValues(
      member.typeAnnotation?.typeAnnotation,
      declared
    )
    if (key && values) axes[key] = values
  }
  return axes
}

type Declarations = {
  types: Map<string, any>
  objects: Map<string, any>
  // Type names imported from another file: `import type { Tone } from`.
  imports: Map<string, { spec: string; name: string }>
  file: string
  // The files followed for this file's types.
  deps: Set<string>
}

// A type by name: declared in the file, or imported from a file the
// project owns. A type re-exported through a barrel is not followed.
function typeNamed(name: string, declared: Declarations) {
  const local = declared.types.get(name)
  if (local) return { type: local, declared }
  const imported = declared.imports.get(name)
  if (!imported || !declared.file) return null
  const binding = definingExportOf(imported.spec, imported.name, declared.file)
  if (!binding || NODE_MODULES.test(binding.file)) return null
  if (binding.file === declared.file) return null
  const cached = declarationsOfFile(binding.file, declared.deps)
  const type = cached?.types.get(binding.name)
  // The cached declarations are shared; the files followed from them
  // belong to whichever file is reading now.
  return cached && type
    ? { type, declared: { ...cached, deps: declared.deps } }
    : null
}

const declarationsCache = new Map<
  string,
  { mtimeMs: number; declared: Declarations | null }
>()

function declarationsOfFile(file: string, deps: Set<string>) {
  deps.add(file)
  const mtimeMs = mtimeOf(file)
  if (mtimeMs === null || isSfc(file)) return null
  const cached = declarationsCache.get(file)
  if (cached && cached.mtimeMs === mtimeMs) return cached.declared
  let declared: Declarations | null = null
  try {
    declared = declarationsIn(
      parseSource(fs.readFileSync(file, "utf-8"), file),
      file,
      deps
    )
  } catch {
    declared = null
  }
  declarationsCache.set(file, { mtimeMs, declared })
  return declared
}

// The file's aliases and interfaces, plus the object literals a
// `keyof typeof` can name. `as const` and `satisfies` wrap the object.
// An interface is its body and the same-file interfaces it extends.
function declarationsIn(
  ast: any,
  file = "",
  deps: Set<string> = new Set()
): Declarations {
  const types = new Map<string, any>()
  const objects = new Map<string, any>()
  const imports = new Map<string, { spec: string; name: string }>()
  for (const statement of ast.body ?? []) {
    if (statement.type !== "ImportDeclaration") continue
    const spec = statement.source?.value
    if (typeof spec !== "string") continue
    for (const specifier of statement.specifiers ?? []) {
      if (specifier.type !== "ImportSpecifier") continue
      const name = specifier.imported?.name ?? specifier.imported?.value
      if (typeof name === "string" && specifier.local?.name) {
        imports.set(specifier.local.name, { spec, name })
      }
    }
  }
  walk(ast, (node) => {
    if (
      node.type === "TSTypeAliasDeclaration" &&
      node.id?.type === "Identifier"
    ) {
      types.set(node.id.name, node.typeAnnotation)
    } else if (
      node.type === "TSInterfaceDeclaration" &&
      node.id?.type === "Identifier"
    ) {
      const heritage = (node.extends ?? [])
        .filter((h: any) => h.expression?.type === "Identifier")
        .map((h: any) => ({ type: "TSTypeReference", typeName: h.expression }))
      types.set(
        node.id.name,
        heritage.length
          ? { type: "TSIntersectionType", types: [...heritage, node.body] }
          : node.body
      )
    } else if (
      node.type === "VariableDeclarator" &&
      node.id?.type === "Identifier"
    ) {
      const init =
        node.init?.type === "TSAsExpression" ||
        node.init?.type === "TSSatisfiesExpression"
          ? node.init.expression
          : node.init
      if (init?.type === "ObjectExpression") objects.set(node.id.name, init)
    }
  })
  return { types, objects, imports, file, deps }
}

// A component's name, its function, and its props type: the first
// parameter's annotation, else the props a typed variable names, the
// way Solid's `const Badge: Component<BadgeProps> = (props) => ...` and
// React's `FC<Props>` do.
function componentSignature(node: any) {
  if (node.type === "FunctionDeclaration" && node.id?.type === "Identifier") {
    const param = node.params?.[0]
    return {
      name: node.id.name as string,
      fn: node,
      param,
      type: param?.typeAnnotation?.typeAnnotation,
    }
  }
  if (
    node.type === "VariableDeclarator" &&
    node.id?.type === "Identifier" &&
    (node.init?.type === "ArrowFunctionExpression" ||
      node.init?.type === "FunctionExpression")
  ) {
    const param = node.init.params?.[0]
    const typed = node.id.typeAnnotation?.typeAnnotation
    const generic =
      /^[A-Z]/.test(node.id.name) && typed?.type === "TSTypeReference"
        ? (typed.typeArguments ?? typed.typeParameters)?.params?.[0]
        : undefined
    return {
      name: node.id.name as string,
      fn: node.init,
      param,
      // `{ variant = "default" }: Props` or `props: Props`; the
      // annotation sits on the pattern either way.
      type: param?.typeAnnotation?.typeAnnotation ?? generic,
    }
  }
  return null
}

function unwrapExpression(node: any): any {
  while (
    node?.type === "TSAsExpression" ||
    node?.type === "TSNonNullExpression" ||
    node?.type === "TSSatisfiesExpression" ||
    node?.type === "ParenthesizedExpression"
  ) {
    node = node.expression
  }
  return node
}

// The prop an index reads: `props.tone`, a `tone` destructured from the
// props, either with a fallback (`?? "info"`, `|| "info"`).
function indexedProp(node: any, param: any) {
  let index = unwrapExpression(node)
  if (
    index?.type === "LogicalExpression" &&
    (index.operator === "??" || index.operator === "||")
  ) {
    index = unwrapExpression(index.left)
  }
  const pattern = param?.type === "AssignmentPattern" ? param.left : param
  if (
    index?.type === "MemberExpression" &&
    !index.computed &&
    index.object?.type === "Identifier" &&
    pattern?.type === "Identifier" &&
    index.object.name === pattern.name
  ) {
    return index.property?.name ?? null
  }
  if (index?.type === "Identifier" && pattern?.type === "ObjectPattern") {
    for (const prop of pattern.properties) {
      if (prop.type !== "Property" || prop.computed) continue
      const value =
        prop.value?.type === "AssignmentPattern" ? prop.value.left : prop.value
      if (value?.type === "Identifier" && value.name === index.name) {
        return keyName(prop.key)
      }
    }
  }
  return null
}

// Axes a component's body reveals by indexing a same-file lookup with a
// prop: `tones[props.tone]` accepts the lookup's keys. Two lookups on
// one prop agree on what both have; a prop indexed into anything that
// cannot be read is not an axis, since its list would be partial.
function axesOfLookups(fn: any, param: any, declared: Declarations) {
  const found = new Map<string, string[] | null>()
  const own = boundNames(param)
  walkUnshadowed(fn.body, own, (node) => {
    if (node.type !== "MemberExpression" || !node.computed) return
    const prop = indexedProp(node.property, param)
    if (!prop) return
    const object = unwrapExpression(node.object)
    const keys =
      object?.type === "Identifier"
        ? objectKeys(declared.objects.get(object.name))
        : null
    const seen = found.get(prop)
    if (seen === null) return
    if (!keys) {
      found.set(prop, null)
      return
    }
    found.set(prop, seen ? seen.filter((key) => keys.includes(key)) : keys)
  })
  const axes: Record<string, string[]> = {}
  for (const [prop, keys] of found) if (keys?.length) axes[prop] = keys
  return axes
}

// The names a parameter pattern binds.
function boundNames(pattern: any, out = new Set<string>()) {
  if (!pattern) return out
  switch (pattern.type) {
    case "Identifier":
      out.add(pattern.name)
      break
    case "AssignmentPattern":
      boundNames(pattern.left, out)
      break
    case "RestElement":
      boundNames(pattern.argument, out)
      break
    case "ArrayPattern":
      for (const element of pattern.elements) boundNames(element, out)
      break
    case "ObjectPattern":
      for (const prop of pattern.properties) {
        boundNames(prop.type === "RestElement" ? prop : prop.value, out)
      }
      break
    case "TSParameterProperty":
      boundNames(pattern.parameter, out)
      break
  }
  return out
}

const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
])

// Walks a body but not into a nested function whose parameters rebind
// one of `names`: in `items.map((props) => icons[props.variant])` that
// `props` is an item, not the component's props. A render callback that
// leaves them alone, such as `{(item) => tones[props.tone]}`, is read.
function walkUnshadowed(
  node: any,
  names: Set<string>,
  visit: (node: any) => void
) {
  if (!node || typeof node.type !== "string") return
  if (FUNCTIONS.has(node.type)) {
    const rebound = new Set<string>()
    for (const param of node.params ?? []) boundNames(param, rebound)
    if ([...rebound].some((name) => names.has(name))) return
  }
  visit(node)
  for (const key of Object.keys(node)) {
    if (key === "parent") continue
    const value = node[key]
    if (Array.isArray(value)) {
      for (const child of value) walkUnshadowed(child, names, visit)
    } else if (value && typeof value.type === "string") {
      walkUnshadowed(value, names, visit)
    }
  }
}

// The identifiers a function or `const` names, following the same-file
// types it references, so `props: ButtonProps` reaches the
// `VariantProps<typeof buttonVariants>` its interface extends.
function namesIn(node: any, types: Map<string, any>) {
  const names = new Set<string>()
  const pending = [node]
  while (pending.length) {
    walk(pending.pop(), (child) => {
      if (child.type !== "Identifier" || names.has(child.name)) return
      names.add(child.name)
      const type = types.get(child.name)
      if (type) pending.push(type)
    })
  }
  return names
}

// The file's definitions, and the factories each function or `const`
// names in its body or its props, so a factory is offered only to the
// components that use it.
function readVariants(source: string, file: string) {
  const definitions: VariantDefinition[] = []
  const uses = new Map<string, Set<string>>()
  const deps = new Set<string>()
  if (!MAY_DEFINE_VARIANTS.test(source)) return { definitions, uses, deps }
  let ast: any
  try {
    ast = parseSource(source, file)
  } catch {
    return { definitions, uses, deps }
  }
  const declared = declarationsIn(ast, file, deps)
  const scopes = new Map<string, any>()
  const types = new Map<string, any>()
  walk(ast, (node, parent) => {
    if (
      (node.type === "FunctionDeclaration" ||
        node.type === "VariableDeclarator" ||
        node.type === "TSTypeAliasDeclaration" ||
        node.type === "TSInterfaceDeclaration") &&
      node.id?.type === "Identifier"
    ) {
      const into = node.type.startsWith("TS") ? types : scopes
      if (!into.has(node.id.name)) into.set(node.id.name, node)
    }
    if (node.type === "CallExpression") {
      if (node.callee?.type !== "Identifier") return
      if (!VARIANT_FACTORIES.has(node.callee.name)) return
      // cva(base, config); tv(config) or tv(base, config).
      const [first, second] = node.arguments
      const config =
        node.callee.name === "tv" && first?.type === "ObjectExpression"
          ? first
          : second
      const axes = axesOf(config)
      if (!Object.keys(axes).length) return
      const name =
        parent?.type === "VariableDeclarator" &&
        parent.id?.type === "Identifier"
          ? parent.id.name
          : null
      definitions.push({ name, axes, source: "factory" })
      return
    }
    const signature = componentSignature(node)
    if (!signature) return
    const typed = axesOfPropsType(signature.type, declared)
    if (Object.keys(typed).length) {
      definitions.push({ name: signature.name, axes: typed, source: "props" })
      return
    }
    // A declared type wins outright; a lookup is read only without one.
    const looked = axesOfLookups(signature.fn, signature.param, declared)
    if (Object.keys(looked).length) {
      definitions.push({ name: signature.name, axes: looked, source: "lookup" })
    }
  })
  const factories = new Set(
    definitions.flatMap((d) => (d.source === "factory" && d.name ? d.name : []))
  )
  if (!factories.size) return { definitions, uses, deps }
  for (const [name, node] of scopes) {
    const used = [...namesIn(node, types)].filter(
      (n) => n !== name && factories.has(n)
    )
    if (used.length) uses.set(name, new Set(used))
  }
  return { definitions, uses, deps }
}

export function extractVariantDefinitions(source: string, file = "x.tsx") {
  return readVariants(source, file).definitions
}

function fileVariantsOf(file: string) {
  const mtimeMs = mtimeOf(file)
  if (mtimeMs === null) return null
  const cached = cache.get(file)
  if (
    cached &&
    cached.mtimeMs === mtimeMs &&
    [...cached.deps].every(([dep, at]) => mtimeOf(dep) === at)
  )
    return cached
  let read: ReturnType<typeof readVariants>
  try {
    read = readVariants(fs.readFileSync(file, "utf-8"), file)
  } catch {
    read = { definitions: [], uses: new Map(), deps: new Set() }
  }
  const deps = new Map([...read.deps].map((dep) => [dep, mtimeOf(dep)]))
  const entry = {
    mtimeMs,
    definitions: read.definitions,
    uses: read.uses,
    deps,
  }
  cache.set(file, entry)
  return entry
}

export function variantDefinitionsOf(file: string) {
  return fileVariantsOf(file)?.definitions ?? []
}

// A `buttonVariants` may live in the barrel beside Button.vue. Only the
// factory named after the component: a barrel speaks for many
// components, so its first factory is no one's by default.
function barrelDefinitionFor(file: string, expected: string) {
  const barrel = isSfc(file) ? barrelOf(path.dirname(file)) : null
  if (!barrel) return null
  const exported = [...exportsOf(barrel).values()]
  if (!exported.some((binding) => binding.file === file)) return null
  return variantDefinitionsOf(barrel).find((d) => d.name === expected) ?? null
}

// A `buttonVariants` kept in button-variants.ts, so button.tsx exports
// only components. Only the factory named after the component, and only
// from the project, relative or through an alias: a package's factories
// are not the project's.
function importedDefinitionFor(file: string, expected: string) {
  const imported = importOf(file, expected)
  if (!imported) return null
  const binding = definingExportOf(imported.spec, imported.name, file)
  if (!binding || NODE_MODULES.test(binding.file)) return null
  return (
    variantDefinitionsOf(binding.file).find(
      (d) => d.name === binding.name && d.source === "factory"
    ) ?? null
  )
}

// The definition for a component: the cva named after it
// (buttonVariants for Button), else the component's own props (Text),
// else the cva named after it imported from the project, else the
// first cva the component uses, else a lookup its props index. An SFC
// is its file's only component, so any cva in it is the component's.
// Another component's props, cva, or lookups never apply.
function definitionFor(file: string, component: string) {
  const expected =
    component.charAt(0).toLowerCase() + component.slice(1) + "Variants"
  const read = fileVariantsOf(file)
  const definitions = read?.definitions ?? []
  if (!definitions.length) {
    return (
      barrelDefinitionFor(file, expected) ??
      importedDefinitionFor(file, expected)
    )
  }
  return (
    definitions.find((d) => d.name === expected) ??
    definitions.find((d) => d.name === component && d.source === "props") ??
    importedDefinitionFor(file, expected) ??
    definitions.find(
      (d) =>
        d.source === "factory" &&
        (isSfc(file) || (!!d.name && !!read?.uses.get(component)?.has(d.name)))
    ) ??
    definitions.find((d) => d.name === component && d.source === "lookup") ??
    null
  )
}

export function variantNamesFor(file: string, component: string) {
  const values = definitionFor(file, component)?.axes.variant
  return values?.length ? values : null
}

// The values of the component's size axis. Spacing findings offer them,
// because padding on a button usually means size.
export function sizeNamesFor(file: string, component: string) {
  const values = definitionFor(file, component)?.axes.size
  return values?.length ? values : null
}

// Props that choose a look the way `variant` does, in the order one is
// preferred when a component has no `variant` axis.
const APPEARANCE_AXES = [
  "tone",
  "intent",
  "appearance",
  "color",
  "colorScheme",
  "kind",
  "theme",
]

// What a message offers instead of a restyle: the variant names, or,
// for a component whose look is another prop, that prop's values spelled
// as props (`tone="info"`) so the name of the prop is not lost.
export function appearanceChoicesFor(file: string, component: string) {
  const axes = definitionFor(file, component)?.axes
  if (!axes) return null
  if (axes.variant?.length) return axes.variant
  for (const axis of APPEARANCE_AXES) {
    const values = axes[axis]
    if (values?.length) return values.map((value) => `${axis}="${value}"`)
  }
  return null
}
