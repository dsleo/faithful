import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { evidenceOf, readPair, statementOf } from '../src/pair.ts'
import { conflicts, deletePair, exportBundle, importBundle, loadPairs, readBundle, reviewKeys, savePair } from '../src/store.ts'
import { keyFromLinks } from '../src/alignmentState.ts'
import { splitSteps } from '../src/proofSteps.ts'

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size } } }
const lean = `import Mathlib
open Nat
variable {n : ℕ}

/-- Even, by hand. -/
def IsEven (n : ℕ) : Prop := ∃ k, n = 2 * k

def unused : ℕ := 0

lemma helper : IsEven 0 := ⟨0, rfl⟩

/-- Main. -/
theorem main (h : n = 0) :
    IsEven n := by
  subst h; exact helper
`
const pair = { id: 'yours-1', name: 'Zero is even', statement: '$0$ is even.', proof: 'Take $k = 0$ in the definition of even. Then $0 = 2 \\cdot 0$, which is what we wanted.', target: 'theorem main', lean, theorem: 'main', status: 'yours' }

test('the statement of a theorem carries the context needed to read it, and no proof', () => {
  const s = statementOf(lean, 'main')
  assert.match(s, /open Nat\nvariable \{n : ℕ\}/)
  assert.match(s, /def IsEven .*∃ k, n = 2 \* k/)
  assert.match(s, /theorem main \(h : n = 0\) :\n {4}IsEven n$/)
  assert.doesNotMatch(s, /helper|unused|subst|Main\./)
  assert.equal(statementOf(lean, 'absent'), null)
})

test('pairs are stored, replaced by id and deleted with their review', () => {
  const s = memory(), keys = reviewKeys(pair.id)
  savePair(pair, s); savePair({ ...pair, name: 'Renamed' }, s)
  assert.deepEqual(loadPairs(s).map(p => p.name), ['Renamed'])
  s.setItem(keys.review, '{}'); s.setItem(keys.links, '{}')
  assert.deepEqual(deletePair(pair.id, s), [])
  assert.equal(s.getItem(keys.review), null); assert.equal(s.getItem(keys.links), null)
})

test('unreadable storage is set aside, not overwritten', () => {
  const s = memory()
  s.setItem('faithful-pairs-v1', '[{"id"')
  savePair(pair, s)
  assert.equal(s.getItem('faithful-pairs-v1-unreadable'), '[{"id"')
})

test('an export imports into another browser unchanged, and says what it would replace', () => {
  const a = memory(), b = memory(), review = JSON.stringify({ statement: 'equivalent', route: 'follows', statementNotes: 'ok', routeNotes: '', evidence: 'x' })
  savePair(pair, a); a.setItem(reviewKeys(pair.id).review, review); a.setItem('unrelated', '"secret"')
  assert.doesNotMatch(exportBundle(a), /secret/)
  const bundle = readBundle(exportBundle(a))
  assert.equal(conflicts(bundle, b), 0)
  assert.deepEqual(importBundle(bundle, b), [pair])
  assert.equal(b.getItem(reviewKeys(pair.id).review), review)
  assert.equal(conflicts(bundle, b), 0)
  savePair({ ...pair, name: 'Mine' }, b)
  assert.equal(conflicts(bundle, b), 1)
})

test('imports are checked: foreign files, foreign keys, built-in ids and claims of being checked', () => {
  assert.throws(() => readBundle('nope'), /not an export/)
  assert.throws(() => readBundle('{"a":1}'), /not an export/)
  const { pairs, entries } = readBundle(JSON.stringify({ pairs: [{ ...pair, id: 'original-1', status: 'checked', routeMap: { links: 'bad' } }, { id: 'x' }], entries: { [reviewKeys('original-1').links]: { version: 2, links: [] }, other: 1 } }))
  assert.equal(pairs.length, 1)
  assert.match(pairs[0].id, /^yours-/); assert.equal(pairs[0].status, 'yours'); assert.equal(pairs[0].routeMap, undefined)
  assert.deepEqual(Object.keys(entries), [reviewKeys(pairs[0].id).links])
})

test('a new name keeps a review valid, new content does not', () => {
  assert.equal(evidenceOf({ ...pair, name: 'Other' }), evidenceOf(pair))
  assert.notEqual(evidenceOf({ ...pair, statement: 'Other' }), evidenceOf(pair))
})

test('without an authored key, practice is graded against the reviewer’s own links', () => {
  const steps = splitSteps(pair.proof), link = (step, decl, status) => ({ step: steps[step].hash, stepLabel: '', decl, declHash: '', status, note: '' })
  const key = keyFromLinks({ version: 2, links: [link(0, 'helper', 'unjudged'), link(0, 'main', 'mismatch')], noLean: [steps[1].hash] }, steps)
  assert.deepEqual(key.links.map(l => [l.step, l.decls]), [[steps[0].hash, ['helper']]])
  assert.deepEqual(key.noLean.map(n => n.step), [steps[1].hash])
})

test('every built-in pair reads back as a pair', () => {
  const { pairs } = JSON.parse(fs.readFileSync(new URL('../public/data/pairs.json', import.meta.url), 'utf8'))
  for (const p of pairs) { const r = readPair(p); assert.ok(r, p.id); assert.deepEqual(r.routeMap, p.routeMap); assert.deepEqual(r.stepGraph, p.stepGraph); if (p.status === 'checked') assert.ok(p.target, p.id) }
})
