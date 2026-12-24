import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, CircleAlert, CircleCheck, CircleDashed, CircleHelp, CircleX } from 'lucide-react'
import { MathText } from './MathText'
import { LeanCode } from './LeanCode'
import Blueprint from './Blueprint'
import { compareGraphs, formalEdges, informalEdges, stepNumbers, userEdges, type StepGraph } from './stepGraph.ts'
import { reviewKeys } from './store'
import { parseLean, type LeanDecl } from './leanOutline.ts'
import { splitSteps, type Step } from './proofSteps.ts'
import { coverage, emptyAlignment, setFlag, gradeMapping, linkHealth, readAlignment, suggestedStep, toggleDep, toggleLink, toggleNoLean, toggleViewed, keyFromLinks, type AlignmentRecord, type Grade, type Link, type LinkStatus, type RouteMap, type Verdict } from './alignmentState.ts'

const statusLabels: [LinkStatus, string][] = [['confirmed', 'Matches'], ['partial', 'Partly'], ['mismatch', 'Does not match']]
const healthText = { ok: '', 'declaration-changed': 'The Lean declaration changed since you linked it. Recheck.', 'declaration-missing': 'This declaration no longer exists.', 'step-changed': 'The informal step changed since you linked it. Recheck.' }
const verdictText: Record<Verdict, string> = { correct: 'Correct', partial: 'Partly right', wrong: 'Not quite', unanswered: 'Not answered' }
const short = (name: string) => name.split('.').at(-1)!
// In practice mode the author's "Step n:" docstring prefixes would give the answer away.
const hideSteps = (text: string) => text.replace(/(\/--\s*\**)\s*(?:Step|Claim)\s+\d+[^:\n—-]*[:—-]\s*\**\s*/gi, '$1 ').replace(/^\W*(?:Step|Claim)\s+\d+[^:\n—-]*[:—-]\s*\**\s*/i, '')

function load(key: string): AlignmentRecord { try { return readAlignment(localStorage.getItem(key)) } catch { return emptyAlignment() } }

export default function RouteReader({ caseId, proof, source, constants, solutionTheorem, reference, stepGraph, view = 'route', practice: wantPractice = false }: {
  caseId: string; proof: string; source: string; constants?: string[]; solutionTheorem?: string; reference?: RouteMap; stepGraph?: StepGraph; view?: 'route' | 'blueprint'; practice?: boolean
}) {
  const { links: key, practice: practiceKey } = reviewKeys(caseId)
  const steps = useMemo(() => splitSteps(proof), [proof])
  const decls = useMemo(() => parseLean(source, { constants }), [source, constants])
  const [records, setRecords] = useState<{ review: AlignmentRecord; practice: AlignmentRecord }>(() => ({ review: load(key), practice: load(practiceKey) }))
  const [saveError, setSaveError] = useState(false)
  const [active, setActive] = useState(0)
  const [filter, setFilter] = useState('')
  const [browse, setBrowse] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [shown, setShown] = useState<Set<string>>(() => new Set())
  const [checked, setChecked] = useState(false)
  const [dropStep, setDropStep] = useState<number | null>(null)
  const [saved, setSaved] = useState(false)
  const keys = useRef<(e: KeyboardEvent) => void>(undefined)
  useEffect(() => { const h = (e: KeyboardEvent) => keys.current?.(e); document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h) }, [])
  useEffect(() => { setRecords({ review: load(key), practice: load(practiceKey) }); setActive(0); setShown(new Set()); setChecked(false); setBrowse(false); setShowAll(false); setFilter('') }, [key, practiceKey])

  const practice = wantPractice
  // A pair that came without drafts is mapped by its reviewer: their links are the answer key, their dependencies the text graph.
  const answers = useMemo(() => reference ?? keyFromLinks(records.review, steps), [reference, records.review, steps])
  useEffect(() => { setChecked(false); setBrowse(practice) }, [practice])
  const record = practice ? records.practice : records.review
  const step = steps[Math.min(active, steps.length - 1)]
  const cov = coverage(records.review, steps, decls)
  const linksFor = (s: string) => record.links.filter(l => l.step === s)
  const linkedHere = new Set(step ? linksFor(step.hash).map(l => l.decl) : [])
  const stepsOf = (decl: string) => record.links.filter(l => l.decl === decl).map(l => ({ ...l, index: steps.findIndex(s => s.hash === l.step) })).filter(l => l.index >= 0)
  const refStep = (hash: string) => reference?.links.find(l => l.step === hash)
  const refNone = (hash: string) => reference?.noLean.find(n => n.step === hash)
  const isSuggested = (d: LeanDecl) => Boolean(step) && !practice && (Boolean(refStep(step.hash)?.decls.includes(d.name)) || suggestedStep(d, steps)?.hash === step.hash)
  // The step's own declarations: what you linked, then what the draft suggests. Everything else is one search away.
  const picked = [...decls.filter(d => linkedHere.has(d.name)), ...decls.filter(d => !linkedHere.has(d.name) && isSuggested(d))]
  // Dependencies first, so a lemma sits above the declaration that uses it.
  const depth = (d: LeanDecl, seen: string[] = []): number => seen.includes(d.name) ? 0 : 1 + Math.max(0, ...picked.filter(c => d.uses.includes(c.name)).map(c => depth(c, [...seen, d.name])))
  const candidates = [...picked].sort((a, b) => depth(a) - depth(b))
  const q = filter.toLowerCase().trim()
  const rest = decls.filter(d => !candidates.includes(d) && (!q || `${d.name} ${d.title}`.toLowerCase().includes(q)))
  const LIMIT = 8 // a long list is one more click away, not on screen
  const visibleRest = q || showAll ? rest : rest.slice(0, LIMIT)
  useEffect(() => { if (!saved) return; const t = setTimeout(() => setSaved(false), 1600); return () => clearTimeout(t) }, [saved])
  // Suggestions: the author's draft mapping, never recorded until the reviewer accepts it.
  const suggestions = !reference || practice ? [] : steps.flatMap(s => (refStep(s.hash)?.decls ?? []).filter(d => decls.some(x => x.name === d) && !records.review.links.some(l => l.step === s.hash && l.decl === d)).map(d => ({ step: s, decl: decls.find(x => x.name === d)! })))
  const stepSuggestions = step ? suggestions.filter(x => x.step.hash === step.hash) : []
  const grade: Grade | null = practice && checked ? gradeMapping(records.practice, answers, steps) : null
  const gradeOf = (hash: string) => grade?.grades.find(g => g.step.hash === hash)
  const isViewed = (hash: string) => Boolean(record.viewed?.includes(hash))
  const answered = steps.filter(s => records.practice.links.some(l => l.step === s.hash) || records.practice.noLean?.includes(s.hash)).length

  function save(next: AlignmentRecord) {
    setRecords(prev => ({ ...prev, [practice ? 'practice' : 'review']: next }))
    try { localStorage.setItem(practice ? practiceKey : key, JSON.stringify(next)); setSaveError(false); setSaved(true) } catch { setSaveError(true) }
  }
  function acceptSuggestions(list: typeof suggestions) {
    let next = records.review
    for (const { step: s, decl } of list) if (!next.links.some(l => l.step === s.hash && l.decl === decl.name)) next = toggleLink(next, s, decl, 'unjudged')
    setRecords(prev => ({ ...prev, review: next }))
    try { localStorage.setItem(key, JSON.stringify(next)); setSaveError(false); setSaved(true) } catch { setSaveError(true) }
  }
  function edit(link: Link, patch: Partial<Link>) { save({ ...record, links: record.links.map(l => l === link ? { ...l, ...patch } : l) }) }
  function go(delta: number) {
    const next = Math.min(steps.length - 1, Math.max(0, active + delta))
    if (delta > 0 && step) save(toggleViewed(record, step, true))
    setActive(next)
  }
  function toggleShown(name: string) { setShown(prev => { const next = new Set(prev); if (!next.delete(name)) next.add(name); return next }) }
  function drop(e: React.DragEvent, i: number) {
    e.preventDefault(); setDropStep(null)
    const decl = decls.find(d => d.name === e.dataTransfer.getData('text/plain'))
    if (decl && !linksFor(steps[i].hash).some(l => l.decl === decl.name)) save(toggleLink(record, steps[i], decl, practice ? 'confirmed' : 'unjudged'))
    setActive(i)
  }
  keys.current = e => {
    if (view === 'blueprint' || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable]')) return
    if (e.key === 'ArrowRight' || e.key === 'j') { e.preventDefault(); go(1) }
    else if (e.key === 'ArrowLeft' || e.key === 'k') { e.preventDefault(); go(-1) }
    else if (e.key === 'a' && stepSuggestions.length) acceptSuggestions(stepSuggestions)
    else if (e.key === 'n' && (practice || !reference) && step) save(toggleNoLean(record, step))
  }

  if (!steps.length) return <p className="review-missing">This route has no informal text to read.</p>
  if (!decls.length) return <p className="review-missing">This pair has no Lean proof to read, or no declaration could be found in it.</p>

  const text = stepGraph ? informalEdges(stepGraph, steps) : userEdges(records.review.deps, steps)
  const textLabel = stepGraph ? 'Text (AI draft)' : 'Text (your reading)'
  if (practice && !answers.links.length && !answers.noLean.length) return <p className="review-missing rr-hint">Practice needs an answer key. Open Proof route and link the steps to the Lean that carries them; your links become the key.</p>
  if (view === 'blueprint' && !text.length) return <p className="review-missing rr-hint">There is no graph of the text yet. Open Proof route and mark, for each step, the steps it relies on.</p>
  const titles = steps.map(s => s.text.replace(/[$\\]/g, '').slice(0, 90))
  // Steps are numbered as the Blueprint numbers them: a step with no dependency in or out (setup, notation) has no number and reads "Setup".
  const setup = (i: number) => Boolean(stepGraph) && !text.some(e => e.from === i || e.to === i)
  const nth = stepNumbers(text)
  const no = (i: number) => setup(i) ? 'Setup' : String(stepGraph ? nth(i) : i + 1)
  const counted = steps.filter((_, i) => !setup(i)).length
  const known = (names: string[]) => names.filter(d => decls.some(x => x.name === d))
  const g = gradeOf(step.hash)
  const none = record.noLean?.includes(step.hash)
  const judge = (d: LeanDecl, link: Link | undefined, status: LinkStatus | null) => link && status ? edit(link, { status }) : link || status ? save(toggleLink(record, step, d, status ?? 'unjudged')) : undefined
  const card = (d: LeanDecl) => { const link = record.links.find(l => l.step === step.hash && l.decl === d.name); return <DeclCard key={d.name} decl={d} practice={practice} stepNo={no(active)} at={active} no={no} link={link} suggested={isSuggested(d) && !link}
    isTarget={d.name === solutionTheorem} used={stepsOf(d.name)} expanded={candidates.includes(d) !== shown.has(d.name)} onExpand={() => toggleShown(d.name)} onLink={() => save(toggleLink(record, step, d, practice ? 'confirmed' : 'unjudged'))} onJudge={status => judge(d, link, status)} /> }

  const focusSection = (compact: boolean) => (
    <section className="rr-focus" aria-label={setup(active) ? 'Setup step' : `Step ${no(active)}`}>
     <div className="rr-left">
      {!compact && <h4 className="rr-h">{setup(active) ? 'Setup' : `Step ${no(active)} of ${counted}`}{saved && <span className="rr-saved" role="status"> · saved</span>}</h4>}
      <p className="rr-step-text"><MathText text={step.text} /></p>
      {!practice && refNone(step.hash) && <p className="rr-ref"><strong>Author's draft, no local declaration:</strong> {refNone(step.hash)!.note}</p>}
      {(practice ? text.length > 0 : !stepGraph && steps.length > 1) && !setup(active) && <p className="rr-relies"><span>Relies on step</span>{steps.map((s, i) => i !== active && !setup(i) && <button type="button" key={s.hash} aria-pressed={Boolean(record.deps?.[step.hash]?.includes(s.hash))} title={titles[i]} onClick={() => save(toggleDep(record, step, s))}>{no(i)}</button>)}</p>}
      {(practice || !reference) && <label className="rr-none-toggle"><input type="checkbox" checked={Boolean(none)} onChange={() => save(toggleNoLean(record, step))} /> No Lean declaration carries this step</label>}
      {g && <div className={`rr-answer is-${g.verdict}`}>
        <p><strong>{verdictText[g.verdict]}.</strong> {g.expectNone ? 'The key says no local declaration carries this step.' : <>The key links it to {g.expected.map(short).join(', ')}.</>}{g.missing.length > 0 && !g.expectNone && g.found.length > 0 && <> You missed {g.missing.map(short).join(', ')}.</>}{g.extra.length > 0 && <> {g.extra.map(short).join(', ')} {g.extra.length > 1 ? 'are' : 'is'} not in the key.</>}</p>
        <p className="rr-ref"><MathText text={g.note} /></p>
      </div>}
     </div>
     <div className="rr-right">
      {(candidates.length > 0 || !practice) && <h4 className="rr-h">{practice ? 'Your links for this step' : 'Lean for this step'}</h4>}
      {candidates.length === 0 && !practice && <p className="rr-none">Nothing linked or suggested yet. Search the declarations below.</p>}
      {candidates.map((d, i) => {
        const link = record.links.find(l => l.step === step.hash && l.decl === d.name)
        const health = link && linkHealth(link, steps, decls)
        const users = candidates.slice(i + 1).filter(x => x.uses.includes(d.name))
        return <div key={d.name}>
          {card(d)}
          {!practice && health && health !== 'ok' && <p className="rr-warn" role="status">{healthText[health]} <button type="button" className="rr-text-button" hidden={health === 'declaration-missing'} onClick={() => edit(link!, { declHash: d.hash, step: step.hash, stepLabel: step.id })}>I rechecked it</button></p>}
          {!practice && link && link.status !== 'confirmed' && link.status !== 'unjudged' && <input className="rr-note" value={link.note} onChange={e => edit(link, { note: e.target.value })} placeholder="Say what differs" aria-label="Note for this link" />}
          {users.length > 0 && <p className="rr-uses"><ArrowDown size={14} aria-hidden="true" /> used by {users.map(u => short(u.name)).join(', ')}</p>}
        </div>
      })}

      <details className="rr-browse" open={browse || (!practice && candidates.length === 0 && !refNone(step.hash))} onToggle={e => setBrowse(e.currentTarget.open)}>
        <summary>{practice ? 'Lean declarations' : 'Look for another declaration'} <span>{rest.length === decls.length - candidates.length ? rest.length : `${rest.length} of ${decls.length - candidates.length}`}</span></summary>
        <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter by name or description…" aria-label="Filter declarations" />
        {rest.length === 0 && <p className="review-missing">No declarations match.</p>}
        {visibleRest.map(card)}
        {visibleRest.length < rest.length && <button type="button" className="rr-text-button" onClick={() => setShowAll(true)}>Show {rest.length - visibleRest.length} more</button>}
      </details>
     </div>
    </section>
  )

  if (view === 'blueprint') {
    // What you linked, else the draft; a link you judged "does not match" is drawn but not counted.
    const own = (s: Step) => records.review.links.filter(l => l.step === s.hash)
    const carried = steps.map(s => { const mine = own(s).filter(l => l.status !== 'mismatch').map(l => l.decl); return mine.length ? mine : known(refStep(s.hash)?.decls ?? []) })
    const lines = steps.flatMap((s, i) => own(s).length ? own(s).map(l => ({ step: i, decl: l.decl, kind: l.status })) : known(refStep(s.hash)?.decls ?? []).map(d => ({ step: i, decl: d, kind: 'draft' })))
    const { aOnly, bOnly } = compareGraphs(steps.length, text, formalEdges(carried, decls))
    const key = (side: string, e: { from: number; to: number }) => `${side}:${steps[e.from].hash}>${steps[e.to].hash}`
    const flags = [
      ...aOnly.map(e => ({ key: key('text', e), side: 'text' as const, edge: e })),
      ...bOnly.map(e => ({ key: key('lean', e), side: 'lean' as const, edge: e })),
    ]
    return <Blueprint steps={steps} informal={text} decls={decls} carried={carried} lines={lines} flags={flags} judged={records.review.flags} onJudge={(k, call) => save(setFlag(records.review, k, call))}
      number={stepGraph ? undefined : i => i + 1} topLabel={textLabel} bottomLabel="Lean" panel={focusSection(true)} onStep={setActive} />
  }

  return <div className={`route-reader${practice ? ' is-practice' : ''}`}>
    <div className="rr-bar">
      <nav className="rr-dots" aria-label="Steps of the informal route">
        {steps.map((s, i) => {
          const gr = gradeOf(s.hash)
          const mine = linksFor(s.hash)
          const linked = mine.some(l => l.status !== 'unjudged') || Boolean(practice && mine.length) || Boolean(record.noLean?.includes(s.hash))
          const state = gr ? `is-${gr.verdict}` : linked ? 'is-linked' : mine.length || (!practice && refStep(s.hash)) ? 'is-suggested' : ''
          return <button type="button" key={s.hash} className={[state, isViewed(s.hash) && 'is-viewed', i === active && 'is-active', dropStep === i && 'is-drop'].filter(Boolean).join(' ')}
            aria-current={i === active ? 'step' : undefined} aria-label={`${setup(i) ? 'Setup step' : `Step ${no(i)}`}${linked ? ', judged' : mine.length ? ', linked, not yet judged' : ''}${isViewed(s.hash) ? ', viewed' : ''}`} title={s.text.replace(/[$\\]/g, '').slice(0, 80)}
            onClick={() => setActive(i)} onDragOver={e => { e.preventDefault(); setDropStep(i) }} onDragLeave={() => setDropStep(null)} onDrop={e => drop(e, i)}>{setup(i) ? 'S' : no(i)}</button>
        })}
      </nav>
    </div>
    {saveError && <p role="alert">Could not save locally. Your links will be lost when you leave this page.</p>}

    {focusSection(false)}

    <div className="rr-nav">
      <button type="button" className="rr-text-button" disabled={active === 0} onClick={() => go(-1)}>← Previous</button>
      {practice ? <p className="rr-summary" role="status">
        <strong>{answered} of {steps.length} answered</strong>
        <button type="button" className="rr-primary" disabled={!answered} onClick={() => setChecked(true)}>{checked ? 'Check again' : 'Check my mapping'}</button>
        {(answered > 0 || checked) && <button type="button" className="rr-text-button" onClick={() => { save({ version: 2, links: [] }); setChecked(false) }}>Start over</button>}
        {grade && <span className="rr-score"><b>{grade.correct}</b> of {grade.total} correct{grade.partial > 0 && `, ${grade.partial} partly`}{grade.unanswered > 0 && `, ${grade.unanswered} not answered`}</span>}
      </p> : <p className="rr-summary" role="status">
        <strong>{cov.linked + steps.filter(s => record.noLean?.includes(s.hash) && !linksFor(s.hash).some(l => l.status !== 'unjudged')).length} of {steps.length} steps judged</strong>
        {cov.needRecheck > 0 && <span className="rr-warn">{cov.needRecheck} to recheck</span>}
      </p>}
      <button type="button" className="rr-primary" disabled={active === steps.length - 1} onClick={() => go(1)}>Next step →</button>
    </div>
    {practice && checked && text.length > 0 && (() => {
      const mine = records.practice.links.filter(l => decls.some(d => d.name === l.decl))
      const idx = (hash: string) => steps.findIndex(s => s.hash === hash)
      const keyed = answers.links.flatMap(l => known(l.decls).map(d => ({ step: idx(l.step), decl: d, kind: mine.some(m => m.step === l.step && m.decl === d) ? 'right' : 'missed' })))
      const extras = mine.filter(l => !answers.links.some(r => r.step === l.step && r.decls.includes(l.decl))).map(l => ({ step: idx(l.step), decl: l.decl, kind: 'extra' }))
      const lines = [...keyed, ...extras].filter(l => l.step >= 0)
      const carried = steps.map((_, i) => [...new Set(lines.filter(l => l.step === i).map(l => l.decl))])
      const { aOnly, bOnly } = compareGraphs(steps.length, text, userEdges(records.practice.deps, steps))
      return <section className="rr-blueprint"><h4 className="rr-h">The two graphs, with your mapping</h4>
        <Blueprint steps={steps} informal={text} decls={decls} carried={carried} lines={lines} number={stepGraph ? undefined : i => i + 1} topLabel={textLabel} bottomLabel="Lean" legend="Dashed outline: the key has the link and you did not make it. Red: you linked it, the key does not.">
          <p className="bp-agree">{!aOnly.length && !bOnly.length ? `Your “relies on” answers match ${stepGraph ? 'the draft of the text' : 'the key'}.` : `Your “relies on” answers: ${aOnly.length ? `you missed ${aOnly.map(e => `step ${no(e.from)} on step ${no(e.to)}`).join(', ')}` : ''}${aOnly.length && bOnly.length ? '; ' : ''}${bOnly.length ? `${stepGraph ? 'the draft' : 'the key'} does not have ${bOnly.map(e => `step ${no(e.from)} on step ${no(e.to)}`).join(', ')}` : ''}.`}</p>
        </Blueprint></section>
    })()}
  </div>
}

const judgeIcon = { confirmed: CircleCheck, partial: CircleAlert, mismatch: CircleX, unjudged: CircleHelp, none: CircleDashed } as const

function DeclCard({ decl, practice, stepNo, at, no, link, suggested, isTarget, used, expanded, onExpand, onLink, onJudge }: {
  decl: LeanDecl; practice: boolean; stepNo: string; at: number; no: (i: number) => string; link?: Link; suggested: boolean; isTarget: boolean
  used: (Link & { index: number })[]; expanded: boolean; onExpand: () => void; onLink: () => void; onJudge: (status: LinkStatus | null) => void
}) {
  const [menu, setMenu] = useState(false)
  const wrap = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!menu) return
    wrap.current?.querySelector<HTMLElement>('[role^=menuitem]')?.focus()
    const off = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !wrap.current?.contains(e.target as Node)) { setMenu(false); if (e instanceof KeyboardEvent) opener.current?.focus() } }
    document.addEventListener('mousedown', off); document.addEventListener('keydown', off)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', off) }
  }, [menu])
  const title = practice ? hideSteps(decl.title) || decl.short : decl.title
  const body = decl.kind === 'structure' || decl.kind === 'class' || decl.kind === 'inductive'
  const judging = !practice && (link || suggested)
  const status = (link?.status ?? 'none') as keyof typeof judgeIcon
  const Icon = judgeIcon[status] ?? CircleHelp
  const pick = (s: LinkStatus | null) => { onJudge(s); setMenu(false); opener.current?.focus() }
  const arrows = (e: React.KeyboardEvent) => { const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^=menuitem]')], i = items.indexOf(document.activeElement as HTMLElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus() } }
  return <article className={`rr-decl${link ? ' is-linked' : ''}${suggested ? ' is-suggested' : ''}`} title={suggested ? 'Suggested by an unreviewed draft' : undefined}>
    <div className="rr-decl-row" draggable onDragStart={e => { e.dataTransfer.setData('text/plain', decl.name); e.dataTransfer.effectAllowed = 'link' }}>
      <button type="button" className="rr-decl-main" aria-expanded={expanded} onClick={onExpand}>
        <span className="rr-decl-name">{decl.short}</span>
        <span className="rr-decl-title">{title}</span>
      </button>
      <span className="rr-decl-badges">
        {isTarget && <span className="rr-badge is-target" title="The theorem checked against the trusted Challenge.lean">Main</span>}
        {decl.hasSorry && <span className="rr-badge is-warn">sorry</span>}
        {used.filter(u => u.index !== at).map(u => <span key={u.step} className="rr-badge" title={`Also linked to step ${no(u.index)}`}>{no(u.index)}</span>)}
      </span>
      {judging ? <div className="rr-judge-wrap" ref={wrap}>
        <button type="button" ref={opener} className={`rr-judge is-${status}`} aria-haspopup="menu" aria-expanded={menu} title="Does it prove this step?" aria-label={`Does ${decl.short} prove ${stepNo === 'Setup' ? 'the setup step' : `step ${stepNo}`}? ${link ? { confirmed: 'Matches', partial: 'Partly', mismatch: 'Does not match', unjudged: 'Not judged yet' }[link.status] : 'Suggested, not linked'}`} onClick={() => setMenu(m => !m)}><Icon size={22} aria-hidden="true" /></button>
        {menu && <div className="rr-menu" role="menu" onKeyDown={arrows}><p>Does it prove this step?</p>
          {statusLabels.map(([value, label]) => <button type="button" role="menuitemradio" aria-checked={link?.status === value} key={value} className={`is-${value}`} onClick={() => pick(value)}>{label}</button>)}
          {link && <button type="button" role="menuitem" className="rr-text-button" onClick={() => pick(null)}>Remove link</button>}
        </div>}
      </div> : <button type="button" className={`rr-link-button${link ? ' is-on' : ''}`} aria-pressed={Boolean(link)} onClick={onLink}>
        {link ? '✓ Linked' : 'Link'}<span className="rr-sr"> to {stepNo === 'Setup' ? 'the setup step' : `step ${stepNo}`}</span>
      </button>}
    </div>
    {expanded && <div className="rr-decl-more">
      <pre className="rr-sig"><LeanCode code={decl.signature} mathlib={decl.mathlib} /></pre>
      {!body && <details className="rr-proof"><summary>Show proof</summary><pre className="review-code"><LeanCode code={practice ? hideSteps(decl.code) : decl.code} mathlib={decl.mathlib} /></pre></details>}
    </div>}
  </article>
}
