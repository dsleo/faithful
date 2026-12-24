import { hashText } from './hash.ts'
import { parseLean } from './leanOutline.ts'
import type { RouteMap } from './alignmentState.ts'
import type { StepGraph } from './stepGraph.ts'

/** An informal statement and proof next to their formal counterparts. */
export type Pair = {
  id: string
  name: string
  statement: string        // informal; LaTeX between $…$ or \[…\]
  proof: string            // informal
  target: string | null    // the Lean statement, shown next to `statement`
  lean: string             // the Lean source that proves it
  theorem?: string         // qualified name of the main theorem in `lean`
  // checked: Lean accepted it, in Proofscape or in the paper's own project. sketch: Lean was never run on it. yours: added in this browser, not checked here.
  status: 'checked' | 'sketch' | 'yours'
  constants?: string[]     // Mathlib names the source uses, for the hover descriptions
  routeNote?: string
  routeMap?: RouteMap      // drafts; a pair without them is mapped by its reviewer
  stepGraph?: StepGraph
  reading?: string         // the Lean statement put back into words
  gap?: { relation: 'lean-stronger' | 'lean-weaker' | 'different'; note: string }
  evidence?: string        // set by the Proofscape sync, so reviews made there stay valid here
}

/** What a review was made against. A new name does not make a review stale; new content does. */
export const evidenceOf = (p: Pair) => p.evidence ?? hashText(JSON.stringify([p.statement, p.proof, p.target, p.lean]))

export const newId = () => `yours-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const DEFINING = ['def', 'abbrev', 'structure', 'class', 'inductive', 'instance']
const uncomment = (code: string) => code.replace(/\/-[\s\S]*?-\//g, '').replace(/--.*$/gm, '').replace(/\n\s*\n/g, '\n').trim()

function beforeProof(code: string): string {
  let depth = 0
  for (let i = 0; i < code.length; i += 1) {
    if ('([{⟨'.includes(code[i])) depth += 1
    else if (')]}⟩'.includes(code[i])) depth -= 1
    else if (depth === 0 && code.startsWith(':=', i)) return code.slice(0, i).trimEnd()
  }
  return code
}

/** The statement of one theorem with what is needed to read it: the open/variable lines above it and the definitions it mentions. */
// ponytail: matched by name on the text, not elaborated by Lean. The Lean statement field overrides it.
export function statementOf(source: string, name: string): string | null {
  const decls = parseLean(source)
  const main = decls.find(d => d.name === name)
  if (!main) return null
  const signature = beforeProof(uncomment(main.code))
  const words = new Set((signature.match(/[\p{L}_][\p{L}\p{N}_'.]*/gu) ?? []).map(w => w.split('.').at(-1)!))
  const needed = new Set<string>()
  const add = (n: string) => {
    const d = decls.find(x => x.name === n)
    if (!d || d === main || needed.has(n) || !DEFINING.includes(d.kind)) return
    needed.add(n); d.uses.forEach(add)
  }
  decls.filter(d => words.has(d.short)).forEach(d => add(d.name))
  const above = source.split('\n').slice(0, main.startLine - 1).join('\n').replace(/\/-[\s\S]*?-\//g, '')
  const context = (above.match(/^(?:open|variable|universe)\b.*(?:\n[ \t]+\S.*)*/gm) ?? []).filter(line => !/\sin\s*$/.test(line)).join('\n')
  return [context, ...decls.filter(d => needed.has(d.name)).map(d => uncomment(d.code)), signature].filter(Boolean).join('\n\n')
}

const isText = (v: unknown): v is string => typeof v === 'string'
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText)
const hasTexts = (v: unknown, ...keys: string[]) => Boolean(v) && typeof v === 'object' && keys.every(k => isText((v as Record<string, unknown>)[k]))

/** Reads a pair from a file or from storage. Null when it is not one; malformed optional parts are dropped. */
export function readPair(value: unknown): Pair | null {
  if (!hasTexts(value, 'id', 'name', 'statement', 'proof', 'lean')) return null
  const v = value as Record<string, unknown>
  if (v.target !== null && !isText(v.target)) return null
  const map = v.routeMap as RouteMap | undefined, graph = v.stepGraph as StepGraph | undefined, gap = v.gap as Pair['gap']
  const mapOk = map && Array.isArray(map.links) && Array.isArray(map.noLean) && map.links.every(l => hasTexts(l, 'step', 'stepLabel', 'note') && isTexts(l.decls)) && map.noLean.every(n => hasTexts(n, 'step', 'stepLabel', 'note'))
  const graphOk = graph && Array.isArray(graph.edges) && graph.edges.every(e => hasTexts(e, 'step', 'evidence') && isTexts(e.uses))
  return {
    id: v.id as string, name: v.name as string, statement: v.statement as string, proof: v.proof as string, target: v.target as string | null, lean: v.lean as string,
    status: 'yours', // a file cannot claim that Lean checked it
    ...(isText(v.theorem) && { theorem: v.theorem }), ...(isTexts(v.constants) && { constants: v.constants }), ...(isText(v.routeNote) && { routeNote: v.routeNote }), ...(isText(v.reading) && { reading: v.reading }),
    ...(mapOk && { routeMap: map }), ...(graphOk && { stepGraph: graph }),
    ...(gap && hasTexts(gap, 'note') && ['lean-stronger', 'lean-weaker', 'different'].includes(gap.relation) && { gap }),
  }
}
