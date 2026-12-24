import { hashText } from './hash.ts'

export type Step = { id: string; text: string; hash: string }

const ABBREVIATIONS = /\b(?:Thm|Lem|Prop|Cor|Def|Eq|Fig|Sec|No|cf|resp|vs|etc|i\.e|e\.g|Ch)\.$/
const MARKER = /^(?:Step|Claim|Lemma|Case)\s+\d+\b|^\(\d+\)|^\d+\.\s/

// Split a curated proof into claims: one per sentence, never inside math, merging fragments.
// Authors can force boundaries with "Step 2:" / "Claim 3." / "(2)" at the start of a sentence.
export function splitSteps(proof: string): Step[] {
  const sentences: string[] = []
  for (const paragraph of proof.split(/\n\s*\n/)) {
    let current = ''
    let math = false
    const text = paragraph.replace(/\s+/g, ' ').trim()
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i]
      current += ch
      if (ch === '$' && text[i - 1] !== '\\') math = !math
      if (math || !'.;'.includes(ch) || text[i + 1] !== ' ') continue
      if (ch === '.' && ABBREVIATIONS.test(current)) continue
      const next = text.slice(i + 2).match(/^[$\\(]?[\p{Lu}\d$\\(]/u)
      if (ch === ';' || next) { sentences.push(current.trim()); current = '' }
    }
    if (current.trim()) sentences.push(current.trim())
  }
  // A fragment ("Hence done.") is not a claim of its own.
  const merged: string[] = []
  for (const sentence of sentences) {
    if (merged.length && sentence.length < 28 && !MARKER.test(sentence)) merged[merged.length - 1] += ` ${sentence}`
    else merged.push(sentence)
  }
  return merged.map((text, i) => ({ id: `S${i + 1}`, text, hash: hashText(text.replace(/\s+/g, ' ')) }))
}
