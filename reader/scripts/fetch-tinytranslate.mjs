// Download the TinyTranslate (Apache-2.0) offline zh -> en translation assets into reader/public/tt.
//   node reader/scripts/fetch-tinytranslate.mjs
// The files are not committed (see .gitignore); the app build copies them into app/dist/tt so the APK / IPA
// can translate Chinese articles without any model server. Only the zh -> en direction is fetched:
//   tinytranslate.wasm (SIMD, ~10x faster) + tinytranslate-scalar.wasm (fallback for old WebViews)
//   core.ttpack.gz + zh.ttpack.gz + zh_in.ttpack.gz + en.ttpack.gz + en_out.ttpack.gz  (~47 MB)
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setDefaultResultOrder } from 'node:dns'

// Node's fetch often stalls on IPv6-first DNS (raw.githubusercontent.com); prefer IPv4.
setDefaultResultOrder('ipv4first')

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'reader', 'public', 'tt')
const REPO = 'https://raw.githubusercontent.com/dkaraush/tinytranslate/main'

export const TT_FILES = [
  ['web/tinytranslate.wasm', 'tinytranslate.wasm', 573742],
  ['web/tinytranslate-scalar.wasm', 'tinytranslate-scalar.wasm', 447901],
  ['models/core.ttpack.gz', 'core.ttpack.gz', 25417297],
  ['models/zh.ttpack.gz', 'zh.ttpack.gz', 3374439],
  ['models/zh_in.ttpack.gz', 'zh_in.ttpack.gz', 7000540],
  ['models/en.ttpack.gz', 'en.ttpack.gz', 3379341],
  ['models/en_out.ttpack.gz', 'en_out.ttpack.gz', 7479962],
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const mb = (n) => (n / 1024 / 1024).toFixed(1) + ' MB'

async function download(remote, name, expected) {
  const dest = join(OUT, name)
  if (existsSync(dest) && statSync(dest).size === expected) {
    console.log(`✓ ${name} (${mb(expected)})`)
    return
  }
  const tmp = dest + '.part'
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp)
      const r = await fetch(`${REPO}/${remote}`, { signal: AbortSignal.timeout(180000) })
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`)
      await pipeline(Readable.fromWeb(r.body), createWriteStream(tmp))
      const size = statSync(tmp).size
      if (size !== expected) throw new Error(`size ${size} != ${expected}`)
      renameSync(tmp, dest)
      console.log(`✓ ${name} (${mb(size)})`)
      return
    } catch (e) {
      console.warn(`  ${name} attempt ${attempt} failed: ${e.message}`)
      await sleep(1500 * attempt)
    }
  }
  throw new Error(`failed to download ${name}`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(OUT, { recursive: true })
  for (const [remote, name, expected] of TT_FILES) await download(remote, name, expected)
  console.log(`TinyTranslate zh -> en assets ready in ${OUT}`)
}
