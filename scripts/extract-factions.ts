// scripts/extract-factions.ts
//
// Migra src/data.ts del formato monolítico a modular:
//   1. Lee GRAND_ALLIANCES del data.ts actual
//   2. Dumpea cada faction como src/factions/<id>.json
//   3. Sobreescribe src/data.ts con la versión template (sólo tipos +
//      helpers + imports de JSONs + ensamblado de GRAND_ALLIANCES)
//
// Uso (UNA SOLA VEZ):
//   npx tsx scripts/extract-factions.ts

import { GRAND_ALLIANCES } from '../src/data'
import { writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

const SRC_DIR = path.join(process.cwd(), 'src')
const FACTIONS_DIR = path.join(SRC_DIR, 'factions')
const DATA_TS = path.join(SRC_DIR, 'data.ts')

function safeReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) return null
  return value
}

const NEW_DATA_TS = `// src/data.ts
//
// Template: solo tipos, constantes y helpers. Toda la data de factions
// vive en src/factions/<id>.json. GRAND_ALLIANCES se ensambla importando
// esos JSONs y aplicando defineHero() para los defaults.

import cos from './factions/cos.json'
import dok from './factions/dok.json'
import fyreslayers from './factions/fyreslayers.json'
import idk from './factions/idk.json'
import ko from './factions/ko.json'
import lrl from './factions/lrl.json'
import seraphon from './factions/seraphon.json'
import sce from './factions/sce.json'
import sylvaneth from './factions/sylvaneth.json'
import boc from './factions/boc.json'
import bok from './factions/bok.json'
import dot from './factions/dot.json'
import hos from './factions/hos.json'
import mon from './factions/mon.json'
import skaven from './factions/skaven.json'
import std from './factions/std.json'
import fec from './factions/fec.json'
import nh from './factions/nh.json'
import obr from './factions/obr.json'
import sbgl from './factions/sbgl.json'
import bonesplitterz from './factions/bonesplitterz.json'
import gg from './factions/gg.json'
import ironjawz from './factions/ironjawz.json'
import kruleboyz from './factions/kruleboyz.json'
import om from './factions/om.json'
import sob from './factions/sob.json'

// ---------- types ----------

export interface Battlepack {
  id: string
  name: string
  description: string
}

export type AbilityPhaseColor =
  | 'red'
  | 'purple'
  | 'blue'
  | 'green'
  | 'amber'
  | 'orange'
  | 'gray'
  | 'navy'

export type AbilityIcon = 'swords' | 'flag' | 'shield' | 'crown' | 'eye' | 'movement'

export interface FormationAbility {
  header: string
  phaseColor: AbilityPhaseColor
  icon: AbilityIcon
  abilityName: string
  locked?: boolean
  declare?: string
  effect?: string
  keywordsUsed?: string[]
  hasLore?: boolean
}

export interface BattleFormation {
  id: string
  name: string
  abilities?: FormationAbility[]
}

export interface Weapon {
  name: string
  rng?: string
  atk: number | string
  hit: string
  wnd: string
  rnd: number | string
  dmg: number | string
  abilities?: string[]
}

export interface HeroAbility {
  header: string
  phaseColor: AbilityPhaseColor
  abilityName: string
  declare?: string
  effect?: string
  keywordsUsed?: string[]
}

export interface Hero {
  id: string
  name: string
  points?: number
  art?: string
  move?: string
  health?: number
  control?: number
  save?: string
  rangeWeapons?: Weapon[]
  meleeWeapons?: Weapon[]
  abilities?: HeroAbility[]
  modelCount?: number
  baseSize?: string
  regimentOptions?: string[]
  keywords?: string[]
}

export interface Faction {
  id: string
  name: string
  armiesOfRenown: string[]
  battleFormations?: BattleFormation[]
  heroes?: Hero[]
  art?: string
}

export interface GrandAlliance {
  id: 'order' | 'chaos' | 'death' | 'destruction'
  name: string
  factions: Faction[]
}

// ---------- constants ----------

export const BATTLEPACK_INTRO =
  "Battlepacks provide a framework for your battles and contain additional rules, scenarios and ways to build your army. Matched Play battlepacks, such as the General's Handbook, are designed for balance and equal victory conditions for both players. The General's Handbook battlepack is seasonal, and the latest version will be used at official Matched Play events around the world."

export const BATTLEPACKS: Battlepack[] = [
  {
    id: 'ghb-2025-26',
    name: "General's Handbook 2025-26",
    description:
      "Across the densely wooded isle of Neos, potent nexuses of life magic pulse. Armies now gather to battle under those vibrant boughs, slipping along hidden paths and seizing sites of Ghyranite power to preserve or turn to their own ends.",
  },
  {
    id: 'ghb-2024-25',
    name: "General's Handbook 2024-25",
    description:
      "The Mortal Realms have been wounded. Warpflame irrevocably scours the land, and those places not stripped to nothingness are overrun with starving rodents. Many are claiming a new era has been ushered in – the Second Age of Chaos. Only leaders with unshakeable hearts can hope to reunite these people fractured by fear.",
  },
]

// HSL triples [hue, saturation%, lightness%] por faction para gradients muteados.
export const FACTION_COLORS: Record<string, [number, number, number]> = {
  // Grand Alliances
  order: [35, 45, 28],
  chaos: [0, 45, 22],
  death: [275, 30, 22],
  destruction: [85, 35, 22],
  // Order
  cos: [10, 30, 26],
  dok: [220, 45, 26],
  fyreslayers: [18, 55, 30],
  idk: [180, 40, 25],
  ko: [30, 35, 26],
  lrl: [205, 30, 38],
  seraphon: [200, 50, 28],
  sce: [42, 55, 32],
  sylvaneth: [130, 35, 22],
  // Chaos
  boc: [25, 25, 22],
  bok: [355, 55, 26],
  dot: [275, 45, 28],
  hos: [320, 40, 30],
  mon: [80, 30, 22],
  skaven: [38, 35, 24],
  std: [220, 12, 18],
  // Death
  fec: [45, 25, 28],
  nh: [180, 35, 24],
  obr: [45, 22, 32],
  sbgl: [355, 40, 22],
  // Destruction
  bonesplitterz: [42, 22, 30],
  gg: [110, 35, 22],
  ironjawz: [25, 45, 28],
  kruleboyz: [90, 30, 22],
  om: [25, 30, 25],
  sob: [40, 15, 35],
}

// ---------- helpers ----------

export function factionColor(id: string): [number, number, number] {
  return FACTION_COLORS[id] ?? [220, 10, 25]
}

/**
 * Factory para definir un hero. Aplica defaults (modelCount: 1) y devuelve
 * el objeto Hero. Se aplica al hidratar JSONs y se puede usar directamente
 * en código si querés definir heroes inline.
 */
export function defineHero(h: Hero): Hero {
  return { modelCount: 1, ...h }
}

export function findFactionByName(name: string): Faction | undefined {
  for (const ga of GRAND_ALLIANCES) {
    const f = ga.factions.find((x) => x.name === name)
    if (f) return f
  }
  return undefined
}

export function findHeroById(heroId: string): Hero | undefined {
  for (const ga of GRAND_ALLIANCES) {
    for (const f of ga.factions) {
      const hero = f.heroes?.find((h) => h.id === heroId)
      if (hero) return hero
    }
  }
  return undefined
}

// ---------- assembly ----------

function hydrate(json: unknown): Faction {
  const f = json as Faction
  return {
    ...f,
    heroes: f.heroes?.map((h) => defineHero(h)),
  }
}

export const GRAND_ALLIANCES: GrandAlliance[] = [
  {
    id: 'order',
    name: 'Grand Alliance Order',
    factions: [cos, dok, fyreslayers, idk, ko, lrl, seraphon, sce, sylvaneth].map(hydrate),
  },
  {
    id: 'chaos',
    name: 'Grand Alliance Chaos',
    factions: [boc, bok, dot, hos, mon, skaven, std].map(hydrate),
  },
  {
    id: 'death',
    name: 'Grand Alliance Death',
    factions: [fec, nh, obr, sbgl].map(hydrate),
  },
  {
    id: 'destruction',
    name: 'Grand Alliance Destruction',
    factions: [bonesplitterz, gg, ironjawz, kruleboyz, om, sob].map(hydrate),
  },
]
`

async function main(): Promise<void> {
  await mkdir(FACTIONS_DIR, { recursive: true })

  let total = 0
  let withContent = 0

  for (const ga of GRAND_ALLIANCES) {
    for (const faction of ga.factions) {
      const json = JSON.stringify(faction, safeReplacer, 2)
      const filePath = path.join(FACTIONS_DIR, `${faction.id}.json`)
      await writeFile(filePath, json + '\n', 'utf-8')
      const heroCount = faction.heroes?.length ?? 0
      const formationCount = faction.battleFormations?.length ?? 0
      const note = heroCount || formationCount
        ? ` (${heroCount} heroes, ${formationCount} formations)`
        : ''
      console.log(`✓ ${faction.id}.json${note}`)
      total++
      if (heroCount || formationCount) withContent++
    }
  }

  console.log(`\n📦 Extracted ${total} factions (${withContent} con contenido)`)

  // Sobreescribir data.ts con la versión template
  await writeFile(DATA_TS, NEW_DATA_TS, 'utf-8')
  console.log(`\n✓ src/data.ts reemplazado por la versión modular`)
  console.log(`\nListo. Refrescá el dev server y todo debería funcionar igual.`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
