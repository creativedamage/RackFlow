// Design options (A/B): two versions of one design that share most of their gear, e.g. the same room
// with a Blackmagic KUMO (A) or a Ross Ultrix (B). Shared devices and cables live in the project once,
// so editing a camera or a monitor changes both. Devices and cables that belong to one option are
// tagged with it; the option not shown is kept aside (project.optionStash), so everything else in
// RackFlow (wiring, racks, schedule, prints, checks) simply works on what's shown. Switching swaps them.

import { fittingCables } from './cables'
import { addEquipment } from './project'
import { newId, type Cable, type CableId, type EquipmentInstance, type PortTemplate, type ProductDefinition, type Project } from './model'
import { SIGNALS } from './signals'

export interface DesignOption { id: string; name: string }

export const optionsOf = (p: Project): DesignOption[] => p.options ?? []
export const hasOptions = (p: Project) => optionsOf(p).length > 1
export const activeOptionOf = (p: Project): DesignOption | undefined => optionsOf(p).find((o) => o.id === p.activeOption)

/** Which option a shown cable belongs to: its own tag, else the option of a device it connects (else shared). */
export function cableOption(p: Project, c: Cable): string | undefined {
  if (c.option) return c.option
  const dev = (id: string) => p.equipment.find((e) => e.id === id)?.option
  return dev(c.from.equipment) ?? dev(c.to.equipment)
}

/** Shows another option: the current option's own devices and cables are put aside, the other's brought back. */
export function switchOption(p: Project, to: string) {
  const from = p.activeOption
  if (!from || from === to || !optionsOf(p).some((o) => o.id === to)) return
  const stash = (p.optionStash ??= {})
  const cables = p.cables.filter((c) => cableOption(p, c) === from)
  for (const c of cables) c.option = from
  const equipment = p.equipment.filter((e) => e.option === from)
  const keepCables = new Set<CableId>(cables.map((c) => c.id))
  const ids = new Set(equipment.map((e) => e.id as string))
  const bays = p.patchBays.filter((b) => ids.has(b.equipment))
  p.cables = p.cables.filter((c) => !keepCables.has(c.id))
  p.equipment = p.equipment.filter((e) => e.option !== from)
  p.patchBays = p.patchBays.filter((b) => !ids.has(b.equipment))
  stash[from] = { equipment: [...(stash[from]?.equipment ?? []), ...equipment], cables: [...(stash[from]?.cables ?? []), ...cables], patchBays: [...(stash[from]?.patchBays ?? []), ...bays] }
  const back = stash[to]
  if (back) {
    p.equipment.push(...back.equipment)
    p.patchBays.push(...(back.patchBays ?? []))
    // A shared device removed meanwhile takes the option's cables to it with it.
    const ids = new Set(p.equipment.map((e) => e.id))
    p.cables.push(...back.cables.filter((c) => ids.has(c.from.equipment) && ids.has(c.to.equipment)))
    delete stash[to]
  }
  p.activeOption = to
}

/** Puts a device in one option only (or every option with null). */
export function setDeviceOption(p: Project, id: string, option: string | null) {
  const e = p.equipment.find((x) => x.id === id)
  if (!e) return
  if (option) e.option = option
  else delete e.option
}

export function renameOption(p: Project, id: string, name: string) {
  const o = optionsOf(p).find((x) => x.id === id)
  if (o) o.name = name.trim() || o.name
}

/** Ends options: keeps the one shown (its devices become shared) and drops the others' devices and cables. */
export function keepOnlyOption(p: Project) {
  for (const e of p.equipment) delete e.option
  for (const c of p.cables) delete c.option
  delete p.options; delete p.activeOption; delete p.optionStash
}

// ── Making option B from a device in A ──

/** What a port is for, to match a port on the old device with one on the new: direction + kind of signal. */
function role(x: PortTemplate): string {
  const s = x.signals[0]
  const meta = s ? SIGNALS[s] : undefined
  const kind = s?.startsWith('sdi') ? 'sdi' : s === 'refSync' ? 'ref' : meta?.domain ?? 'other'
  const dir = x.direction === 'bidirectional' ? 'io' : x.direction
  return `${kind}:${dir}`
}

/** The new device's ports for each role, in order (multiviewer outputs left out: they aren't router outputs). */
function rolesOf(ports: PortTemplate[]): Map<string, PortTemplate[]> {
  const m = new Map<string, PortTemplate[]>()
  for (const x of ports) {
    if (x.mv) continue
    const k = role(x)
    m.set(k, [...(m.get(k) ?? []), x])
  }
  return m
}

export interface AlternateResult {
  device: EquipmentInstance
  /** Cables carried over: old port → new port. */
  moved: { cable: string; from: string; to: string }[]
  /** Connections that didn't carry over (no matching port on the new device). */
  left: { cable: string; port: string; to: string }[]
}

/**
 * Makes an option with `product` in place of device `id` (same spot on the diagram and in the rack),
 * wired the same way by port number: In 1 → In 1, Out 1 → Out 1, Ref → Ref A… Turns options on
 * if they aren't (the current design becomes A). The new option is shown afterwards.
 */
export function createAlternate(p: Project, id: string, product: ProductDefinition | { existing: string }, names: { a: string; b: string }, into?: string): AlternateResult | null {
  const old = p.equipment.find((e) => e.id === id)
  if (!old) return null
  // A device already in the design (e.g. an Ultrix with its cards fitted) can be the alternative.
  const existing = 'existing' in product ? p.equipment.find((e) => e.id === product.existing && e.id !== id) : undefined
  if ('existing' in product && !existing) return null
  if (!hasOptions(p)) {
    const a = { id: newId(), name: names.a.trim() || 'A' }
    p.options = [a]
    p.activeOption = a.id
  }
  const aId = p.activeOption!
  // Into an option that exists (swapping another device), or a new one.
  let b = into ? optionsOf(p).find((o) => o.id === into && o.id !== aId) : undefined
  if (!b) { b = { id: newId(), name: names.b.trim() || 'B' }; p.options!.push(b) }
  old.option = aId

  const dev = existing ?? addEquipment(p, product as ProductDefinition, { ...old.position })
  dev.option = b.id
  if (existing) {
    // It takes the old device's place; its own cables go with it into the new option.
    dev.position = { ...old.position }
    for (const c of p.cables) if (c.from.equipment === dev.id || c.to.equipment === dev.id) c.option = b.id
  } else dev.room = old.room
  if (old.groupId) dev.groupId = old.groupId
  else delete dev.groupId
  if (old.rackPlacement) dev.rackPlacement = { ...old.rackPlacement }
  // Signal views: the new device sits where the old one does in each view, and is in the same views.
  for (const v of p.views ?? []) {
    const at = v.positions[old.id]
    if (at) v.positions[dev.id] = { ...at }
    if (v.include.includes(old.id) && !v.include.includes(dev.id)) v.include.push(dev.id)
    if (v.exclude.includes(old.id) && !v.exclude.includes(dev.id)) v.exclude.push(dev.id)
  }

  // Rewire by port number.
  const oldRoles = rolesOf(old.product.ports)
  const newRoles = rolesOf(dev.product.ports)
  const port = (eq: EquipmentInstance, pid: string) => eq.product.ports.find((x) => x.id === pid)
  const moved: AlternateResult['moved'] = []
  const left: AlternateResult['left'] = []
  const made: Cable[] = []
  for (const c of p.cables.filter((x) => x.from.equipment === id || x.to.equipment === id)) {
    c.option = aId
    const side = c.from.equipment === id ? 'from' : 'to'
    const op = port(old, c[side].port)
    if (!op) continue
    const k = role(op)
    const idx = (oldRoles.get(k) ?? []).findIndex((x) => x.id === op.id)
    const np = (newRoles.get(k) ?? [])[idx]
    const otherAddr = c[side === 'from' ? 'to' : 'from']
    if (otherAddr.equipment === dev.id) continue
    // Already wired to the same place on the device being swapped in: nothing to copy.
    if (existing && p.cables.some((x) => x.option === b!.id && [x.from, x.to].some((e) => e.equipment === dev.id && e.port === np?.id))) { left.push({ cable: c.label, port: op.label, to: `${np?.label} already wired` }); continue }
    const other = p.equipment.find((e) => e.id === otherAddr.equipment)
    const otherName = `${other?.tag ?? '?'} ${port(other!, otherAddr.port)?.label ?? ''}`.trim()
    if (!np) { left.push({ cable: c.label, port: op.label, to: otherName }); continue }
    const nc: Cable = { ...(JSON.parse(JSON.stringify(c)) as Cable), id: newId<CableId>(), [side]: { equipment: dev.id, port: np.id }, option: b.id }
    // The right cable for the new ends (e.g. SDI to Mini-SDI); keep the old one if it still fits.
    const ends = side === 'from' ? [np, port(other!, otherAddr.port)!] : [port(other!, otherAddr.port)!, np]
    const fits = ends[0] && ends[1] ? fittingCables(ends[0], ends[1]) : []
    if (fits.length && !fits.some((f) => f.key === c.specKey)) nc.specKey = fits[0].key
    made.push(nc)
    moved.push({ cable: c.label, from: op.label, to: np.label })
  }
  p.cables.push(...made)
  switchOption(p, b.id)
  return { device: dev, moved, left }
}
