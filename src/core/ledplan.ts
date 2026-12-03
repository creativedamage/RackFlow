// LED plan engine: processors, media servers, splitting a wall across
// processors (zones / feeds), run patterns (N / S / Z / U / C / centre-out,
// auto-recommend), custom hand-wired runs, checks, power phases and the
// content comp. Ported from LED Wall Tool's WallKit and adapted to RackFlow's
// walls (cells are "c,r" with r 0 = the TOP row).
//
// DATA POLICY: processor specs are typical published figures – verify against
// the manufacturer's current sheet. Everything is editable per project.

import { newId, type Project } from './model'
import type { Cell, ChainSettings, Corner, LedWall } from './led'

// MARK: Types

export type PatternPreset = 'recommend' | 'snakeV' | 'snakeH' | 'rasterV' | 'rasterH' | 'uV' | 'cH' | 'centerV' | 'centerH'
export type StartCorner = 'auto' | Corner
export type Chunking = 'lines' | 'fill' | 'balanced'
export type WiringKind = 'data' | 'power'

export const PATTERN_PRESETS: { value: PatternPreset; label: string; short: string }[] = [
  { value: 'recommend', label: 'Auto-recommend (fewest runs)', short: 'Auto' },
  { value: 'snakeV', label: 'N — Vertical snake', short: 'N' },
  { value: 'snakeH', label: 'S — Horizontal snake (zig-zag)', short: 'S' },
  { value: 'rasterV', label: 'Straight vertical (up / down)', short: '‖' },
  { value: 'rasterH', label: 'Z — Straight horizontal', short: 'Z' },
  { value: 'uV', label: 'U — Vertical, returns to start edge', short: 'U' },
  { value: 'cH', label: 'C — Horizontal, returns to start side', short: 'C' },
  { value: 'centerV', label: 'Centre-out vertical snake', short: '↔V' },
  { value: 'centerH', label: 'Centre-out horizontal snake', short: '↔H' },
]
export const START_CORNERS: { value: StartCorner; label: string }[] = [
  { value: 'auto', label: 'From rigging' }, { value: 'bottomLeft', label: 'Bottom left' }, { value: 'bottomRight', label: 'Bottom right' },
  { value: 'topLeft', label: 'Top left' }, { value: 'topRight', label: 'Top right' },
]
export const CHUNKINGS: { value: Chunking; label: string }[] = [
  { value: 'lines', label: 'Whole lines per run' }, { value: 'fill', label: 'Fill each run to max' }, { value: 'balanced', label: 'Balanced (equal runs)' },
]

/** A hand-wired run: ordered panels ("c,r") and an optional pinned processor port (0-based). */
export interface LedRun { cells: string[]; port?: number }

/** Panels of a wall driven by another processor (any shape). */
export interface LedZone { id: string; processorId?: string; canvasX: number; canvasY: number; cells: string[] }

export type AttachEdge = 'top' | 'left' | 'right'
export interface LedAttach { wallId: string; edge: AttachEdge; /** degrees; corner (+ concave) or header tilt */ angle: number; /** m up the parent's edge (left/right) or column offset (top) */ offset: number }

export interface LedProcessorSpec {
  key: string
  vendor: string
  name: string
  maxInputW: number
  maxInputH: number
  maxPixels: number
  /** Ethernet outputs on the processor itself. */
  directPorts: number
  /** Fibre trunks to distribution units (SX40 → XD); 0 = none. */
  trunks: number
  distributorName: string
  portsPerDistributor: number
  /** Pixels per 1G port at 60 Hz 8-bit. */
  portPixels: number
  /** Port capacity halves above 8-bit (NovaStar). */
  halfAbove8Bit: boolean
  /** Video inputs, catalog I/O shorthand (for the wiring-diagram device). */
  io: string
  ru: number
}

const PS = (key: string, vendor: string, name: string, maxInputW: number, maxInputH: number, maxPixels: number, directPorts: number, trunks: number, portPixels: number, io: string, ru = 1, distributorName = '', portsPerDistributor = 0): LedProcessorSpec =>
  ({ key, vendor, name, maxInputW, maxInputH, maxPixels, directPorts, trunks, distributorName, portsPerDistributor, portPixels, halfAbove8Bit: vendor === 'NovaStar', io, ru })

/** LED processors (typical published figures – verify). */
export const LED_PROCESSORS: LedProcessorSpec[] = [
  PS('bromptonSX40', 'Brompton', 'Tessera SX40', 4096, 2160, 4096 * 2160, 0, 4, 525_000, 'sdiIn, 2 hdmiIn', 1, 'XD', 10),
  PS('bromptonS8', 'Brompton', 'Tessera S8', 4096, 2160, 8 * 525_000, 8, 0, 525_000, 'sdi3In, hdmiIn'),
  PS('bromptonS4', 'Brompton', 'Tessera S4', 2048, 1080, 4 * 525_000, 4, 0, 525_000, 'sdi3In, hdmiIn'),
  PS('novaVX4S', 'NovaStar', 'VX4S', 3840, 1920, 2_300_000, 4, 0, 650_000, 'hdmiIn, dviIn, sdi3In'),
  PS('novaVX6S', 'NovaStar', 'VX6s', 10240, 8192, 3_900_000, 6, 0, 650_000, '2 hdmiIn, dviIn, sdi3In'),
  PS('novaVX1000', 'NovaStar', 'VX1000', 10240, 8192, 6_500_000, 10, 0, 650_000, '2 hdmiIn, dviIn, sdi3In', 2),
  PS('novaUHDJr', 'NovaStar', 'NovaPro UHD Jr', 4096, 2160, 10_400_000, 16, 0, 650_000, '2 hdmiIn, dpIn, sdiIn', 2),
  PS('novaMX20', 'NovaStar', 'COEX MX20', 4096, 2160, 3_900_000, 6, 0, 650_000, '2 hdmiIn, dpIn, sdiIn'),
  PS('novaMX30', 'NovaStar', 'COEX MX30', 4096, 2160, 6_500_000, 10, 0, 650_000, '2 hdmiIn, dpIn, sdiIn', 2),
  PS('novaMX40Pro', 'NovaStar', 'COEX MX40 Pro', 4096, 2160, 9_000_000, 20, 0, 650_000, '2 hdmi21In, 2 dpIn, sdiIn', 2),
  PS('custom', 'Custom', 'Custom processor', 3840, 2160, 8_294_400, 8, 0, 650_000, 'hdmiIn, sdiIn'),
]
export const processorSpec = (key: string, customPorts?: number): LedProcessorSpec => {
  const s = LED_PROCESSORS.find((x) => x.key === key) ?? LED_PROCESSORS[LED_PROCESSORS.length - 1]
  return s.key === 'custom' && customPorts ? { ...s, directPorts: customPorts } : s
}
export const usesDistros = (s: LedProcessorSpec) => s.trunks > 0
export const maxPorts = (s: LedProcessorSpec) => (usesDistros(s) ? s.trunks * s.portsPerDistributor : s.directPorts)

export interface LedProcessor {
  id: string
  name: string
  /** House convention: processors are numbered (1, 2, 3); distros lettered per processor (1A, 1B). */
  number: string
  model: string
  inputW: number
  inputH: number
  distros: number
  autoDistros?: boolean
  backup?: boolean
  portPixelsOverride?: number
  /** Outputs on a custom processor. */
  customPorts?: number
  serverId?: string
  /** 0-based output of the media server. */
  serverOutput?: number
  /** Wiring-diagram device (and its distros) kept in step with the plan. */
  equipmentId?: string
  distroEquipmentIds?: string[]
  color?: string
}

export interface LedOutput { w: number; h: number; hz: number }
export interface LedServer { id: string; name: string; gpu?: string; outputs: LedOutput[]; mosaicCols: number; mosaicRows: number }

export interface LedSettings {
  /** Continuous-load rule (0.8 = 80 %). */
  derate?: number
  threePhase?: boolean
  powerBasis?: 'max' | 'typical'
  compW?: number
  compH?: number
  /** BOM spares (%). */
  spares?: number
}
export const ledSettings = (p: Project): Required<LedSettings> => ({ derate: 0.8, threePhase: false, powerBasis: 'max', compW: 3840, compH: 2160, spares: 10, ...(p.ledSettings ?? {}) })

export const PROC_COLORS = ['#4F8CFF', '#FF9F43', '#2ED573', '#A29BFE', '#FF6B81', '#1DD1A1', '#FECA57', '#54A0FF']
export const WALL_COLORS = PROC_COLORS

export function newLedProcessor(p: Project, model = 'bromptonSX40'): LedProcessor {
  const n = (p.ledProcessors?.length ?? 0) + 1
  const s = processorSpec(model)
  const pr: LedProcessor = {
    id: newId(), name: `Processor ${n}`, number: String(n), model,
    inputW: Math.min(s.maxInputW, 3840), inputH: Math.min(s.maxInputH, 2160), distros: usesDistros(s) ? Math.min(2, s.trunks) : 0,
    autoDistros: true, color: PROC_COLORS[(n - 1) % PROC_COLORS.length],
  }
  p.ledProcessors = [...(p.ledProcessors ?? []), pr]
  return pr
}

/** Keeps input size and distros inside what a (new) model supports. */
export function clampProcessor(pr: LedProcessor) {
  const s = processorSpec(pr.model, pr.customPorts)
  pr.inputW = Math.min(pr.inputW, s.maxInputW); pr.inputH = Math.min(pr.inputH, s.maxInputH)
  pr.distros = usesDistros(s) ? Math.min(Math.max(pr.distros, 1), s.trunks) : 0
}

export function newLedServer(p: Project): LedServer {
  const n = (p.ledServers?.length ?? 0) + 1
  const s: LedServer = { id: newId(), name: `Media Server ${n}`, gpu: '4× DisplayPort', outputs: Array.from({ length: 4 }, () => ({ w: 3840, h: 2160, hz: 60 })), mosaicCols: 4, mosaicRows: 1 }
  p.ledServers = [...(p.ledServers ?? []), s]
  return s
}

export const distroName = (pr: LedProcessor, d: number) => `${pr.number}${String.fromCharCode(65 + d)}`
/** "1A-3" (processor 1, distro A, port 3) or "1-P3" for direct-port processors. */
export function portLabel(pr: LedProcessor, i: number): string {
  const s = processorSpec(pr.model, pr.customPorts)
  if (usesDistros(s)) return `${distroName(pr, Math.floor(i / s.portsPerDistributor))}-${(i % s.portsPerDistributor) + 1}`
  return `${pr.number}-P${i + 1}`
}

// MARK: Wall helpers

const key = (c: Cell) => `${c.c},${c.r}`
const parse = (k: string): Cell => { const [c, r] = k.split(',').map(Number); return { c, r } }

/** "Main Wall" → MW, "Header" → HEAD. */
export function wallCode(w: LedWall): string {
  if (w.code) return w.code
  const words = w.name.trim().split(/\s+/).filter(Boolean)
  if (words.length > 1) return words.map((x) => (/^\d+$/.test(x) ? x : x[0])).join('').toUpperCase()
  return (words[0] ?? 'W').slice(0, 4).toUpperCase()
}

export function presetOf(s: ChainSettings): PatternPreset {
  if (s.preset) return s.preset
  if (s.direction === 'vertical') return s.pattern === 'snake' ? 'snakeV' : 'rasterV'
  return s.pattern === 'snake' ? 'snakeH' : 'rasterH'
}
/** Picking a preset also keeps the older direction / pattern fields in step. */
export function setPreset(s: ChainSettings, preset: PatternPreset) {
  s.preset = preset
  if (preset === 'recommend') return
  s.direction = /V$/.test(preset) ? 'vertical' : 'horizontal'
  s.pattern = preset === 'rasterV' || preset === 'rasterH' ? 'raster' : 'snake'
}

export function resolvedStart(w: LedWall, s: StartCorner | undefined): Corner {
  return !s || s === 'auto' ? (w.rigging === 'flown' ? 'topLeft' : 'bottomLeft') : s
}

// MARK: Feeds (splitting a wall across processors)

export interface Feed {
  index: number
  zoneId?: string
  processorId?: string
  canvasX: number
  canvasY: number
  /** Every panel position in this feed (cut-outs included). */
  cells: Set<string>
  /** Bounding box (inclusive start, exclusive end). */
  c0: number; c1: number; r0: number; r1: number
  /** "S1", "S2"… when the wall has more than one feed. */
  tag: string
}

export function feeds(w: LedWall): Feed[] {
  const zs = w.zones ?? []
  const owner = new Map<string, number>()
  zs.forEach((z, i) => z.cells.forEach((k) => { const x = parse(k); if (x.c < w.cols && x.r < w.rows) owner.set(k, i + 1) }))
  const buckets: Set<string>[] = Array.from({ length: zs.length + 1 }, () => new Set())
  for (let c = 0; c < w.cols; c++) for (let r = 0; r < w.rows; r++) { const k = `${c},${r}`; buckets[owner.get(k) ?? 0].add(k) }
  const box = (s: Set<string>) => {
    const cs = [...s].map(parse)
    if (!cs.length) return { c0: 0, c1: 0, r0: 0, r1: 0 }
    return { c0: Math.min(...cs.map((x) => x.c)), c1: Math.max(...cs.map((x) => x.c)) + 1, r0: Math.min(...cs.map((x) => x.r)), r1: Math.max(...cs.map((x) => x.r)) + 1 }
  }
  const out: Feed[] = [{ index: 0, processorId: w.processorId, canvasX: w.canvasX ?? 0, canvasY: w.canvasY ?? 0, cells: buckets[0], ...box(buckets[0]), tag: '' }]
  zs.forEach((z, i) => {
    if (!buckets[i + 1].size) return
    out.push({ index: out.length, zoneId: z.id, processorId: z.processorId, canvasX: z.canvasX, canvasY: z.canvasY, cells: buckets[i + 1], ...box(buckets[i + 1]), tag: '' })
  })
  if (out.length > 1) out.forEach((f, i) => { f.tag = `S${i + 1}` })
  return out
}

/** Every processor driving any part of this wall. */
export function wallProcessorIds(w: LedWall): string[] {
  const out: string[] = []
  for (const f of feeds(w)) if (f.cells.size && f.processorId && !out.includes(f.processorId)) out.push(f.processorId)
  return out
}

/** Hands panels to a processor: the wall's own processor takes them back, any other gets (or grows) its zone. */
export function assignCells(w: LedWall, cells: string[], processorId: string | undefined) {
  const set = new Set(cells)
  let zs = (w.zones ?? []).map((z) => ({ ...z, cells: z.cells.filter((k) => !set.has(k)) }))
  if (processorId !== w.processorId) {
    const z = zs.find((x) => x.processorId === processorId)
    if (z) z.cells = [...z.cells, ...cells]
    else zs.push({ id: newId(), processorId, canvasX: 0, canvasY: 0, cells: [...cells] })
  }
  zs = zs.filter((z) => z.cells.length)
  w.zones = zs.length ? zs : undefined
}

/** Splits a wall evenly across processors (by columns, or rows). */
export function splitWall(w: LedWall, processorIds: (string | undefined)[], axis: 'columns' | 'rows') {
  const n = processorIds.length
  if (n < 1) return
  w.processorId = processorIds[0]
  w.zones = undefined
  const len = axis === 'columns' ? w.cols : w.rows
  for (let i = 1; i < n; i++) {
    const a = Math.round((i * len) / n), b = Math.round(((i + 1) * len) / n)
    const cells: string[] = []
    for (let x = a; x < b; x++) for (let y = 0; y < (axis === 'columns' ? w.rows : w.cols); y++) cells.push(axis === 'columns' ? `${x},${y}` : `${y},${x}`)
    assignCells(w, cells, processorIds[i])
  }
}

/** Sets the canvas position of feed `index` (0 = the wall's own). */
export function setFeedCanvas(w: LedWall, index: number, x: number, y: number) {
  if (index === 0) { w.canvasX = x; w.canvasY = y; return }
  const f = feeds(w)[index]
  const z = f?.zoneId ? w.zones?.find((q) => q.id === f.zoneId) : undefined
  if (z) { z.canvasX = x; z.canvasY = y }
}

// MARK: Routing

type Allowed = (c: Cell) => boolean

/** Groups → lines → cells; each line ordered forward from the start edge. */
function lines(w: LedWall, vertical: boolean, start: Corner, fromCenter: boolean, ok: Allowed): Cell[][][] {
  const left = start.endsWith('Left'), bottom = start.startsWith('bottom')
  const seq = (n: number, fwd: boolean) => (fwd ? [...Array(n).keys()] : [...Array(n).keys()].reverse())
  const rowsUp = seq(w.rows, false) // bottom → top (r = rows-1 … 0)
  const rowOrder = bottom ? rowsUp : seq(w.rows, true)
  const mid = Math.floor((w.cols + 1) / 2)
  const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i)
  let groups: Cell[][][]
  if (vertical) {
    const colLine = (c: number) => rowOrder.map((r) => ({ c, r })).filter(ok)
    groups = fromCenter && w.cols > 1
      ? [range(0, mid).reverse().map(colLine), range(mid, w.cols).map(colLine)]
      : [seq(w.cols, left).map(colLine)]
  } else {
    groups = fromCenter && w.cols > 1
      ? [rowOrder.map((r) => range(0, mid).reverse().map((c) => ({ c, r })).filter(ok)), rowOrder.map((r) => range(mid, w.cols).map((c) => ({ c, r })).filter(ok))]
      : [rowOrder.map((r) => seq(w.cols, left).map((c) => ({ c, r })).filter(ok))]
  }
  return groups.map((g) => g.filter((l) => l.length))
}

const snake = (ls: Cell[][], serpentine: boolean) => ls.flatMap((l, i) => (serpentine && i % 2 === 1 ? [...l].reverse() : l))

function chunk(ls: Cell[][], cap: number, mode: Chunking, serpentine: boolean, even: boolean): Cell[][] {
  const total = ls.reduce((a, l) => a + l.length, 0)
  if (!total) return []
  if (mode !== 'lines') {
    const path = snake(ls, serpentine)
    const size = mode === 'balanced' ? Math.ceil(total / Math.ceil(total / cap)) : cap
    const out: Cell[][] = []
    for (let i = 0; i < path.length; i += size) out.push(path.slice(i, i + size))
    return out
  }
  // Whole lines per run; each run restarts the snake so every port starts at the same edge.
  const runs: Cell[][] = []
  let cur: Cell[][] = []
  const count = (x: Cell[][]) => x.reduce((a, l) => a + l.length, 0)
  const flush = () => {
    if (!cur.length) return
    let carry: Cell[] | undefined
    if (even && cur.length > 1 && cur.length % 2 === 1) carry = cur.pop()
    runs.push(snake(cur, serpentine))
    cur = carry ? [carry] : []
  }
  for (const line of ls) {
    if (line.length > cap) {
      flush(); flush()
      for (let i = 0; i < line.length; i += cap) runs.push(line.slice(i, i + cap))
      continue
    }
    if (count(cur) + line.length > cap) flush()
    if (count(cur) + line.length > cap) flush()
    cur.push(line)
  }
  flush(); flush()
  return runs
}

const SHAPES: Record<Exclude<PatternPreset, 'recommend'>, { vertical: boolean; serpentine: boolean; even: boolean; center: boolean }> = {
  snakeV: { vertical: true, serpentine: true, even: false, center: false },
  snakeH: { vertical: false, serpentine: true, even: false, center: false },
  rasterV: { vertical: true, serpentine: false, even: false, center: false },
  rasterH: { vertical: false, serpentine: false, even: false, center: false },
  uV: { vertical: true, serpentine: true, even: true, center: false },
  cH: { vertical: false, serpentine: true, even: true, center: false },
  centerV: { vertical: true, serpentine: true, even: false, center: true },
  centerH: { vertical: false, serpentine: true, even: false, center: true },
}

export interface Recommendation { runs: Cell[][]; vertical: boolean; chunk: Chunking; start: Corner; summary: string }

/** Fewest runs wins; ties prefer whole-line runs, then vertical snakes. */
export function recommend(w: LedWall, cap: number, s: ChainSettings, ok: Allowed = () => true): Recommendation {
  const start = resolvedStart(w, s.start)
  const eff = Math.max(1, s.maxPanels && s.maxPanels > 0 ? Math.min(cap, s.maxPanels) : cap)
  let best: { score: number; r: Recommendation } | null = null
  for (const vertical of [true, false]) for (const mode of ['lines', 'balanced'] as Chunking[]) {
    const runs = lines(w, vertical, start, false, ok).flatMap((g) => chunk(g, eff, mode, true, false))
    const score = runs.length * 100 + (mode === 'balanced' ? 30 : 0) + (vertical ? 0 : 1)
    if (!best || score < best.score) {
      const label = START_CORNERS.find((x) => x.value === start)?.label.toLowerCase() ?? start
      best = { score, r: { runs, vertical, chunk: mode, start, summary: `${vertical ? 'Vertical (N)' : 'Horizontal (S)'} snake from ${label}, ${mode === 'lines' ? 'whole lines' : 'balanced'} → ${runs.length} run${runs.length === 1 ? '' : 's'}` } }
    }
  }
  return best!.r
}

/** Generated runs for a wall (or the panels `ok` lets through). */
export function generate(w: LedWall, cap: number, s: ChainSettings, ok: Allowed = () => true): Cell[][] {
  cap = Math.max(1, cap)
  const removed = new Set(w.removed)
  const allow: Allowed = (c) => !removed.has(key(c)) && ok(c)
  const preset = presetOf(s)
  if (preset === 'recommend') return recommend(w, cap, s, allow).runs
  const sh = SHAPES[preset]
  const eff = s.maxPanels && s.maxPanels > 0 ? Math.min(cap, s.maxPanels) : cap
  return lines(w, sh.vertical, resolvedStart(w, s.start), sh.center, allow).flatMap((g) => chunk(g, eff, s.chunk ?? 'lines', sh.serpentine, sh.even))
}

export interface ResolvedRun { cells: Cell[]; port?: number; feed: number }

/** Hand-wired runs, cleaned of panels that are gone. */
function customRuns(w: LedWall, s: ChainSettings): { cells: Cell[]; port?: number }[] {
  const removed = new Set(w.removed)
  return (s.runs ?? []).map((r) => ({ cells: r.cells.map(parse).filter((c) => c.c < w.cols && c.r < w.rows && !removed.has(key(c))), port: r.port }))
}

/**
 * Runs in effect for a wall. Data runs on a split wall are generated per feed
 * so they never cross into another processor's section; a hand-wired run
 * belongs to the feed of its first panel.
 */
export function resolveRuns(w: LedWall, kind: WiringKind, caps: number[]): ResolvedRun[] {
  const s = kind === 'data' ? w.data : w.power
  const fs = kind === 'data' ? feeds(w) : null
  const feedOf = (c: Cell | undefined) => (c && fs ? fs.find((f) => f.cells.has(key(c)))?.index ?? 0 : 0)
  if (s.custom) return customRuns(w, s).map((r) => ({ ...r, feed: feedOf(r.cells[0]) }))
  if (!fs || fs.length <= 1) return generate(w, caps[0] ?? 1, s).map((cells) => ({ cells, feed: 0 }))
  return fs.flatMap((f) => generate(w, caps[f.index] ?? 1, s, (c) => f.cells.has(key(c))).map((cells) => ({ cells, feed: f.index })))
}

/** Turns the generated runs into hand-wired ones, ready to edit. */
export function runsToCustom(w: LedWall, kind: WiringKind, caps: number[]): LedRun[] {
  return resolveRuns(w, kind, caps).map((r) => ({ cells: r.cells.map(key) }))
}

// MARK: Capacities

const panelPx = (w: LedWall) => Math.max(1, w.panel.pxW * w.panel.pxH)

/** Pixels one output can drive for this wall's frame rate / bit depth (on `pr`, else the wall's own setting). */
export function portCapacityPx(w: LedWall, pr?: LedProcessor): number {
  const fps = Math.max(1, w.data.frameRate)
  if (!pr) return Math.floor(w.data.portCapacityPx * (60 / fps) * (8 / Math.max(8, w.data.bitDepth)))
  const s = processorSpec(pr.model, pr.customPorts)
  let px = (pr.portPixelsOverride && pr.portPixelsOverride > 0 ? pr.portPixelsOverride : s.portPixels) * (60 / fps)
  if (s.halfAbove8Bit && w.data.bitDepth > 8) px *= 0.5
  return Math.floor(px)
}

/** Panels per port by pixel capacity (and the panel's own limit). */
export function pixelCap(w: LedWall, pr?: LedProcessor): number {
  let cap = Math.floor(portCapacityPx(w, pr) / panelPx(w))
  if (w.panel.maxPerPort && w.panel.maxPerPort > 0) cap = Math.min(cap, w.panel.maxPerPort)
  return cap
}

/** Panels per data run for each feed (the max-per-run override applied). */
export function dataCaps(p: Project | undefined, w: LedWall): number[] {
  return feeds(w).map((f) => {
    const pr = f.processorId ? p?.ledProcessors?.find((x) => x.id === f.processorId) : undefined
    if (!pr && w.data.maxPanels && w.data.maxPanels > 0) return w.data.maxPanels
    return Math.max(1, pixelCap(w, pr))
  })
}

export const panelWatts = (w: LedWall, p?: Project) => (p && ledSettings(p).powerBasis === 'typical' ? w.panel.typWatts : w.panel.maxWatts)

/** Panels per circuit: derated circuit ÷ each panel's draw (and the panel's power-link limit). */
export function circuitCap(w: LedWall, p?: Project): number {
  if (w.power.maxPanels && w.power.maxPanels > 0) return w.power.maxPanels
  const derate = p ? ledSettings(p).derate : 0.8
  let n = Math.floor((w.power.circuitAmps * derate * w.power.voltage) / Math.max(1, panelWatts(w, p)))
  if (w.panel.maxPerPowerLink && w.panel.maxPerPowerLink > 0) n = Math.min(n, w.panel.maxPerPowerLink)
  return Math.max(1, n)
}

// MARK: Analysis

export type LedLevel = 'error' | 'warning' | 'info'
export interface LedIssue { level: LedLevel; message: string; wallId?: string; processorId?: string; kind?: WiringKind }

export interface DataRunR { cells: Cell[]; feed: number; processorId?: string; explicitPort?: number; portIndex: number; label: string; pixels: number; loadPercent: number }
export interface PowerRunR { cells: Cell[]; watts: number; amps: number; label: string; phase?: string }
export interface WallReport {
  wall: LedWall
  panels: number
  pixels: number
  resW: number; resH: number
  widthM: number; heightM: number
  kg: number
  wMax: number; wAvg: number
  dataCaps: number[]
  dataCap: number
  powerCap: number
  feeds: Feed[]
  dataRuns: DataRunR[]
  powerRuns: PowerRunR[]
}
export interface PortLoad { pixels: number; panels: number; runs: string[] }
export interface CanvasSlot { wallId: string; feed: number; name: string; x: number; y: number; w: number; h: number; pixels: number; c0: number; c1: number; r0: number; r1: number }
export interface ProcReport {
  processor: LedProcessor
  spec: LedProcessorSpec
  portCapacity: number
  ports: Map<number, PortLoad>
  portsNeeded: number
  portsAvailable: number
  hardMax: number
  distrosNeeded: number
  distrosUsed: number
  pixelsUsed: number
  wallIds: string[]
  slots: CanvasSlot[]
}
export interface MosaicCell { index: number; x: number; y: number; w: number; h: number }
export interface ServerReport { server: LedServer; feeds: Map<number, string[]>; cells: MosaicCell[]; canvasW: number; canvasH: number }
export interface LedTotals { panels: number; pixels: number; kg: number; wMax: number; wAvg: number; circuits: number; dataRuns: number; lineAmps: Record<string, number>; feeder?: number }
export interface LedReport {
  walls: Map<string, WallReport>
  processors: Map<string, ProcReport>
  servers: Map<string, ServerReport>
  issues: LedIssue[]
  totals: LedTotals
}

export function mosaic(s: LedServer): MosaicCell[] {
  const cols = Math.max(1, s.mosaicCols)
  const colW = new Map<number, number>(), rowH = new Map<number, number>()
  s.outputs.forEach((o, k) => { colW.set(k % cols, Math.max(colW.get(k % cols) ?? 0, o.w)); rowH.set(Math.floor(k / cols), Math.max(rowH.get(Math.floor(k / cols)) ?? 0, o.h)) })
  const sum = (m: Map<number, number>, n: number) => { let t = 0; for (let i = 0; i < n; i++) t += m.get(i) ?? 0; return t }
  return s.outputs.map((o, k) => ({ index: k, x: sum(colW, k % cols), y: sum(rowH, Math.floor(k / cols)), w: o.w, h: o.h }))
}

const fmtN = (n: number) => n.toLocaleString('en-US')
const fmtHz = (v: number) => (Math.round(v) === v ? String(v) : v.toFixed(2).replace(/0+$/, ''))
export const FEEDERS = [30, 60, 100, 200, 400, 600, 800, 1200]

const cache = new WeakMap<object, LedReport>()

/** Everything about the LED plan: runs, port allocation, loads, phases and checks. Cached per project state. */
export function ledReport(p: Project): LedReport {
  // Only frozen (committed) project states are cached; drafts and test projects change under us.
  if (!Object.isFrozen(p)) return analyze(p)
  const hit = cache.get(p)
  if (hit) return hit
  const rep = analyze(p)
  cache.set(p, rep)
  return rep
}

function analyze(p: Project): LedReport {
  const st = ledSettings(p)
  const rep: LedReport = { walls: new Map(), processors: new Map(), servers: new Map(), issues: [], totals: { panels: 0, pixels: 0, kg: 0, wMax: 0, wAvg: 0, circuits: 0, dataRuns: 0, lineAmps: {} } }
  const add = (level: LedLevel, message: string, o: Partial<LedIssue> = {}) => rep.issues.push({ level, message, ...o })
  const procs = p.ledProcessors ?? []
  const walls = p.ledWalls ?? []

  for (const w of walls) {
    const fs = feeds(w)
    const px = panelPx(w)
    const caps = dataCaps(p, w)
    const pixCaps = fs.map((f) => pixelCap(w, procs.find((x) => x.id === f.processorId)))
    const powerCap = circuitCap(w, p)
    if (Math.min(...pixCaps) < 1) add('error', `${w.name}: one ${w.panel.model} exceeds a port's capacity at ${fmtHz(w.data.frameRate)} Hz / ${w.data.bitDepth}-bit`, { wallId: w.id, kind: 'data' })
    const dRuns = resolveRuns(w, 'data', caps)
    const pRuns = resolveRuns(w, 'power', [powerCap])
    const feedOf = new Map<string, number>()
    fs.forEach((f) => f.cells.forEach((k) => feedOf.set(k, f.index)))
    dRuns.forEach((r, i) => {
      if (r.cells.some((c) => (feedOf.get(key(c)) ?? 0) !== r.feed)) add('error', `${w.name}: data run ${i + 1} crosses from section ${fs[r.feed]?.tag || '1'} into another processor's section`, { wallId: w.id, kind: 'data' })
    })
    const removed = new Set(w.removed)
    for (const [kind, runs] of [['data', dRuns], ['power', pRuns]] as const) {
      const seen = new Map<string, number>()
      runs.forEach((run, i) => {
        const cap = kind === 'power' ? powerCap : Math.max(1, pixCaps[run.feed] ?? pixCaps[0])
        if (run.cells.length > cap) add('error', `${w.name}: ${kind} run ${i + 1} has ${run.cells.length} panels (max ${cap})`, { wallId: w.id, kind })
        run.cells.forEach((c) => seen.set(key(c), (seen.get(key(c)) ?? 0) + 1))
      })
      let missing = 0, dup = 0
      for (let c = 0; c < w.cols; c++) for (let r = 0; r < w.rows; r++) {
        const k = `${c},${r}`
        if (removed.has(k)) continue
        const n = seen.get(k) ?? 0
        if (!n) missing++
        if (n > 1) dup++
      }
      if (missing) add('error', `${w.name}: ${missing} panel${missing === 1 ? '' : 's'} with no ${kind} connection`, { wallId: w.id, kind })
      if (dup) add('error', `${w.name}: ${dup} panel${dup === 1 ? '' : 's'} on more than one ${kind} run`, { wallId: w.id, kind })
    }
    const panels = w.cols * w.rows - w.removed.length
    const watts = panelWatts(w, p)
    rep.walls.set(w.id, {
      wall: w, panels, pixels: panels * px, resW: w.cols * w.panel.pxW, resH: w.rows * w.panel.pxH,
      widthM: (w.cols * w.panel.widthMM) / 1000, heightM: (w.rows * w.panel.heightMM) / 1000,
      kg: panels * (w.panel.weightKG + (w.extraKgPerPanel ?? 0)), wMax: panels * w.panel.maxWatts, wAvg: panels * w.panel.typWatts,
      dataCaps: caps, dataCap: Math.min(...caps), powerCap, feeds: fs,
      dataRuns: dRuns.map((r, i) => ({ cells: r.cells, feed: r.feed, processorId: fs[r.feed]?.processorId, explicitPort: r.port, portIndex: i, label: `Port ${i + 1}`, pixels: r.cells.length * px, loadPercent: (100 * r.cells.length * px) / Math.max(1, portCapacityPx(w)) })),
      powerRuns: pRuns.map((r) => ({ cells: r.cells, watts: r.cells.length * watts, amps: (r.cells.length * watts) / w.power.voltage, label: '' })),
    })
    for (const f of fs) if (procs.length && !f.processorId && f.cells.size) add('warning', f.tag ? `${w.name} section ${f.tag}: not assigned to a processor` : `${w.name}: not assigned to a processor`, { wallId: w.id })
  }

  // Processors: port allocation (pinned ports first, then the next free one).
  for (const pr of procs) {
    const s = processorSpec(pr.model, pr.customPorts)
    const on = walls.filter((w) => wallProcessorIds(w).includes(pr.id) && rep.walls.has(w.id))
    const ports = new Map<number, PortLoad>()
    const pinned = new Set<number>()
    for (const w of on) for (const r of rep.walls.get(w.id)!.dataRuns) if (r.processorId === pr.id && r.explicitPort != null) pinned.add(r.explicitPort)
    let next = 0
    const slots: CanvasSlot[] = []
    let capMin = Infinity
    for (const w of on) {
      const wr = rep.walls.get(w.id)!
      const cap = portCapacityPx(w, pr)
      capMin = Math.min(capMin, cap)
      const removed = new Set(w.removed)
      for (const f of wr.feeds) {
        if (f.processorId !== pr.id || !f.cells.size) continue
        const pxs = [...f.cells].filter((k) => !removed.has(k)).length * panelPx(w)
        slots.push({ wallId: w.id, feed: f.index, name: f.tag ? `${w.name} ${f.tag}` : w.name, x: f.canvasX, y: f.canvasY, w: (f.c1 - f.c0) * w.panel.pxW, h: (f.r1 - f.r0) * w.panel.pxH, pixels: pxs, c0: f.c0, c1: f.c1, r0: f.r0, r1: f.r1 })
      }
      wr.dataRuns.forEach((r, i) => {
        if (r.processorId !== pr.id) return
        let idx: number
        if (r.explicitPort != null) idx = r.explicitPort
        else { while (pinned.has(next) || ports.has(next)) next++; idx = next++ }
        r.portIndex = idx
        r.label = portLabel(pr, idx)
        r.loadPercent = (100 * r.pixels) / Math.max(1, cap)
        const load = ports.get(idx) ?? { pixels: 0, panels: 0, runs: [] }
        load.pixels += r.pixels; load.panels += r.cells.length; load.runs.push(`${w.name} run ${i + 1}`)
        ports.set(idx, load)
      })
    }
    const cap = capMin === Infinity ? Math.floor(s.portPixels) : capMin
    const needed = ports.size ? Math.max(...ports.keys()) + 1 : 0
    const distrosNeeded = usesDistros(s) ? Math.ceil(needed / s.portsPerDistributor) : 0
    const distrosUsed = usesDistros(s) ? (pr.autoDistros ? Math.max(1, distrosNeeded) : pr.distros) : 0
    let avail = usesDistros(s) ? s.portsPerDistributor * Math.min(distrosUsed, s.trunks) : s.directPorts
    let hardMax = maxPorts(s)
    if (pr.backup) { avail = Math.floor(avail / 2); hardMax = Math.floor(hardMax / 2) }
    const pixelsUsed = slots.reduce((a, x) => a + x.pixels, 0)
    rep.processors.set(pr.id, { processor: pr, spec: s, portCapacity: cap, ports, portsNeeded: needed, portsAvailable: avail, hardMax, distrosNeeded, distrosUsed, pixelsUsed, wallIds: on.map((w) => w.id), slots })
    const o = { processorId: pr.id }
    for (const [idx, load] of [...ports].sort((a, b) => a[0] - b[0])) {
      if (load.pixels > cap) add('error', `Port ${portLabel(pr, idx)}: ${fmtN(load.pixels)} px exceeds port capacity ${fmtN(cap)} px`, o)
      if (load.runs.length > 1) add('warning', `Port ${portLabel(pr, idx)}: shared by ${load.runs.length} runs`, o)
    }
    if (needed > hardMax) add('error', `${pr.name}: needs ${needed} ports; ${s.name} supports ${hardMax}${usesDistros(s) ? ` (${s.trunks} ${s.distributorName}s)` : ''}${pr.backup ? ' with backup' : ''}`, o)
    else if (needed > avail) add('error', `${pr.name}: needs ${needed} ports but only ${avail} available — add ${usesDistros(s) ? `${s.distributorName} ${distroName(pr, distrosUsed)}` : 'ports'}`, o)
    if (pixelsUsed > s.maxPixels) add('error', `${pr.name}: pixel load ${fmtN(pixelsUsed)} exceeds ${s.name} capacity ${fmtN(s.maxPixels)}`, o)
    if (pr.inputW > s.maxInputW || pr.inputH > s.maxInputH) add('error', `${pr.name}: input ${pr.inputW}×${pr.inputH} exceeds ${s.name} max ${s.maxInputW}×${s.maxInputH}`, o)
    for (const r of slots) if (r.x < 0 || r.y < 0 || r.x + r.w > pr.inputW || r.y + r.h > pr.inputH) add('error', `${r.name}: canvas ${r.w}×${r.h} at ${r.x},${r.y} falls outside ${pr.name}'s input ${pr.inputW}×${pr.inputH}`, { wallId: r.wallId, processorId: pr.id })
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], b = slots[j]
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) add('warning', `${a.name} and ${b.name} overlap on ${pr.name}'s input canvas (mirrored content)`, o)
    }
    if (!pr.serverId && (p.ledServers?.length ?? 0) > 0) add('info', `${pr.name}: no media server output assigned`, o)
  }

  // Media servers
  for (const sv of p.ledServers ?? []) {
    const fd = new Map<number, string[]>()
    for (const pr of procs) {
      if (pr.serverId !== sv.id) continue
      const oi = pr.serverOutput ?? 0
      const out = sv.outputs[oi]
      if (!out) { add('error', `${pr.name}: ${sv.name} has no output ${oi + 1}`, { processorId: pr.id }); continue }
      if (pr.inputW > out.w || pr.inputH > out.h) add('error', `${pr.name}: input ${pr.inputW}×${pr.inputH} larger than ${sv.name} output ${oi + 1} (${out.w}×${out.h})`, { processorId: pr.id })
      const rates = [...new Set((rep.processors.get(pr.id)?.wallIds ?? []).map((id) => rep.walls.get(id)!.wall.data.frameRate))]
      for (const fr of rates) if (Math.abs(out.hz - fr) > 0.01) add('warning', `${sv.name} output ${oi + 1} runs at ${fmtHz(out.hz)} Hz but walls on ${pr.name} are ${fmtHz(fr)} Hz`, { processorId: pr.id })
      fd.set(oi, [...(fd.get(oi) ?? []), pr.id])
    }
    for (const [o, ids] of fd) if (ids.length > 1) add('info', `${sv.name} output ${o + 1} feeds ${ids.length} processors (needs a splitter / DA; identical canvas)`)
    if (sv.outputs.length > sv.mosaicCols * sv.mosaicRows) add('warning', `${sv.name}: mosaic grid ${sv.mosaicCols}×${sv.mosaicRows} is smaller than its ${sv.outputs.length} outputs`)
    const cells = mosaic(sv)
    rep.servers.set(sv.id, { server: sv, feeds: fd, cells, canvasW: Math.max(0, ...cells.map((c) => c.x + c.w)), canvasH: Math.max(0, ...cells.map((c) => c.y + c.h)) })
  }

  // Power: label circuits CODE-Cn and balance phases round-robin across the whole set.
  let ci = 0
  for (const w of walls) {
    const wr = rep.walls.get(w.id)
    if (!wr) continue
    const legs = w.power.voltage === 208 ? ['L1-L2', 'L2-L3', 'L3-L1'] : ['L1', 'L2', 'L3']
    wr.powerRuns.forEach((r, i) => {
      r.label = `${wallCode(w)}-C${i + 1}`
      if (st.threePhase) {
        const leg = legs[ci % 3]
        r.phase = leg
        for (const l of leg.split('-')) rep.totals.lineAmps[l] = (rep.totals.lineAmps[l] ?? 0) + r.amps
      }
      if (r.amps > w.power.circuitAmps * st.derate + 1e-6) add('error', `${w.name} ${r.label}: ${r.amps.toFixed(1)} A exceeds ${w.power.circuitAmps} A × ${Math.round(st.derate * 100)}%`, { wallId: w.id, kind: 'power' })
      ci++
    })
  }
  for (const wr of rep.walls.values()) {
    const t = rep.totals
    t.panels += wr.panels; t.pixels += wr.pixels; t.kg += wr.kg; t.wMax += wr.wMax; t.wAvg += wr.wAvg
    t.circuits += wr.powerRuns.length; t.dataRuns += wr.dataRuns.length
  }
  if (st.threePhase) {
    const leg = Math.max(0, ...Object.values(rep.totals.lineAmps))
    rep.totals.feeder = FEEDERS.find((a) => a * 0.8 >= leg)
  }
  const rank = { error: 0, warning: 1, info: 2 }
  rep.issues.sort((a, b) => rank[a.level] - rank[b.level])
  return rep
}

/** Processor models that could carry this processor's load on their own. */
export function modelsThatFit(p: Project, pr: ProcReport): LedProcessorSpec[] {
  const walls = pr.wallIds.map((id) => p.ledWalls!.find((w) => w.id === id)!).filter(Boolean)
  return LED_PROCESSORS.filter((s) => {
    if (s.key === 'custom') return false
    const alt = { ...pr.processor, model: s.key, portPixelsOverride: 0 }
    const cap = Math.min(...walls.map((w) => portCapacityPx(w, alt)), Infinity)
    const need = [...pr.ports.values()].reduce((a, l) => a + Math.ceil(l.pixels / Math.max(1, cap)), 0)
    return need <= (pr.processor.backup ? Math.floor(maxPorts(s) / 2) : maxPorts(s)) && pr.pixelsUsed <= s.maxPixels && pr.processor.inputW <= s.maxInputW && pr.processor.inputH <= s.maxInputH
  })
}

/** Lays each processor's walls out left → right, wrapping rows, on its input canvas. */
export function autoPack(p: Project, processorId: string) {
  const rep = ledReport(p)
  const pr = rep.processors.get(processorId)
  if (!pr) return
  let x = 0, y = 0, rowH = 0
  for (const s of [...pr.slots].sort((a, b) => b.h - a.h)) {
    if (x > 0 && x + s.w > pr.processor.inputW) { x = 0; y += rowH; rowH = 0 }
    const w = p.ledWalls?.find((q) => q.id === s.wallId)
    if (w) setFeedCanvas(w, s.feed, x, y)
    x += s.w; rowH = Math.max(rowH, s.h)
  }
}

// MARK: Comp (the media-server composition content is built at)

export interface CompRect { wallId: string; x: number; y: number; w: number; h: number; placed: boolean }
export interface CompSlice { name: string; wallId: string; feed: number; compX: number; compY: number; w: number; h: number; processor: string; server: string; output?: number; desktopX?: number; desktopY?: number; outputX: number; outputY: number }

/** Unrolled stage layout: headers above, wings beside their wall; groups left → right, bottom-aligned. */
export function stageLayout(p: Project, rep: LedReport): Map<string, { x: number; y: number }> {
  const walls = p.ledWalls ?? []
  const pos = new Map<string, { x: number; y: number }>()
  const size = (id: string) => { const r = rep.walls.get(id); return r ? { w: r.resW, h: r.resH } : { w: 0, h: 0 } }
  const seen = new Set<string>()
  const place = (w: LedWall, x: number, y: number) => {
    if (seen.has(w.id) || !rep.walls.has(w.id)) return
    seen.add(w.id)
    pos.set(w.id, { x, y })
    const wr = rep.walls.get(w.id)!
    for (const c of walls) {
      if (c.attach?.wallId !== w.id) continue
      const cs = size(c.id), a = c.attach
      if (a.edge === 'top') place(c, x + Math.round(a.offset) * w.panel.pxW, y - cs.h)
      else {
        const up = Math.round(((a.offset * 1000) / w.panel.heightMM) * w.panel.pxH)
        place(c, a.edge === 'right' ? x + wr.resW : x - cs.w, y + wr.resH - cs.h - up)
      }
    }
  }
  const roots = walls.filter((w) => !w.attach || !walls.some((q) => q.id === w.attach!.wallId))
  let cursor = 0
  for (const root of roots) {
    const before = new Set(pos.keys())
    place(root, 0, 0)
    const group = [...pos].filter(([k]) => !before.has(k))
    if (!group.length) continue
    const minX = Math.min(...group.map(([, v]) => v.x)), maxX = Math.max(...group.map(([k, v]) => v.x + size(k).w)), maxY = Math.max(...group.map(([k, v]) => v.y + size(k).h))
    for (const [k, v] of group) pos.set(k, { x: v.x - minX + cursor, y: v.y - maxY })
    cursor += maxX - minX
  }
  const minY = Math.min(0, ...[...pos.values()].map((v) => v.y))
  for (const [k, v] of pos) pos.set(k, { x: v.x, y: v.y - minY })
  for (const w of walls) if (!pos.has(w.id)) { pos.set(w.id, { x: cursor, y: 0 }); cursor += size(w.id).w }
  return pos
}

export function compRects(p: Project, rep = ledReport(p)): CompRect[] {
  const auto = stageLayout(p, rep)
  return (p.ledWalls ?? []).flatMap((w) => {
    const wr = rep.walls.get(w.id)
    if (!wr || w.comp?.hidden) return []
    const at = w.comp ? { x: w.comp.x, y: w.comp.y } : auto.get(w.id) ?? { x: 0, y: 0 }
    return [{ wallId: w.id, x: at.x, y: at.y, w: wr.resW, h: wr.resH, placed: !!w.comp }]
  })
}

export const compFit = (rs: CompRect[]) => ({ w: Math.max(1, ...rs.map((r) => r.x + r.w)), h: Math.max(1, ...rs.map((r) => r.y + r.h)) })

/** Comp → output slices: one per wall section (split walls give one per processor). */
export function compSlices(p: Project, rep = ledReport(p)): CompSlice[] {
  const out: CompSlice[] = []
  for (const r of compRects(p, rep)) {
    const wr = rep.walls.get(r.wallId)!
    const w = wr.wall
    for (const f of wr.feeds) {
      if (!f.cells.size) continue
      const pr = p.ledProcessors?.find((x) => x.id === f.processorId)
      const sv = pr ? p.ledServers?.find((x) => x.id === pr.serverId) : undefined
      const cell = sv ? rep.servers.get(sv.id)?.cells.find((c) => c.index === (pr!.serverOutput ?? 0)) : undefined
      out.push({
        name: f.tag ? `${w.name} ${f.tag}` : w.name, wallId: w.id, feed: f.index,
        compX: r.x + f.c0 * w.panel.pxW, compY: r.y + f.r0 * w.panel.pxH, w: (f.c1 - f.c0) * w.panel.pxW, h: (f.r1 - f.r0) * w.panel.pxH,
        processor: pr?.name ?? '—', server: sv?.name ?? '—', output: cell ? cell.index + 1 : undefined,
        desktopX: cell ? cell.x + f.canvasX : undefined, desktopY: cell ? cell.y + f.canvasY : undefined, outputX: f.canvasX, outputY: f.canvasY,
      })
    }
  }
  return out
}

export function slicesCSV(p: Project): string {
  const q = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const rows = [['Slice', 'Comp X', 'Comp Y', 'Width', 'Height', 'Processor', 'Server', 'Output', 'Desktop X', 'Desktop Y', 'Output X', 'Output Y']]
  for (const s of compSlices(p)) rows.push([s.name, s.compX, s.compY, s.w, s.h, s.processor, s.server, s.output ?? '', s.desktopX ?? '', s.desktopY ?? '', s.outputX, s.outputY].map(String))
  return rows.map((r) => r.map(q).join(',')).join('\n') + '\n'
}

// MARK: Structure (curves, hinges)

/** Hinge angle for a curve radius (degrees) and back. Positive = concave. */
export const angleForRadius = (r: number, panelW: number) => (2 * Math.asin(Math.min(1, panelW / (2 * r))) * 180) / Math.PI
export const radiusForAngle = (a: number, panelW: number) => (a === 0 ? Infinity : panelW / (2 * Math.sin((Math.abs(a) * Math.PI) / 360)))
export const ANGLE_PRESETS = [-15, -10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10, 15]

/** Keeps the hinge lists as long as the grid needs (cols-1 / rows-1). */
export function fitAngles(w: LedWall) {
  const fit = (a: number[] | undefined, n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => a?.[i] ?? 0)
  if (w.colAngles) w.colAngles = fit(w.colAngles, w.cols - 1)
  if (w.rowAngles) w.rowAngles = fit(w.rowAngles, w.rows - 1)
}

/** Top-down plan of the wall's bottom edge (x right, z toward the audience), metres. */
export function planPoints(w: LedWall): { x: number; z: number }[] {
  const pw = w.panel.widthMM / 1000
  const pts = [{ x: 0, z: 0 }]
  let ang = 0
  for (let c = 0; c < w.cols; c++) {
    const last = pts[pts.length - 1]
    pts.push({ x: last.x + pw * Math.cos(ang), z: last.z + pw * Math.sin(ang) })
    ang += (((w.colAngles?.[c] ?? 0) * Math.PI) / 180)
  }
  return pts
}

/** Side section of the left edge (z toward the audience, y up), metres. */
export function sectionPoints(w: LedWall): { z: number; y: number }[] {
  const ph = w.panel.heightMM / 1000
  const pts = [{ z: 0, y: 0 }]
  let ang = 0
  for (let r = 0; r < w.rows; r++) {
    const last = pts[pts.length - 1]
    pts.push({ z: last.z + ph * Math.sin(ang), y: last.y + ph * Math.cos(ang) })
    // rowAngles run bottom → top
    ang += (((w.rowAngles?.[r] ?? 0) * Math.PI) / 180)
  }
  return pts
}

export const isCurved = (w: LedWall) => (w.colAngles ?? []).some((a) => a !== 0) || (w.rowAngles ?? []).some((a) => a !== 0)
