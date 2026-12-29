// Smoke test the local mesm-tts deployment on :8080
import { writeFile, mkdir } from 'node:fs/promises'
const B = 'http://127.0.0.1:8080'
await mkdir('out', { recursive: true })

// wait for server
let up = false
for (let i = 0; i < 30 && !up; i++) { try { const r = await fetch(B + '/api'); up = r.ok; if (up) console.log('/api', r.status, (await r.text()).replace(/\s+/g, ' ')) } catch { await new Promise((r) => setTimeout(r, 300)) } }
if (!up) { console.log('server not up'); process.exit(1) }

for (const p of ['/', '/web/demo.html', '/web/v3/example.html', '/voices.json', '/web/tts-worker.mjs', '/web/v3/models/v3.pdn', '/web/v3/engine/pdn_r.wasm', '/web/v2/frontend/lex/g000.txt', '/web/voices/edwin.pdn', '/api/voices']) {
  const r = await fetch(B + p, { redirect: 'manual' })
  const buf = await r.arrayBuffer()
  console.log(String(r.status).padEnd(4), (r.headers.get('content-type') || '').padEnd(32), String(buf.byteLength).padStart(9), p, r.headers.get('location') || '')
}

const cases = [
  { text: 'Hello from the deployed mesm-tts server. This is Heart v3.', voice: 'heart', model: 'v3' },
  { text: 'This is the fastest and tiniest voice.', voice: 'heart', model: 'v4' },
  { text: 'Good evening. Shall we begin?', voice: 'edwin' },
  { text: 'Your text never leaves this tab.', voice: 'hadley' },
  { text: 'Give me a headline, and I will make it sound important.', voice: 'miles' },
  { text: 'Hello again from the legacy v2 engine.', voice: 'heart', model: 'v2g' },
]
for (const c of cases) {
  const t = performance.now()
  const r = await fetch(B + '/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) })
  const buf = Buffer.from(await r.arrayBuffer())
  const name = `out/api-${c.voice}-${c.model || 'default'}.wav`
  if (r.ok) await writeFile(name, buf)
  console.log(r.status, (c.voice + '/' + (c.model || '')).padEnd(14), 'wav bytes', buf.length, 'sec', r.headers.get('x-audio-seconds'), 'synth ms', r.headers.get('x-synth-ms'), 'rtf', r.headers.get('x-realtime-factor') + 'x', 'load ms', r.headers.get('x-load-ms'), 'build', r.headers.get('x-engine-build'), '| wall', Math.round(performance.now() - t) + 'ms', r.ok ? '' : buf.toString().slice(0, 200))
}
// error handling
for (const [q, init] of [['/api/tts', {}], ['/api/tts?text=hi&voice=nobody', {}], ['/api/tts?text=hi&voice=heart&model=zzz', {}], ['/api/tts?text=hi&voice=heart&speed=9', {}], ['/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' }]]) {
  const r = await fetch(B + q, init)
  console.log('err case', r.status, (await r.text()).slice(0, 120))
}
// GET endpoint + download header
const g = await fetch(B + '/api/tts?text=Hello%20world&voice=heart&model=v3&download=1')
console.log('GET tts', g.status, g.headers.get('content-type'), g.headers.get('content-disposition'), g.headers.get('content-length'))
