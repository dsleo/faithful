import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseLean } from '../src/leanOutline.ts'
import { splitSteps } from '../src/proofSteps.ts'

const fixture = `import Mathlib

/-! Module doc that mentions theorem foo and lemma bar. -/

namespace A.B
open Nat

/-- The main structure.
Second line of the doc. -/
structure Data where
  x : Nat
  /-- a field -/
  y : Nat

instance : Inhabited Data := ⟨⟨0, 0⟩⟩

/-- theorem inside a docstring must not start a declaration. -/
@[simp] theorem helper (n : Nat) : n + 0 = n := by
  -- a comment about lemma nothing
  simp

section Inner
variable (k : Nat)

/-- **Step 2:** use the helper. -/
private lemma uses_helper : k + 0 = k := helper k
end Inner

set_option maxHeartbeats 400000 in
theorem big (n : Nat) :
    n = n := by
  rfl

end A.B

#print axioms A.B.big
`
test('declarations keep their own docstring and never swallow trailing commands', () => {
  const ds = parseLean(fixture)
  assert.deepEqual(ds.map(d => d.name), ['A.B.Data', 'A.B.instance@L15', 'A.B.helper', 'A.B.uses_helper', 'A.B.big'])
  const byName = Object.fromEntries(ds.map(d => [d.short, d]))
  assert.match(byName.Data.doc, /^The main structure\.\nSecond line/)
  assert.equal(byName.Data.title, 'The main structure.')
  assert.equal(byName.Data.kind, 'structure')
  assert.match(byName.Data.signature, /y : Nat/) // structure fields are the hypotheses
  assert.match(byName.helper.code, /^\/--/) // docstring and attribute included
  assert.equal(byName.helper.kind, 'theorem')
  assert.match(byName.uses_helper.title, /^Step 2: use the helper/)
  assert.equal(byName.uses_helper.signature, 'private lemma uses_helper : k + 0 = k')
  assert.doesNotMatch(byName.uses_helper.code, /end Inner/)
  assert.match(byName.big.code, /^set_option maxHeartbeats 400000 in/) // `… in` prefix belongs to the declaration
  assert.equal(byName.big.signature, 'theorem big (n : Nat) : n = n')
  assert.doesNotMatch(byName.big.code, /end A\.B|#print/)
  assert.deepEqual(byName.uses_helper.uses, ['A.B.helper'])
})

test('hashes ignore comments and whitespace but not code', () => {
  const [a] = parseLean('/-- doc -/\ntheorem t : True := by\n  trivial\n')
  const [b] = parseLean('/-- other doc -/\ntheorem t : True := by\n  -- note\n  trivial\n')
  const [c] = parseLean('theorem t : True := by\n  simp\n')
  assert.equal(a.hash, b.hash)
  assert.notEqual(a.hash, c.hash)
})

test('Mathlib mentions are name matches, minus names the file defines itself', () => {
  const [d] = parseLean('theorem t (A : Matrix n n ℂ) : A.charpoly = A.charpoly := by\n  exact mul_comm _ _', { constants: ['Matrix.charpoly', 'mul_comm', 'Nat.succ'] })
  assert.deepEqual(d.mathlib, ['Matrix.charpoly', 'mul_comm'])
})

test('real route files: no trailing commands, no phantom declarations, every sorry-free target found', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../public/data/pairs.json', import.meta.url), 'utf8'))
  let total = 0
  for (const r of data.pairs) {
    if (!r.lean) continue
    const ds = parseLean(r.lean)
    total += ds.length
    assert.equal(new Set(ds.map(d => d.name)).size, ds.length, `${r.id}: duplicate names`)
    for (const d of ds) {
      const last = d.code.trimEnd().split('\n').at(-1).trim()
      assert.doesNotMatch(last, /^(?:end\b|#|open\b|variable\b|namespace\b|section\b)/, `${r.id} ${d.name} ends with ${last}`)
      assert.ok(d.startLine <= d.endLine)
    }
    const target = r.theorem
    if (target) assert.ok(ds.some(d => d.name === target), `${r.id}: solution theorem ${target} not found in outline`)
  }
  assert.ok(total > 200)
})

test('proofs split into claims without cutting math or merging markers', () => {
  const s = splitSteps('For $D = \\operatorname{diag}(\\lambda_1.\\lambda_2)$, one has $\\chi_D(D)=0$. Similarity invariance gives the identity.\n\nStep 2. Density: triangularize $A$; perturb the diagonal. Hence done.')
  assert.equal(s.length, 3)
  assert.match(s[0].text, /^For \$D/)
  assert.match(s[0].text, /\$\\chi_D\(D\)=0\$\.$/)
  assert.match(s[2].text, /^Step 2\. Density: triangularize/)
  assert.match(s[2].text, /Hence done\.$/) // fragments join the claim they finish
  assert.equal(new Set(s.map(x => x.hash)).size, 3)
  assert.deepEqual(s.map(x => x.id), ['S1', 'S2', 'S3'])
})

test('every reference route map points at real declarations and real steps', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../public/data/pairs.json', import.meta.url), 'utf8'))
  let maps = 0
  for (const r of data.pairs) {
    if (!r.routeMap) continue
    maps += 1
    const names = new Set(parseLean(r.lean).map(d => d.name))
    const hashes = new Set(splitSteps(r.proof).map(s => s.hash))
    const seen = new Set()
    for (const l of r.routeMap.links) { assert.ok(hashes.has(l.step), `${r.id} ${l.stepLabel}: step text changed`); l.decls.forEach(d => assert.ok(names.has(d), `${r.id}: ${d}`)); seen.add(l.step) }
    for (const n of r.routeMap.noLean) { assert.ok(hashes.has(n.step)); seen.add(n.step) }
    assert.equal(seen.size, hashes.size, `${r.id}: every step is either linked or marked as having no Lean counterpart`)
  }
  assert.equal(maps, data.pairs.filter(r => r.status !== 'sketch').length)
})
