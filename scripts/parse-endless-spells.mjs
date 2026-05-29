// scripts/parse-endless-spells.mjs
//
// Parsea scripts/endless-spells.html (página de Wahapedia de Endless Spells /
// Manifestation Lores universales de AoS 4e) y emite src/manifestations.json:
// un array de lores, cada una con sus manifestaciones completas (stats, armas,
// abilities, keywords) más el hechizo de invocación (Summon …) con su valor de
// casteo.
//
// Uso: node scripts/parse-endless-spells.mjs
//
// Reusa la lógica de scripts/parse-warscrolls.ts adaptada a datasheets que no son
// HERO. El hechizo de invocación vive FUERA del .datasheet (en su propio bloque
// .BreakInsideAvoid con .abSpellPointsN) y se asocia por nombre ("SUMMON <NAME>").

import { readFile, writeFile } from 'node:fs/promises'
import { load } from 'cheerio'

const html = await readFile(new URL('./endless-spells.html', import.meta.url), 'utf-8')
const $ = load(html)

// Agrupamiento curado: qué manifestaciones trae cada lore y su coste en puntos.
// (Los nombres deben coincidir con el header del warscroll en Wahapedia.)
const LORES = [
  { name: 'Aetherwrought Machineries', points: 0, members: ['Aethervoid Pendulum', 'Chronomantic Cogs', 'Quicksilver Swords'] },
  { name: 'Forbidden Power', points: 20, members: ['Horrorghast', 'Lauchon the Soulseeker', 'Soulscream Bridge', 'Shards of Valagharr'] },
  { name: 'Krondspine Incarnate', points: 0, members: ['Krondspine Incarnate of Ghur'] },
  { name: 'Morbid Conjuration', points: 20, members: ['Malevolent Maelstrom', 'Purple Sun of Shyish', 'Soulsnare Shackles', 'Suffocating Gravetide'] },
  { name: 'Primal Energy', points: 10, members: ['The Burning Head', 'Emerald Lifeswarm', "Ravenak's Gnashing Jaws"] },
  { name: 'Twilit Sorceries', points: 0, members: ['Geminids of Uhl-Gysh', 'Prismatic Palisade', 'Umbral Spellportal'] },
]

// ---------- helpers (adaptados de parse-warscrolls.ts) ----------

function inferPhaseColor(header) {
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

function walkText($node) {
  let out = ''
  $node.contents().each((_, child) => {
    if (child.type === 'text') {
      out += child.data
    } else if (child.type === 'tag') {
      const el = child
      const name = el.name
      const text = $(el).text()
      if (name === 'br') {
        out += ' '
      } else if (name === 'b') {
        const isLabel = /^\s*(Declare|Effect|Keywords Used|Costs)\s*:/i.test(text)
        const isAllCapsName = /^[A-Z][A-Z0-9 (),’'’\-]+:?$/.test(text.trim())
        if (isLabel) out += text
        else if (isAllCapsName) out += text
        else out += `**${walkText($(el))}**`
      } else {
        out += walkText($(el))
      }
    }
  })
  return out
}

function toTitleCase(s) {
  const small = new Set(['a','an','the','and','but','or','for','nor','on','at','to','from','by','of','in','with'])
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => {
      if (i > 0 && small.has(w)) return w
      return w.split('-').map((p) => (p.length ? p[0].toUpperCase() + p.slice(1) : p)).join('-')
    })
    .join(' ')
}

function toKeywordCase(k) {
  return k
    .toLowerCase()
    .split(' ')
    .map((w) => (/^\(.*\)$/.test(w) ? w : w.length ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
}

function parseNumberOrString(v) {
  const t = v.trim()
  if (/^-?\d+$/.test(t)) return parseInt(t, 10)
  return t
}

// Separa el cuerpo de una ability en nombre + declare/effect. El nombre es el
// texto anterior a la primera etiqueta (Declare:/Effect:/Costs:/Keywords Used:);
// si no hay etiqueta, se parte por el primer ":". Algunas abilities traen el
// título como "<b>NOMBRE</b>" sin ":" seguido directo de "<b>Declare:</b>".
function splitAbility(text) {
  const labels = [/\bDeclare:/i, /\bEffect:/i, /\bCosts:/i, /\bKeywords Used:/i]
  let idx = -1
  for (const re of labels) {
    const m = text.match(re)
    if (m) {
      const i = text.indexOf(m[0])
      if (idx === -1 || i < idx) idx = i
    }
  }
  let name, rest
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
  name = name.replace(/:\s*$/, '').trim()
  return { abilityName: toTitleCase(name), ...splitDeclareEffect(rest) }
}

function splitDeclareEffect(rest) {
  const declareMatch = rest.match(/\bDeclare:\s*/i)
  const effectMatch = rest.match(/\bEffect:\s*/i)
  let declare, effect
  if (declareMatch && effectMatch) {
    const dIdx = rest.indexOf(declareMatch[0])
    const eIdx = rest.indexOf(effectMatch[0])
    declare = rest.slice(dIdx + declareMatch[0].length, eIdx).trim()
    effect = rest.slice(eIdx + effectMatch[0].length).trim()
  } else if (effectMatch) {
    effect = rest.slice(rest.indexOf(effectMatch[0]) + effectMatch[0].length).trim()
  } else if (declareMatch) {
    declare = rest.slice(rest.indexOf(declareMatch[0]) + declareMatch[0].length).trim()
  } else {
    effect = rest.trim()
  }
  return { declare, effect }
}

// ---------- datasheet (warscroll) parsing ----------

function parseStats($ds) {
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

function parseWeapons($ds, kind) {
  const headerClass =
    kind === 'ranged' ? 'wsHeaderCellName_RangedWeapons' : 'wsHeaderCellName_MeleeWeapons'
  let $headerTbody = null
  $ds.find('tbody').each((_, tb) => {
    if ($(tb).find(`.${headerClass}`).length > 0) {
      $headerTbody = $(tb)
      return false
    }
  })
  if (!$headerTbody) return []

  const weapons = []
  let $tbody = $headerTbody.next('tbody')
  while ($tbody.length && $tbody.hasClass('bkg')) {
    const $shortRow = $tbody.find('tr.wsDataRow_short').first()
    const $longRow = $tbody.find('tr.wsDataRow').not('.wsDataRow_short').first()
    if ($shortRow.length && $longRow.length) {
      const shortText = $shortRow.find('td').first().text().trim()
      const abilitiesMatch = shortText.match(/\[(.+?)\]/)
      const abilities = abilitiesMatch ? abilitiesMatch[1].split(',').map((s) => s.trim()) : undefined
      const name = shortText.replace(/\s*\[.*?\]\s*$/, '').trim()
      // Stats: tomamos las celdas desde el final (Atk Hit Wnd Rnd Dmg, con Rng
      // delante en ranged) porque estas tablas NO traen la celda vacía inicial
      // que sí tienen los warscrolls de unidades.
      const cells = $longRow.find('td.wsCell').toArray().map((c) => $(c).text().trim())
      if (kind === 'ranged') {
        const [rng, atk, hit, wnd, rnd, dmg] = cells.slice(-6)
        weapons.push({
          name,
          rng,
          atk: parseNumberOrString(atk ?? ''),
          hit: hit ?? '',
          wnd: wnd ?? '',
          rnd: parseNumberOrString(rnd ?? ''),
          dmg: parseNumberOrString(dmg ?? ''),
          ...(abilities ? { abilities } : {}),
        })
      } else {
        const [atk, hit, wnd, rnd, dmg] = cells.slice(-5)
        weapons.push({
          name,
          atk: parseNumberOrString(atk ?? ''),
          hit: hit ?? '',
          wnd: wnd ?? '',
          rnd: parseNumberOrString(rnd ?? ''),
          dmg: parseNumberOrString(dmg ?? ''),
          ...(abilities ? { abilities } : {}),
        })
      }
    }
    $tbody = $tbody.next('tbody')
  }
  return weapons
}

function parseAbilities($ds) {
  const abilities = []
  $ds.find('.abHeader').each((_, hdr) => {
    const $hdr = $(hdr)
    const header = $hdr.clone().children('img').remove().end().text().trim().replace(/\s+/g, ' ')
    // El bloque KEYWORDS reusa .abHeader; no es una ability.
    if (/^keywords$/i.test(header)) return
    const $container = $hdr.closest('.BreakInsideAvoid')
    const $body = $container.find('.abBody').first()
    if (!$body.length) return
    const $clone = $body.clone()
    $clone.find('.ShowFluff').remove()
    $clone.find('.abKeywords').remove()
    const text = walkText($clone).replace(/\s+/g, ' ').trim()
    if (!text) return
    const { abilityName, declare, effect } = splitAbility(text)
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

function parseKeywords($ds) {
  const line1 = $ds.find('.wsKeywordLine1').first().text().trim()
  const line2 = $ds.find('.wsKeywordLine2').first().text().trim()
  return `${line1}, ${line2}`
    .split(',')
    .map((k) => k.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .map(toKeywordCase)
}

// ---------- summon spells (fuera del datasheet) ----------

// Devuelve un map: nombre de manifestación (lowercase) -> FactionAbility de invocación.
function parseSummonSpells() {
  const byName = {}
  $('.abHeader').each((_, hdr) => {
    const $hdr = $(hdr)
    const header = $hdr.clone().children('img').remove().end().text().trim().replace(/\s+/g, ' ')
    // El recuadro KEYWORDS reusa .abHeader y vive dentro del mismo contenedor que
    // el hechizo; saltarlo evita pisar los datos con basura.
    if (/^keywords$/i.test(header)) return
    const $container = $hdr.closest('.BreakInsideAvoid')
    const spText = $container.find('.abSpellPointsN').first().text().trim()
    if (!spText) return
    const $body = $container.find('.abBody').first()
    if (!$body.length) return

    // Fluff (cursiva) y cuerpo de reglas, por separado.
    const $clone = $body.clone()
    const flavorRaw = $clone
      .find('.ShowFluff')
      .toArray()
      .map((f) => $(f).text())
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    const flavor = /[a-z]/i.test(flavorRaw) ? flavorRaw.replace(/^[:\s]+/, '').trim() : undefined
    $clone.find('.ShowFluff').remove()
    $clone.find('.abKeywords').remove()
    const ruleText = walkText($clone).replace(/\s+/g, ' ').trim()
    const { abilityName: title, declare, effect } = splitAbility(ruleText)
    if (!/^summon /i.test(title)) return // descartar Mystic Shield, etc.

    const keywords = $container
      .find('.abKeywords .abKeywordsBodyText .kwb')
      .toArray()
      .map((k) => $(k).text().replace(/,/g, '').trim())
      .filter(Boolean)
      .map(toTitleCase)

    // Nombre de la manifestación = título sin "Summon ".
    const manifName = title.replace(/^summon /i, '').trim()
    byName[key(manifName)] = {
      name: title,
      header,
      phaseColor: inferPhaseColor(header),
      ...(flavor ? { flavor } : {}),
      ...(declare ? { declare } : {}),
      ...(effect ? { effect } : {}),
      spellPoints: parseInt(spText, 10),
      ...(keywords.length ? { keywords } : {}),
    }
  })
  return byName
}

// ---------- ensamblado ----------

// Clave de match tolerante: minúsculas, apóstrofes normalizados y "the " inicial
// descartado (la spell es "Summon Burning Head" pero el warscroll "The Burning Head").
function key(s) {
  return s.toLowerCase().replace(/[’']/g, '').replace(/^the /, '').replace(/\s+/g, ' ').trim()
}

const summons = parseSummonSpells()

const datasheets = {}
$('.datasheet').each((_, ds) => {
  const $ds = $(ds)
  const name = $ds.find('.wsHeaderIn').first().clone().children('a').remove().end().text().trim().replace(/\s+/g, ' ')
  const stats = parseStats($ds)
  const rangeWeapons = parseWeapons($ds, 'ranged')
  const meleeWeapons = parseWeapons($ds, 'melee')
  const abilities = parseAbilities($ds)
  const keywords = parseKeywords($ds)
  datasheets[key(name)] = {
    name,
    ...stats,
    ...(rangeWeapons.length ? { rangeWeapons } : {}),
    ...(meleeWeapons.length ? { meleeWeapons } : {}),
    ...(abilities.length ? { abilities } : {}),
    keywords,
  }
})

const warnings = []
const lores = LORES.map((lore) => ({
  name: lore.name,
  points: lore.points,
  manifestations: lore.members.map((member) => {
    const ds = datasheets[key(member)]
    const summon = summons[key(member)]
    if (!ds) warnings.push(`Sin datasheet para: ${member}`)
    if (!summon) warnings.push(`Sin summon spell para: ${member}`)
    return {
      name: member,
      ...(ds ?? {}),
      name: member, // garantizar el nombre curado
      ...(summon ? { summon } : {}),
    }
  }),
}))

await writeFile(
  new URL('../src/manifestations.json', import.meta.url),
  JSON.stringify(lores, null, 2) + '\n',
  'utf-8',
)

console.error(`✓ ${lores.length} lores, ${lores.reduce((s, l) => s + l.manifestations.length, 0)} manifestaciones`)
console.error(`  datasheets parseados: ${Object.keys(datasheets).length}, summons: ${Object.keys(summons).length}`)
for (const w of warnings) console.error(`  ⚠ ${w}`)
