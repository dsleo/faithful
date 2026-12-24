import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { List, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { Pair } from './pair'
import { conflicts, deletePair, exportBundle, importBundle, loadPairs, readBundle, savePair } from './store'
import ReviewCase from './ReviewCase'
import PairEditor from './PairEditor'
import PaperPage, { loadPaper, paper, type Result } from './PaperPage'
import { MathText } from './MathText'

const statusText = { checked: 'Checked by Lean', sketch: 'No Lean target yet', yours: 'Added by you' } as const
const caseInUrl = () => new URLSearchParams(location.search).get('case') || ''

function download() {
  const url = URL.createObjectURL(new Blob([exportBundle()], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: 'faithful.json' }).click()
  setTimeout(() => URL.revokeObjectURL(url))
}

export default function App() {
  const [builtIn, setBuiltIn] = useState<Pair[] | null>(null)
  const [results, setResults] = useState<Result[] | null>(null)
  const [yours, setYours] = useState<Pair[]>(() => loadPairs())
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selected, setSelected] = useState(caseInUrl)
  const [editing, setEditing] = useState<'new' | Pair | null>(null)
  const [imports, setImports] = useState(0) // remounts the open case, which reads its review when it opens
  const top = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/pairs.json`).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((data: { pairs: Pair[] }) => setBuiltIn(data.pairs)).catch(() => { setBuiltIn([]); setError('The built-in pairs could not be loaded. Reload the page to try again.') })
    loadPaper().then(setResults).catch(() => { setResults([]); setError('The results of the paper could not be loaded. Reload the page to try again.') })
  }, [])
  useEffect(() => {
    const onPop = () => { setSelected(caseInUrl()); setEditing(null) }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  // The case list is a drawer: it closes on Escape or a click elsewhere.
  useEffect(() => {
    if (!pickerOpen) return
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !top.current?.contains(e.target as Node)) { setPickerOpen(false); if (e instanceof KeyboardEvent) opener.current?.focus() } }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [pickerOpen])

  const all = useMemo(() => [...(builtIn ?? []), ...(results ?? []), ...yours], [builtIn, results, yours])
  const onPaper = selected === paper.id
  const active = selected ? all.find(p => p.id === selected) : builtIn?.[0] ?? (builtIn && all[0])
  const ofPaper = results?.some(p => p.id === active?.id)
  const q = query.toLowerCase().trim()
  const groups = ([['Your pairs', yours], [paper.short, results ?? []], ['From Proofscape', builtIn ?? []]] as const).map(([title, list]) => ({ title, items: list.map((pair, i) => ({ pair, number: String(i + 1).padStart(2, '0') })).filter(({ pair }) => `${pair.name} ${pair.statement} ${pair.id}`.toLowerCase().includes(q)) }))

  function select(id: string) {
    const url = new URL(location.href)
    if (id) url.searchParams.set('case', id); else url.searchParams.delete('case')
    history.pushState(null, '', url)
    setSelected(id); setPickerOpen(false); setNotice('')
  }
  // A plain click stays in the app; a click with a modifier opens a tab, as for any link.
  function follow(e: ReactMouseEvent<HTMLAnchorElement>, id: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault(); select(id); window.scrollTo({ top: 0 })
  }
  function edit(what: 'new' | Pair) { setPickerOpen(false); setNotice(''); setEditing(what); window.scrollTo({ top: 0 }) }
  function remove(pair: Pair) {
    if (!confirm(`Delete “${pair.name}” and your review of it? This cannot be undone.`)) return
    setYours(deletePair(pair.id)); select('')
  }
  async function importFile(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = '' // so that the same file can be picked again
    if (!file) return
    try {
      const bundle = readBundle(await file.text()), replaced = conflicts(bundle)
      if (replaced && !confirm(`${replaced} of your pairs or reviews differ from the file and will be replaced. Continue?`)) return
      setYours(importBundle(bundle)); setImports(n => n + 1)
      setNotice(`Import done. Pairs: ${bundle.pairs.length}. Review records: ${Object.keys(bundle.entries).length}.`)
    } catch (e) { setNotice(e instanceof DOMException ? 'This browser has no room left for the import.' : e instanceof Error ? e.message : 'The file could not be read.') }
  }

  return <>
    <header className="app-header">
      <a className="app-brand" href={import.meta.env.BASE_URL}><img src={`${import.meta.env.BASE_URL}faithful-mark.svg`} alt="" width={32} height={32} /><strong>Faithful</strong></a>
      {!editing && <button type="button" className="rr-primary app-add" onClick={() => edit('new')}><Plus size={18} aria-hidden="true" /> Add a pair</button>}
    </header>
    <main className="review-page">
      <h1 className="rr-sr">Review a formalization</h1>
      {editing ? <PairEditor pair={editing === 'new' ? undefined : editing} onCancel={() => setEditing(null)} onSave={pair => { setYours(savePair(pair)); setEditing(null); select(pair.id) }} /> : <>
        <div className="review-top" ref={top}>
          <button type="button" ref={opener} className="review-cases-button" aria-expanded={pickerOpen} onClick={() => setPickerOpen(open => !open)}><List size={18} aria-hidden="true" /> Cases</button>
          {onPaper ? <div className="review-top-title"><h2>{paper.title}</h2></div>
            : active && <div className="review-top-title">{ofPaper && <a href={`?case=${paper.id}`} onClick={e => follow(e, paper.id)}>{paper.short}</a>}<h2><MathText text={active.name} /></h2></div>}
          {active?.status === 'yours' && <>
            <button type="button" className="review-cases-button" onClick={() => edit(active)}><Pencil size={16} aria-hidden="true" /> Edit</button>
            <button type="button" className="review-cases-button" aria-label="Delete this pair" title="Delete this pair" onClick={() => remove(active)}><Trash2 size={16} aria-hidden="true" /></button>
          </>}
          {pickerOpen && <div className="review-picker" aria-label="Pairs">
            <label className="review-search"><Search size={16} aria-hidden="true" /><span className="rr-sr">Search pairs</span><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search…" /></label>
            <div className="review-case-list">{groups.filter(g => g.items.length > 0).map(g => <section key={g.title} aria-label={g.title}><h3 className="review-panel-label">{g.title}</h3>
              {g.title === paper.short && <button type="button" className={`review-case${onPaper ? ' is-active' : ''}`} aria-current={onPaper ? 'true' : undefined} onClick={() => { select(paper.id); opener.current?.focus() }}><span /><span><strong>About this paper</strong><small>All results on one page</small></span></button>}
              {g.items.map(({ pair, number }) => <button key={pair.id} type="button" className={`review-case${active?.id === pair.id ? ' is-active' : ''}${pair.status === 'sketch' ? ' is-sketch' : ''}`} onClick={() => { select(pair.id); opener.current?.focus() }} aria-current={active?.id === pair.id ? 'true' : undefined}><span className="review-case-number">{number}</span><span><strong><MathText text={pair.name} /></strong><small>{statusText[pair.status]}</small></span></button>)}</section>)}</div>
            {all.length > 0 && groups.every(g => !g.items.length) && <p className="review-empty">No matching pairs. Try another search.</p>}
            <div className="app-files">
              <button type="button" className="rr-text-button" onClick={download}>Export my pairs and reviews</button>
              <label className="rr-text-button">Import<input type="file" accept=".json,application/json" className="rr-sr" onChange={e => void importFile(e.currentTarget)} /></label>
            </div>
          </div>}
        </div>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <section className="review-case-content">{onPaper ? (results ? <PaperPage key={imports} results={results} onOpen={follow} /> : <p>Loading…</p>) : active ? <ReviewCase key={`${active.id}:${imports}`} pair={active} /> : !builtIn || !results ? <p>Loading…</p> : <p role="alert">This pair is not here. Pairs people add stay in the browser they were added in; open Cases to choose another, or import the file it was exported to.</p>}</section>
      </>}
    </main>
    <footer className="app-footer">Pairs you add and reviews you make stay in this browser. Export them to keep or share them.</footer>
  </>
}
