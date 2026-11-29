// React: `class` is a prop of its own here, not the className. A class
// set on Fancy lands on the div, so Fancy wraps nothing.
import { Button } from "@/components/ui/button"

export function Fancy(props: { className?: string; class?: string }) {
  return (
    <div className={props.className}>
      <Button className={props.class} />
    </div>
  )
}
