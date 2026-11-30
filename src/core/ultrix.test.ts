import { expect, it } from 'vitest'
import { addEquipment, BUILT_IN_PRODUCTS, cableSpec, cardsFor, cardSlotName, connect, newProject, setCard, setMultiviews, slotGroups, ultrixSize } from './index'

it('Ross Ultrix FR2: built-in 16×16 + 2 AUX, 3 slots that take Ultrix cards (3× HDX-IO with 4 AUX)', () => {
  const p = newProject()
  const fr2 = BUILT_IN_PRODUCTS.find((x) => x.manufacturer === 'Ross Video' && x.model === 'Ultrix FR2')!
  expect(fr2.physical.rackUnits).toBe(2)
  const own = fr2.ports
  expect(own.filter((x) => x.connector === 'hdbnc' && x.direction === 'input').length).toBe(16)
  expect(own.filter((x) => x.connector === 'hdbnc' && x.direction === 'output').length).toBe(16)
  expect(own.filter((x) => x.connector === 'sfpCage').length).toBe(2)

  const ux = addEquipment(p, fr2, { x: 0, y: 0 })
  expect(slotGroups(ux)[0]).toMatchObject({ family: 'ultrix', count: 3 })
  expect(cardSlotName(ux, 2)).toBe('Slot 2')
  expect(cardsFor('ultrix').map((c) => c.model)).toEqual(expect.arrayContaining(['ULTRIX-HDX-IO', 'ULTRIX-SFP-IO', 'ULTRIX-IP-IO', 'ULTRIX-IPX-IO', 'ULTRIX-MODX-IO', 'ULTRIX-SDPE']))

  for (const n of [1, 2, 3]) setCard(p, ux.id, n, 'ultrix.hdx-io')
  const slot1 = ux.product.ports.filter((x) => x.id.startsWith('slot1.'))
  expect(slot1.filter((x) => x.direction === 'input').length).toBe(16)
  expect(slot1.filter((x) => x.direction === 'output').length).toBe(16)
  expect(slot1.filter((x) => x.label.startsWith('AUX')).map((x) => x.label)).toEqual(['AUX A', 'AUX B', 'AUX C', 'AUX D'])
  // 16 + 3×16 = 64 SDI inputs on HD-BNC in total.
  expect(ux.product.ports.filter((x) => x.connector === 'hdbnc' && x.direction === 'input').length).toBe(64)

  // A card's SDI output feeds a switcher input (an HD-BNC-to-BNC cable).
  const atem = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.model === 'ATEM SDI Extreme ISO')!, { x: 400, y: 0 })
  const out = slot1.find((x) => x.direction === 'output')!
  const atemIn = atem.product.ports.find((x) => x.direction === 'input' && x.connector === 'bnc')!
  const v = connect(p, { equipment: ux.id, port: out.id }, { equipment: atem.id, port: atemIn.id })
  expect(v.allowed).toBe(true)
  const cab = p.cables.find((c) => c.id === v.cableId)!
  expect(cab.specKey).toBe('sdi.hdbnc-bnc')
  expect(cableSpec(cab.specKey)?.name).toBe('SDI to Mini-SDI (RG-58 mini coax)')
  // Router to router (two Mini-SDI ports): Mini-SDI to Mini-SDI.
  const ux2 = addEquipment(p, fr2, { x: 0, y: 400 })
  const v2 = connect(p, { equipment: ux.id, port: own.find((x) => x.direction === 'output')!.id }, { equipment: ux2.id, port: ux2.product.ports.find((x) => x.direction === 'input' && x.connector === 'hdbnc')!.id })
  expect(cableSpec(p.cables.find((c) => c.id === v2.cableId)!.specKey)?.name).toBe('Mini-SDI to Mini-SDI (RG-58 mini coax)')

  // Swapping slot 3 to an SDPE (switcher) blade removes that card's connectors.
  setCard(p, ux.id, 3, 'ultrix.sdpe')
  expect(ux.product.ports.some((x) => x.id.startsWith('slot3.'))).toBe(false)
  // Cards from other families don't fit.
  setCard(p, ux.id, 3, 'pcie.decklink-duo2')
  expect(ux.cards?.['3']).toBe('ultrix.sdpe')
})

it('Ultrix FR1 has 1 slot, FR5 has 9; Ultricore BCS is in the catalog', () => {
  const p = newProject()
  const fr1 = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.model === 'Ultrix FR1')!, { x: 0, y: 0 })
  const fr5 = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.model === 'Ultrix FR5')!, { x: 0, y: 200 })
  expect(slotGroups(fr1)[0].count).toBe(1)
  expect(slotGroups(fr5)[0].count).toBe(9)
  expect(BUILT_IN_PRODUCTS.find((x) => x.model === 'Ultricore BCS')?.physical.rackUnits).toBe(1)
})

it('Ultrix multiviewers: 64×64 with two Ultriscape licences is a 64×62 router + MV 1 and MV 2', () => {
  const p = newProject()
  const ux = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.model === 'Ultrix FR2')!, { x: 0, y: 0 })
  for (const n of [1, 2, 3]) setCard(p, ux.id, n, 'ultrix.hdx-io')
  expect(ultrixSize(ux)).toMatchObject({ inputs: 64, outputs: 64, mv: 0 })

  setMultiviews(p, ux.id, 2)
  expect(ultrixSize(ux)).toMatchObject({ inputs: 64, outputs: 62, mv: 2 })
  const mv = ux.product.ports.filter((x) => x.label.startsWith('MV '))
  expect(mv.map((x) => x.label)).toEqual(['MV 1', 'MV 2'])
  // The last two SDI outputs: slot 3's outputs 15 and 16, now in the Multiviewer section.
  expect(mv.map((x) => x.id)).toEqual(['slot3.hdx-io.out15', 'slot3.hdx-io.out16'])
  expect(mv.every((x) => x.group === 'Multiviewer')).toBe(true)

  // A cable on MV 1 to a monitor stays when the count changes; the output gets its own name back.
  const mon = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.category === 'display' && x.ports.some((q) => q.connector === 'bnc' && q.direction === 'input'))!, { x: 400, y: 0 })
  const monIn = mon.product.ports.find((x) => x.connector === 'bnc' && x.direction === 'input')!
  const v = connect(p, { equipment: ux.id, port: mv[0].id }, { equipment: mon.id, port: monIn.id })
  expect(v.allowed).toBe(true)
  setMultiviews(p, ux.id, 1)
  const out15 = ux.product.ports.find((x) => x.id === 'slot3.hdx-io.out15')!
  expect(out15.label).toBe('SDI Out 15')
  expect(out15.group).toBe('Slot 3 · HDX-IO (16×16 12G-SDI, 4 AUX)')
  expect(ux.product.ports.find((x) => x.id === 'slot3.hdx-io.out16')!.label).toBe('MV 1')
  expect(p.cables.some((c) => c.id === v.cableId)).toBe(true)
  expect(ultrixSize(ux)).toMatchObject({ outputs: 63, mv: 1 })

  // Swapping a card keeps the multiviewers on the router's last outputs.
  setCard(p, ux.id, 3, null)
  expect(ultrixSize(ux)).toMatchObject({ inputs: 48, outputs: 47, mv: 1 })
  expect(ux.product.ports.find((x) => x.label === 'MV 1')!.id).toBe('slot2.hdx-io.out16')

  // Never more heads than the frame allows (12 on an FR2), and none = all outputs back.
  setMultiviews(p, ux.id, 40)
  expect(ux.multiviews).toBe(12)
  setMultiviews(p, ux.id, 0)
  expect(ux.multiviews).toBeUndefined()
  expect(ux.product.ports.some((x) => x.mv || x.label.startsWith('MV '))).toBe(false)
})

it('Ultrix FR2 rack elevation uses Ross’s panel drawing, with the fitted cards in their slots', async () => {
  const { addRack, defaultRackPrint, deviceArt, rackElevationSheets } = await import('./index')
  const { ULTRIX_NS_FR2_ART } = await import('./faces/ultrixNsFr2')
  const p = newProject()
  const rack = addRack(p); rack.spec.rackUnits = 12
  const ux = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.model === 'Ultrix FR2')!, { x: 0, y: 0 })
  ux.rackPlacement = { rack: rack.id, startUnit: 4, face: 'front' }
  setCard(p, ux.id, 1, 'ultrix.hdx-io')
  setCard(p, ux.id, 2, 'ultrix.sfp-io')
  const art = deviceArt(ux)!
  // Frame + HDX-IO drawing in slot 1, a blank plate named ULTRIX-SFP-IO in slot 2, a blank plate in slot 3.
  expect(art.inner.split(ULTRIX_NS_FR2_ART.cards['ultrix.hdx-io']).length - 1).toBe(1)
  expect(art.inner.split(ULTRIX_NS_FR2_ART.blank).length - 1).toBe(2)
  expect(art.inner).toContain('>ULTRIX-SFP-IO</text>')
  const sheets = rackElevationSheets(p, { ...defaultRackPrint(), face: 'front' })
  expect(sheets.join('')).toContain(ULTRIX_NS_FR2_ART.frame.slice(0, 200))
  // Other devices keep the generic drawing.
  expect(deviceArt(addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.model === 'Ultrix FR1')!, { x: 0, y: 0 }))).toBeNull()
})
