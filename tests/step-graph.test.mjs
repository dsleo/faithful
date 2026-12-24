import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formalEdges, compareGraphs, reduce, userEdges } from '../src/stepGraph.ts'
import { readAlignment, toggleDep } from '../src/alignmentState.ts'

const d = (name, uses, kind = 'lemma') => ({ name, kind, uses })

test('formal edges look through unclaimed helpers and skip setup types', () => {
  const decls = [d('A.a', ['A.h']), d('A.h', ['A.b']), d('A.b', []), d('A.T', [], 'structure'), d('A.c', ['A.T'])]
  const edges = formalEdges([['A.a'], ['A.b'], ['A.c', 'A.T']], decls)
  assert.deepEqual(edges.map(e => [e.from, e.to]), [[0, 1]])
})

test('reduce drops edges implied by a path; compare uses reachability', () => {
  const e = (from, to) => ({ from, to, note: '' })
  assert.deepEqual(reduce(3, [e(2, 1), e(1, 0), e(2, 0)]).map(x => [x.from, x.to]), [[2, 1], [1, 0]])
  const { aOnly, bOnly } = compareGraphs(3, [e(2, 1), e(1, 0)], [e(2, 0), e(1, 0)])
  assert.deepEqual(aOnly.map(x => [x.from, x.to]), [[2, 1]])
  assert.deepEqual(bOnly, [])
})

test('practice dependencies persist and unknown shapes are dropped', () => {
  const steps = [{ id: 'S1', text: 'a', hash: 'h1' }, { id: 'S2', text: 'b', hash: 'h2' }]
  let r = toggleDep(readAlignment(null), steps[1], steps[0])
  assert.deepEqual(userEdges(readAlignment(JSON.stringify(r)).deps, steps).map(x => [x.from, x.to]), [[1, 0]])
  r = toggleDep(r, steps[1], steps[0])
  assert.deepEqual(readAlignment(JSON.stringify(r)).deps, undefined)
  assert.equal(readAlignment(JSON.stringify({ version: 2, links: [], deps: { h2: [1] } })).deps, undefined)
})

import { declGraph, layers } from '../src/stepGraph.ts'
import { setFlag } from '../src/alignmentState.ts'

test('declaration graph: nodes are mapped declarations, helpers looked through, rows by depth', () => {
  const decls = [d('A.a', ['A.h']), d('A.h', ['A.b']), d('A.b', []), d('A.u', [])]
  const g = declGraph(new Set(['A.a', 'A.b']), decls, false)
  assert.deepEqual(g.nodes.map(n => n.name), ['A.a', 'A.b'])
  assert.deepEqual(g.edges.map(e => [e.from, e.to]), [[0, 1]])
  assert.deepEqual(layers(2, g.edges), [1, 0])
  assert.equal(declGraph(new Set(['A.a']), decls, true).nodes.length, 4)
  assert.deepEqual(layers(2, [{ from: 0, to: 1, note: '' }, { from: 1, to: 0, note: '' }]).length, 2) // a cycle does not hang
})

test('flag judgments persist, toggle off, and drop bad values', () => {
  let r = setFlag(readAlignment(null), 'text:a>b', 'gap')
  assert.deepEqual(readAlignment(JSON.stringify(r)).flags, { 'text:a>b': 'gap' })
  r = setFlag(r, 'text:a>b', 'fine'); assert.equal(r.flags['text:a>b'], 'fine')
  r = setFlag(r, 'text:a>b', 'fine'); assert.equal(r.flags, undefined)
  assert.equal(readAlignment(JSON.stringify({ version: 2, links: [], flags: { x: 'maybe' } })).flags, undefined)
})
