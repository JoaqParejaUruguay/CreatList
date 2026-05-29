// Genera los assets PWA a partir de public/favicon.svg con sharp:
//   - pwa-192x192.png / pwa-512x512.png  -> íconos del manifest ("any")
//   - maskable-icon-512x512.png          -> ícono maskable (con zona segura)
//   - apple-touch-icon-180x180.png       -> ícono de "Añadir a inicio" en iOS (opaco)
//   - apple-splash-1170x2532.png         -> launch screen para iPhone 12/13/14 (390x844 @3x)
//
// Correr: node scripts/generate-pwa-assets.mjs
import sharp from 'sharp'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pub = join(root, 'public')
const svg = readFileSync(join(pub, 'favicon.svg'))

// Fondo = theme_color del manifest (#0f172a).
const BG = { r: 15, g: 23, b: 42, alpha: 1 }
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 }

async function renderLogo(size) {
  return sharp(svg, { density: 384 })
    .resize(size, size, { fit: 'contain', background: TRANSPARENT })
    .png()
    .toBuffer()
}

// Ícono cuadrado: logo centrado sobre fondo opaco, con padding (padRatio por lado).
async function icon(size, padRatio, out) {
  const logo = await renderLogo(Math.round(size * (1 - padRatio * 2)))
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(pub, out))
  console.log('✓', out)
}

// Splash centrado para un tamaño de pantalla físico.
async function splash(w, h, out) {
  const logo = await renderLogo(Math.round(Math.min(w, h) * 0.38))
  await sharp({ create: { width: w, height: h, channels: 4, background: BG } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(pub, out))
  console.log('✓', out)
}

await icon(192, 0.12, 'pwa-192x192.png')
await icon(512, 0.12, 'pwa-512x512.png')
await icon(512, 0.2, 'maskable-icon-512x512.png') // más padding = zona segura maskable
await icon(180, 0.14, 'apple-touch-icon-180x180.png')
await splash(1170, 2532, 'apple-splash-1170x2532.png') // iPhone 12 / 12 Pro / 13 / 13 Pro / 14

console.log('Listo.')
