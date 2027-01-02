// fetch-wahapedia.ts
//
// Descarga la exportación oficial de datos de Wahapedia (Warhammer 40k, 11ª edición
// por defecto; --edition=10 para la anterior)
// y genera un JSON por facción con: fichas de datos (perfiles, armas, opciones,
// habilidades, keywords, composición, puntos, a quién puede liderar),
// destacamentos (reglas, potenciadores, estratagemas) y reglas de facción.
//
// Uso:
//   npm run fetch-wahapedia                              -> Space Marines sin suplementos
//   npm run fetch-wahapedia -- --faction=necrons         -> otra facción (slug de la URL)
//   npm run fetch-wahapedia -- --include-supplements     -> incluye Blood Angels, etc.
//   npm run fetch-wahapedia -- --refresh                 -> vuelve a descargar los CSV
//   npm run fetch-wahapedia -- --mongo                   -> además lo guarda en MongoDB
//   npm run fetch-wahapedia -- --edition=10              -> datos de 10ª edición
//
// 11ª edición: cada destacamento trae `dp` (puntos de destacamento; una lista suma
// hasta 3 DP) y `force_disposition`.
//
// Formato (según "Export Data Specs.xlsx" de Wahapedia): CSV separados por "|",
// UTF-8, los campos de texto traen HTML. Los CSV se cachean en .cache/wh40k<N>ed/ y el
// resultado queda en data/wh40k/.
// Wahapedia pide mencionarlos al publicar: "powered by Wahapedia".

import 'dotenv/config'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.join(HERE, '..', 'data', 'wh40k')

const FILES = [
  'Last_update', 'Factions', 'Source', 'Datasheets', 'Datasheets_abilities',
  'Datasheets_keywords', 'Datasheets_models', 'Datasheets_options',
  'Datasheets_wargear', 'Datasheets_unit_composition', 'Datasheets_models_cost',
  'Datasheets_stratagems', 'Datasheets_enhancements',
  'Datasheets_detachment_abilities', 'Datasheets_leader', 'Stratagems',
  'Abilities', 'Enhancements', 'Detachment_abilities', 'Detachments',
] as const

type Row = Record<string, string>
type Tables = Record<(typeof FILES)[number], Row[]>

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(`--${name}`)
const option = (name: string, fallback: string) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback

const FACTION_SLUG = option('faction', 'space-marines')
const INCLUDE_SUPPLEMENTS = flag('include-supplements')
const REFRESH = flag('refresh')
const SAVE_TO_MONGO = flag('mongo')
const EDITION = option('edition', '11')
if (!/^\d+$/.test(EDITION)) throw new Error(`--edition inválida: ${EDITION}`)
const BASE_URL = `https://wahapedia.ru/wh40k${EDITION}ed/`
// Caché separada por edición: los CSV de 10ª y 11ª no se mezclan.
const CACHE_DIR = path.join(HERE, '..', '.cache', `wh40k${EDITION}ed`)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Descarga un CSV (o lo lee de la caché). De a una petición, con pausa,
// para no cargar el servidor de Wahapedia.
async function getCsv(name: string): Promise<string> {
  const file = path.join(CACHE_DIR, `${name}.csv`)
  if (!REFRESH && existsSync(file)) return readFile(file, 'utf8')

  const res = await fetch(`${BASE_URL}${name}.csv`, {
    headers: { 'User-Agent': 'battlelists-data-import' },
  })
  if (!res.ok) throw new Error(`${BASE_URL}${name}.csv: HTTP ${res.status}`)
  const text = await res.text()
  await mkdir(CACHE_DIR, { recursive: true })
  await writeFile(file, text)
  console.log(`  descargado ${name}.csv`)
  await sleep(500)
  return text
}

function parseCsv(text: string): Row[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length === 0) return []
  const header = lines[0].split('|').map((h) => h.trim())
  // Las líneas pueden terminar en "|": esa columna vacía final se ignora.
  while (header.length && header[header.length - 1] === '') header.pop()
  return lines.slice(1).map((line) => {
    const cells = line.split('|')
    const row: Row = {}
    header.forEach((h, i) => (row[h] = (cells[i] ?? '').trim()))
    return row
  })
}

function groupBy(rows: Row[], key: string): Map<string, Row[]> {
  const map = new Map<string, Row[]>()
  for (const r of rows) {
    const list = map.get(r[key]) ?? []
    list.push(r)
    map.set(r[key], list)
  }
  return map
}

const byLine = (a: Row, b: Row) =>
  Number(a.line) - Number(b.line) ||
  Number(a.line_in_wargear ?? 0) - Number(b.line_in_wargear ?? 0)

// Quita columnas de enlace (datasheet_id, etc.) que ya quedan implícitas al anidar.
const omit = (row: Row, ...keys: string[]) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)))

const toNumber = (v: string) => (v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v)

async function main() {
  console.log('Leyendo exportación de Wahapedia...')
  const t = {} as Tables
  for (const name of FILES) t[name] = parseCsv(await getCsv(name))

  const faction = t.Factions.find((f) => f.link?.replace(/\/$/, '').endsWith(`/${FACTION_SLUG}`))
  if (!faction) {
    const slugs = t.Factions.map((f) => f.link?.split('/').filter(Boolean).pop()).join(', ')
    throw new Error(`No encontré la facción "${FACTION_SLUG}". Disponibles: ${slugs}`)
  }
  console.log(`Facción: ${faction.name} (id ${faction.id})`)

  const sources = new Map(t.Source.map((s) => [s.id, s]))
  const isSupplement = (sourceId: string) => /supplement/i.test(sources.get(sourceId)?.type ?? '')

  const datasheets = t.Datasheets.filter(
    (d) =>
      d.faction_id === faction.id &&
      d.virtual !== 'true' &&
      (INCLUDE_SUPPLEMENTS || !isSupplement(d.source_id)),
  )

  const abilitiesById = new Map(t.Abilities.map((a) => [a.id, a]))
  const names = new Map(t.Datasheets.map((d) => [d.id, d.name]))
  const by = {
    abilities: groupBy(t.Datasheets_abilities, 'datasheet_id'),
    keywords: groupBy(t.Datasheets_keywords, 'datasheet_id'),
    models: groupBy(t.Datasheets_models, 'datasheet_id'),
    options: groupBy(t.Datasheets_options, 'datasheet_id'),
    wargear: groupBy(t.Datasheets_wargear, 'datasheet_id'),
    composition: groupBy(t.Datasheets_unit_composition, 'datasheet_id'),
    costs: groupBy(t.Datasheets_models_cost, 'datasheet_id'),
    leads: groupBy(t.Datasheets_leader, 'datasheet_id'),
  }

  const units = datasheets.map((d) => ({
    ...omit(d, 'faction_id', 'source_id', 'virtual'),
    id: d.id,
    name: d.name,
    source: sources.get(d.source_id)?.name ?? '',
    models: (by.models.get(d.id) ?? []).sort(byLine).map((m) => omit(m, 'datasheet_id')),
    wargear: (by.wargear.get(d.id) ?? []).sort(byLine).map((w) => omit(w, 'datasheet_id')),
    wargear_options: (by.options.get(d.id) ?? []).sort(byLine).map((o) => o.description),
    abilities: (by.abilities.get(d.id) ?? []).sort(byLine).map((a) => {
      // Si trae ability_id, nombre y descripción están en Abilities.csv.
      const shared = a.ability_id ? abilitiesById.get(a.ability_id) : undefined
      return {
        name: shared?.name || a.name,
        description: shared?.description || a.description,
        type: a.type,
        parameter: a.parameter,
        model: a.model,
      }
    }),
    keywords: (by.keywords.get(d.id) ?? []).map((k) => ({
      keyword: k.keyword,
      model: k.model,
      is_faction_keyword: k.is_faction_keyword === 'true',
    })),
    unit_composition: (by.composition.get(d.id) ?? []).sort(byLine).map((c) => c.description),
    points: (by.costs.get(d.id) ?? []).sort(byLine).map((c) => ({
      description: c.description,
      cost: toNumber(c.cost),
    })),
    can_lead: (by.leads.get(d.id) ?? []).map(
      (l) => names.get(l.attached_datasheet_id) ?? l.attached_datasheet_id,
    ),
  }))

  // Destacamentos con sus reglas, potenciadores y estratagemas.
  // Ojo: la exportación no dice de qué suplemento viene cada destacamento,
  // así que acá entran todos los de la facción.
  const ofFaction = (rows: Row[]) => rows.filter((r) => r.faction_id === faction.id)
  const detAbilities = groupBy(ofFaction(t.Detachment_abilities), 'detachment_id')
  const enhancements = groupBy(ofFaction(t.Enhancements), 'detachment_id')
  const stratagems = groupBy(ofFaction(t.Stratagems), 'detachment_id')
  const clean = (r: Row) => omit(r, 'faction_id', 'detachment', 'detachment_id')

  const detachments = ofFaction(t.Detachments).map((det) => ({
    ...omit(det, 'faction_id'),
    // 11ª: puntos de destacamento (vacío en modos como Boarding Actions y en 10ª).
    ...(det.dp !== undefined && { dp: toNumber(det.dp) }),
    rules: (detAbilities.get(det.id) ?? []).map(clean),
    enhancements: (enhancements.get(det.id) ?? []).map((e) => ({ ...clean(e), cost: toNumber(e.cost) })),
    stratagems: (stratagems.get(det.id) ?? []).map(clean),
  }))

  const meta = {
    faction: { id: faction.id, name: faction.name, link: faction.link },
    edition: Number(EDITION),
    wahapedia_last_update: t.Last_update[0]?.last_update ?? '',
    include_supplements: INCLUDE_SUPPLEMENTS,
    generated_at: new Date().toISOString(),
    credit: 'powered by Wahapedia',
    faction_abilities: ofFaction(t.Abilities).map((a) => omit(a, 'faction_id')),
    detachments,
  }

  const baseName = FACTION_SLUG.replace(/-/g, '_')
  const outFile = path.join(OUT_DIR, `${baseName}${INCLUDE_SUPPLEMENTS ? '_with_supplements' : ''}.json`)
  await mkdir(OUT_DIR, { recursive: true })
  await writeFile(outFile, JSON.stringify({ ...meta, units }, null, 2) + '\n')
  console.log(
    `Guardado ${path.relative(process.cwd(), outFile)}: ${units.length} unidades, ` +
      `${detachments.length} destacamentos, ` +
      `${detachments.reduce((n, d) => n + d.stratagems.length, 0)} estratagemas.`,
  )

  if (SAVE_TO_MONGO) await saveToMongo(meta, units)
}

// Guarda en las colecciones wh40k_factions (facción + destacamentos) y wh40k_units.
// El nombre de la base sale del path de MONGODB_URI (…mongodb.net/<base>?…);
// si la URI no trae base, se usa MONGODB_DB o "wh40k".
async function saveToMongo(meta: { faction: Row }, units: { id: string }[]) {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('Falta MONGODB_URI en .env')
  const { MongoClient } = await import('mongodb')
  const client = new MongoClient(uri)
  try {
    await client.connect()
    const dbName = new URL(uri).pathname.replace(/^\//, '') || process.env.MONGODB_DB || 'wh40k'
    const db = client.db(dbName)

    await db.collection('wh40k_factions').replaceOne({ 'faction.id': meta.faction.id }, meta, { upsert: true })

    const col = db.collection('wh40k_units')
    await col.createIndex({ id: 1 }, { unique: true })
    await col.createIndex({ faction_id: 1 })
    const res = await col.bulkWrite(
      units.map((u) => ({
        replaceOne: {
          filter: { id: u.id },
          replacement: { ...u, faction_id: meta.faction.id },
          upsert: true,
        },
      })),
    )
    console.log(
      `MongoDB (${dbName}): ${units.length} unidades en wh40k_units ` +
        `(nuevas ${res.upsertedCount}, actualizadas ${res.modifiedCount}); ` +
        'facción y destacamentos en wh40k_factions.',
    )
  } finally {
    await client.close()
  }
}

main().catch((err) => {
  console.error('Error:', err instanceof Error ? err.message : err)
  process.exit(1)
})
