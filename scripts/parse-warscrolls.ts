// scripts/parse-warscrolls.ts
//
// Parsea una página warscrolls.html de Wahapedia y produce snippets
// `defineHero({...})` listos para pegar en src/data.ts. Filtra heroes
// Legend automáticamente.
//
// Uso:
//   npm install --save-dev cheerio
//   npm run parse-warscrolls -- --url https://wahapedia.ru/aos4/factions/<faction>/warscrolls.html
//   npm run parse-warscrolls -- --file path/to/warscrolls.html
//   npm run parse-warscrolls -- --file path/to/warscrolls.html > generated.txt
//
// Notas:
// - Solo emite warscrolls con keyword HERO y SIN keyword Legend.
// - Si una ability tiene timing tipo "Once Per Turn (Army), Your Hero Phase",
//   se preserva en el campo `header` y se infiere phaseColor por texto.
// - Texts inline en <b>...</b> se preservan como **bold** markdown.
// - Si algún campo no se puede parsear, se loguea warning a stderr.

import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import path from 'node:path'
import { load, type CheerioAPI, type Cheerio } from 'cheerio'
import type { AnyNode, Element } from 'domhandler'

type AbilityPhaseColor =
  | 'red'
  | 'purple'
  | 'blue'
  | 'green'
  | 'amber'
  | 'orange'
  | 'gray'
  | 'navy'

interface Weapon {
  name: string
  rng?: string
  atk: string | number
  hit: string
  wnd: string
  rnd: string | number
  dmg: string | number
  abilities?: string[]
}

interface HeroAbility {
  header: string
  phaseColor: AbilityPhaseColor
  abilityName: string
  declare?: string
  effect?: string
}

interface ParsedHero {
  id: string
  name: string
  points?: number
  move?: string
  health?: number
  control?: number
  save?: string
  unitSize?: number
  baseSize?: string
  rangeWeapons?: Weapon[]
  meleeWeapons?: Weapon[]
  abilities?: HeroAbility[]
  regimentOptions?: string[]
  keywords?: string[]
}

// ---------- utilities ----------

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function parseNumberOrString(v: string): number | string {
  const trimmed = v.trim()
  if (/^-?\d+$/.test(trimmed)) return parseInt(trimmed, 10)
  return trimmed
}

function inferPhaseColor(header: string): AbilityPhaseColor {
  const t = header.toLowerCase()
  if (/end of (?:any |your )?turn/.test(t)) return 'purple'
  if (/start of (?:any |your )?turn/.test(t)) return 'gray'
  if (/hero phase/.test(t)) return 'amber'
  if (/movement phase/.test(t)) return 'gray'
  if (/shooting phase/.test(t)) return 'blue'
  if (/charge phase/.test(t)) return 'orange'
  if (/combat phase/.test(t)) return 'red'
  if (/deployment/.test(t)) return 'green'
  if (/reaction/.test(t)) return 'navy'
  if (/passive/.test(t)) return 'navy'
  return 'navy'
}

// Separa el cuerpo de una ability en nombre + declare/effect. El nombre es el
// texto anterior a la primera etiqueta (Declare:/Effect:/Costs:/Keywords Used:);
// si no hay etiqueta, se parte por el primer ":". Muchas abilities traen el título
// como "<b>NOMBRE</b>" sin ":" seguido directo de "<b>Declare:</b>" o "<b>Effect:</b>",
// por lo que partir por el primer ":" dejaría "NOMBRE Declare/Effect" pegado.
function splitAbility(text: string): {
  abilityName: string
  declare?: string
  effect?: string
} {
  const labels = [/\bDeclare:/i, /\bEffect:/i, /\bCosts:/i, /\bKeywords Used:/i]
  let idx = -1
  for (const re of labels) {
    const m = text.match(re)
    if (m) {
      const i = text.indexOf(m[0])
      if (idx === -1 || i < idx) idx = i
    }
  }
  let name: string
  let rest: string
  if (idx !== -1) {
    name = text.slice(0, idx)
    rest = text.slice(idx)
  } else {
    const c = text.indexOf(':')
    if (c !== -1) {
      name = text.slice(0, c)
      rest = text.slice(c + 1)
    } else {
      name = text
      rest = ''
    }
  }
  // Limpiar markdown bold (**…**) y ":" final del nombre.
  name = name.replace(/\*\*/g, '').replace(/:\s*$/, '').trim()

  const declareMatch = rest.match(/\bDeclare:\s*/i)
  const effectMatch = rest.match(/\bEffect:\s*/i)
  let declare: string | undefined
  let effect: string | undefined
  if (declareMatch && effectMatch) {
    const dIdx = rest.indexOf(declareMatch[0])
    const eIdx = rest.indexOf(effectMatch[0])
    declare = rest.slice(dIdx + declareMatch[0].length, eIdx).trim()
    effect = rest.slice(eIdx + effectMatch[0].length).trim()
  } else if (effectMatch) {
    effect = rest.slice(rest.indexOf(effectMatch[0]) + effectMatch[0].length).trim()
  } else if (declareMatch) {
    declare = rest.slice(rest.indexOf(declareMatch[0]) + declareMatch[0].length).trim()
  } else if (rest.trim()) {
    effect = rest.trim()
  }

  return { abilityName: toTitleCase(name), ...(declare ? { declare } : {}), ...(effect ? { effect } : {}) }
}

// Walk DOM and emit text with **bold** markers for inline <b>. Section labels
// (Declare: / Effect: / etc.) are kept inline so we can split later.
function walkText($node: Cheerio<AnyNode>, $: CheerioAPI): string {
  let out = ''
  $node.contents().each((_, child) => {
    if (child.type === 'text') {
      out += child.data
    } else if (child.type === 'tag') {
      const el = child as Element
      const name = el.name
      const text = $(el).text()
      if (name === 'br') {
        out += ' '
      } else if (name === 'b') {
        const isLabel = /^\s*(Declare|Effect|Keywords Used|Costs)\s*:/i.test(text)
        const isAllCapsName = /^[A-Z][A-Z0-9 (),’'’\-]+:?$/.test(text.trim())
        if (isLabel) {
          // Preserve label as-is for later split
          out += text
        } else if (isAllCapsName) {
          // Likely the ability name (first b in body) — preserve plain
          out += text
        } else {
          // Inline bold: e.g., <b>STORMCAST ETERNALS</b>
          out += `**${walkText($(el), $)}**`
        }
      } else {
        out += walkText($(el), $)
      }
    }
  })
  return out
}

// ---------- parsing ----------

function parseDatasheetName($ds: Cheerio<AnyNode>): string {
  const $header = $ds.find('.wsHeaderIn').first().clone()
  // Remove the picSearch link inside .wsAddName so we keep only the visible name
  $header.find('a').remove()
  // .wsAddName is the variant (e.g., "on Disc of Tzeentch")
  const main = $header
    .clone()
    .children('.wsAddName')
    .remove()
    .end()
    .text()
    .trim()
    .replace(/\s+/g, ' ')
  const addName = $header.find('.wsAddName').first().text().trim().replace(/\s+/g, ' ')
  return addName ? `${main} ${addName}`.trim() : main
}

function parseStats($ds: Cheerio<AnyNode>): {
  move?: string
  health?: number
  save?: string
  control?: number
} {
  const move = $ds.find('.wsMove').first().text().trim() || undefined
  const wounds = $ds.find('.wsWounds').first().text().trim()
  const save = $ds.find('.wsSave').first().text().trim() || undefined
  const control = $ds.find('.wsBravery').first().text().trim()
  return {
    move,
    health: wounds ? parseInt(wounds, 10) : undefined,
    save,
    control: control ? parseInt(control, 10) : undefined,
  }
}

function parseWeapons(
  $ds: Cheerio<AnyNode>,
  $: CheerioAPI,
  kind: 'ranged' | 'melee',
): Weapon[] {
  const headerClass =
    kind === 'ranged' ? 'wsHeaderCellName_RangedWeapons' : 'wsHeaderCellName_MeleeWeapons'
  // Find the tbody that contains the header for this weapon kind
  const $allTbodies = $ds.find('tbody')
  let $headerTbody: Cheerio<AnyNode> | null = null
  $allTbodies.each((_, tb) => {
    if ($(tb).find(`.${headerClass}`).length > 0) {
      $headerTbody = $(tb)
      return false
    }
  })
  if (!$headerTbody) return []

  const weapons: Weapon[] = []
  let $tbody = ($headerTbody as Cheerio<AnyNode>).next('tbody')
  while ($tbody.length && $tbody.hasClass('bkg')) {
    const $shortRow = $tbody.find('tr.wsDataRow_short').first()
    const $longRow = $tbody.find('tr.wsDataRow').not('.wsDataRow_short').first()
    if ($shortRow.length && $longRow.length) {
      const shortText = $shortRow.find('td').first().text().trim()
      const abilitiesMatch = shortText.match(/\[(.+?)\]/)
      const abilities = abilitiesMatch
        ? abilitiesMatch[1].split(',').map((s) => s.trim())
        : undefined
      const name = shortText.replace(/\s*\[.*?\]\s*$/, '').trim()

      const cells = $longRow
        .find('td.wsCell')
        .toArray()
        .map((c) => $(c).text().trim())

      // Tomamos las celdas DESDE EL FINAL porque algunas filas traen una celda de
      // layout vacía al inicio y otras no (Wahapedia es inconsistente entre filas).
      // Contar desde el final es robusto: ningún stat real va vacío (Rnd usa "-").
      //   ranged: [Rng, Atk, Hit, Wnd, Rnd, Dmg]   melee: [Atk, Hit, Wnd, Rnd, Dmg]
      // Algunas armas especiales (p. ej. artillería con "See below") fusionan las
      // últimas columnas; ahí quedan vacías y las normalizamos a "-".
      const stat = (v: string | undefined): string => (v && v.trim() ? v.trim() : '-')
      const numStat = (v: string | undefined): number | string =>
        v && v.trim() ? parseNumberOrString(v) : '-'
      if (kind === 'ranged') {
        const [rng, atk, hit, wnd, rnd, dmg] = cells.slice(-6)
        weapons.push({
          name,
          rng: stat(rng),
          atk: numStat(atk),
          hit: stat(hit),
          wnd: stat(wnd),
          rnd: numStat(rnd),
          dmg: numStat(dmg),
          ...(abilities ? { abilities } : {}),
        })
      } else {
        const [atk, hit, wnd, rnd, dmg] = cells.slice(-5)
        weapons.push({
          name,
          atk: numStat(atk),
          hit: stat(hit),
          wnd: stat(wnd),
          rnd: numStat(rnd),
          dmg: numStat(dmg),
          ...(abilities ? { abilities } : {}),
        })
      }
    }
    $tbody = $tbody.next('tbody')
  }
  return weapons
}

function parseAbilities($ds: Cheerio<AnyNode>, $: CheerioAPI): HeroAbility[] {
  const abilities: HeroAbility[] = []

  // Each ability section has the banner <table> with .abHeader and a sibling <div class="abBody">.
  $ds.find('.abHeader').each((_, hdr) => {
    const $hdr = $(hdr)
    // The banner text (excluding the img logo)
    const header = $hdr
      .clone()
      .children('img')
      .remove()
      .end()
      .text()
      .trim()
      .replace(/\s+/g, ' ')

    // Find the abBody that follows. Walk up to BreakInsideAvoid container and find .abBody.
    const $container = $hdr.closest('.BreakInsideAvoid')
    const $body = $container.find('.abBody').first()
    if (!$body.length) return

    // Strip fluff
    const $bodyClone = $body.clone()
    $bodyClone.find('.ShowFluff').remove()
    $bodyClone.find('.abKeywords').remove()

    const text = walkText($bodyClone, $).replace(/\s+/g, ' ').trim()
    if (!text) return

    // El nombre es el texto previo a la primera etiqueta (Declare:/Effect:/…), no
    // el previo al primer ":" (eso pegaba "Effect"/"Declare" al nombre).
    const { abilityName, declare, effect } = splitAbility(text)
    if (!abilityName) return

    abilities.push({
      header,
      phaseColor: inferPhaseColor(header),
      abilityName,
      ...(declare ? { declare } : {}),
      ...(effect ? { effect } : {}),
    })
  })

  return abilities
}

function toTitleCase(s: string): string {
  const smallWords = new Set([
    'a',
    'an',
    'the',
    'and',
    'but',
    'or',
    'for',
    'nor',
    'on',
    'at',
    'to',
    'from',
    'by',
    'of',
    'in',
    'with',
  ])
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => {
      if (i > 0 && smallWords.has(w)) return w
      // Hyphenated words: capitalize each part
      return w
        .split('-')
        .map((p) => (p.length > 0 ? p[0]!.toUpperCase() + p.slice(1) : p))
        .join('-')
    })
    .join(' ')
}

function parseBattleProfile($ds: Cheerio<AnyNode>, $: CheerioAPI): {
  points?: number
  unitSize?: number
  baseSize?: string
  regimentOptions?: string[]
} {
  const $profile = $ds.find('.PitchedBattleProfile').first()
  if (!$profile.length) return {}

  const text = $profile.text().replace(/\s+/g, ' ')

  // Unit Size (default models per unit)
  const unitSizeMatch = text.match(/Unit Size\s*:\s*(\d+)/)
  const unitSize = unitSizeMatch ? parseInt(unitSizeMatch[1]!, 10) : undefined

  // Points
  const pointsMatch = text.match(/Points\s*:\s*(\d+)/)
  const points = pointsMatch ? parseInt(pointsMatch[1]!, 10) : undefined

  // Base size
  const baseMatch = text.match(/Base size\s*:\s*([^A-Z]+?)(?:Can be reinforced|Regiment Options|$)/)
  const baseSize = baseMatch ? baseMatch[1]!.trim() : undefined

  // Regiment Options — easier to grab from the dedicated div
  const $regDiv = $profile.find('div').filter((_, d) => /Regiment Options/i.test($(d).text())).first()
  let regimentOptions: string[] | undefined
  if ($regDiv.length) {
    const regText = $regDiv.text().replace(/^.*Regiment Options:\s*/i, '').trim()
    regimentOptions = regText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  }

  return { points, unitSize, baseSize, regimentOptions }
}

function parseKeywords($ds: Cheerio<AnyNode>): string[] {
  const line1 = $ds.find('.wsKeywordLine1').first().text().trim()
  const line2 = $ds.find('.wsKeywordLine2').first().text().trim()
  const all = `${line1}, ${line2}`
  return all
    .split(',')
    .map((k) => k.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .map(toKeywordCase)
}

function toKeywordCase(k: string): string {
  // Convert "WIZARD (2)" → "Wizard (2)", "WARD (5+)" → "Ward (5+)",
  // "STORMCAST ETERNALS" → "Stormcast Eternals"
  return k
    .toLowerCase()
    .split(' ')
    .map((w) => {
      if (/^\(.*\)$/.test(w)) return w // keep parens as-is
      return w.length > 0 ? w[0]!.toUpperCase() + w.slice(1) : w
    })
    .join(' ')
}

// ---------- main ----------

function isNotLegend(keywords: string[]): boolean {
  const joined = keywords.join('|').toLowerCase()
  if (/legend/.test(joined)) return false
  return true
}

function parseHtml(html: string): ParsedHero[] {
  const $ = load(html)
  const heroes: ParsedHero[] = []

  $('.datasheet').each((_, ds) => {
    const $ds = $(ds)
    const name = parseDatasheetName($ds)
    const keywords = parseKeywords($ds)

    if (!isNotLegend(keywords)) return

    const stats = parseStats($ds)
    const rangeWeapons = parseWeapons($ds, $, 'ranged')
    const meleeWeapons = parseWeapons($ds, $, 'melee')
    const abilities = parseAbilities($ds, $)
    const profile = parseBattleProfile($ds, $)

    heroes.push({
      id: slugify(name),
      name,
      points: profile.points,
      ...stats,
      ...(profile.unitSize !== undefined ? { unitSize: profile.unitSize } : {}),
      baseSize: profile.baseSize,
      ...(rangeWeapons.length ? { rangeWeapons } : {}),
      ...(meleeWeapons.length ? { meleeWeapons } : {}),
      ...(abilities.length ? { abilities } : {}),
      ...(profile.regimentOptions?.length ? { regimentOptions: profile.regimentOptions } : {}),
      keywords,
    })
  })

  return heroes
}

// ---------- output formatting ----------

function fmtString(s: string): string {
  // Prefer double quotes if string contains a single quote, otherwise single quotes.
  if (s.includes("'") && !s.includes('"')) return `"${s}"`
  return `'${s.replace(/'/g, "\\'")}'`
}

function fmtValue(v: unknown): string {
  if (v === null || v === undefined) return 'undefined'
  if (typeof v === 'string') return fmtString(v)
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return `[${v.map(fmtValue).join(', ')}]`
  if (typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>).map(
      ([k, val]) => `${k}: ${fmtValue(val)}`,
    )
    return `{ ${entries.join(', ')} }`
  }
  return String(v)
}

function formatHero(h: ParsedHero, indent = '          '): string {
  const lines: string[] = [`${indent}defineHero({`]
  const pad = `${indent}  `

  lines.push(`${pad}id: ${fmtString(h.id)},`)
  lines.push(`${pad}name: ${fmtString(h.name)},`)
  if (h.points !== undefined) lines.push(`${pad}points: ${h.points},`)
  if (h.move) lines.push(`${pad}move: ${fmtString(h.move)},`)
  if (h.health !== undefined) lines.push(`${pad}health: ${h.health},`)
  if (h.control !== undefined) lines.push(`${pad}control: ${h.control},`)
  if (h.save) lines.push(`${pad}save: ${fmtString(h.save)},`)
  if (h.unitSize !== undefined) lines.push(`${pad}unitSize: ${h.unitSize},`)
  if (h.baseSize) lines.push(`${pad}baseSize: ${fmtString(h.baseSize)},`)
  if (h.rangeWeapons?.length) {
    lines.push(`${pad}rangeWeapons: [`)
    for (const w of h.rangeWeapons) lines.push(`${pad}  ${fmtValue(w)},`)
    lines.push(`${pad}],`)
  }
  if (h.meleeWeapons?.length) {
    lines.push(`${pad}meleeWeapons: [`)
    for (const w of h.meleeWeapons) lines.push(`${pad}  ${fmtValue(w)},`)
    lines.push(`${pad}],`)
  }
  if (h.abilities?.length) {
    lines.push(`${pad}abilities: [`)
    for (const a of h.abilities) lines.push(`${pad}  ${fmtValue(a)},`)
    lines.push(`${pad}],`)
  }
  if (h.regimentOptions?.length) {
    lines.push(`${pad}regimentOptions: ${fmtValue(h.regimentOptions)},`)
  }
  if (h.keywords?.length) {
    lines.push(`${pad}keywords: ${fmtValue(h.keywords)},`)
  }
  lines.push(`${indent}}),`)
  return lines.join('\n')
}

// ---------- JSON faction file update ----------

async function updateFactionJson(
  heroes: ParsedHero[],
  factionId: string,
  factionsDir: string,
): Promise<{ count: number; filePath: string }> {
  const filePath = path.join(factionsDir, `${factionId}.json`)
  let faction: Record<string, unknown> = {}
  try {
    const raw = await readFile(filePath, 'utf-8')
    faction = JSON.parse(raw)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
    // File doesn't exist — create minimal stub
    faction = { id: factionId, name: factionId, armiesOfRenown: [] }
  }

  // Preservar datos curados a mano que el scraper no produce: art (imágenes),
  // canBeReinforced, legends y points como fallback. Se asocian por id; si hay ids
  // repetidos (variantes con mismo slug) se consumen en orden con una cola FIFO.
  const prevById = new Map<string, Record<string, unknown>[]>()
  for (const h of (faction.heroes as Record<string, unknown>[]) ?? []) {
    const id = h.id as string
    if (!prevById.has(id)) prevById.set(id, [])
    prevById.get(id)!.push(h)
  }
  let carried = 0
  const merged: Record<string, unknown>[] = heroes.map((h) => {
    const prev = prevById.get(h.id)?.shift()
    if (!prev) return h as unknown as Record<string, unknown>
    const out: Record<string, unknown> = { ...h }
    if (prev.art !== undefined) out.art = prev.art
    if (prev.canBeReinforced !== undefined) out.canBeReinforced = prev.canBeReinforced
    if (prev.legends !== undefined) out.legends = prev.legends
    if (out.points === undefined && prev.points !== undefined) out.points = prev.points
    if (prev.art !== undefined) carried++
    return out
  })

  // No destructivo: conservar heroes existentes que el parser NO re-encontró (p. ej.
  // unidades Legend/legacy que Wahapedia ya no lista en la página de warscrolls).
  const leftovers: Record<string, unknown>[] = []
  for (const queue of prevById.values()) leftovers.push(...queue)
  if (leftovers.length) {
    merged.push(...leftovers)
    console.error(
      `  (conservados ${leftovers.length} units no re-encontrados: ${leftovers
        .map((h) => h.name)
        .join(', ')})`,
    )
  }

  faction.heroes = merged
  await writeFile(filePath, JSON.stringify(faction, null, 2) + '\n', 'utf-8')
  console.error(`  (preservado art en ${carried}/${merged.length} units)`)
  return { count: merged.length, filePath }
}

// ---------- entry ----------

async function loadHtml(values: Record<string, unknown>): Promise<{ html: string; source: string }> {
  if (values.file) {
    const html = await readFile(values.file as string, 'utf-8')
    return { html, source: values.file as string }
  }
  if (values.url) {
    const res = await fetch(values.url as string, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${values.url}`)
    return { html: await res.text(), source: values.url as string }
  }
  throw new Error('Pasá --file <path> o --url <url>')
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      file: { type: 'string' },
      url: { type: 'string' },
      faction: { type: 'string' },
      factionsDir: { type: 'string' },
    },
    strict: false,
  })

  const { html, source } = await loadHtml(values as Record<string, unknown>)
  const heroes = parseHtml(html)
  if (heroes.length === 0) {
    console.error('No se encontraron units (todos eran Legend o página vacía).')
    return
  }

  // Summary always goes to stderr
  console.error(`// Source: ${source}`)
  console.error(`// Total units: ${heroes.length}`)
  for (const h of heroes) console.error(`//   - ${h.name} (${h.points ?? '?'} pts)`)

  if (values.faction) {
    const factionsDir = (values.factionsDir as string) ?? 'src/factions'
    const result = await updateFactionJson(heroes, values.faction as string, factionsDir)
    console.error(
      `\n✓ Escritos ${result.count} units en ${result.filePath}`,
    )
  } else {
    // Default: print formatted defineHero calls to stdout
    console.log(heroes.map((h) => formatHero(h)).join('\n'))
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
