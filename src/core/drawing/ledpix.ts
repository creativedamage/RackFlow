// Pixel-exact images for the media server and processors (1 SVG unit = 1 px):
// the processor input map, the content-comp mask (white = LED), and a
// labelled comp template to build content on.

import type { Project } from '../model'
import { compFit, compRects, ledReport, ledSettings } from '../ledplan'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const svgDoc = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`
const label = (x: number, y: number, size: number, s: string, fill = '#fff', weight = 'bold') =>
  `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="middle" dominant-baseline="middle" fill="${fill}">${esc(s)}</text>`

/** Processor input canvas: each wall section where the processor maps it, panel grid and names. */
export function processorMapSVG(p: Project, processorId: string): { svg: string; w: number; h: number } | null {
  const rep = ledReport(p)
  const r = rep.processors.get(processorId)
  if (!r) return null
  const { inputW: W, inputH: H } = r.processor
  const parts = [`<rect width="${W}" height="${H}" fill="#111"/>`]
  for (const s of r.slots) {
    const w = p.ledWalls?.find((q) => q.id === s.wallId)
    if (!w) continue
    const color = w.color ?? '#4F8CFF'
    parts.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${color}" fill-opacity="0.55" stroke="${color}" stroke-width="2"/>`)
    const removed = new Set(w.removed)
    for (let c = s.c0; c < s.c1; c++) for (let rr = s.r0; rr < s.r1; rr++) {
      const x = s.x + (c - s.c0) * w.panel.pxW, y = s.y + (rr - s.r0) * w.panel.pxH
      const inFeed = rep.walls.get(w.id)?.feeds[s.feed]?.cells.has(`${c},${rr}`)
      if (!inFeed) { parts.push(`<rect x="${x}" y="${y}" width="${w.panel.pxW}" height="${w.panel.pxH}" fill="#111"/>`); continue }
      parts.push(`<rect x="${x}" y="${y}" width="${w.panel.pxW}" height="${w.panel.pxH}" fill="${removed.has(`${c},${rr}`) ? '#000' : 'none'}" stroke="#000" stroke-opacity="0.45" stroke-width="1"/>`)
    }
    const fs = Math.max(12, Math.min(s.w / 12, s.h / 5, 72))
    parts.push(label(s.x + s.w / 2, s.y + s.h / 2 - fs * 0.6, fs, s.name.toUpperCase()))
    parts.push(label(s.x + s.w / 2, s.y + s.h / 2 + fs * 0.6, fs * 0.6, `${s.w}×${s.h} @ ${s.x},${s.y}`, '#fff', 'normal'))
  }
  return { svg: svgDoc(W, H, parts.join('')), w: W, h: H }
}

function compSize(p: Project) {
  const st = ledSettings(p)
  return { w: st.compW, h: st.compH }
}

/** Mask: black comp, white where there are LED panels (cut-outs stay black). */
export function compMaskSVG(p: Project): { svg: string; w: number; h: number } {
  const rep = ledReport(p)
  const { w: W, h: H } = compSize(p)
  const parts = [`<rect width="${W}" height="${H}" fill="#000"/>`]
  for (const r of compRects(p, rep)) {
    const w = p.ledWalls!.find((q) => q.id === r.wallId)!
    const removed = new Set(w.removed)
    for (let c = 0; c < w.cols; c++) for (let rr = 0; rr < w.rows; rr++) {
      if (removed.has(`${c},${rr}`)) continue
      parts.push(`<rect x="${r.x + c * w.panel.pxW}" y="${r.y + rr * w.panel.pxH}" width="${w.panel.pxW}" height="${w.panel.pxH}" fill="#fff"/>`)
    }
  }
  return { svg: svgDoc(W, H, parts.join('')), w: W, h: H }
}

/** Template: each wall in its colour with the panel grid, panel numbers, name and resolution. */
export function compTemplateSVG(p: Project): { svg: string; w: number; h: number } {
  const rep = ledReport(p)
  const { w: W, h: H } = compSize(p)
  const parts = [`<rect width="${W}" height="${H}" fill="#202124"/>`]
  for (const r of compRects(p, rep)) {
    const w = p.ledWalls!.find((q) => q.id === r.wallId)!
    const color = w.color ?? '#4F8CFF'
    const removed = new Set(w.removed)
    const fsP = Math.max(8, Math.min(w.panel.pxW, w.panel.pxH) / 6)
    for (let c = 0; c < w.cols; c++) for (let rr = 0; rr < w.rows; rr++) {
      const x = r.x + c * w.panel.pxW, y = r.y + rr * w.panel.pxH
      if (removed.has(`${c},${rr}`)) { parts.push(`<rect x="${x}" y="${y}" width="${w.panel.pxW}" height="${w.panel.pxH}" fill="#000"/>`); continue }
      parts.push(`<rect x="${x}" y="${y}" width="${w.panel.pxW}" height="${w.panel.pxH}" fill="${color}" fill-opacity="${(c + rr) % 2 ? 0.75 : 0.55}" stroke="#000" stroke-opacity="0.5"/>`)
      parts.push(label(x + w.panel.pxW / 2, y + w.panel.pxH / 2, fsP, `${c + 1}·${w.rows - rr}`, '#fff', 'normal'))
    }
    // Diagonals help spot scaling / offset errors on the wall.
    parts.push(`<line x1="${r.x}" y1="${r.y}" x2="${r.x + r.w}" y2="${r.y + r.h}" stroke="#fff" stroke-opacity="0.35" stroke-width="2"/><line x1="${r.x + r.w}" y1="${r.y}" x2="${r.x}" y2="${r.y + r.h}" stroke="#fff" stroke-opacity="0.35" stroke-width="2"/>`)
    parts.push(`<rect x="${r.x + 1}" y="${r.y + 1}" width="${r.w - 2}" height="${r.h - 2}" fill="none" stroke="#fff" stroke-width="2"/>`)
    const fs = Math.max(14, Math.min(r.w / 10, r.h / 5, 96))
    parts.push(label(r.x + r.w / 2, r.y + r.h / 2 - fs * 0.55, fs, w.name.toUpperCase()))
    parts.push(label(r.x + r.w / 2, r.y + r.h / 2 + fs * 0.6, fs * 0.55, `${r.w}×${r.h} @ ${r.x},${r.y}`, '#fff', 'normal'))
  }
  return { svg: svgDoc(W, H, parts.join('')), w: W, h: H }
}

/** The smallest comp that holds every wall. */
export const compNeeded = (p: Project) => compFit(compRects(p))
