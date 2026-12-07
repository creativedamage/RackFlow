// Tidy Up that respects the group boxes drawn on the diagram: each box is tidied
// inside by signal flow, then the boxes (and loose devices) are laid out as blocks
// by signal flow, and every box is resized round what's in it.

import { autoLayout, GROUP_PAD, GROUP_LABEL, type NodeGeom } from './autolayout'
import { clusterMembership, clustersOf } from './clusters'
import type { CanvasPoint, EquipmentInstance, Project } from './model'

export interface TidyResult {
  positions: Map<string, CanvasPoint>
  boxes: Map<string, { x: number; y: number; w: number; h: number }>
}

/**
 * `p` is the drawing as shown (a view's stand-alone project, or the real one).
 * Positions are for the devices in `only` (default all); `shift` moves a device's
 * layout box left of its card (room for flags drawn beside its ports).
 */
export function tidyWithBoxes(
  p: Project,
  geom: (e: EquipmentInstance) => NodeGeom,
  opts: { only?: ReadonlySet<string>; scope: { page: string | null; view: string | null }; viewIds: Set<string>; shift?: (id: string) => number },
): TidyResult {
  const shift = opts.shift ?? (() => 0)
  const movable = new Set(p.equipment.filter((e) => !opts.only || opts.only.has(e.id)).map((e) => e.id as string))
  const member = clusterMembership(p, p.equipment, opts.scope, opts.viewIds)
  // Working copy in layout coordinates.
  const work: Project = {
    ...p,
    equipment: p.equipment.map((e) => ({ ...e, position: { x: e.position.x - shift(e.id), y: e.position.y }, groupId: undefined })),
    groups: [],
  }
  const byId = new Map(work.equipment.map((e) => [e.id as string, e]))

  // 1. Inside each box.
  const inBox = new Map<string, string[]>()
  for (const id of movable) { const c = member.get(id); if (c) inBox.set(c, [...(inBox.get(c) ?? []), id]) }
  for (const ids of inBox.values()) {
    if (ids.length < 2) continue
    const pos = autoLayout(work, geom, { only: new Set(ids), keepGroups: false })
    for (const [id, at] of pos) byId.get(id)!.position = at
  }

  // 2. Boxes and loose devices as blocks.
  for (const [c, ids] of inBox) for (const id of ids) byId.get(id)!.groupId = `box:${c}` as never
  const pos = autoLayout(work, geom, { only: movable, keepGroups: true, fixedGroups: true })
  for (const [id, at] of pos) byId.get(id)!.position = at

  const positions = new Map<string, CanvasPoint>()
  for (const id of movable) { const e = byId.get(id)!; positions.set(id, { x: e.position.x + shift(id), y: e.position.y }) }

  // 3. Each box round its devices (including any that weren't moved).
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>()
  for (const c of clustersOf(p)) {
    const ms = work.equipment.filter((e) => member.get(e.id) === c.id)
    if (!ms.length || !ms.some((e) => movable.has(e.id))) continue
    const x0 = Math.min(...ms.map((e) => e.position.x)), y0 = Math.min(...ms.map((e) => e.position.y))
    const x1 = Math.max(...ms.map((e) => e.position.x + geom(e).width)), y1 = Math.max(...ms.map((e) => e.position.y + geom(e).height))
    boxes.set(c.id, { x: Math.round(x0 - GROUP_PAD), y: Math.round(y0 - GROUP_PAD - GROUP_LABEL), w: Math.round(x1 - x0 + GROUP_PAD * 2), h: Math.round(y1 - y0 + GROUP_PAD * 2 + GROUP_LABEL) })
  }
  return { positions, boxes }
}

/** Writes new box rectangles onto the project's clusters. */
export function applyBoxes(p: Project, boxes: TidyResult['boxes']) {
  for (const c of clustersOf(p)) { const b = boxes.get(c.id); if (b) Object.assign(c, b) }
}
