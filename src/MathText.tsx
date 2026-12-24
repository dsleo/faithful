import { useEffect, useState } from 'react'

// KaTeX is large: it is fetched the first time a formula is shown, not with the page.
type Katex = typeof import('katex').default
let katexReady: Katex | null = null
let katexLoading: Promise<void> | null = null
function useKatex() {
  const [katex, setKatex] = useState<Katex | null>(() => katexReady)
  useEffect(() => {
    if (katex) return
    katexLoading ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([module]) => { katexReady = module.default })
    let live = true
    void katexLoading.then(() => { if (live) setKatex(() => katexReady) }).catch(() => { katexLoading = null })
    return () => { live = false }
  }, [katex])
  return katex
}

const DELIMITERS = /(\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|(?<!\\)\$(?:\\.|[^$])+?(?<!\\)\$)/g
const MACROS = { '\\Q': '\\mathbb{Q}', '\\C': '\\mathbb{C}', '\\F': '\\mathbb{F}' } // KaTeX already knows \N, \Z and \R

export function MathText({ text }: { text: string }) {
  const katex = useKatex()
  return <>{text.split(DELIMITERS).map((part, index) => {
    if (index % 2 === 0) return part
    const display = part.startsWith('\\[') || part.startsWith('$$')
    const math = display || part.startsWith('\\(') ? part.slice(2, -2) : part.slice(1, -1)
    if (!katex) return <span className="math-pending" key={index}>{part}</span>
    // throwOnError: a formula KaTeX cannot read is shown in red instead of breaking the page
    const html = katex.renderToString(math, { displayMode: display, macros: { ...MACROS }, throwOnError: false, trust: false })
    return <span className={display ? 'math-display' : 'math-inline'} key={index} dangerouslySetInnerHTML={{ __html: html }} />
  })}</>
}
