import { newId, readPair, type Pair } from './pair.ts'
import { parseReview } from './reviewState.ts'
import { readAlignment } from './alignmentState.ts'

// Everything a reviewer makes lives in this browser. The review keys keep Proofscape's names: both sites are
// served from the same origin, so reviews made there show up here.
const PAIRS = 'faithful-pairs-v1'
export const reviewKeys = (id: string) => ({ review: `proofscape-review-v1:${id}`, links: `proofscape-alignment-v2:${id}`, practice: `proofscape-practice-v1:${id}` })
const PREFIXES = Object.values(reviewKeys(''))

export function loadPairs(storage: Storage = localStorage): Pair[] {
  const raw = storage.getItem(PAIRS)
  if (!raw) return []
  try {
    const list: unknown = JSON.parse(raw)
    if (Array.isArray(list)) return list.map(readPair).filter(p => p !== null)
  } catch { /* fall through */ }
  storage.setItem(`${PAIRS}-unreadable`, raw) // never overwrite what could not be read
  return []
}

const write = (pairs: Pair[], storage: Storage) => storage.setItem(PAIRS, JSON.stringify(pairs))

/** Adds the pair, or replaces the one with the same id. Throws when the browser refuses to store it. */
export function savePair(pair: Pair, storage: Storage = localStorage): Pair[] {
  const pairs = loadPairs(storage)
  const next = pairs.some(p => p.id === pair.id) ? pairs.map(p => p.id === pair.id ? pair : p) : [...pairs, pair]
  write(next, storage)
  return next
}

export function deletePair(id: string, storage: Storage = localStorage): Pair[] {
  const next = loadPairs(storage).filter(p => p.id !== id)
  write(next, storage)
  Object.values(reviewKeys(id)).forEach(key => storage.removeItem(key))
  return next
}

export type Bundle = { pairs: Pair[]; entries: Record<string, string> }

export function exportBundle(storage: Storage = localStorage): string {
  const entries: Record<string, unknown> = {}
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i)!
    if (PREFIXES.some(p => key.startsWith(p))) { try { entries[key] = JSON.parse(storage.getItem(key)!) } catch { /* skip an unreadable entry */ } }
  }
  return JSON.stringify({ exportedAt: new Date().toISOString(), pairs: loadPairs(storage), entries }, null, 2)
}

/** Reads an export of this app or of Proofscape's Review tab. Throws when the text is neither. */
export function readBundle(text: string): Bundle {
  let data: { pairs?: unknown; entries?: unknown } | null = null
  try { data = JSON.parse(text) } catch { /* reported below */ }
  if (!data || typeof data !== 'object' || (!Array.isArray(data.pairs) && !data.entries)) throw new Error('This file is not an export of Faithful or of Proofscape.')
  const renamed = new Map<string, string>()
  const pairs = (Array.isArray(data.pairs) ? data.pairs : []).map(readPair).filter(p => p !== null).map(p => {
    if (p.id.startsWith('yours-')) return p
    renamed.set(p.id, newId()) // never shadow a built-in pair
    return { ...p, id: renamed.get(p.id)! }
  })
  const entries: Record<string, string> = {}
  for (const [key, value] of Object.entries(data.entries && typeof data.entries === 'object' ? data.entries : {})) {
    const prefix = PREFIXES.find(p => key.startsWith(p))
    if (!prefix) continue
    const id = key.slice(prefix.length), raw = JSON.stringify(value)
    entries[prefix + (renamed.get(id) ?? id)] = JSON.stringify(prefix === PREFIXES[0] ? parseReview(raw) : readAlignment(raw))
  }
  return { pairs, entries }
}

/** What an import would replace: pairs and reviews already here with different content. */
export function conflicts(bundle: Bundle, storage: Storage = localStorage): number {
  const mine = new Map(loadPairs(storage).map(p => [p.id, JSON.stringify(p)]))
  return bundle.pairs.filter(p => mine.has(p.id) && mine.get(p.id) !== JSON.stringify(p)).length
    + Object.entries(bundle.entries).filter(([key, value]) => { const old = storage.getItem(key); return old !== null && old !== value }).length
}

export function importBundle(bundle: Bundle, storage: Storage = localStorage): Pair[] {
  const incoming = new Set(bundle.pairs.map(p => p.id))
  const next = [...loadPairs(storage).filter(p => !incoming.has(p.id)), ...bundle.pairs]
  write(next, storage)
  Object.entries(bundle.entries).forEach(([key, value]) => storage.setItem(key, value))
  return next
}
