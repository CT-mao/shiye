// mesm-tts local deployment: static hosting for the official browser demo + a small TTS HTTP API.
//   node server.mjs [--port 8787] [--host 0.0.0.0]
//   GET  /                      -> redirect to /web/demo.html (official 10-voice demo)
//   GET  /web/demo.html         -> official demo (all 10 voices, in-browser WASM)
//   GET  /web/v3/example.html   -> minimal Heart v3 example
//   GET  /api/voices            -> voice list
//   GET  /api/tts?text=...&voice=heart&model=v3&speed=1   -> audio/wav
//   POST /api/tts {text, voice?, model?, speed?}          -> audio/wav
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)))
const args = process.argv.slice(2)
const arg = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt }
const PORT = Number(arg('port', process.env.PORT || 8787))
const HOST = arg('host', process.env.HOST || '0.0.0.0')

const { voices } = JSON.parse(readFileSync(join(ROOT, 'voices.json'), 'utf8'))
const SAMPLE_RATE = 24000

// ---------- TTS engines (cached, LRU of 3) ----------
const engines = new Map()
async function getEngine(voiceId, model) {
  const v = voices[voiceId]
  if (!v) throw Object.assign(new Error(`unknown voice "${voiceId}"; one of: ${Object.keys(voices).join(', ')}`), { status: 400 })
  let key, loader
  if (v.engine === 'paradee') {
    const m = model || v.v3_default_model || v.default_model
    if (v.v3_models && m in v.v3_models) {
      key = `${voiceId}:${m}`
      loader = async () => {
        const { loadParadee } = await import('./web/v3/paradee.mjs')
        const tts = await loadParadee({ model: m, int8: 2 })
        return { tts, label: `${v.name} ${m}`, gainDb: v.gain_db, join: null }
      }
    } else if (v.models && m in v.models) {
      key = `${voiceId}:${m}`
      loader = async () => {
        const { loadParadee } = await import('./web/v2/paradee.mjs')
        const tts = await loadParadee({ model: m, espeak: async () => ({ phonemize: async (t) => t }) })
        return { tts, label: `${v.name} ${m}`, gainDb: v.gain_db, join: null }
      }
    } else {
      throw Object.assign(new Error(`unknown model "${m}" for ${voiceId}; one of: ${[...Object.keys(v.v3_models || {}), ...Object.keys(v.models || {})].join(', ')}`), { status: 400 })
    }
  } else {
    key = `${voiceId}`
    loader = async () => {
      const { loadParadee, relaxedSimdSupported } = await import('./web/pv/pv.mjs')
      const relaxed = relaxedSimdSupported()
      const bytes = new Uint8Array(readFileSync(join(ROOT, v.pdn)))
      const tts = await loadParadee({
        model: bytes,
        base: new URL('./web/v2/', import.meta.url).href,
        relaxed,
        wasm: join(ROOT, 'web/pv/engine', relaxed ? 'pdn_r.wasm' : 'pdn.wasm'),
        join: v.join,
        espeak: async () => ({ phonemize: async (t) => t }),
      })
      return { tts, label: v.name, gainDb: v.gain_db, join: v.join }
    }
  }
  if (engines.has(key)) { const e = engines.get(key); engines.delete(key); engines.set(key, e); return e }
  const e = await loader()
  engines.set(key, e)
  while (engines.size > 3) engines.delete(engines.keys().next().value)
  return e
}

function encodeWav(y, gainDb) {
  const g = 10 ** ((gainDb || 0) / 20)
  const wav = Buffer.alloc(44 + 2 * y.length)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 2 * y.length, 4); wav.write('WAVE', 8)
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(SAMPLE_RATE, 24); wav.writeUInt32LE(2 * SAMPLE_RATE, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(2 * y.length, 40)
  for (let i = 0; i < y.length; i++) {
    const s = y[i] * g, a = Math.abs(s)
    const v = a <= 0.9 ? s : Math.sign(s) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1))
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + 2 * i)
  }
  return wav
}

async function synthesize({ text, voice = 'heart', model, speed = 1 }) {
  if (typeof text !== 'string' || !text.trim()) throw Object.assign(new Error('missing "text"'), { status: 400 })
  if (text.length > 20000) throw Object.assign(new Error('text too long (max 20000 chars)'), { status: 400 })
  const sp = Number(speed)
  if (!(sp >= 0.5 && sp <= 2)) throw Object.assign(new Error('speed must be between 0.5 and 2'), { status: 400 })
  const t0 = performance.now()
  const { tts, label, gainDb } = await getEngine(voice, model)
  const loadMs = performance.now() - t0
  const t1 = performance.now()
  const y = await tts.synth(text, { speed: sp })
  const ms = performance.now() - t1
  const seconds = y.length / tts.sampleRate
  return { wav: encodeWav(y, gainDb), label, seconds, ms, loadMs, build: tts.info.build }
}

// ---------- static files ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon',
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname)
  let file = normalize(join(ROOT, rel))
  if (!file.startsWith(ROOT + sep) && file !== ROOT) { res.writeHead(403); return res.end('forbidden') }
  let st
  try { st = await stat(file) } catch { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found') }
  if (st.isDirectory()) { file = join(file, 'index.html'); try { st = await stat(file) } catch { res.writeHead(404); return res.end('not found') } }
  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream'
  const headers = { 'content-type': type, 'content-length': st.size, 'cache-control': 'public, max-age=3600' }
  // brotli/gzip precompressed not needed; wasm + pdn are served raw
  res.writeHead(200, headers)
  if (req.method === 'HEAD') return res.end()
  const { createReadStream } = await import('node:fs')
  createReadStream(file).pipe(res)
}

// ---------- server ----------
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const p = url.pathname
  try {
    if (p === '/api/voices') {
      const list = Object.entries(voices).map(([id, v]) => ({
        id, name: v.name, gender: v.gender, accent: v.accent, tag: v.tag, engine: v.engine === 'paradee' ? 'heart (paradee)' : 'phonon (pv)',
        models: v.engine === 'paradee' ? [...Object.keys(v.v3_models || {}), ...Object.keys(v.models || {})] : undefined,
        defaultModel: v.engine === 'paradee' ? (v.v3_default_model || v.default_model) : undefined,
      }))
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' })
      return res.end(JSON.stringify(list, null, 2))
    }
    if (p === '/api/tts') {
      if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' }); return res.end() }
      let params
      if (req.method === 'POST') {
        let body = ''
        for await (const chunk of req) { body += chunk; if (body.length > 1e6) throw Object.assign(new Error('body too large'), { status: 413 }) }
        const ct = req.headers['content-type'] || ''
        if (ct.includes('application/x-www-form-urlencoded')) params = Object.fromEntries(new URLSearchParams(body))
        else { try { params = JSON.parse(body || '{}') } catch { throw Object.assign(new Error('invalid JSON body'), { status: 400 }) } }
      } else if (req.method === 'GET') {
        params = Object.fromEntries(url.searchParams)
      } else { res.writeHead(405); return res.end('method not allowed') }

      const r = await synthesize(params)
      const headers = {
        'content-type': 'audio/wav', 'content-length': r.wav.length, 'access-control-allow-origin': '*',
        'x-voice': encodeURIComponent(r.label), 'x-audio-seconds': r.seconds.toFixed(2), 'x-synth-ms': r.ms.toFixed(0),
        'x-realtime-factor': (r.seconds * 1000 / r.ms).toFixed(0), 'x-load-ms': r.loadMs.toFixed(0), 'x-engine-build': r.build,
        'cache-control': 'no-store',
      }
      if (params.download) headers['content-disposition'] = `attachment; filename="mesm-tts-${encodeURIComponent(params.voice || 'heart')}.wav"`
      res.writeHead(200, headers)
      return res.end(r.wav)
    }
    if (p === '/' || p === '/index.html') { res.writeHead(302, { location: '/web/demo.html' }); return res.end() }
    if (p === '/api') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
      return res.end(JSON.stringify({ name: 'mesm-tts', demo: '/web/demo.html', example: '/web/v3/example.html', voices: '/api/voices', tts: 'GET|POST /api/tts {text, voice?, model?, speed?} -> audio/wav' }, null, 2))
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end('method not allowed') }
    await serveStatic(req, res, p)
  } catch (e) {
    const status = e.status || 500
    if (status >= 500) console.error('[500]', req.method, p, e)
    if (!res.headersSent) res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' })
    res.end(JSON.stringify({ error: e.message }))
  }
})

server.listen(PORT, HOST, () => {
  console.log(`mesm-tts server listening on http://localhost:${PORT}`)
  console.log(`  demo:     http://localhost:${PORT}/web/demo.html`)
  console.log(`  example:  http://localhost:${PORT}/web/v3/example.html`)
  console.log(`  api:      GET|POST http://localhost:${PORT}/api/tts?text=Hello&voice=heart&model=v3`)
  console.log(`  root:     ${ROOT}`)
})
