import { applyBoxes, autoLayout, layoutView, nodeGeom, tidyWithBoxes, viewsOf, type Project } from '@core/index'
import { useStore } from '../store'

export { nodeGeom }

/**
 * Re-arranges the diagram by signal flow (right-click ▸ Tidy Up): sources on
 * the left, destinations on the right, rows ordered so wires cross as little
 * as possible. Group boxes are kept: each box is tidied inside, then boxes and
 * loose devices are arranged as blocks and every box is resized to fit. On a
 * page only that page's devices move; on All Pages each page stays together as
 * one block. With several devices selected, only those move.
 */
export function tidyDiagram(opts: { selectionOnly?: boolean } = {}) {
  const s = useStore.getState()
  const sel = opts.selectionOnly && s.selection.length > 1 ? new Set<string>(s.selection) : undefined
  if (s.diagramView) {
    // A signal view has its own layout.
    let n = 0
    s.apply(sel ? 'Tidy Selection' : 'Tidy Up', (d: Project) => { n = layoutView(d, s.diagramView!, nodeGeom, { only: sel }) })
    useStore.setState({ fitRequest: useStore.getState().fitRequest + 1 })
    return n
  }
  const page = s.diagramPage
  const onPage = page ? new Set(s.project.equipment.filter((e) => e.groupId === page).map((e) => e.id as string)) : undefined
  const only = sel ?? onPage
  const pages = !page && s.project.equipment.some((e) => e.groupId)
  let boxes: ReturnType<typeof tidyWithBoxes>['boxes'] = new Map()
  let pos: Map<string, { x: number; y: number }>
  if (pages) pos = autoLayout(s.project, nodeGeom, { only, keepGroups: true })
  else {
    const scoped = page ? { ...s.project, equipment: s.project.equipment.filter((e) => e.groupId === page) } : s.project
    const r = tidyWithBoxes(scoped, nodeGeom, { only, scope: { page: page ?? null, view: null }, viewIds: new Set(viewsOf(s.project).map((v) => v.id)) })
    pos = r.positions; boxes = r.boxes
  }
  if (!pos.size) return 0
  s.apply(sel ? 'Tidy Selection' : 'Tidy Up', (d: Project) => {
    for (const e of d.equipment) { const p = pos.get(e.id); if (p) e.position = p }
    applyBoxes(d, boxes)
  })
  useStore.setState({ fitRequest: useStore.getState().fitRequest + 1 })
  return pos.size
}
