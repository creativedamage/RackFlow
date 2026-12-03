// LED wall drawings – one renderer for the on-screen editor and printed
// sheets. Data view: each processor output's run in its own colour, panel
// order numbers, arrows along the path, and a home-run line from the wall edge
// to the first panel, tagged with the processor port (1A-3). Power view: the
// same for circuits (MW-C1 · L2). Processors view: which processor drives
// which panels on a split wall. Plus the LED drawing set: system, structure /
// curve schedule, cable schedule, BOM, pixel maps and processor input maps.

import { fmtFtIn, fmtWt } from '../units'
import { cellKey, chains, wallStats, type Cell, type Corner, type LedWall } from '../led'
import {
  compRects, feeds, isCurved, ledReport, ledSettings, PROC_COLORS, planPoints, radiusForAngle, resolvedStart, sectionPoints, usesDistros, distroName, wallCode,
} from '../ledplan'
import { newSheet, sheetSize, type SheetOptions } from './sheet'
import { Svg, textWidth } from './svg'
import type { EquipmentId, Project } from '../model'
import { traceToSwitch } from '../network'

export type LedView = 'data' | 'power' | 'processors'

const DATA_COLORS = ['#1971c2', '#e8590c', '#2f9e44', '#9c36b5', '#c2255c', '#0c8599', '#f08c00', '#5f3dc4', '#d6336c', '#087f5b', '#e67700', '#364fc7']
const POWER_COLORS = ['#c92a2a', '#e67700', '#5c940d', '#1864ab', '#862e9c', '#a61e4d', '#0b7285', '#d9480f', '#2b8a3e', '#364fc7']
export const chainColor = (view: LedView, i: number) => (view === 'power' ? POWER_COLORS : DATA_COLORS)[(i - 1) % (view === 'power' ? POWER_COLORS.length : DATA_COLORS.length)]

const edgeOf = (c: Corner) => ({ bottom: c.startsWith('bottom'), right: c.endsWith('Right') })

export interface LedMapOpts {
  mono?: boolean; showRemoved?: boolean; interactive?: boolean
  /** Where each chain's cable comes from (chain number → "PROC-01 · Output 3"), from the wiring diagram. */
  sources?: Map<number, string>
  /** The project: processor port names (1A-3), circuit labels (MW-C1) and phases. */
  project?: Project
  /** Seen from behind (as the crew wires it): columns mirrored. */
  rear?: boolean
  /** Highlight this run (1-based) – custom-run editing. */
  selectedRun?: number
  /** Hide run lines. */
  noRuns?: boolean
}

export function procColor(p: Project | undefined, id?: string): string {
  const i = (p?.ledProcessors ?? []).findIndex((x) => x.id === id)
  return i < 0 ? '#adb5bd' : p!.ledProcessors![i].color ?? PROC_COLORS[i % PROC_COLORS.length]
}

/** Run tags for a wall: "1A-3" for data on a processor, "MW-C1 · L2" for power. */
export function runTags(p: Project | undefined, w: LedWall, view: LedView): Map<number, string> {
  const out = new Map<number, string>()
  const wr = p && p.ledWalls?.some((x) => x.id === w.id) ? ledReport(p).walls.get(w.id) : undefined
  if (view === 'data') (wr?.dataRuns ?? []).forEach((r, i) => { if (r.processorId) out.set(i + 1, r.label) })
  else if (view === 'power') (wr?.powerRuns ?? []).forEach((r, i) => out.set(i + 1, r.phase ? `${r.label} · ${r.phase}` : r.label))
  return out
}

/**
 * What feeds each data port / power circuit of a wall: follows the cable on the
 * wall's "Data N" / "Power N" input on the wiring diagram (through patch panels
 * and wall plates) to the processor output or distro outlet it comes from.
 */
export function wallSources(p: Project, w: LedWall, view: LedView): Map<number, string> {
  const out = new Map<number, string>()
  if (view === 'processors' || !w.equipmentId || !p.equipment.some((e) => e.id === w.equipmentId)) return out
  const st = wallStats(w, p)
  const n = view === 'data' ? st.dataPorts : st.circuits
  for (let i = 1; i <= n; i++) {
    const link = traceToSwitch(p, { equipment: w.equipmentId as EquipmentId, port: `${view === 'data' ? 'data' : 'power'}.${i}` })
    if (link) out.set(i, `${link.eq.tag} · ${link.port.label.replace(/\s*\(rear\)$/i, '')}${link.via.length ? ` (via ${link.via.join(', ')})` : ''}`)
  }
  return out
}

/**
 * Draws the wall into `svg` with its top-left at (x, y), scaled so one
 * millimetre of wall = `scale` drawing units.
 */
export function drawLedMap(svg: Svg, w: LedWall, view: LedView, x: number, y: number, scale: number, o: LedMapOpts = {}) {
  const cw = w.panel.widthMM * scale, ch = w.panel.heightMM * scale
  const removed = new Set(w.removed)
  const p = o.project
  const runsView = view === 'power' ? 'power' : 'data'
  const cs = o.noRuns || view === 'processors' ? [] : chains(w, runsView, p)
  const tags = runTags(p, w, view)
  const fs = feeds(w)
  const multi = fs.length > 1
  const feedOf = new Map<string, number>()
  fs.forEach((f) => f.cells.forEach((k) => feedOf.set(k, f.index)))
  const where = new Map<string, { chain: number; n: number }>()
  for (const c of cs) c.cells.forEach((cell, i) => where.set(cellKey(cell), { chain: c.index, n: i + 1 }))
  // Seen from the rear, columns run right → left.
  const colX = (c: number) => x + (o.rear ? w.cols - 1 - c : c) * cw
  const center = (cell: Cell) => ({ x: colX(cell.c) + cw / 2, y: y + (cell.r + 0.5) * ch })
  const font = Math.max(2.2, Math.min(cw, ch) * 0.18)
  const sel = o.selectedRun
  const cursor = o.interactive ? ' style="cursor:pointer"' : ''
  // Panels
  for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
    const k = `${c},${r}`
    const px = colX(c), py = y + r * ch
    if (removed.has(k)) {
      if (o.showRemoved) svg.raw(`<rect data-cell="${k}" x="${px}" y="${py}" width="${cw}" height="${ch}" fill="none" stroke="#999" stroke-width="${Math.max(0.15, scale * 2)}" stroke-dasharray="${cw / 10} ${cw / 10}"${cursor}/>`)
      continue
    }
    const at = where.get(k)
    let fill: string
    if (view === 'processors') fill = o.mono ? '#fff' : `${procColor(p, fs[feedOf.get(k) ?? 0]?.processorId)}66`
    else if (o.mono) fill = '#fff'
    else if (at) fill = `${chainColor(view, at.chain)}${sel && sel !== at.chain ? '0c' : '22'}`
    else fill = o.noRuns ? '#f1f3f5' : '#ff000018'
    svg.raw(`<rect data-cell="${k}" x="${px}" y="${py}" width="${cw}" height="${ch}" fill="${fill}" stroke="#222" stroke-width="${Math.max(0.2, scale * 3)}"${cursor}/>`)
    if (at) {
      const color = chainColor(view, at.chain)
      // Label in the panel's top-left corner, clear of the chain line through the centre.
      svg.text(px + font * 0.35, py + font * 0.75, `${view === 'data' ? 'P' : 'C'}${at.chain}.${at.n}`, { size: font * 0.8, fill: o.mono ? '#000' : color, weight: 'bold' })
    } else if (view === 'processors' || o.noRuns) {
      // Column, row counted from the bottom-left (as the crew counts them).
      svg.text(px + font * 0.35, py + font * 0.75, `${c + 1}·${w.rows - r}`, { size: font * 0.7, fill: '#666' })
    }
  }
  // Section outlines (split walls): a heavy line where one processor's panels meet another's.
  if (multi) {
    const lw = Math.max(0.6, Math.min(cw, ch) * 0.06)
    for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
      const f = feedOf.get(`${c},${r}`) ?? 0
      if (c + 1 < w.cols && (feedOf.get(`${c + 1},${r}`) ?? 0) !== f) { const ex = o.rear ? colX(c) : colX(c) + cw; svg.line(ex, y + r * ch, ex, y + (r + 1) * ch, { lw, stroke: '#000' }) }
      if (r + 1 < w.rows && (feedOf.get(`${c},${r + 1}`) ?? 0) !== f) svg.line(colX(c), y + (r + 1) * ch, colX(c) + cw, y + (r + 1) * ch, { lw, stroke: '#000' })
    }
    if (view === 'processors') for (const f of fs) {
      const pr = p?.ledProcessors?.find((q) => q.id === f.processorId)
      const xs = [colX(f.c0), colX(f.c1 - 1)]
      const mx = (Math.min(...xs) + Math.max(...xs) + cw) / 2, my = y + ((f.r0 + f.r1) / 2) * ch
      svg.text(mx, my, `${f.tag} · ${pr?.name ?? 'no processor'}`.toUpperCase(), { size: font * 1.3, anchor: 'middle', weight: 'bold', maxWidth: (f.c1 - f.c0) * cw * 0.95 })
    }
  } else if (view === 'processors') {
    const pr = p?.ledProcessors?.find((q) => q.id === w.processorId)
    svg.text(x + (w.cols * cw) / 2, y + (w.rows * ch) / 2, (pr?.name ?? 'No processor').toUpperCase(), { size: font * 1.6, anchor: 'middle', weight: 'bold', maxWidth: w.cols * cw * 0.9 })
  }
  // Runs: path through panel centres with arrows; home run from the edge to the first panel.
  for (const c of cs) {
    if (!c.cells.length) continue
    const dim = sel && sel !== c.index
    const color = o.mono ? '#000' : dim ? '#c8c8c8' : chainColor(view, c.index)
    const pts = c.cells.map(center)
    const lw = Math.max(0.35, Math.min(cw, ch) * (sel === c.index ? 0.06 : 0.035))
    if (pts.length > 1) svg.polyline(pts, { lw, stroke: color })
    for (let i = 1; i < pts.length; i++) arrow(svg, pts[i - 1], pts[i], lw * 4, color)
    const first = c.cells[0], p0 = center(first)
    const s = runsView === 'data' ? w.data : w.power
    // Cable drops in at the wall edge nearest the chain's first panel (the start corner's edge on a tie).
    const fromBottom = w.rows - 1 - first.r, fromTop = first.r
    const e = { bottom: fromBottom === fromTop ? edgeOf(resolvedStart(w, s.start)).bottom : fromBottom < fromTop }
    const edgeY = e.bottom ? y + w.rows * ch : y
    const hy = edgeY + (e.bottom ? 1 : -1) * Math.max(ch * 0.55, 6)
    svg.line(p0.x, p0.y, p0.x, hy, { lw: lw * 1.3, stroke: color, dash: `${lw * 4} ${lw * 2}` })
    const tag = tags.get(c.index) ?? `${view === 'data' ? 'PORT' : 'CIRCUIT'} ${c.index}`
    const tw = textWidth(tag, font * 0.85) + font
    svg.rect(p0.x - tw / 2, hy + (e.bottom ? 0 : -font * 1.6), tw, font * 1.6, { fill: color, stroke: color, lw: 0.1, rx: font * 0.3 })
    svg.text(p0.x, hy + (e.bottom ? font * 0.8 : -font * 0.8), tag, { size: font * 0.85, anchor: 'middle', fill: '#fff', weight: 'bold' })
    // Where the cable comes from: device, then its output – stacked beyond the tag, as wide as the gap to the next chain allows.
    const src = o.sources?.get(c.index)
    if (src) {
      const [dev, ...rest] = src.replace(/ \(via .*\)$/, '').split(' · ')
      const gap = Math.min(...cs.filter((x) => x !== c && x.cells.length).map((x) => Math.abs(center(x.cells[0]).x - p0.x)).filter((d) => d > 0), cw * 6)
      const maxW = Math.max(gap * 0.94, cw * 0.9)
      const fs2 = font * 0.72, dir = e.bottom ? 1 : -1
      const y1 = hy + dir * (font * 1.6 + fs2 * 1.0), y2 = y1 + dir * fs2 * 1.15
      const lines = e.bottom ? [dev, rest.join(' · ')] : [rest.join(' · '), dev]
      svg.text(p0.x, y1, lines[0].toUpperCase(), { size: fs2, anchor: 'middle', fill: color, weight: 'bold', maxWidth: maxW })
      if (lines[1]) svg.text(p0.x, y2, lines[1].toUpperCase(), { size: fs2, anchor: 'middle', fill: color, maxWidth: maxW })
    }
  }
}

function arrow(svg: Svg, a: { x: number; y: number }, b: { x: number; y: number }, size: number, color: string) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
  const ang = Math.atan2(b.y - a.y, b.x - a.x)
  const p1 = { x: mx + size * Math.cos(ang), y: my + size * Math.sin(ang) }
  const p2 = { x: mx + size * Math.cos(ang + 2.5), y: my + size * Math.sin(ang + 2.5) }
  const p3 = { x: mx + size * Math.cos(ang - 2.5), y: my + size * Math.sin(ang - 2.5) }
  svg.path(`M ${p1.x} ${p1.y} L ${p2.x} ${p2.y} L ${p3.x} ${p3.y} Z`, { fill: color, stroke: color, lw: 0.1 })
}

const fit100 = (s: string) => s.replace(/width="[^"]*mm" height="[^"]*mm"/, `width="100%" height="100%" preserveAspectRatio="xMidYMid meet"`).replace('<rect width="100%" height="100%" fill="#fff"/>', '')

/** Stand-alone SVG of one view (for the editor canvas): wall + margins for home runs. */
export function ledMapSVG(w: LedWall, view: LedView, opts: LedMapOpts = {}): string {
  const W = w.cols * w.panel.widthMM, H = w.rows * w.panel.heightMM
  const m = Math.max(W, H) * 0.12 + 300
  const svg = new Svg(W + m * 2, H + m * 2)
  drawLedMap(svg, w, view, m, m, 1, opts)
  return fit100(svg.toString())
}

/** Top-down plan and side section of a (curved) wall, with hinge angles – for the Structure layer. */
export function drawStructure(svg: Svg, w: LedWall, x: number, y: number, width: number, height: number, font = 3) {
  // Plan turned so the chord is level: a concave wall bows away from the audience, its ends come toward it.
  const raw = planPoints(w), last = raw[raw.length - 1]
  const rot = -Math.atan2(last.z, last.x)
  const plan = raw.map((q) => ({ x: q.x * Math.cos(rot) - q.z * Math.sin(rot), z: q.x * Math.sin(rot) + q.z * Math.cos(rot) }))
  const sec = sectionPoints(w)
  const half = width * 0.62
  // Plan (z toward the audience = down the page)
  const px = plan.map((q) => q.x), pz = plan.map((q) => q.z)
  const pw = Math.max(0.5, Math.max(...px) - Math.min(...px)), pd = Math.max(0.5, Math.max(...pz) - Math.min(...pz))
  const s1 = Math.min((half - 12) / pw, (height - 24) / Math.max(pd, pw * 0.25))
  const ox = x + 6 - Math.min(...px) * s1, oy = y + 14 - Math.min(...pz) * s1
  svg.text(x, y + 4, 'PLAN (TOP DOWN, AUDIENCE BELOW)', { size: font, weight: 'bold' })
  svg.polyline(plan.map((q) => ({ x: ox + q.x * s1, y: oy + q.z * s1 })), { lw: 0.8, stroke: w.color ?? '#1971c2' })
  plan.forEach((q, i) => {
    svg.circle(ox + q.x * s1, oy + q.z * s1, 0.6, { fill: '#000' })
    const a = w.colAngles?.[i - 1]
    if (i > 0 && i < plan.length - 1 && a) svg.text(ox + q.x * s1, oy + q.z * s1 - 2.4, `${a > 0 ? '+' : ''}${a}°`, { size: font * 0.7, anchor: 'middle', fill: '#c92a2a' })
  })
  // Section (left edge)
  const sx0 = x + half + 6
  const sz = sec.map((q) => q.z), sy = sec.map((q) => q.y)
  const sh = Math.max(0.5, Math.max(...sy) - Math.min(...sy)), sd = Math.max(0.3, Math.max(...sz) - Math.min(...sz))
  const s2 = Math.min((width - half - 16) / Math.max(sd, sh * 0.3), (height - 24) / sh)
  const bx = sx0 + 4 - Math.min(...sz) * s2, by = y + 14 + sh * s2
  svg.text(sx0, y + 4, 'SECTION (SIDE)', { size: font, weight: 'bold' })
  svg.polyline(sec.map((q) => ({ x: bx + q.z * s2, y: by - q.y * s2 })), { lw: 0.8, stroke: w.color ?? '#1971c2' })
  sec.forEach((q, i) => {
    svg.circle(bx + q.z * s2, by - q.y * s2, 0.6, { fill: '#000' })
    const a = w.rowAngles?.[i - 1]
    if (i > 0 && i < sec.length - 1 && a) svg.text(bx + q.z * s2 + 2.5, by - q.y * s2, `${a > 0 ? '+' : ''}${a}°`, { size: font * 0.7, fill: '#c92a2a' })
  })
}

export function structureSVG(w: LedWall): string {
  const svg = new Svg(260, 120)
  drawStructure(svg, w, 4, 4, 252, 112, 4)
  return fit100(svg.toString())
}

// MARK: Printed set

export type LedExtra = 'system' | 'processors' | 'structure' | 'cables' | 'bom' | 'pixel'
export const LED_EXTRAS: { value: LedExtra; label: string; sheet: string }[] = [
  { value: 'system', label: 'System overview', sheet: '001' },
  { value: 'processors', label: 'Processor input maps', sheet: '1xx' },
  { value: 'structure', label: 'Structure & curve schedule', sheet: '3xx' },
  { value: 'cables', label: 'Cable schedule', sheet: '4xx' },
  { value: 'bom', label: 'Bill of materials', sheet: '501' },
  { value: 'pixel', label: 'Pixel maps', sheet: '6xx' },
]

export interface LedPrintOptions extends SheetOptions {
  walls?: string[]
  views: LedView[]
  /** Maps drawn from the rear (as wired). */
  rear?: boolean
  extras?: LedExtra[]
}
export const defaultLedPrint = (): LedPrintOptions => ({ sheet: 'ansiB', titleBlock: true, title: 'LED WALL MAP', views: ['data', 'power'] })

interface Job { name: string; subtitle: string; draw: (svg: Svg, area: { x: number; y: number; w: number; h: number }) => void }

const VIEW_NAME: Record<LedView, string> = { data: 'DATA', power: 'POWER', processors: 'PROCESSORS' }

/** Simple ruled table; returns the height used. */
function table(svg: Svg, x: number, y: number, w: number, cols: { t: string; w: number; a?: 'end' }[], rows: string[][], size = 2.4, colors?: (string | undefined)[]) {
  const rh = size * 1.9
  const tot = cols.reduce((a, c) => a + c.w, 0)
  const xs: number[] = []
  let cx = x
  for (const c of cols) { xs.push(cx); cx += (c.w / tot) * w }
  svg.rect(x, y, w, rh, { fill: '#e9ecef', lw: 0.25 })
  cols.forEach((c, i) => svg.text(c.a === 'end' ? xs[i] + (c.w / tot) * w - 1.2 : xs[i] + 1.2, y + rh / 2, c.t, { size: size * 0.9, weight: 'bold', anchor: c.a ?? 'start', maxWidth: (c.w / tot) * w - 2.4 }))
  rows.forEach((r, j) => {
    const ry = y + rh * (j + 1)
    svg.line(x, ry + rh, x + w, ry + rh, { lw: 0.15, stroke: '#adb5bd' })
    r.forEach((v, i) => svg.text(cols[i].a === 'end' ? xs[i] + (cols[i].w / tot) * w - 1.2 : xs[i] + 1.2, ry + rh / 2, v, { size, anchor: cols[i].a ?? 'start', maxWidth: (cols[i].w / tot) * w - 2.4, fill: i === 0 ? colors?.[j] ?? '#000' : '#000', weight: i === 0 && colors?.[j] ? 'bold' : 'normal' }))
  })
  svg.rect(x, y, w, rh * (rows.length + 1), { lw: 0.3 })
  return rh * (rows.length + 1)
}

/** Splits table rows across sheets. */
function paged(rows: string[][], per: number): string[][][] {
  const out: string[][][] = []
  for (let i = 0; i < Math.max(1, rows.length); i += per) out.push(rows.slice(i, i + per))
  return out
}

function mapJob(p: Project, w: LedWall, v: LedView, rear: boolean): Job {
  return {
    name: `${w.name} – ${v === 'data' ? 'Data' : v === 'power' ? 'Power' : 'Processors'}${rear ? ' (rear)' : ''}`,
    subtitle: `${w.name.toUpperCase()} – ${VIEW_NAME[v]}`,
    draw: (svg, area) => {
      const st = wallStats(w, p)
      const rep = ledReport(p)
      const wr = rep.walls.get(w.id)
      const colW = Math.min(80, area.w * 0.22)
      const procs = [...new Set((wr?.feeds ?? []).map((f) => p.ledProcessors?.find((q) => q.id === f.processorId)?.name).filter(Boolean))].join(', ')
      const rows: [string, string][] = [
        ['PANEL', `${w.panel.manufacturer} ${w.panel.model}`], ['PITCH', `${w.panel.pitchMM} mm`],
        ['GRID', `${w.cols} × ${w.rows} (${st.panels} panels)`], ['RESOLUTION', `${st.pxW} × ${st.pxH} px`],
        ['SIZE', `${fmtFtIn(st.widthM)} × ${fmtFtIn(st.heightM)}`], ['ASPECT', st.aspect],
        ['WEIGHT', fmtWt(st.weightKG, 0)], ['POWER', `${(st.maxWatts / 1000).toFixed(1)} kW max · ${st.maxAmps.toFixed(1)} A @ ${w.power.voltage} V`],
        ['DATA PORTS', `${st.dataPorts} (≤ ${st.dataLimit} panels each)`], ['CIRCUITS', `${st.circuits} × ${w.power.circuitAmps} A (≤ ${st.powerLimit} panels each)`],
        ...(procs ? [['PROCESSOR', procs] as [string, string]] : []),
      ]
      const sx = area.x + area.w - colW
      svg.rect(sx, area.y, colW, rows.length * 9 + 8, { lw: 0.35 })
      svg.text(sx + 3, area.y + 4, `${VIEW_NAME[v]} MAP`, { size: 3.2, weight: 'bold' })
      rows.forEach(([k, val], j) => {
        svg.text(sx + 3, area.y + 10 + j * 9, k, { size: 2.2, fill: '#555' })
        svg.text(sx + 3, area.y + 14 + j * 9, val.toUpperCase(), { size: 2.8, maxWidth: colW - 6 })
      })
      const W = w.cols * w.panel.widthMM, H = w.rows * w.panel.heightMM
      const titleH = 10
      const fit = (k: number) => Math.max(w.panel.heightMM * k * 0.55, 6) + Math.max(2.2, Math.min(w.panel.widthMM, w.panel.heightMM) * k * 0.18) * 3.6 + 2
      const roomW = area.w - colW - 12
      let scale = Math.min(roomW / W, (area.h - titleH) / H)
      for (let i = 0; i < 4; i++) scale = Math.min(roomW / W, (area.h - titleH - 2 * fit(scale)) / H)
      const pad = fit(scale)
      const ox = area.x + (roomW - W * scale) / 2, oy = area.y + titleH + pad + (area.h - titleH - 2 * pad - H * scale) / 2
      const flow = v === 'data' ? 'DATA FLOW' : v === 'power' ? 'POWER FLOW' : 'PROCESSOR SECTIONS'
      svg.text(area.x + roomW / 2, area.y + 5, `${w.name.toUpperCase()} – ${flow} (VIEWED FROM ${rear ? 'REAR' : 'FRONT'})`, { size: 4, anchor: 'middle', weight: 'bold' })
      const sources = wallSources(p, w, v)
      drawLedMap(svg, w, v, ox, oy, scale, { mono: false, sources, project: p, rear })
      if (v === 'processors') return
      // Where each run is fed from (wiring diagram), under the stats.
      const total = v === 'data' ? st.dataPorts : st.circuits
      const tags = runTags(p, w, v)
      let ty = area.y + rows.length * 9 + 16
      svg.text(sx, ty, v === 'data' ? 'PROCESSOR OUTPUTS' : 'CIRCUIT SOURCES', { size: 3, weight: 'bold' }); ty += 5
      if (!sources.size && !tags.size) return
      for (let k = 1; k <= total; k++) {
        if (ty > area.y + area.h - 3) break
        const src = sources.get(k)
        const tag = tags.get(k) ?? `${v === 'data' ? 'PORT' : 'CIRCUIT'} ${k}`
        svg.text(sx, ty, tag, { size: 2.3, weight: 'bold', fill: chainColor(v, k), maxWidth: 16 })
        svg.text(sx + 17, ty, src ? src.toUpperCase() : tags.size ? '' : '— NOT WIRED', { size: 2.3, maxWidth: colW - 17, fill: src ? '#000' : '#c92a2a' }); ty += 4
      }
    },
  }
}

function systemJob(p: Project): Job {
  return {
    name: 'System overview', subtitle: 'SYSTEM OVERVIEW',
    draw: (svg, area) => {
      const rep = ledReport(p)
      const servers = p.ledServers ?? [], procs = p.ledProcessors ?? [], walls = p.ledWalls ?? []
      const colW = area.w / 3, bh = 16, gap = 6
      const place = (n: number, i: number) => area.y + 14 + i * (bh + gap) + Math.max(0, (area.h - 14 - n * (bh + gap)) / 2)
      const headers = ['MEDIA SERVERS', 'LED PROCESSORS', 'LED WALLS']
      headers.forEach((h, i) => svg.text(area.x + colW * i + colW / 2, area.y + 5, h, { size: 3.5, weight: 'bold', anchor: 'middle' }))
      const box = (cx: number, cy: number, title: string, sub: string, color = '#000') => {
        svg.rect(cx, cy, colW * 0.7, bh, { lw: 0.5, stroke: color, rx: 1.5 })
        svg.text(cx + colW * 0.35, cy + 5.5, title.toUpperCase(), { size: 3, weight: 'bold', anchor: 'middle', maxWidth: colW * 0.66, fill: color })
        svg.text(cx + colW * 0.35, cy + 11, sub.toUpperCase(), { size: 2.2, anchor: 'middle', maxWidth: colW * 0.66, fill: '#444' })
      }
      const at = new Map<string, { x: number; y: number }>()
      servers.forEach((s, i) => { const y = place(servers.length, i); box(area.x + colW * 0.15, y, s.name, `${s.outputs.length} outputs · ${s.mosaicCols}×${s.mosaicRows} mosaic`); at.set(s.id, { x: area.x + colW * 0.85, y: y + bh / 2 }) })
      procs.forEach((pr, i) => {
        const y = place(procs.length, i), r = rep.processors.get(pr.id)
        box(area.x + colW * 1.15, y, `${pr.name} (${r?.spec.name ?? ''})`, `${r?.portsNeeded ?? 0}/${r?.portsAvailable ?? 0} ports · ${pr.inputW}×${pr.inputH}${r && usesDistros(r.spec) ? ` · ${r.distrosUsed} ${r.spec.distributorName}` : ''}`, procColor(p, pr.id))
        at.set(pr.id, { x: area.x + colW * 1.15, y: y + bh / 2 }); at.set(`${pr.id}>`, { x: area.x + colW * 1.85, y: y + bh / 2 })
        const s = at.get(pr.serverId ?? '')
        if (s) { svg.line(s.x, s.y, area.x + colW * 1.15, y + bh / 2, { lw: 0.4 }); svg.text((s.x + area.x + colW * 1.15) / 2, (s.y + y + bh / 2) / 2 - 1.5, `OUT ${(pr.serverOutput ?? 0) + 1}`, { size: 2, anchor: 'middle' }) }
      })
      walls.forEach((w, i) => {
        const y = place(walls.length, i), wr = rep.walls.get(w.id)
        box(area.x + colW * 2.15, y, w.name, `${w.cols}×${w.rows} ${w.panel.model} · ${wr?.resW}×${wr?.resH} px`, w.color ?? '#000')
        for (const f of wr?.feeds ?? []) {
          const s = at.get(`${f.processorId}>`)
          if (!s || !f.cells.size) continue
          const n = wr!.dataRuns.filter((r) => r.feed === f.index).length
          svg.line(s.x, s.y, area.x + colW * 2.15, y + bh / 2, { lw: 0.4, stroke: procColor(p, f.processorId) })
          svg.text(s.x + (area.x + colW * 2.15 - s.x) * 0.72, s.y + (y + bh / 2 - s.y) * 0.72 - 1.5, `${f.tag ? `${f.tag} · ` : ''}${n} RUN${n === 1 ? '' : 'S'}`, { size: 2, anchor: 'middle' })
        }
      })
    },
  }
}

function processorJobs(p: Project): Job[] {
  const rep = ledReport(p)
  return (p.ledProcessors ?? []).map((pr) => ({
    name: `${pr.name} input map`, subtitle: `${pr.name.toUpperCase()} – INPUT MAP`,
    draw: (svg, area) => {
      const r = rep.processors.get(pr.id)
      svg.text(area.x + area.w / 2, area.y + 5, `${pr.name.toUpperCase()} (${r?.spec.name ?? ''}) – INPUT CANVAS ${pr.inputW} × ${pr.inputH}`, { size: 4, anchor: 'middle', weight: 'bold' })
      const k = Math.min((area.w - 10) / pr.inputW, (area.h - 30) / pr.inputH)
      const ox = area.x + (area.w - pr.inputW * k) / 2, oy = area.y + 12
      svg.rect(ox, oy, pr.inputW * k, pr.inputH * k, { lw: 0.5, fill: '#f8f9fa' })
      for (const s of r?.slots ?? []) {
        const w = p.ledWalls?.find((q) => q.id === s.wallId)
        svg.rect(ox + s.x * k, oy + s.y * k, s.w * k, s.h * k, { fill: `${w?.color ?? '#4F8CFF'}55`, stroke: w?.color ?? '#4F8CFF', lw: 0.4 })
        svg.text(ox + (s.x + s.w / 2) * k, oy + (s.y + s.h / 2) * k - 2, s.name.toUpperCase(), { size: 3, anchor: 'middle', weight: 'bold', maxWidth: s.w * k * 0.95 })
        svg.text(ox + (s.x + s.w / 2) * k, oy + (s.y + s.h / 2) * k + 2.5, `${s.w}×${s.h} @ ${s.x},${s.y}`, { size: 2.4, anchor: 'middle', maxWidth: s.w * k * 0.95 })
      }
      const ports = [...(r?.ports ?? new Map())].sort((a, b) => a[0] - b[0])
      const rows = ports.map(([i, l]) => [r ? (usesDistros(r.spec) ? `${distroName(pr, Math.floor(i / r.spec.portsPerDistributor))}-${(i % r.spec.portsPerDistributor) + 1}` : `${pr.number}-P${i + 1}`) : '', String(l.panels), l.pixels.toLocaleString('en-US'), `${Math.round((100 * l.pixels) / Math.max(1, r!.portCapacity))}%`, l.runs.join(', ')])
      const ty = oy + pr.inputH * k + 4
      if (rows.length) table(svg, area.x, ty, area.w, [{ t: 'PORT', w: 1 }, { t: 'PANELS', w: 1, a: 'end' }, { t: 'PIXELS', w: 1.4, a: 'end' }, { t: 'LOAD', w: 1, a: 'end' }, { t: 'RUNS', w: 6 }], rows.slice(0, Math.max(0, Math.floor((area.y + area.h - ty) / 4.56) - 1)), 2.4)
    },
  }))
}

function structureJobs(p: Project, walls: LedWall[]): Job[] {
  const list = walls.filter((w) => isCurved(w) || w.attach || w.rigging)
  if (!list.length) return []
  return list.map((w) => ({
    name: `${w.name} structure`, subtitle: `${w.name.toUpperCase()} – STRUCTURE`,
    draw: (svg, area) => {
      svg.text(area.x + area.w / 2, area.y + 5, `${w.name.toUpperCase()} – STRUCTURE & CURVE SCHEDULE`, { size: 4, anchor: 'middle', weight: 'bold' })
      drawStructure(svg, w, area.x, area.y + 10, area.w, area.h * 0.5, 3)
      const pw = w.panel.widthMM / 1000, ph = w.panel.heightMM / 1000
      const parent = w.attach ? p.ledWalls?.find((q) => q.id === w.attach!.wallId) : undefined
      const rows: string[][] = [
        ...(w.colAngles ?? []).map((a, i) => [`COLUMN ${i + 1} | ${i + 2}`, `${a > 0 ? '+' : ''}${a}°`, a ? (a > 0 ? 'CONCAVE' : 'CONVEX') : 'FLAT', a ? fmtFtIn(radiusForAngle(a, pw)) : '—']),
        ...(w.rowAngles ?? []).map((a, i) => [`ROW ${i + 1} | ${i + 2} (FROM BOTTOM)`, `${a > 0 ? '+' : ''}${a}°`, a ? (a > 0 ? 'TILT TO AUDIENCE' : 'TILT AWAY') : 'FLAT', a ? fmtFtIn(radiusForAngle(a, ph)) : '—']),
      ].filter((r) => r[1] !== '0°')
      let ty = area.y + 14 + area.h * 0.5
      svg.text(area.x, ty, [
        `RIGGING: ${(w.rigging ?? 'ground') === 'flown' ? 'FLOWN' : 'GROUND STACKED'}`,
        parent ? `ATTACHED TO ${parent.name.toUpperCase()} – ${w.attach!.edge.toUpperCase()} EDGE, ${w.attach!.angle}°` : '',
        `WEIGHT ${fmtWt((w.cols * w.rows - w.removed.length) * (w.panel.weightKG + (w.extraKgPerPanel ?? 0)), 0)}`,
      ].filter(Boolean).join('   ·   '), { size: 3 })
      ty += 5
      table(svg, area.x, ty, area.w * 0.7, [{ t: 'HINGE', w: 3 }, { t: 'ANGLE', w: 1, a: 'end' }, { t: 'TYPE', w: 2 }, { t: 'RADIUS', w: 1.5, a: 'end' }], rows.length ? rows : [['NO CURVE BLOCKS – FLAT WALL', '', '', '']], 2.5)
    },
  }))
}

function cableJobs(p: Project, walls: LedWall[]): Job[] {
  const rep = ledReport(p)
  const rows: string[][] = [], colors: (string | undefined)[] = []
  for (const w of walls) {
    const wr = rep.walls.get(w.id)
    if (!wr) continue
    wr.dataRuns.forEach((r, i) => {
      const pr = p.ledProcessors?.find((q) => q.id === r.processorId)
      rows.push([`${wallCode(w)}-D${i + 1}`, 'DATA', w.name, r.processorId ? r.label : `PORT ${i + 1}`, pr?.name ?? '—', String(r.cells.length), `${Math.round(r.loadPercent)}%`, `${r.cells[0] ? `C${r.cells[0].c + 1} R${w.rows - r.cells[0].r}` : ''}`])
      colors.push(chainColor('data', i + 1))
    })
    wr.powerRuns.forEach((r, i) => {
      rows.push([r.label, 'POWER', w.name, r.phase ?? '', `${w.power.circuitAmps} A ${w.power.voltage} V`, String(r.cells.length), `${r.amps.toFixed(1)} A`, `${r.cells[0] ? `C${r.cells[0].c + 1} R${w.rows - r.cells[0].r}` : ''}`])
      colors.push(chainColor('power', i + 1))
    })
  }
  const per = 44
  return paged(rows, per).map((chunk, i, all) => ({
    name: `Cable schedule${all.length > 1 ? ` ${i + 1}` : ''}`, subtitle: 'CABLE SCHEDULE',
    draw: (svg, area) => {
      svg.text(area.x + area.w / 2, area.y + 5, `LED CABLE SCHEDULE${all.length > 1 ? ` (${i + 1} OF ${all.length})` : ''}`, { size: 4, anchor: 'middle', weight: 'bold' })
      const size = Math.min(2.6, (area.h - 12) / ((per + 1) * 1.9))
      table(svg, area.x, area.y + 10, area.w, [{ t: 'LABEL', w: 1.2 }, { t: 'TYPE', w: 0.8 }, { t: 'WALL', w: 2 }, { t: 'PORT / PHASE', w: 1.2 }, { t: 'SOURCE', w: 2 }, { t: 'PANELS', w: 0.8, a: 'end' }, { t: 'LOAD', w: 0.8, a: 'end' }, { t: 'HOME RUN AT', w: 1.2 }], chunk, size, colors.slice(i * per, i * per + per))
    },
  }))
}

/** Bill of materials rows: [item, qty, note]. */
export function ledBOM(p: Project): string[][] {
  const rep = ledReport(p)
  const st = ledSettings(p)
  const spare = (n: number) => Math.ceil((n * st.spares) / 100)
  const out: string[][] = []
  const panels = new Map<string, { n: number; label: string }>()
  for (const w of p.ledWalls ?? []) {
    const wr = rep.walls.get(w.id)
    const k = `${w.panel.manufacturer} ${w.panel.model}`
    panels.set(k, { n: (panels.get(k)?.n ?? 0) + (wr?.panels ?? 0), label: k })
  }
  for (const { n, label } of panels.values()) out.push([`LED panel – ${label}`, String(n + spare(n)), `${n} + ${spare(n)} spare (${st.spares}%)`])
  const models = new Map<string, number>()
  let distros = 0, distroName = ''
  for (const r of rep.processors.values()) {
    models.set(r.spec.name, (models.get(r.spec.name) ?? 0) + 1)
    if (usesDistros(r.spec)) { distros += r.distrosUsed; distroName = r.spec.distributorName }
  }
  for (const [m, n] of models) out.push([`LED processor – ${m}`, String(n), ''])
  if (distros) out.push([`Data distro – ${distroName}`, String(distros), 'one per 10 outputs'])
  if (distros) out.push(['Fibre trunk (processor → distro)', String(distros), ''])
  for (const s of p.ledServers ?? []) out.push([`Media server – ${s.name}`, '1', `${s.outputs.length} outputs`])
  const t = rep.totals
  const jumpD = t.panels - t.dataRuns, jumpP = t.panels - t.circuits
  out.push(['Data home run (etherCON)', String(t.dataRuns + spare(t.dataRuns)), `${t.dataRuns} + ${spare(t.dataRuns)} spare`])
  out.push(['Data jumper (panel to panel)', String(jumpD + spare(jumpD)), `${jumpD} + ${spare(jumpD)} spare`])
  out.push(['Power home run (TRUE1)', String(t.circuits + spare(t.circuits)), `${t.circuits} circuits + ${spare(t.circuits)} spare`])
  out.push(['Power jumper (panel to panel)', String(jumpP + spare(jumpP)), `${jumpP} + ${spare(jumpP)} spare`])
  out.push(['Total panel weight', fmtWt(t.kg, 0), ''])
  out.push(['Total power', `${(t.wMax / 1000).toFixed(1)} kW max`, `${(t.wAvg / 1000).toFixed(1)} kW typ · ${Math.round(t.wAvg * 3.412).toLocaleString('en-US')} BTU/h`])
  if (t.feeder) out.push(['Feeder (3Φ)', `${t.feeder} A`, Object.entries(t.lineAmps).map(([l, a]) => `${l} ${a.toFixed(1)} A`).join(' · ')])
  return out
}

function bomJob(p: Project): Job {
  return {
    name: 'Bill of materials', subtitle: 'BILL OF MATERIALS',
    draw: (svg, area) => {
      svg.text(area.x + area.w / 2, area.y + 5, 'LED BILL OF MATERIALS', { size: 4, anchor: 'middle', weight: 'bold' })
      table(svg, area.x, area.y + 10, area.w, [{ t: 'ITEM', w: 3 }, { t: 'QTY', w: 1, a: 'end' }, { t: 'NOTE', w: 3 }], ledBOM(p), 3)
    },
  }
}

function pixelJobs(p: Project, walls: LedWall[]): Job[] {
  const rep = ledReport(p)
  return walls.map((w) => ({
    name: `${w.name} pixel map`, subtitle: `${w.name.toUpperCase()} – PIXEL MAP`,
    draw: (svg, area) => {
      const wr = rep.walls.get(w.id)
      const rect = compRects(p, rep).find((r) => r.wallId === w.id)
      svg.text(area.x + area.w / 2, area.y + 5, `${w.name.toUpperCase()} – PIXEL MAP ${wr?.resW} × ${wr?.resH}${rect ? ` @ COMP ${rect.x},${rect.y}` : ''}`, { size: 4, anchor: 'middle', weight: 'bold' })
      const W = w.cols * w.panel.pxW, H = w.rows * w.panel.pxH
      const k = Math.min((area.w - 10) / W, (area.h - 16) / H)
      const ox = area.x + (area.w - W * k) / 2, oy = area.y + 12
      const removed = new Set(w.removed)
      const font = Math.max(1.6, Math.min(w.panel.pxW, w.panel.pxH) * k * 0.14)
      for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
        const x = ox + c * w.panel.pxW * k, y = oy + r * w.panel.pxH * k, cw = w.panel.pxW * k, chh = w.panel.pxH * k
        if (removed.has(`${c},${r}`)) { svg.rect(x, y, cw, chh, { fill: '#000', lw: 0.1 }); continue }
        svg.rect(x, y, cw, chh, { fill: (c + r) % 2 ? '#dee2e6' : '#f8f9fa', lw: 0.15, stroke: '#495057' })
        svg.text(x + cw / 2, y + chh / 2 - font * 0.6, `${c + 1}·${w.rows - r}`, { size: font, anchor: 'middle', weight: 'bold' })
        svg.text(x + cw / 2, y + chh / 2 + font * 0.7, `${(rect?.x ?? 0) + c * w.panel.pxW},${(rect?.y ?? 0) + r * w.panel.pxH}`, { size: font * 0.8, anchor: 'middle', fill: '#495057' })
      }
    },
  }))
}

function ledJobs(p: Project, o: LedPrintOptions): Job[] {
  const walls = (p.ledWalls ?? []).filter((w) => !o.walls || o.walls.includes(w.id))
  const ex = new Set(o.extras ?? [])
  const jobs: Job[] = []
  if (ex.has('system') && (p.ledProcessors?.length || p.ledServers?.length)) jobs.push(systemJob(p))
  for (const w of walls) for (const v of o.views) jobs.push(mapJob(p, w, v, !!o.rear))
  if (ex.has('processors')) jobs.push(...processorJobs(p))
  if (ex.has('structure')) jobs.push(...structureJobs(p, walls))
  if (ex.has('cables')) jobs.push(...cableJobs(p, walls))
  if (ex.has('bom')) jobs.push(bomJob(p))
  if (ex.has('pixel')) jobs.push(...pixelJobs(p, walls))
  return jobs
}

/** Printed sheets: maps (one per wall per view) and the chosen extras. */
export function ledSheets(p: Project, o: LedPrintOptions): string[] & { names?: string[] } {
  const jobs = ledJobs(p, o)
  const out: string[] & { names?: string[] } = jobs.map((j, i) => {
    const { svg, area } = newSheet(p, o, i + 1, jobs.length, j.subtitle)
    j.draw(svg, area)
    return svg.toString()
  })
  out.names = jobs.map((j) => j.name)
  return out
}

export const ledSheetSize = (o: LedPrintOptions) => sheetSize(o)
