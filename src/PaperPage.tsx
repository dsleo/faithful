import type { MouseEvent } from 'react'
import type { Pair } from './pair'
import { MathText } from './MathText'
import { readReview, Rich } from './ReviewCase'
import { reviewKeys } from './store'
import { reviewIsStale, statementChoices } from './reviewState'

export type Result = Pair & { label: string; title: string; summary: string }
export const paper = { id: 'large-stepsizes', short: 'Large stepsizes', title: 'Large Stepsizes Accelerate Gradient Descent for Regularized Logistic Regression' }

/** The results of the paper. They share Lean files, which the data holds once. */
export async function loadPaper(): Promise<Result[]> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/large-stepsizes.json`)
  if (!r.ok) throw new Error(String(r.status))
  const data: { files: Record<string, string>; pairs: (Omit<Result, 'lean'> & { files: string[] })[] } = await r.json()
  return data.pairs.map(p => ({ ...p, lean: p.files.map(f => data.files[f]).join('\n') }))
}

function yourVerdict(pair: Pair): string {
  const review = readReview(reviewKeys(pair.id).review)
  if (review.statement === 'unreviewed') return 'Not reviewed'
  return reviewIsStale(review, pair.evidence!) ? 'Recheck: the evidence changed' : statementChoices.find(([v]) => v === review.statement)![1]
}

export default function PaperPage({ results, onOpen }: { results: Result[]; onOpen: (e: MouseEvent<HTMLAnchorElement>, id: string) => void }) {
  const link = (p: Result, text: string) => <a href={`?case=${p.id}`} onClick={e => onOpen(e, p.id)}>{text}</a>
  return <article className="paper">
    <p className="paper-by">Jingfeng Wu, Pierre Marion and Peter L. Bartlett, NeurIPS 2025. <a href="https://arxiv.org/abs/2506.02336">arXiv:2506.02336</a></p>
    <p className="paper-lead"><MathText text={'Gradient descent on $\\ell_2$-regularized logistic regression is usually run with a stepsize small enough for the risk to go down at every step. On separable data, the paper shows that much larger stepsizes, for which the risk first oscillates, need fewer steps: about $1/\\sqrt\\lambda$ instead of $1/\\lambda$ when the regularization $\\lambda$ is small.'} /></p>
    <p>The results below are formalized and proved in Lean 4. Lean checks the proofs, but not that each statement says what the paper says. An AI wrote the statements and the proofs, and no one else has compared them with the paper yet. Open a result to read the two side by side and record your judgment.</p>

    <h3>Results</h3>
    <table className="paper-results">
      <thead><tr><th scope="col">Result</th><th scope="col">What it says</th><th scope="col">Lean statement</th><th scope="col">Your review</th></tr></thead>
      <tbody>{results.map(p => <tr key={p.id}>
        <th scope="row">{link(p, p.label)}</th>
        <td><strong>{p.title}</strong><MathText text={p.summary} /></td>
        <td data-label="Lean statement">{p.gap ? <span className="paper-differs">Differs from print</span> : 'Meant as printed'}</td>
        <td data-label="Your review">{yourVerdict(p)}</td>
      </tr>)}</tbody>
    </table>

    <h3>Where the statements differ from print</h3>
    <dl className="paper-notes">{results.filter(p => p.gap).map(p => <div key={p.id}><dt>{link(p, p.label)}</dt><dd><Rich text={p.gap!.note} /></dd></div>)}</dl>

    <h3>Where the proofs differ</h3>
    <dl className="paper-notes">
      <div><dt>Proposition 6</dt><dd><MathText text={'The paper relies on a theorem of Srebro, Sridharan and Tewari. The Lean proof uses a PAC-Bayes argument instead, so it assumes no outside result.'} /></dd></div>
      <div><dt>Theorem 7</dt><dd><MathText text={'The paper says that the zeros of a nonzero analytic function on $\\R^d$ do not accumulate, which fails for $d\\ge2$. Lean uses analyticity along parallel lines, then Fubini. The theorem is unaffected.'} /></dd></div>
      <div><dt>Theorem 3</dt><dd><MathText text={'A slip in the gradient at $0$ changes the bound on the stepsize from $20$ to $40$. Only constants are affected.'} /></dd></div>
    </dl>

    <h3>What was checked</h3>
    <p>The project builds with Lean 4.38.0-rc2, Mathlib (3b556f8) and TauCeti (main-2026-12-23). The proofs contain no <code>sorry</code> and use only Lean's three standard axioms: <code>propext</code>, <code>Classical.choice</code> and <code>Quot.sound</code>. The statements were fixed before any proof was written. This site shows the Lean as text and does not run it.</p>
  </article>
}
