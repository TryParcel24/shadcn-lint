// Linted by test/oxlint.test.ts with settings.shadcn.framework set to
// "solid": Solid v2's `class` takes an object of classes, keyed by class
// and valued by a condition.
import { Button } from "@/components/ui/button"

export function SolidCheck(props: { active: () => boolean; name: string }) {
  return (
    <>
      <div class={{ "bg-red-500 flex": props.active(), "p-[13px]": true }} />
      <div class={["mt-2", { "flex-cols": props.active() }]} />
      <Button class={{ "bg-blue-500": props.active() }}>Go</Button>
      <Button class={{ [props.name]: props.active() }}>Go</Button>
      <div style={{ color: "#333" }} />
    </>
  )
}
