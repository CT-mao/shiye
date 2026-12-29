// Download the mesm-tts web bundle (TTS engines, front-end data, 10 voices) + voices.json into mesm-tts/.
// The bundle is not stored in this repository (about 71 MB, third-party model card); CI and fresh checkouts run:
//   node mesm-tts/fetch-web.mjs
// Files come from https://huggingface.co/mesmertech/mesm-tts (HF_ENDPOINT overrides it, e.g. https://hf-mirror.com).
// web-files.json lists [size, path] for every file; freshly downloaded files are checked against that size.
// Existing non-empty files are kept as they are (a local Windows checkout has 6 path-patched files, see README-DEPLOY.md).
//   --force   download everything again (e.g. after a corrupted file)
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = dirname(fileURLToPath(import.meta.url))
const ENDPOINTS = [process.env.HF_ENDPOINT || 'https://huggingface.co', 'https://hf-mirror.com']
  .map((e) => e.replace(/\/+$/, ''))
  .filter((e, i, a) => a.indexOf(e) === i)
const REPO = '/mesmertech/mesm-tts/resolve/main/'
const FORCE = process.argv.includes('--force')
const CONC = Number(process.env.CONC || 8)

const list = JSON.parse(await readFile(join(DIR, 'web-files.json'), 'utf8'))
const exists = async (p) => {
  try {
    const s = await stat(p)
    return s.isFile() && s.size > 0
  } catch {
    return false
  }
}

const queue = []
for (const [size, rel] of list) {
  if (!FORCE && (await exists(join(DIR, rel)))) continue
  queue.push([size, rel])
}
console.log(`mesm-tts: ${list.length} files, ${list.length - queue.length} already present, ${queue.length} to download`)
const total = queue.length
let ok = 0
let fail = 0
let bytes = 0
let endpoint = ENDPOINTS[0]

async function download([size, rel]) {
  const dest = join(DIR, rel)
  await mkdir(dirname(dest), { recursive: true })
  let lastErr
  for (let attempt = 1; attempt <= 6; attempt++) {
    const base = ENDPOINTS[(attempt - 1) % ENDPOINTS.length]
    try {
      const r = await fetch(base + REPO + rel.split('/').map(encodeURIComponent).join('/'), {
        signal: AbortSignal.timeout(120000),
        headers: { 'user-agent': 'shiye-fetch-web' },
      })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const buf = Buffer.from(await r.arrayBuffer())
      if (size && buf.length !== size) throw new Error(`size ${buf.length} != ${size}`)
      await writeFile(dest, buf)
      ok++
      bytes += buf.length
      endpoint = base
      if (ok % 50 === 0) console.log(`  ${ok}/${total}  ${(bytes / 1048576).toFixed(1)} MB`)
      return
    } catch (e) {
      lastErr = e
      if (attempt < 6) await new Promise((r) => setTimeout(r, 1500 * attempt))
    }
  }
  fail++
  console.error(`FAIL ${rel}: ${lastErr?.message || lastErr}`)
}

const workers = Array.from({ length: Math.min(CONC, Math.max(1, queue.length)) }, async () => {
  for (;;) {
    const item = queue.shift()
    if (!item) return
    await download(item)
  }
})
await Promise.all(workers)
console.log(`mesm-tts: done, ${ok} downloaded (${(bytes / 1048576).toFixed(1)} MB) from ${endpoint}, ${fail} failed`)
if (fail) process.exit(1)
