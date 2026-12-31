// Offline Chinese -> English translation worker for 拾页.
// Uses TinyTranslate (Apache-2.0, https://github.com/dkaraush/tinytranslate): scalar WASM + zh->en packs.
// Files live in /tt/ (reader/public/tt on desktop, app/dist/tt in the app) and are loaded on first use.
// Protocol:
//   in:  { type: 'translate', id, texts: string[] }
//   out: { type: 'progress', phase, file, loaded, total } / { type: 'ready' }
//        { type: 'line', id, index, text } / { type: 'done', id } / { type: 'error', id, message }
let wasm = null
let mem = null
let corePtr = 0
let trPtr = 0
let loading = null
const packs = {}
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function str(p) {
  if (!p) return ''
  let e = p
  while (mem[e]) e++
  return decoder.decode(mem.subarray(p, e))
}

async function gunzip(raw) {
  if (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持解压离线模型')
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  }
  return raw // host already decompressed it (some local servers send Content-Encoding: gzip)
}

async function fetchFile(name, label) {
  // Android's asset packager stores *.gz assets decompressed and drops the .gz suffix
  // (core.ttpack.gz -> core.ttpack), so fall back to the bare .ttpack name when the .gz is missing.
  const candidates = name.endsWith('.gz') ? [name, name.slice(0, -3)] : [name]
  let res = null
  let status = 0
  let netErr = false
  for (const c of candidates) {
    try {
      const r = await fetch('/tt/' + c)
      if (r.ok) {
        res = r
        break
      }
      status = r.status
    } catch {
      netErr = true
    }
  }
  if (!res) {
    if (status) throw new Error(`无法读取离线模型 ${name}（HTTP ${status}）`)
    if (netErr) throw new Error(`无法读取离线模型 ${name}，请检查模型文件是否已下载`)
    throw new Error(`无法读取离线模型 ${name}（HTTP ${status || 404}）`)
  }
  const total = Number(res.headers.get('content-length')) || 0
  if (!res.body || typeof res.body.getReader !== 'function') return new Uint8Array(await res.arrayBuffer())
  const reader = res.body.getReader()
  const chunks = []
  let loaded = 0
  let last = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    const now = Date.now()
    if (now - last > 150) {
      last = now
      postMessage({ type: 'progress', phase: '下载', file: label, loaded, total })
    }
  }
  const out = new Uint8Array(loaded)
  let off = 0
  for (const c of chunks) {
    out.set(c, off)
    off += c.length
  }
  return out
}

function put(bytes) {
  const p = wasm.tinytranslate_alloc(bytes.length)
  if (!p) throw new Error('离线翻译模型内存不足')
  mem = new Uint8Array(wasm.memory.buffer)
  mem.set(bytes, p)
  return [p, bytes.length]
}

function free([p, n]) {
  if (p) wasm.tinytranslate_dealloc(p, n)
}

async function ensureLoaded() {
  if (wasm && trPtr) return
  if (loading) return loading
  loading = (async () => {
    if (!wasm) {
      postMessage({ type: 'progress', phase: '加载', file: 'WASM', loaded: 0, total: 0 })
      let mod = null
      try {
        const simd = await fetchFile('tinytranslate.wasm', 'WASM')
        if (WebAssembly.validate(simd)) mod = new WebAssembly.Module(simd)
      } catch {}
      if (!mod) {
        const scalar = await fetchFile('tinytranslate-scalar.wasm', 'WASM')
        mod = new WebAssembly.Module(scalar)
      }
      const ex = new WebAssembly.Instance(mod, {}).exports
      wasm = ex
      mem = new Uint8Array(ex.memory.buffer)
    }
    const loadPack = async (name, label) => {
      if (packs[name]) return packs[name]
      const raw = await fetchFile(name, label)
      postMessage({ type: 'progress', phase: '解压', file: label, loaded: 0, total: 0 })
      const bytes = await gunzip(raw)
      packs[name] = bytes
      return bytes
    }
    const core = await loadPack('core.ttpack.gz', 'core')
    const zh = await loadPack('zh.ttpack.gz', 'zh')
    const zhIn = await loadPack('zh_in.ttpack.gz', 'zh_in')
    const en = await loadPack('en.ttpack.gz', 'en')
    const enOut = await loadPack('en_out.ttpack.gz', 'en_out')
    mem = new Uint8Array(wasm.memory.buffer)
    if (!corePtr) {
      postMessage({ type: 'progress', phase: '加载', file: 'core', loaded: 0, total: 0 })
      const a = put(core)
      const err = wasm.tinytranslate_alloc(256)
      mem = new Uint8Array(wasm.memory.buffer)
      mem[err] = 0
      const c = wasm.tinytranslate_core_load(a[0], a[1], err, 256)
      const msg = c ? '' : str(err)
      free(a)
      wasm.tinytranslate_dealloc(err, 256)
      if (!c) throw new Error(msg || '离线翻译核心加载失败')
      corePtr = c
      delete packs['core.ttpack.gz']
    }
    if (!trPtr) {
      postMessage({ type: 'progress', phase: '加载', file: 'zh->en', loaded: 0, total: 0 })
      const a = put(zh)
      const b = put(zhIn)
      const c = put(en)
      const d = put(enOut)
      const err = wasm.tinytranslate_alloc(256)
      mem = new Uint8Array(wasm.memory.buffer)
      mem[err] = 0
      const tr = wasm.tinytranslate_load(corePtr, a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1], err, 256)
      const msg = tr ? '' : str(err)
      free(a)
      free(b)
      free(c)
      free(d)
      wasm.tinytranslate_dealloc(err, 256)
      if (!tr) throw new Error(msg || '离线翻译模型加载失败')
      trPtr = tr
      for (const k of Object.keys(packs)) delete packs[k]
    }
    postMessage({ type: 'ready' })
  })()
  try {
    await loading
  } finally {
    loading = null
  }
}

function translateOne(text) {
  const inp = put(encoder.encode(text))
  try {
    const stream = wasm.tinytranslate_stream_new(trPtr, inp[0], inp[1], 0, 4, 0)
    if (!stream) throw new Error('无法开始离线翻译')
    let last = ''
    try {
      for (;;) {
        const p = wasm.tinytranslate_stream_next(stream)
        if (!p) break
        mem = new Uint8Array(wasm.memory.buffer)
        const txt = str(p)
        if (txt) last = txt
      }
    } finally {
      wasm.tinytranslate_stream_free(stream)
    }
    return last.trim()
  } finally {
    free(inp)
  }
}

self.onmessage = async (ev) => {
  const m = ev.data || {}
  if (m.type !== 'translate') return
  try {
    await ensureLoaded()
    for (let i = 0; i < m.texts.length; i++) {
      const text = String(m.texts[i] ?? '').trim()
      const out = text ? translateOne(text) : text
      postMessage({ type: 'line', id: m.id, index: i, text: out })
    }
    postMessage({ type: 'done', id: m.id })
  } catch (e) {
    postMessage({ type: 'error', id: m.id, message: String(e?.message || e) })
  }
}
