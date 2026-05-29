// scripts/fix-dot-weapons.mjs
//
// Corrige los perfiles de armas de Disciples of Tzeentch en src/factions/dot.json.
// Los datos tenían un desfase de una columna: el daño quedó en "rnd", "dmg"
// quedó vacío y se perdió el valor de "atk" (Ataques). Reescribe atk/hit/wnd/
// rnd/dmg (+rng en ranged) con los valores reales de Wahapedia (AoS 4e).
//
// Fuente: scripts/dot-weapons.json (parseado de scripts/dot-wahapedia.html
//         por scripts/parse-dot-weapons.mjs).
//
// Uso:
//   node scripts/fix-dot-weapons.mjs --dry   (muestra cambios, no escribe)
//   node scripts/fix-dot-weapons.mjs         (aplica y guarda)

import { readFile, writeFile } from 'node:fs/promises'

const DRY = process.argv.includes('--dry')
const dotUrl = new URL('../src/factions/dot.json', import.meta.url)
const d = JSON.parse(await readFile(dotUrl, 'utf-8'))
const wp = JSON.parse(await readFile(new URL('./dot-weapons.json', import.meta.url), 'utf-8'))

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[’'".\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

// Pure integers -> number (to match the existing file style); keep "3+", "D3",
// "2D6", "-", '12"' etc. as strings.
const coerce = (v) => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v)

// Index Wahapedia weapons by unit and (within unit) by weapon name.
const wpByUnit = new Map() // normUnit -> Map(normWeapon -> {type, w})
for (const [un, o] of Object.entries(wp)) {
  const m = new Map()
  for (const w of o.melee) m.set(norm(w.name), { type: 'melee', w })
  for (const w of o.ranged) m.set(norm(w.name), { type: 'ranged', w })
  wpByUnit.set(norm(un), m)
}
// Global fallback index: only entries whose stats are unambiguous across units.
const wpGlobal = new Map() // normWeapon -> {type, w} | 'AMBIGUOUS'
for (const o of Object.values(wp)) {
  for (const [type, list] of [
    ['melee', o.melee],
    ['ranged', o.ranged],
  ]) {
    for (const w of list) {
      const k = norm(w.name)
      const sig = JSON.stringify([w.atk, w.hit, w.wnd, w.rnd, w.dmg, w.rng])
      const prev = wpGlobal.get(k)
      if (!prev) wpGlobal.set(k, { type, w, sig })
      else if (prev !== 'AMBIGUOUS' && prev.sig !== sig) wpGlobal.set(k, 'AMBIGUOUS')
    }
  }
}

const groups = Object.keys(d).filter((k) => Array.isArray(d[k]))
const changes = []
const unresolved = []

function applyTo(unit, weaponKey) {
  const list = unit[weaponKey]
  if (!Array.isArray(list)) return
  const unitIdx = wpByUnit.get(norm(unit.name))
  for (const w of list) {
    let src = unitIdx?.get(norm(w.name))
    if (!src) {
      const g = wpGlobal.get(norm(w.name))
      if (g && g !== 'AMBIGUOUS') src = g
    }
    if (!src) {
      unresolved.push(`${unit.name} :: ${w.name}`)
      continue
    }
    const next = {
      atk: coerce(src.w.atk),
      hit: src.w.hit,
      wnd: src.w.wnd,
      rnd: coerce(src.w.rnd),
      dmg: coerce(src.w.dmg),
    }
    if (weaponKey === 'rangeWeapons') next.rng = src.w.rng
    const before = ['atk', 'hit', 'wnd', 'rnd', 'dmg', ...(next.rng !== undefined ? ['rng'] : [])]
      .map((k) => `${k}:${JSON.stringify(w[k])}`)
      .join(' ')
    let touched = false
    for (const k of Object.keys(next)) {
      if (w[k] !== next[k]) {
        w[k] = next[k]
        touched = true
      }
    }
    if (touched) {
      const after = Object.entries(next)
        .map(([k, v]) => `${k}:${JSON.stringify(v)}`)
        .join(' ')
      changes.push(`${unit.name} :: ${w.name}\n    old  ${before}\n    new  ${after}`)
    }
  }
}

for (const g of groups)
  for (const unit of d[g]) {
    applyTo(unit, 'meleeWeapons')
    applyTo(unit, 'rangeWeapons')
  }

console.log(`Changes: ${changes.length}`)
console.log(changes.join('\n'))
if (unresolved.length) {
  console.log(`\nUNRESOLVED (${unresolved.length}):`)
  console.log(unresolved.join('\n'))
}

if (!DRY) {
  await writeFile(dotUrl, JSON.stringify(d, null, 2) + '\n', 'utf-8')
  console.log('\nWrote src/factions/dot.json')
} else {
  console.log('\n(dry run — nothing written)')
}
