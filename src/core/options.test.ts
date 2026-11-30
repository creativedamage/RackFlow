import { expect, it } from 'vitest'
import {
  addEquipment, addRack, BUILT_IN_PRODUCTS, cableSpec, connect, createAlternate, defaultRackPrint, hasOptions, keepOnlyOption,
  newProject, rackElevationSheets, RackLayout, setCard, switchOption, audit, type Project,
} from './index'

const prod = (model: string) => BUILT_IN_PRODUCTS.find((x) => x.model === model)!
const portOf = (p: Project, eqId: string, pred: (label: string, dir: string) => boolean) => p.equipment.find((e) => e.id === eqId)!.product.ports.find((x) => pred(x.label, x.direction))!

it('A/B options: KUMO (A) and Ultrix (B) share the rest of the design; wiring carries over by port number', () => {
  const p = newProject()
  const rack = addRack(p); rack.spec.rackUnits = 12
  const kumo = addEquipment(p, prod('KUMO 1616-12G'), { x: 0, y: 0 })
  kumo.rackPlacement = { rack: rack.id, startUnit: 5, face: 'front' }
  const atem = addEquipment(p, prod('ATEM Television Studio 4K8'), { x: 400, y: 0 })
  const sdiIn = (eq: string, n: number) => p.equipment.find((e) => e.id === eq)!.product.ports.filter((x) => x.direction === 'input' && x.signals[0]?.startsWith('sdi'))[n - 1]
  const sdiOut = (eq: string, n: number) => p.equipment.find((e) => e.id === eq)!.product.ports.filter((x) => x.direction === 'output' && x.signals[0]?.startsWith('sdi'))[n - 1]
  // KUMO Out 3 → ATEM In 1; ATEM Out 1 → KUMO In 5; ATEM↔ATEM-only cable stays shared.
  const c1 = connect(p, { equipment: kumo.id, port: sdiOut(kumo.id, 3).id }, { equipment: atem.id, port: sdiIn(atem.id, 1).id })
  const c2 = connect(p, { equipment: atem.id, port: sdiOut(atem.id, 1).id }, { equipment: kumo.id, port: sdiIn(kumo.id, 5).id })
  expect(c1.allowed && c2.allowed).toBe(true)
  const sharedCount = p.cables.length

  const r = createAlternate(p, kumo.id, prod('Ultrix FR2'), { a: 'KUMO', b: 'Ultrix' })!
  expect(hasOptions(p)).toBe(true)
  expect(p.options!.map((o) => o.name)).toEqual(['KUMO', 'Ultrix'])
  // Showing B: the Ultrix is here, the KUMO is put aside, the ATEM is shared.
  expect(p.equipment.some((e) => e.id === kumo.id)).toBe(false)
  expect(p.equipment.some((e) => e.id === atem.id)).toBe(true)
  const ux = p.equipment.find((e) => e.id === r.device.id)!
  expect(ux.rackPlacement).toMatchObject({ rack: rack.id, startUnit: 5 })
  expect(r.moved.length).toBe(2)
  expect(r.left.length).toBe(0)
  // Same port numbers: Out 3 → ATEM In 1, ATEM Out 1 → In 5; the cable type follows (SDI to Mini-SDI).
  const toAtem = p.cables.find((c) => c.from.equipment === ux.id)!
  expect(ux.product.ports.find((x) => x.id === toAtem.from.port)!.label).toBe('SDI Out 3')
  const fromAtem = p.cables.find((c) => c.to.equipment === ux.id)!
  expect(ux.product.ports.find((x) => x.id === fromAtem.to.port)!.label).toBe('SDI In 5')
  expect(cableSpec(toAtem.specKey)?.name).toBe('SDI to Mini-SDI (RG-59)')
  // Same cable labels in both options (it's the same run).
  expect(p.optionStash![p.options![0].id].cables.map((c) => c.label).sort()).toEqual(p.cables.filter((c) => c.option).map((c) => c.label).sort())
  // Racks have no clash: only the shown router is in the rack.
  expect(RackLayout.of(p, rack.id)!.occupants.map((o) => o.ref)).toEqual([{ kind: "equipment", id: ux.id }])
  expect(audit(p).filter((i) => i.severity === "error" && i.rule !== "signal")).toEqual([])
  expect(() => rackElevationSheets(p, defaultRackPrint())).not.toThrow()

  // Edit shared gear in B (rename the ATEM): A sees it too.
  atem.tag = 'SW-ATEM'
  p.equipment.find((e) => e.id === atem.id)!.tag = 'SW-ATEM'
  // Fit cards in B, add a device in B (shared by default).
  setCard(p, ux.id, 1, 'ultrix.hdx-io')
  const mon = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.category === 'display')!, { x: 800, y: 0 })
  expect(mon.tag).not.toBe(p.optionStash![p.options![0].id].equipment[0].tag)

  // Flip to A: the KUMO and its wiring come back, the Ultrix goes aside; shared things stay.
  switchOption(p, p.options![0].id)
  expect(p.equipment.some((e) => e.id === kumo.id)).toBe(true)
  expect(p.equipment.some((e) => e.id === ux.id)).toBe(false)
  expect(p.equipment.find((e) => e.id === atem.id)!.tag).toBe('SW-ATEM')
  expect(p.equipment.some((e) => e.id === mon.id)).toBe(true)
  expect(p.cables.length).toBe(sharedCount)
  expect(p.cables.every((c) => c.from.equipment !== ux.id && c.to.equipment !== ux.id)).toBe(true)

  // A cable made in A to the KUMO belongs to A (it goes aside with it).
  const c3 = connect(p, { equipment: kumo.id, port: sdiOut(kumo.id, 7).id }, { equipment: atem.id, port: sdiIn(atem.id, 2).id })
  switchOption(p, p.options![1].id)
  expect(p.cables.some((c) => c.id === c3.cableId)).toBe(false)
  switchOption(p, p.options![0].id)
  expect(p.cables.some((c) => c.id === c3.cableId)).toBe(true)

  // Keep only the option shown: options end, the other's gear is dropped.
  keepOnlyOption(p)
  expect(hasOptions(p)).toBe(false)
  expect(p.equipment.some((e) => e.id === ux.id)).toBe(false)
  expect(p.equipment.some((e) => e.id === kumo.id && !e.option)).toBe(true)
})

it('ports with no match on the new device are listed, not lost', () => {
  const p = newProject()
  const kumo = addEquipment(p, prod('KUMO 3232-12G'), { x: 0, y: 0 })
  const atem = addEquipment(p, prod('ATEM Television Studio 4K8'), { x: 400, y: 0 })
  const k = (n: number) => kumo.product.ports.filter((x) => x.direction === 'output' && x.signals[0]?.startsWith('sdi'))[n - 1]
  const a = atem.product.ports.filter((x) => x.direction === 'input' && x.signals[0]?.startsWith('sdi'))
  connect(p, { equipment: kumo.id, port: k(20).id }, { equipment: atem.id, port: a[0].id })
  // An Ultrix FR2 with no cards has 16 outputs: KUMO Out 20 has nowhere to go.
  const r = createAlternate(p, kumo.id, prod('Ultrix FR2'), { a: 'KUMO', b: 'Ultrix' })!
  expect(r.moved.length).toBe(0)
  expect(r.left).toEqual([{ cable: expect.any(String), port: k(20).label, to: expect.stringContaining(atem.tag) }])
  // A keeps that cable.
  switchOption(p, p.options![0].id)
  expect(p.cables.length).toBe(1)
})

it('A/B options: an Ultrix already in the design (cards fitted) can be the B side', () => {
  const p = newProject()
  const kumo = addEquipment(p, prod('KUMO 1616-12G'), { x: 0, y: 0 })
  const atem = addEquipment(p, prod('ATEM Television Studio 4K8'), { x: 400, y: 0 })
  const ux = addEquipment(p, prod('Ultrix FR2'), { x: 0, y: 900 })
  setCard(p, ux.id, 1, 'ultrix.hdx-io')
  const sdi = (eq: string, dir: string, n: number) => p.equipment.find((e) => e.id === eq)!.product.ports.filter((x) => x.direction === dir && x.signals[0]?.startsWith('sdi'))[n - 1]
  connect(p, { equipment: kumo.id, port: sdi(kumo.id, 'output', 2).id }, { equipment: atem.id, port: sdi(atem.id, 'input', 1).id })
  const r = createAlternate(p, kumo.id, { existing: ux.id }, { a: 'KUMO', b: 'Ultrix' })!
  expect(r.device.id).toBe(ux.id)
  const shown = p.equipment.find((e) => e.id === ux.id)!
  expect(shown.position).toEqual({ x: 0, y: 0 })
  expect(r.moved).toEqual([{ cable: expect.any(String), from: expect.stringContaining('Out 2'), to: expect.stringContaining('Out 2') }])
  expect(p.equipment.some((e) => e.id === kumo.id)).toBe(false)
  switchOption(p, p.options![0].id)
  expect(p.equipment.some((e) => e.id === ux.id)).toBe(false)
  expect(p.cables.every((c) => c.from.equipment !== ux.id && c.to.equipment !== ux.id)).toBe(true)
})

it('A/B options: works inside an undoable edit (immer draft), as the app runs it', async () => {
  const { produce } = await import('immer')
  const p0 = newProject()
  const kumo = addEquipment(p0, prod('KUMO 3232-12G'), { x: 0, y: 0 })
  const atem = addEquipment(p0, prod('ATEM Television Studio 4K8'), { x: 400, y: 0 })
  const out = (id: string, n: number) => p0.equipment.find((e) => e.id === id)!.product.ports.filter((x) => x.direction === 'output' && x.signals[0]?.startsWith('sdi'))[n - 1]
  const inn = (id: string, n: number) => p0.equipment.find((e) => e.id === id)!.product.ports.filter((x) => x.direction === 'input' && x.signals[0]?.startsWith('sdi'))[n - 1]
  connect(p0, { equipment: kumo.id, port: out(kumo.id, 1).id }, { equipment: atem.id, port: inn(atem.id, 1).id })
  let moved = 0
  const p1 = produce(p0, (d) => { moved = createAlternate(d as Project, kumo.id, prod('Ultrix FR2'), { a: 'KUMO', b: 'Ultrix' })!.moved.length })
  expect(moved).toBe(1)
  expect(p1.equipment.some((e) => e.id === kumo.id)).toBe(false)
  const p2 = produce(p1, (d) => switchOption(d as Project, d.options![0].id))
  expect(p2.equipment.some((e) => e.id === kumo.id)).toBe(true)
})

it('A/B options: the new device takes the old one’s spot in signal views', async () => {
  const { createView, viewsOf } = await import('./views')
  const p = newProject()
  const kumo = addEquipment(p, prod('KUMO 1616-12G'), { x: 0, y: 0 })
  const v = createView(p, { name: 'Video' } as never)
  v.include.push(kumo.id); v.positions[kumo.id] = { x: 500, y: 700 }
  const r = createAlternate(p, kumo.id, prod('Ultrix FR2'), { a: 'KUMO', b: 'Ultrix' })!
  const w = viewsOf(p)[0]
  expect(w.positions[r.device.id]).toEqual({ x: 500, y: 700 })
  expect(w.include).toContain(r.device.id)
})
