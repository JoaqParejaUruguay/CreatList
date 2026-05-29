// scripts/fetch-hero-images.ts
//
// Descarga la primera imagen de Google Image Search para cada hero del
// catálogo scripts/heroes.json y la guarda en public/heroes/<id>.<ext>.
//
// Uso:
//   npm install --save-dev playwright tsx
//   npx playwright install chromium
//   npm run fetch-images
//
// Notas:
// - Lanza Chromium visible (headless:false) por si Google muestra captcha y
//   tenés que resolverlo manualmente. El script espera y continúa solo.
// - Skipea heroes que ya tienen imagen en public/heroes/<id>.{jpg,png,webp,jpeg}.
// - Delay aleatorio 2–4s entre fetches para evitar rate-limit.

import { chromium, type Browser, type Page } from 'playwright'
import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import https from 'node:https'
import http from 'node:http'

interface Hero {
  id: string
  name: string
}

interface Summary {
  ok: string[]
  skipped: string[]
  failed: { id: string; reason: string }[]
}

const ROOT = process.cwd()
const HEROES_FILE = path.join(ROOT, 'scripts', 'heroes.json')
const OUTPUT_DIR = path.join(ROOT, 'public', 'heroes')

function nameToQuery(name: string): string {
  return name.replace(/\s+/g, '-')
}

function buildSearchUrl(name: string): string {
  const q = `Age+of+Sigmar+Stormcast+Eternals+${nameToQuery(name)}+miniature`
  return `https://www.google.com`
}

function existingForId(id: string): string | null {
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) {
    const p = path.join(OUTPUT_DIR, `${id}${ext}`)
    if (existsSync(p)) return p
  }
  return null
}

function downloadImage(url: string, basePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http
    const req = proto.get(
      url,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Referer: 'https://www.google.com/',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        timeout: 20000,
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          return downloadImage(res.headers.location, basePath).then(resolve, reject)
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode}`))
        }
        const ct = (res.headers['content-type'] ?? '') as string
        let ext = '.jpg'
        if (ct.includes('png')) ext = '.png'
        else if (ct.includes('webp')) ext = '.webp'
        else if (ct.includes('gif')) ext = '.gif'
        else if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg'
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const outPath = `${basePath}${ext}`
          writeFile(outPath, Buffer.concat(chunks))
            .then(() => resolve(outPath))
            .catch(reject)
        })
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy(new Error('timeout'))
    })
  })
}

async function dismissConsent(page: Page): Promise<void> {
  const candidates = [
    'button:has-text("Reject all")',
    'button:has-text("Accept all")',
    'button:has-text("I agree")',
    'button:has-text("Rechazar todo")',
    'button:has-text("Aceptar todo")',
  ]
  for (const sel of candidates) {
    try {
      const btn = await page.$(sel)
      if (btn) {
        await btn.click()
        await page.waitForTimeout(500)
        return
      }
    } catch {}
  }
}

async function extractFirstImgUrl(page: Page): Promise<string | null> {
  await page.waitForSelector('a[href*="/imgres"]', { timeout: 15000 })
  return await page.evaluate(() => {
    const link = document.querySelector('a[href*="/imgres"]')
    if (!link) return null
    const href = link.getAttribute('href') ?? ''
    const m = href.match(/[?&]imgurl=([^&]+)/)
    return m ? decodeURIComponent(m[1]) : null
  })
}

async function processHero(page: Page, hero: Hero, summary: Summary): Promise<void> {
  const existing = existingForId(hero.id)
  if (existing) {
    console.log(`✓ skip ${hero.id} (ya existe: ${path.basename(existing)})`)
    summary.skipped.push(hero.id)
    return
  }

  const url = buildSearchUrl(hero.name)
  console.log(`\n→ ${hero.id} :: ${url}`)

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await dismissConsent(page)
    const imgUrl = await extractFirstImgUrl(page)
    if (!imgUrl) {
      console.log('  ✗ sin imgurl')
      summary.failed.push({ id: hero.id, reason: 'no imgurl' })
      return
    }
    console.log(`  url: ${imgUrl.slice(0, 120)}${imgUrl.length > 120 ? '…' : ''}`)
    const basePath = path.join(OUTPUT_DIR, hero.id)
    const saved = await downloadImage(imgUrl, basePath)
    console.log(`  ✓ ${path.basename(saved)}`)
    summary.ok.push(hero.id)
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    console.log(`  ✗ error: ${reason}`)
    summary.failed.push({ id: hero.id, reason })
  }
}

async function main(): Promise<void> {
  const raw = await readFile(HEROES_FILE, 'utf-8')
  const HEROES = JSON.parse(raw) as Hero[]
  await mkdir(OUTPUT_DIR, { recursive: true })

  const browser: Browser = await chromium.launch({ headless: false })
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 900 },
    locale: 'en-US',
  })
  const page = await context.newPage()

  const summary: Summary = { ok: [], skipped: [], failed: [] }

  for (const hero of HEROES) {
    await processHero(page, hero, summary)
    await page.waitForTimeout(2000 + Math.random() * 2000)
  }

  await browser.close()

  console.log('\n=== Resumen ===')
  console.log(`✓ Descargados: ${summary.ok.length}`)
  if (summary.skipped.length) console.log(`↺ Saltados: ${summary.skipped.length}`)
  if (summary.failed.length) {
    console.log(`✗ Fallaron: ${summary.failed.length}`)
    for (const f of summary.failed) console.log(`  - ${f.id}: ${f.reason}`)
  }
  console.log('\nArchivos en public/heroes/')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
