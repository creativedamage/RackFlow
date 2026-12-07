// Option cards: consoles and MixRacks with I/O slots (e.g. Allen & Heath dLive
// "I/O Ports") take cards – Dante, Waves SoundGrid, fibreACE… Fitting a card adds
// its connectors to that device on the wiring diagram (grouped "I/O Port 2 ·
// Dante 128×128"); taking it out removes them and their cables.

import type { EquipmentInstance, PortTemplate, Project } from './model'
import type { ConnectorType, SignalType } from './signals'

export interface OptionCard {
  key: string
  family: string
  name: string
  /** Order code, e.g. M-DL-DANT128-A. */
  model: string
  summary: string
  ports: { id: string; label: string; connector: ConnectorType; signals: SignalType[]; direction?: 'input' | 'output' | 'bidirectional'; gender?: 'male' | 'female' }[]
  /** Says where the specs came from / what to check. */
  note?: string
}

const AH_DLIVE = 'dlive'

/** Cards by family. Specs from Allen & Heath's published card details – verify against the current datasheet. */
export const CARD_CATALOG: OptionCard[] = [
  {
    key: 'dlive.dante128', family: AH_DLIVE, name: 'Dante 128×128', model: 'M-DL-DANT128-A',
    summary: '128×128 Dante at 96 kHz, redundant primary / secondary',
    ports: [
      { id: 'pri', label: 'Dante Primary', connector: 'etherCON', signals: ['dante', 'aes67', 'ethernet1G'] },
      { id: 'sec', label: 'Dante Secondary', connector: 'etherCON', signals: ['dante', 'aes67', 'ethernet1G'] },
    ],
  },
  {
    key: 'dlive.dante64', family: AH_DLIVE, name: 'Dante 64×64', model: 'M-DL-DANT64-A',
    summary: '64×64 Dante at 96 kHz, redundant primary / secondary',
    ports: [
      { id: 'pri', label: 'Dante Primary', connector: 'etherCON', signals: ['dante', 'aes67', 'ethernet1G'] },
      { id: 'sec', label: 'Dante Secondary', connector: 'etherCON', signals: ['dante', 'aes67', 'ethernet1G'] },
    ],
  },
  {
    key: 'dlive.waves3', family: AH_DLIVE, name: 'Waves V3 128×128', model: 'M-DL-WAVES3-A',
    summary: '128×128 Waves SoundGrid, redundant ports',
    ports: [
      { id: 'pri', label: 'SoundGrid Primary', connector: 'etherCON', signals: ['soundGrid', 'ethernet1G'] },
      { id: 'sec', label: 'SoundGrid Secondary', connector: 'etherCON', signals: ['soundGrid', 'ethernet1G'] },
    ],
  },
  {
    key: 'dlive.fibreace', family: AH_DLIVE, name: 'fibreACE 128×128', model: 'M-DL-GOPT-A',
    summary: '128×128 at 96 kHz over fibre, dual redundant opticalCON',
    ports: [
      { id: 'a', label: 'fibreACE A', connector: 'opticalCON', signals: ['ethernet10G'] },
      { id: 'b', label: 'fibreACE B', connector: 'opticalCON', signals: ['ethernet10G'] },
    ],
  },
  {
    key: 'dlive.gigaace', family: AH_DLIVE, name: 'gigaACE 128×128', model: 'M-DL-GACE-A',
    summary: '128×128 gigaACE, redundant',
    ports: [
      { id: 'a', label: 'gigaACE A', connector: 'etherCON', signals: ['ethernet1G'] },
      { id: 'b', label: 'gigaACE B', connector: 'etherCON', signals: ['ethernet1G'] },
    ],
  },
]


// ── DiGiCo ──
// DMI cards (SD12, Quantum consoles, Orange Box…). Channel counts and connectors from DiGiCo's
// console pages and the KLANG DMI card list – verify the exact card variant before ordering.
const DMI = 'digico.dmi', SDR = 'digico.sdr', OPT = 'digico.optics'
const D = (k: string, name: string, model: string, summary: string, ports: OptionCard['ports'], family = DMI): OptionCard => ({ key: `${family === DMI ? 'dmi' : family === SDR ? 'sdr' : 'opt'}.${k}`, family, name, model, summary, ports })
const pair = (base: string, label: string, connector: ConnectorType, signals: SignalType[]): OptionCard['ports'] => [
  { id: `${base}a`, label: `${label} Primary`, connector, signals }, { id: `${base}b`, label: `${label} Secondary`, connector, signals }]
const xlrs = (n: number, label: string, dir: 'input' | 'output', signals: SignalType[]): OptionCard['ports'] =>
  Array.from({ length: n }, (_, i) => ({ id: `${dir === 'input' ? 'in' : 'out'}${i + 1}`, label: `${label} ${i + 1}`, connector: 'xlr3' as ConnectorType, signals, direction: dir, gender: dir === 'input' ? 'female' as const : 'male' as const }))
CARD_CATALOG.push(
  D('dante', 'DMI-DANTE', 'DMI-DANTE', '64×64 Dante at 48 kHz (32×32 at 96 kHz), redundant', pair('d', 'Dante', 'etherCON', ['dante', 'aes67', 'ethernet1G'])),
  D('dante96', 'DMI-DANTE64@96', 'DMI-DANTE64@96', '64×64 Dante at 48 and 96 kHz, redundant + control', [...pair('d', 'Dante', 'etherCON', ['dante', 'aes67', 'ethernet1G']), { id: 'ctl', label: 'Control', connector: 'rj45', signals: ['ethernet1G', 'ipControl'] }]),
  D('madib', 'DMI-MADI-B', 'DMI-MADI-B', '64×64 MADI on BNC (48 / 96 kHz)', [{ id: 'in', label: 'MADI In', connector: 'bnc', signals: ['madi'], direction: 'input' }, { id: 'out', label: 'MADI Out', connector: 'bnc', signals: ['madi'], direction: 'output' }]),
  D('madic', 'DMI-MADI-C', 'DMI-MADI-C', '64×64 MADI over Cat cable (rack mode for DiGiCo racks)', pair('m', 'MADI', 'etherCON', ['madi'])),
  D('opto.hma', 'DMI-OPTO (HMA multi-mode)', 'DMI-OPTO', 'Optical link, up to 64 channels – HMA multi-mode', pair('o', 'Optical', 'hma', ['optocore', 'madi'])),
  D('opto.ocon', 'DMI-OPTO (opticalCON single-mode)', 'DMI-OPTO', 'Optical link, up to 64 channels – opticalCON single-mode', pair('o', 'Optical', 'opticalCON', ['optocore', 'madi'])),
  D('opto.st', 'DMI-OPTO (ST single-mode)', 'DMI-OPTO', 'Optical link, up to 64 channels – ST single-mode', pair('o', 'Optical', 'stFiber', ['optocore', 'madi'])),
  D('waves', 'DMI-WAVES', 'DMI-WAVES', '64×64 Waves SoundGrid at 48 / 96 kHz, redundant', pair('w', 'SoundGrid', 'etherCON', ['soundGrid', 'ethernet1G'])),
  D('avb', 'DMI-AVB', 'DMI-AVB', '64×64 AVB / Milan at 48 / 96 kHz', pair('a', 'AVB', 'etherCON', ['avbMilan', 'ethernet1G'])),
  D('hydra2', 'DMI-HYDRA 2', 'DMI-HYDRA2', '56×56 Calrec Hydra2 at 48 kHz, redundant', pair('h', 'Hydra2', 'lcDuplex', ['hydra2'])),
  D('aes', 'DMI-AES', 'DMI-AES', '16 in / 16 out AES (8 pairs each way), SRC on inputs', [{ id: 'in', label: 'AES In 1–8 (pairs)', connector: 'db25', signals: ['aes3'], direction: 'input' }, { id: 'out', label: 'AES Out 1–8 (pairs)', connector: 'db25', signals: ['aes3'], direction: 'output' }]),
  D('adc', 'DMI-ADC', 'DMI-ADC', '16 analogue line inputs (+22 dBu max)', [{ id: 'in1', label: 'Line In 1–8', connector: 'db25', signals: ['analogLine'], direction: 'input' }, { id: 'in2', label: 'Line In 9–16', connector: 'db25', signals: ['analogLine'], direction: 'input' }]),
  D('dac', 'DMI-DAC', 'DMI-DAC', '16 analogue line outputs (+22 dBu max)', [{ id: 'out1', label: 'Line Out 1–8', connector: 'db25', signals: ['analogLine'], direction: 'output' }, { id: 'out2', label: 'Line Out 9–16', connector: 'db25', signals: ['analogLine'], direction: 'output' }]),
  D('mic', 'DMI-MIC', 'DMI-MIC', '8 mic preamp inputs with gain and phantom', [{ id: 'in', label: 'Mic In 1–8', connector: 'db25', signals: ['analogMic', 'analogLine'], direction: 'input' }]),
  D('klang', 'DMI-KLANG', 'DMI-KLANG', 'KLANG immersive in-ear mixing: 64 in, 16 stereo mixes + cue (Orange Box: slot 2)', [...pair('k', 'KLANG', 'etherCON', ['ethernet1G']), { id: 'ctl', label: 'Control', connector: 'rj45', signals: ['ethernet1G', 'ipControl'] }]),
  D('me', 'DMI-ME', 'DMI-ME', '40 outputs to Allen & Heath ME-1 / ME-500 (via ME-U)', [{ id: 'me', label: 'ME Out', connector: 'etherCON', signals: ['ahME'], direction: 'output' }]),
  D('aviom', 'DMI-AVIOM', 'DMI-AVIOM', '16 outputs to Aviom A-Net Pro16 personal mixers', [{ id: 'anet', label: 'A-Net Out', connector: 'etherCON', signals: ['aNet'], direction: 'output' }]),
  D('amm', 'DMI-AMM', 'DMI-AMM', 'Automatic mic mixing, up to 64 channels (DSP only – no connectors)', []),
  // SD-Rack I/O cards (14 slots, 8 channels each). Check the card list for your rack before ordering.
  D('mic8', 'SDR Mic/Line In (8)', 'SDR mic input', '8 mic / line inputs, XLR', xlrs(8, 'Mic In', 'input', ['analogMic', 'analogLine']), SDR),
  D('out8', 'SDR Line Out (8)', 'SDR line output', '8 line outputs, XLR', xlrs(8, 'Line Out', 'output', ['analogLine']), SDR),
  D('aes8', 'SDR AES I/O (4 + 4 pairs)', 'SDR AES', '4 AES pairs in, 4 AES pairs out, XLR', [...xlrs(4, 'AES In', 'input', ['aes3']), ...xlrs(4, 'AES Out', 'output', ['aes3'])], SDR),
  // Console / rack optics (Optocore loops) – the factory option, not a DMI card.
  D('loop1.hma', 'Optocore – single loop (HMA)', 'Optics option', 'One Optocore loop, HMA multi-mode (in / out)', [{ id: 'l1in', label: 'Optocore Loop 1 In', connector: 'hma', signals: ['optocore'] }, { id: 'l1out', label: 'Optocore Loop 1 Out', connector: 'hma', signals: ['optocore'] }], OPT),
  D('loop2.hma', 'Optocore – dual loop (HMA)', 'Optics option', 'Two Optocore loops, HMA multi-mode (redundant)', [1, 2].flatMap((n) => [{ id: `l${n}in`, label: `Optocore Loop ${n} In`, connector: 'hma' as ConnectorType, signals: ['optocore'] as SignalType[] }, { id: `l${n}out`, label: `Optocore Loop ${n} Out`, connector: 'hma' as ConnectorType, signals: ['optocore'] as SignalType[] }]), OPT),
  D('loop1.st', 'Optocore – single loop (ST multi-mode)', 'Optics option', 'One Optocore loop, ST multi-mode (in / out)', [{ id: 'l1in', label: 'Optocore Loop 1 In', connector: 'stFiber', signals: ['optocore'] }, { id: 'l1out', label: 'Optocore Loop 1 Out', connector: 'stFiber', signals: ['optocore'] }], OPT),
  D('loop1.ocon', 'Optocore – single loop (opticalCON)', 'Optics option', 'One Optocore loop, opticalCON (in / out)', [{ id: 'l1in', label: 'Optocore Loop 1 In', connector: 'opticalCON', signals: ['optocore'] }, { id: 'l1out', label: 'Optocore Loop 1 Out', connector: 'opticalCON', signals: ['optocore'] }], OPT),
  D('loop2.ocon', 'Optocore – dual loop (opticalCON)', 'Optics option', 'Two Optocore loops, opticalCON (redundant)', [1, 2].flatMap((n) => [{ id: `l${n}in`, label: `Optocore Loop ${n} In`, connector: 'opticalCON' as ConnectorType, signals: ['optocore'] as SignalType[] }, { id: `l${n}out`, label: `Optocore Loop ${n} Out`, connector: 'opticalCON' as ConnectorType, signals: ['optocore'] as SignalType[] }]), OPT),
)

// ── openGear (AJA cards in an AJA OG-X-FR or Ross OG3-FR frame) ──
// A card and its rear module take two of the frame's 20 slots, so a frame holds 10 cards
// (positions "Slots 1–2" … "Slots 19–20"). Connectors from AJA's spec sheets.
const OG = 'opengear'
type CP = OptionCard['ports'][number]
const io = (id: string, label: string, connector: ConnectorType, signals: SignalType[], direction: 'input' | 'output') => ({ id, label, connector, signals, direction }) as CP
const many = (n: number, id: string, label: string, connector: ConnectorType, signals: SignalType[], direction: 'input' | 'output'): CP[] =>
  n === 1 ? [io(id, label, connector, signals, direction)] : Array.from({ length: n }, (_, i) => io(`${id}${i + 1}`, `${label} ${i + 1}`, connector, signals, direction))
const S12: SignalType[] = ['sdi12G'], S3: SignalType[] = ['sdi3G'], HD: SignalType[] = ['hdmi20'], AN: SignalType[] = ['analogLine'], AES: SignalType[] = ['aes3']
const OGC = (k: string, name: string, summary: string, ports: CP[], note?: string): OptionCard => ({ key: `og.${k}`, family: OG, name, model: name, summary, ports, ...(note ? { note } : {}) })
/** FiDO fibre: T = SDI in → fibre out, R = fibre in → SDI out, TR = one of each. */
const fido = (k: string, name: string, t: number, r: number, sdi: SignalType[], fib: ConnectorType, loop: boolean, mode: string, note?: string) => OGC(k, name,
  `${t ? `${t}× SDI → fibre` : ''}${t && r ? ' + ' : ''}${r ? `${r}× fibre → SDI` : ''} (${sdi[0] === 'sdi12G' ? '12G' : '3G'}, ${mode})`,
  [...many(t, 'tin', 'SDI In', 'bnc', sdi, 'input'), ...(loop ? [io('loop', 'SDI Loop Out', 'bnc', sdi, 'output')] : []), ...many(t, 'fout', 'Fibre Out', fib, sdi, 'output'),
    ...many(r, 'fin', 'Fibre In', fib, sdi, 'input'), ...many(r, 'rout', 'SDI Out', 'bnc', sdi, 'output')], note)
const VERIFY4 = '4-channel FiDO connectors follow AJA’s 1- and 2-channel pattern – check the spec sheet'
CARD_CATALOG.push(
  OGC('gen10', 'OG-GEN10', 'Sync generator: 9 analog SD/HD sync + AES-11 out', [...many(9, 'ref', 'Ref Out', 'bnc', ['refSync'], 'output'), io('aes11', 'AES-11 Out', 'bnc', AES, 'output')]),
  OGC('c10da', 'OG-C10DA', 'Analog reference / video DA, 1×8 + loop', [io('in', 'Ref In', 'bnc', ['refSync', 'analogComposite'], 'input'), io('loop', 'Ref Loop', 'bnc', ['refSync', 'analogComposite'], 'output'), ...many(8, 'out', 'Ref Out', 'bnc', ['refSync', 'analogComposite'], 'output')]),
  OGC('12gm', 'OG-12GM', '4-channel 12G-SDI muxer / converter', [...many(4, 'in', 'SDI In', 'bnc', S12, 'input'), ...many(4, 'out', 'SDI Out', 'bnc', S12, 'output')]),
  OGC('12gda-2x4', 'OG-12GDA-2x4', '12G-SDI DA, dual 1×4', [...many(2, 'in', 'SDI In', 'bnc', S12, 'input'), ...many(8, 'out', 'SDI Out', 'bnc', S12, 'output')]),
  OGC('3gda-2x4', 'OG-3GDA-2x4', '3G-SDI DA, 1×8 or dual 1×4', [...many(2, 'in', 'SDI In', 'bnc', S3, 'input'), ...many(8, 'out', 'SDI Out', 'bnc', S3, 'output')]),
  OGC('3gda-1x9', 'OG-3GDA-1x9', '3G-SDI DA, 1×9', [io('in', 'SDI In', 'bnc', S3, 'input'), ...many(9, 'out', 'SDI Out', 'bnc', S3, 'output')]),
  OGC('12g-am', 'OG-12G-AM', '12G-SDI 8-ch AES embedder / disembedder', [io('in', 'SDI In', 'bnc', S12, 'input'), io('out', 'SDI Out', 'bnc', S12, 'output'), ...many(4, 'ai', 'AES In', 'bnc', AES, 'input'), ...many(4, 'ao', 'AES Out', 'bnc', AES, 'output')], 'Each AES pair can be set to input or output – shown here as 4 in / 4 out'),
  OGC('12g-ama', 'OG-12G-AMA', '12G-SDI 8-ch analog audio embedder / disembedder', [io('in', 'SDI In', 'bnc', S12, 'input'), io('out', 'SDI Out', 'bnc', S12, 'output'), ...many(4, 'ai', 'Analog In', 'euroblock', AN, 'input'), ...many(4, 'ao', 'Analog Out', 'euroblock', AN, 'output')], 'Each analog pair can be set to input or output – shown here as 4 in / 4 out'),
  OGC('3g-ama', 'OG-3G-AMA', '3G-SDI 8-ch analog audio embedder / disembedder', [io('in', 'SDI In', 'bnc', S3, 'input'), io('out', 'SDI Out', 'bnc', S3, 'output'), ...many(4, 'ai', 'Analog In', 'euroblock', AN, 'input'), ...many(4, 'ao', 'Analog Out', 'euroblock', AN, 'output')], 'Each analog pair can be set to input or output – shown here as 4 in / 4 out'),
  OGC('3g-amd', 'OG-3G-AMD', '3G-SDI 8-ch AES embedder / disembedder', [io('in', 'SDI In', 'bnc', S3, 'input'), io('out', 'SDI Out', 'bnc', S3, 'output'), ...many(4, 'ai', 'AES In', 'bnc', AES, 'input'), ...many(4, 'ao', 'AES Out', 'bnc', AES, 'output')]),
  OGC('dante-12gam', 'OG-DANTE-12GAM', '12G-SDI ↔ Dante 64-ch embedder / disembedder', [...many(2, 'in', 'SDI In', 'bnc', S12, 'input'), ...many(2, 'out', 'SDI Out', 'bnc', S12, 'output'), { id: 'dpri', label: 'Dante Primary', connector: 'rj45', signals: ['dante', 'aes67', 'ethernet1G'] }, { id: 'dsec', label: 'Dante Secondary', connector: 'rj45', signals: ['dante', 'aes67', 'ethernet1G'] }]),
  OGC('fs-mini', 'OG-FS-Mini', '3G-SDI frame synchronizer', [io('in', 'SDI In', 'bnc', S3, 'input'), io('out', 'SDI Out', 'bnc', S3, 'output'), io('hdmi', 'HDMI Out', 'hdmi', HD, 'output'), ...many(2, 'ao', 'Analog Out', 'euroblock', AN, 'output')]),
  OGC('hi5-12g', 'OG-Hi5-12G', '12G-SDI → HDMI 2.0 converter', [io('in', 'SDI In', 'bnc', S12, 'input'), io('hdmi', 'HDMI Out', 'hdmi', HD, 'output'), ...many(2, 'ao', 'Analog Out', 'euroblock', AN, 'output')]),
  OGC('ha5-12g', 'OG-HA5-12G', 'HDMI 2.0 → 12G-SDI converter', [io('hdmi', 'HDMI In', 'hdmi', HD, 'input'), io('out', 'SDI Out', 'bnc', S12, 'output'), ...many(2, 'ai', 'Analog In', 'euroblock', AN, 'input')]),
  OGC('hi5-4k-plus', 'OG-Hi5-4K-Plus', '4× 3G-SDI (quad-link 4K) → HDMI', [...many(4, 'in', 'SDI In', 'bnc', S3, 'input'), io('hdmi', 'HDMI Out', 'hdmi', HD, 'output')]),
  OGC('ha5-4k', 'OG-HA5-4K', 'HDMI → 4× 3G-SDI (quad-link 4K)', [io('hdmi', 'HDMI In', 'hdmi', HD, 'input'), ...many(4, 'out', 'SDI Out', 'bnc', S3, 'output')]),
  OGC('roi-hdmi', 'OG-ROI-HDMI', 'HDMI → 3G-SDI scan converter (region of interest)', [io('hdmi', 'HDMI In', 'hdmi', HD, 'input'), io('loop', 'HDMI Loop Out', 'hdmi', HD, 'output'), io('out', 'SDI Out', 'bnc', S3, 'output'), ...many(2, 'ai', 'Analog In', 'euroblock', AN, 'input')]),
  OGC('roi-sdi', 'OG-ROI-SDI', '3G-SDI scan converter (region of interest)', [io('in', 'SDI In', 'bnc', S3, 'input'), io('loop', 'SDI Loop Out', 'bnc', S3, 'output'), io('out', 'SDI Out', 'bnc', S3, 'output'), io('hdmi', 'HDMI Out', 'hdmi', HD, 'output'), ...many(2, 'ao', 'Analog Out', 'euroblock', AN, 'output')]),
  OGC('roi-dvi', 'OG-ROI-DVI', 'DVI → 3G-SDI scan converter (region of interest)', [io('dvi', 'DVI In', 'dvi', ['dviD'], 'input'), io('loop', 'HDMI Loop Out', 'hdmi', HD, 'output'), io('out', 'SDI Out', 'bnc', S3, 'output'), ...many(2, 'ai', 'Analog In', 'euroblock', AN, 'input')]),
  OGC('udc', 'OG-UDC', '3G-SDI up / down / cross converter', [io('in', 'SDI In', 'bnc', S3, 'input'), io('out', 'SDI Out', 'bnc', S3, 'output'), io('hdmi', 'HDMI Out', 'hdmi', HD, 'output'), ...many(2, 'ao', 'Analog Out', 'euroblock', AN, 'output')]),
  OGC('colorbox', 'OG-ColorBox', '12G-SDI colour / HDR pipeline', [io('in', 'SDI In', 'bnc', S12, 'input'), ...many(2, 'out', 'SDI Out', 'bnc', S12, 'output'), io('hdmi', 'HDMI Out', 'hdmi', HD, 'output'), { id: 'lan', label: 'LAN', connector: 'rj45', signals: ['ethernet1G', 'ipControl'] }]),
  fido('fido-t-12g-st', 'OG-FiDO-T-12G-ST', 1, 0, S12, 'stFiber', true, 'ST single-mode'),
  fido('fido-r-12g-st', 'OG-FiDO-R-12G-ST', 0, 1, S12, 'stFiber', false, 'ST single-mode'),
  fido('fido-tr-12g', 'OG-FiDO-TR-12G', 1, 1, S12, 'lcDuplex', false, 'LC single-mode'),
  fido('fido-2t-12g', 'OG-FiDO-2T-12G', 2, 0, S12, 'lcDuplex', false, 'LC single-mode'),
  fido('fido-2r-12g', 'OG-FiDO-2R-12G', 0, 2, S12, 'lcDuplex', false, 'LC single-mode'),
  fido('fido-4t-12g', 'OG-FiDO-4T-12G', 4, 0, S12, 'lcDuplex', false, 'LC single-mode', VERIFY4),
  fido('fido-4r-12g', 'OG-FiDO-4R-12G', 0, 4, S12, 'lcDuplex', false, 'LC single-mode', VERIFY4),
  fido('fido-4x-12g', 'OG-FiDO-4X-12G', 2, 2, S12, 'lcDuplex', false, 'LC single-mode', VERIFY4),
  fido('fido-t', 'OG-FiDO-T', 1, 0, S3, 'lcDuplex', true, 'LC single-mode'),
  fido('fido-r', 'OG-FiDO-R', 0, 1, S3, 'lcDuplex', false, 'LC single-mode'),
  fido('fido-tr', 'OG-FiDO-TR', 1, 1, S3, 'lcDuplex', false, 'LC single-mode'),
  fido('fido-2t', 'OG-FiDO-2T', 2, 0, S3, 'lcDuplex', false, 'LC single-mode'),
  fido('fido-2r', 'OG-FiDO-2R', 0, 2, S3, 'lcDuplex', false, 'LC single-mode'),
  fido('fido-4t', 'OG-FiDO-4T', 4, 0, S3, 'lcDuplex', false, 'LC single-mode', VERIFY4),
  fido('fido-4r', 'OG-FiDO-4R', 0, 4, S3, 'lcDuplex', false, 'LC single-mode', VERIFY4),
  fido('fido-4x', 'OG-FiDO-4X', 2, 2, S3, 'lcDuplex', false, 'LC single-mode', VERIFY4),
  fido('fido-t-mm', 'OG-FiDO-T-MM', 1, 0, S3, 'lcDuplex', true, 'LC multi-mode'),
  fido('fido-r-mm', 'OG-FiDO-R-MM', 0, 1, S3, 'lcDuplex', false, 'LC multi-mode'),
  fido('fido-tr-mm', 'OG-FiDO-TR-MM', 1, 1, S3, 'lcDuplex', false, 'LC multi-mode'),
  fido('fido-2t-mm', 'OG-FiDO-2T-MM', 2, 0, S3, 'lcDuplex', false, 'LC multi-mode'),
  fido('fido-2r-mm', 'OG-FiDO-2R-MM', 0, 2, S3, 'lcDuplex', false, 'LC multi-mode'),
)
// ── PCIe cards (Thunderbolt PCIe chassis such as Sonnet Echo III / xMac) ──
// Blackmagic DeckLink: every SDI connector can be set to input or output in Desktop Video, so they're
// shown as two-way. Connectors from Blackmagic's DeckLink specs (B&H / Blackmagic) – check before ordering.
export const PCIE = 'pcie'
const BMD_NOTE = 'Each SDI connector is set as an input or an output in Blackmagic Desktop Video.'
const sdiIO = (n: number, sig: SignalType[], connector: ConnectorType, gender: 'male' | 'female' = 'female'): CP[] =>
  Array.from({ length: n }, (_, i) => ({ id: `sdi${i + 1}`, label: `SDI ${i + 1}`, connector, signals: sig, direction: 'bidirectional', gender }))
const PC = (k: string, name: string, model: string, summary: string, ports: CP[], note?: string): OptionCard => ({ key: `pcie.${k}`, family: PCIE, name, model, summary, ports, ...(note ? { note } : {}) })
const REF = (connector: ConnectorType = 'bnc', gender: 'male' | 'female' = 'female'): CP => ({ id: 'ref', label: 'Ref In', connector, signals: ['refSync', 'analogComposite'], direction: 'input', gender })
CARD_CATALOG.push(
  PC('decklink-duo2', 'DeckLink Duo 2', 'BDLKDUO2', '4 independent 3G-SDI channels (each in or out), up to 1080p60', [...sdiIO(4, S3, 'bnc'), REF()], BMD_NOTE),
  PC('decklink-duo2-mini', 'DeckLink Duo 2 Mini', 'BDLKDUO2LP', 'Low-profile, 4 independent 3G-SDI channels on mini BNC (DIN 1.0/2.3)', [...sdiIO(4, S3, 'din1023', 'male'), REF('din1023', 'male')], BMD_NOTE),
  PC('decklink-quad2', 'DeckLink Quad 2', 'BDLKDVQD2', '8 independent 3G-SDI channels (each in or out) on mini BNC (DIN 1.0/2.3)', [...sdiIO(8, S3, 'din1023', 'male'), REF('din1023', 'male')], `${BMD_NOTE} The connectors are DIN 1.0/2.3: use DIN-to-BNC cables or pigtails.`),
  PC('decklink-8k-pro', 'DeckLink 8K Pro', 'BDLKHCPRO8K12G', '4× 12G-SDI (each in or out), quad-link 8K', [...sdiIO(4, S12, 'bnc'), REF()], BMD_NOTE),
  PC('decklink-quad-hdmi', 'DeckLink Quad HDMI Recorder', 'BDLKHDMIQUADREC', '4 independent HDMI 2.0 inputs, up to 2160p30', Array.from({ length: 4 }, (_, i) => ({ id: `hdmi${i + 1}`, label: `HDMI In ${i + 1}`, connector: 'hdmi' as ConnectorType, signals: HD, direction: 'input' as const }))),
  PC('decklink-sdi-4k', 'DeckLink SDI 4K', 'BDLKSDI4K', '6G-SDI capture and playback (1 in, 1 out)', [io('in', 'SDI In', 'bnc', ['sdi6G'], 'input'), io('out', 'SDI Out', 'bnc', ['sdi6G'], 'output'), REF()]),
)

// ── Ross Ultrix I/O and processing cards (Ultrix FR1 / FR2 / FR5 frames) ──
// From Ross's Ultrix specifications and FR1/FR2/FR5 installation guide. AUX ports are SFP cages: what
// they carry (12G-SDI, HDMI, 64-ch MADI, Ultriscape multiviewer heads) depends on the SFP module fitted.
export const ULTRIX = 'ultrix'
/** Ultrix SDI ports are multi-rate (270 Mb/s up to 12G), so they mate with HD, 3G and 12G gear. */
const UX12: SignalType[] = ['sdi12G', 'sdi6G', 'sdi3G', 'sdiHD'], UX3: SignalType[] = ['sdi3G', 'sdiHD']
const auxPorts = (letters: string[]): CP[] => letters.map((ab) => ({ id: `aux${ab.toLowerCase()}`, label: `AUX ${ab}`, connector: 'sfpCage' as ConnectorType, signals: [...UX12, 'hdmi20', 'madi'] as SignalType[], direction: 'bidirectional' as const }))
const UX_AUX = auxPorts(['A', 'B']), UX_AUX4 = auxPorts(['A', 'B', 'C', 'D'])
const hdbnc = (n: number, dir: 'input' | 'output', sig: SignalType[] = UX12): CP[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${dir === 'input' ? 'in' : 'out'}${i + 1}`, label: `SDI ${dir === 'input' ? 'In' : 'Out'} ${i + 1}`, connector: 'hdbnc' as ConnectorType, signals: sig, direction: dir }))
const UXC = (k: string, name: string, model: string, summary: string, ports: CP[], note?: string): OptionCard => ({ key: `ultrix.${k}`, family: ULTRIX, name, model, summary, ports, ...(note ? { note } : {}) })
const UX_AUX_NOTE = 'AUX ports are SFP cages: fit a 12G-SDI, HDMI or MADI SFP module (ordered separately). They can also be Ultriscape multiviewer heads.'
CARD_CATALOG.push(
  UXC('hdx-io', 'HDX-IO (16×16 12G-SDI, 4 AUX)', 'ULTRIX-HDX-IO', '2nd-gen I/O board: 16 in / 16 out 12G-SDI on Mini-SDI (HD-BNC) + 4 AUX ports; frame syncs, audio, Ultriscape (incl. NDI streaming) and ProcMode', [...hdbnc(16, 'input'), ...hdbnc(16, 'output'), ...UX_AUX4], `${UX_AUX_NOTE} The SDI ports are Mini-SDI (HD-BNC): BNC gear connects with SDI to Mini-SDI cables (RG-59), picked automatically.`),
  UXC('hdb-io', 'HDB-IO (16×16 3G-SDI)', 'ULTRIX-HDB-IO', 'Earlier 16 in / 16 out 3G-SDI card on HD-BNC + 2 AUX ports', [...hdbnc(16, 'input', UX3), ...hdbnc(16, 'output', UX3), ...UX_AUX], UX_AUX_NOTE),
  UXC('sfp-io', 'SFP-IO (16 SFP cages)', 'ULTRIX-SFP-IO', '16 two-way SFP cages (SDI, HDMI or fibre modules) + 2 AUX ports',
    [...Array.from({ length: 16 }, (_, i) => ({ id: `sfp${i + 1}`, label: `SFP ${i + 1}`, connector: 'sfpCage' as ConnectorType, signals: [...UX12, 'hdmi20', 'madi'] as SignalType[], direction: 'bidirectional' as const })), ...UX_AUX],
    'Each cage takes an SFP module (ordered separately) that sets the connector and whether it is an input or an output.'),
  UXC('ip-io', 'IP-IO (4× 25GbE)', 'ULTRIX-IP-IO', 'SMPTE ST 2110 / 2022-6 over 4× 25GbE SFP28 + 2 AUX ports',
    [...Array.from({ length: 4 }, (_, i) => ({ id: `eth${i + 1}`, label: `25GbE ${i + 1}`, connector: 'sfp28' as ConnectorType, signals: ['ethernet25G', 'ethernet10G', 'st2110'] as SignalType[], direction: 'bidirectional' as const })), ...UX_AUX], UX_AUX_NOTE),
  UXC('ipx-io', 'IPX-IO (4× 100GbE)', 'ULTRIX-IPX-IO', 'SMPTE ST 2110 over 4× 100GbE QSFP28 + 2 AUX ports',
    [...Array.from({ length: 4 }, (_, i) => ({ id: `eth${i + 1}`, label: `100GbE ${i + 1}`, connector: 'qsfp28' as ConnectorType, signals: ['ethernet100G', 'ethernet25G', 'st2110'] as SignalType[], direction: 'bidirectional' as const })), ...UX_AUX],
    `${UX_AUX_NOTE} Ultriscape outputs only on AUX A and AUX B. Check the current IPX-IO datasheet for its exact AUX count.`),
  UXC('modx-io', 'MODX-IO (4 MOD bays)', 'ULTRIX-MODX-IO', 'Modular multiformat card: up to four ULTRIX-MOD sub-modules + 2 AUX ports',
    [...Array.from({ length: 4 }, (_, i) => ({ id: `mod${i + 1}`, label: `MOD Bay ${i + 1}`, connector: 'sfpCage' as ConnectorType, signals: [...UX12, 'hdmi20', 'madi', 'st2110'] as SignalType[], direction: 'bidirectional' as const })), ...UX_AUX],
    'Each MOD bay is shown as one connection; a sub-module can have several. Add extra ports by hand if you need each one.'),
  UXC('sdpe', 'Carbonite SDPE blade', 'ULTRIX-SDPE', 'Software-defined production engine: an Ultrix Carbonite switcher (up to 2 per FR2, 4 per FR5)', [],
    'No connectors of its own: the switcher uses the router’s inputs and outputs.'),
)

/** Ross Ultrix frames: card slots per frame (FR1 and FR2 also have a built-in 16×16 HD-BNC board). */
export const ULTRIX_FRAMES: Record<string, number> = { 'Ultrix FR1': 1, 'Ultrix FR2': 3, 'Ultrix FR5': 9 }

/** openGear frames: 10 card positions, each a card + rear module across two slots. */
export const OPENGEAR_FRAMES: Record<string, number> = { 'openGear OG3-FR': 10, 'OG-X-FR': 10 }

const G = (family: string, count: number, name: string) => ({ family, count, name })
/** DiGiCo slots: DMI cards plus the console's optics (Optocore) option; the SD-Rack's 14 I/O card slots. */
export const DIGICO_SLOTS: Record<string, { family: string; count: number; name: string }[]> = {
  'Quantum 7': [G(DMI, 2, 'DMI Slot'), G(OPT, 1, 'Optics')],
  'Quantum 5': [G(DMI, 2, 'DMI Slot'), G(OPT, 1, 'Optics')],
  'Quantum 338': [G(DMI, 2, 'DMI Slot'), G(OPT, 1, 'Optics')],
  'Quantum 225': [G(DMI, 2, 'DMI Slot'), G(OPT, 1, 'Optics')],
  'Quantum 852': [G(DMI, 4, 'DMI Slot'), G(OPT, 1, 'Optics')],
  'SD12': [G(DMI, 2, 'DMI Slot'), G(OPT, 1, 'Optics')],
  // SD9: MADI only, or MADI + one multi-mode optics loop (ST or HMA). No DMI slots.
  'SD9': [G(OPT, 1, 'Optics')],
  'Orange Box': [G(DMI, 2, 'DMI Slot')],
  'SD-Rack': [G(SDR, 14, 'I/O Card'), G(OPT, 1, 'Optics')],
}

/** dLive option I/O ports per model (S Class 2, C Class 1, MixRacks 2–3). */
export const DLIVE_SLOTS: Record<string, number> = { 'dLive S7000': 2, 'dLive S5000': 2, 'dLive S3000': 2, 'dLive C3500': 1, 'dLive C2500': 1, 'dLive C1500': 1, 'dLive DM64': 3, 'dLive DM48': 3, 'dLive DM32': 2, 'dLive DM0': 3 }

export interface SlotGroup { family: string; count: number; name: string; first: number; /** Frame slots each position covers (openGear: 2 → "Slots 1–2"). */ span?: number }

/** "Slots 3–4" for a 2-slot position, "DMI Slot 2", or just "Optics" for a single one. */
export const positionName = (g: Omit<SlotGroup, 'first'>, i: number) => g.span ? `${g.name} ${i * g.span + 1}–${(i + 1) * g.span}` : g.count > 1 ? `${g.name} ${i + 1}` : g.name

/** A device's option slots – from its product, or (for one placed before slots existed) its model. */
export function slotsOf(eq: EquipmentInstance): { family: string; count: number; name?: string; groups?: { family: string; count: number; name: string; span?: number }[] } | undefined {
  if (eq.product.slots) return eq.product.slots
  const model = eq.product.model.replace(/\s*\(.*\)$/, '')
  const n = eq.product.manufacturer === 'Allen & Heath' ? DLIVE_SLOTS[model] : undefined
  if (n) return { family: 'dlive', count: n, name: 'I/O Port' }
  const ux = eq.product.manufacturer === 'Ross Video' ? ULTRIX_FRAMES[model] : undefined
  if (ux) return { family: ULTRIX, count: ux, name: 'Slot' }
  const og = OPENGEAR_FRAMES[model]
  if (og) return { family: 'opengear', count: og, name: 'Slots', groups: [{ family: 'opengear', count: og, name: 'Slots', span: 2 }] }
  const dg = eq.product.manufacturer === 'DiGiCo' ? DIGICO_SLOTS[model] : undefined
  return dg ? { family: dg[0].family, count: dg.reduce((t, g) => t + g.count, 0), name: dg[0].name, groups: dg } : undefined
}

/** The slot groups of a device, with the number of each group's first slot (slots count 1…N across groups). */
export function slotGroups(eq: EquipmentInstance): SlotGroup[] {
  const sl = slotsOf(eq)
  if (!sl) return []
  const gs = sl.groups?.length ? sl.groups : [{ family: sl.family, count: sl.count, name: sl.name ?? 'Slot' }]
  let first = 1
  return gs.map((g) => { const out = { ...g, first }; first += g.count; return out })
}
export const groupOfSlot = (eq: EquipmentInstance, n: number) => slotGroups(eq).find((g) => n >= g.first && n < g.first + g.count)

export const cardsFor = (family: string) => CARD_CATALOG.filter((c) => c.family === family)
export const cardByKey = (key: string | undefined) => CARD_CATALOG.find((c) => c.key === key)

/** Option-slot ports are named "slotN.…", so they can be told apart from the device's own. */
export const SLOT_PREFIX = 'slot'
export const isSlotPort = (portId: string) => /^slot\d+\./.test(portId)
export const cardSlotName = (eq: EquipmentInstance, n: number) => { const g = groupOfSlot(eq, n); return g ? positionName(g, n - g.first) : `Slot ${n}` }

/** The ports a fitted card adds to a device. */
export function cardPorts(eq: EquipmentInstance, slot: number, card: OptionCard): PortTemplate[] {
  return card.ports.map((x) => ({
    id: `${SLOT_PREFIX}${slot}.${card.key.split(".").pop()}.${x.id}`, label: x.label, connector: x.connector, gender: x.gender ?? 'female', direction: x.direction ?? 'bidirectional',
    signals: x.signals, group: `${cardSlotName(eq, slot)} · ${card.name}`, face: 'rear', maxConnections: 1,
  }))
}

/** Rebuilds a device's card ports from what's fitted (after fitting a card, or when its product was replaced). */
export function applyCards(eq: EquipmentInstance) {
  const own = eq.product.ports.filter((x) => !isSlotPort(x.id))
  const count = slotsOf(eq)?.count ?? 0
  const added: PortTemplate[] = []
  for (let n = 1; n <= count; n++) {
    const card = cardByKey(eq.cards?.[String(n)])
    if (card) added.push(...cardPorts(eq, n, card))
  }
  eq.product.ports = [...own, ...added]
  applyMultiviews(eq)
}

// ── Ross Ultrix multiviewers ──
// Each Ultriscape multiviewer head uses one router output, so a 64×64 with two licences is a 64×62 router
// plus two multiviewer outputs. The last SDI outputs become MV 1, MV 2… (in the "Multiviewer" section).

/** Most Ultriscape heads per frame (Ross: 12 on the 2RU frame). */
export const ULTRIX_MAX_MV: Record<string, number> = { 'Ultrix FR1': 12, 'Ultrix FR2': 12, 'Ultrix FR5': 24 }
export const isUltrix = (eq: EquipmentInstance) => eq.product.manufacturer === 'Ross Video' && eq.product.model in ULTRIX_FRAMES

/** The router's SDI outputs on HD-BNC, built-in board first, then slot by slot (the order they're numbered). */
const sdiOutputs = (eq: EquipmentInstance) => eq.product.ports.filter((x) => x.direction === 'output' && x.connector === 'hdbnc')

/** Relabels the last N SDI outputs as multiviewer heads (and puts back any that no longer are). */
export function applyMultiviews(eq: EquipmentInstance) {
  for (const x of eq.product.ports) {
    if (x.mv) { x.label = x.mv.label; x.group = x.mv.group; delete x.mv; if (x.group === undefined) delete x.group }
  }
  if (!isUltrix(eq)) return
  const outs = sdiOutputs(eq)
  const n = Math.max(0, Math.min(eq.multiviews ?? 0, outs.length))
  outs.slice(outs.length - n).forEach((x, i) => {
    x.mv = { n: i + 1, label: x.label, ...(x.group !== undefined ? { group: x.group } : {}) }
    x.label = `MV ${i + 1}`
    x.group = 'Multiviewer'
  })
}

/** Sets how many multiviewer heads (Ultriscape licences) an Ultrix has. Cables stay on their outputs. */
export function setMultiviews(p: Project, eqId: string, count: number) {
  const eq = p.equipment.find((e) => e.id === eqId)
  if (!eq || !isUltrix(eq)) return
  const max = Math.min(ULTRIX_MAX_MV[eq.product.model] ?? 12, sdiOutputs(eq).length)
  const n = Math.max(0, Math.min(Math.floor(count), max))
  eq.multiviews = n || undefined
  applyMultiviews(eq)
}

/** An Ultrix's size as a router: SDI inputs × outputs left for routing, and the multiviewer heads. */
export function ultrixSize(eq: EquipmentInstance): { inputs: number; outputs: number; mv: number; max: number } {
  const ports = eq.product.ports.filter((x) => x.connector === 'hdbnc')
  const outs = ports.filter((x) => x.direction === 'output')
  const mv = outs.filter((x) => x.mv).length
  return { inputs: ports.filter((x) => x.direction === 'input').length, outputs: outs.length - mv, mv, max: Math.min(ULTRIX_MAX_MV[eq.product.model] ?? 12, outs.length) }
}

/** Fits a card in a slot (null = empty the slot). Cables on ports that go away are removed. */
export function setCard(p: Project, eqId: string, slot: number, cardKey: string | null) {
  const eq = p.equipment.find((e) => e.id === eqId)
  const sl = eq && slotsOf(eq)
  if (!eq || !sl || slot < 1 || slot > sl.count) return
  const want = cardKey ? cardByKey(cardKey) : undefined
  if (cardKey && (!want || want.family !== groupOfSlot(eq, slot)?.family)) return
  eq.product.slots = sl
  const cards = { ...(eq.cards ?? {}) }
  const card = cardKey ? cardByKey(cardKey) : undefined
  if (card && card.family === groupOfSlot(eq, slot)?.family) cards[String(slot)] = card.key
  else delete cards[String(slot)]
  eq.cards = Object.keys(cards).length ? cards : undefined
  applyCards(eq)
  const ids = new Set(eq.product.ports.map((x) => x.id))
  p.cables = p.cables.filter((c) => !((c.from.equipment === eqId && !ids.has(c.from.port)) || (c.to.equipment === eqId && !ids.has(c.to.port))))
}

// ── Interactive Technologies CueServer ──
// CueServer 2 (CS-900 Pro: 4 slots, CS-920 Mini: 2 slots) takes CS-MOD DMX port modules; CueServer 3
// (CS-3440 Flex / CS-3480 Flex+: 4 slots, CS-3900 Pro: 8 slots) takes SM smart modules. From Interactive
// Technologies' spec sheets (D0461, D0531, D0534, D0536, D0537). Every DMX port is set as an input or an
// output in CueServer Studio. Slots ship empty with blank covers.
export const CUESERVER2 = 'cueserver2', CUESERVER3 = 'cueserver3'
const DMX_NOTE = 'Bi-directional: set the port as DMX In or DMX Out in CueServer Studio.'
const dmxPort = (connector: ConnectorType, gender: 'male' | 'female', signals: SignalType[] = ['dmx512']): CP[] =>
  [{ id: 'dmx', label: 'DMX', connector, signals, direction: 'bidirectional', gender }]
const CS2 = (k: string, name: string, model: string, summary: string, ports: CP[]): OptionCard => ({ key: `cs2.${k}`, family: CUESERVER2, name, model, summary, ports, note: DMX_NOTE })
const CS3 = (k: string, name: string, model: string, summary: string, ports: CP[], note?: string): OptionCard => ({ key: `cs3.${k}`, family: CUESERVER3, name, model, summary, ports, ...(note ? { note } : {}) })
const SM_DMX = ['dmx512', 'rs485'] as SignalType[]
const SM_DMX_NOTE = 'Isolated and bi-directional: set as DMX In, DMX Out, Station Bus or RS-485 in CueServer Studio.'
CARD_CATALOG.push(
  CS2('x5f', 'DMX · 5-pin XLR female', 'CS-MOD-X5F', 'DMX port module, 5-pin XLR female', dmxPort('xlr5', 'female')),
  CS2('x5m', 'DMX · 5-pin XLR male', 'CS-MOD-X5M', 'DMX port module, 5-pin XLR male', dmxPort('xlr5', 'male')),
  CS2('x3f', 'DMX · 3-pin XLR female', 'CS-MOD-X3F', 'DMX port module, 3-pin XLR female', dmxPort('xlr3', 'female')),
  CS2('x3m', 'DMX · 3-pin XLR male', 'CS-MOD-X3M', 'DMX port module, 3-pin XLR male', dmxPort('xlr3', 'male')),
  CS2('rj45', 'DMX · etherCON RJ45', 'CS-MOD-RJ45', 'DMX port module, etherCON RJ45', dmxPort('etherCON', 'female')),
  CS2('tb-st', 'DMX · screw terminal', 'CS-MOD-TB-ST', 'DMX port module, screw terminal block', dmxPort('euroblock', 'male')),
  CS2('tb-idc', 'DMX · IDC terminal', 'CS-MOD-TB-IDC', 'DMX port module, IDC terminal block', dmxPort('euroblock', 'male')),
  CS3('dmx-x5f', 'DMX · 5-pin XLR female', 'SM-DMX-X5F', 'Isolated DMX smart module, 5-pin XLR female (Neutrik)', dmxPort('xlr5', 'female', SM_DMX), SM_DMX_NOTE),
  CS3('dmx-x5m', 'DMX · 5-pin XLR male', 'SM-DMX-X5M', 'Isolated DMX smart module, 5-pin XLR male (Neutrik)', dmxPort('xlr5', 'male', SM_DMX), SM_DMX_NOTE),
  CS3('dmx-x3f', 'DMX · 3-pin XLR female', 'SM-DMX-X3F', 'Isolated DMX smart module, 3-pin XLR female', dmxPort('xlr3', 'female', SM_DMX), SM_DMX_NOTE),
  CS3('dmx-x3m', 'DMX · 3-pin XLR male', 'SM-DMX-X3M', 'Isolated DMX smart module, 3-pin XLR male', dmxPort('xlr3', 'male', SM_DMX), SM_DMX_NOTE),
  CS3('dmx-rj45', 'DMX · etherCON RJ45', 'SM-DMX-RJ45', 'Isolated DMX smart module, Neutrik etherCON RJ45', dmxPort('etherCON', 'female', SM_DMX), SM_DMX_NOTE),
  CS3('dmx-tb', 'DMX · terminal block', 'SM-DMX-TB', 'Isolated DMX smart module, 0.200" pluggable terminal block', dmxPort('euroblock', 'male', SM_DMX), SM_DMX_NOTE),
  CS3('dmx-idc', 'DMX · IDC plug', 'SM-DMX-IDC', 'Isolated DMX smart module, pluggable IDC connector', dmxPort('euroblock', 'male', SM_DMX), SM_DMX_NOTE),
  CS3('io8', '8-channel I/O', 'SM-IO8', '8 I/O channels: contact closure or voltage inputs, or 500 mA short-to-ground outputs (12-pin spring terminal block)',
    Array.from({ length: 8 }, (_, i) => ({ id: `io${i + 1}`, label: `I/O ${i + 1}`, connector: 'euroblock' as ConnectorType, signals: ['contactClosure', 'gpio'] as SignalType[], direction: 'bidirectional' as const, gender: 'male' as const })),
    'Each channel is set as an input or an output in software. The block also has ground, +5 V and VIN.'),
  CS3('relay4', 'Quad relay', 'SM-RELAY4', '4 Form-C signal relays, 1 A @ 30 VDC (12-pin spring terminal block)',
    Array.from({ length: 4 }, (_, i) => ({ id: `relay${i + 1}`, label: `Relay ${i + 1}`, connector: 'euroblock' as ConnectorType, signals: ['contactClosure'] as SignalType[], direction: 'output' as const, gender: 'male' as const })),
    'Signal-level dry contacts (COM / NO / NC) for screens, shades, indicators and the like, not mains loads.'),
  CS3('rs232', 'RS-232 serial', 'SM-RS232', 'Isolated RS-232 serial port, screw terminal block', [{ id: 'rs232', label: 'RS-232', connector: 'euroblock', signals: ['rs232'], direction: 'bidirectional', gender: 'male' }]),
  CS3('rs485', 'RS-485 serial', 'SM-RS485', 'Isolated RS-485 serial port, terminal block', [{ id: 'rs485', label: 'RS-485', connector: 'euroblock', signals: ['rs485'], direction: 'bidirectional', gender: 'male' }]),
  CS3('midi', 'MIDI', 'SM-MIDI', 'Opto-isolated MIDI in and out on a pigtail with two 5-pin DIN female jacks', [
    { id: 'midiin', label: 'MIDI In', connector: 'din5', signals: ['midi'], direction: 'input', gender: 'female' },
    { id: 'midiout', label: 'MIDI Out', connector: 'din5', signals: ['midi'], direction: 'output', gender: 'female' },
  ], 'MIDI notes, program changes, SysEx and MIDI Timecode. Comes with an 18" DIN pigtail.'),
  CS3('sbus5', 'Station Bus · 5-wire', 'SM-SBUS-5W', 'Powers and connects 5-wire CueStation button stations', [{ id: 'sbus', label: 'Station Bus (5-wire)', connector: 'euroblock', signals: ['rs485'], direction: 'bidirectional', gender: 'male' }]),
  CS3('sbus2', 'Station Bus · 2-wire', 'SM-SBUS-2W', 'Powers up to 10 2-wire CueStation button stations up to 1,000 ft, any polarity or topology', [{ id: 'sbus', label: 'Station Bus (2-wire)', connector: 'euroblock', signals: ['gpio'], direction: 'bidirectional', gender: 'male' }]),
)
