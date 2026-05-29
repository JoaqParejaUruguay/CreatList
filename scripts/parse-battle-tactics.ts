// scripts/parse-battle-tactics.ts
//
// Parsea la página del General's Handbook 2025-26 de Wahapedia y produce
// src/battleTactics.json con las 6 Battle Tactic Cards y sus 3 sub-tácticas
// (AFFRAY / STRIKE / DOMINATION).
//
// Uso:
//   npx tsx scripts/parse-battle-tactics.ts
//   npx tsx scripts/parse-battle-tactics.ts --url <other-url>
//   npx tsx scripts/parse-battle-tactics.ts --out <path>

import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { load, type CheerioAPI, type Cheerio } from 'cheerio'
import type { AnyNode } from 'domhandler'

const DEFAULT_URL = 'https://wahapedia.ru/aos4/the-rules/general-s-handbook-2025-26/'
const DEFAULT_OUT = 'src/battleTactics.json'

type SubtacticType = 'AFFRAY' | 'STRIKE' | 'DOMINATION'

interface Subtactic {
  type: SubtacticType
  name: string
  flavor?: string
  description: string
  victoryPoints: number
}

interface TacticCard {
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

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// Render cell text preserving inline emphasis with markdown markers and
// collapsing whitespace. <br> becomes a newline so we can split bullets.
function renderCellText($cell: Cheerio<AnyNode>, $: CheerioAPI): string {
  let out = ''
  const walk = (node: Cheerio<AnyNode>) => {
    node.contents().each((_, child) => {
      if (child.type === 'text') {
        out += child.data
      } else if (child.type === 'tag') {
        const el = child
        const name = el.name
        if (name === 'br') {
          out += '\n'
        } else if (name === 'b' || name === 'strong') {
          out += '**'
          walk($(el))
          out += '**'
        } else if (name === 'i' || name === 'em') {
          out += '_'
          walk($(el))
          out += '_'
        } else if (name === 'span') {
          // .kwb spans are keywords — preserve UPPERCASE
          walk($(el))
        } else {
          walk($(el))
        }
      }
    })
  }
  walk($cell)
  return out
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
}

function parseSubtactic($leftCell: Cheerio<AnyNode>, $rightCell: Cheerio<AnyNode>, $: CheerioAPI): Subtactic | null {
  // Left cell: "<redfont>AFFRAY:</redfont> <b>NAME</b><br><i>flavor</i><br>description"
  // Capture type from the redfont span
  const redfontText = $leftCell.find('.redfont, font[color="#990000"]').first().text().trim()
  const typeMatch = redfontText.match(/^(AFFRAY|STRIKE|DOMINATION)/i)
  if (!typeMatch) return null
  const type = typeMatch[1]!.toUpperCase() as SubtacticType

  // Capture name from the first <b> in the cell
  const name = $leftCell.find('b').first().text().trim()
  if (!name) return null

  // Capture flavor from the first <i> in the cell
  const flavor = $leftCell.find('i').first().text().trim() || undefined

  // Description = full rendered text minus the type label, name, and flavor
  const full = renderCellText($leftCell, $)
  // Strip the leading "TYPE: NAME flavor" — easiest is to strip line by line.
  const lines = full.split('\n')
  // First line typically is "TYPE: **NAME**" or "TYPE:  NAME flavor"; remove anything up to and including the name.
  // Build description by removing lines that exactly equal the flavor or contain only the type/name markers.
  const description = lines
    .filter((line) => {
      if (!line) return false
      if (line === `_${flavor}_`) return false
      if (flavor && line.includes(`_${flavor}_`)) {
        // Mixed line containing the flavor — strip just the flavor part
        return false
      }
      // First-line "AFFRAY: **NAME**"
      if (new RegExp(`^${type}:?\\s*\\*\\*${escapeRegExp(name)}\\*\\*\\s*$`, 'i').test(line)) return false
      return true
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()

  // Right cell: a div with the VP number then "VICTORY POINTS"
  const vpText = $rightCell.find('.cruName').first().text().trim()
  const victoryPoints = parseInt(vpText, 10) || 0

  return { type, name, flavor, description, victoryPoints }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function parseCards(html: string): TacticCard[] {
  const $ = load(html)
  const cards: TacticCard[] = []

  // Each card is a sibling chain: <a name="X"></a> <div class="h2_ArmyOfRenown">BATTLE TACTICS CARD N</div> <h3 class="outline_header">Name</h3> ...
  $('h3.outline_header').each((_, h3) => {
    const $h3 = $(h3)
    // Find the preceding sibling div with "BATTLE TACTICS CARD"
    const $cardLabel = $h3.prevAll('div').filter((_, d) => /^BATTLE TACTICS CARD/.test($(d).text().trim())).first()
    if (!$cardLabel.length) return

    const labelText = $cardLabel.text().trim()
    const numMatch = labelText.match(/CARD\s+(\d+)/i)
    if (!numMatch) return
    const cardNumber = parseInt(numMatch[1]!, 10)

    const name = $h3.text().trim()
    if (!name) return

    // Flavor: first <p class="center"> after the h3
    const $flavorP = $h3.nextAll('p.center').first()
    const flavor = $flavorP.text().trim() || undefined

    // Subtactics: find the next .BreakInsideAvoid and walk its rows
    const $break = $h3.nextAll('.BreakInsideAvoid').first()
    if (!$break.length) return

    const subtactics: Subtactic[] = []
    // Rows inside the inner customTable. Each subtactic = one TR with two TDs.
    $break.find('table.customTable > tbody > tr').each((_, tr) => {
      const $tds = $(tr).children('td')
      if ($tds.length !== 2) return
      // Skip spacer rows (no content)
      const leftText = $tds.eq(0).text().trim()
      if (!leftText) return
      const sub = parseSubtactic($tds.eq(0), $tds.eq(1), $)
      if (sub) subtactics.push(sub)
    })

    if (subtactics.length === 0) return

    cards.push({
      id: slugify(name),
      cardNumber,
      name,
      flavor,
      subtactics,
    })
  })

  cards.sort((a, b) => a.cardNumber - b.cardNumber)
  return cards
}

async function loadHtml(values: Record<string, unknown>): Promise<{ html: string; source: string }> {
  if (values.file) {
    const html = await readFile(values.file as string, 'utf-8')
    return { html, source: values.file as string }
  }
  const url = (values.url as string) ?? DEFAULT_URL
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Accept: 'text/html',
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`)
  return { html: await res.text(), source: url }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      url: { type: 'string' },
      file: { type: 'string' },
      out: { type: 'string' },
    },
    strict: false,
  })

  const { html, source } = await loadHtml(values as Record<string, unknown>)
  const cards = parseCards(html)
  if (cards.length === 0) {
    console.error('No se encontraron Battle Tactic Cards en la página.')
    process.exit(1)
  }

  const output: BattleTacticsFile = {
    source,
    fetchedAt: new Date().toISOString(),
    cards,
  }
  const outPath = (values.out as string) ?? DEFAULT_OUT
  await writeFile(outPath, JSON.stringify(output, null, 2) + '\n', 'utf-8')

  console.error(`✓ ${cards.length} cards escritas en ${outPath}`)
  for (const c of cards) {
    console.error(`  ${c.cardNumber}. ${c.name} — ${c.subtactics.map((s) => `${s.type}:${s.name}(${s.victoryPoints}vp)`).join(' / ')}`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
