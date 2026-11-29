// Linted by test/oxlint.test.ts: variants read from typed props and
// lookups, not from a factory.
import { Alert } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Chip } from "@/components/ui/chip"

export function Variants() {
  return (
    <>
      <Badge class="bg-red-500 px-8">New</Badge>
      <Alert class="bg-red-500">Saved</Alert>
      <Chip class="bg-red-500">Tag</Chip>
    </>
  )
}
