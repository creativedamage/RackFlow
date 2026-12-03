import { Slide } from '../slide'
import { useCallback, useMemo, useState } from 'react'
import { LED_PANELS, LED_EXTRAS, derivePanel, defaultLedPrint, ledSheets, newLedPanel, newLedWall, newLedProcessor, newLedServer, ledReport, procColor, processorSpec, type LedPanel, type LedPrintOptions, type LedExtra, type LedView as View, type LedWall, fmtFtIn, fmtWt, fmtLenPair } from '@core/index'
import { useStore } from '../store'
import { Empty, Field, Modal, NumberInput, Segmented, Select, TextInput, Toggle, LenInput, WtInput, SeverityIcon } from '../components/ui'
import { DrawingDialog } from '../print/DrawingDialog'
import { LedMap } from './LedMap'
import { ProcessorInspector, ServerInspector, SettingsInspector, WallInspector } from './LedInspector'
import { CompMask, ProcessorMap, Resources } from './LedWorkspaces'
import { ledApply, useLedUI, type LedTab } from './ledState'

const NO_WALLS: LedWall[] = []
const NO_PANELS: LedPanel[] = []

/** Adds a wall from a panel and selects it. Shared with the library's LED wall card. */
export function createLedWall(panel: LedPanel, cols = 8, rows = 4) {
  let id = ''
  ledApply('New LED Wall', (d) => { id = newLedWall(d, panel, cols, rows).id })
  useStore.getState().set({ mode: 'led', selectedLedWall: id })
  useLedUI.getState().set({ focus: { kind: 'wall' }, tab: 'map' })
}

/**
 * LED walls: walls, processors and media servers on the left; the workspace in
 * the middle (Wall Map with Data / Power / Processors / Structure layers,
 * Processor Map, Comp & Mask, Resources); the inspector on the right; checks
 * in the status bar.
 */
export function LedView() {
  const project = useStore((s) => s.project)
  const walls = project.ledWalls ?? NO_WALLS
  const procs = project.ledProcessors ?? []
  const servers = project.ledServers ?? []
  const sel = useStore((s) => s.selectedLedWall)
  const set = useStore((s) => s.set)
  const showList = useStore((s) => s.showSidebar)
  const showSettings = useStore((s) => s.showInspector)
  const peek = useStore((s) => s.peek)
  const picking = useStore((s) => s.ledPicking)
  const setPicking = (v: boolean) => set({ ledPicking: v })
  const ui = useLedUI()
  const [printing, setPrinting] = useState(false)
  const wall = walls.find((w) => w.id === sel) ?? walls[0]
  const rep = ledReport(project)
  const errors = rep.issues.filter((i) => i.level === 'error').length, warnings = rep.issues.filter((i) => i.level === 'warning').length
  const worst = (f: (i: { wallId?: string; processorId?: string }) => boolean) => { const l = rep.issues.filter(f).map((i) => i.level); return l.includes('error') ? 'error' : l.includes('warning') ? 'warning' : null }
  const focus = ui.focus
  const inspector = focus.kind === 'processor' ? <ProcessorInspector id={focus.id} peek={!showSettings} />
    : focus.kind === 'server' ? <ServerInspector id={focus.id} peek={!showSettings} />
    : focus.kind === 'settings' ? <SettingsInspector peek={!showSettings} />
    : wall ? <WallInspector wall={wall} peek={!showSettings} /> : null
  const tab = ui.tab

  return (
    <div className={`led-view ${showList ? '' : 'no-list'} ${showSettings && inspector ? '' : 'no-settings'}`}>
      <Slide open={showList || peek === 'left'} side="left"><aside className={`led-list ${showList ? '' : 'peek'}`}>
        <div className="led-list-head">
          <h3>LED Walls</h3>
          <button className="primary mini" onClick={() => setPicking(true)}>＋ Wall</button>
        </div>
        {walls.length === 0 && <p className="muted small" style={{ padding: '0 12px' }}>No LED walls yet.</p>}
        {walls.map((w) => {
          const wr = rep.walls.get(w.id)
          const lvl = worst((i) => i.wallId === w.id)
          return (
            <button key={w.id} className={`led-list-item ${w.id === wall?.id && focus.kind === 'wall' ? 'on' : ''}`} onClick={() => { set({ selectedLedWall: w.id }); ui.set({ focus: { kind: 'wall' }, tab: tab === 'resources' || tab === 'procmap' ? 'map' : tab }) }}>
              <b><span className="led-dot" style={{ background: w.color ?? '#4F8CFF' }} />{w.name}{lvl && <SeverityIcon s={lvl} />}</b>
              <span className="muted small">{w.cols}×{w.rows} {w.panel.model}{w.attach ? ` · ${w.attach.edge === 'top' ? 'header' : 'wing'}` : ''}</span>
              <span className="muted small">{wr?.resW}×{wr?.resH} px · {wr?.dataRuns.length} runs · {wr?.powerRuns.length} circuits</span>
            </button>
          )
        })}
        <div className="led-list-head">
          <h3>Processors</h3>
          <button className="mini" onClick={() => { let id = ''; ledApply('New Processor', (d) => { id = newLedProcessor(d, d.ledProcessors?.length ? d.ledProcessors[d.ledProcessors.length - 1].model : 'bromptonSX40').id; for (const w of d.ledWalls ?? []) if (!w.processorId && d.ledProcessors!.length === 1) w.processorId = id }); ui.set({ focus: { kind: 'processor', id } }) }}>＋ Processor</button>
        </div>
        {procs.map((pr) => {
          const r = rep.processors.get(pr.id)
          const lvl = worst((i) => i.processorId === pr.id)
          return (
            <button key={pr.id} className={`led-list-item ${focus.kind === 'processor' && focus.id === pr.id ? 'on' : ''}`} onClick={() => ui.set({ focus: { kind: 'processor', id: pr.id }, mapProc: pr.id })}>
              <b><span className="led-dot" style={{ background: procColor(project, pr.id) }} />{pr.name}{lvl && <SeverityIcon s={lvl} />}</b>
              <span className="muted small">{processorSpec(pr.model, pr.customPorts).vendor} {processorSpec(pr.model, pr.customPorts).name}</span>
              <span className="muted small">{r?.portsNeeded ?? 0}/{r?.portsAvailable ?? 0} ports · {Math.round((100 * (r?.pixelsUsed ?? 0)) / (r?.spec.maxPixels ?? 1))}% pixels</span>
            </button>
          )
        })}
        {!procs.length && <p className="muted small" style={{ padding: '0 12px' }}>Optional – Brompton, NovaStar… for port names, loads and canvas checks.</p>}
        <div className="led-list-head">
          <h3>Media Servers</h3>
          <button className="mini" onClick={() => { let id = ''; ledApply('New Media Server', (d) => { id = newLedServer(d).id; for (const p of d.ledProcessors ?? []) if (!p.serverId) { p.serverId = id; p.serverOutput = d.ledProcessors!.indexOf(p) % 4 } }); ui.set({ focus: { kind: 'server', id } }) }}>＋ Server</button>
        </div>
        {servers.map((s) => (
          <button key={s.id} className={`led-list-item ${focus.kind === 'server' && focus.id === s.id ? 'on' : ''}`} onClick={() => ui.set({ focus: { kind: 'server', id: s.id } })}>
            <b>{s.name}</b>
            <span className="muted small">{s.outputs.length} outputs · {s.mosaicCols}×{s.mosaicRows} mosaic</span>
          </button>
        ))}
        <div className="led-list-foot">
          <button className={`mini ${focus.kind === 'settings' ? 'on' : ''}`} onClick={() => ui.set({ focus: { kind: 'settings' } })}>⚙︎ Plan settings</button>
        </div>
      </aside></Slide>

      <div className="led-main">
        <div className="led-tabs">
          <Segmented<LedTab> value={tab} onChange={(v) => ui.set({ tab: v })} options={[
            { value: 'map', label: 'Wall Map' }, { value: 'procmap', label: 'Processor Map' }, { value: 'comp', label: 'Comp & Mask' }, { value: 'resources', label: 'Resources' },
          ]} />
        </div>
        {tab === 'map' && (!wall ? (
          <div className="led-canvas">
            <Empty title="Map an LED wall">
              <p>Pick a panel from popular makers (ROE, Absen, INFiLED, Unilumin…) or build your own, set the grid, and RackFlow lays out the data and power runs. Add processors to name ports (1A-3), split walls across processors and check loads.</p>
              <button className="primary" onClick={() => setPicking(true)}>＋ New LED Wall…</button>
            </Empty>
          </div>
        ) : <LedMap wall={wall} onPrint={() => setPrinting(true)} />)}
        {tab === 'procmap' && <ProcessorMap />}
        {tab === 'comp' && <CompMask />}
        {tab === 'resources' && <Resources />}
        <div className="led-status">
          <button className="link" onClick={() => ui.set({ tab: 'resources' })}>
            {errors || warnings ? <>{errors > 0 && <><SeverityIcon s="error" /> {errors} error{errors === 1 ? '' : 's'}</>} {warnings > 0 && <><SeverityIcon s="warning" /> {warnings} warning{warnings === 1 ? '' : 's'}</>}</> : '✓ No problems'}
          </button>
          <span className="spacer" />
          <span className="muted small">{rep.totals.panels} panels · {(rep.totals.pixels / 1e6).toFixed(2)} M px · {rep.totals.dataRuns} data runs · {rep.totals.circuits} circuits · {(rep.totals.wMax / 1000).toFixed(1)} kW · {fmtWt(rep.totals.kg, 0)}</span>
        </div>
      </div>
      {inspector && <Slide open={showSettings || peek === 'right'} side="right">{inspector}</Slide>}

      {picking && <PanelPicker onClose={() => setPicking(false)} onPick={(p, c, r) => { setPicking(false); createLedWall(p, c, r) }} />}
      {printing && <LedPrintDialog onClose={() => setPrinting(false)} wallId={wall?.id} />}
    </div>
  )
}

/** Choose a panel: catalog (search) + the project's own panels + a custom panel builder. */
export function PanelPicker({ current, onPick, onClose }: { current?: LedPanel; onPick: (p: LedPanel, cols: number, rows: number) => void; onClose: () => void }) {
  const custom = useStore((s) => s.project.ledPanels ?? NO_PANELS)
  const apply = useStore((s) => s.apply)
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState<LedPanel | null>(current ?? null)
  const [draft, setDraft] = useState<LedPanel | null>(null)
  const [cols, setCols] = useState(8)
  const [rows, setRows] = useState(4)
  const all = useMemo(() => [...custom, ...LED_PANELS], [custom])
  const list = all.filter((p) => q.trim().split(/\s+/).every((t) => `${p.manufacturer} ${p.model} ${p.pitchMM}`.toLowerCase().includes(t.toLowerCase())))
  const makers = [...new Set(list.map((p) => p.manufacturer))]
  const pick = useCallback((p: LedPanel) => { setChosen(p); setDraft(null) }, [])

  const saveDraft = () => {
    if (!draft) return
    const p = derivePanel({ ...draft, source: 'user', verified: true })
    apply(custom.some((x) => x.key === p.key) ? 'Edit LED Panel' : 'New LED Panel', (d) => {
      const i = (d.ledPanels ?? []).findIndex((x) => x.key === p.key)
      d.ledPanels = d.ledPanels ?? []
      if (i >= 0) d.ledPanels[i] = p; else d.ledPanels.push(p)
    })
    setChosen(p); setDraft(null)
  }

  return (
    <Modal title={current ? 'Change LED Panel' : 'New LED Wall'} onClose={onClose} wide footer={<>
      {!current && chosen && !draft && (<>
        <span>Grid</span>
        <NumberInput value={cols} min={1} max={200} width={56} onCommit={(v) => setCols(v ?? cols)} unit="wide" />
        <NumberInput value={rows} min={1} max={200} width={56} onCommit={(v) => setRows(v ?? rows)} unit="high" />
        <span className="muted small">{fmtFtIn((cols * chosen.widthMM) / 1000)} × {fmtFtIn((rows * chosen.heightMM) / 1000)} · {cols * chosen.pxW}×{rows * chosen.pxH} px</span>
      </>)}
      <span className="spacer" />
      <button onClick={onClose}>Cancel</button>
      {draft
        ? <button className="primary" onClick={saveDraft}>Save Panel</button>
        : <button className="primary" disabled={!chosen} onClick={() => chosen && onPick(chosen, cols, rows)}>{current ? 'Use Panel' : 'Create Wall'}</button>}
    </>}>
      <div className="led-picker">
        <div className="led-picker-list">
          <div className="row-gap">
            <input type="search" autoFocus placeholder="Search maker, model or pitch…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
            <button onClick={() => setDraft(newLedPanel())}>＋ Custom Panel</button>
          </div>
          {makers.map((m) => (
            <div key={m}>
              <h5>{m}</h5>
              {list.filter((p) => p.manufacturer === m).map((p) => (
                <button key={p.key} className={`led-panel-row ${chosen?.key === p.key && !draft ? 'on' : ''}`} onClick={() => pick(p)} onDoubleClick={() => onPick(p, cols, rows)}>
                  <span>{p.model}{p.source === 'user' && <span className="badge">custom</span>}</span>
                  <span className="muted small">{p.pitchMM} mm · {fmtLenPair(p.widthMM, p.heightMM, 1)} · {p.pxW}×{p.pxH} px · {p.maxWatts} W</span>
                </button>
              ))}
            </div>
          ))}
          {!list.length && <p className="muted">Nothing matches – make a custom panel.</p>}
        </div>
        <div className="led-picker-detail form">
          {draft ? <PanelForm p={draft} onChange={setDraft} />
            : chosen ? (<>
              <h4>{chosen.manufacturer} {chosen.model}</h4>
              <dl className="kv">
                <dt>Pitch</dt><dd>{chosen.pitchMM} mm</dd>
                <dt>Cabinet</dt><dd>{fmtLenPair(chosen.widthMM, chosen.heightMM, 2)}</dd>
                <dt>Pixels</dt><dd>{chosen.pxW} × {chosen.pxH}</dd>
                <dt>Weight</dt><dd>{fmtWt(chosen.weightKG)}</dd>
                <dt>Power</dt><dd>{chosen.maxWatts} W max · {chosen.typWatts} W typ</dd>
                <dt>Data</dt><dd>{chosen.dataConnector === 'rj45' ? 'RJ45' : 'etherCON'}</dd>
                <dt>Power in</dt><dd>{chosen.powerConnector === 'powerCON' ? 'powerCON' : 'powerCON TRUE1'}</dd>
              </dl>
              {!chosen.verified && <p className="muted small">Nominal specs – verify against the manufacturer’s sheet. Use “Edit a copy” to correct them.</p>}
              <div className="row-gap">
                <button onClick={() => setDraft(chosen.source === 'user' ? { ...chosen } : { ...chosen, key: `user.led.${Date.now().toString(36)}`, manufacturer: chosen.manufacturer, model: `${chosen.model} (edited)`, source: 'user' })}>
                  {chosen.source === 'user' ? 'Edit Panel' : 'Edit a copy'}
                </button>
                {chosen.source === 'user' && <button className="danger" onClick={() => { apply('Delete LED Panel', (d) => { d.ledPanels = d.ledPanels?.filter((x) => x.key !== chosen.key) }); setChosen(null) }}>Delete</button>}
              </div>
            </>) : <p className="muted">Pick a panel, or make a custom one if your manufacturer isn’t listed.</p>}
        </div>
      </div>
    </Modal>
  )
}

function PanelForm({ p, onChange }: { p: LedPanel; onChange: (p: LedPanel) => void }) {
  const set = (patch: Partial<LedPanel>) => onChange(derivePanel({ ...p, ...patch }))
  return (<>
    <h4>Custom panel</h4>
    <Field label="Manufacturer"><TextInput value={p.manufacturer} onCommit={(manufacturer) => set({ manufacturer })} /></Field>
    <Field label="Model"><TextInput value={p.model} onCommit={(model) => set({ model })} /></Field>
    <Field label="Pixel pitch"><NumberInput value={p.pitchMM} step={0.01} min={0.5} max={50} unit="mm" onCommit={(v) => set({ pitchMM: v ?? p.pitchMM })} /></Field>
    <Field label="Width"><LenInput value={p.widthMM} min={50} max={3000} onCommit={(v) => set({ widthMM: v ?? p.widthMM })} /></Field>
    <Field label="Height"><LenInput value={p.heightMM} min={50} max={3000} onCommit={(v) => set({ heightMM: v ?? p.heightMM })} /></Field>
    <Field label="Pixels" hint="Calculated from size ÷ pitch – override if the sheet differs">
      <span className="row-gap">
        <NumberInput value={p.pxW} min={1} width={60} onCommit={(v) => onChange({ ...p, pxW: v ?? p.pxW })} />×
        <NumberInput value={p.pxH} min={1} width={60} onCommit={(v) => onChange({ ...p, pxH: v ?? p.pxH })} />
      </span>
    </Field>
    <Field label="Weight"><WtInput value={p.weightKG} step={0.1} min={0} onCommit={(v) => onChange({ ...p, weightKG: v ?? p.weightKG })} /></Field>
    <Field label="Max power"><NumberInput value={p.maxWatts} min={1} unit="W" onCommit={(v) => onChange({ ...p, maxWatts: v ?? p.maxWatts })} /></Field>
    <Field label="Typical power"><NumberInput value={p.typWatts} min={0} unit="W" onCommit={(v) => onChange({ ...p, typWatts: v ?? p.typWatts })} /></Field>
    <Field label="Data"><Select value={p.dataConnector} onChange={(dataConnector) => onChange({ ...p, dataConnector })} options={[{ value: 'etherCON', label: 'etherCON' }, { value: 'rj45', label: 'RJ45' }]} /></Field>
    <Field label="Power in"><Select value={p.powerConnector} onChange={(powerConnector) => onChange({ ...p, powerConnector })} options={[{ value: 'powerCONTrue1', label: 'powerCON TRUE1' }, { value: 'powerCON', label: 'powerCON' }]} /></Field>
    <p className="muted small">Saved panels are stored in this project and show up at the top of the list.</p>
  </>)
}

let remembered: LedPrintOptions | null = null
export const lastLedOptions = () => remembered
export function LedPrintDialog({ onClose, wallId }: { onClose: () => void; wallId?: string }) {
  const project = useStore((s) => s.project)
  const [o, setO] = useState<LedPrintOptions>(() => remembered ?? defaultLedPrint())
  const [only, setOnly] = useState(!!wallId)
  const set = (v: LedPrintOptions) => { remembered = v; setO(v) }
  const opts = useMemo(() => ({ ...o, walls: only && wallId ? [wallId] : undefined }), [o, only, wallId])
  const render = useCallback((x: LedPrintOptions) => ledSheets(useStore.getState().project, x), [])
  const has = (v: View) => o.views.includes(v)
  const order: View[] = ['data', 'power', 'processors']
  const toggle = (v: View, on: boolean) => set({ ...o, views: order.filter((x) => (x === v ? on : o.views.includes(x))) })
  const hasX = (x: LedExtra) => !!o.extras?.includes(x)
  const toggleX = (x: LedExtra, on: boolean) => set({ ...o, extras: LED_EXTRAS.map((e) => e.value).filter((e) => (e === x ? on : hasX(e))) })
  return (
    <DrawingDialog title="Print / Export LED Drawings" name={`${project.info.name} LED`} options={opts} setOptions={(v) => set({ ...v, walls: undefined })} render={render} onClose={onClose}
      extra={<>
        <h4>Maps</h4>
        <Toggle label="Data flow" checked={has('data')} onChange={(v) => toggle('data', v)} />
        <Toggle label="Power flow" checked={has('power')} onChange={(v) => toggle('power', v)} />
        {(project.ledProcessors?.length ?? 0) > 0 && <Toggle label="Processor sections" checked={has('processors')} onChange={(v) => toggle('processors', v)} />}
        <Toggle label="Draw from the rear (as wired)" checked={!!o.rear} onChange={(v) => set({ ...o, rear: v })} />
        {wallId && (project.ledWalls?.length ?? 0) > 1 && <Toggle label="Only this wall" checked={only} onChange={setOnly} />}
        <h4>Drawing set</h4>
        {LED_EXTRAS.map((x) => <Toggle key={x.value} label={x.label} checked={hasX(x.value)} onChange={(v) => toggleX(x.value, v)} />)}
      </>} />
  )
}
