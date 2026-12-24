import type { LeanDecl } from './leanOutline.ts'
import type { Step } from './proofSteps.ts'

// Drafted from the informal text alone (scripts/step_graphs.mjs): which earlier or later steps each step relies on.
export type StepGraph = { source: 'draft'; edges: { step: string; uses: string[]; evidence: string }[] }
// `from` relies on `to`; both are indices into the step list. `note` says where the edge comes from.
export type Edge = { from: number; to: number; note: string }

const short = (name: string) => name.split('.').at(-1)!
// Types and notation are setup, not part of the argument.
const setup = new Set(['structure', 'class', 'inductive', 'instance', 'abbrev'])

export function informalEdges(graph: StepGraph, steps: Step[]): Edge[] {
  const at = (hash: string) => steps.findIndex(s => s.hash === hash)
  return reduce(steps.length, graph.edges.flatMap(e => e.uses.map(u => ({ from: at(e.step), to: at(u), note: e.evidence }))).filter(e => e.from >= 0 && e.to >= 0))
}

export function userEdges(deps: Record<string, string[]> | undefined, steps: Step[]): Edge[] {
  const at = (hash: string) => steps.findIndex(s => s.hash === hash)
  return reduce(steps.length, Object.entries(deps ?? {}).flatMap(([s, us]) => us.map(u => ({ from: at(s), to: at(u), note: '' }))).filter(e => e.from >= 0 && e.to >= 0))
}

// carried[i]: the declarations that carry step i. Step i relies on step j when one of its declarations
// uses one of step j's, directly or through helpers that no step claims.
export function formalEdges(carried: string[][], decls: LeanDecl[]): Edge[] {
  const byName = new Map(decls.map(d => [d.name, d]))
  const home = new Map<string, number[]>()
  carried.forEach((names, i) => names.forEach(n => home.set(n, [...(home.get(n) ?? []), i])))
  const out = new Map<string, Edge>()
  carried.forEach((names, i) => names.forEach(root => {
    const seen = new Set<string>()
    const walk = (name: string) => {
      for (const u of byName.get(name)?.uses ?? []) {
        if (seen.has(u)) continue
        seen.add(u)
        const homes = home.get(u)
        if (!homes) { walk(u); continue } // a helper nobody claims: look through it
        if (homes.includes(i) || setup.has(byName.get(u)?.kind ?? '')) continue
        for (const j of homes) if (!out.has(`${i}>${j}`)) out.set(`${i}>${j}`, { from: i, to: j, note: `${short(root)} uses ${short(u)}` })
      }
    }
    walk(root)
  }))
  return reduce(carried.length, [...out.values()])
}

function closure(n: number, edges: Edge[]) {
  const c = Array.from({ length: n }, () => Array<boolean>(n).fill(false))
  for (const e of edges) c[e.from][e.to] = true
  for (let k = 0; k < n; k += 1) for (let i = 0; i < n; i += 1) if (c[i][k]) for (let j = 0; j < n; j += 1) if (c[k][j]) c[i][j] = true
  return c
}

// Drop an edge when the other edges already give a path between its ends.
export function reduce(n: number, edges: Edge[]): Edge[] {
  const c = closure(n, edges)
  return edges.filter(e => !Array.from({ length: n }, (_, k) => k).some(k => k !== e.from && k !== e.to && c[e.from][k] && c[k][e.to]))
}

// An edge of one graph counts as agreed when the other graph reaches the same step by any path.
export function compareGraphs(n: number, a: Edge[], b: Edge[]) {
  const ca = closure(n, a), cb = closure(n, b)
  return { aOnly: a.filter(e => !cb[e.from][e.to]), bOnly: b.filter(e => !ca[e.from][e.to]) }
}

// The Lean graph itself: one node per declaration. Unclaimed helpers are looked through unless asked for.
export function declGraph(mapped: Set<string>, decls: LeanDecl[], helpers: boolean) {
  const byName = new Map(decls.map(d => [d.name, d]))
  const nodes = decls.filter(d => helpers || mapped.has(d.name))
  const index = new Map(nodes.map((d, i) => [d.name, i]))
  const edges: Edge[] = []
  nodes.forEach((d, i) => {
    const seen = new Set<string>()
    const walk = (name: string) => {
      for (const u of byName.get(name)?.uses ?? []) {
        if (seen.has(u)) continue
        seen.add(u)
        const j = index.get(u)
        if (j === undefined) walk(u)
        else if (j !== i && !setup.has(byName.get(u)!.kind)) edges.push({ from: i, to: j, note: '' })
      }
    }
    walk(d.name)
  })
  return { nodes, edges: reduce(nodes.length, edges) }
}

// Row of each node: 0 for what relies on nothing, otherwise one below the lowest thing it relies on.
export function layers(n: number, edges: Edge[]): number[] {
  const depth = Array<number>(n).fill(-1), visiting = new Set<number>()
  const go = (i: number): number => {
    if (depth[i] >= 0) return depth[i]
    if (visiting.has(i)) return -1
    visiting.add(i)
    depth[i] = Math.max(-1, ...edges.filter(e => e.from === i).map(e => go(e.to))) + 1
    visiting.delete(i)
    return depth[i]
  }
  return Array.from({ length: n }, (_, i) => go(i))
}

// The number a step carries in the Blueprint: steps the graph leaves out (they rely on nothing and nothing relies on them) are skipped, so the drawn steps read 1, 2, 3...
export const stepNumbers = (edges: Edge[]) => (i: number) => 1 + Array.from({ length: i }, (_, k) => k).filter(k => edges.some(e => e.from === k || e.to === k)).length
