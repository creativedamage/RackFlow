import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { addCluster, addEquipment, BUILT_IN_PRODUCTS, clusterMembership, clusterRect, clustersOf, layoutView, newProject, nodeGeom, tidyWithBoxes, untangle, viewProject, viewsOf, wireCrossings, type Project } from './index'

describe('wires never cross', () => {
  it('finds crossings and takes out the wire in the most of them', () => {
    const paths = new Map([
      ['h1', [{ x: 0, y: 50 }, { x: 200, y: 50 }]],
      ['h2', [{ x: 0, y: 80 }, { x: 200, y: 80 }]],
      ['v', [{ x: 100, y: 0 }, { x: 100, y: 120 }]],
      ['clear', [{ x: 300, y: 0 }, { x: 300, y: 120 }]],
    ])
    expect(wireCrossings(paths)).toHaveLength(2)
    expect([...untangle(paths)]).toEqual(['v'])
  })

  it('touching at an end is not a crossing', () => {
    const paths = new Map([
      ['a', [{ x: 0, y: 50 }, { x: 100, y: 50 }]],
      ['b', [{ x: 100, y: 50 }, { x: 100, y: 120 }]],
    ])
    expect(wireCrossings(paths)).toHaveLength(0)
  })

  it('Tidy keeps devices in their group boxes and resizes the boxes', () => {
    const p = newProject()
    const prod = (id: string) => BUILT_IN_PRODUCTS.find((x) => x.key === id)!
    const a = addEquipment(p, prod('generic.amp.4ch'), { x: 0, y: 0 })
    const b = addEquipment(p, prod('generic.amp.4ch'), { x: 60, y: 900 })
    const c = addEquipment(p, prod('generic.dsp.12x8'), { x: 2000, y: 0 })
    const box = addCluster(p, { x: -40, y: -60, w: 600, h: 1400 }, null, 'Amps')
    const { positions, boxes } = tidyWithBoxes(p, nodeGeom, { scope: { page: null, view: null }, viewIds: new Set() })
    expect(positions.size).toBe(3)
    for (const e of p.equipment) e.position = positions.get(e.id)!
    Object.assign(box, boxes.get(box.id))
    const m = clusterMembership(p, p.equipment, { page: null, view: null }, new Set())
    expect(m.get(a.id)).toBe(box.id); expect(m.get(b.id)).toBe(box.id); expect(m.get(c.id)).toBeUndefined()
  })

  const real = '/mnt/user-data/uploads/Documents/Cool-Church_ProductionSuite_CreativeStudio_Digico.rackflow'
  it.runIf(existsSync(real))('Tidy Up on a real project keeps every box and its devices together', () => {
    const p = JSON.parse(readFileSync(real, 'utf8')) as Project
    const ids = new Set(viewsOf(p).map((v) => v.id))
    for (const v of viewsOf(p)) {
      const before = clusterMembership(p, viewProject(p, v).equipment, { page: null, view: v.id }, ids)
      layoutView(p, v.id, nodeGeom)
      const after = clusterMembership(p, viewProject(p, v).equipment, { page: null, view: v.id }, ids)
      for (const [id, c] of before) expect(after.get(id), `${v.name}`).toBe(c)
      // Boxes with devices don't overlap each other.
      const rs = clustersOf(p).filter((c) => c.scope === v.id && [...after.values()].includes(c.id)).map((c) => clusterRect(p, c))
      for (const r of rs) for (const q of rs) if (r !== q) expect(r.x + r.w <= q.x || q.x + q.w <= r.x || r.y + r.h <= q.y || q.y + q.h <= r.y, v.name).toBe(true)
    }
  })
})
