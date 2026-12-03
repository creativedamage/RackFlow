import { create } from 'zustand'
import { syncLedDiagram, type LedProcessor, type LedServer, type LedWall, type Project } from '@core/index'
import { useStore } from '../store'

export type LedTab = 'map' | 'procmap' | 'comp' | 'resources'
export type LedLayer = 'data' | 'power' | 'processors' | 'structure'
export type LedFocus = { kind: 'wall' } | { kind: 'processor'; id: string } | { kind: 'server'; id: string } | { kind: 'settings' }

interface LedUIState {
  tab: LedTab
  layer: LedLayer
  focus: LedFocus
  /** Custom-run editing: the run strokes add to (0-based). */
  run: number
  /** Processor paint brush (processor id; '' = the wall's own processor). */
  brush: string
  rear: boolean
  editShape: boolean
  /** Processor shown on the Processor Map. */
  mapProc: string | null
  set: (p: Partial<LedUIState>) => void
}

export const useLedUI = create<LedUIState>((set) => ({
  tab: 'map', layer: 'data', focus: { kind: 'wall' }, run: 0, brush: '', rear: false, editShape: false, mapProc: null,
  set: (p) => set(p),
}))

/** One undo step on the LED plan; the wiring diagram follows. */
export function ledApply(label: string, fn: (d: Project) => void) {
  useStore.getState().apply(label, (d) => { fn(d); syncLedDiagram(d) })
}
export function updateWall(id: string, label: string, fn: (w: LedWall, d: Project) => void) {
  ledApply(label, (d) => { const w = d.ledWalls?.find((x) => x.id === id); if (w) fn(w, d) })
}
export function updateProc(id: string, label: string, fn: (pr: LedProcessor, d: Project) => void) {
  ledApply(label, (d) => { const x = d.ledProcessors?.find((q) => q.id === id); if (x) fn(x, d) })
}
export function updateServer(id: string, label: string, fn: (s: LedServer, d: Project) => void) {
  ledApply(label, (d) => { const x = d.ledServers?.find((q) => q.id === id); if (x) fn(x, d) })
}

export function downloadBlob(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/** Renders a pixel-unit SVG to a PNG and downloads it. */
export async function downloadPNG(name: string, img: { svg: string; w: number; h: number }) {
  const el = new Image()
  el.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(img.svg)}`
  await el.decode()
  const c = document.createElement('canvas')
  c.width = img.w; c.height = img.h
  c.getContext('2d')!.drawImage(el, 0, 0, img.w, img.h)
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
  if (blob) downloadBlob(name, blob)
}
