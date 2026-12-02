import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { typedNumber } from '@/lib/typedNumber'

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>

/**
 * A whole-number field that writes once, when it is left: on blur or Enter.
 * While it has focus it holds exactly what is typed, empty included, so a
 * number can be cleared and typed afresh. Escape puts back what was there, and
 * a field left empty writes nothing. See `typedNumber` (UX-4-7).
 */
export function CommitNumberInput({ value, onCommit, onKeyDown, onBlur, ...rest }: InputProps & {
  value: number
  onCommit: (n: number) => void
}) {
  // What is being typed, or null when the field is showing `value`.
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = typedNumber(draft)
    setDraft(null)
    if (n !== null && n !== value) onCommit(n)
  }
  return (
    <Input
      {...rest}
      type="number"
      value={draft ?? String(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => { commit(); onBlur?.(e) }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit() }
        else if (e.key === 'Escape' && draft !== null) { e.preventDefault(); e.stopPropagation(); setDraft(null) }
        onKeyDown?.(e)
      }}
    />
  )
}
