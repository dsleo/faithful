#!/usr/bin/env node
// Refresh public/data/pairs.json from a Proofscape checkout, where Lean checks the proofs and the drafts are authored.
//   npm run sync:proofscape [path to proofscape, default ../proofscape]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashText } from '../src/hash.ts'

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const from = path.resolve(process.argv[2] ?? path.join(here, '../proofscape'))
const { revision, records } = JSON.parse(fs.readFileSync(path.join(from, 'data/collection/proof-comparisons.json'), 'utf8'))

// The challenge file holds the trusted statement as `theorem target … := by sorry`; what precedes it is the context needed to read it.
function targetOf(challenge) {
  const match = challenge?.match(/\btheorem\s+target\b[\s\S]*?:=\s*by\s+sorry\s*$/)
  if (!match) return null
  const context = challenge.slice(0, match.index).replace(/\/-[\s\S]*?-\//g, '').replace(/^(import|set_option autoImplicit) .*$/gm, '').trim()
  return [context, match[0].replace(/\s*:=\s*by\s+sorry\s*$/, '').trim()].filter(Boolean).join('\n\n')
}

const pairs = records.map(r => ({
  id: r.id, name: r.name, statement: r.statement, proof: r.proofB,
  target: targetOf(r.formalProofStructure?.challenge), lean: r.formalSketch, theorem: r.formalProofStructure?.solutionTheorem,
  status: r.formalProofVerified || r.formalProofChecked ? 'checked' : 'sketch',
  constants: r.formalProofConstants, routeNote: r.formalProofRoute, routeMap: r.routeMap, stepGraph: r.stepGraph,
  reading: r.backTranslation?.reading, gap: r.statementGap,
  evidence: hashText(JSON.stringify(r)), // the hash Proofscape stores with a review
}))
fs.writeFileSync(path.join(here, 'public/data/pairs.json'), JSON.stringify({ revision, pairs }, null, 1) + '\n')
fs.copyFileSync(path.join(from, 'public/data/mathlib-docs.json'), path.join(here, 'public/data/mathlib-docs.json'))
console.log(`${pairs.length} pairs, ${pairs.filter(p => p.status === 'checked').length} checked, ${pairs.filter(p => p.status === 'checked' && !p.target).length} checked without a target`)
