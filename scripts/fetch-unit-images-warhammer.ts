// scripts/fetch-unit-images-warhammer.ts
//
// Versión 2 del fetcher: usa warhammer.com como fuente principal y DuckDuckGo
// como fallback para units que GW no vende (named characters legacy, Warbands
// armadas en Wahapedia que no tienen producto, etc.).
//
// Uso:
//   npx tsx scripts/fetch-unit-images-warhammer.ts --faction sce
//   npx tsx scripts/fetch-unit-images-warhammer.ts --faction sce --force
//   npx tsx scripts/fetch-unit-images-warhammer.ts --faction sce --limit 5
//   npx tsx scripts/fetch-unit-images-warhammer.ts --faction sce --start 50
//
// Notas:
// - Lanza Chromium headless. warhammer.com pasa el wall si el navigator.webdriver
//   se enmascara (ver addInitScript). Si en algún punto fallan todas en cadena,
//   probablemente Cloudflare endureció — re-corré más tarde.
// - El catalog URL se baja por HTTP directo (no necesita browser) — el browser
//   solo se usa para descubrir la URL.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import path from 'node:path'
import https from 'node:https'
import http from 'node:http'
import { chromium, type Browser, type Page } from 'playwright'

interface Unit {
  id: string
  name: string
  art?: string
}

interface FactionJson {
  id: string
  name: string
  heroes?: Unit[]
  [key: string]: unknown
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const ROOT = process.cwd()
const OUT_DIR = path.join(ROOT, 'public', 'heroes')

function delay(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms))
}

function existingForId(id: string): string | null {
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp', '.avif']) {
    const p = path.join(OUT_DIR, `${id}${ext}`)
    if (existsSync(p)) return p
  }
  return null
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

// Best-effort word-overlap match: at least one significant word (≥4 chars) from
// the unit name appears in the catalog filename. Filters out e.g. "Lord-Aquilor"
// returning "GhalMaraz" (no overlap) while still allowing "Vandus Hammerhand"
// to match "VandusHammerhand".
function catalogFilenameMatchesUnit(catalogUrl: string, unitName: string): boolean {
  const file = catalogUrl.split('/').pop()?.split('?')[0] ?? ''
  const fileNorm = normalizeForMatch(file)
  const stopWords = new Set(['with', 'and', 'the', 'on', 'of', 'lord', 'lady'])
  const significant = unitName
    .split(/[^a-zA-Z0-9]+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w.toLowerCase()))
    .map(normalizeForMatch)
  if (significant.length === 0) {
    // Whole name as one chunk (for short or one-word units)
    return fileNorm.includes(normalizeForMatch(unitName))
  }
  // Require ≥1 significant word to appear
  return significant.some((w) => fileNorm.includes(w))
}

async function searchWarhammer(
  page: Page,
  unitName: string,
): Promise<string | null> {
  const url = `https://www.warhammer.com/en-WW/plp?search=${encodeURIComponent(unitName)}`
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
  } catch {
    // proceed even on timeout — page may still have useful content
  }
  // SPA loads catalog images via async XHR after navigation; networkidle is
  // not enough. Wait explicitly for the first product image (or a "no results"
  // marker) up to a few seconds.
  try {
    await page.waitForFunction(
      () => {
        if (document.querySelector('img[src*="catalog/product"]')) return true
        // "No results" copy from PLP
        const txt = document.body.innerText.toLowerCase()
        return /no products|no results|did not match/i.test(txt)
      },
      { timeout: 8000 },
    )
  } catch {
    // proceed regardless
  }
  const srcs = await page.evaluate(() => {
    const out: string[] = []
    for (const i of document.querySelectorAll('img')) {
      const s = (i as HTMLImageElement).getAttribute('src') || (i as HTMLImageElement).getAttribute('data-src') || ''
      if (s.includes('catalog/product')) out.push(s)
    }
    return out
  })
  // Dedupe by SKU (the leading numeric part of the filename)
  const seen = new Set<string>()
  const dedup: string[] = []
  for (const src of srcs) {
    const file = src.split('/').pop()?.split('?')[0] ?? ''
    const sku = file.split('_')[0] ?? file
    if (seen.has(sku)) continue
    seen.add(sku)
    dedup.push(src)
  }
  if (dedup.length === 0) return null
  const toAbsolute = (s: string) => {
    let a = s.startsWith('http') ? s : `https://www.warhammer.com${s}`
    return a.replace(/\?.*$/, '')
  }
  // If exactly one product result, trust the search engine (handles GW filename typos)
  if (dedup.length === 1) return toAbsolute(dedup[0]!)
  // Otherwise require some word overlap with the unit name
  for (const src of dedup) {
    const abs = toAbsolute(src)
    if (catalogFilenameMatchesUnit(abs, unitName)) return abs
  }
  return null
}

async function searchDuckDuckGo(query: string): Promise<string[]> {
  const encoded = encodeURIComponent(query)
  const tokenRes = await fetch(`https://duckduckgo.com/?q=${encoded}&iax=images&ia=images`, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
  })
  if (!tokenRes.ok) return []
  const html = await tokenRes.text()
  const vqdMatch =
    html.match(/vqd=([\d-]+)/) ||
    html.match(/vqd="([^"]+)"/) ||
    html.match(/vqd='([^']+)'/)
  if (!vqdMatch) return []
  const vqd = vqdMatch[1]!
  const apiRes = await fetch(
    `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encoded}&vqd=${vqd}&f=,,,&p=1`,
    {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        Referer: 'https://duckduckgo.com/',
      },
    },
  )
  if (!apiRes.ok) return []
  const json = (await apiRes.json()) as { results?: Array<{ image?: string }> }
  return (json.results ?? []).map((r) => r.image).filter((u): u is string => !!u)
}

function downloadImage(url: string, basePath: string, referer?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http
    const req = proto.get(
      url,
      {
        headers: {
          'User-Agent': UA,
          Referer: referer ?? 'https://www.warhammer.com/',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        timeout: 25000,
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return downloadImage(res.headers.location, basePath, referer).then(resolve, reject)
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`))
        const ct = (res.headers['content-type'] ?? '') as string
        let ext = '.jpg'
        if (ct.includes('png')) ext = '.png'
        else if (ct.includes('webp')) ext = '.webp'
        else if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg'
        else if (ct.includes('gif')) ext = '.gif'
        else if (ct.includes('avif')) ext = '.avif'
        if (ct.startsWith('text/') || ct.startsWith('application/json')) {
          return reject(new Error(`bad content-type: ${ct}`))
        }
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const outPath = `${basePath}${ext}`
          const buf = Buffer.concat(chunks)
          if (buf.length < 1024) return reject(new Error(`tiny payload: ${buf.length} bytes`))
          writeFile(outPath, buf).then(() => resolve(outPath)).catch(reject)
        })
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
  })
}

async function tryDuckDuckGo(
  query: string,
  basePath: string,
): Promise<{ ok: true; saved: string } | { ok: false; reason: string }> {
  let candidates: string[]
  try {
    candidates = await searchDuckDuckGo(query)
  } catch (e) {
    return { ok: false, reason: `ddg search: ${e instanceof Error ? e.message : String(e)}` }
  }
  if (candidates.length === 0) return { ok: false, reason: 'ddg no results' }
  const reasons: string[] = []
  for (const url of candidates.slice(0, 5)) {
    try {
      const saved = await downloadImage(url, basePath, 'https://duckduckgo.com/')
      return { ok: true, saved }
    } catch (e) {
      reasons.push(e instanceof Error ? e.message : String(e))
    }
  }
  return { ok: false, reason: `ddg dl: ${reasons.join(' | ')}` }
}

interface ProcessResult {
  status: 'ok' | 'skip' | 'fail'
  source?: 'warhammer' | 'duckduckgo'
  reason?: string
  relPath?: string
}

async function processUnit(
  page: Page,
  unit: Unit,
  factionName: string,
  force: boolean,
): Promise<ProcessResult> {
  if (!force) {
    const existing = existingForId(unit.id)
    if (existing) {
      return { status: 'skip', relPath: `/heroes/${path.basename(existing)}` }
    }
  }

  const basePath = path.join(OUT_DIR, unit.id)

  // 1) Try warhammer.com search with the bare unit name
  const whUrl = await searchWarhammer(page, unit.name)
  if (whUrl) {
    try {
      const saved = await downloadImage(whUrl, basePath)
      return { status: 'ok', source: 'warhammer', relPath: `/heroes/${path.basename(saved)}` }
    } catch (e) {
      // fall through to DDG
      const reason = e instanceof Error ? e.message : String(e)
      const dd = await tryDuckDuckGo(`Age of Sigmar ${factionName} ${unit.name} miniature`, basePath)
      if (dd.ok) return { status: 'ok', source: 'duckduckgo', relPath: `/heroes/${path.basename(dd.saved)}` }
      return { status: 'fail', reason: `wh dl: ${reason} | ${dd.reason}` }
    }
  }

  // 2) Fallback DDG
  const dd = await tryDuckDuckGo(`Age of Sigmar ${factionName} ${unit.name} miniature`, basePath)
  if (dd.ok) return { status: 'ok', source: 'duckduckgo', relPath: `/heroes/${path.basename(dd.saved)}` }
  return { status: 'fail', reason: `wh no-results | ${dd.reason}` }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      faction: { type: 'string' },
      force: { type: 'boolean' },
      limit: { type: 'string' },
      start: { type: 'string' },
      delayMs: { type: 'string' },
    },
    strict: false,
  })

  if (!values.faction) throw new Error('Pasá --faction <id>')

  await mkdir(OUT_DIR, { recursive: true })
  const jsonPath = path.join(ROOT, 'src', 'factions', `${values.faction as string}.json`)
  const raw = await readFile(jsonPath, 'utf-8')
  const faction = JSON.parse(raw) as FactionJson
  const all = faction.heroes ?? []
  const start = values.start ? parseInt(values.start as string, 10) : 0
  const limit = values.limit ? parseInt(values.limit as string, 10) : undefined
  const slice = limit ? all.slice(start, start + limit) : all.slice(start)
  const force = !!values.force
  const delayMs = values.delayMs ? parseInt(values.delayMs as string, 10) : 800

  console.error(`[${faction.name}] ${slice.length} units (start=${start}, limit=${limit ?? 'all'})`)

  const browser: Browser = await chromium.launch({
    args: ['--disable-blink-features=AutomationControlled'],
  })
  const ctx = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1280, height: 900 },
    locale: 'en-US',
  })
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
  })
  const page = await ctx.newPage()

  let ok = 0, skip = 0, fail = 0, wh = 0, ddg = 0
  for (let i = 0; i < slice.length; i++) {
    const u = slice[i]!
    process.stderr.write(`[${i + 1}/${slice.length}] ${u.name} ... `)
    const r = await processUnit(page, u, faction.name, force)
    if (r.status === 'ok') {
      ok++
      u.art = r.relPath
      if (r.source === 'warhammer') wh++
      else if (r.source === 'duckduckgo') ddg++
      process.stderr.write(`OK (${r.source}) ${r.relPath}\n`)
    } else if (r.status === 'skip') {
      skip++
      u.art = u.art ?? r.relPath
      process.stderr.write(`skip (exists)\n`)
    } else {
      fail++
      process.stderr.write(`FAIL ${r.reason}\n`)
    }
    await writeFile(jsonPath, JSON.stringify(faction, null, 2) + '\n', 'utf-8')
    if (i < slice.length - 1) await delay(delayMs + Math.random() * 600)
  }

  await browser.close()
  console.error(`\n=== ${faction.name} done — OK=${ok} (wh=${wh} ddg=${ddg}) skip=${skip} fail=${fail} ===`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
