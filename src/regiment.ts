// Motor de elegibilidad de regimientos (AoS 4e).
//
// Regla central: un regimiento = 1 Hero líder + unidades que cumplan sus REGIMENT
// OPTIONS. Un Hero adicional SOLO puede entrar si las opciones del líder incluyen un
// "slot de héroe" (un rol como "0-1 Stormcast Exemplar" o un héroe nombrado). Las
// opciones de keyword ("Any Warrior Chamber") admiten únicamente unidades NO-héroe.
import type { Hero } from './data'

export const isHeroUnit = (h: Hero): boolean => !!h.keywords?.includes('Hero')

// Las manifestaciones y el faction terrain viven en el roster de heroes pero NO son
// unidades de regimiento: tienen su propia UI (Manifestation Lore y Faction Terrain).
// Aunque comparten el keyword de facción —y por eso encajarían en una regiment option
// de keyword— nunca deben aparecer como candidatos a agregar a un regimiento.
const NON_REGIMENT_KEYWORDS = ['manifestation', 'faction terrain']
export const isRegimentUnit = (h: Hero): boolean =>
  !h.keywords?.some((k) => NON_REGIMENT_KEYWORDS.includes(k.toLowerCase()))

export interface RegimentOption {
  min: number | null
  max: number | null
  target: string
  required: boolean
}

// "0-1 STORMCAST EXEMPLAR" | "Any WARRIOR CHAMBER" | "Lorai (required)" -> estructura
export function parseRegimentOption(raw: string): RegimentOption {
  const required = /\(required\)/i.test(raw)
  let s = raw.replace(/\(required\)/gi, '').replace(/\bunits\b/gi, '').trim()
  let min: number | null = null
  let max: number | null = null
  const range = s.match(/^(\d+)\s*-\s*(\d+)\s+(.*)$/)
  if (range) {
    min = Number(range[1]); max = Number(range[2]); s = range[3]
  } else {
    const any = s.match(/^any\s+(.*)$/i)
    if (any) { min = 0; max = null; s = any[1] }
  }
  return { min, max, target: s.trim(), required }
}

function keywordVocab(roster: Hero[]): Set<string> {
  const v = new Set<string>()
  for (const h of roster) for (const k of h.keywords ?? []) v.add(k.toLowerCase())
  return v
}

// Descompone un target en keywords (frases) positivas/negativas usando el vocabulario
// del roster (cubre keywords compuestos: "warrior chamber infantry" = ["warrior chamber","infantry"]).
// Devuelve null si el target no es un filtro de keywords (p. ej. un rol de héroe).
function keywordCover(
  target: string,
  vocab: Set<string>,
): { pos: string[]; neg: string[] } | null {
  const words = target.toLowerCase().split(/\s+/).filter(Boolean)
  const pos: string[] = []
  const neg: string[] = []
  let i = 0
  while (i < words.length) {
    let negate = false
    if (words[i].startsWith('non-')) { negate = true; words[i] = words[i].slice(4) }
    let matched = ''
    let take = 0
    for (let j = words.length; j > i; j--) {
      const phrase = words.slice(i, j).join(' ')
      if (vocab.has(phrase)) { matched = phrase; take = j - i; break }
    }
    if (!matched) return null
    ;(negate ? neg : pos).push(matched)
    i += take
  }
  return { pos, neg }
}

type TargetKind =
  | { kind: 'heroName'; name: string }
  | { kind: 'unitName'; name: string }
  | { kind: 'keyword'; pos: string[]; neg: string[] }
  | { kind: 'role' } // rol genérico de héroe (p. ej. "Stormcast Exemplar")

function nameMatches(candidate: Hero, target: string): boolean {
  const c = candidate.name.toLowerCase()
  const t = target.toLowerCase()
  return c === t || c.startsWith(t + ',') || t.startsWith(c + ',')
}

function classifyTarget(target: string, roster: Hero[], vocab: Set<string>): TargetKind {
  const named = roster.find((h) => nameMatches(h, target))
  if (named) return isHeroUnit(named) ? { kind: 'heroName', name: target } : { kind: 'unitName', name: target }
  const cover = keywordCover(target, vocab)
  if (cover) return { kind: 'keyword', ...cover }
  return { kind: 'role' }
}

function satisfiesKeyword(candidate: Hero, pos: string[], neg: string[]): boolean {
  const kws = new Set((candidate.keywords ?? []).map((k) => k.toLowerCase()))
  return pos.every((k) => kws.has(k)) && neg.every((k) => !kws.has(k))
}

function optionAccepts(
  opt: RegimentOption,
  candidate: Hero,
  roster: Hero[],
  vocab: Set<string>,
): boolean {
  // un target puede ser "A or B" -> acepta si matchea cualquiera
  const alts = opt.target.split(/\s+or\s+/i).map((s) => s.trim()).filter(Boolean)
  return alts.some((alt) => {
    const t = classifyTarget(alt, roster, vocab)
    switch (t.kind) {
      case 'keyword':
        // solo unidades NO-héroe entran por opciones de keyword
        return !isHeroUnit(candidate) && satisfiesKeyword(candidate, t.pos, t.neg)
      case 'unitName':
        return !isHeroUnit(candidate) && nameMatches(candidate, t.name)
      case 'heroName':
        return isHeroUnit(candidate) && nameMatches(candidate, t.name)
      case 'role':
        // slot de héroe genérico: cualquier héroe de la facción puede ocuparlo
        return isHeroUnit(candidate)
    }
  })
}

/** ¿El líder permite agregar al menos un héroe adicional al regimiento? */
export function leaderAllowsExtraHero(leader: Hero, roster: Hero[]): boolean {
  const vocab = keywordVocab(roster)
  return (leader.regimentOptions ?? []).some((raw) => {
    const opt = parseRegimentOption(raw)
    return opt.target.split(/\s+or\s+/i).some((alt) => {
      const t = classifyTarget(alt.trim(), roster, vocab)
      return t.kind === 'heroName' || t.kind === 'role'
    })
  })
}

/**
 * Candidatos elegibles para agregar a un regimiento.
 * - Sin líder todavía: solo héroes (el primero es el líder).
 * - Con líder: unidades/héroes que cumplan las REGIMENT OPTIONS del líder.
 */
export function eligibleForRegiment(roster: Hero[], leader: Hero | null): Hero[] {
  if (!leader) return roster.filter((h) => isHeroUnit(h) && isRegimentUnit(h))
  const vocab = keywordVocab(roster)
  const opts = (leader.regimentOptions ?? []).map(parseRegimentOption)
  if (opts.length === 0) return [] // líder sin opciones: nada más entra
  return roster.filter(
    (c) =>
      c.name !== leader.name &&
      isRegimentUnit(c) &&
      opts.some((o) => optionAccepts(o, c, roster, vocab)),
  )
}
