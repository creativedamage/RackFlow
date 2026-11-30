import { expect, it } from 'vitest'
import { addEquipment, BUILT_IN_PRODUCTS, cardsFor, cardSlotName, connect, newProject, setCard, slotGroups } from './index'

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
  expect(p.cables.find((c) => c.id === v.cableId)?.specKey).toBe('sdi.hdbnc-bnc')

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
