// Keeps the wiring diagram in step with the LED plan: every LED processor
// driving a wall that is on the diagram becomes a device (Brompton SX40s get
// their XD distros too) with outputs named by the plan ("Out 1A-3", "Out
// 1-P2"), cabled automatically to the wall's Data inputs. Auto cables are
// re-made as the plan changes; cables the user made by hand are left alone.

import { P } from './catalog/dsl'
import { addEquipment, connect, removeEquipment } from './project'
import { placeInFreeSpace } from './autolayout'
import { nodeGeom } from './diagramgeom'
import { syncLedWallDevice } from './led'
import { distroName, ledReport, portLabel, processorSpec, usesDistros, type LedProcessor } from './ledplan'
import type { EquipmentId, EquipmentInstance, PortAddress, PortTemplate, ProductDefinition, Project } from './model'

const out = (id: string, label: string, ten = false): PortTemplate => ({
  id, label, connector: ten ? 'lcDuplex' : 'etherCON', gender: 'female', direction: 'output', signals: [ten ? 'ethernet10G' : 'ethernet1G'], group: 'LED Out', face: 'rear', maxConnections: 1,
})

/** The processor as a diagram device: its video inputs, control LAN, power, and LED outputs / distro trunks. */
export function ledProcessorProduct(pr: LedProcessor): ProductDefinition {
  const s = processorSpec(pr.model, pr.customPorts)
  const base = P(s.vendor, s.name, 'ledProcessor', `${s.name} LED processor (${pr.name})`, `${s.io}, lan:Control LAN`, { ru: s.ru, w: s.ru * 60, tags: 'ledplan' })
  const ports = usesDistros(s)
    ? Array.from({ length: s.trunks }, (_, d) => out(`trunk.${d + 1}`, `${s.distributorName} ${distroName(pr, d)} Out`, true))
    : Array.from({ length: s.directPorts }, (_, i) => out(`out.${i + 1}`, `Out ${portLabel(pr, i)}`))
  return { ...base, key: `ledproc.${pr.id}`, model: `${s.name}`, ports: [...base.ports, ...ports] }
}

/** One data distribution unit (Brompton XD) of a processor. */
export function ledDistroProduct(pr: LedProcessor, d: number): ProductDefinition {
  const s = processorSpec(pr.model, pr.customPorts)
  const base = P(s.vendor, `Tessera ${s.distributorName}`, 'ledProcessor', `${s.distributorName} ${distroName(pr, d)} – data distro for ${pr.name}`, 'iec', { ru: 1, w: 40, tags: 'ledplan, distro' })
  const trunk: PortTemplate = { id: 'in', label: 'Trunk In', connector: 'lcDuplex', gender: 'female', direction: 'input', signals: ['ethernet10G'], group: 'LED In', face: 'rear', maxConnections: 1 }
  const outs = Array.from({ length: s.portsPerDistributor }, (_, k) => out(`out.${k + 1}`, `Out ${distroName(pr, d)}-${k + 1}`))
  return { ...base, key: `leddistro.${pr.id}.${d}`, ports: [trunk, ...base.ports, ...outs] }
}

const onDiagram = (p: Project, id?: string) => !!id && p.equipment.some((e) => e.id === id)

function refresh(p: Project, eq: EquipmentInstance, product: ProductDefinition) {
  eq.product = product
  const ids = new Set(product.ports.map((x) => x.id))
  p.cables = p.cables.filter((c) => !((c.from.equipment === eq.id && !ids.has(c.from.port)) || (c.to.equipment === eq.id && !ids.has(c.to.port))))
}

function ensure(p: Project, id: string | undefined, product: ProductDefinition, near: { x: number; y: number }, tag?: string): EquipmentInstance {
  const have = id ? p.equipment.find((e) => e.id === id) : undefined
  if (have) { refresh(p, have, product); return have }
  const eq = addEquipment(p, product, near)
  if (tag) eq.tag = tag
  placeInFreeSpace(p, eq.id, nodeGeom)
  return eq
}

const linkKey = (a: PortAddress, b: PortAddress) => [`${a.equipment}:${a.port}`, `${b.equipment}:${b.port}`].sort().join('|')

/**
 * Brings the diagram in line with the LED plan. Processors appear once a wall
 * they drive is on the diagram (and stay once placed); `force` adds a
 * processor even when none of its walls is on the diagram yet.
 */
export function syncLedDiagram(p: Project, force?: string) {
  const walls = p.ledWalls ?? []
  for (const w of walls) if (onDiagram(p, w.equipmentId)) syncLedWallDevice(p, w.id)
  const rep = ledReport(p)
  const desired: { from: PortAddress; to: PortAddress }[] = []
  for (const pr of p.ledProcessors ?? []) {
    const r = rep.processors.get(pr.id)
    const wallsOn = (r?.wallIds ?? []).map((id) => walls.find((w) => w.id === id)!).filter((w) => w && onDiagram(p, w.equipmentId))
    if (!onDiagram(p, pr.equipmentId) && !wallsOn.length && force !== pr.id) continue
    const s = processorSpec(pr.model, pr.customPorts)
    const anchor = wallsOn[0] ? p.equipment.find((e) => e.id === wallsOn[0].equipmentId)!.position : { x: 0, y: 0 }
    const eq = ensure(p, pr.equipmentId, ledProcessorProduct(pr), { x: anchor.x - (usesDistros(s) ? 1300 : 800), y: anchor.y })
    pr.equipmentId = eq.id
    // Distros (one per trunk in use); spare auto-made ones are removed.
    const distros: EquipmentInstance[] = []
    if (usesDistros(s)) {
      const n = Math.min(s.trunks, Math.max(1, r?.distrosUsed ?? pr.distros))
      const ids = pr.distroEquipmentIds ?? []
      for (let d = 0; d < n; d++) {
        const x = ensure(p, ids[d], ledDistroProduct(pr, d), { x: eq.position.x + 550, y: eq.position.y + d * 260 }, `XD-${distroName(pr, d)}`)
        distros.push(x)
        desired.push({ from: { equipment: eq.id, port: `trunk.${d + 1}` }, to: { equipment: x.id, port: 'in' } })
      }
      const extra = ids.slice(n).filter((id) => onDiagram(p, id))
      if (extra.length) removeEquipment(p, extra as EquipmentId[])
      pr.distroEquipmentIds = distros.map((x) => x.id)
    } else pr.distroEquipmentIds = undefined
    for (const w of wallsOn) {
      rep.walls.get(w.id)!.dataRuns.forEach((run, i) => {
        if (run.processorId !== pr.id) return
        const idx = run.portIndex
        let from: PortAddress | null = null
        if (usesDistros(s)) {
          const dv = distros[Math.floor(idx / s.portsPerDistributor)]
          if (dv) from = { equipment: dv.id, port: `out.${(idx % s.portsPerDistributor) + 1}` }
        } else if (idx < s.directPorts) from = { equipment: eq.id, port: `out.${idx + 1}` }
        if (from) desired.push({ from, to: { equipment: w.equipmentId as EquipmentId, port: `data.${i + 1}` } })
      })
    }
  }
  // Drop auto cables the plan no longer wants, then add the missing ones.
  const want = new Set(desired.map((d) => linkKey(d.from, d.to)))
  p.cables = p.cables.filter((c) => !c.ledAuto || want.has(linkKey(c.from, c.to)))
  const have = new Set(p.cables.map((c) => linkKey(c.from, c.to)))
  const used = (a: PortAddress) => p.cables.some((c) => (c.from.equipment === a.equipment && c.from.port === a.port) || (c.to.equipment === a.equipment && c.to.port === a.port))
  for (const d of desired) {
    if (have.has(linkKey(d.from, d.to))) continue
    // A port already cabled by hand (through a patch panel, say) is the user's call.
    if (used(d.from) || used(d.to)) continue
    const v = connect(p, d.from, d.to)
    const c = v.allowed && v.cableId ? p.cables.find((x) => x.id === v.cableId) : undefined
    if (c) c.ledAuto = true
  }
}

/** Removes a processor's diagram devices (and their cables). */
export function removeLedProcessorDevices(p: Project, pr: LedProcessor) {
  const ids = [pr.equipmentId, ...(pr.distroEquipmentIds ?? [])].filter((x): x is string => !!x && onDiagram(p, x))
  if (ids.length) removeEquipment(p, ids as EquipmentId[])
  pr.equipmentId = undefined
  pr.distroEquipmentIds = undefined
}
