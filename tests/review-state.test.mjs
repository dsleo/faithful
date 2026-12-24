import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseReview, reviewIsStale } from '../src/reviewState.ts'

test('new reviews are not stale and legacy judgments are translated and require reassessment', () => {
  assert.equal(reviewIsStale(parseReview(null), 'new evidence'), false)
  const legacy = parseReview(JSON.stringify({ statement: 'aligned', route: 'concern', notes: 'Keep this' }))
  assert.equal(legacy.statement, 'equivalent')
  assert.equal(legacy.route, 'deviates')
  assert.equal(reviewIsStale(legacy, 'new evidence'), true)
  assert.equal(legacy.statementNotes, 'Keep this')
  assert.equal(legacy.routeNotes, 'Keep this')
})

test('evidence changes invalidate judgments while matching evidence remains current', () => {
  const review = parseReview(JSON.stringify({ statement: 'lean-weaker', route: 'partial', statementNotes: 'No equality case', routeNotes: '', evidence: 'v1' }))
  assert.equal(review.statement, 'lean-weaker')
  assert.equal(reviewIsStale(review, 'v1'), false)
  assert.equal(reviewIsStale(review, 'v2'), true)
  assert.equal(reviewIsStale({ ...review, statement: 'unreviewed', route: 'unreviewed', statementNotes: '', evidence: 'v2' }, 'v2'), false)
})

test('invalid stored data falls back to a clean review', () => {
  assert.equal(parseReview('{').statement, 'unreviewed')
  assert.equal(parseReview(JSON.stringify({ statement: 'invalid', route: 'follows', statementNotes: '', routeNotes: '' })).statement, 'unreviewed')
})
