// Download the files needed to run mesm-tts Heart v3 from the HF mirror into mesm-tts/
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const BASE = 'https://hf-mirror.com/mesmertech/mesm-tts/resolve/main/'
const files = [
  'web/v3/engine/pdn.mjs',
  'web/v3/engine/pdn.wasm',
  'web/v3/engine/pdn_r.wasm',
  'web/v3/frontend/espeak_chain.mjs',
  'web/v3/frontend/kokoro-phonemize.mjs',
  'web/v3/frontend/misaki.js',
  'web/v3/frontend/misaki_lite.mjs',
  'web/v3/frontend/plx2.mjs',
  'web/v3/frontend/plx2_nn.wasm',
  'web/v3/frontend/tokenizer.json',
  'web/v3/frontend/tokenizer.mjs',
  'web/v3/frontend/us.plx2',
  'web/v3/models/v3.pdn',
  'web/v3/models/v4.pdn',
  'web/v3/models/v2g_v3.pdn',
  'web/v3/example.html',
  'web/v3/player.mjs',
  'web/v3/player-worklet.js',
  'web/v3/paradee-worker.mjs',
]

let ok = 0
for (const f of files) {
  const dest = 'mesm-tts/' + f
  await mkdir(dirname(dest), { recursive: true })
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(BASE + f, { signal: AbortSignal.timeout(60000) })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const buf = Buffer.from(await r.arrayBuffer())
      await writeFile(dest, buf)
      console.log('ok', String(buf.length).padStart(9), f)
      ok++
      break
    } catch (e) {
      console.log('retry', f, e.message)
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
}
console.log('downloaded', ok, '/', files.length)
