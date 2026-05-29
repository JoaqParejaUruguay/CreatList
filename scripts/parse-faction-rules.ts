// scripts/parse-faction-rules.ts
//
// Parsea la página de una facción de Wahapedia (https://wahapedia.ru/aos4/factions/<slug>/)
// y rellena en src/factions/<id>.json los campos:
//   battleTraits, heroicTraits, artefactsOfPower,
//   spellLore, prayerLore, manifestationLore, armiesOfRenown[]
//
// Uso:
//   npx tsx scripts/parse-faction-rules.ts --slug stormcast-eternals --faction sce
//   npx tsx scripts/parse-faction-rules.ts --file local.html --faction sce
//
// Preserva el resto de campos del JSON (id, name, art, heroes, etc.).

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

interface FactionAbility {
  name: string
  header: string
  phaseColor: AbilityPhaseColor
  flavor?: string
  declare?: string
  effect?: string
  keywords?: string[]
  points?: number
  spellPoints?: number
}

interface LoreCategory {
  name: string
  points?: number
  items: FactionAbility[]
}

interface ArmyOfRenown {
  name: string
  battleTraits: FactionAbility[]
  heroicTraits: LoreCategory[]
  artefactsOfPower: LoreCategory[]
  spellLore: LoreCategory[]
  prayerLore: LoreCategory[]
  manifestationLore: LoreCategory[]
}

interface FactionRulesPayload {
  battleTraits: FactionAbility[]
  heroicTraits: LoreCategory[]
  artefactsOfPower: LoreCategory[]
  spellLore: LoreCategory[]
  prayerLore: LoreCategory[]
  manifestationLore: LoreCategory[]
  armiesOfRenown: ArmyOfRenown[]
}

// ---------- utilities ----------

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

function toTitleCase(s: string): string {
  const smallWords = new Set([
    'a','an','the','and','but','or','for','nor','on','at','to','from','by','of','in','with',
  ])
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => {
      if (i > 0 && smallWords.has(w)) return w
      return w
        .split('-')
        .map((p) => (p.length > 0 ? p[0]!.toUpperCase() + p.slice(1) : p))
        .join('-')
    })
    .join(' ')
}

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
        if (isLabel || isAllCapsName) {
          out += text
        } else {
          out += `**${walkText($(el), $)}**`
        }
      } else {
        out += walkText($(el), $)
      }
    }
  })
  return out
}

// ---------- ability extraction ----------

// Parse a single ability card (.BreakInsideAvoid containing an .abHeader + .abBody)
function parseAbilityCard($card: Cheerio<AnyNode>, $: CheerioAPI): FactionAbility | null {
  const $hdr = $card.find('.abHeader').first()
  if (!$hdr.length) return null
  const header = $hdr
    .clone()
    .children('img')
    .remove()
    .end()
    .text()
    .trim()
    .replace(/\s+/g, ' ')

  const $body = $card.find('.abBody').first()
  if (!$body.length) return null

  // Spell points (casting value) — sometimes lives just outside the abHeader cell
  const $spellPts = $card.find('.abSpellPointsN').first()
  const spellPoints = $spellPts.length ? parseInt($spellPts.text().trim(), 10) : undefined

  // Strip fluff before extracting text
  const $bodyClone = $body.clone()
  const flavorEl = $bodyClone.find('.ShowFluff').first()
  const flavor = flavorEl.length ? flavorEl.text().trim().replace(/\s+/g, ' ').replace(/^:\s*/, '') : undefined
  $bodyClone.find('.ShowFluff').remove()

  // Keywords block
  const kwEl = $bodyClone.find('.abKeywords').first()
  const keywords = kwEl.length
    ? kwEl
        .find('.abKeywordsBodyText')
        .text()
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    : undefined
  $bodyClone.find('.abKeywords').remove()

  const text = walkText($bodyClone, $).replace(/\s+/g, ' ').trim()
  const nameEnd = text.indexOf(':')
  if (nameEnd === -1) return null
  const name = toTitleCase(text.slice(0, nameEnd).trim())
  const rest = text.slice(nameEnd + 1).trim()

  let declare: string | undefined
  let effect: string | undefined

  const dM = rest.match(/\bDeclare:\s*/i)
  const eM = rest.match(/\bEffect:\s*/i)

  if (dM && eM) {
    const dIdx = rest.indexOf(dM[0])
    const eIdx = rest.indexOf(eM[0])
    declare = rest.slice(dIdx + dM[0].length, eIdx).trim()
    effect = rest.slice(eIdx + eM[0].length).trim()
  } else if (eM) {
    effect = rest.slice(rest.indexOf(eM[0]) + eM[0].length).trim()
  } else if (dM) {
    declare = rest.slice(rest.indexOf(dM[0]) + dM[0].length).trim()
  } else {
    effect = rest
  }

  return {
    name,
    header,
    phaseColor: inferPhaseColor(header),
    ...(flavor ? { flavor } : {}),
    ...(declare ? { declare } : {}),
    ...(effect ? { effect } : {}),
    ...(keywords && keywords.length ? { keywords } : {}),
    ...(spellPoints !== undefined ? { spellPoints } : {}),
  }
}

// Each ability card is a .BreakInsideAvoid that contains exactly one abHeader.
// We collect direct ability cards under a section (until next H2/H3 boundary).
function collectAbilities($root: Cheerio<AnyNode>, $: CheerioAPI): FactionAbility[] {
  const out: FactionAbility[] = []
  const seenHeaders = new WeakSet<object>()
  $root.find('.abHeader').each((_, hdr) => {
    const $hdr = $(hdr)
    const $card = $hdr.closest('.BreakInsideAvoid')
    // Avoid double-processing nested BreakInsideAvoid
    const node = $card.get(0) as unknown as object | undefined
    if (!node || seenHeaders.has(node)) return
    seenHeaders.add(node)
    const ab = parseAbilityCard($card, $)
    if (ab) out.push(ab)
  })
  return out
}

// Parse the BATTLE PROFILE table (Name -> Points) into a Map
function parseBattleProfileTable($section: Cheerio<AnyNode>, $: CheerioAPI): Map<string, number> {
  const map = new Map<string, number>()
  $section.find('.PitchedBattleProfile').first().find('tr').each((_, tr) => {
    const $tds = $(tr).find('td')
    if ($tds.length !== 2) return
    const nameCell = $tds.eq(0).text().trim()
    const ptsCell = $tds.eq(1).text().trim()
    if (!nameCell || /^name$/i.test(nameCell)) return
    const pts = parseInt(ptsCell, 10)
    if (Number.isFinite(pts)) map.set(nameCell, pts)
  })
  return map
}

// ---------- section walking ----------

// Given the slice of DOM between two anchor positions (start, end), return a $-rooted Cheerio
// fragment containing those nodes. Simpler implementation: wrap the outer HTML and parse a fragment.
function htmlSliceBetween(html: string, startIdx: number, endIdx: number): string {
  return html.slice(startIdx, endIdx)
}

// Within a fragment, find all H3 boundaries and split into LoreCategory[]
function parseLoreGroups(fragmentHtml: string, profile: Map<string, number>): LoreCategory[] {
  const $ = load(`<root>${fragmentHtml}</root>`)
  const $root = $('root')
  // Exclude AoR-internal section headers (h2_pge + outline_header3) and any node
  // wrapped in Legendary-only content (clFl sLegendary).
  const $h3s = $root.find('h3.h2_pge').filter((_, el) => {
    const $el = $(el)
    if ($el.hasClass('outline_header3')) return false
    if ($el.parents('.sLegendary').length > 0) return false
    return true
  })
  if ($h3s.length === 0) {
    // No h3 grouping — flat list of abilities under "Default"
    const items = collectAbilities($root, $)
    if (items.length === 0) return []
    return [{ name: 'Default', items }]
  }

  const cats: LoreCategory[] = []
  $h3s.each((i, h3) => {
    const $h3 = $(h3)
    // The H3's plain-text name
    const name = $h3.clone().children('img').remove().end().text().trim().replace(/\s+/g, ' ')
    if (!name) return

    // Collect siblings between this h3 and the next h3 (or end)
    const $next = $h3s.eq(i + 1)
    const collected: AnyNode[] = []
    let cur: AnyNode | null = $h3.get(0)?.next ?? null
    const nextNode = $next.length ? $next.get(0) : null
    while (cur && cur !== nextNode) {
      collected.push(cur)
      cur = cur.next
    }
    const $frag = $(collected)
    // Wrap in container so .find works
    const $container = $('<div></div>').append($frag.clone())
    const items = collectAbilities($container, $)

    // Try to assign points from BATTLE PROFILE per item by exact name match
    for (const it of items) {
      const pts = profile.get(it.name.toUpperCase()) ?? profile.get(it.name)
      if (pts !== undefined) it.points = pts
    }

    const groupPoints = profile.get(name)
    cats.push({
      name,
      ...(groupPoints !== undefined ? { points: groupPoints } : {}),
      items,
    })
  })
  return cats
}

// Section markers in the main faction page. We detect each by its H2 header text.
const SECTION_NAMES: Record<keyof Omit<FactionRulesPayload, 'armiesOfRenown'>, RegExp> = {
  battleTraits: /^Battle Traits$/i,
  heroicTraits: /^Heroic Traits$/i,
  artefactsOfPower: /^Artefacts of Power$/i,
  spellLore: /^Spell Lore$/i,
  prayerLore: /^Prayer Lore$/i,
  manifestationLore: /^Manifestation Lore$/i,
}

interface SectionMark {
  key: keyof FactionRulesPayload
  start: number
  end: number
  innerHtml: string
}

// Find all H2 boundaries on the page (the main faction has h2.outline_header3;
// each Army of Renown has its own h2 region marked by div.h2_ArmyOfRenown). For
// simplicity, treat the next H2/H3 of any of these kinds as the boundary.
function findSections(html: string): { main: SectionMark[]; aors: { name: string; html: string }[] } {
  // H2 boundaries: <h2 class="outline_header3">Name</h2> OR <div class="h2_ArmyOfRenown">Army of Renown</div>
  // We also need the AoR's name which is in a following <h2>...</h2> or h2 of class h2_AoR or similar.

  // Build an array of all boundary indices with their label
  type Boundary = { idx: number; label: string; aor?: boolean; aorTitle?: string }
  const boundaries: Boundary[] = []

  // Every H2 (any class) acts as a boundary. We only PROCESS those whose label matches
  // a section name; unmatched H2s just terminate the previous section.
  for (const m of html.matchAll(/<h2[^>]*class="[^"]*\boutline_header3?\b[^"]*"[^>]*>([^<]*)<\/h2>/g)) {
    // Use the same regex shape for both outline_header and outline_header3 (the \b3? optional digit).
    const label = m[1]!.replace(/<[^>]+>/g, '').trim()
    boundaries.push({ idx: m.index!, label })
  }
  // Army of Renown markers
  for (const m of html.matchAll(/<div class="h2_ArmyOfRenown"[^>]*>([^<]+)<\/div>/g)) {
    boundaries.push({ idx: m.index!, label: m[1]!.trim(), aor: true })
  }
  boundaries.sort((a, b) => a.idx - b.idx)

  // For each boundary, the inner HTML is from its end up to the next boundary
  for (let i = 0; i < boundaries.length; i++) {
    if (boundaries[i]!.aor) {
      // The AoR title sits in an adjacent <h2 class="h2_AoR"> or the next H2-like header.
      // Grab the text inside the next <h2> tag after this boundary.
      const afterIdx = html.indexOf('<h2', boundaries[i]!.idx)
      if (afterIdx >= 0 && (i + 1 >= boundaries.length || afterIdx < boundaries[i + 1]!.idx)) {
        const closeIdx = html.indexOf('</h2>', afterIdx)
        if (closeIdx > 0) {
          const titleHtml = html.slice(afterIdx, closeIdx)
          // strip tags
          const title = titleHtml.replace(/<[^>]+>/g, '').trim()
          boundaries[i]!.aorTitle = title || boundaries[i]!.label
        }
      }
    }
  }

  const mains: SectionMark[] = []
  const aors: { name: string; html: string }[] = []

  // Walk boundaries; each section/AoR contains sub-h3 sections too. For the main page,
  // each enhancement category is its own H2; for an AoR, the H3s inside its block are
  // the per-category headers ("Battle Traits", "Heroic Traits", etc.).

  for (let i = 0; i < boundaries.length; i++) {
    const b = boundaries[i]!
    const nextIdx = i + 1 < boundaries.length ? boundaries[i + 1]!.idx : html.length
    if (b.aor) {
      const innerHtml = html.slice(b.idx, nextIdx)
      aors.push({ name: b.aorTitle ?? b.label, html: innerHtml })
      continue
    }
    // Main section — match by label against SECTION_NAMES
    for (const [key, re] of Object.entries(SECTION_NAMES) as [keyof typeof SECTION_NAMES, RegExp][]) {
      if (re.test(b.label)) {
        const inner = html.slice(b.idx, nextIdx)
        mains.push({ key, start: b.idx, end: nextIdx, innerHtml: inner })
      }
    }
  }
  return { main: mains, aors }
}

function parseMainSections(html: string): FactionRulesPayload {
  const result: FactionRulesPayload = {
    battleTraits: [],
    heroicTraits: [],
    artefactsOfPower: [],
    spellLore: [],
    prayerLore: [],
    manifestationLore: [],
    armiesOfRenown: [],
  }
  const { main, aors } = findSections(html)

  for (const sec of main) {
    const $ = load(`<root>${sec.innerHtml}</root>`)
    const $root = $('root')
    const profile = parseBattleProfileTable($root, $)
    if (sec.key === 'battleTraits') {
      result.battleTraits = collectAbilities($root, $)
    } else if (
      sec.key === 'heroicTraits' ||
      sec.key === 'artefactsOfPower' ||
      sec.key === 'spellLore' ||
      sec.key === 'prayerLore' ||
      sec.key === 'manifestationLore'
    ) {
      ;(result[sec.key] as LoreCategory[]) = parseLoreGroups(sec.innerHtml, profile)
    }
  }

  // Parse each Army of Renown using the same approach but matching by H3 inside the AoR HTML
  for (const aor of aors) {
    const parsedAor: ArmyOfRenown = {
      name: aor.name,
      battleTraits: [],
      heroicTraits: [],
      artefactsOfPower: [],
      spellLore: [],
      prayerLore: [],
      manifestationLore: [],
    }
    // Inside an AoR block, each category header is an H3 with class outline_header3 (or h2_pge).
    // Iterate H3s and split by their label.
    const aorHtml = aor.html
    // AoR-internal section headers have BOTH h2_pge and outline_header3 classes (in either order)
    const h3Re = /<h3 [^>]*class="[^"]*\boutline_header3\b[^"]*"[^>]*>([^<]+)<\/h3>/g
    type H = { idx: number; label: string }
    const headers: H[] = []
    let m: RegExpExecArray | null
    while ((m = h3Re.exec(aorHtml))) {
      headers.push({ idx: m.index, label: m[1]!.trim() })
    }
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i]!
      const nextIdx = i + 1 < headers.length ? headers[i + 1]!.idx : aorHtml.length
      const slice = aorHtml.slice(h.idx, nextIdx)
      const $ = load(`<root>${slice}</root>`)
      const profile = parseBattleProfileTable($('root'), $)

      const labelLower = h.label.toLowerCase()
      if (labelLower === 'battle traits') {
        parsedAor.battleTraits = collectAbilities($('root'), $)
      } else if (labelLower === 'heroic traits') {
        parsedAor.heroicTraits = parseLoreGroups(slice, profile)
      } else if (labelLower === 'artefacts of power') {
        parsedAor.artefactsOfPower = parseLoreGroups(slice, profile)
      } else if (labelLower === 'spell lore') {
        parsedAor.spellLore = parseLoreGroups(slice, profile)
      } else if (labelLower === 'prayer lore') {
        parsedAor.prayerLore = parseLoreGroups(slice, profile)
      } else if (labelLower === 'manifestation lore') {
        parsedAor.manifestationLore = parseLoreGroups(slice, profile)
      }
    }
    result.armiesOfRenown.push(parsedAor)
  }

  return result
}

// ---------- IO ----------

async function loadHtml(values: Record<string, unknown>): Promise<{ html: string; source: string }> {
  if (values.file) {
    const html = await readFile(values.file as string, 'utf-8')
    return { html, source: values.file as string }
  }
  if (!values.slug) throw new Error('Pasá --slug <wahapedia-slug> o --file <path>')
  const url = `https://wahapedia.ru/aos4/factions/${values.slug as string}/`
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Accept: 'text/html',
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`)
  return { html: await res.text(), source: url }
}

async function updateFactionJson(payload: FactionRulesPayload, factionId: string, factionsDir: string): Promise<string> {
  const filePath = path.join(factionsDir, `${factionId}.json`)
  const raw = await readFile(filePath, 'utf-8')
  const obj = JSON.parse(raw) as Record<string, unknown>
  obj.battleTraits = payload.battleTraits
  obj.heroicTraits = payload.heroicTraits
  obj.artefactsOfPower = payload.artefactsOfPower
  obj.spellLore = payload.spellLore
  obj.prayerLore = payload.prayerLore
  obj.manifestationLore = payload.manifestationLore
  obj.armiesOfRenown = payload.armiesOfRenown
  await writeFile(filePath, JSON.stringify(obj, null, 2) + '\n', 'utf-8')
  return filePath
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      file: { type: 'string' },
      slug: { type: 'string' },
      faction: { type: 'string' },
      factionsDir: { type: 'string' },
    },
    strict: false,
  })

  if (!values.faction) throw new Error('Falta --faction <id>')

  const { html, source } = await loadHtml(values as Record<string, unknown>)
  const payload = parseMainSections(html)

  const factionsDir = (values.factionsDir as string) ?? 'src/factions'
  const filePath = await updateFactionJson(payload, values.faction as string, factionsDir)

  // Summary
  console.error(`// Source: ${source}`)
  console.error(`// Battle traits: ${payload.battleTraits.length}`)
  console.error(`// Heroic traits: ${payload.heroicTraits.map((g) => `${g.name}(${g.items.length})`).join(', ') || '-'}`)
  console.error(`// Artefacts: ${payload.artefactsOfPower.map((g) => `${g.name}(${g.items.length})`).join(', ') || '-'}`)
  console.error(`// Spell lores: ${payload.spellLore.map((g) => `${g.name}(${g.items.length})`).join(', ') || '-'}`)
  console.error(`// Prayer lores: ${payload.prayerLore.map((g) => `${g.name}(${g.items.length})`).join(', ') || '-'}`)
  console.error(`// Manifestation lores: ${payload.manifestationLore.map((g) => `${g.name}(${g.items.length})`).join(', ') || '-'}`)
  console.error(`// Armies of Renown: ${payload.armiesOfRenown.map((a) => `${a.name}[BT=${a.battleTraits.length} HT=${a.heroicTraits.reduce((s, g) => s + g.items.length, 0)} AP=${a.artefactsOfPower.reduce((s, g) => s + g.items.length, 0)}]`).join(', ') || '-'}`)
  console.error(`\n✓ Actualizado ${filePath}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
