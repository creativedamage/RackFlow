import { useState } from 'react'
import {
  CHUNKINGS, LED_PROCESSORS, PATTERN_PRESETS, PROCESSOR_PRESETS, START_CORNERS, WALL_COLORS, chainPreset, clampProcessor, ledReport, ledSettings, modelsThatFit,
  nodeGeom, placeInFreeSpace, procColor, processorSpec, recommend, removeLedProcessorDevices, setPreset, syncLedDiagram, syncLedWallDevice, usesDistros, wallCode, wallStats,
  dataCaps, circuitCap, fmtFtIn, fmtWt, type ChainSettings, type LedWall, type PatternPreset, type Project, type StartCorner, type Chunking,
} from '@core/index'
import { useStore } from '../store'
import { Field, NumberInput, Select, TextInput, Toggle } from '../components/ui'
import { viewCenterNow } from '../diagram/placement'
import { ledApply, updateProc, updateServer, updateWall, useLedUI } from './ledState'
import { PanelPicker } from './LedView'

const RES = [[1920, 1080], [2048, 1080], [2560, 1440], [3840, 2160], [4096, 2160]]
const FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 119.88, 120]

function Pattern({ wall, kind }: { wall: LedWall; kind: 'data' | 'power' }) {
  const project = useStore((s) => s.project)
  const s: ChainSettings = kind === 'data' ? wall.data : wall.power
  const preset = chainPreset(s)
  const cap = kind === 'data' ? Math.min(...dataCaps(project, wall)) : circuitCap(wall, project)
  const label = kind === 'data' ? 'Data Pattern' : 'Power Pattern'
  const upd = (fn: (c: ChainSettings) => void) => updateWall(wall.id, label, (w) => fn(kind === 'data' ? w.data : w.power))
  if (s.custom) return <p className="muted small">Hand-wired runs ({s.runs?.length ?? 0}). Turn off “Custom runs” on the map to go back to a pattern.</p>
  const rec = preset === 'recommend' ? recommend(wall, cap, s) : null
  return (<>
    <Field label="Pattern"><Select<PatternPreset> value={preset} options={PATTERN_PRESETS.map((x) => ({ value: x.value, label: x.label }))} onChange={(v) => upd((c) => setPreset(c, v))} /></Field>
    <Field label="Home run"><Select<StartCorner> value={s.start} options={START_CORNERS} onChange={(v) => upd((c) => { c.start = v })} /></Field>
    {preset !== 'recommend' && <Field label="Runs"><Select<Chunking> value={s.chunk ?? 'lines'} options={CHUNKINGS} onChange={(v) => upd((c) => { c.chunk = v })} /></Field>}
    <Field label={`Max / ${kind === 'data' ? 'port' : 'circuit'}`} hint="Leave empty to calculate">
      <NumberInput value={s.maxPanels || null} allowEmpty min={1} onCommit={(v) => upd((c) => { c.maxPanels = v ?? undefined })} unit={s.maxPanels ? 'panels' : `auto (${cap})`} width={60} />
    </Field>
    {rec && <p className="muted small">↳ {rec.summary}</p>}
  </>)
}

export function WallInspector({ wall, peek }: { wall: LedWall; peek?: boolean }) {
  const project = useStore((s) => s.project)
  const set = useStore((s) => s.set)
  const apply = useStore((s) => s.apply)
  const st = wallStats(wall, project)
  const wr = ledReport(project).walls.get(wall.id)
  const onDiagram = !!wall.equipmentId && project.equipment.some((e) => e.id === wall.equipmentId)
  const [panelEdit, setPanelEdit] = useState(false)
  const procs = project.ledProcessors ?? []
  const others = (project.ledWalls ?? []).filter((w) => w.id !== wall.id)
  const upd = (label: string, fn: (w: LedWall, d: Project) => void) => updateWall(wall.id, label, fn)
  const preset = PROCESSOR_PRESETS.find((p) => p.px === wall.data.portCapacityPx)?.key ?? 'custom'
  return (
    <aside className={`led-settings form ${peek ? 'peek' : ''}`}>
      <h4>Wall</h4>
      <Field label="Name"><TextInput value={wall.name} onCommit={(v) => upd('Rename LED Wall', (w) => { w.name = v || w.name })} /></Field>
      <Field label="Code" hint="Circuit labels (MW-C1)"><TextInput value={wall.code ?? ''} placeholder={wallCode({ ...wall, code: undefined })} onCommit={(v) => upd('Wall Code', (w) => { w.code = v.trim().toUpperCase() || undefined })} /></Field>
      <Field label="Colour">
        <span className="led-swatches">{WALL_COLORS.map((c) => <button key={c} className={wall.color === c ? 'on' : ''} onClick={() => upd('Wall Colour', (w) => { w.color = c })}><i style={{ background: c }} /></button>)}</span>
      </Field>
      <Field label="Panel">
        <span className="led-panel-name">{wall.panel.manufacturer} {wall.panel.model} <button className="mini" onClick={() => setPanelEdit(true)}>Change…</button></span>
      </Field>
      <Field label="Columns"><NumberInput value={wall.cols} min={1} max={200} onCommit={(v) => upd('Wall Size', (w) => { w.cols = v ?? w.cols; w.removed = w.removed.filter((k) => +k.split(',')[0] < w.cols) })} /></Field>
      <Field label="Rows"><NumberInput value={wall.rows} min={1} max={200} onCommit={(v) => upd('Wall Size', (w) => { w.rows = v ?? w.rows; w.removed = w.removed.filter((k) => +k.split(',')[1] < w.rows) })} /></Field>
      {wall.removed.length > 0 && <p className="muted small">{wall.removed.length} panel{wall.removed.length === 1 ? '' : 's'} removed · <a href="#" onClick={(e) => { e.preventDefault(); upd('Restore Panels', (w) => { w.removed = [] }) }}>restore all</a></p>}

      <h4>Totals</h4>
      <dl className="kv led-stats">
        <dt>Panels</dt><dd>{st.panels}</dd>
        <dt>Resolution</dt><dd>{st.pxW} × {st.pxH} px</dd>
        <dt>Aspect</dt><dd>{st.aspect}</dd>
        <dt>Size</dt><dd>{fmtFtIn(st.widthM)} × {fmtFtIn(st.heightM)}</dd>
        <dt>Weight</dt><dd>{fmtWt(st.weightKG, 0)}</dd>
        <dt>Power</dt><dd>{(st.maxWatts / 1000).toFixed(1)} kW max · {st.maxAmps.toFixed(1)} A</dd>
        <dt>Data runs</dt><dd>{st.dataPorts}</dd>
        <dt>Circuits</dt><dd>{st.circuits}</dd>
      </dl>
      {!wall.panel.verified && <p className="muted small">⚠︎ Panel specs are nominal – check them against the manufacturer’s sheet (Change… → edit).</p>}

      <h4>Processor</h4>
      {procs.length ? (<>
        <Field label="Driven by"><Select<string> value={wall.processorId ?? ''} options={[{ value: '', label: '— None —' }, ...procs.map((p) => ({ value: p.id, label: `${p.name} (${processorSpec(p.model, p.customPorts).name})` }))]} onChange={(v) => upd('Wall Processor', (w) => { w.processorId = v || undefined })} /></Field>
        {(wr?.feeds.length ?? 0) > 1 && <p className="muted small">Split into {wr!.feeds.length} sections ({wr!.feeds.map((f) => `${f.tag} → ${procs.find((p) => p.id === f.processorId)?.name ?? 'none'}`).join(', ')}). Paint on the Processors layer.</p>}
        <Field label="Canvas at"><span className="row-gap"><NumberInput value={wall.canvasX ?? 0} width={64} onCommit={(v) => upd('Canvas Position', (w) => { w.canvasX = v ?? 0 })} />,<NumberInput value={wall.canvasY ?? 0} width={64} onCommit={(v) => upd('Canvas Position', (w) => { w.canvasY = v ?? 0 })} /><span className="muted small">px</span></span></Field>
      </>) : <p className="muted small">No processors yet – add one in the sidebar to get port names (1A-3), port loading and canvas checks. Until then the capacity below is used.</p>}

      <h4>Data</h4>
      {!wall.processorId && (<>
        <Field label="Capacity">
          <Select value={preset} onChange={(k) => { const p = PROCESSOR_PRESETS.find((x) => x.key === k); if (p) upd('Port Capacity', (w) => { w.data.portCapacityPx = p.px }) }}
            options={[...PROCESSOR_PRESETS.map((p) => ({ value: p.key, label: p.name })), ...(preset === 'custom' ? [{ value: 'custom', label: 'Custom capacity' }] : [])]} />
        </Field>
        <Field label="Port pixels"><NumberInput value={wall.data.portCapacityPx} step={1000} min={10000} unit="px" width={100} onCommit={(v) => upd('Port Capacity', (w) => { w.data.portCapacityPx = v ?? w.data.portCapacityPx })} /></Field>
      </>)}
      <Field label="Frame rate"><Select value={wall.data.frameRate} onChange={(v) => upd('Frame Rate', (w) => { w.data.frameRate = v })} options={(FPS.includes(wall.data.frameRate) ? FPS : [...FPS, wall.data.frameRate]).map((v) => ({ value: v, label: `${v} Hz` }))} /></Field>
      <Field label="Bit depth"><Select value={wall.data.bitDepth} onChange={(v) => upd('Bit Depth', (w) => { w.data.bitDepth = v })} options={[8, 10, 12].map((v) => ({ value: v, label: `${v}-bit` }))} /></Field>
      <Pattern wall={wall} kind="data" />

      <h4>Power</h4>
      <Field label="Voltage"><Select value={wall.power.voltage} onChange={(v) => upd('Voltage', (w) => { w.power.voltage = v })} options={[100, 110, 120, 208, 220, 230, 240].map((v) => ({ value: v, label: `${v} V` }))} /></Field>
      <Field label="Circuit"><Select value={wall.power.circuitAmps} onChange={(v) => upd('Circuit Size', (w) => { w.power.circuitAmps = v })} options={[10, 13, 15, 16, 20, 30, 32].map((v) => ({ value: v, label: `${v} A` }))} /></Field>
      <p className="muted small">Loads each circuit to {Math.round(ledSettings(project).derate * 100)} % with every panel at {ledSettings(project).powerBasis === 'typical' ? `typical (${wall.panel.typWatts} W)` : `max (${wall.panel.maxWatts} W)`} draw.</p>
      <Pattern wall={wall} kind="power" />

      <h4>Structure</h4>
      <Field label="Rigging"><Select value={wall.rigging ?? 'ground'} onChange={(v) => upd('Rigging', (w) => { w.rigging = v as 'ground' | 'flown' })} options={[{ value: 'ground', label: 'Ground stacked' }, { value: 'flown', label: 'Flown' }]} /></Field>
      <Field label="Attach to">
        <Select<string> value={wall.attach?.wallId ?? ''} onChange={(v) => upd('Attach Wall', (w) => { w.attach = v ? { wallId: v, edge: w.attach?.edge ?? 'top', angle: w.attach?.angle ?? 0, offset: w.attach?.offset ?? 0 } : undefined })}
          options={[{ value: '', label: '— Free-standing —' }, ...others.map((w) => ({ value: w.id, label: w.name }))]} />
      </Field>
      {wall.attach && (<>
        <Field label="Edge"><Select value={wall.attach.edge} onChange={(v) => upd('Attach Edge', (w) => { w.attach!.edge = v })} options={[{ value: 'top', label: 'Top (header)' }, { value: 'left', label: 'Left (wing)' }, { value: 'right', label: 'Right (wing)' }]} /></Field>
        <Field label={wall.attach.edge === 'top' ? 'Tilt' : 'Corner'}><NumberInput value={wall.attach.angle} step={2.5} unit="°" width={70} onCommit={(v) => upd('Attach Angle', (w) => { w.attach!.angle = v ?? 0 })} /></Field>
        <Field label={wall.attach.edge === 'top' ? 'Offset' : 'Up edge'}><NumberInput value={wall.attach.offset} step={wall.attach.edge === 'top' ? 1 : 0.5} unit={wall.attach.edge === 'top' ? 'cols' : 'm'} width={70} onCommit={(v) => upd('Attach Offset', (w) => { w.attach!.offset = v ?? 0 })} /></Field>
      </>)}
      <Field label="Frames" hint="Bumpers, curve blocks, frames"><NumberInput value={wall.extraKgPerPanel ?? 0} step={0.5} min={0} unit="kg / panel" width={70} onCommit={(v) => upd('Frame Weight', (w) => { w.extraKgPerPanel = v || undefined })} /></Field>

      <h4>Content comp</h4>
      <Toggle label="Leave out of the comp" checked={!!wall.comp?.hidden} onChange={(v) => upd('Comp', (w) => { w.comp = v ? { x: w.comp?.x ?? 0, y: w.comp?.y ?? 0, hidden: true } : undefined })} />
      {wall.comp && !wall.comp.hidden && <p className="muted small">Placed at {wall.comp.x}, {wall.comp.y} · <a href="#" onClick={(e) => { e.preventDefault(); upd('Comp', (w) => { w.comp = undefined }) }}>follow the stage layout</a></p>}

      <h4>Wiring diagram</h4>
      <p className="muted small">Adds the wall as a device with one Data input per run and one Power input per circuit. Its processors (and XD distros) come too, cabled to the Data inputs – all kept in step as you change the plan.</p>
      <div className="row-gap">
        <button className="primary" onClick={() => {
          let eid = ''
          apply(onDiagram ? 'Update LED Wall Device' : 'Add LED Wall to Diagram', (d) => {
            const at = viewCenterNow() ?? { x: 0, y: 0 }
            const e = syncLedWallDevice(d, wall.id, at)
            if (e) { eid = e.id; if (!onDiagram) placeInFreeSpace(d, e.id, nodeGeom) }
            syncLedDiagram(d)
          })
          if (eid) set({ mode: 'diagram', selection: [eid as never], selectedCable: null })
        }}>{onDiagram ? 'Show on Wiring Diagram' : 'Add to Wiring Diagram'}</button>
      </div>

      <h4>Notes</h4>
      <TextInput multiline value={wall.notes ?? ''} placeholder="Rigging, spares…" onCommit={(v) => upd('Wall Notes', (w) => { w.notes = v || undefined })} />
      <div className="row-gap" style={{ marginTop: 16 }}>
        <button className="danger" onClick={() => {
          if (!confirm(`Delete ${wall.name}?${onDiagram ? ' Its wiring-diagram device and cables are removed too.' : ''}`)) return
          ledApply('Delete LED Wall', (d) => {
            const w = d.ledWalls?.find((x) => x.id === wall.id)
            d.ledWalls = d.ledWalls?.filter((x) => x.id !== wall.id)
            for (const o of d.ledWalls ?? []) if (o.attach?.wallId === wall.id) o.attach = undefined
            if (w?.equipmentId) { d.equipment = d.equipment.filter((e) => e.id !== w.equipmentId); d.cables = d.cables.filter((c) => c.from.equipment !== w.equipmentId && c.to.equipment !== w.equipmentId) }
          })
        }}>Delete Wall</button>
      </div>

      {panelEdit && <PanelPicker current={wall.panel} onClose={() => setPanelEdit(false)} onPick={(p) => { setPanelEdit(false); upd('Change Panel', (w) => { w.panel = structuredClone(p) }) }} />}
    </aside>
  )
}

export function ProcessorInspector({ id, peek }: { id: string; peek?: boolean }) {
  const project = useStore((s) => s.project)
  const set = useStore((s) => s.set)
  const ui = useLedUI()
  const pr = project.ledProcessors?.find((x) => x.id === id)
  if (!pr) return null
  const r = ledReport(project).processors.get(pr.id)
  const s = processorSpec(pr.model, pr.customPorts)
  const upd = (label: string, fn: Parameters<typeof updateProc>[2]) => updateProc(pr.id, label, fn)
  const servers = project.ledServers ?? []
  const sv = servers.find((x) => x.id === pr.serverId)
  const fit = r ? modelsThatFit(project, r).filter((x) => x.key !== pr.model) : []
  const onDiagram = !!pr.equipmentId && project.equipment.some((e) => e.id === pr.equipmentId)
  const load = r ? r.pixelsUsed / s.maxPixels : 0
  return (
    <aside className={`led-settings form ${peek ? 'peek' : ''}`}>
      <h4>Processor</h4>
      <Field label="Name"><TextInput value={pr.name} onCommit={(v) => upd('Rename Processor', (x) => { x.name = v || x.name })} /></Field>
      <Field label="Number" hint="Port names: 1A-3 / 1-P3"><TextInput value={pr.number} onCommit={(v) => upd('Processor Number', (x) => { x.number = v.trim() || x.number })} /></Field>
      <Field label="Colour">
        <span className="led-swatches">{WALL_COLORS.map((c) => <button key={c} className={procColor(project, pr.id) === c ? 'on' : ''} onClick={() => upd('Processor Colour', (x) => { x.color = c })}><i style={{ background: c }} /></button>)}</span>
      </Field>
      <Field label="Model"><Select value={pr.model} options={LED_PROCESSORS.map((m) => ({ value: m.key, label: m.key === 'custom' ? m.name : `${m.vendor} ${m.name}` }))} onChange={(v) => upd('Processor Model', (x) => { x.model = v; clampProcessor(x) })} /></Field>
      {pr.model === 'custom' && <Field label="Outputs"><NumberInput value={pr.customPorts ?? s.directPorts} min={1} max={64} onCommit={(v) => upd('Processor Outputs', (x) => { x.customPorts = v ?? undefined })} /></Field>}
      <Field label="Input">
        <span className="row-gap"><NumberInput value={pr.inputW} width={64} min={1} max={s.maxInputW} onCommit={(v) => upd('Processor Input', (x) => { x.inputW = v ?? x.inputW })} />×<NumberInput value={pr.inputH} width={64} min={1} max={s.maxInputH} onCommit={(v) => upd('Processor Input', (x) => { x.inputH = v ?? x.inputH })} /></span>
      </Field>
      <div className="row-gap led-res">{RES.filter(([w, h]) => w <= s.maxInputW && h <= s.maxInputH).map(([w, h]) => <button key={w + 'x' + h} className={`mini ${pr.inputW === w && pr.inputH === h ? 'on' : ''}`} onClick={() => upd('Processor Input', (x) => { x.inputW = w; x.inputH = h })}>{w}×{h}</button>)}</div>
      {usesDistros(s) && (<>
        <Toggle label={`Auto ${s.distributorName}s (as many as the ports need)`} checked={!!pr.autoDistros} onChange={(v) => upd('Distros', (x) => { x.autoDistros = v })} />
        {!pr.autoDistros && <Field label={`${s.distributorName}s`}><NumberInput value={pr.distros} min={1} max={s.trunks} onCommit={(v) => upd('Distros', (x) => { x.distros = v ?? x.distros })} /></Field>}
      </>)}
      <Toggle label="Backup (half the ports carry a redundant loop)" checked={!!pr.backup} onChange={(v) => upd('Backup', (x) => { x.backup = v })} />
      <Field label="Port pixels" hint={`Model default ${s.portPixels.toLocaleString('en-US')} at 60 Hz 8-bit`}><NumberInput value={pr.portPixelsOverride || null} allowEmpty step={1000} min={10000} width={100} unit={pr.portPixelsOverride ? 'px' : 'default'} onCommit={(v) => upd('Port Pixels', (x) => { x.portPixelsOverride = v ?? undefined })} /></Field>

      <h4>Source</h4>
      {servers.length ? (<>
        <Field label="Media server"><Select<string> value={pr.serverId ?? ''} options={[{ value: '', label: '— None —' }, ...servers.map((x) => ({ value: x.id, label: x.name }))]} onChange={(v) => upd('Processor Source', (x) => { x.serverId = v || undefined; x.serverOutput = x.serverOutput ?? 0 })} /></Field>
        {sv && <Field label="Output"><Select<number> value={pr.serverOutput ?? 0} options={sv.outputs.map((o, i) => ({ value: i, label: `Output ${i + 1} (${o.w}×${o.h} @ ${o.hz})` }))} onChange={(v) => upd('Processor Source', (x) => { x.serverOutput = v })} /></Field>}
      </>) : <p className="muted small">Add a media server in the sidebar to check outputs against this processor's input.</p>}

      {r && (<>
        <h4>Load</h4>
        <dl className="kv led-stats">
          <dt>Ports</dt><dd className={r.portsNeeded > r.portsAvailable ? 'bad' : ''}>{r.portsNeeded} used / {r.portsAvailable} available{r.hardMax !== r.portsAvailable ? ` (max ${r.hardMax})` : ''}</dd>
          {usesDistros(s) && <><dt>{s.distributorName}s</dt><dd>{r.distrosUsed}{r.distrosNeeded > r.distrosUsed ? ` – needs ${r.distrosNeeded}` : ''}</dd></>}
          <dt>Pixels</dt><dd className={load > 1 ? 'bad' : ''}>{r.pixelsUsed.toLocaleString('en-US')} ({Math.round(load * 100)}%)</dd>
          <dt>Per port</dt><dd>{r.portCapacity.toLocaleString('en-US')} px</dd>
          <dt>Walls</dt><dd>{r.wallIds.map((wid) => project.ledWalls?.find((w) => w.id === wid)?.name).join(', ') || '—'}</dd>
        </dl>
        <div className="led-meter"><span style={{ width: `${Math.min(100, load * 100)}%`, background: load > 1 ? 'var(--danger, #c92a2a)' : procColor(project, pr.id) }} /></div>
        {fit.length > 0 && r.portsNeeded > r.portsAvailable && <p className="muted small">Would fit on its own: {fit.map((x) => x.name).join(', ')}</p>}
        <div className="row-gap" style={{ marginTop: 8 }}>
          <button onClick={() => useLedUI.getState().set({ tab: 'procmap', mapProc: pr.id })}>Processor Map</button>
        </div>
      </>)}

      <h4>Wiring diagram</h4>
      <p className="muted small">The processor{usesDistros(s) ? ` and its ${s.distributorName}s` : ''} appear on the diagram once a wall it drives is there, with outputs named {usesDistros(s) ? '1A-1…' : '1-P1…'} and cabled to the wall's Data inputs.</p>
      <div className="row-gap">
        <button className="primary" onClick={() => {
          ledApply(onDiagram ? 'Update LED Processor' : 'Add LED Processor to Diagram', (d) => syncLedDiagram(d, pr.id))
          const e = useStore.getState().project.ledProcessors?.find((x) => x.id === pr.id)?.equipmentId
          if (e) set({ mode: 'diagram', selection: [e as never], selectedCable: null })
        }}>{onDiagram ? 'Show on Wiring Diagram' : 'Add to Wiring Diagram'}</button>
      </div>
      <div className="row-gap" style={{ marginTop: 16 }}>
        <button className="danger" onClick={() => {
          if (!confirm(`Delete ${pr.name}? Walls on it are left without a processor.${onDiagram ? ' Its wiring-diagram devices are removed too.' : ''}`)) return
          ledApply('Delete Processor', (d) => {
            const x = d.ledProcessors?.find((q) => q.id === pr.id)
            if (x) removeLedProcessorDevices(d, x)
            d.ledProcessors = d.ledProcessors?.filter((q) => q.id !== pr.id)
            for (const w of d.ledWalls ?? []) {
              if (w.processorId === pr.id) w.processorId = undefined
              w.zones = w.zones?.filter((z) => z.processorId !== pr.id)
              if (!w.zones?.length) w.zones = undefined
            }
          })
          ui.set({ focus: { kind: 'wall' } })
        }}>Delete Processor</button>
      </div>
    </aside>
  )
}

export function ServerInspector({ id, peek }: { id: string; peek?: boolean }) {
  const project = useStore((s) => s.project)
  const sv = project.ledServers?.find((x) => x.id === id)
  if (!sv) return null
  const upd = (label: string, fn: Parameters<typeof updateServer>[2]) => updateServer(sv.id, label, fn)
  const r = ledReport(project).servers.get(sv.id)
  const procs = (project.ledProcessors ?? []).filter((p) => p.serverId === sv.id)
  return (
    <aside className={`led-settings form ${peek ? 'peek' : ''}`}>
      <h4>Media server</h4>
      <Field label="Name"><TextInput value={sv.name} onCommit={(v) => upd('Rename Server', (x) => { x.name = v || x.name })} /></Field>
      <Field label="GPU / outputs"><TextInput value={sv.gpu ?? ''} placeholder="4× DisplayPort" onCommit={(v) => upd('Server GPU', (x) => { x.gpu = v || undefined })} /></Field>
      <h4>Outputs</h4>
      {sv.outputs.map((o, i) => (
        <div key={i} className="row-gap led-out">
          <b>{i + 1}</b>
          <NumberInput value={o.w} width={58} min={1} onCommit={(v) => upd('Output Size', (x) => { x.outputs[i].w = v ?? o.w })} />×
          <NumberInput value={o.h} width={58} min={1} onCommit={(v) => upd('Output Size', (x) => { x.outputs[i].h = v ?? o.h })} />@
          <Select<number> value={o.hz} width={74} options={(FPS.includes(o.hz) ? FPS : [...FPS, o.hz]).map((v) => ({ value: v, label: `${v}` }))} onChange={(v) => upd('Output Rate', (x) => { x.outputs[i].hz = v })} />
          <button className="mini" title="Remove output" onClick={() => upd('Remove Output', (x) => { x.outputs.splice(i, 1) })}>✕</button>
        </div>
      ))}
      <div className="row-gap"><button className="mini" onClick={() => upd('Add Output', (x) => { x.outputs.push({ ...(x.outputs[x.outputs.length - 1] ?? { w: 3840, h: 2160, hz: 60 }) }) })}>＋ Output</button></div>
      <Field label="Mosaic"><span className="row-gap"><NumberInput value={sv.mosaicCols} width={50} min={1} onCommit={(v) => upd('Mosaic', (x) => { x.mosaicCols = v ?? 1 })} />×<NumberInput value={sv.mosaicRows} width={50} min={1} onCommit={(v) => upd('Mosaic', (x) => { x.mosaicRows = v ?? 1 })} /></span></Field>
      {r && <p className="muted small">Desktop {r.canvasW} × {r.canvasH} px</p>}
      <h4>Feeds</h4>
      {procs.length ? <ul className="led-feeds">{procs.map((p) => <li key={p.id}>Output {(p.serverOutput ?? 0) + 1} → {p.name}</li>)}</ul> : <p className="muted small">No processors take a feed from this server yet (pick it under a processor's Source).</p>}
      <div className="row-gap" style={{ marginTop: 16 }}>
        <button className="danger" onClick={() => {
          if (!confirm(`Delete ${sv.name}?`)) return
          ledApply('Delete Server', (d) => {
            d.ledServers = d.ledServers?.filter((x) => x.id !== sv.id)
            for (const p of d.ledProcessors ?? []) if (p.serverId === sv.id) p.serverId = undefined
          })
          useLedUI.getState().set({ focus: { kind: 'wall' } })
        }}>Delete Server</button>
      </div>
    </aside>
  )
}

export function SettingsInspector({ peek }: { peek?: boolean }) {
  const project = useStore((s) => s.project)
  const st = ledSettings(project)
  const upd = (label: string, fn: (s: NonNullable<Project['ledSettings']>) => void) => ledApply(label, (d) => { d.ledSettings = d.ledSettings ?? {}; fn(d.ledSettings) })
  const walls = project.ledWalls ?? []
  return (
    <aside className={`led-settings form ${peek ? 'peek' : ''}`}>
      <h4>LED plan settings</h4>
      <Field label="Derate" hint="Continuous-load rule"><Select<number> value={st.derate} options={[0.8, 0.9, 1].map((v) => ({ value: v, label: `${Math.round(v * 100)} %` }))} onChange={(v) => upd('Derate', (s) => { s.derate = v })} /></Field>
      <Field label="Power basis"><Select value={st.powerBasis} options={[{ value: 'max', label: 'Max draw (safe)' }, { value: 'typical', label: 'Typical draw' }]} onChange={(v) => upd('Power Basis', (s) => { s.powerBasis = v as 'max' | 'typical' })} /></Field>
      <Toggle label="Three-phase distro (balance circuits across legs)" checked={st.threePhase} onChange={(v) => upd('Three Phase', (s) => { s.threePhase = v })} />
      <Field label="BOM spares"><NumberInput value={st.spares} min={0} max={100} unit="%" width={60} onCommit={(v) => upd('Spares', (s) => { s.spares = v ?? 0 })} /></Field>
      <h4>Content comp</h4>
      <Field label="Comp size"><span className="row-gap"><NumberInput value={st.compW} width={64} min={1} onCommit={(v) => upd('Comp Size', (s) => { s.compW = v ?? st.compW })} />×<NumberInput value={st.compH} width={64} min={1} onCommit={(v) => upd('Comp Size', (s) => { s.compH = v ?? st.compH })} /></span></Field>
      {walls.length > 1 && (<>
        <h4>All walls</h4>
        <Field label="Frame rate"><Select<number> value={walls[0].data.frameRate} options={FPS.map((v) => ({ value: v, label: `${v} Hz` }))} onChange={(v) => ledApply('Frame Rate (All Walls)', (d) => d.ledWalls?.forEach((w) => { w.data.frameRate = v }))} /></Field>
        <Field label="Bit depth"><Select<number> value={walls[0].data.bitDepth} options={[8, 10, 12].map((v) => ({ value: v, label: `${v}-bit` }))} onChange={(v) => ledApply('Bit Depth (All Walls)', (d) => d.ledWalls?.forEach((w) => { w.data.bitDepth = v }))} /></Field>
        <Field label="Voltage"><Select<number> value={walls[0].power.voltage} options={[100, 110, 120, 208, 220, 230, 240].map((v) => ({ value: v, label: `${v} V` }))} onChange={(v) => ledApply('Voltage (All Walls)', (d) => d.ledWalls?.forEach((w) => { w.power.voltage = v }))} /></Field>
        <Field label="Circuit"><Select<number> value={walls[0].power.circuitAmps} options={[10, 13, 15, 16, 20, 30, 32].map((v) => ({ value: v, label: `${v} A` }))} onChange={(v) => ledApply('Circuit Size (All Walls)', (d) => d.ledWalls?.forEach((w) => { w.power.circuitAmps = v }))} /></Field>
      </>)}
    </aside>
  )
}
