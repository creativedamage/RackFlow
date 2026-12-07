import { expect, it } from 'vitest'
import { addEquipment, BUILT_IN_PRODUCTS, cardsFor, connect, newProject, setCard } from './index'

const find = (m: string) => BUILT_IN_PRODUCTS.find((x) => x.model === m)!

it('the CueServer range is in the catalog with the right module slots', () => {
  expect(find('CueServer 3 Pro (CS-3900)').slots).toMatchObject({ family: 'cueserver3', count: 8 })
  expect(find('CueServer 3 Flex (CS-3440)').slots).toMatchObject({ family: 'cueserver3', count: 4 })
  expect(find('CueServer 3 Flex+ (CS-3480)').slots).toMatchObject({ family: 'cueserver3', count: 4 })
  expect(find('CueServer 2 Pro (CS-900)').slots).toMatchObject({ family: 'cueserver2', count: 4 })
  expect(find('CueServer 2 Mini (CS-920)').slots).toMatchObject({ family: 'cueserver2', count: 2 })
  expect(find('CueServer 3 Core DX (CS-3150)').slots).toBeUndefined()
  expect(find('CueServer 3 Core DX (CS-3150)').ports.filter((x) => x.signals.includes('dmx512')).length).toBe(2)
  expect(find('CueServer 3 Pro (CS-3900)').power.acceptedVoltages).toEqual(['dc12V', 'dc24V'])
  expect(find('CueServer 3 Flex (CS-3440)').power.acceptedVoltages).toEqual(['dc12V', 'dc24V'])
  expect(cardsFor('cueserver3').length).toBe(14)
  expect(cardsFor('cueserver2').length).toBe(7)
})

it('smart modules add ports that wire to fixtures; CueServer 2 modules do not fit CueServer 3', () => {
  const p = newProject()
  const cs = addEquipment(p, find('CueServer 3 Pro (CS-3900)'), { x: 0, y: 0 })
  const fx = addEquipment(p, BUILT_IN_PRODUCTS.find((x) => x.category === 'lightingFixture' && x.ports.some((q) => q.connector === 'xlr5'))!, { x: 800, y: 0 })
  setCard(p, cs.id, 1, 'cs3.dmx-x5f')
  setCard(p, cs.id, 2, 'cs3.relay4')
  setCard(p, cs.id, 3, 'cs3.midi')
  setCard(p, cs.id, 4, 'cs2.x5f')
  expect(cs.cards).toEqual({ 1: 'cs3.dmx-x5f', 2: 'cs3.relay4', 3: 'cs3.midi' })
  const dmx = cs.product.ports.find((x) => x.signals.includes('dmx512') && x.connector === 'xlr5')!
  const dmxIn = fx.product.ports.find((x) => x.connector === 'xlr5' && x.direction === 'input')!
  expect(connect(p, { equipment: cs.id, port: dmx.id }, { equipment: fx.id, port: dmxIn.id }).allowed).toBe(true)
  expect(cs.product.ports.filter((x) => x.label.startsWith('Relay')).length).toBe(4)
  const mini = addEquipment(p, find('CueServer 2 Mini (CS-920)'), { x: 0, y: 400 })
  setCard(p, mini.id, 2, 'cs2.rj45')
  expect(mini.product.ports.some((x) => x.connector === 'etherCON' && x.signals.includes('dmx512'))).toBe(true)
})
