// scripts/build-wh40k-app-data.ts
//
// Convierte los JSON completos de data/wh40k/ (salida de fetch-wahapedia.ts) en la
// versión liviana que usa la app: src/wh40k/factions/<slug>.json + src/wh40k/index.json.
// Saca el HTML de los textos y descarta campos que la app no muestra.
//
// Uso:
//   for f in $(facciones); do npm run fetch-wahapedia -- --faction=$f; done
//   npm run build-wh40k-data
//
// Se omiten las "facciones" sin destacamentos (Titanicus, Unaligned Forces, …):
// no se puede armar una lista de 10ª solo con ellas.

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const IN_DIR = path.join(ROOT, 'data', 'wh40k')
const OUT_DIR = path.join(ROOT, 'src', 'wh40k')

type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
  '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”', '&mdash;': '—', '&ndash;': '–',
}

// HTML de Wahapedia -> texto plano. <br>, </p>, </li> pasan a saltos de línea; "■" marca ítems.
function text(html: string | undefined): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '■ ')
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;|&#\d+;/gi, (e) => ENTITIES[e] ?? (e.startsWith('&#') ? String.fromCharCode(Number(e.slice(2, -1))) : e))
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function slimUnit(u: Any) {
  const keywords: string[] = u.keywords.filter((k: Any) => !k.is_faction_keyword).map((k: Any) => k.keyword)
  return {
    id: u.id,
    name: u.name,
    role: u.role || 'Other',
    keywords,
    factionKeywords: u.keywords.filter((k: Any) => k.is_faction_keyword).map((k: Any) => k.keyword),
    points: u.points.map((p: Any) => ({ label: p.description, cost: p.cost })),
    models: u.models.map((m: Any) => ({
      name: m.name, M: m.M, T: m.T, Sv: m.Sv, invSv: m.inv_sv === '-' ? '' : m.inv_sv,
      W: m.W, Ld: m.Ld, OC: m.OC,
    })),
    weapons: u.wargear.map((w: Any) => ({
      name: w.name, type: w.type, range: w.range, A: w.A, skill: w.BS_WS, S: w.S, AP: w.AP, D: w.D,
      keywords: text(w.description),
    })),
    abilities: u.abilities
      .filter((a: Any) => a.name)
      .map((a: Any) => ({
        name: a.parameter ? `${a.name} ${a.parameter}` : a.name,
        type: a.type,
        // Las habilidades Core/Faction traen la regla completa; basta con el nombre.
        text: a.type === 'Core' || a.type === 'Faction' ? '' : text(a.description),
      })),
    composition: u.unit_composition.map(text).filter(Boolean),
    loadout: text(u.loadout),
    leads: u.can_lead ?? [],
  }
}

function slimFaction(d: Any, slug: string) {
  return {
    id: d.faction.id,
    slug,
    name: d.faction.name,
    edition: d.edition ?? 10,
    source: `powered by Wahapedia · ${d.edition ?? 10}ª edición (actualizado ${d.wahapedia_last_update})`,
    abilities: d.faction_abilities.map((a: Any) => ({ name: a.name, text: text(a.description) })),
    // En 11ª solo entran los destacamentos con DP (los de modos como Boarding Actions
    // no tienen y no se usan en listas normales). En 10ª no existen los DP: entran todos.
    detachments: d.detachments
      .filter((det: Any) => (d.edition ?? 10) < 11 || typeof det.dp === 'number')
      .map((det: Any) => ({
      name: det.name,
      dp: typeof det.dp === 'number' ? det.dp : undefined,
      forceDisposition: String(det.force_disposition ?? '').split(/[,;]/).map((x) => x.trim()).filter(Boolean),
      rules: det.rules.map((r: Any) => ({ name: r.name, text: text(r.description) })),
      enhancements: det.enhancements.map((e: Any) => ({ name: e.name, cost: e.cost, text: text(e.description) })),
      stratagems: det.stratagems.map((s: Any) => ({
        name: s.name, cp: s.cp_cost, type: s.type, phase: s.phase, text: text(s.description),
      })),
    })),
    units: d.units.map(slimUnit).sort((a: Any, b: Any) => a.name.localeCompare(b.name)),
  }
}

const files = (await readdir(IN_DIR)).filter((f) => f.endsWith('.json') && !f.includes('_with_supplements'))
await rm(path.join(OUT_DIR, 'factions'), { recursive: true, force: true })
await mkdir(path.join(OUT_DIR, 'factions'), { recursive: true })

const index: { id: string; slug: string; name: string; units: number }[] = []
for (const file of files) {
  const data = JSON.parse(await readFile(path.join(IN_DIR, file), 'utf8'))
  if (!data.detachments?.length || !data.units?.length) {
    console.log(`  omitida ${data.faction.name} (sin destacamentos o unidades)`)
    continue
  }
  const slug = data.faction.link.replace(/\/$/, '').split('/').pop()
  const slim = slimFaction(data, slug)
  await writeFile(path.join(OUT_DIR, 'factions', `${slug}.json`), JSON.stringify(slim))
  index.push({ id: slim.id, slug, name: slim.name, units: slim.units.length })
}
index.sort((a, b) => a.name.localeCompare(b.name))
await writeFile(path.join(OUT_DIR, 'index.json'), JSON.stringify(index, null, 2) + '\n')
console.log(`${index.length} facciones escritas en src/wh40k/`)
