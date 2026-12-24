import { useMemo, useState } from 'react'

// Printed by scripts/mathlib_docs.mjs; update it when the data is regenerated.
const MATHLIB = 'Mathlib 539ea30 (2026-11-05)'
// Docstrings of the Mathlib constants the proofs use (scripts/mathlib_docs.mjs). A missing file just means no descriptions.
type Entry = string | { doc?: string; sig?: string }
let docs: Promise<Record<string, Entry>> | null = null
const loadDocs = () => docs ??= fetch(`${import.meta.env.BASE_URL}data/mathlib-docs.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}))
// Fetched on the first hover, not when the page opens.
function useDocs(): [Record<string, Entry>, () => void] {
  const [value, setValue] = useState<Record<string, Entry>>({})
  return [value, () => { void loadDocs().then(setValue) }]
}

// Lean source as selectable text. Mathlib names are underlined; hovering or focusing one shows its docstring.
export function LeanCode({ code, mathlib }: { code: string; mathlib: string[] }) {
  const [descriptions, fetchDocs] = useDocs()
  const [tip, setTip] = useState<{ name: string; x: number; y: number } | null>(null)
  const byLast = useMemo(() => new Map(mathlib.map(n => [n.split('.').at(-1)!, n])), [mathlib])
  const show = (e: React.SyntheticEvent<HTMLElement>, name: string) => { fetchDocs(); const r = e.currentTarget.getBoundingClientRect(); setTip({ name, x: Math.max(8, Math.min(r.left, window.innerWidth - 360)), y: r.bottom + 4 }) }
  const entry = tip && (typeof descriptions[tip.name] === 'string' ? { doc: descriptions[tip.name] as string } : descriptions[tip.name] as { doc?: string; sig?: string } | undefined)
  return <><code>{code.split(/([A-Za-z_][\w'.]*)/).map((part, i) => {
    const full = i % 2 ? byLast.get(part.replace(/\.+$/, '').split('.').at(-1)!) : undefined
    return full ? <span key={i} className="rr-ml" tabIndex={0} onMouseEnter={e => show(e, full)} onFocus={e => show(e, full)} onMouseLeave={() => setTip(null)} onBlur={() => setTip(null)}>{part}</span> : part
  })}</code>
    {tip && <span className="rr-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}><strong>{tip.name}</strong>{entry?.doc ? entry.doc : entry?.sig ? <code>{entry.sig}</code> : 'No description in Mathlib.'}<small>{!entry?.doc && entry?.sig ? 'No docstring; this is the statement. ' : ''}Matched by name, not checked by Lean. {MATHLIB}.</small></span>}</>
}
