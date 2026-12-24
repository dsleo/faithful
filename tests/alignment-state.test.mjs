import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readAlignment, toggleLink, toggleNoLean, gradeMapping, linkHealth, coverage, suggestedStep, emptyAlignment } from '../src/alignmentState.ts'
import { parseLean } from '../src/leanOutline.ts'
import { splitSteps } from '../src/proofSteps.ts'

const source = '/-- Step 2: the key lemma. -/\ntheorem key : 1 = 1 := rfl\n\ntheorem main : 1 = 1 := key\n'
const steps = splitSteps('First we set things up carefully. Then we apply the key lemma to finish.')
const decls = parseLean(source)

test('links are many-to-many, keyed by content, and toggle off', () => {
  let r = toggleLink(emptyAlignment(), steps[0], decls[0])
  r = toggleLink(r, steps[0], decls[1])
  r = toggleLink(r, steps[1], decls[0])
  assert.equal(r.links.length, 3)
  assert.equal(toggleLink(r, steps[0], decls[0]).links.length, 2)
  assert.deepEqual(readAlignment(JSON.stringify(r)), r)
})

test('invalid or legacy saved data never counts as evidence', () => {
  assert.deepEqual(readAlignment('{'), emptyAlignment())
  assert.deepEqual(readAlignment(JSON.stringify({ evidence: 'v', links: [{ passage: 0, line: 1, name: 'x', note: '' }] })), emptyAlignment())
  const bad = { version: 2, links: [{ step: 'a', stepLabel: 'S1', decl: 'x', declHash: 'h', status: 'verified', note: '' }] }
  assert.equal(readAlignment(JSON.stringify(bad)).links.length, 0)
})

test('an edit stales only the links it touches', () => {
  const r = toggleLink(toggleLink(emptyAlignment(), steps[0], decls[0]), steps[1], decls[1])
  const edited = parseLean(source.replace('theorem main : 1 = 1 := key', 'theorem main : 1 = 1 := by exact key'))
  assert.equal(linkHealth(r.links[0], steps, edited), 'ok')
  assert.equal(linkHealth(r.links[1], steps, edited), 'declaration-changed')
  assert.equal(linkHealth(r.links[1], steps, parseLean('theorem other : 1 = 1 := rfl')), 'declaration-missing')
  assert.equal(linkHealth(r.links[0], splitSteps('A different proof entirely. Nothing in common at all.'), decls), 'step-changed')
  // comments do not stale a link
  assert.equal(linkHealth(r.links[0], steps, parseLean(source.replace('the key lemma', 'the crucial lemma'))), 'ok')
})

test('coverage counts live links and lists large unclaimed declarations', () => {
  const big = parseLean('theorem big : True := by\n' + '  skip\n'.repeat(40) + '  trivial\n')
  const c = coverage(toggleLink(emptyAlignment(), steps[0], decls[0]), steps, [...decls, ...big])
  assert.equal(c.linked, 1); assert.equal(c.confirmed, 1)
  assert.deepEqual(c.unlinkedLarge.map(d => d.name), ['big'])
})

test('a "Step n" docstring is only a suggestion', () => {
  assert.equal(suggestedStep(decls[0], steps)?.id, 'S2')
  assert.equal(suggestedStep(decls[1], steps), undefined)
})

test('practice answers are graded against the key, with partial credit and "no Lean" steps', () => {
  const three = splitSteps('First we set things up carefully. Then we apply the key lemma to finish. Finally everything follows from Mathlib directly.')
  const ds = parseLean('theorem a : True := trivial\n\ntheorem b : True := trivial\n\ntheorem c : True := trivial\n')
  const key = { source: 'draft', links: [{ step: three[0].hash, stepLabel: 'S1', decls: ['a', 'b'], note: 'n1' }, { step: three[1].hash, stepLabel: 'S2', decls: ['c'], note: 'n2' }], noLean: [{ step: three[2].hash, stepLabel: 'S3', note: 'Mathlib' }] }
  let r = toggleLink(emptyAlignment(), three[0], ds[0])           // S1: only a of {a, b} -> partial
  r = toggleLink(r, three[1], ds[0])                              // S2: a instead of c -> wrong
  let g = gradeMapping(r, key, three)
  assert.deepEqual(g.grades.map(x => x.verdict), ['partial', 'wrong', 'unanswered'])
  assert.deepEqual(g.grades[0].missing, ['b']); assert.deepEqual(g.grades[1].extra, ['a'])
  r = toggleNoLean(r, three[2])                                   // S3: correctly says no declaration
  r = toggleLink(toggleLink(r, three[0], ds[1]), three[1], ds[2]) // S1 add b; S2 add c (a remains extra)
  g = gradeMapping(r, key, three)
  assert.deepEqual(g.grades.map(x => x.verdict), ['correct', 'partial', 'correct'])
  assert.equal(g.correct, 2); assert.equal(g.total, 3)
  assert.deepEqual(readAlignment(JSON.stringify(r)).noLean, [three[2].hash])
  // linking a step clears its "no Lean" mark, and marking "no Lean" drops its links
  assert.equal(toggleLink(r, three[2], ds[0]).noLean?.length ?? 0, 0)
  assert.equal(toggleNoLean(r, three[0]).links.filter(l => l.step === three[0].hash).length, 0)
  // a key that predates a step does not grade it
  assert.equal(gradeMapping(r, { ...key, noLean: [] }, three).total, 2)
})

test('viewed marks fold a step and survive other edits', async () => {
  const { toggleViewed } = await import('../src/alignmentState.ts')
  let r = toggleViewed(emptyAlignment(), steps[0])
  assert.deepEqual(r.viewed, [steps[0].hash])
  r = toggleLink(r, steps[1], decls[0])
  assert.deepEqual(readAlignment(JSON.stringify(r)).viewed, [steps[0].hash])
  assert.equal(toggleViewed(r, steps[0], true), r)
  assert.equal(toggleViewed(r, steps[0]).viewed?.length, 0)
})

test('a link accepted from the draft is not counted as judged until the reviewer marks it', () => {
  let r = toggleLink(emptyAlignment(), steps[0], decls[0], 'unjudged')
  let c = coverage(r, steps, decls)
  assert.equal(c.linked, 0); assert.equal(c.unjudged, 1)
  assert.equal(readAlignment(JSON.stringify(r)).links[0].status, 'unjudged')
  r = { ...r, links: r.links.map(l => ({ ...l, status: 'confirmed' })) }
  c = coverage(r, steps, decls)
  assert.equal(c.linked, 1); assert.equal(c.unjudged, 0)
})
