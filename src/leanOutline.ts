import { hashText } from './hash.ts'

export type DeclKind = 'theorem' | 'lemma' | 'def' | 'abbrev' | 'structure' | 'class' | 'inductive' | 'instance' | 'axiom' | 'opaque'
export type LeanDecl = {
  name: string        // fully qualified, e.g. Proofscape.CHDensity.chMap
  short: string       // last component
  kind: DeclKind
  startLine: number   // 1-based; includes its own docstring, attributes and `open … in` prefix
  endLine: number     // 1-based; last line that belongs to the declaration (never trailing `end X`, `#print`, next docstring)
  doc: string         // docstring text without delimiters
  title: string       // first docstring line, or a humanized name
  signature: string   // statement up to `:=` / `where` (whole text for structures and inductives)
  code: string
  lines: number
  hasSorry: boolean
  hash: string        // of the comment-free, whitespace-normalized source: comment edits do not stale a link
  uses: string[]      // qualified names of other declarations in this file mentioned in the code
  mathlib: string[]   // given Mathlib constants whose last component appears in the code (name match, not elaboration)
}

type Comment = { start: number; end: number; kind: 'doc' | 'mod' | 'plain'; text: string }

// Remove comments (nested block comments and `--`), keep line structure.
function scan(lines: string[]) {
  const code: string[] = []
  const startDepth: number[] = []
  const comments: Comment[] = []
  let depth = 0
  let cur: Comment | null = null
  lines.forEach((line, i) => {
    startDepth.push(depth)
    let out = ''
    for (let j = 0; j < line.length; j += 1) {
      if (depth === 0) {
        if (line.startsWith('/-', j)) {
          const kind = line.startsWith('/--', j) ? 'doc' : line.startsWith('/-!', j) ? 'mod' : 'plain'
          cur = { start: i, end: i, kind, text: '' }
          depth = 1
          j += kind === 'plain' ? 1 : 2
        } else if (line.startsWith('--', j)) break
        else out += line[j]
      } else if (line.startsWith('/-', j)) { depth += 1; cur!.text += '/-'; j += 1 }
      else if (line.startsWith('-/', j)) {
        depth -= 1; j += 1
        if (depth === 0) { cur!.end = i; comments.push(cur!); cur = null } else cur!.text += '-/'
      } else cur!.text += line[j]
    }
    if (cur) cur.text += '\n'
    code.push(out)
  })
  return { code, startDepth, comments }
}

const MODIFIERS = '(?:(?:private|protected|noncomputable|partial|unsafe|nonrec|scoped|local)\\s+)*'
const DECL = new RegExp(`^${MODIFIERS}(theorem|lemma|def|abbrev|structure|class|inductive|instance|axiom|opaque|example)\\b\\s*`)
const CONTINUATION = /^(?:\||where\b|termination_by\b|decreasing_by\b|deriving\b|:=|:\s|by\b|fun\b|calc\b|exact\b)/
const COMMAND = /^(?:namespace|section|end|open|variable|universe|set_option|import|attribute|local|scoped|macro|notation|infix|infixl|infixr|prefix|postfix|syntax|elab|mutual|initialize|export|alias|irreducible_def|noncomputable\s+section|#\S+|run_cmd|run_meta|opaque)\b/
const TOKEN = /[\p{L}_][\p{L}\p{N}_'.]*/gu

function stripLeadingAttributes(text: string): string {
  let t = text.trim()
  for (;;) {
    const m = t.match(/^@\[[^\]]*\]\s*/)
    if (!m) return t
    t = t.slice(m[0].length)
  }
}

function signatureOf(kind: DeclKind, codeLines: string[]): string {
  const text = codeLines.join('\n')
  if (kind === 'structure' || kind === 'class' || kind === 'inductive') return text.trim()
  let depth = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if ('([{⟨'.includes(ch)) depth += 1
    else if (')]}⟩'.includes(ch)) depth -= 1
    else if (depth === 0 && text.startsWith(':=', i)) return text.slice(0, i).replace(/\s+/g, ' ').trim()
    else if (depth === 0 && /\swhere\b/.test(text.slice(i - 1, i + 6))) return text.slice(0, i).replace(/\s+/g, ' ').trim()
  }
  return codeLines[0]?.trim() ?? ''
}

export function parseLean(source: string, options: { constants?: string[] } = {}): LeanDecl[] {
  const lines = source.split('\n')
  const { code, startDepth, comments } = scan(lines)
  const commentAt = new Map(comments.map(c => [c.start, c]))
  type Open = { i: number; start: number; kind: DeclKind; name: string; last: number }
  const raw: Open[] = []
  const docs = new Map<number, string>() // declaration line index -> docstring
  const scopes: { kind: 'namespace' | 'section'; name: string }[] = []
  const names: string[] = []
  let open: Open | null = null
  let pendingDoc: Comment | null = null
  let prefix: number | null = null

  const close = () => { if (open) { raw.push(open); open = null } }
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (startDepth[i] > 0) { if (open && line.trim()) open.last = i; continue }
    const comment = commentAt.get(i)
    const column0 = line.length > 0 && !/\s/.test(line[0])
    if (comment && column0) {
      close()
      if (comment.kind === 'doc') pendingDoc = comment
      else { pendingDoc = null; prefix = null }
      i = comment.end
      continue
    }
    const text = code[i]
    if (!text.trim()) { if (open && comment) open.last = comment.end; continue }
    if (!column0) { if (open) open.last = comment ? comment.end : i; continue }
    const t = stripLeadingAttributes(text)
    const decl = t.match(DECL)
    if (!t) { close(); prefix ??= i; continue } // attribute-only line
    if (decl && decl[1] !== 'example') {
      close()
      const kind = decl[1] as DeclKind
      const rest = t.slice(decl[0].length)
      const named = rest.match(/^([^\s:({\[⟨]+)/)
      const short = named ? named[1].replace(/^_root_\./, '') : `${kind}@L${i + 1}`
      const rooted = named?.[1].startsWith('_root_.')
      const name = rooted ? short : [...names, short].join('.')
      const start = prefix ?? (pendingDoc ? pendingDoc.start : i)
      if (pendingDoc) docs.set(i, pendingDoc.text.trim())
      open = { i, start, kind, name, last: i }
      // multi-line signature/body lines are picked up as continuation lines
      prefix = null; pendingDoc = null
      continue
    }
    if (decl) { close(); pendingDoc = null; prefix = null; continue } // `example`
    if (/\sin\s*$/.test(t) && /^(?:open|set_option|local|attribute|universe)\b/.test(t)) { close(); prefix ??= i; continue }
    if (CONTINUATION.test(t)) { if (open) open.last = i; continue }
    if (COMMAND.test(t)) {
      close(); pendingDoc = null; prefix = null
      const ns = t.match(/^namespace\s+(\S+)/)
      if (ns) { scopes.push({ kind: 'namespace', name: ns[1] }); names.push(...ns[1].split('.')) }
      else if (/^(?:noncomputable\s+)?section\b/.test(t)) scopes.push({ kind: 'section', name: '' })
      else if (/^end\b/.test(t)) {
        const top = scopes.pop()
        if (top?.kind === 'namespace') names.length -= top.name.split('.').length
      }
      continue
    }
    if (open) open.last = i
  }
  close()

  const decls: LeanDecl[] = raw.map((d) => {
    const codeLines = lines.slice(d.start, d.last + 1)
    const stripped = code.slice(d.i, d.last + 1)
    const doc = (docs.get(d.i) ?? '').replace(/\s+\n/g, '\n').trim()
    const short = d.name.split('.').at(-1)!
    const firstLine = doc.split('\n').find(l => l.trim())?.replace(/\*\*/g, '').trim() ?? ''
    return {
      name: d.name, short, kind: d.kind, startLine: d.start + 1, endLine: d.last + 1, doc,
      title: firstLine.length > 140 ? `${firstLine.slice(0, 137)}…` : firstLine || short.replace(/_/g, ' '),
      signature: signatureOf(d.kind, d.kind === 'structure' || d.kind === 'class' || d.kind === 'inductive' ? lines.slice(d.i, d.last + 1) : stripped),
      code: codeLines.join('\n').trimEnd(), lines: d.last - d.start + 1,
      hasSorry: /\bsorry\b/.test(stripped.join('\n')),
      hash: hashText(stripped.join('\n').replace(/\s+/g, ' ').trim()), uses: [], mathlib: [],
    }
  })

  // Local references: a token resolves to a unique declaration by qualified name or dotted suffix.
  const keys = new Map<string, LeanDecl | null>()
  for (const d of decls) {
    const parts = d.name.split('.')
    for (let i = 0; i < parts.length; i += 1) {
      const key = parts.slice(i).join('.')
      keys.set(key, keys.has(key) && keys.get(key) !== d ? null : d)
    }
  }
  const constants = (options.constants ?? []).map(c => ({ full: c, last: c.split('.').at(-1)! })).filter(c => c.last.length >= 3)
  const localShort = new Set(decls.map(d => d.short))
  raw.forEach((r, index) => {
    const d = decls[index]
    const body = code.slice(r.i, r.last + 1).join('\n')
    const used = new Set<string>(), lastParts = new Set<string>()
    for (const m of body.matchAll(TOKEN)) {
      const token = m[0].replace(/\.+$/, '')
      const parts = token.split('.')
      lastParts.add(parts.at(-1)!)
      for (let i = 0; i < parts.length; i += 1) {
        const hit = keys.get(parts.slice(i).join('.'))
        if (hit && hit !== d) { used.add(hit.name); break }
      }
    }
    d.uses = [...used]
    d.mathlib = constants.filter(c => lastParts.has(c.last) && !localShort.has(c.last)).map(c => c.full)
  })
  return decls
}
