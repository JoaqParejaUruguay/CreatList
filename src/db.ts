import Dexie, { type EntityTable } from 'dexie'

export type GameSystem = 'aos' | '40k'

export interface ArmyList {
  id: number
  name: string
  // Sin valor = Age of Sigmar (las listas anteriores a 40k no lo tienen).
  game?: GameSystem
  // 40k: slug de la facción (src/wh40k/factions/<slug>.json) y destacamentos elegidos
  // (hasta 3 DP). `detachment` es el formato viejo, de un solo destacamento.
  wh40kFaction?: string
  detachments?: string[]
  detachment?: string
  battlepack?: string
  faction: string
  formation?: string
  battleFormation?: string
  pointsCap: number
  regimentCount?: number
  selectedTactics?: string[]
  scoredTactics?: string[]
  createdAt: number
}

export interface NewListInput {
  name: string
  game?: GameSystem
  wh40kFaction?: string
  detachments?: string[]
  battlepack?: string
  faction: string
  formation?: string
  battleFormation?: string
  pointsCap: number
}

export interface ListUnit {
  id: number
  listId: number
  name: string
  points: number
  qty: number
  heroId?: string
  isGeneral?: boolean
  regimentNumber?: number
  reinforced?: boolean
  // Enhancement elegido (se guarda el `name` completo del item). Campos no indexados,
  // no requieren bump de versión de Dexie.
  artefact?: string
  heroicTrait?: string
  // 40k: ficha de Wahapedia, tamaño elegido (ej. "10 models") y potenciador.
  // `points` ya incluye el costo del potenciador.
  wh40kUnitId?: string
  sizeLabel?: string
  enhancement?: string
}

export const db = new Dexie('BattleLists') as Dexie & {
  lists: EntityTable<ArmyList, 'id'>
  units: EntityTable<ListUnit, 'id'>
}

db.version(1).stores({
  lists: '++id, name, faction, createdAt',
  units: '++id, listId',
})
