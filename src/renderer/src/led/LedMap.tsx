import { useMemo, useRef, useState } from 'react'
import {
  ANGLE_PRESETS, angleForRadius, assignCells, chainColor, dataCaps, circuitCap, fitAngles, ledMapSVG, ledReport, procColor, radiusForAngle,
  runsToCustom, splitWall, structureSVG, wallSources, fmtFtIn, type LedWall, type Project,
} from '@core/index'
import { useStore } from '../store'
import { Modal, NumberInput, Segmented, Select, Toggle } from '../components/ui'
import { updateWall, useLedUI, type LedLayer } from './ledState'

/** Wall Map workspace: Data / Power / Processors / Structure layers over the panel grid. */
export function LedMap({ wall, onPrint }: { wall: LedWall; onPrint: () => void }) {
  const project = useStore((s) => s.project)
  const { layer, rear, editShape, run, brush, set } = useLedUI()
  const kind = layer === 'power' ? 'power' : 'data'
  const s = kind === 'data' ? wall.data : wall.power
  const custom = (layer === 'data' || layer === 'power') && !!s.custom
  const rep = ledReport(project)
  const wr = rep.walls.get(wall.id)
  const runs = kind === 'data' ? wr?.dataRuns ?? [] : wr?.powerRuns ?? []
  const [splitting, setSplitting] = useState(false)

  const view = layer === 'power' ? 'power' : layer === 'processors' ? 'processors' : 'data'
  const sources = useMemo(() => wallSources(project, wall, view), [project, wall, view])
  const interactive = editShape || custom || layer === 'processors'
  const svg = useMemo(() => layer === 'structure' ? structureSVG(wall)
    : ledMapSVG(wall, view, { showRemoved: true, interactive, sources, project, rear, selectedRun: custom ? run + 1 : undefined, noRuns: editShape && layer !== 'processors' }),
  [wall, view, layer, interactive, sources, project, rear, custom, run, editShape])

  // Drag strokes: collect panels under the pointer, highlight them, commit once on release.
  const stroke = useRef<{ cells: string[]; alt: boolean; first?: boolean } | null>(null)
  const cellAt = (e: React.PointerEvent) => (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest('[data-cell]')
  const onDown = (e: React.PointerEvent) => {
    if (!interactive || e.button !== 0) return
    const el = cellAt(e)
    if (!el) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    stroke.current = { cells: [], alt: e.altKey, first: wall.removed.includes(el.getAttribute('data-cell')!) }
    onMove(e)
  }
  const onMove = (e: React.PointerEvent) => {
    const st = stroke.current
    if (!st) return
    const el = cellAt(e)
    const k = el?.getAttribute('data-cell')
    if (!k || st.cells.includes(k)) return
    st.cells.push(k)
    el!.classList.add(st.alt ? 'led-hit-off' : 'led-hit')
  }
  const onUp = () => {
    const st = stroke.current
    stroke.current = null
    if (!st || !st.cells.length) return
    const cells = st.cells
    if (editShape && layer !== 'processors') {
      // First panel decides: take out, or put back.
      updateWall(wall.id, cells.length > 1 ? 'Edit Wall Shape' : 'Toggle Panel', (w) => {
        const set = new Set(w.removed)
        for (const k of cells) { if (st.first) set.delete(k); else set.add(k) }
        w.removed = [...set]
      })
    } else if (layer === 'processors') {
      const pr = brush || wall.processorId
      updateWall(wall.id, 'Assign Panels', (w) => assignCells(w, cells, pr || undefined))
    } else if (custom) {
      updateWall(wall.id, st.alt ? 'Remove From Run' : 'Add To Run', (w) => {
        const c = kind === 'data' ? w.data : w.power
        const rs = c.runs ?? (c.runs = [])
        if (st.alt) { for (const r of rs) r.cells = r.cells.filter((k) => !cells.includes(k)); return }
        while (rs.length <= run) rs.push({ cells: [] })
        for (const [i, r] of rs.entries()) if (i !== run) r.cells = r.cells.filter((k) => !cells.includes(k))
        rs[run].cells = [...rs[run].cells.filter((k) => !cells.includes(k)), ...cells]
      })
    }
  }

  const setCustom = (on: boolean) => updateWall(wall.id, on ? 'Custom Runs' : 'Pattern Runs', (w, d) => {
    const c = kind === 'data' ? w.data : w.power
    if (on && !c.runs?.length) c.runs = runsToCustom(w, kind, kind === 'data' ? dataCaps(d, w) : [circuitCap(w, d)])
    c.custom = on
    set({ run: 0 })
  })
  const editRuns = (label: string, fn: (rs: { cells: string[]; port?: number }[]) => void) => updateWall(wall.id, label, (w) => {
    const c = kind === 'data' ? w.data : w.power
    c.runs = c.runs ?? []
    fn(c.runs)
  })
  const procs = project.ledProcessors ?? []
  const runPr = custom && kind === 'data' ? procs.find((x) => x.id === (wr?.dataRuns[run]?.processorId)) : undefined

  return (
    <section className="led-canvas">
      <div className="led-bar">
        <Segmented<LedLayer> value={layer} onChange={(v) => set({ layer: v, run: 0 })} options={[
          { value: 'data', label: 'Data', title: 'Processor ports → panels' },
          { value: 'power', label: 'Power', title: 'Circuits → panels' },
          { value: 'processors', label: 'Processors', title: 'Paint which processor drives which panels' },
          { value: 'structure', label: 'Structure', title: 'Curves, hinges, headers and wings' },
        ]} />
        {layer !== 'structure' && <Toggle label="Edit shape" checked={editShape} onChange={(v) => set({ editShape: v })} />}
        {layer !== 'structure' && <Segmented value={rear ? 'rear' : 'front'} onChange={(v) => set({ rear: v === 'rear' })} options={[{ value: 'front', label: 'Front' }, { value: 'rear', label: 'Rear', title: 'As the crew sees it while wiring' }]} />}
        {(layer === 'data' || layer === 'power') && !editShape && <Toggle label="Custom runs" checked={custom} onChange={setCustom} />}
        <span className="spacer" />
        <button onClick={onPrint}>Print / Export…</button>
      </div>

      {custom && !editShape && (
        <div className="led-bar led-runbar">
          <span className="muted small">Run</span>
          {(s.runs ?? []).map((r, i) => (
            <button key={i} className={`led-chip-btn ${i === run ? 'on' : ''}`} style={{ ['--c' as string]: chainColor(kind, i + 1) }} onClick={() => set({ run: i })}>
              {kind === 'data' && wr?.dataRuns[i]?.processorId ? wr.dataRuns[i].label : i + 1} · {r.cells.length}
            </button>
          ))}
          <button className="mini" onClick={() => { editRuns('New Run', (rs) => { rs.push({ cells: [] }) }); set({ run: s.runs?.length ?? 0 }) }}>＋ New Run</button>
          <span className="sep" />
          <button className="mini" disabled={!s.runs?.[run]} onClick={() => editRuns('Reverse Run', (rs) => { rs[run].cells.reverse() })}>Reverse</button>
          <button className="mini" disabled={!s.runs?.[run]} onClick={() => editRuns('Clear Run', (rs) => { rs[run].cells = [] })}>Clear</button>
          <button className="mini" disabled={!s.runs?.[run]} onClick={() => { editRuns('Delete Run', (rs) => { rs.splice(run, 1) }); set({ run: Math.max(0, run - 1) }) }}>Delete</button>
          {kind === 'data' && runPr && s.runs?.[run] && (<>
            <span className="muted small">Port</span>
            <Select<number> value={s.runs[run].port ?? -1} width={90} onChange={(v) => editRuns('Pin Port', (rs) => { rs[run].port = v < 0 ? undefined : v })}
              options={[{ value: -1, label: 'Auto' }, ...Array.from({ length: Math.max(rep.processors.get(runPr.id)?.hardMax ?? 0, 1) }, (_, i) => ({ value: i, label: portLabelOf(project, runPr.id, i) }))]} />
          </>)}
          <span className="spacer" />
          <span className="muted small">Drag across panels to add · ⌥-drag to remove</span>
        </div>
      )}

      {layer === 'processors' && !editShape && (
        <div className="led-bar led-runbar">
          <span className="muted small">Paint</span>
          {!procs.length && <span className="muted small">Add a processor in the sidebar first.</span>}
          {procs.map((pr) => (
            <button key={pr.id} className={`led-chip-btn ${(brush || wall.processorId) === pr.id ? 'on' : ''}`} style={{ ['--c' as string]: procColor(project, pr.id) }} onClick={() => set({ brush: pr.id })}>{pr.name}</button>
          ))}
          {procs.length > 1 && <button className="mini" onClick={() => setSplitting(true)}>Split Across Processors…</button>}
          {!!wall.zones?.length && <button className="mini" onClick={() => updateWall(wall.id, 'Unsplit Wall', (w) => { w.zones = undefined })}>Unsplit</button>}
          <span className="spacer" />
          <span className="muted small">Drag across panels to hand them to the processor</span>
        </div>
      )}

      <div className={`led-svg ${interactive ? 'editing' : ''} ${layer === 'structure' ? 'structure' : ''}`}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        dangerouslySetInnerHTML={{ __html: svg }} />

      {layer === 'structure' ? <StructureEditor wall={wall} /> : (
        <div className="led-legend">
          {layer === 'processors'
            ? (wr?.feeds ?? []).filter((f) => f.cells.size).map((f) => {
              const pr = procs.find((x) => x.id === f.processorId)
              return <span key={f.index} className="led-chip" style={{ ['--c' as string]: procColor(project, f.processorId) }}>{f.tag ? `${f.tag} · ` : ''}{pr?.name ?? 'No processor'} · {f.cells.size - wall.removed.filter((k) => f.cells.has(k)).length} panels</span>
            })
            : runs.map((r, i) => (
              <span key={i} className="led-chip" style={{ ['--c' as string]: chainColor(kind, i + 1) }} title={'loadPercent' in r ? `${Math.round(r.loadPercent)}% of port capacity` : `${r.amps.toFixed(1)} A`}>
                {'loadPercent' in r ? (r.processorId ? r.label : `Port ${i + 1}`) : (r.phase ? `${r.label} · ${r.phase}` : r.label)}: {r.cells.length} panel{r.cells.length === 1 ? '' : 's'}
                {'loadPercent' in r ? ` · ${Math.round(r.loadPercent)}%` : ` · ${r.amps.toFixed(1)} A`}
                {sources.get(i + 1) ? ` ◂ ${sources.get(i + 1)}` : ''}
              </span>
            ))}
          {layer !== 'processors' && <span className="muted small">Dashed line + tag = home run (where the cable from the {kind === 'data' ? 'processor' : 'distro'} lands).</span>}
        </div>
      )}
      {splitting && <SplitDialog project={project} wall={wall} onClose={() => setSplitting(false)} />}
    </section>
  )
}

function portLabelOf(p: Project, procId: string, i: number) {
  const r = ledReport(p).processors.get(procId)
  if (!r) return String(i + 1)
  const pr = r.processor
  return r.spec.trunks > 0 ? `${pr.number}${String.fromCharCode(65 + Math.floor(i / r.spec.portsPerDistributor))}-${(i % r.spec.portsPerDistributor) + 1}` : `${pr.number}-P${i + 1}`
}

function SplitDialog({ project, wall, onClose }: { project: Project; wall: LedWall; onClose: () => void }) {
  const procs = project.ledProcessors ?? []
  const [pick, setPick] = useState<string[]>(procs.slice(0, 2).map((x) => x.id))
  const [axis, setAxis] = useState<'columns' | 'rows'>('columns')
  return (
    <Modal title={`Split ${wall.name} Across Processors`} onClose={onClose} footer={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancel</button>
      <button className="primary" disabled={pick.length < 2} onClick={() => { updateWall(wall.id, 'Split Wall', (w) => splitWall(w, pick, axis)); onClose() }}>Split</button>
    </>}>
      <p className="muted small">The wall is cut into equal sections, one per processor, in the order picked. Each section gets its own runs and its own place on that processor's input canvas. Paint panels afterwards to fine-tune.</p>
      {procs.map((pr) => (
        <Toggle key={pr.id} label={`${pick.includes(pr.id) ? `${pick.indexOf(pr.id) + 1}. ` : ''}${pr.name}`} checked={pick.includes(pr.id)} onChange={(v) => setPick(v ? [...pick, pr.id] : pick.filter((x) => x !== pr.id))} />
      ))}
      <div style={{ marginTop: 10 }}>
        <Segmented value={axis} onChange={setAxis} options={[{ value: 'columns', label: 'Left / right (by column)' }, { value: 'rows', label: 'Top / bottom (by row)' }]} />
      </div>
    </Modal>
  )
}

/** Hinge angles between columns / rows, with the curve-radius helper. */
function StructureEditor({ wall }: { wall: LedWall }) {
  const pw = wall.panel.widthMM / 1000
  const [radius, setRadius] = useState<number | null>(null)
  const cols = wall.colAngles ?? []
  const rows = wall.rowAngles ?? []
  const setCol = (i: number, a: number) => updateWall(wall.id, 'Hinge Angle', (w) => { w.colAngles = w.colAngles ?? []; fitAngles(w); while (w.colAngles.length < w.cols - 1) w.colAngles.push(0); w.colAngles[i] = a })
  const setRow = (i: number, a: number) => updateWall(wall.id, 'Hinge Angle', (w) => { w.rowAngles = w.rowAngles ?? []; while (w.rowAngles.length < w.rows - 1) w.rowAngles.push(0); w.rowAngles[i] = a })
  const opts = ANGLE_PRESETS.map((a) => ({ value: a, label: `${a > 0 ? '+' : ''}${a}°` }))
  const angleOpts = (cur: number) => (opts.some((o) => o.value === cur) ? opts : [...opts, { value: cur, label: `${cur}°` }])
  return (
    <div className="led-structure form">
      <div className="row-gap">
        <b>Curve</b>
        <span className="muted small">Radius</span>
        <NumberInput value={radius} allowEmpty min={0.3} step={0.5} unit="m" width={70} onCommit={setRadius} />
        {radius ? <span className="muted small">→ {angleForRadius(radius, pw).toFixed(2)}° per hinge</span> : null}
        <button className="mini" disabled={!radius} onClick={() => updateWall(wall.id, 'Curve Wall', (w) => { w.colAngles = Array.from({ length: w.cols - 1 }, () => Math.round(angleForRadius(radius!, pw) * 100) / 100) })}>Apply (concave)</button>
        <button className="mini" disabled={!radius} onClick={() => updateWall(wall.id, 'Curve Wall', (w) => { w.colAngles = Array.from({ length: w.cols - 1 }, () => -Math.round(angleForRadius(radius!, pw) * 100) / 100) })}>Apply (convex)</button>
        <button className="mini" disabled={!cols.some(Boolean) && !rows.some(Boolean)} onClick={() => updateWall(wall.id, 'Flatten Wall', (w) => { w.colAngles = undefined; w.rowAngles = undefined })}>Flatten</button>
      </div>
      {wall.cols > 1 && (
        <div className="led-hinges">
          <span className="muted small">Column hinges (left → right)</span>
          <div className="led-hinge-row">
            {Array.from({ length: wall.cols - 1 }, (_, i) => {
              const a = cols[i] ?? 0
              return (
                <label key={i} title={a ? `Radius ${fmtFtIn(radiusForAngle(a, pw))}` : 'Flat'}>
                  <span>{i + 1}|{i + 2}</span>
                  <Select<number> value={a} width={66} options={angleOpts(a)} onChange={(v) => setCol(i, v)} />
                </label>
              )
            })}
          </div>
        </div>
      )}
      {wall.rows > 1 && (
        <div className="led-hinges">
          <span className="muted small">Row hinges (bottom → top) – + tilts upper rows toward the audience</span>
          <div className="led-hinge-row">
            {Array.from({ length: wall.rows - 1 }, (_, i) => {
              const a = rows[i] ?? 0
              return (
                <label key={i}>
                  <span>{i + 1}|{i + 2}</span>
                  <Select<number> value={a} width={66} options={angleOpts(a)} onChange={(v) => setRow(i, v)} />
                </label>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
