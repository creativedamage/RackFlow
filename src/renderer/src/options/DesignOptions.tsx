// A/B design options: the toolbar switch, the per-device section in the inspector, and the
// "Make an option with another device" dialog (e.g. KUMO in A, Ultrix in B, same wiring).
import { useMemo, useState } from 'react'
import { activeOptionOf, CATEGORIES, createAlternate, hasOptions, keepOnlyOption, optionsOf, productName, renameOption, setDeviceOption, switchOption, type EquipmentInstance, type ProductDefinition } from '@core/index'
import { useStore } from '../store'
import { Field, Modal, Segmented, Select, TextInput } from '../components/ui'

/** Toolbar: A | B switch, plus a small menu to rename the options or end them. */
export function OptionSwitch() {
  const project = useStore((s) => s.project)
  const apply = useStore((s) => s.apply)
  const [open, setOpen] = useState(false)
  if (!hasOptions(project)) return null
  const opts = optionsOf(project)
  return (
    <div className="tb-island tb-options" title="Design options: the same design with different gear">
      <Segmented<string>
        value={project.activeOption ?? opts[0].id}
        onChange={(id) => { const o = opts.find((x) => x.id === id); apply(`Show ${o?.name ?? 'Option'}`, (d) => switchOption(d, id)) }}
        options={opts.map((o, i) => ({ value: o.id, label: <><b className="opt-letter">{String.fromCharCode(65 + i)}</b> {o.name}</>, title: `Show option ${String.fromCharCode(65 + i)}: ${o.name}` }))}
      />
      <button className="icon-btn opt-more" onClick={() => setOpen(true)} aria-label="Design options" title="Rename options, or keep just one">⋯</button>
      {open && <OptionsDialog onClose={() => setOpen(false)} />}
    </div>
  )
}

function OptionsDialog({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project)
  const apply = useStore((s) => s.apply)
  const notify = useStore((s) => s.notify)
  const opts = optionsOf(project)
  const shown = activeOptionOf(project)
  const own = (id: string) => id === project.activeOption
    ? project.equipment.filter((e) => e.option === id).length
    : project.optionStash?.[id]?.equipment.length ?? 0
  return (
    <Modal title="Design options" onClose={onClose} footer={<button onClick={onClose}>Done</button>}>
      <p className="muted small">Devices on every option are shared: change them once and every option follows. Devices that belong to one option, and their cables, only show on that option.</p>
      {opts.map((o, i) => (
        <Field key={o.id} label={`Option ${String.fromCharCode(65 + i)}`} hint={`${own(o.id)} device${own(o.id) === 1 ? '' : 's'} of its own${o.id === project.activeOption ? ' · shown now' : ''}`}>
          <TextInput value={o.name} onCommit={(v) => apply('Rename Option', (d) => renameOption(d, o.id, v))} />
        </Field>
      ))}
      <h4>Decide</h4>
      <p className="muted small">Keep the option shown ({shown?.name}) as the design. The other option’s own devices and cables are removed.</p>
      <button className="danger" onClick={() => {
        if (!confirm(`Keep only “${shown?.name}”? The other option’s own devices and cables are removed (you can undo).`)) return
        apply(`Keep ${shown?.name}`, (d) => keepOnlyOption(d))
        notify(`Kept ${shown?.name}. Options are off.`, { undo: true })
        onClose()
      }}>Keep only {shown?.name}</button>
    </Modal>
  )
}

/** Inspector: which options a device is on, and making an option with another device in its place. */
export function DeviceOptions({ eq }: { eq: EquipmentInstance }) {
  const project = useStore((s) => s.project)
  const apply = useStore((s) => s.apply)
  const [open, setOpen] = useState(false)
  const on = hasOptions(project)
  const opts = optionsOf(project)
  return (<>
    <h4>Design options</h4>
    {on && (
      <Field label="Shown on" hint={eq.option ? 'Only on this option, with its cables.' : 'Shared: on every option.'}>
        <Select value={eq.option ?? ''} onChange={(v: string) => apply(v ? 'Set Device Option' : 'Share Device', (d) => setDeviceOption(d, eq.id, v || null))}
          options={[{ value: '', label: 'Every option (shared)' }, ...opts.filter((o) => o.id === project.activeOption).map((o) => ({ value: o.id, label: `Only ${o.name}` }))]} />
      </Field>
    )}
    <button onClick={() => setOpen(true)} title="Same design with a different device here, wired to the same port numbers. Switch between them in the toolbar.">
      {on ? 'Swap in another device…' : 'Make an A/B option…'}
    </button>
    {!on && <p className="muted small">Try another device in this spot (e.g. a different router) with the same wiring, and flip between the two.</p>}
    {open && <AlternateDialog eq={eq} onClose={() => setOpen(false)} />}
  </>)
}

function AlternateDialog({ eq, onClose }: { eq: EquipmentInstance; onClose: () => void }) {
  const project = useStore((s) => s.project)
  const library = useStore((s) => s.library)
  const apply = useStore((s) => s.apply)
  const notify = useStore((s) => s.notify)
  const on = hasOptions(project)
  const others = optionsOf(project).filter((o) => o.id !== project.activeOption)
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const [pick, setPick] = useState<ProductDefinition | null>(null)
  const [placed, setPlaced] = useState<EquipmentInstance | null>(null)
  const [aName, setAName] = useState(eq.product.model)
  const [bName, setBName] = useState('')
  const [into, setInto] = useState(others[0]?.id ?? '')
  const results = useMemo(() => library.search({ text: q, category: all ? undefined : eq.product.category })
    .filter((p) => p.key !== eq.product.key).slice(0, 80), [library, q, all, eq.product])
  // Devices already in the design (e.g. an Ultrix set up with its cards) that aren't wired to this one.
  const inDesign = useMemo(() => {
    const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return project.equipment.filter((e) => e.id !== eq.id && (all || e.product.category === eq.product.category)
      && t.every((w) => `${e.tag} ${e.product.manufacturer} ${e.product.model}`.toLowerCase().includes(w)))
  }, [project.equipment, q, all, eq])
  const chosen = placed ? `${placed.tag} (${placed.product.model})` : pick?.model

  const go = () => {
    if (!pick && !placed) return
    const model = placed ? placed.product.model : pick!.model
    // Read what's needed inside the change: the draft is gone afterwards.
    const out: { res?: { id: EquipmentInstance['id']; moved: { from: string }[]; left: { port: string; to: string }[] } } = {}
    const b = bName.trim() || model
    try {
      apply(on ? `Swap in ${model}` : `Option with ${model}`, (d) => {
        const r = createAlternate(d, eq.id, placed ? { existing: placed.id } : pick!, { a: aName, b }, on && into ? into : undefined)
        if (r) out.res = { id: r.device.id, moved: r.moved.map((m) => ({ ...m })), left: r.left.map((l) => ({ ...l })) }
      })
    } catch (e) {
      console.error(e)
      notify(`Couldn’t make the option: ${(e as Error).message}`, { kind: 'warning' })
      onClose()
      return
    }
    const res = out.res
    if (res) {
      useStore.getState().select([res.id], null)
      const tail = res.left.length ? ` ${res.left.length} didn’t fit: ${res.left.slice(0, 4).map((l) => `${l.port} → ${l.to}`).join(', ')}${res.left.length > 4 ? '…' : ''}` : ''
      notify(`${model}: ${res.moved.length} connection${res.moved.length === 1 ? '' : 's'} carried over to the same port numbers.${tail}`, { kind: res.left.length ? 'warning' : 'success', ms: res.left.length ? 9000 : 5000 })
    }
    onClose()
  }

  return (
    <Modal wide title={on ? `Swap in another device for ${eq.tag}` : `Make an A/B option for ${eq.tag}`} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={!chosen} onClick={go}>{chosen ? `Use ${chosen}` : 'Pick a device'}</button></>}>
      <div className="form alt-dialog">
      <p className="muted small">
        {eq.tag} ({eq.product.model}) stays in {on ? 'the option shown now' : 'option A'}. The new device goes in the same place on the diagram and in the rack,
        and its cables are copied to the same port numbers (In 1 → In 1, Out 1 → Out 1, Ref → Ref). Cable types change to fit, e.g. SDI to Mini-SDI.
      </p>
      <div className="alt-search">
        <input autoFocus placeholder="Search devices" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> All categories</label>
      </div>
      <ul className="alt-results">
        {inDesign.length > 0 && <li className="alt-head">Already in this design (keeps its cards and settings)</li>}
        {inDesign.map((e) => (
          <li key={e.id} className={placed?.id === e.id ? 'on' : ''} onClick={() => { setPlaced(e); setPick(null) }}>
            <span className="ellipsis"><b>{e.tag}</b> · {productName(e.product)}</span>
            <span className="muted ellipsis">Moves into this spot{e.option ? '' : ' and into the new option'}</span>
          </li>
        ))}
        {inDesign.length > 0 && <li className="alt-head">New from the library</li>}
        {results.length === 0 && <li className="muted">Nothing matches{all ? '' : ` in ${CATEGORIES[eq.product.category].name}`}.</li>}
        {results.map((p) => (
          <li key={p.key} className={pick?.key === p.key ? 'on' : ''} onClick={() => { setPick(p); setPlaced(null) }}>
            <span className="ellipsis"><b>{productName(p)}</b></span>
            <span className="muted ellipsis">{p.summary}</span>
          </li>
        ))}
      </ul>
      {on ? (
        <Field label="Put it in">
          <Select value={into} onChange={setInto} options={[...others.map((o) => ({ value: o.id, label: o.name })), { value: '', label: '+ A new option' }]} />
        </Field>
      ) : (
        <Field label="Option A name" hint="What you have now"><TextInput value={aName} onCommit={setAName} /></Field>
      )}
      {(!on || !into) && <Field label={on ? 'New option name' : 'Option B name'}><TextInput value={bName} placeholder={(placed?.product.model ?? pick?.model) || 'e.g. Ultrix'} onCommit={setBName} /></Field>}
      </div>
    </Modal>
  )
}
