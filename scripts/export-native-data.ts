// Exports RackFlow's built-in data (catalog, signals, connectors, cables,
// categories) as JSON for the native macOS app (RackFlowMac).
// Usage: npx tsx scripts/export-native-data.ts <RackFlowMac>/Sources/RackFlowMacKit/Data
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUILT_IN_PRODUCTS, CABLE_CATALOG, CATEGORIES, CONNECTORS, DOMAINS, SIGNALS } from '../src/core/index'

const out = process.argv[2]
if (!out) { console.error('usage: export-native-data.ts <dir>'); process.exit(1) }
mkdirSync(out, { recursive: true })
const write = (name: string, v: unknown) => { writeFileSync(join(out, name), JSON.stringify(v)); console.log(name) }
write('reference.json', { domains: DOMAINS, signals: SIGNALS, connectors: CONNECTORS, categories: CATEGORIES })
write('catalog.json', BUILT_IN_PRODUCTS)
write('cables.json', CABLE_CATALOG)
