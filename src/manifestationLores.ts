// Manifestation Lores universales (Endless Spells) de AoS 4e.
// Fuente: https://wahapedia.ru/aos4/factions/endless-spells/
//
// Cualquier ejército puede incluir estas lores pagando su coste en puntos (las de
// 0 pts son gratuitas). Se listan junto a la manifestation lore propia de la facción
// en la pantalla de selección de Lores.
//
// Los datos completos (stats, armas, abilities, keywords y el hechizo de invocación
// de cada manifestación) se generan con scripts/parse-endless-spells.mjs a partir de
// la página de Wahapedia y viven en src/manifestations.json. Para regenerarlos:
//   node scripts/parse-endless-spells.mjs

import type { FactionAbility, HeroAbility, Weapon } from './data'
import data from './manifestations.json'

// Una manifestación es, en la práctica, un warscroll (stats + armas + abilities)
// más el hechizo que la invoca. Reusa los mismos tipos que los heroes para poder
// renderizarla con los componentes existentes (StatCircle, WeaponSection, etc.).
export interface Manifestation {
  name: string
  move?: string
  health?: number
  control?: number
  save?: string
  rangeWeapons?: Weapon[]
  meleeWeapons?: Weapon[]
  abilities?: HeroAbility[]
  keywords?: string[]
  // Hechizo de invocación (Summon …): trae su valor de casteo en spellPoints.
  summon?: FactionAbility
}

export interface ManifestationLore {
  name: string
  points: number
  manifestations: Manifestation[]
}

export const UNIVERSAL_MANIFESTATION_LORES = data as ManifestationLore[]
