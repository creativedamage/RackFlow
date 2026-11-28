import { expect, it } from 'vitest'
import { addEquipment, BUILT_IN_PRODUCTS, cardsFor, cardSlotName, connect, newProject, setCard, slotGroups } from './index'

it('Sonnet xMac enclosures have 3 PCIe slots that take Blackmagic DeckLink cards', () => {
  const p = newProject()
  const mini = BUILT_IN_PRODUCTS.find((x) => x.model === 'xMac mini (2024+)/Echo III T5')!
  const studio = BUILT_IN_PRODUCTS.find((x) => x.model === 'xMac Studio/Echo III T5')!
  expect(mini.physical.rackUnits).toBe(2)
  expect(studio.physical.rackUnits).toBe(3)
  const xs = addEquipment(p, studio, { x: 0, y: 0 })
  expect(slotGroups(xs)[0]).toMatchObject({ family: 'pcie', count: 3 })
  expect(cardSlotName(xs, 1)).toBe('PCIe Slot 1')
  expect(cardsFor('pcie').map((c) => c.name)).toEqual(expect.arrayContaining(['DeckLink Duo 2', 'DeckLink Quad 2', 'DeckLink 8K Pro']))

  setCard(p, xs.id, 1, 'pcie.decklink-duo2')
  setCard(p, xs.id, 2, 'pcie.decklink-quad2')
  const ports = xs.product.ports
  const duo = ports.filter((x) => x.id.startsWith('slot1.'))
  expect(duo.map((x) => x.label)).toEqual(['SDI 1', 'SDI 2', 'SDI 3', 'SDI 4', 'Ref In'])
  expect(duo[0]).toMatchObject({ connector: 'bnc', direction: 'bidirectional' })
  const quad = ports.filter((x) => x.id.startsWith('slot2.'))
  expect(quad.filter((x) => x.label.startsWith('SDI')).length).toBe(8)
  expect(quad[0].connector).toBe('din1023')

  // A Duo 2 SDI port feeds a switcher input.
  const atem = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.model === 'ATEM SDI Extreme ISO')!, { x: 400, y: 0 })
  const atemIn = atem.product.ports.find((x) => x.direction === 'input' && x.connector === 'bnc')!
  expect(connect(p, { equipment: xs.id, port: duo[0].id }, { equipment: atem.id, port: atemIn.id }).allowed).toBe(true)
})
