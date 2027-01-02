import data from './battleTactics.json'

export type SubtacticType = 'AFFRAY' | 'STRIKE' | 'DOMINATION'

export interface Subtactic {
  type: SubtacticType
  name: string
  flavor?: string
  description: string
  victoryPoints: number
}

export interface TacticCard {
  id: string
  cardNumber: number
  name: string
  flavor?: string
  subtactics: Subtactic[]
}

interface BattleTacticsFile {
  source: string
  fetchedAt: string
  cards: TacticCard[]
}

const file = data as BattleTacticsFile

export const BATTLE_TACTICS: TacticCard[] = file.cards

// Battle size (AFFRAY/STRIKE/DOMINATION) is selected by points cap.
// In the GHB 2025-26, the brackets are: AFFRAY ≤ 1000, STRIKE = 2000, DOMINATION ≥ 3000.
export function subtacticTypeForPoints(pointsCap: number): SubtacticType {
  if (pointsCap <= 1000) return 'AFFRAY'
  if (pointsCap >= 3000) return 'DOMINATION'
  return 'STRIKE'
}

export function subtacticForList(card: TacticCard, pointsCap: number): Subtactic | undefined {
  const type = subtacticTypeForPoints(pointsCap)
  return card.subtactics.find((s) => s.type === type)
}
