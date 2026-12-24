import type { LeanDecl } from './leanOutline.ts'
import type { Step } from './proofSteps.ts'

// 'unjudged' is a link accepted from the author's draft that the reviewer has not yet marked.
export type LinkStatus = 'confirmed' | 'partial' | 'mismatch' | 'unjudged'
// A link joins one informal step to one Lean declaration. Both ends are identified by content hash,
// so an edit invalidates only the links it touches, and line numbers play no part.
export type Link = { step: string; stepLabel: string; decl: string; declHash: string; status: LinkStatus; note: string }
export type AlignmentRecord = { version: 2; links: Link[]; noLean?: string[]; viewed?: string[]; deps?: Record<string, string[]>; flags?: Record<string, 'fine' | 'gap'> } // noLean: step hashes the user says no declaration carries; viewed: steps the user has finished looking at; deps: step hash -> hashes of the steps it relies on (Practice); flags: the reviewer's call on each difference between the two graphs, keyed `text|lean:from>to` by step hash
export const emptyAlignment = (): AlignmentRecord => ({ version: 2, links: [] })
const statuses: LinkStatus[] = ['confirmed', 'partial', 'mismatch', 'unjudged']

export function readAlignment(raw: string | null): AlignmentRecord {
  try {
    const value: unknown = JSON.parse(raw || 'null')
    if (!value || typeof value !== 'object') return emptyAlignment()
    const data = value as Record<string, unknown>
    if (data.version !== 2 || !Array.isArray(data.links)) return emptyAlignment()
    const links = data.links.filter((link: unknown): link is Link => {
      if (!link || typeof link !== 'object') return false
      const item = link as Record<string, unknown>
      return ['step', 'stepLabel', 'decl', 'declHash', 'note'].every(key => typeof item[key] === 'string') && statuses.includes(item.status as LinkStatus)
    })
    const noLean = Array.isArray(data.noLean) ? data.noLean.filter((h: unknown): h is string => typeof h === 'string') : undefined
    const viewed = Array.isArray(data.viewed) ? data.viewed.filter((h: unknown): h is string => typeof h === 'string') : undefined
    const deps = data.deps && typeof data.deps === 'object' && !Array.isArray(data.deps)
      ? Object.fromEntries(Object.entries(data.deps as Record<string, unknown>).filter((e): e is [string, string[]] => Array.isArray(e[1]) && e[1].every(h => typeof h === 'string') && e[1].length > 0)) : {}
    const flags = data.flags && typeof data.flags === 'object' && !Array.isArray(data.flags)
      ? Object.fromEntries(Object.entries(data.flags as Record<string, unknown>).filter((e): e is [string, 'fine' | 'gap'] => e[1] === 'fine' || e[1] === 'gap')) : {}
    return { version: 2, links, ...(noLean?.length ? { noLean } : {}), ...(viewed?.length ? { viewed } : {}), ...(Object.keys(deps).length ? { deps } : {}), ...(Object.keys(flags).length ? { flags } : {}) }
  } catch { return emptyAlignment() }
}

export type LinkHealth = 'ok' | 'declaration-changed' | 'declaration-missing' | 'step-changed'
export function linkHealth(link: Link, steps: Step[], decls: LeanDecl[]): LinkHealth {
  const decl = decls.find(d => d.name === link.decl)
  if (!decl) return 'declaration-missing'
  if (decl.hash !== link.declHash) return 'declaration-changed'
  return steps.some(s => s.hash === link.step) ? 'ok' : 'step-changed'
}

export function toggleLink(record: AlignmentRecord, step: Step, decl: LeanDecl, status: LinkStatus = 'confirmed'): AlignmentRecord {
  const exists = record.links.some(l => l.step === step.hash && l.decl === decl.name)
  if (exists) return { ...record, links: record.links.filter(l => !(l.step === step.hash && l.decl === decl.name)) }
  const noLean = record.noLean?.filter(h => h !== step.hash)
  return { ...record, ...(noLean ? { noLean } : {}), links: [...record.links, { step: step.hash, stepLabel: step.id, decl: decl.name, declHash: decl.hash, status, note: '' }] }
}

// Saying "no declaration carries this step" replaces any links on it.
export function toggleNoLean(record: AlignmentRecord, step: Step): AlignmentRecord {
  const marked = record.noLean ?? []
  if (marked.includes(step.hash)) return { ...record, noLean: marked.filter(h => h !== step.hash) }
  return { ...record, links: record.links.filter(l => l.step !== step.hash), noLean: [...marked, step.hash] }
}

// Choosing the same call again clears it.
export function setFlag(record: AlignmentRecord, key: string, call: 'fine' | 'gap'): AlignmentRecord {
  const { [key]: old, ...rest } = record.flags ?? {}
  const flags = old === call ? rest : { ...rest, [key]: call }
  const { flags: _drop, ...bare } = record
  return Object.keys(flags).length ? { ...bare, flags } : bare
}

export function toggleDep(record: AlignmentRecord, step: Step, on: Step): AlignmentRecord {
  const now = record.deps?.[step.hash] ?? []
  return { ...record, deps: { ...record.deps, [step.hash]: now.includes(on.hash) ? now.filter(h => h !== on.hash) : [...now, on.hash] } }
}

export function toggleViewed(record: AlignmentRecord, step: Step, on?: boolean): AlignmentRecord {
  const viewed = record.viewed ?? []
  const has = viewed.includes(step.hash)
  const want = on ?? !has
  if (want === has) return record
  return { ...record, viewed: want ? [...viewed, step.hash] : viewed.filter(h => h !== step.hash) }
}

// Authored draft answer key: which declarations carry each step. Steps are identified by hash.
export type RouteMap = { source: 'draft'; links: { step: string; stepLabel: string; decls: string[]; note: string }[]; noLean: { step: string; stepLabel: string; note: string }[] }

/** The answer key of a pair that came without one: the reviewer's own links, except those judged not to match. */
export function keyFromLinks(record: AlignmentRecord, steps: Step[]): RouteMap {
  const at = (s: Step) => ({ step: s.hash, stepLabel: s.id })
  const links = steps.flatMap(s => { const mine = record.links.filter(l => l.step === s.hash && l.status !== 'mismatch'); return mine.length ? [{ ...at(s), decls: mine.map(l => l.decl), note: mine.map(l => l.note).filter(Boolean).join(' ') }] : [] })
  const noLean = steps.filter(s => record.noLean?.includes(s.hash) && !links.some(l => l.step === s.hash)).map(s => ({ ...at(s), note: '' }))
  return { source: 'draft', links, noLean }
}

export type Verdict = 'correct' | 'partial' | 'wrong' | 'unanswered'
export type StepGrade = { step: Step; verdict: Verdict; expectNone: boolean; expected: string[]; found: string[]; missing: string[]; extra: string[]; note: string }
export type Grade = { grades: StepGrade[]; correct: number; partial: number; wrong: number; unanswered: number; total: number }

export function gradeMapping(record: AlignmentRecord, reference: RouteMap, steps: Step[]): Grade {
  const grades: StepGrade[] = []
  for (const step of steps) {
    const ref = reference.links.find(l => l.step === step.hash)
    const none = reference.noLean.find(n => n.step === step.hash)
    if (!ref && !none) continue // the key predates this step; not graded
    const user = record.links.filter(l => l.step === step.hash).map(l => l.decl)
    const userNone = record.noLean?.includes(step.hash) ?? false
    const expected = ref?.decls ?? []
    const found = expected.filter(d => user.includes(d)), missing = expected.filter(d => !user.includes(d)), extra = user.filter(d => !expected.includes(d))
    let verdict: Verdict
    if (!user.length && !userNone) verdict = 'unanswered'
    else if (none) verdict = userNone && !user.length ? 'correct' : 'wrong'
    else if (userNone || !found.length) verdict = 'wrong'
    else verdict = !missing.length && !extra.length ? 'correct' : 'partial'
    grades.push({ step, verdict, expectNone: Boolean(none), expected, found, missing, extra, note: (ref ?? none)!.note })
  }
  const count = (v: Verdict) => grades.filter(g => g.verdict === v).length
  return { grades, correct: count('correct'), partial: count('partial'), wrong: count('wrong'), unanswered: count('unanswered'), total: grades.length }
}

export type Coverage = { steps: number; linked: number; unjudged: number; confirmed: number; partial: number; mismatch: number; needRecheck: number; unlinkedLarge: LeanDecl[] }
export function coverage(record: AlignmentRecord, steps: Step[], decls: LeanDecl[], largeLines = 30): Coverage {
  const live = record.links.filter(l => steps.some(s => s.hash === l.step) && decls.some(d => d.name === l.decl))
  const count = (status: LinkStatus) => live.filter(l => l.status === status).length
  const claimed = new Set(live.map(l => l.decl))
  return {
    steps: steps.length, linked: new Set(live.filter(l => l.status !== 'unjudged').map(l => l.step)).size, unjudged: count('unjudged'),
    confirmed: count('confirmed'), partial: count('partial'), mismatch: count('mismatch'),
    needRecheck: record.links.filter(l => linkHealth(l, steps, decls) !== 'ok').length,
    unlinkedLarge: decls.filter(d => d.kind !== 'structure' && d.lines >= largeLines && !claimed.has(d.name)),
  }
}

// Authors may write "Step 2: …" in a docstring; that is offered as a suggestion, never recorded as a judgment.
export function suggestedStep(decl: LeanDecl, steps: Step[]): Step | undefined {
  const m = decl.doc.match(/^\W*(?:Step|Claim)\s+(\d+)/i)
  return m ? steps[Number(m[1]) - 1] : undefined
}
