// Statement verdicts say how the Lean statement relates to the informal one; "aligned" alone hid direction.
export type StatementJudgment = 'unreviewed' | 'equivalent' | 'lean-stronger' | 'lean-weaker' | 'different' | 'unclear'
export type RouteJudgment = 'unreviewed' | 'follows' | 'partial' | 'deviates' | 'unclear'
export type Review = { statement: StatementJudgment; route: RouteJudgment; statementNotes: string; routeNotes: string; evidence?: string }
export const emptyReview: Review = { statement: 'unreviewed', route: 'unreviewed', statementNotes: '', routeNotes: '' }
export const statementChoices: [StatementJudgment, string][] = [['unreviewed', 'Not reviewed'], ['equivalent', 'Same'], ['lean-stronger', 'Differs: Lean proves more'], ['lean-weaker', 'Differs: Lean proves less'], ['different', 'Differs'], ['unclear', "Can't tell"]]
export const routeChoices: [RouteJudgment, string][] = [['unreviewed', 'Not reviewed'], ['follows', 'Follows the informal route'], ['partial', 'Follows it in part'], ['deviates', 'Uses a different route'], ['unclear', 'Unclear']]
const statementValues = statementChoices.map(c => c[0]), routeValues = routeChoices.map(c => c[0])

export function parseReview(value: string | null): Review {
  try {
    const parsed: unknown = JSON.parse(value || 'null')
    if (!parsed || typeof parsed !== 'object') return { ...emptyReview }
    const r = parsed as Record<string, unknown>
    // Legacy records used aligned/concern and one shared notes field.
    const legacyStatement: Record<string, StatementJudgment> = { aligned: 'equivalent', concern: 'different' }
    const legacyRoute: Record<string, RouteJudgment> = { aligned: 'follows', concern: 'deviates' }
    const statement = (legacyStatement[r.statement as string] ?? r.statement) as StatementJudgment
    const route = (legacyRoute[r.route as string] ?? r.route) as RouteJudgment
    const shared = typeof r.notes === 'string' ? r.notes : ''
    const statementNotes = typeof r.statementNotes === 'string' ? r.statementNotes : shared
    const routeNotes = typeof r.routeNotes === 'string' ? r.routeNotes : shared
    if (!statementValues.includes(statement) || !routeValues.includes(route) || (r.evidence !== undefined && typeof r.evidence !== 'string')) return { ...emptyReview }
    return { statement, route, statementNotes, routeNotes, evidence: r.evidence as string | undefined }
  } catch { return { ...emptyReview } }
}

export function reviewIsStale(review: Review, evidence: string): boolean {
  const used = review.statement !== 'unreviewed' || review.route !== 'unreviewed' || review.statementNotes !== '' || review.routeNotes !== ''
  return used && review.evidence !== evidence
}
