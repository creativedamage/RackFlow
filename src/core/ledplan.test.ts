import { describe, expect, it } from 'vitest'
import {
  assignCells, chains, compRects, compSlices, feeds, generate, LED_PANELS, ledReport, newLedProcessor, newLedServer, newLedWall, newProject,
  portLabel, radiusForAngle, angleForRadius, setPreset, slicesCSV, splitWall, syncLedDiagram, syncLedWallDevice, viewPortIds, createView, viewsOf,
  autoPack, wallStats,
} from './index'

const BP2 = LED_PANELS.find((x) => x.model === 'Black Pearl BP2V2')!

describe('LED plan engine', () => {
  it('names processor ports like the house convention', () => {
    const p = newProject()
    const sx = newLedProcessor(p, 'bromptonSX40')
    expect(portLabel(sx, 0)).toBe('1A-1')
    expect(portLabel(sx, 12)).toBe('1B-3')
    const nova = newLedProcessor(p, 'novaMX40Pro')
    expect(portLabel(nova, 2)).toBe('2-P3')
  })

  it('patterns: U returns to the start edge, centre-out starts in the middle, flown walls start top-left', () => {
    const p = newProject()
    const w = newLedWall(p, BP2, 4, 3)
    setPreset(w.data, 'uV'); w.data.maxPanels = 6
    const u = generate(w, 99, w.data)
    // two columns per run, up then down → each run ends on the bottom edge it started from
    expect(u[0][0]).toEqual({ c: 0, r: 2 })
    expect(u[0][u[0].length - 1]).toEqual({ c: 1, r: 2 })
    setPreset(w.data, 'centerV'); w.data.maxPanels = 3
    expect(generate(w, 99, w.data)[0][0].c).toBe(1)
    setPreset(w.data, 'snakeV'); w.data.start = 'auto'; w.rigging = 'flown'
    expect(generate(w, 99, w.data)[0][0]).toEqual({ c: 0, r: 0 })
  })

  it('splits a wall across processors; runs stay inside each section and ports are allocated per processor', () => {
    const p = newProject()
    const a = newLedProcessor(p, 'novaMX40Pro'), b = newLedProcessor(p, 'novaMX40Pro')
    const w = newLedWall(p, BP2, 10, 5)
    expect(w.processorId).toBe(a.id)
    splitWall(w, [a.id, b.id], 'columns')
    const fs = feeds(w)
    expect(fs.map((f) => f.tag)).toEqual(['S1', 'S2'])
    const rep = ledReport(p)
    const wr = rep.walls.get(w.id)!
    expect(wr.dataRuns.every((r) => r.cells.every((c) => (c.c < 5) === (r.feed === 0)))).toBe(true)
    expect(rep.processors.get(b.id)!.ports.size).toBeGreaterThan(0)
    expect(wr.dataRuns.find((r) => r.processorId === b.id)!.label).toBe('2-P1')
    // paint a column back to processor 1
    assignCells(w, ['9,0', '9,1', '9,2', '9,3', '9,4'], a.id)
    expect(feeds(w)[1].cells.size).toBe(20)
    expect(rep.issues.filter((i) => i.level === 'error')).toEqual([])
  })

  it('flags overloaded ports, missing panels in custom runs and wrong processor inputs', () => {
    const p = newProject()
    const pr = newLedProcessor(p, 'bromptonS4')
    const w = newLedWall(p, BP2, 10, 5)
    w.data.custom = true
    w.data.runs = [{ cells: Array.from({ length: 30 }, (_, i) => `${Math.floor(i / 5)},${i % 5}`) }]
    pr.inputW = 9999
    const msgs = ledReport(p).issues.map((i) => i.message).join('\n')
    expect(msgs).toMatch(/exceeds port capacity/)
    expect(msgs).toMatch(/20 panels with no data connection/)
    expect(msgs).toMatch(/input 9999×1080 exceeds/)
  })

  it('SX40 needs a second XD past 10 ports; three-phase legs label circuits', () => {
    const p = newProject()
    p.ledSettings = { threePhase: true }
    newLedProcessor(p, 'bromptonSX40')
    const w = newLedWall(p, BP2, 30, 10) // 300 panels, ~17 per port → 18 ports
    w.name = 'Main Wall'
    const rep = ledReport(p)
    const pr = [...rep.processors.values()][0]
    expect(pr.portsNeeded).toBeGreaterThan(10)
    expect(pr.distrosUsed).toBe(2)
    const pw = rep.walls.get(w.id)!.powerRuns
    expect(pw[0].label).toBe('MW-C1')
    expect(pw.slice(0, 3).map((r) => r.phase)).toEqual(['L1', 'L2', 'L3'])
    expect(rep.totals.feeder).toBeGreaterThan(0)
  })

  it('auto-packs walls onto the processor canvas and builds comp slices', () => {
    const p = newProject()
    const pr = newLedProcessor(p, 'novaMX40Pro')
    const sv = newLedServer(p)
    pr.serverId = sv.id; pr.serverOutput = 1
    const a = newLedWall(p, BP2, 10, 5), b = newLedWall(p, BP2, 4, 2)
    b.attach = { wallId: a.id, edge: 'top', angle: 0, offset: 3 }
    autoPack(p, pr.id)
    expect(b.canvasX).toBe(1760)
    const rs = compRects(p)
    const ra = rs.find((r) => r.wallId === a.id)!, rb = rs.find((r) => r.wallId === b.id)!
    expect(rb.y + rb.h).toBe(ra.y) // header sits on top
    expect(rb.x - ra.x).toBe(3 * 176)
    const sl = compSlices(p)
    expect(sl.find((s) => s.wallId === b.id)!.desktopX).toBe(3840 + 1760)
    expect(slicesCSV(p).split('\n')[0]).toMatch(/^Slice,Comp X/)
  })

  it('curve helper round-trips radius ↔ angle', () => {
    const a = angleForRadius(5, 0.5)
    expect(radiusForAngle(a, 0.5)).toBeCloseTo(5, 6)
  })

  it('keeps old walls working (no preset, no processor)', () => {
    const p = newProject()
    const w = newLedWall(p, BP2, 10, 5)
    delete w.data.preset; delete w.power.preset
    expect(chains(w, 'data').map((c) => c.cells.length)).toEqual([20, 20, 10])
    expect(wallStats(w, p).dataPorts).toBe(3)
  })

  it('puts the processor on the wiring diagram, cabled to the wall data inputs, and keeps it in step', () => {
    const p = newProject()
    const pr = newLedProcessor(p, 'bromptonSX40')
    const w = newLedWall(p, BP2, 10, 5)
    syncLedWallDevice(p, w.id)
    syncLedDiagram(p)
    const proc = p.equipment.find((e) => e.id === pr.equipmentId)!
    expect(proc.product.ports.some((x) => x.label === 'XD 1A Out')).toBe(true)
    const xd = p.equipment.find((e) => e.id === pr.distroEquipmentIds![0])!
    expect(xd.tag).toBe('XD-1A')
    const auto = p.cables.filter((c) => c.ledAuto)
    expect(auto).toHaveLength(1 + 4) // trunk + 4 data runs (16 panels / port at 525k)
    const wallEq = p.equipment.find((e) => e.id === w.equipmentId)!
    expect(wallEq.product.ports.find((x) => x.id === 'data.1')!.label).toBe('Data 1 (1A-1)')
    expect(auto.some((c) => c.from.equipment === xd.id && c.from.port === 'out.3' && c.to.port === 'data.3')).toBe(true)
    // shrink → fewer data runs, the stale cable goes
    w.cols = 4
    syncLedDiagram(p)
    expect(p.cables.filter((c) => c.ledAuto)).toHaveLength(1 + 2)
    // and the links show in a Video view
    createView(p, { name: 'Video', domains: ['video'] })
    const v = viewsOf(p).find((x) => x.name === 'Video')!
    expect(viewPortIds(v, xd).has('out.1')).toBe(true)
    expect(viewPortIds(v, proc).has('trunk.1')).toBe(true)
  })
})

import { ledSheets, defaultLedPrint, compMaskSVG, compTemplateSVG, processorMapSVG, ledBOM, drawingSet } from './index'
describe('LED drawing set', () => {
  it('prints maps, system, processor maps, structure, cables, BOM and pixel maps', () => {
    const p = newProject()
    const pr = newLedProcessor(p, 'bromptonSX40')
    const a = newLedWall(p, BP2, 10, 5); a.name = 'Main Wall'; a.colAngles = Array(9).fill(5)
    const b = newLedWall(p, BP2, 4, 2); b.attach = { wallId: a.id, edge: 'top', angle: 0, offset: 2 }
    const sheets = ledSheets(p, { ...defaultLedPrint(), rear: true, extras: ['system', 'processors', 'structure', 'cables', 'bom', 'pixel'] })
    // 2 walls × 2 maps + system + 1 processor + 2 structure (curved + attached) + cables + BOM + 2 pixel maps
    expect(sheets).toHaveLength(4 + 1 + 1 + 2 + 1 + 1 + 2)
    expect(sheets.names![0]).toBe('System overview')
    expect(sheets.join('')).toContain('VIEWED FROM REAR')
    expect(sheets.join('')).toContain('1A-1')
    expect(ledBOM(p).find((r) => r[0].startsWith('LED panel'))![1]).toBe(String(58 + 6))
    expect(processorMapSVG(p, pr.id)!.w).toBe(3840)
    expect(compMaskSVG(p).svg).toContain('fill="#fff"')
    expect(compTemplateSVG(p).svg).toContain('MAIN WALL')
    expect(drawingSet(p).some((s) => s.id === 'led:set')).toBe(true)
  })
})
