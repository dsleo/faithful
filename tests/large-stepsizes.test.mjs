import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { readPair } from '../src/pair.ts'
import { parseLean } from '../src/leanOutline.ts'
import { splitSteps } from '../src/proofSteps.ts'

const { files, pairs } = JSON.parse(fs.readFileSync(new URL('../public/data/large-stepsizes.json', import.meta.url), 'utf8'))

for (const p of pairs) test(`${p.label}: every step points at Lean that its theorem uses`, () => {
  const lean = p.files.map(f => files[f]).join('\n')
  assert.ok(readPair({ ...p, lean }))
  assert.match(p.target, /: Prop :=/)
  const decls = new Map(parseLean(lean).map(d => [d.name, d]))
  assert.ok(decls.has(p.theorem), p.theorem)
  assert.ok([...decls.values()].every(d => !d.hasSorry))
  const reached = new Set()
  const walk = n => { if (!reached.has(n)) { reached.add(n); decls.get(n).uses.forEach(walk) } }
  walk(p.theorem)
  const steps = splitSteps(p.proof).map(s => s.hash)
  assert.deepEqual(p.routeMap.links.map(l => l.step), steps)
  for (const l of p.routeMap.links) for (const d of l.decls) { assert.ok(decls.has(d), `missing ${d}`); assert.ok(reached.has(d), `${d} is not used by ${p.theorem}`) }
  for (const e of p.stepGraph.edges) for (const u of e.uses) assert.ok(steps.indexOf(u) >= 0 && steps.indexOf(u) < steps.indexOf(e.step))
})
