// Datos de Warhammer 40k 10ª edición (powered by Wahapedia).
//
// Cada facción vive en src/wh40k/factions/<slug>.json (generado por
// scripts/build-wh40k-app-data.ts) y se carga bajo demanda: Vite la separa en su
// propio chunk, así quien juega solo Sigmar no descarga nada de 40k.

import { useEffect, useState } from 'react'

export interface Wh40kModel {
  name: string
  M: string
  T: string
  Sv: string
  invSv: string
  W: string
  Ld: string
  OC: string
}

export interface Wh40kWeapon {
  name: string
  type: string
  range: string
  A: string
  skill: string
  S: string
  AP: string
  D: string
  keywords: string
}

export interface Wh40kAbility {
  name: string
  type: string
  text: string
}

export interface Wh40kUnit {
  id: string
  name: string
  role: string
  keywords: string[]
  factionKeywords: string[]
  points: { label: string; cost: number }[]
  models: Wh40kModel[]
  weapons: Wh40kWeapon[]
  abilities: Wh40kAbility[]
  composition: string[]
  loadout: string
  leads: string[]
}

export interface Wh40kRule {
  name: string
  text: string
}

export interface Wh40kEnhancement {
  name: string
  cost: number
  text: string
}

export interface Wh40kStratagem {
  name: string
  cp: string
  type: string
  phase: string
  text: string
}

export interface Wh40kDetachment {
  name: string
  // 11ª edición: puntos de destacamento (DP). En datos de 10ª no viene.
  dp?: number
  forceDisposition?: string[]
  rules: Wh40kRule[]
  enhancements: Wh40kEnhancement[]
  stratagems: Wh40kStratagem[]
}

export interface Wh40kFaction {
  id: string
  slug: string
  name: string
  edition?: number
  source: string
  abilities: Wh40kRule[]
  detachments: Wh40kDetachment[]
  units: Wh40kUnit[]
}

export interface Wh40kFactionSummary {
  id: string
  slug: string
  name: string
  units: number
}

// El índice lo genera `npm run build-wh40k-data`. Si todavía no se corrió, no hay
// facciones (la app sigue andando, solo no ofrece 40k).
const indexFile = import.meta.glob<Wh40kFactionSummary[]>('./index.json', {
  eager: true,
  import: 'default',
})
export const WH40K_FACTIONS: Wh40kFactionSummary[] = indexFile['./index.json'] ?? []

export interface Wh40kAlliance {
  id: string
  name: string
  factions: Wh40kFactionSummary[]
}

// Bandos de 40k (equivalente a las Grand Alliances de Sigmar), por id de Wahapedia.
const ALLIANCE_IDS: { id: string; name: string; factionIds: string[] }[] = [
  { id: 'imperium', name: 'Fuerzas del Imperio', factionIds: ['SM', 'GK', 'AC', 'AS', 'AdM', 'AM', 'QI', 'AoI'] },
  { id: 'chaos', name: 'Fuerzas del Caos', factionIds: ['CSM', 'DG', 'TS', 'WE', 'EC', 'CD', 'QT'] },
  { id: 'xenos', name: 'Xenos', factionIds: ['AE', 'DRU', 'NEC', 'ORK', 'TAU', 'TYR', 'GC', 'LoV'] },
]

export const WH40K_ALLIANCES: Wh40kAlliance[] = (() => {
  const byId = new Map(WH40K_FACTIONS.map((f) => [f.id, f]))
  const known = new Set(ALLIANCE_IDS.flatMap((a) => a.factionIds))
  const alliances = ALLIANCE_IDS.map((a) => ({
    id: a.id,
    name: a.name,
    factions: a.factionIds.map((id) => byId.get(id)).filter((f): f is Wh40kFactionSummary => !!f),
  }))
  // Facciones nuevas de Wahapedia que todavía no están clasificadas.
  const others = WH40K_FACTIONS.filter((f) => !known.has(f.id))
  if (others.length) alliances.push({ id: 'others', name: 'Otras', factions: others })
  return alliances.filter((a) => a.factions.length > 0)
})()

// Tamaños de partida de 10ª edición.
export const WH40K_BATTLE_SIZES = [
  { points: 1000, name: 'Incursion' },
  { points: 2000, name: 'Strike Force' },
  { points: 3000, name: 'Onslaught' },
]

export function battleSizeName(points: number): string {
  return WH40K_BATTLE_SIZES.find((b) => b.points === points)?.name ?? `${points} pts`
}

const loaders = import.meta.glob<{ default: Wh40kFaction }>('./factions/*.json')
const cache = new Map<string, Wh40kFaction>()

export async function loadWh40kFaction(slug: string): Promise<Wh40kFaction | null> {
  const hit = cache.get(slug)
  if (hit) return hit
  const load = loaders[`./factions/${slug}.json`]
  if (!load) return null
  const faction = (await load()).default
  cache.set(slug, faction)
  return faction
}

// undefined = cargando; null = no existe.
export function useWh40kFaction(slug: string | undefined): Wh40kFaction | null | undefined {
  const [state, setState] = useState<{ slug?: string; faction: Wh40kFaction | null | undefined }>({
    slug,
    faction: slug ? cache.get(slug) : null,
  })
  useEffect(() => {
    if (!slug) return
    let alive = true
    loadWh40kFaction(slug).then((f) => alive && setState({ slug, faction: f }))
    return () => {
      alive = false
    }
  }, [slug])
  return state.slug === slug ? state.faction : slug ? cache.get(slug) : null
}

// --- Reglas de construcción de listas (10ª edición) -------------------------

export const isEpicHero = (u: Wh40kUnit) => u.keywords.includes('Epic Hero')
export const isCharacter = (u: Wh40kUnit) => u.keywords.includes('Character')

// Regla de tres: hasta 3 de cada ficha; 6 si es Battleline o Dedicated Transport;
// Epic Hero, solo 1.
export function maxCopies(u: Wh40kUnit): number {
  if (isEpicHero(u)) return 1
  if (u.keywords.includes('Battleline') || u.keywords.includes('Dedicated Transport')) return 6
  return 3
}

// Pueden llevar potenciador los personajes que no son Epic Hero.
export const canTakeEnhancement = (u: Wh40kUnit) => isCharacter(u) && !isEpicHero(u)

export const MAX_ENHANCEMENTS = 3

// 11ª edición: una lista suma destacamentos hasta 3 DP en total.
export const MAX_DP = 3

// Sin DP (datos de 10ª) un destacamento cuenta como los 3: se elige uno solo.
export const detachmentDp = (d: Wh40kDetachment) => d.dp ?? MAX_DP

export function totalDp(faction: Wh40kFaction, names: string[]): number {
  return names.reduce((n, name) => {
    const d = faction.detachments.find((x) => x.name === name)
    return n + (d ? detachmentDp(d) : 0)
  }, 0)
}

// Destacamentos de una lista. Las listas creadas antes de los DP guardaban uno solo
// en `detachment`.
export function listDetachments(list: { detachments?: string[]; detachment?: string }): string[] {
  return list.detachments ?? (list.detachment ? [list.detachment] : [])
}

// Orden de las secciones de la lista.
const ROLE_ORDER = ['Epic Hero', 'Characters', 'Battleline', 'Dedicated Transports', 'Other', 'Fortifications', 'Allied Units']

export function roleGroup(u: Wh40kUnit): string {
  if (isEpicHero(u)) return 'Epic Hero'
  return u.role || 'Other'
}

export function sortRoles(roles: string[]): string[] {
  const rank = (r: string) => {
    const i = ROLE_ORDER.indexOf(r)
    return i === -1 ? ROLE_ORDER.indexOf('Other') : i
  }
  return [...roles].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

// Id de Wahapedia (SM, NEC, …) a partir del slug; sirve para el color de la facción.
export function wh40kFactionId(slug: string | undefined): string {
  return WH40K_FACTIONS.find((f) => f.slug === slug)?.id ?? ''
}
