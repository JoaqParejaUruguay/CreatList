// scripts/parse-dot-weapons.mjs
// Extrae los perfiles de armas (melee y ranged) de cada warscroll desde la
// página de Wahapedia descargada, para corregir el desfase de columnas en
// src/factions/dot.json (el daño quedó en "rnd" y faltaba "atk").
//
// Uso: node scripts/parse-dot-weapons.mjs   (imprime JSON por unidad)

import { readFile } from 'node:fs/promises'

const html = await readFile(new URL('./dot-wahapedia.html', import.meta.url), 'utf-8')

function decode(s) {
  return s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&rsquo;|&#8217;/g, '’')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

// Tokenize the page into ordered markers we care about.
const markers = []
const reUnit = /<div class="wsHeaderIn">([\s\S]*?)<a /g
const reType = /<span class="wsDataCell_long">(MELEE WEAPONS|RANGED WEAPONS)<\/span>/g
const reRow = /<tr class="wsDataRow dsColorFrDoT">([\s\S]*?)<\/tr>/g

let m
while ((m = reUnit.exec(html))) markers.push({ pos: m.index, kind: 'unit', val: decode(m[1]) })
while ((m = reType.exec(html))) markers.push({ pos: m.index, kind: 'type', val: m[1] })
while ((m = reRow.exec(html))) markers.push({ pos: m.index, kind: 'row', val: m[1] })
markers.sort((a, b) => a.pos - b.pos)

function parseRow(rowHtml, type) {
  // Weapon name lives in a wsDataCell_long cell (may carry ability spans after a
  // <br>). The first long cell is an empty border cell; take the first non-empty,
  // and cut at the <br> so trailing ability keywords (Companion, Crit, …) drop off.
  const longCells = [...rowHtml.matchAll(/<td class="wsDataCell_long[^"]*"[^>]*>([\s\S]*?)<\/td>/g)]
    .map((c) => c[1])
    .filter((raw) => decode(raw))
  const nameRaw = (longCells[0] ?? '').split(/<br\s*\/?>/i)[0]
  const name = decode(nameRaw) || '?'

  // Weapon abilities: the kwbu keyword spans inside wsWeaponAbility.
  const abilities = [...rowHtml.matchAll(/<span class="tt kwbu">([\s\S]*?)<\/span>/g)]
    .map((a) => decode(a[1]))
    .filter(Boolean)

  // Stat cells: tds with class wsCell. Some rows carry a spurious leading empty
  // layout cell, so take the LAST N (no real AoS stat is ever empty: Rnd uses "-").
  const cells = [...rowHtml.matchAll(/<td class="[^"]*wsCell[^"]*"[^>]*>([\s\S]*?)<\/td>/g)].map(
    (c) => decode(c[1])
  )
  if (type === 'RANGED WEAPONS') {
    const [rng, atk, hit, wnd, rnd, dmg] = cells.slice(-6)
    return { name, abilities, rng, atk, hit, wnd, rnd, dmg }
  }
  const [atk, hit, wnd, rnd, dmg] = cells.slice(-5)
  return { name, abilities, atk, hit, wnd, rnd, dmg }
}

const units = {}
let curUnit = null
let curType = null
for (const mk of markers) {
  if (mk.kind === 'unit') {
    curUnit = mk.val
    curType = null
    units[curUnit] ??= { melee: [], ranged: [] }
  } else if (mk.kind === 'type') {
    curType = mk.val
  } else if (mk.kind === 'row' && curUnit && curType) {
    const w = parseRow(mk.val, curType)
    if (curType === 'MELEE WEAPONS') units[curUnit].melee.push(w)
    else units[curUnit].ranged.push(w)
  }
}

console.log(JSON.stringify(units, null, 2))
