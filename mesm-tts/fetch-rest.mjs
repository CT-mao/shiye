// Download the whole web/ bundle (+ voices.json) listed in cache/mesm-files.json from hf-mirror.
import { mkdir, writeFile, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { readFileSync } from 'node:fs'

const BASE = 'https://hf-mirror.com/mesmertech/mesm-tts/resolve/main/'
const list = JSON.parse(readFileSync('../cache/mesm-files.json', 'utf8'))
const wanted = list.filter(([, p]) => p.startsWith('web/') || p === 'voices.json').map(([, p]) => p)
const exists = async (p) => { try { await stat(p); return true } catch { return false } }

const queue = []
for (const p of wanted) if (!(await exists(p))) queue.push(p)
console.log('total', wanted.length, 'missing', queue.length)

let ok = 0, fail = 0, bytes = 0
const CONC = Number(process.env.CONC || 8)
const GAP = Number(process.env.GAP || 0)
async function worker() {
  for (;;) {
    const p = queue.shift()
    if (!p) return
    await mkdir(dirname(p), { recursive: true }).catch(() => {})
    let done = false
    for (let attempt = 1; attempt <= 6 && !done; attempt++) {
      try {
        const r = await fetch(BASE + p, { signal: AbortSignal.timeout(60000) })
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const buf = Buffer.from(await r.arrayBuffer())
        await writeFile(p, buf)
        ok++; bytes += buf.length; done = true
        if (GAP) await new Promise((r) => setTimeout(r, GAP))
        if (ok % 50 === 0) console.log('progress', ok, '/', queue.length + ok, (bytes / 1048576).toFixed(1) + ' MB')
      } catch (e) {
        if (attempt === 6) { fail++; console.log('FAIL', p, e.message) }
        else await new Promise((r) => setTimeout(r, 4000 * attempt))
      }
    }
  }
}
await Promise.all(Array.from({ length: CONC }, worker))
console.log('done ok', ok, 'fail', fail, 'bytes', (bytes / 1048576).toFixed(1) + ' MB')
