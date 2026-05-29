// scripts/scrape-reinforced.mjs
//
// Scrapea el campo "Can be reinforced: Yes/No" de cada warscroll en Wahapedia
// (página combinada de warscrolls por facción) y lo escribe como `canBeReinforced`
// en cada unidad de src/factions/<id>.json. Reporta las discrepancias contra la
// heurística vieja (!Hero && unitSize > 1).
//
// Uso: node scripts/scrape-reinforced.mjs [--write]
//   sin --write: solo reporta, no toca los JSON (dry-run).

import { readFile, writeFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { load } from 'cheerio'

const ROOT = process.cwd()
const FACTIONS_DIR = path.join(ROOT, 'src', 'factions')
const WRITE = process.argv.includes('--write')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'

function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function normName(s) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function fetchWarscrolls(slug) {
  const url = `https://wahapedia.ru/aos4/factions/${slug}/warscrolls.html`
  const r = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`)
  return r.text()
}

// name(normalizado) -> true(Yes)/false(No). Solo unidades con el campo presente.
function parseReinforced(html) {
  const $ = load(html)
  const map = new Map()
  $('.datasheet').each((_, ds) => {
    const $ds = $(ds)
    const $h = $ds.find('.wsHeaderIn').first().clone()
    $h.find('a').remove()
    const name = $h.text().trim().replace(/\s+/g, ' ')
    if (!name) return
    const prof = $ds.find('.PitchedBattleProfile').first().text()
    const m = prof.match(/Can be reinforced\s*:?\s*(Yes|No)/i)
    if (m) map.set(normName(name), /yes/i.test(m[1]))
  })
  return map
}

const heuristic = (u) => !(u.keywords ?? []).includes('Hero') && (u.unitSize ?? 1) > 1

async function main() {
  const files = (await readdir(FACTIONS_DIR)).filter((f) => f.endsWith('.json'))
  let totalUnits = 0
  let matched = 0
  let unmatched = 0
  let withField = 0
  const discrepancies = []
  const fetchFails = []
  const riskyUnmatched = [] // multi-modelo no-Hero sin match: la heurística podría errar

  for (const file of files) {
    const p = path.join(FACTIONS_DIR, file)
    const j = JSON.parse(await readFile(p, 'utf-8'))
    const slug = slugify(j.name)
    let map
    try {
      map = parseReinforced(await fetchWarscrolls(slug))
    } catch (e) {
      fetchFails.push(`${j.id} (${slug}): ${e.message}`)
      continue
    }
    let factionMatched = 0
    for (const u of j.heroes ?? []) {
      totalUnits++
      const val = map.get(normName(u.name))
      if (val === undefined) {
        unmatched++
        if (!(u.keywords ?? []).includes('Hero') && (u.unitSize ?? 1) > 1) {
          riskyUnmatched.push(`${j.id.padEnd(12)} ${u.name} (size ${u.unitSize})`)
        }
        continue
      }
      matched++
      factionMatched++
      withField++
      const old = heuristic(u)
      if (old !== val) {
        discrepancies.push(
          `${j.id.padEnd(12)} ${u.name.padEnd(38)} heurística=${old ? 'SÍ' : 'NO'} -> wahapedia=${val ? 'SÍ' : 'NO'}`,
        )
      }
      if (WRITE) u.canBeReinforced = val
    }
    process.stderr.write(`[${j.id}] ${slug}: ${map.size} en wahapedia, ${factionMatched}/${(j.heroes ?? []).length} matcheadas\n`)
    if (WRITE) await writeFile(p, JSON.stringify(j, null, 2) + '\n', 'utf-8')
    await delay(500)
  }

  console.log('\n================ DISCREPANCIAS (heurística != wahapedia) ================')
  if (discrepancies.length === 0) console.log('  (ninguna)')
  else discrepancies.forEach((d) => console.log('  ' + d))
  console.log('\n================ RESUMEN ================')
  console.log(`Unidades totales: ${totalUnits}`)
  console.log(`Matcheadas con campo: ${matched} | sin match en wahapedia: ${unmatched}`)
  console.log(`Discrepancias: ${discrepancies.length}`)
  console.log(`\n=== UNMATCHED multi-modelo no-Hero (heurística sin confirmar, ${riskyUnmatched.length}) ===`)
  if (riskyUnmatched.length === 0) console.log('  (ninguna — todos los multi-modelo matchearon)')
  else riskyUnmatched.forEach((r) => console.log('  ' + r))
  if (fetchFails.length) {
    console.log('\nFETCH FAILS:')
    fetchFails.forEach((f) => console.log('  ' + f))
  }
  console.log(WRITE ? '\n(--write: JSON actualizados)' : '\n(dry-run: usá --write para aplicar)')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
