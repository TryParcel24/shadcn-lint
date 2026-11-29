// The Solid v2 regression matrix: every rule has a failing and a passing
// case here, linted by test/solid-matrix.test.ts under ESLint and Oxlint,
// on Node and on Bun. Lines marked "passes" must stay silent.
import { merge } from "solid-js"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SaveButton } from "@/components/wrappers"

export function Matrix(props: {
  active: () => boolean
  name: string
  class?: string
  value: number
}) {
  const merged = merge({ class: "rounded-full" }, props)
  return (
    <main>
      {/* no-restyle */}
      <Button class={{ "bg-blue-500": props.active() }}>Fails</Button>
      <SaveButton class="shadow-lg">Fails through a wrapper</SaveButton>
      <Button class={merged.class}>Fails: merge's default</Button>
      <Button variant="outline">Passes</Button>
      <Button class={props.class}>Passes: a received class</Button>
      {/* no-raw-colors */}
      <p class={{ "text-red-600": props.active() }}>Fails</p>
      <p class={{ "text-muted-foreground": props.active() }}>Passes</p>
      {/* no-arbitrary-values */}
      <div class={["p-[13px]", { "mt-[7px]": props.active() }]}>Fails</div>
      <div class={["p-3", { "mt-2": props.active() }]}>Passes</div>
      {/* no-inline-styles */}
      <div style={{ "background-color": "#fff" }}>Fails</div>
      <div style="color: red">Fails: a string style</div>
      <div style={{ "--accent": "#123456" }}>Fails: a hardcoded color</div>
      <div style={{ "--progress": `${props.value}%` }}>Passes</div>
      {/* no-unknown-classes */}
      <div class={{ "flex-cols": props.active() }}>Fails</div>
      <div class={{ "flex flex-col": props.active() }}>Passes</div>
      {/* require-static-classes */}
      <Badge class={{ [props.name]: props.active() }}>Fails</Badge>
      <Badge tone="danger" class={{ "mt-2": props.active() }}>
        Passes: the condition is not a class
      </Badge>
    </main>
  )
}
