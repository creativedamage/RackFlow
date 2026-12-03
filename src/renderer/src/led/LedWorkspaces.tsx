import { useRef, useState } from 'react'
import {
  autoPack, compFit, compMaskSVG, compRects, compSlices, compTemplateSVG, distroName, ledBOM, ledReport, ledSettings, procColor, processorMapSVG,
  setFeedCanvas, slicesCSV, usesDistros, fmtWt, type LedIssue, type Project,
} from '@core/index'
import { useStore } from '../store'
import { Empty, SeverityIcon } from '../components/ui'
import { downloadBlob, downloadPNG, ledApply, useLedUI } from './ledState'

const fmt = (n: number) => n.toLocaleString('en-US')
const fileBase = (p: Project) => p.info.name || 'Project'

/** Drag rectangles on a pixel canvas (processor input or content comp). */
function PixelCanvas({ w, h, rects, onMove, children }: {
  w: number; h: number
  rects: { key: string; x: number; y: number; w: number; h: number; color: string; label: string; sub: string; bad?: boolean }[]
  onMove: (key: string, x: number, y: number) => void
  children?: React.ReactNode
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number; x: number; y: number } | null>(null)
  const toPx = (e: React.PointerEvent) => {
    const m = svgRef.current!.getScreenCTM()!.inverse()
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    return { x: pt.x, y: pt.y }
  }
  const allW = Math.max(w, ...rects.map((r) => r.x + r.w)), allH = Math.max(h, ...rects.map((r) => r.y + r.h))
  const minX = Math.min(0, ...rects.map((r) => r.x)), minY = Math.min(0, ...rects.map((r) => r.y))
  const pad = Math.max(allW - minX, allH - minY) * 0.03
  const font = Math.max(14, Math.min(allW, allH) / 40)
  return (
    <svg ref={svgRef} className="led-pixcanvas" viewBox={`${minX - pad} ${minY - pad} ${allW - minX + pad * 2} ${allH - minY + pad * 2}`} preserveAspectRatio="xMidYMid meet"
      onPointerMove={(e) => { if (!drag) return; const p = toPx(e); setDrag({ ...drag, x: Math.round(p.x - drag.dx), y: Math.round(p.y - drag.dy) }) }}
      onPointerUp={() => { if (drag) onMove(drag.key, drag.x, drag.y); setDrag(null) }}>
      <rect x={0} y={0} width={w} height={h} fill="#16181c" stroke="#868e96" strokeWidth={font / 6} />
      <text x={4} y={-font * 0.4} fontSize={font * 0.8} fill="var(--text-2)">{w} × {h}</text>
      {children}
      {rects.map((r) => {
        const at = drag?.key === r.key ? { x: drag.x, y: drag.y } : r
        return (
          <g key={r.key} style={{ cursor: 'move' }} onPointerDown={(e) => { e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId); const p = toPx(e); setDrag({ key: r.key, dx: p.x - r.x, dy: p.y - r.y, x: r.x, y: r.y }) }}>
            <rect x={at.x} y={at.y} width={r.w} height={r.h} fill={r.color} fillOpacity={0.5} stroke={r.bad ? '#ff6b6b' : r.color} strokeWidth={font / 5} />
            <text x={at.x + r.w / 2} y={at.y + r.h / 2 - font * 0.5} fontSize={font} fontWeight="bold" textAnchor="middle" fill="#fff">{r.label}</text>
            <text x={at.x + r.w / 2} y={at.y + r.h / 2 + font * 0.9} fontSize={font * 0.7} textAnchor="middle" fill="#fff">{r.w}×{r.h} @ {at.x},{at.y}{r.sub ? ` · ${r.sub}` : ''}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** Processor Map: where each wall (section) sits on a processor's input canvas. */
export function ProcessorMap() {
  const project = useStore((s) => s.project)
  const { mapProc, set } = useLedUI()
  const procs = project.ledProcessors ?? []
  const pr = procs.find((x) => x.id === mapProc) ?? procs[0]
  if (!pr) return <div className="led-canvas"><Empty title="No processors yet"><p>Add an LED processor in the sidebar, assign walls to it, and lay them out on its input canvas here.</p></Empty></div>
  const rep = ledReport(project)
  const r = rep.processors.get(pr.id)!
  const issues = rep.issues.filter((i) => i.processorId === pr.id && /canvas/.test(i.message))
  return (
    <section className="led-canvas">
      <div className="led-bar">
        {procs.map((x) => <button key={x.id} className={`led-chip-btn ${x.id === pr.id ? 'on' : ''}`} style={{ ['--c' as string]: procColor(project, x.id) }} onClick={() => set({ mapProc: x.id })}>{x.name}</button>)}
        <span className="spacer" />
        <button onClick={() => ledApply('Auto-Pack Canvas', (d) => autoPack(d, pr.id))}>Auto-Pack</button>
        <button onClick={() => { const img = processorMapSVG(project, pr.id); if (img) void downloadPNG(`${fileBase(project)} ${pr.name} map.png`, img) }}>Export PNG</button>
      </div>
      <div className="led-pixwrap">
        {!r.slots.length ? <Empty title={`Nothing on ${pr.name} yet`}><p>Pick this processor under a wall's “Driven by”, or paint panels onto it on the Processors layer.</p></Empty> : (
          <PixelCanvas w={pr.inputW} h={pr.inputH}
            rects={r.slots.map((s) => ({ key: `${s.wallId}:${s.feed}`, x: s.x, y: s.y, w: s.w, h: s.h, color: project.ledWalls?.find((w) => w.id === s.wallId)?.color ?? '#4F8CFF', label: s.name, sub: `${fmt(s.pixels)} px`, bad: s.x < 0 || s.y < 0 || s.x + s.w > pr.inputW || s.y + s.h > pr.inputH }))}
            onMove={(key, x, y) => { const [wid, f] = key.split(':'); ledApply('Move on Canvas', (d) => { const w = d.ledWalls?.find((q) => q.id === wid); if (w) setFeedCanvas(w, +f, x, y) }) }} />
        )}
      </div>
      <div className="led-legend">
        <span className="muted small">{pr.name}: {fmt(r.pixelsUsed)} of {fmt(r.spec.maxPixels)} px · {r.portsNeeded}/{r.portsAvailable} ports{usesDistros(r.spec) ? ` · ${r.distrosUsed} ${r.spec.distributorName}${r.distrosUsed === 1 ? '' : 's'}` : ''} · drag a wall to move it (overlaps = mirrored content)</span>
        {issues.map((i, k) => <span key={k} className="led-issue small"><SeverityIcon s={i.level} /> {i.message}</span>)}
      </div>
    </section>
  )
}

/** Comp & Mask: walls in the media-server composition, mask / template PNGs and the slice list. */
export function CompMask() {
  const project = useStore((s) => s.project)
  const rep = ledReport(project)
  const st = ledSettings(project)
  const rects = compRects(project, rep)
  const need = compFit(rects)
  const slices = compSlices(project, rep)
  if (!project.ledWalls?.length) return <div className="led-canvas"><Empty title="No walls yet"><p>Add an LED wall first.</p></Empty></div>
  return (
    <section className="led-canvas">
      <div className="led-bar">
        <span className="muted small">Comp {st.compW} × {st.compH}{(need.w > st.compW || need.h > st.compH) ? ` – walls need ${need.w} × ${need.h}` : ''}</span>
        <button className="mini" onClick={() => ledApply('Fit Comp', (d) => { d.ledSettings = { ...(d.ledSettings ?? {}), compW: need.w, compH: need.h } })}>Fit to Walls</button>
        <button className="mini" onClick={() => ledApply('Stage Layout', (d) => d.ledWalls?.forEach((w) => { if (w.comp && !w.comp.hidden) w.comp = undefined }))}>Reset to Stage Layout</button>
        <span className="spacer" />
        <button onClick={() => void downloadPNG(`${fileBase(project)} LED mask.png`, compMaskSVG(project))}>Mask PNG</button>
        <button onClick={() => void downloadPNG(`${fileBase(project)} LED template.png`, compTemplateSVG(project))}>Template PNG</button>
        <button onClick={() => downloadBlob(`${fileBase(project)} LED slices.csv`, new Blob([slicesCSV(project)], { type: 'text/csv' }))}>Slices CSV</button>
      </div>
      <div className="led-pixwrap">
        <PixelCanvas w={st.compW} h={st.compH}
          rects={rects.map((r) => { const w = project.ledWalls!.find((q) => q.id === r.wallId)!; return { key: r.wallId, x: r.x, y: r.y, w: r.w, h: r.h, color: w.color ?? '#4F8CFF', label: w.name, sub: r.placed ? '' : 'stage layout', bad: r.x < 0 || r.y < 0 || r.x + r.w > st.compW || r.y + r.h > st.compH } })}
          onMove={(key, x, y) => ledApply('Move in Comp', (d) => { const w = d.ledWalls?.find((q) => q.id === key); if (w) w.comp = { x, y } })} />
      </div>
      <div className="led-slices">
        <table className="led-table">
          <thead><tr><th>Slice</th><th>Comp X</th><th>Comp Y</th><th>W</th><th>H</th><th>Processor</th><th>Server</th><th>Output</th><th>Desktop</th><th>On output</th></tr></thead>
          <tbody>{slices.map((s, i) => (
            <tr key={i}><td>{s.name}</td><td>{s.compX}</td><td>{s.compY}</td><td>{s.w}</td><td>{s.h}</td><td>{s.processor}</td><td>{s.server}</td><td>{s.output ?? '—'}</td><td>{s.desktopX != null ? `${s.desktopX},${s.desktopY}` : '—'}</td><td>{s.outputX},{s.outputY}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  )
}

/** Resources: totals, processor loads, power and every check. */
export function Resources() {
  const project = useStore((s) => s.project)
  const setStore = useStore((s) => s.set)
  const ui = useLedUI()
  const rep = ledReport(project)
  const t = rep.totals
  const go = (i: LedIssue) => {
    if (i.wallId) { setStore({ selectedLedWall: i.wallId }); ui.set({ tab: 'map', focus: { kind: 'wall' }, layer: i.kind === 'power' ? 'power' : 'data' }) }
    else if (i.processorId) ui.set({ focus: { kind: 'processor', id: i.processorId }, tab: /canvas/.test(i.message) ? 'procmap' : 'resources', mapProc: i.processorId })
  }
  return (
    <section className="led-canvas led-resources">
      <div className="led-cards">
        <div><b>{fmt(t.panels)}</b><span>panels</span></div>
        <div><b>{(t.pixels / 1e6).toFixed(2)} M</b><span>pixels</span></div>
        <div><b>{t.dataRuns}</b><span>data runs</span></div>
        <div><b>{t.circuits}</b><span>circuits</span></div>
        <div><b>{(t.wMax / 1000).toFixed(1)} kW</b><span>max · {(t.wAvg / 1000).toFixed(1)} kW typ</span></div>
        <div><b>{fmtWt(t.kg, 0)}</b><span>panel weight</span></div>
        <div><b>{fmt(Math.round(t.wAvg * 3.412))}</b><span>BTU/h</span></div>
        {t.feeder && <div><b>{t.feeder} A</b><span>3Φ feeder</span></div>}
      </div>

      <h4>Checks</h4>
      {!rep.issues.length && <p className="muted small">✓ No problems found.</p>}
      <ul className="led-issues">
        {rep.issues.map((i, k) => <li key={k}><button className="link" onClick={() => go(i)}><SeverityIcon s={i.level} /> {i.message}</button></li>)}
      </ul>

      {(project.ledProcessors?.length ?? 0) > 0 && (<>
        <h4>Processors</h4>
        <table className="led-table">
          <thead><tr><th>Processor</th><th>Model</th><th>Ports</th><th>Distros</th><th>Pixel load</th><th>Input</th><th>Source</th><th>Walls</th></tr></thead>
          <tbody>{(project.ledProcessors ?? []).map((pr) => {
            const r = rep.processors.get(pr.id)!
            const sv = project.ledServers?.find((x) => x.id === pr.serverId)
            return (
              <tr key={pr.id} onClick={() => ui.set({ focus: { kind: 'processor', id: pr.id } })}>
                <td><span className="led-dot" style={{ background: procColor(project, pr.id) }} />{pr.name}</td>
                <td>{r.spec.vendor} {r.spec.name}</td>
                <td className={r.portsNeeded > r.portsAvailable ? 'bad' : ''}>{r.portsNeeded} / {r.portsAvailable}</td>
                <td>{usesDistros(r.spec) ? `${r.distrosUsed} ${r.spec.distributorName} (${Array.from({ length: r.distrosUsed }, (_, d) => distroName(pr, d)).join(', ')})` : '—'}</td>
                <td className={r.pixelsUsed > r.spec.maxPixels ? 'bad' : ''}>{Math.round((100 * r.pixelsUsed) / r.spec.maxPixels)}%</td>
                <td>{pr.inputW}×{pr.inputH}</td>
                <td>{sv ? `${sv.name} out ${(pr.serverOutput ?? 0) + 1}` : '—'}</td>
                <td>{r.wallIds.map((id) => project.ledWalls?.find((w) => w.id === id)?.name).join(', ')}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </>)}

      <h4>Power</h4>
      <table className="led-table">
        <thead><tr><th>Circuit</th><th>Wall</th><th>Panels</th><th>Load</th><th>Phase</th></tr></thead>
        <tbody>{(project.ledWalls ?? []).flatMap((w) => (rep.walls.get(w.id)?.powerRuns ?? []).map((r, i) => (
          <tr key={`${w.id}${i}`}><td>{r.label}</td><td>{w.name}</td><td>{r.cells.length}</td><td className={r.amps > w.power.circuitAmps * ledSettings(project).derate ? 'bad' : ''}>{r.amps.toFixed(1)} A of {w.power.circuitAmps} A</td><td>{r.phase ?? '—'}</td></tr>
        )))}</tbody>
      </table>
      {Object.keys(t.lineAmps).length > 0 && <p className="muted small">Per leg: {Object.entries(t.lineAmps).sort().map(([l, a]) => `${l} ${a.toFixed(1)} A`).join(' · ')}{t.feeder ? ` → ${t.feeder} A feeder` : ''}</p>}

      <h4>Bill of materials</h4>
      <table className="led-table">
        <thead><tr><th>Item</th><th>Qty</th><th>Note</th></tr></thead>
        <tbody>{ledBOM(project).map((r, i) => <tr key={i}><td>{r[0]}</td><td>{r[1]}</td><td className="muted">{r[2]}</td></tr>)}</tbody>
      </table>
    </section>
  )
}
