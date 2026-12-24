import { useEffect, useMemo, useRef, useState } from 'react'
import { MathText } from './MathText'
import type { LeanDecl } from './leanOutline.ts'
import { declGraph, layers, reduce, stepNumbers, type Edge } from './stepGraph.ts'
import { LeanCode } from './LeanCode'
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2, Minimize2, Minus, Plus, Scan } from 'lucide-react'

// A line joins an informal step (index) to the Lean declaration that carries it; `kind` says how far it is trusted.
export type Line = { step: number; decl: string; kind: string }
export type Flag = { key: string; side: 'text' | 'lean'; edge: Edge }

type Node = { x: number; y: number; w: number; h: number }
const setupKinds = ['structure', 'class', 'inductive', 'instance', 'abbrev']
const TW = 300, LW = 1000, GAP = 80, ROW = 132, SPACE = 36 // widths of the two graphs, the gutter between them, and the row height
// A few words of a step, so the graph can be read without opening every node.
const plain = (text: string, max: number) => {
  let t = text.replace(/\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/g, ' ').replace(/\$[^$]*\$/g, '…').replace(/\s+/g, ' ').trim()
  if (t.replace(/[….,;:\s]/g, '').length < 6) t = text.replace(/[$\\{}]/g, '').replace(/\s+/g, ' ').trim()
  t = t.replace(/…(\s*…)+/g, '…')
  return t.length > max ? t.slice(0, max - 1).replace(/[\s…]+$/, '') + '…' : t
}
// Real text width, so a pill is as wide as its label and no wider.
let ctx: CanvasRenderingContext2D | null | undefined
const measure = (text: string, px: number, weight = 400) => {
  ctx ??= document.createElement('canvas').getContext('2d')
  if (!ctx) return text.length * px * 0.6
  ctx.font = `${weight} ${px}px ${getComputedStyle(document.documentElement).getPropertyValue('--sans') || getComputedStyle(document.body).fontFamily}`
  return ctx.measureText(text).width
}
const hue = (i: number, n: number) => Math.round((i * 360) / Math.max(n, 1) + 8) % 360

// Layered layout: what relies on nothing on top, the conclusion at the bottom. Rows that get too wide wrap onto a second row.
// An arrow that crosses a row it does not end in gets a narrow placeholder in that row, so the nodes make room for it and the arrow passes between them.
function layout(n: number, edges: Edge[], size: (i: number) => { w: number; h: number }, width: number, tie: (i: number) => number, keep: (i: number) => boolean) {
  const depth = layers(n, edges)
  // The graph is the dependency structure: a node nothing relies on and that relies on nothing (setup, notation) is left out, unless it carries something you must see.
  const alone = Array.from({ length: n }, (_, i) => i).filter(i => !edges.some(e => e.from === i || e.to === i) && !keep(i))
  const rowOf = new Map<number, number>()
  for (let i = 0; i < n; i++) if (!alone.includes(i)) rowOf.set(i, Math.max(0, depth[i]))
  // What relies on nothing sits just above its first dependent, not at the very top: short arrows and a narrow top row.
  for (const [i] of rowOf) if (!edges.some(e => e.from === i)) { const below = edges.filter(e => e.to === i).map(e => rowOf.get(e.from)!); if (below.length) rowOf.set(i, Math.min(...below) - 1) }
  let next = n
  const chains = new Map<string, number[]>() // edge -> placeholders, from the row under what is relied on down to the row above the dependent
  const aug: Edge[] = []                      // the same edges cut into one-row steps
  for (const e of edges) {
    const rf = rowOf.get(e.from)!, rt = rowOf.get(e.to)!
    if (rf - rt <= 1) { aug.push(e); continue }
    const ids: number[] = []
    for (let r = rt + 1; r < rf; r++) { rowOf.set(next, r); ids.push(next++) }
    const path = [e.from, ...[...ids].reverse(), e.to]
    for (let k = 0; k + 1 < path.length; k++) aug.push({ from: path[k], to: path[k + 1], note: '' })
    chains.set(`${e.from}>${e.to}`, ids)
  }
  const box = (i: number) => i < n ? size(i) : { w: 8, h: 6 }
  const tieOf = (i: number) => i < n ? tie(i) : 50
  const rows: number[][] = Array.from({ length: Math.max(0, ...rowOf.values()) + 1 }, () => [])
  for (const [i, r] of rowOf) rows[r].push(i)
  // Reduce crossings: sweep down (order by what you rely on) and up (order by what relies on you), a few times.
  rows.forEach(row => row.sort((a, b) => tieOf(a) - tieOf(b)))
  const col = new Map<number, number>()
  const mean = (nbrs: number[], fallback: number) => { const xs = nbrs.filter(j => col.has(j)).map(j => col.get(j)!); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : fallback }
  rows.forEach(row => row.forEach((i, k) => col.set(i, (k + 0.5) / row.length)))
  for (let pass = 0; pass < 8; pass++) {
    const up = pass % 2 === 1
    for (const r of up ? [...rows.keys()].reverse() : [...rows.keys()]) {
      const nbrs = (i: number) => up ? aug.filter(e => e.to === i).map(e => e.from) : aug.filter(e => e.from === i).map(e => e.to)
      const keyed = rows[r].map(i => ({ i, k: mean(nbrs(i), col.get(i)!) }))
      keyed.sort((x, y) => x.k - y.k || tieOf(x.i) - tieOf(y.i))
      rows[r] = keyed.map(x => x.i)
      rows[r].forEach((i, k) => col.set(i, (k + 0.5) / rows[r].length))
    }
  }
  // One line per row, so an arrow never skips a row it has no placeholder in: a wide row widens the graph instead of wrapping.
  const rowWidth = (row: number[]) => row.reduce((a, i) => a + box(i).w + SPACE, -SPACE)
  const W = Math.max(width, ...rows.map(rowWidth))
  const pos: Node[] = Array(next)
  let y = 0
  for (const row of rows) {
    let x = (W - rowWidth(row)) / 2
    for (const i of row) { const s = box(i); pos[i] = { x, y: y + (ROW - s.h) / 2, w: s.w, h: s.h }; x += s.w + SPACE }
    y += ROW
  }
  return { pos, height: y, width: W, alone, chains }
}

// Two real graphs side by side, each read from its conclusion down to what it relies on; colour pairs a step with the Lean that carries it.
export default function Blueprint({ steps, informal, decls, carried, lines, flags = [], judged = {}, onJudge, number, topLabel, bottomLabel, legend, panel, onStep, children }: {
  steps: { text: string }[]; informal: Edge[]; decls: LeanDecl[]; carried: string[][]; lines: Line[]
  flags?: Flag[]; judged?: Record<string, 'fine' | 'gap'>; onJudge?: (key: string, call: 'fine' | 'gap') => void
  number?: (i: number) => number; topLabel: string; bottomLabel: string; legend?: string; panel?: React.ReactNode; onStep?: (i: number) => void; children?: React.ReactNode
}) {
  const [helpers, setHelpers] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [cur, setCur] = useState(0)
  const [jump, setJump] = useState(0)
  // The canvas: z is the zoom, (x, y) the top-left of what is shown, in graph units. Pinch or ctrl+wheel zooms at the pointer, dragging pans.
  const [cam, setCam] = useState({ x: 0, y: 0, z: 1 })
  const [expanded, setExpanded] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragged = useRef(false)
  const n = steps.length
  const mapped = useMemo(() => new Set([...carried.flat(), ...lines.map(l => l.decl)]), [carried, lines])
  const g = useMemo(() => declGraph(mapped, decls, helpers), [mapped, decls, helpers])
  const helperCount = useMemo(() => decls.filter(d => !mapped.has(d.name) && !setupKinds.includes(d.kind)).length, [mapped, decls])
  const stepsOf = (name: string) => [...new Set([...lines.filter(l => l.decl === name).map(l => l.step), ...carried.flatMap((c, i) => c.includes(name) ? [i] : [])])].sort((a, b) => a - b)
  const declsOf = (i: number) => [...new Set([...lines.filter(l => l.step === i).map(l => l.decl), ...(carried[i] ?? [])])].filter(d => g.nodes.some(x => x.name === d))
  const kindAt = (name: string, step: number) => lines.find(l => l.decl === name && l.step === step)?.kind ?? 'draft'
  // A declaration carried by several steps shows the worst call made on any of them, so a wrong link is never hidden.
  const kindOf = (name: string) => { const ks = stepsOf(name).map(s => kindAt(name, s)); return ks.find(k => k === 'extra' || k === 'mismatch') ?? ks[0] ?? 'helper' }

  const textEdges = useMemo(() => reduce(n, informal), [n, informal])
  const short = (i: number) => g.nodes[i].short.length > 22 ? g.nodes[i].short.slice(0, 21) + '…' : g.nodes[i].short
  const tags = (i: number) => shownSteps(g.nodes[i].name).map(num).join('·')
  const pillWidth = (i: number) => Math.ceil(measure(short(i), 14) + (tags(i) ? 10 + measure(tags(i), 12, 600) : 0) + 28)
  const drawn = textEdges // the text graph is what the text says; differences are listed below
  const T = useMemo(() => layout(n, drawn, () => ({ w: 38, h: 38 }), TW, i => i, () => false), [n, drawn])
  // Numbers follow the reading order of the steps that are drawn: setup steps are left out, so the first drawn step is 1.
  const shown = (i: number) => !T.alone.includes(i)
  // A page that numbers its steps otherwise passes its own numbers, so both views agree.
  const num = number ?? stepNumbers(drawn)
  const shownSteps = (name: string) => stepsOf(name).filter(shown)
  const L = layout(g.nodes.length, g.edges, i => ({ w: pillWidth(i), h: 34 }), LW, i => Math.min(99, ...stepsOf(g.nodes[i].name)), i => ['extra', 'missed', 'right', 'mismatch'].includes(kindOf(g.nodes[i].name)))
  const height = Math.max(T.height, L.height) + 36
  const lx = T.width + GAP
  const idx = (name: string) => g.nodes.findIndex(d => d.name === name)

  const focus = hover ?? sel
  const rel = (key: string | null) => !key ? null : key.startsWith('f:') ? (() => { const f = flags.find(x => x.key === key.slice(2)); const st = f ? [f.edge.from, f.edge.to] : []; return { steps: new Set(st), decls: new Set(st.flatMap(declsOf)) } })() : key.startsWith('s')
    ? { steps: new Set([Number(key.slice(1))]), decls: new Set(declsOf(Number(key.slice(1)))) }
    : { steps: new Set(stepsOf(key.slice(2))), decls: new Set([key.slice(2)]) }
  const related = rel(focus)
  const decided = flags.filter(f => judged[f.key]).length

  const act = (key: string) => ({
    tabIndex: 0, role: 'button', 'aria-pressed': sel === key,
    onClick: (e: React.MouseEvent) => { e.stopPropagation(); setSel(s => s === key ? null : key) },
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(s => s === key ? null : key) } },
    onDoubleClick: (e: React.MouseEvent) => { e.stopPropagation(); setSel(key); setJump(j => j + 1) },
    onMouseEnter: () => setHover(key), onMouseLeave: () => setHover(null), onFocus: () => setHover(key), onBlur: () => setHover(null),
  })
  // Several arrows into one node would pile onto a single point: spread where they meet the node, in the order of where they come from.
  const spread = (edges: Edge[], pos: Node[]) => {
    const at = new Map<string, { out: number; inn: number }>()
    const put = (key: string, f: (v: { out: number; inn: number }) => void) => { const v = at.get(key) ?? { out: 0, inn: 0 }; f(v); at.set(key, v) }
    const offsets = (group: Edge[], node: Node, other: (e: Edge) => Node, set: (e: Edge, d: number) => void) => {
      const sorted = [...group].sort((x, y) => other(x).x - other(y).x), k = sorted.length, room = Math.max(0, Math.min(node.w / 2 - 14, 18 * (k - 1) / 2))
      sorted.forEach((e, j) => set(e, k === 1 ? 0 : -room + (2 * room * j) / (k - 1)))
    }
    edges.forEach(e => put(`${e.from}>${e.to}`, () => undefined))
    new Set(edges.map(e => e.from)).forEach(f => offsets(edges.filter(e => e.from === f), pos[f], e => pos[e.to], (e, d) => put(`${e.from}>${e.to}`, v => { v.out = d })))
    new Set(edges.map(e => e.to)).forEach(t => offsets(edges.filter(e => e.to === t), pos[t], e => pos[e.from], (e, d) => put(`${e.from}>${e.to}`, v => { v.inn = d })))
    return (e: Edge) => at.get(`${e.from}>${e.to}`) ?? { out: 0, inn: 0 }
  }
  // Arrows run from what is relied on to what relies on it, so the reading order is the arrow order.
  const flip = (es: Edge[]) => es.map(e => ({ from: e.to, to: e.from, note: e.note }))
  const textAt0 = useMemo(() => spread(flip(drawn), T.pos), [drawn, T]) // eslint-disable-line react-hooks/exhaustive-deps
  const textAt = (e: Edge) => textAt0({ from: e.to, to: e.from, note: '' })
  const leanAt0 = spread(flip(g.edges), L.pos)
  const leanAt = (e: Edge) => leanAt0({ from: e.to, to: e.from, note: '' })
  // A circle's edge falls away from its top and bottom points, so end the arrow on the circle itself, not above it.
  const drop = (r: number, dx: number) => r - Math.sqrt(Math.max(0, r * r - dx * dx))
  const curve = (a: Node, b: Node, off = { out: 0, inn: 0 }, circle = false, via: Node[] = [], lane?: number) => {
    const ra = a.w / 2, x1 = a.x + ra + off.out, x2 = b.x + b.w / 2 + off.inn
    if (b.y > a.y + a.h / 2) {
      const y1 = a.y + a.h - (circle ? drop(ra, off.out) : 0), y2 = b.y - 2 + (circle ? drop(b.w / 2, off.inn) : 0)
      // straight down through each placeholder, so the arrow passes between the nodes of the rows it crosses
      let d = `M${x1} ${y1}`, px = x1, py = y1
      for (const [qx, qy] of [...via.map(v => [v.x + v.w / 2, v.y + v.h / 2]), [x2, y2]]) { const m = (qy - py) / 2; d += ` C${px} ${py + m} ${qx} ${qy - m} ${qx} ${qy}`; px = qx; py = qy }
      return d
    }
    if (lane !== undefined) { // a long arrow against the reading order goes round the outside, in its own lane
      const y1 = a.y + (circle ? drop(ra, off.out) : 0), y2 = b.y + b.h + 2 - (circle ? drop(b.w / 2, off.inn) : 0)
      return `M${x1} ${y1} C${x1} ${y1 - 22} ${lane} ${y1 - 22} ${lane} ${y1 - 44} L${lane} ${y2 + 44} C${lane} ${y2 + 22} ${x2} ${y2 + 22} ${x2} ${y2}`
    }
    if (b.y + b.h < a.y) { // against the reading order (a dependency the text puts later): straight up, entering from below
      const y1 = a.y + (circle ? drop(ra, off.out) : 0), y2 = b.y + b.h + 2 - (circle ? drop(b.w / 2, off.inn) : 0), m = (y1 - y2) / 2
      return `M${x1} ${y1} C${x1} ${y1 - m} ${x2} ${y2 + m} ${x2} ${y2}`
    }
    const y = Math.min(a.y, b.y) - 10 // same row: arch over the top
    return `M${x1} ${a.y + (circle ? drop(ra, off.out) : 0)} C${x1} ${y} ${x2} ${y} ${x2} ${b.y - 2 + (circle ? drop(b.w / 2, off.inn) : 0)}`
  }
  const viaOf = (chains: Map<string, number[]>, pos: Node[], e: Edge, dx = 0) => (chains.get(`${e.from}>${e.to}`) ?? []).map(id => ({ ...pos[id], x: pos[id].x + dx }))
  // long arrows that run against the reading order (to a step placed further up) leave through the left margin
  const back = drawn.filter(e => T.pos[e.from].y + T.pos[e.from].h < T.pos[e.to].y - ROW * 0.9)
  const laneOf = (e: Edge) => { const k = back.indexOf(e); return k < 0 ? undefined : 8 + 8 * k }
  const near = (steps: Set<number>) => (e: Edge) => steps.has(e.from) || steps.has(e.to)
  const on = (a: boolean) => related && !a ? ' is-dim' : ''
  const openStep = sel?.startsWith('s') ? Number(sel.slice(1)) : null
  const panelRef = useRef<HTMLDivElement>(null)
  // Double-clicking a node brings its panel into view, since the panel sits below a graph that can be taller than the screen.
  useEffect(() => { if (jump) panelRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }) }, [jump])
  // Picking a node shows a difference that concerns it, unless the one on show already does.
  useEffect(() => {
    const r = rel(sel)
    if (!r) return
    const hit = (f: Flag) => r.steps.has(f.edge.from) || r.steps.has(f.edge.to)
    const first = flags.findIndex(hit)
    setCur(c => first < 0 || (flags[c] && hit(flags[c])) ? c : first)
  }, [sel])  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (openStep !== null) onStep?.(openStep) }, [openStep]) // eslint-disable-line react-hooks/exhaustive-deps
  const openDecl = sel?.startsWith('d:') ? sel.slice(2) : null
  const dec = openDecl ? decls.find(d => d.name === openDecl) : null

  const W = T.width + GAP + L.width
  // Graph units under a screen point, for the camera `c` (the svg letterboxes the view to keep its proportions).
  const under = (c: typeof cam, cx: number, cy: number) => {
    const r = svgRef.current!.getBoundingClientRect(), vw = W / c.z, vh = height / c.z, k = Math.min(r.width / vw, r.height / vh)
    return { x: c.x + (cx - r.left - (r.width - vw * k) / 2) / k, y: c.y + (cy - r.top - (r.height - vh * k) / 2) / k, k }
  }
  const zoomAt = (c: typeof cam, f: number, cx: number, cy: number) => {
    const z = Math.min(6, Math.max(0.4, c.z * f)), p = under(c, cx, cy), n = { ...c, z }, q = under(n, cx, cy)
    return { x: n.x + p.x - q.x, y: n.y + p.y - q.y, z }
  }
  const zoomBy = (f: number) => { const r = svgRef.current!.getBoundingClientRect(); setCam(c => zoomAt(c, f, r.left + r.width / 2, r.top + r.height / 2)) }
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && !expanded) return
      e.preventDefault()
      setCam(c => zoomAt(c, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX, e.clientY))
    }
    let from: { cx: number; cy: number; x: number; y: number; k: number } | null = null
    const down = (e: PointerEvent) => { if (e.button === 0) from = { cx: e.clientX, cy: e.clientY, x: cam.x, y: cam.y, k: under(cam, 0, 0).k } }
    const move = (e: PointerEvent) => {
      if (!from) return
      const dx = e.clientX - from.cx, dy = e.clientY - from.cy
      if (!dragged.current && Math.hypot(dx, dy) < 4) return
      dragged.current = true
      setCam(c => ({ ...c, x: from!.x - dx / from!.k, y: from!.y - dy / from!.k }))
    }
    const up = () => { from = null; setTimeout(() => { dragged.current = false }) }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!expanded) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setExpanded(false); setCam({ x: 0, y: 0, z: 1 }) } }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [expanded])

  const detail = (
    <div className="bp-detail" ref={panelRef} aria-live="polite" hidden={openStep === null && !dec}>
      {(() => {
        const maps = (items: { key: string; text: string; to: string }[], none: string) => <p className="bp-maps">Maps to: {items.length ? items.map((x, k) => <span key={x.key}>{k > 0 && ', '}<button type="button" className="bp-link" onClick={() => setSel(x.to)}>{x.text}</button></span>) : none}</p>
        if (openStep !== null) {
          // The same view as the Proof route when the page supplies it; otherwise the step text alone.
          if (panel) return panel
          return <><div className="bp-steptext"><MathText text={steps[openStep].text} /></div>
            {maps(declsOf(openStep).map(d => ({ key: d, text: decls.find(x => x.name === d)?.short ?? d, to: `d:${d}` })), 'nothing in Lean.')}</>
        }
        if (dec) {
          return <><div className="bp-decl">
            <h4>{dec.short} <span className="bp-kind">{dec.kind}</span></h4>
            {dec.doc && <p className="bp-declnote">{dec.doc}</p>}
            <pre className="rr-sig"><LeanCode code={dec.signature} mathlib={dec.mathlib} /></pre></div>
            {maps(shownSteps(dec.name).map(i => ({ key: String(i), text: `step ${num(i)}`, to: `s${i}` })), 'no step.')}</>
        }
        return null
      })()}
    </div>
  )

  return <div className="blueprint">
    {legend && <p className="bp-extra">{legend}</p>}
    <div className={`bp-scroll${expanded ? ' is-expanded' : ''}`} onKeyDown={e => { if (e.key === 'Escape') setSel(null) }}
      onClickCapture={e => { if (dragged.current) { e.stopPropagation(); dragged.current = false } }}>
      <div className="bp-zoom" role="toolbar" aria-label="Graph view">
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.4)}><Minus size={14} aria-hidden="true" /></button>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.4)}><Plus size={14} aria-hidden="true" /></button>
        <button type="button" aria-label="Fit the graphs" title="Fit" onClick={() => setCam({ x: 0, y: 0, z: 1 })}><Scan size={14} aria-hidden="true" /></button>
        <button type="button" aria-label={expanded ? 'Shrink the graphs' : 'Enlarge the graphs'} title={expanded ? 'Shrink (Esc)' : 'Enlarge'} aria-pressed={expanded} onClick={() => { setExpanded(v => !v); setCam({ x: 0, y: 0, z: 1 }) }}>{expanded ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}</button>
      </div>
      <svg ref={svgRef} className="bp-graphs" viewBox={`${cam.x} ${cam.y} ${W / cam.z} ${height / cam.z}`} width="100%" style={{ minWidth: expanded ? undefined : 760 }} role="group" aria-label="Dependency graphs of the text and of the Lean" onClick={() => setSel(null)}>
        <defs>{[['a', 'var(--ink-2)'], ['f', 'var(--ink)']].map(([k, c]) => <marker key={k} id={`bp-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 1 L9 5 L0 9z" fill={c} /></marker>)}</defs>
        <text x={0} y={14} className="bp-title">{topLabel}</text><text x={lx} y={14} className="bp-title">{bottomLabel}</text>
        <g transform="translate(0 28)">
        {/* edges: a node relies on what its arrow points at */}
        {drawn.map(e => { const hot = related && near(related.steps)(e)
          return <path key={`t${e.from}>${e.to}`} d={curve(T.pos[e.to], T.pos[e.from], textAt(e), true, viaOf(T.chains, T.pos, e), laneOf(e))} className={`bp-arc${hot ? ' is-hot' : ''}${related && !hot ? ' is-dim' : ''}`} markerEnd={`url(#bp-${hot ? 'f' : 'a'})`} /> })}
        {g.edges.map(e => { const a = g.nodes[e.from].name, b = g.nodes[e.to].name, hot = related && (related.decls.has(a) || related.decls.has(b))
          return <path key={`l${e.from}>${e.to}`} d={curve({ ...L.pos[e.to], x: L.pos[e.to].x + lx }, { ...L.pos[e.from], x: L.pos[e.from].x + lx }, leanAt(e), false, viaOf(L.chains, L.pos, e, lx))} className={`bp-arc${hot ? ' is-hot' : ''}${related && !hot ? ' is-dim' : ''}`} markerEnd={`url(#bp-${hot ? 'f' : 'a'})`} /> })}
        {/* the mapping: drawn only for what you point at */}
        {related && [...related.steps].flatMap(s => [...related.decls].filter(d => stepsOf(d).includes(s) || declsOf(s).includes(d)).map(d => ({ s, d, a: T.pos[s], b: L.pos[idx(d)] }))).filter(m => m.a && m.b).map(m => {
          const x1 = m.a.x + m.a.w + 4, y1 = m.a.y + m.a.h / 2, x2 = m.b.x + lx, y2 = m.b.y + m.b.h / 2, c = (x2 - x1) / 2
          return <path key={`m${m.s}${m.d}`} d={`M${x1} ${y1} C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`} className="bp-map" style={{ stroke: `hsl(${hue(m.s, n)} 60% 38%)` }} /> })}
        {/* text graph */}
        {T.pos.slice(0, n).map((p, i) => <g key={`s${i}`} className={`bp-node${on(Boolean(related?.steps.has(i)))}${sel === `s${i}` ? ' is-sel' : ''}`} {...act(`s${i}`)} aria-label={`Step ${num(i)}`}>
          <title>{plain(steps[i].text, 160)}</title>
          <circle cx={p.x + 19} cy={p.y + 19} r={19} className="bp-shape" style={{ stroke: `hsl(${hue(i, n)} 60% 38%)`, fill: `hsl(${hue(i, n)} 70% 94%)` }} />
          <text x={p.x + 19} y={p.y + 25} textAnchor="middle" className="bp-numtext">{num(i)}</text></g>)}
        {/* Lean graph */}
        {L.pos.slice(0, g.nodes.length).map((p, i) => { const d = g.nodes[i], at = stepsOf(d.name), first = at[0], kind = kindOf(d.name)
          return <g key={`d${d.name}`} className={`bp-node is-${kind}${on(Boolean(related?.decls.has(d.name)))}${sel === `d:${d.name}` ? ' is-sel' : ''}`} {...act(`d:${d.name}`)} aria-label={`${d.kind} ${d.name}${shownSteps(d.name).length ? `, step ${shownSteps(d.name).map(num).join(' and ')}` : ''}`}>
            <title>{d.name}</title>
            <rect x={p.x + lx} y={p.y} width={p.w} height={p.h} rx={17} className="bp-shape" style={first === undefined ? undefined : { stroke: `hsl(${hue(first, n)} 60% 38%)`, fill: `hsl(${hue(first, n)} 70% 94%)` }} />
            <text x={p.x + lx + 13} y={p.y + 22} className="bp-pilltext">{short(i)}<tspan className="bp-steps" dx="10">{shownSteps(d.name).map(num).join('·')}</tspan></text></g> })}
        </g>
      </svg>
      {expanded && detail}
    </div>
    {flags.length > 0 && (() => {
      const k = Math.min(cur, flags.length - 1), f = flags[k]
      const go = (d: number) => setCur((k + d + flags.length) % flags.length)
      // A new call moves on to the next difference; taking a call back stays put.
      const judge = (f: Flag, call: 'fine' | 'gap') => { onJudge?.(f.key, call); if (judged[f.key] !== call) go(1) }
      return <details className="bp-flags" open aria-label="Differences between the two graphs">
        <summary><ChevronDown size={16} aria-hidden="true" />Differences ({decided} of {flags.length} judged)</summary>
        <div className="bp-carousel">
          <button type="button" className="bp-nav" aria-label="Previous difference" disabled={flags.length < 2} onClick={() => go(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
          <div key={f.key} tabIndex={-1} className={`bp-card${judged[f.key] ? ` is-${judged[f.key]}` : ''}`}
            onMouseEnter={() => setHover(`f:${f.key}`)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(`f:${f.key}`)} onBlur={() => setHover(null)}>
            <div className="bp-cardbody">
              <p className="bp-cardhead"><strong>Step {num(f.edge.from)} relies on step {num(f.edge.to)}</strong><span className="bp-kind">{f.side === 'text' ? 'In the text only' : 'In Lean only'}</span></p>
              <p className="bp-cardtext">{f.side === 'text' ? `${f.edge.note ? `The text says “${f.edge.note}”` : `You marked step ${num(f.edge.from)} as relying on step ${num(f.edge.to)}`}, but the Lean for step ${num(f.edge.from)} does not use the Lean for step ${num(f.edge.to)}.` : `In Lean, step ${num(f.edge.from)} uses step ${num(f.edge.to)} (${f.edge.note})${f.edge.to > f.edge.from ? ', which comes later' : ''}, but ${number ? 'you did not mark it in the text' : 'the text does not say so'}.`}</p>
            </div>
            <span className="bp-calls" role="group" aria-label={`Your call on difference ${k + 1}`}>
              <button type="button" aria-pressed={judged[f.key] === 'fine'} title="Not a problem: the Lean is organised differently" onClick={() => judge(f, 'fine')}>Fine</button>
              <button type="button" aria-pressed={judged[f.key] === 'gap'} title="A gap: the formalization misses or hides this dependency" onClick={() => judge(f, 'gap')}>A gap</button>
            </span></div>
          <button type="button" className="bp-nav" aria-label="Next difference" disabled={flags.length < 2} onClick={() => go(1)}><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        <p className="bp-count" aria-live="polite">{k + 1} of {flags.length}</p>
      </details>
    })()}
    {!expanded && detail}
    {helperCount > 0 && <label className="bp-helpers"><input type="checkbox" checked={helpers} onChange={e => setHelpers(e.target.checked)} /> Show the {helperCount} helper declarations no step claims</label>}
    {children}
  </div>
}
