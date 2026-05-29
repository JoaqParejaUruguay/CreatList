// scripts/fetch-unit-images.ts
//
// Busca una imagen para cada unidad de una facción y la guarda en
// public/heroes/<id>.<ext>. Actualiza el campo `art` de la unidad en el JSON.
//
// Fuente: DuckDuckGo Images (sin captcha, headless). Query usa el formato
// que Wahapedia usa en sus links: "Age of Sigmar <faction> <unit> miniature".
//
// Uso:
//   npx tsx scripts/fetch-unit-images.ts --faction sce
//   npx tsx scripts/fetch-unit-images.ts --faction sce --force          # re-fetch incluso si ya existe
//   npx tsx scripts/fetch-unit-images.ts --faction sce --limit 5        # solo 5 units
//   npx tsx scripts/fetch-unit-images.ts --faction sce --start 50       # comenzar desde el 50

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import path from 'node:path'
import https from 'node:https'
import http from 'node:http'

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
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const ROOT = process.cwd()
const OUT_DIR = path.join(ROOT, 'public', 'heroes')

function existingForId(id: string): string | null {
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) {
    const p = path.join(OUT_DIR, `${id}${ext}`)
    if (existsSync(p)) return p
  }
  return null
}

function delay(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms))
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html,application/json' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return await res.text()
}

// DuckDuckGo image search via its undocumented JSON endpoint.
// Step 1: GET https://duckduckgo.com/?q=<query>&iar=images&iax=images&ia=images
//   → response HTML contains a vqd token like "vqd=\"<token>\""
// Step 2: GET https://duckduckgo.com/i.js?l=us-en&o=json&q=<query>&vqd=<token>&f=,,,&p=1
//   → JSON { results: [{ image: <url>, ... }, ...] }
async function searchDuckDuckGo(query: string): Promise<string[]> {
  const encoded = encodeURIComponent(query)
  const tokenHtml = await fetchHtml(`https://duckduckgo.com/?q=${encoded}&iax=images&ia=images`)
  const vqdMatch =
    tokenHtml.match(/vqd=([\d-]+)/) ||
    tokenHtml.match(/vqd="([^"]+)"/) ||
    tokenHtml.match(/vqd='([^']+)'/)
  if (!vqdMatch) return []
  const vqd = vqdMatch[1]!
  const apiUrl = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encoded}&vqd=${vqd}&f=,,,&p=1`
  const res = await fetch(apiUrl, {
    headers: {
      'User-Agent': UA,
      Accept: 'application/json',
      Referer: 'https://duckduckgo.com/',
    },
  })
  if (!res.ok) return []
  const json = (await res.json()) as { results?: Array<{ image?: string }> }
  return (json.results ?? []).map((r) => r.image).filter((u): u is string => !!u)
}

function downloadImage(url: string, basePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http
    const req = proto.get(
      url,
      {
        headers: {
          'User-Agent': UA,
          Referer: 'https://duckduckgo.com/',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        timeout: 25000,
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return downloadImage(res.headers.location, basePath).then(resolve, reject)
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`))
        const ct = (res.headers['content-type'] ?? '') as string
        let ext = '.jpg'
        if (ct.includes('png')) ext = '.png'
        else if (ct.includes('webp')) ext = '.webp'
        else if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg'
        else if (ct.includes('gif')) ext = '.gif'
        else if (ct.includes('avif')) ext = '.avif'
        // Some image hosts respond with text/html on error pages — skip those
        if (ct.startsWith('text/') || ct.startsWith('application/json')) {
          return reject(new Error(`bad content-type: ${ct}`))
        }
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const outPath = `${basePath}${ext}`
          const buf = Buffer.concat(chunks)
          // Sanity check: real images are usually > 1 KB
          if (buf.length < 1024) return reject(new Error(`tiny payload: ${buf.length} bytes`))
          writeFile(outPath, buf)
            .then(() => resolve(outPath))
            .catch(reject)
        })
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
  })
}

async function processUnit(
  unit: Unit,
  factionName: string,
  force: boolean,
): Promise<{ status: 'ok' | 'skip' | 'fail'; reason?: string; relPath?: string }> {
  if (!force) {
    const existing = existingForId(unit.id)
    if (existing) {
      return { status: 'skip', relPath: `/heroes/${path.basename(existing)}` }
    }
  }
  const query = `Age of Sigmar ${factionName} ${unit.name} miniature`
  let candidates: string[] = []
  try {
    candidates = await searchDuckDuckGo(query)
  } catch (e) {
    return { status: 'fail', reason: `search: ${e instanceof Error ? e.message : String(e)}` }
  }
  if (candidates.length === 0) return { status: 'fail', reason: 'no results' }

  const basePath = path.join(OUT_DIR, unit.id)
  const lastReasons: string[] = []
  for (const url of candidates.slice(0, 5)) {
    try {
      const saved = await downloadImage(url, basePath)
      return { status: 'ok', relPath: `/heroes/${path.basename(saved)}` }
    } catch (e) {
      lastReasons.push(e instanceof Error ? e.message : String(e))
    }
  }
  return { status: 'fail', reason: lastReasons.join(' | ') }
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
  const delayMs = values.delayMs ? parseInt(values.delayMs as string, 10) : 1200

  console.error(`[${faction.name}] ${slice.length} units (start=${start}, limit=${limit ?? 'all'})`)

  let ok = 0, skip = 0, fail = 0
  for (let i = 0; i < slice.length; i++) {
    const u = slice[i]!
    process.stderr.write(`[${i + 1}/${slice.length}] ${u.name} ... `)
    const r = await processUnit(u, faction.name, force)
    if (r.status === 'ok') {
      ok++
      u.art = r.relPath
      process.stderr.write(`OK ${r.relPath}\n`)
    } else if (r.status === 'skip') {
      skip++
      u.art = u.art ?? r.relPath
      process.stderr.write(`skip (exists)\n`)
    } else {
      fail++
      process.stderr.write(`FAIL ${r.reason}\n`)
    }
    // Persist after each unit so a crash doesn't lose progress
    await writeFile(jsonPath, JSON.stringify(faction, null, 2) + '\n', 'utf-8')
    if (i < slice.length - 1) await delay(delayMs + Math.random() * 600)
  }

  console.error(`\n=== ${faction.name} done — OK=${ok} skip=${skip} fail=${fail} ===`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
