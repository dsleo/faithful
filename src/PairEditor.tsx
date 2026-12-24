import { useEffect, useMemo, useState } from 'react'
import { newId, statementOf, type Pair } from './pair'
import { parseLean } from './leanOutline'
import { splitSteps } from './proofSteps'
import { MathText } from './MathText'

const STATEMENT = 'For every natural number $n$, …'
const PROOF = 'We argue by induction on $n$. The case $n = 0$ is immediate. …'
const LEAN = 'import Mathlib\n\n/-- Step 1: … -/\nlemma first_step … := by\n  …\n\ntheorem main_result … := by\n  …'

/** Informal on the left, Lean on the right; below each field, what the app will make of it. */
export default function PairEditor({ pair, onSave, onCancel }: { pair?: Pair; onSave: (pair: Pair) => void; onCancel: () => void }) {
  const [name, setName] = useState(pair?.name ?? '')
  const [statement, setStatement] = useState(pair?.statement ?? '')
  const [proof, setProof] = useState(pair?.proof ?? '')
  const [lean, setLean] = useState(pair?.lean ?? '')
  const [theorem, setTheorem] = useState(pair?.theorem ?? '')
  // Empty means "read it from the main theorem", so it follows later edits of the Lean.
  const [target, setTarget] = useState(() => pair?.target && !(pair.theorem && statementOf(pair.lean, pair.theorem) === pair.target) ? pair.target : '')
  const [savedTarget] = useState(target)
  const [error, setError] = useState('')

  const steps = useMemo(() => splitSteps(proof), [proof])
  const decls = useMemo(() => parseLean(lean), [lean])
  const theorems = decls.filter(d => d.kind === 'theorem' || d.kind === 'lemma')
  const main = theorems.find(d => d.name === theorem) ?? theorems.at(-1) // the main result usually comes last
  const derived = useMemo(() => main ? statementOf(lean, main.name) : null, [lean, main])
  const sorries = decls.filter(d => d.hasSorry).length
  const dirty = name !== (pair?.name ?? '') || statement !== (pair?.statement ?? '') || proof !== (pair?.proof ?? '') || lean !== (pair?.lean ?? '') || target !== savedTarget

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const shown = target.trim() || derived
    if (!shown) { setError('Add a Lean statement, or Lean code with a theorem in it.'); return }
    try {
      // The drafts of an imported pair are matched to its steps and declarations by content, so they survive an edit.
      onSave({ ...pair, id: pair?.id ?? newId(), status: 'yours', name: name.trim(), statement: statement.trim(), proof: proof.trim(), lean: lean.trimEnd(), target: shown, theorem: main?.name })
    } catch { setError('This browser could not store the pair (its storage is full or switched off). Nothing was saved.') }
  }

  return <form className="editor" onSubmit={submit}>
    <h2>{pair ? 'Edit the pair' : 'Add a pair'}</h2>
    <label className="editor-field">Name<input required pattern=".*\S.*" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Infinitude of primes" /></label>
    <div className="editor-columns">
      <fieldset><legend className="review-panel-label">Informal</legend>
        <label className="editor-field">Statement<small>LaTeX between $ signs</small><textarea required rows={5} value={statement} onChange={e => setStatement(e.target.value)} placeholder={STATEMENT} /></label>
        {statement.trim() && <div className="editor-preview review-claim"><MathText text={statement} /></div>}
        <label className="editor-field">Proof<small>Split into one step per sentence</small><textarea rows={14} value={proof} onChange={e => setProof(e.target.value)} placeholder={PROOF} /></label>
        {steps.length > 0 && <div className="editor-preview"><strong>{steps.length} {steps.length === 1 ? 'step' : 'steps'}</strong><ol>{steps.map((s, i) => <li key={i}><MathText text={s.text} /></li>)}</ol></div>}
      </fieldset>
      <fieldset><legend className="review-panel-label">Lean</legend>
        <label className="editor-field">Proof<small>The whole file, definitions and lemmas included</small><textarea className="is-code" rows={14} spellCheck={false} value={lean} onChange={e => setLean(e.target.value)} placeholder={LEAN} /></label>
        <label className="rr-text-button editor-file">Open a .lean file<input type="file" accept=".lean,text/plain" className="rr-sr" onChange={e => { const input = e.currentTarget, file = input.files?.[0]; void file?.text().then(setLean).catch(() => setError('The file could not be read.')); input.value = '' }} /></label>
        {lean.trim() && <p className="editor-found" role="status">{decls.length ? `${decls.length} ${decls.length === 1 ? 'declaration' : 'declarations'} found.` : 'No declaration found.'}{sorries > 0 && <span className="rr-warn"> {sorries} with sorry.</span>} The code is not run through Lean here.</p>}
        {theorems.length > 1 && <label className="editor-field">Main theorem<select value={main?.name} onChange={e => setTheorem(e.target.value)}>{theorems.map(d => <option key={d.name}>{d.name}</option>)}</select></label>}
        <label className="editor-field">Statement<small>{derived ? 'Read from the main theorem; write here to replace it' : 'Needed when there is no theorem above'}</small><textarea className="is-code" rows={5} spellCheck={false} value={target} onChange={e => setTarget(e.target.value)} placeholder={derived ? '' : 'theorem main_result … : …'} /></label>
        {!target.trim() && derived && <pre className="review-target"><code>{derived}</code></pre>}
      </fieldset>
    </div>
    {error && <p role="alert" className="rr-warn">{error}</p>}
    <div className="editor-actions">
      <button type="submit" className="rr-primary">{pair ? 'Save changes' : 'Add and review'}</button>
      <button type="button" className="rr-text-button" onClick={() => { if (!dirty || confirm('Discard what you typed?')) onCancel() }}>Cancel</button>
    </div>
  </form>
}
