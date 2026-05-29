import Dexie, { type EntityTable } from 'dexie'

export interface ArmyList {
  id: number
  name: string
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
  battlepack: string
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
}

export const db = new Dexie('BattleLists') as Dexie & {
  lists: EntityTable<ArmyList, 'id'>
  units: EntityTable<ListUnit, 'id'>
}

db.version(1).stores({
  lists: '++id, name, faction, createdAt',
  units: '++id, listId',
})
