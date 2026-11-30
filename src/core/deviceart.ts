// Real panel drawings for particular devices (from the manufacturer's DXF), drawn on the rack
// elevation and the rack view in place of the generic box. Cards fitted in the device's slots are
// drawn into it too (a card without artwork shows as a blank plate with its model name).

import type { EquipmentInstance } from './model'
import { cardByKey } from './cards'
import { ULTRIX_NS_FR2_ART } from './faces/ultrixNsFr2'

export interface DeviceArt {
  /** Drawing size in its own units (inches). */
  w: number
  h: number
  /** SVG content to place in a w × h box (strokes only; fill it white behind). */
  inner: string
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** The drawing for this device, if there is one. */
export function deviceArt(eq: EquipmentInstance): DeviceArt | null {
  if (eq.product.manufacturer === 'Ross Video' && eq.product.model === 'Ultrix FR2') return ultrixFr2(eq)
  return null
}

function ultrixFr2(eq: EquipmentInstance): DeviceArt {
  const A = ULTRIX_NS_FR2_ART
  const parts = [`<path d="${A.frame}"/>`]
  A.slots.forEach((s, i) => {
    const key = eq.cards?.[String(i + 1)]
    const art = key ? A.cards[key] : undefined
    if (art) { parts.push(`<g transform="translate(${s.x} ${s.y})"><path d="${art}"/></g>`); return }
    // Empty, or a card we have no drawing for: a blank plate (named for the card when there is one).
    const by = s.y + (A.card.h - A.blankH)
    parts.push(`<g transform="translate(${s.x} ${by})"><path d="${A.blank}"/></g>`)
    const card = cardByKey(key)
    if (card) parts.push(`<text x="${s.x + A.card.w / 2}" y="${by + A.blankH / 2}" font-family="Arial, Helvetica, sans-serif" font-size="0.2" text-anchor="middle" dominant-baseline="middle" fill="#111" stroke="none">${esc(card.model)}</text>`)
  })
  return {
    w: A.w, h: A.h,
    inner: `<g fill="none" stroke="#111" stroke-width="0.008" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</g>`,
  }
}

/** Stand-alone SVG (rack view on screen). */
export function deviceArtSVG(eq: EquipmentInstance): string {
  const a = deviceArt(eq)
  return a ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${a.w} ${a.h}" preserveAspectRatio="none"><rect width="${a.w}" height="${a.h}" fill="#fff"/>${a.inner}</svg>` : ''
}
