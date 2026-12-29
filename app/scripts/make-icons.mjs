// Generate the launcher icons from the brand mark used in the page itself (the .brand-mark <svg> in
// reader/public/index.html): a warm terracotta tile with the open book and its four text lines.
//   node scripts/make-icons.mjs            (needs Chrome / Chromium: CHROME, or the default place for this OS, or PATH)
// Writes Android mipmaps (legacy, round, adaptive foreground), the adaptive icon XML (background gradient drawable +
// monochrome layer) and, when app/ios exists, the iOS AppIcon set.
// reader/public/favicon.svg carries the same mark (same gradient, white strokes).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const RES = join(APP, 'android', 'app', 'src', 'main', 'res')
// Chrome / Chromium: CHROME overrides; otherwise the usual install locations for this OS, then PATH.
function findChrome() {
  const candidates = process.env.CHROME ? [process.env.CHROME] : []
  if (process.platform === 'win32') {
    candidates.push('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe')
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser')
  }
  candidates.push('google-chrome', 'chromium', 'chromium-browser', 'chrome') // looked up on PATH
  for (const c of candidates) {
    if (c.includes('/') || c.includes('\\')) {
      if (existsSync(c)) return c
    } else if (spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0) {
      return c
    }
  }
  return null
}
const CHROME = findChrome()
if (!CHROME) {
  console.error('Chrome / Chromium not found — set CHROME to the browser executable')
  process.exit(1)
}
console.log('browser:', CHROME)
// Warm terracotta gradient that sits between the old dark brick (#b4482c) and the earlier neon orange (#ff7a2f):
// amber-orange → orange → deep coral. Saturated enough to stay "鲜明" on the home screen, soft enough not to clash
// with the paper theme in light or dark mode. Keep in sync with the .brand-mark gradient in index.html and favicon.svg.
const STOPS = [
  [0, '#e07a3a'],
  [0.55, '#d66534'],
  [1, '#c44e2f'],
]
const BG_MID = '#d66534'
const INK = '#ffffff'
const tmp = mkdtempSync(join(tmpdir(), 'shiye-icons-'))

// The page's mark, copied from reader/public/index.html so the launcher icon can never drift from it.
// Only the glyph group is taken (the tile is drawn here, with the gradient); its own 32 × 32 coordinates:
// the book spans x 3.8–28.2, y 8.2–24.6 (centre 16, 16.35).
const INDEX = join(APP, '..', 'reader', 'public', 'index.html')
const pageHtml = existsSync(INDEX) ? readFileSync(INDEX, 'utf8') : ''
// The page, the favicon and the launcher icon must show the same tile: refuse to draw icons from a drifted gradient.
const pageStops = [...pageHtml.matchAll(/stop-color="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()).join(',')
const wantStops = STOPS.map(([, c]) => c.toLowerCase()).join(',')
if (pageStops !== wantStops) {
  console.error(`brand gradient mismatch: index.html has [${pageStops}], make-icons.mjs has [${wantStops}] — update one of them first`)
  process.exit(1)
}
const found = pageHtml.match(/<g class="brand-glyph"[\s\S]*?<\/g>/)
if (!found) {
  console.error(`brand glyph not found in ${INDEX} — nothing to draw`)
  process.exit(1)
}
const MARK = found[0]
  .replace(/stroke="currentColor"/g, `stroke="${INK}"`)
  .replace(/stroke="#fff"/g, `stroke="${INK}"`)
const CX = 16
const CY = 16.35

const stops = STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')

const svg = ({ size, kind }) => {
  if (kind === 'foreground') {
    // adaptive icon foreground: 108 dp canvas, the mark scaled to stay inside the 66 dp safe circle
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108"><g transform="translate(54,54) scale(2.05) translate(${-CX},${-CY})">${MARK}</g></svg>`
  }
  if (kind === 'ios') {
    // opaque full-bleed square; iOS applies its own rounded mask
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient></defs><rect width="32" height="32" fill="url(#bg)"/><g transform="translate(16,16) scale(0.92) translate(${-CX},${-CY})">${MARK}</g></svg>`
  }
  const r = kind === 'round' ? size / 2 : size * 0.22
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient></defs><rect width="${size}" height="${size}" rx="${r}" ry="${r}" fill="url(#bg)"/><g transform="translate(${size / 2},${size / 2}) scale(${(size / 32) * 0.92}) translate(${-CX},${-CY})">${MARK}</g></svg>`
}

const render = (out, size, kind) => {
  const html = join(tmp, 'icon.html')
  writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}</style></head><body>${svg({ size, kind })}</body></html>`)
  const r = spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', `--window-size=${size},${size}`, `--screenshot=${out}`, pathToFileURL(html).href], { stdio: 'ignore' })
  if (r.status !== 0 || !existsSync(out)) throw new Error(`chrome failed for ${out}`)
  mkdirSync(dirname(out), { recursive: true })
  console.log('  wrote', out.slice(APP.length + 1), `${size}×${size}`)
}

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
if (existsSync(RES)) {
  for (const [d, k] of Object.entries(DENSITIES)) {
    const dir = join(RES, `mipmap-${d}`)
    render(join(dir, 'ic_launcher.png'), Math.round(48 * k), 'square')
    render(join(dir, 'ic_launcher_round.png'), Math.round(48 * k), 'round')
    render(join(dir, 'ic_launcher_foreground.png'), Math.round(108 * k), 'foreground')
  }
  // Adaptive icon (API 26+): gradient background drawable, the book as foreground, and the same glyph as the
  // monochrome layer so launchers with themed icons draw a clean book instead of tinting a dark square.
  writeFileSync(
    join(RES, 'drawable', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="0"
                android:startY="0"
                android:endX="108"
                android:endY="108">
                <item android:color="${STOPS[0][1].toUpperCase()}" android:offset="${STOPS[0][0]}" />
                <item android:color="${STOPS[1][1].toUpperCase()}" android:offset="${STOPS[1][0]}" />
                <item android:color="${STOPS[2][1].toUpperCase()}" android:offset="${STOPS[2][0]}" />
            </gradient>
        </aapt:attr>
    </path>
</vector>
`,
  )
  for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    writeFileSync(
      join(RES, 'mipmap-anydpi-v26', name),
      `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`,
    )
  }
  const colors = join(RES, 'values', 'ic_launcher_background.xml')
  if (existsSync(colors)) writeFileSync(colors, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG_MID}</color>\n</resources>\n`)
} else {
  console.log('android/ not found — skipped Android mipmaps')
}

// iOS: one 1024 px icon (opaque; iOS applies its own mask). Xcode 14+ accepts a single-size set.
const IOS_SET = join(APP, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset')
if (existsSync(join(APP, 'ios'))) {
  mkdirSync(IOS_SET, { recursive: true })
  render(join(IOS_SET, 'AppIcon-1024.png'), 1024, 'ios')
  writeFileSync(
    join(IOS_SET, 'Contents.json'),
    JSON.stringify({ images: [{ filename: 'AppIcon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }, null, 2) + '\n',
  )
} else {
  console.log('ios/ not found — skipped iOS AppIcon (run `npm run ios:add`, then this script again)')
}

rmSync(tmp, { recursive: true, force: true })
