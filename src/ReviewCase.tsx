import { useEffect, useMemo, useState } from 'react'
import { Equal, EqualNot, CircleHelp } from 'lucide-react'
import { MathText } from './MathText'
import RouteReader from './RouteReader'
import { evidenceOf, type Pair } from './pair'
import { reviewKeys } from './store'
import { emptyReview, parseReview, reviewIsStale, routeChoices, statementChoices, type Review, type StatementJudgment } from './reviewState'

export function readReview(key: string): Review {
  try { return parseReview(localStorage.getItem(key)) } catch { return { ...emptyReview } }
}

export const relationText = { 'lean-stronger': 'Lean proves more than the informal statement', 'lean-weaker': 'Lean proves less than the informal statement', different: 'Lean states something different' } as const

// Curated labels mark Lean names with backticks; math stays in MathText.
export function Rich({ text }: { text: string }) {
  return <>{text.split(/`([^`]+)`/).map((part, i) => i % 2 ? <code key={i}>{part}</code> : <MathText key={i} text={part} />)}</>
}

// Nothing is selected until the reviewer chooses; choosing the selected answer again clears it.
function Verdict<T extends string>({ label, value, choices, disabled, onChange }: { label: string; value: T; choices: [T, string][]; disabled: boolean; onChange: (value: T) => void }) {
  return <div className="review-verdict" role="radiogroup" aria-label={label} aria-disabled={disabled}>
    {choices.filter(([choice]) => choice !== 'unreviewed').map(([choice, text]) => <button type="button" role="radio" key={choice} aria-checked={value === choice} disabled={disabled} onClick={() => onChange(value === choice ? 'unreviewed' as T : choice)}>{text}</button>)}
  </div>
}

// Statement question in two steps: is it the same, and if not, how. The detail is optional; "It differs" alone is already a verdict.
function StatementVerdict({ value, disabled, onChange }: { value: StatementJudgment; disabled: boolean; onChange: (value: StatementJudgment) => void }) {
  const top = value === 'unreviewed' ? null : value === 'equivalent' ? 'same' : value === 'unclear' ? 'unclear' : 'differs'
  const pick = (answer: 'same' | 'differs' | 'unclear', next: StatementJudgment) => onChange(top === answer ? 'unreviewed' : next)
  const refine: [StatementJudgment, string][] = [['lean-stronger', 'Lean proves more'], ['lean-weaker', 'Lean proves less']]
  return <div className="review-verdict-stack">
    <div className="review-verdict is-big" role="radiogroup" aria-label="Does the Lean statement say the same thing?" aria-disabled={disabled}>
      <button type="button" role="radio" aria-checked={top === 'same'} disabled={disabled} onClick={() => pick('same', 'equivalent')}><Equal size={20} aria-hidden="true" /> Same</button>
      <button type="button" role="radio" aria-checked={top === 'differs'} disabled={disabled} onClick={() => pick('differs', 'different')}><EqualNot size={20} aria-hidden="true" /> It differs</button>
      <button type="button" role="radio" aria-checked={top === 'unclear'} disabled={disabled} onClick={() => pick('unclear', 'unclear')}><CircleHelp size={20} aria-hidden="true" /> Can't tell</button>
    </div>
    {top === 'differs' && <div className="review-verdict is-refine" role="radiogroup" aria-label="How does it differ?" aria-disabled={disabled}>
      <span>How? (optional)</span>
      {refine.map(([choice, text]) => <button type="button" role="radio" key={choice} aria-checked={value === choice} disabled={disabled} onClick={() => onChange(value === choice ? 'different' : choice)}>{text}</button>)}
    </div>}
  </div>
}

export default function ReviewCase({ pair }: { pair: Pair }) {
  const key = reviewKeys(pair.id).review
  const evidence = useMemo(() => evidenceOf(pair), [pair])
  const [review, setReview] = useState<Review>(() => readReview(key))
  const [saveError, setSaveError] = useState(false)
  const [mode, setMode] = useState<'statement' | 'argument' | 'blueprint' | 'practice'>('statement')
  useEffect(() => { setReview(readReview(key)); setMode('statement') }, [key])
  function update(next: Review) {
    const stored = { ...next, evidence }
    setReview(stored)
    try { localStorage.setItem(key, JSON.stringify(stored)); setSaveError(false) } catch { setSaveError(true) }
  }
  const stale = reviewIsStale(review, evidence)
  const reviewable = pair.status !== 'sketch'
  const { gap } = pair
  const label = (choices: [string, string][], value: string) => choices.find(([v]) => v === value)?.[1]
  const notes = mode === 'statement' ? review.statementNotes : review.routeNotes

  const noTarget = <div className="review-gate" role="status"><strong>No Lean target to review yet.</strong><p>This case has no checked Lean statement or proof, only an unchecked sketch. There is nothing to compare, so judgments are switched off. The informal text is shown for reference.</p></div>
  return <section aria-label="Faithfulness review">
    <div className="review-stage-switch" role="group" aria-label="Review question">
      <button type="button" aria-pressed={mode === 'statement'} onClick={() => setMode('statement')}>Statement{reviewable && review.statement !== 'unreviewed' && <small>✓ {label(statementChoices, review.statement)}</small>}</button>
      <button type="button" aria-pressed={mode === 'argument'} onClick={() => setMode('argument')}>Proof route{reviewable && review.route !== 'unreviewed' && <small>✓ {label(routeChoices, review.route)}</small>}</button>
      {reviewable && <button type="button" aria-pressed={mode === 'blueprint'} onClick={() => setMode('blueprint')}>Blueprint</button>}
      {reviewable && <button type="button" aria-pressed={mode === 'practice'} onClick={() => setMode('practice')}>Practice</button>}
    </div>
    {mode === 'statement' ? <div className="review-reading">
      {!reviewable && noTarget}
      {gap && <section className="review-gap" role="note"><strong>{relationText[gap.relation]}.</strong> <Rich text={gap.note} /></section>}
      <div className="statement-comparison">
        <section className="review-reading-panel"><h4 className="review-panel-label">Informal claim</h4><div className="review-claim"><MathText text={pair.statement} /></div></section>
        {reviewable && <section className="review-reading-panel"><h4 className="review-panel-label">Lean target</h4>{pair.target ? <pre className="review-target"><code>{pair.target}</code></pre> : <p className="review-missing">No Lean statement is recorded for this pair.</p>}{pair.reading && <p className="review-reading-text"><small>In words (AI draft, unchecked)</small> <MathText text={pair.reading} /></p>}</section>}
      </div>
    </div> : <div className="review-reading">
      {!reviewable ? <>{noTarget}<section className="review-proof-text"><h4 className="review-panel-label">Intended argument (informal, curated)</h4>{pair.proof.split(/\n\s*\n/).map((p, i) => <p key={i}><MathText text={p} /></p>)}</section></> : <>
        {mode === 'argument' && pair.routeNote && <p className="review-route-source"><strong>The Lean route.</strong> <Rich text={pair.routeNote} /></p>}
        <RouteReader key={pair.id} caseId={pair.id} proof={pair.proof} source={pair.lean} constants={pair.constants} solutionTheorem={pair.theorem} reference={pair.routeMap} stepGraph={pair.stepGraph} view={mode === 'blueprint' ? 'blueprint' : 'route'} practice={mode === 'practice'} />
      </>}
    </div>}
    {reviewable && mode !== 'practice' && mode !== 'blueprint' && <section className="review-record"><h4 className="review-record-title">{mode === 'statement' ? 'Does the Lean statement say the same thing as the informal claim?' : 'Does the proof follow the route?'}</h4>
      {stale && <div className="faithfulness-stale" role="status"><strong>The evidence changed, or this review predates versioning.</strong><p>Your judgments may refer to an earlier version. Recheck the evidence before recording a new one. Your notes will be kept.</p><button type="button" onClick={() => update({ ...review, statement: 'unreviewed', route: 'unreviewed' })}>Start review of current evidence</button></div>}
      {saveError && <p role="alert">Could not save locally. Your changes will be lost when you leave this page.</p>}
      <fieldset className="review-fields" disabled={stale}>
        {mode === 'statement'
          ? <StatementVerdict value={review.statement} disabled={stale} onChange={statement => update({ ...review, statement })} />
          : <Verdict label="Route comparison" value={review.route} choices={routeChoices} disabled={stale} onChange={route => update({ ...review, route })} />}
        <textarea className="review-note" value={notes} onChange={e => update({ ...review, [mode === 'statement' ? 'statementNotes' : 'routeNotes']: e.target.value })} placeholder="Note (optional, kept in this browser only)" aria-label="Notes" rows={2} />
      </fieldset>
    </section>}
  </section>
}
