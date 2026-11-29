// Linted by test/oxlint.test.ts with settings.shadcn.framework "solid":
// the wrappers' class reaches Button however each one forwards it.
import { merge, omit } from "solid-js"

import { Button } from "@/components/ui/button"
import {
  FixedButton,
  GhostButton,
  LabeledButton,
  MergedButton,
  OutlineButton,
  SaveButton,
} from "@/components/wrappers"

export function Page(props: { class?: string; label: string }) {
  const rest = omit(props, "label")
  const merged = merge({ class: "bg-red-500" }, props)
  return (
    <>
      <SaveButton class="rounded-full">Go</SaveButton>
      <OutlineButton class="rounded-full">Go</OutlineButton>
      <LabeledButton label="x" class="rounded-full">
        Go
      </LabeledButton>
      <GhostButton class="rounded-full">Go</GhostButton>
      <MergedButton class="rounded-full">Go</MergedButton>
      <FixedButton class="rounded-full">Go</FixedButton>
      <Button {...rest} class={rest.class}>
        {props.label}
      </Button>
      <Button class={merged.class}>Go</Button>
    </>
  )
}
