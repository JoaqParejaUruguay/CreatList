// scripts/fix-kragnos.mjs
//
// Corrige los datos de "Kragnos the End of Empires":
// - Lo REMUEVE de bonesplitterz, gg, om, sob (en Wahapedia sus keywords de
//   facción son IRONJAWZ y KRULEBOYZ — no pertenece a esas 4).
// - En ironjawz y kruleboyz lo deja pero con legends=false (no es Legends).
//
// Uso: node scripts/fix-kragnos.mjs

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = process.cwd()
const KRAGNOS = (id) => /^kragnos-the-end-of-empires$/i.test(id)

const REMOVE_FROM = ['bonesplitterz', 'gg', 'om', 'sob']
const KEEP_FIX = ['ironjawz', 'kruleboyz']

async function load(faction) {
  const p = path.join(ROOT, 'src', 'factions', `${faction}.json`)
  const j = JSON.parse(await readFile(p, 'utf-8'))
  return { p, j }
}

async function save(p, j) {
  await writeFile(p, JSON.stringify(j, null, 2) + '\n', 'utf-8')
}

for (const f of REMOVE_FROM) {
  const { p, j } = await load(f)
  const before = (j.heroes ?? []).length
  j.heroes = (j.heroes ?? []).filter((u) => !KRAGNOS(u.id))
  const removed = before - j.heroes.length
  await save(p, j)
  console.log(`${f}: removed ${removed} Kragnos entr${removed === 1 ? 'y' : 'ies'} (${before} -> ${j.heroes.length})`)
}

for (const f of KEEP_FIX) {
  const { p, j } = await load(f)
  let fixed = 0
  for (const u of j.heroes ?? []) {
    if (KRAGNOS(u.id) && u.legends) { u.legends = false; fixed++ }
  }
  await save(p, j)
  console.log(`${f}: set legends=false on ${fixed} Kragnos entr${fixed === 1 ? 'y' : 'ies'}`)
}

console.log('done')
