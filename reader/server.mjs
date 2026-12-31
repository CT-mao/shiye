// 拾页 Shiyé — URL -> bilingual (zh/en) reading page -> spoken English.
//   node reader/server.mjs [--port 8081] [--host 0.0.0.0]
// Services:
//   GET  /                the reader app
//   GET  /api/config      translation models + TTS voices + active provider (Ollama or OpenAI-compatible)
//   GET|POST /api/settings           model provider settings (API key is never returned)
//   POST /api/settings/test          test local Ollama or the configured OpenAI-compatible endpoint
//   POST /api/read        {url, model?, refresh?, from?, count?} -> NDJSON stream (meta / progress / line / done / error)
//                         from: first line to translate (the next batch); count: lines per request (default 10)
//   GET|POST /api/tts     {text, voice?, model?, speed?} -> audio/wav
import { createServer } from 'node:http'
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchArticle, normalizeUrl } from './lib/extract.js'
import { listTranslateModels, pickDefaultModel, modelLabel, translateLines, DEFAULT_MODEL, BATCH_LINES, isProviderUnavailable } from './lib/translate.js'
import { loadSettings, publicSettings, saveSettings, openaiConfig, probeOpenAi, ollamaUrl, normalizeOllamaUrl, vocabLevel } from './lib/settings.js'
import { getLevels } from './lib/vocab-level.js'
import { synthesize, voiceList, SAMPLE_RATE } from './lib/tts.js'
import { lookupWord, generateExamples, getVocab, addVocab, removeVocab, getFavorites, addFavorite, removeFavorite, pickChatModel, removeWord } from './lib/words.js'
import { classifyLines, lookupRoot, getRootLibrary } from './lib/roots.js'
import { getDictInfo } from './lib/dict.js'
import { addHistory, listHistory, removeHistory, clearHistory } from './lib/history.js'
import { listSubscriptions, addSubscription, removeSubscription, refreshSubscriptions, markSubscriptionRead } from './lib/subscriptions.js'
import { streamChat, resolveChatTarget, buildChatMessages } from './lib/chat.js'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)))
const PUBLIC = join(ROOT, 'public')
const CACHE_DIR = join(ROOT, 'cache')

const args = process.argv.slice(2)
const arg = (name, dflt) => {
  const i = args.indexOf('--' + name)
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt
}
const PORT = Number(arg('port', process.env.PORT || 8081))
const HOST = arg('host', process.env.HOST || '0.0.0.0')

await loadSettings()

// ---------- cache ----------
const cacheKey = (model, url) => createHash('sha1').update(model + '|' + url).digest('hex')
const cachePath = (key) => join(CACHE_DIR, key + '.json')

async function readCache(key) {
  try {
    return JSON.parse(await readFile(cachePath(key), 'utf8'))
  } catch {
    return null
  }
}

async function writeCache(key, data) {
  await mkdir(CACHE_DIR, { recursive: true }).catch(() => {})
  await writeFile(cachePath(key), JSON.stringify(data)).catch(() => {})
}

// ---------- helpers ----------
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body) })
  res.end(body)
}

async function readBody(req, limit = 32 * 1024) {
  let size = 0
  let overflow = false
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) overflow = true
    if (!overflow) {
      chunks.push(chunk)
      continue
    }
    // Too large: keep draining (up to a hard cap) so the client can finish sending and read the 413
    // instead of getting a connection reset mid-upload.
    if (size > limit * 16) break
  }
  if (overflow) throw Object.assign(new Error('请求体过大'), { status: 413 })
  return Buffer.concat(chunks).toString('utf8')
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname)
  if (rel === '/' || rel === '') rel = '/index.html'
  const file = normalize(join(PUBLIC, rel))
  if (!file.startsWith(PUBLIC + sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end('forbidden')
  }
  let st
  try {
    st = await stat(file)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end('not found')
  }
  if (st.isDirectory()) {
    res.writeHead(404)
    return res.end('not found')
  }
  const headers = {
    'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'content-length': st.size,
    'cache-control': 'no-cache',
  }
  res.writeHead(200, headers)
  if (req.method === 'HEAD') return res.end()
  createReadStream(file).pipe(res)
}

// ---------- /api/read ----------
// {url, model?, refresh?, from?, count?}
// The first request (no `from`) fetches the article and translates the title + the first 10 lines.
// The page then asks for the next batch (from = index of the first untranslated line) whenever the
// reader scrolls near the end of what is translated, so a long article is never translated in one go.
// Everything translated so far is cached (untranslated lines are '' in the cache), so a half-done
// article resumes where it stopped. The stream ends with `done` carrying `next` (-1 when complete).
const MAX_BATCH_LINES = 50

async function handleRead(req, res) {
  let body
  try {
    body = JSON.parse((await readBody(req)) || '{}')
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.status ? e.message : '请求格式不正确' })
  }

  let url
  try {
    url = normalizeUrl(body.url)
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message })
  }

  // Offline translation: the page fetches + extracts here, then translates the lines locally with TinyTranslate.
  const offline = body.offline === true
  const ai = offline ? null : openaiConfig()
  let model
  let provider
  if (offline) {
    model = 'offline'
    provider = 'offline'
  } else if (ai) {
    model = ai.translateModel
    provider = 'openai'
  } else {
    const installed = await listTranslateModels()
    model = String(body.model || '').trim() || pickDefaultModel(installed)
    if (installed.length && !installed.includes(model)) {
      return sendJson(res, 400, { error: `Ollama 里没有模型 ${model}` })
    }
    provider = 'ollama'
  }

  const from = Number.isInteger(body.from) && body.from > 0 ? body.from : 0
  const count = Number.isInteger(body.count) && body.count > 0 ? Math.min(body.count, MAX_BATCH_LINES) : BATCH_LINES
  const firstOpen = from === 0
  const refresh = Boolean(body.refresh)
  // Keep existing Ollama cache files valid; OpenAI caches are namespaced by base URL + model.
  // A vocabulary level is part of the key, so switching the level re-translates the article.
  const lv = vocabLevel()
  const cacheModel = (offline ? 'offline' : ai ? `openai|${ai.baseUrl}|${model}` : model) + (lv !== 'off' ? `|level:${lv}` : '')
  const key = cacheKey(cacheModel, url)
  let cached = offline ? null : refresh ? null : await readCache(key)
  if (cached && (!Array.isArray(cached.lines) || !Array.isArray(cached.en) || cached.lines.length !== cached.en.length)) {
    cached = null
  }

  const ac = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) ac.abort()
  })

  const t0 = performance.now()
  let doc
  let en
  let titleEn = ''
  let cachedHit = false
  let extractMs = 0
  let translateMs = 0

  // Fetch and extract before sending headers, so network/extraction failures are proper HTTP errors.
  if (cached) {
    doc = cached
    en = cached.en.slice()
    titleEn = cached.titleEn || ''
    cachedHit = true
  } else {
    try {
      doc = await fetchArticle(url, { signal: ac.signal })
    } catch (e) {
      if (ac.signal.aborted) return
      return sendJson(res, e.status || 502, { error: e.message || '抓取失败' })
    }
    extractMs = doc.ms
    en = new Array(doc.lines.length).fill('')
  }
  const total = doc.lines.length
  const firstEmpty = () => en.findIndex((x) => !x)
  const translated = () => en.filter(Boolean).length
  const translatedBefore = translated()
  const isZh = doc.lang === 'zh'

  res.writeHead(200, {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    'x-accel-buffering': 'no',
    connection: 'keep-alive',
  })
  res.flushHeaders?.()

  const send = (ev) => {
    if (!ac.signal.aborted && !res.writableEnded) res.write(JSON.stringify(ev) + '\n')
  }

  const meta = {
    type: 'meta',
    provider,
    offline,
    batch: count,
    doc: {
      url: doc.url,
      finalUrl: doc.finalUrl,
      site: doc.site,
      title: doc.title,
      authors: doc.authors,
      publishedAt: doc.publishedAt,
      lang: doc.lang,
      lines: doc.lines,
      truncated: doc.truncated,
      nav: doc.nav || [],
      model,
    },
    cached: cachedHit,
  }

  const finish = (extra = {}) => {
    send({
      type: 'done',
      cached: cachedHit,
      provider,
      model,
      titleEn,
      next: firstEmpty(),
      translated: translated(),
      total,
      ...extra,
      ms: {
        extract: extractMs,
        translate: translateMs,
        total: Math.round(performance.now() - t0),
      },
    })
    res.end()
    console.log(
      `[read] ${url} lines ${extra.range ? extra.range[0] : 0}..${extra.range ? extra.range[1] : total} of ${total}, model ${model}, ${Math.round(performance.now() - t0)} ms${cachedHit ? ' (cached)' : ''}`,
    )
  }

  try {
    // Reading history: the first request of every read records the article (fresh or cached).
    if (firstOpen) {
      try {
        await addHistory({ url: doc.url, title: doc.title, site: doc.site, lang: doc.lang, lines: total })
      } catch {}
    }
    send(meta)

    if (offline) {
      // The page translates the Chinese lines locally with TinyTranslate; English articles need nothing.
      if (!isZh) {
        en = doc.lines.slice()
        send({ type: 'progress', done: total, total })
        en.forEach((text, index) => send({ type: 'line', index, en: text }))
      }
      return finish({ offline: true, next: -1 })
    }

    if (firstOpen && cachedHit && translated() > 0) {
      // Cached article (complete, or the part that was translated earlier): show what is there.
      // An empty cache entry is not replayed: the request falls through and translates from line 1.
      if (titleEn) send({ type: 'title', en: titleEn })
      send({ type: 'progress', done: translated(), total })
      en.forEach((text, index) => {
        if (text) send({ type: 'line', index, en: text })
      })
      return finish()
    }

    if (!isZh) {
      // already English: no translation needed
      en = doc.lines.slice()
      send({ type: 'progress', done: total, total })
      en.forEach((text, index) => send({ type: 'line', index, en: text }))
      await writeCache(key, {
        v: 1,
        model,
        url: doc.url,
        finalUrl: doc.finalUrl,
        site: doc.site,
        title: doc.title,
        authors: doc.authors,
        publishedAt: doc.publishedAt,
        lang: doc.lang,
        lines: doc.lines,
        en,
        titleEn,
        truncated: doc.truncated,
        nav: doc.nav || [],
        ts: Date.now(),
      })
      return finish()
    }

    // Translate lines [start, to); the title rides along with the first batch.
    const start = Math.min(from, total)
    const to = Math.min(total, start + count)
    const items = firstOpen ? [doc.title, ...doc.lines.slice(start, to)] : doc.lines.slice(start, to)
    const t1 = performance.now()
    let failure = null
    try {
      await translateLines(items, {
        model,
        signal: ac.signal,
        batchSize: items.length,
        maxChars: 1600,
        onLine: (i, text) => {
          // Stopped while the model was answering: keep nothing from this batch.
          if (ac.signal.aborted) return
          if (firstOpen && i === 0) {
            titleEn = text
            send({ type: 'title', en: text })
          } else {
            const index = firstOpen ? i - 1 : start + i
            en[index] = text
            send({ type: 'line', index, en: text })
          }
        },
        onProgress: (done) => {
          const sofar = firstOpen ? Math.max(0, done - 1) : done
          send({ type: 'progress', done: Math.min(total, sofar), total, range: [start, to] })
        },
      })
    } catch (e) {
      failure = e
    }
    translateMs = Math.round(performance.now() - t1)

    // Keep what was translated (even if the batch broke off or was stopped); a failed refresh must
    // not destroy the translation that was cached before it, and a batch that produced no line at
    // all (stopped before the first line) leaves no empty cache entry behind.
    if (translated() > translatedBefore) {
      await writeCache(key, {
        v: 1,
        model,
        url: doc.url,
        finalUrl: doc.finalUrl,
        site: doc.site,
        title: doc.title,
        authors: doc.authors,
        publishedAt: doc.publishedAt,
        lang: doc.lang,
        lines: doc.lines,
        en,
        titleEn,
        truncated: doc.truncated,
        nav: doc.nav || [],
        ts: Date.now(),
      })
    }
    if (failure) throw failure

    finish({ range: [start, to] })
  } catch (e) {
    if (ac.signal.aborted) return res.end()
    const message = e?.message || '处理失败'
    console.error('[read]', url, message)
    send({ type: 'error', message })
    res.end()
  }
}

// ---------- /api/chat ----------
// { context, messages: [{role, content}] } -> NDJSON stream (meta / delta / done / error)
// The article context is built by the page from the current bilingual lines; the LLM answers with streaming.
async function handleChat(req, res) {
  let body
  try {
    body = JSON.parse((await readBody(req, 512 * 1024)) || '{}')
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.status ? e.message : '请求格式不正确' })
  }
  let target
  try {
    buildChatMessages(body.context, body.messages)
    target = await resolveChatTarget()
  } catch (e) {
    return sendJson(res, e.status || 503, { error: e.message || '没有可用的对话模型' })
  }
  const ac = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) ac.abort()
  })
  res.writeHead(200, {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    'x-accel-buffering': 'no',
    connection: 'keep-alive',
  })
  res.flushHeaders?.()
  const send = (ev) => {
    if (!ac.signal.aborted && !res.writableEnded) res.write(JSON.stringify(ev) + '\n')
  }
  send({ type: 'meta', provider: target.provider, model: target.model })
  try {
    const r = await streamChat({
      context: body.context,
      messages: body.messages,
      signal: ac.signal,
      target,
      onDelta: (text) => send({ type: 'delta', text }),
    })
    send({ type: 'done', text: r.text, provider: r.provider, model: r.model, ms: r.ms })
    console.log(`[chat] ${target.provider}/${target.model} ${r.text.length} chars in ${r.ms} ms`)
  } catch (e) {
    if (ac.signal.aborted) return res.end()
    const message = e?.message || '回答失败'
    console.error('[chat]', message)
    send({ type: 'error', message })
  }
  res.end()
}

// ---------- /api/word, /api/examples, /api/vocab ----------
async function handleJsonPost(req, res, fn, limit = 32 * 1024) {
  let body
  try {
    body = JSON.parse((await readBody(req, limit)) || '{}')
  } catch (e) {
    // The request body was not consumed: ask the client to drop this connection so pooled keep-alive sockets never see a reset.
    if (e.status === 413) res.setHeader('connection', 'close')
    return sendJson(res, e.status || 400, { error: e.status ? e.message : '请求格式不正确' })
  }
  try {
    return sendJson(res, 200, await fn(body || {}))
  } catch (e) {
    const status = e.status || (isProviderUnavailable(e) ? 503 : e?.code === 'OPENAI_EMPTY' ? 502 : 500)
    if (status >= 500) console.error('[word]', e.message)
    return sendJson(res, status, { error: e.message || '处理失败' })
  }
}

// ---------- /api/roots (cigen root & affix classification) ----------
function handleRootLookup(res, url) {
  try {
    return sendJson(res, 200, lookupRoot(url.searchParams.get('word') || ''))
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message })
  }
}

// ---------- /api/tts ----------
async function handleTts(req, res, url) {
  let params
  if (req.method === 'POST') {
    let body
    try {
      body = JSON.parse((await readBody(req, 256 * 1024)) || '{}')
    } catch {
      return sendJson(res, 400, { error: '请求格式不正确' })
    }
    params = body
  } else {
    params = Object.fromEntries(url.searchParams)
  }
  const r = await synthesize(params)
  const headers = {
    'content-type': 'audio/wav',
    'content-length': r.wav.length,
    'cache-control': 'no-store',
    'x-voice': encodeURIComponent(r.label),
    'x-audio-seconds': r.seconds.toFixed(2),
    'x-synth-ms': r.ms.toFixed(0),
    'x-realtime-factor': (r.seconds * 1000 / Math.max(1, r.ms)).toFixed(0),
    'x-load-ms': r.loadMs.toFixed(0),
    'x-sample-rate': String(SAMPLE_RATE),
  }
  if (params.download) headers['content-disposition'] = `attachment; filename="shiye-${encodeURIComponent(params.voice || 'heart')}.wav"`
  res.writeHead(200, headers)
  res.end(r.wav)
}

// ---------- model settings ----------
// probeUrl: the UI may test an unsaved Ollama address; empty/undefined -> the saved one.
async function probeOllama(probeUrl) {
  let url
  try {
    url = probeUrl === undefined || probeUrl === null || String(probeUrl).trim() === '' ? ollamaUrl() : normalizeOllamaUrl(probeUrl)
  } catch (e) {
    throw Object.assign(new Error(e.message), { status: e.status || 400 })
  }
  const t0 = performance.now()
  let names
  try {
    const r = await fetch(url + '/api/tags', { signal: AbortSignal.timeout(3000) })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    names = ((await r.json()).models || []).map((m) => m.name)
  } catch {
    throw Object.assign(new Error(`无法连接本机 Ollama（${url}），请确认 Ollama 已启动`), { status: 502 })
  }
  const models = names.filter((n) => /hy-mt|hunyuan/i.test(n))
  const picked = await pickChatModel(url)
  const chatModel = picked && names.includes(picked) ? picked : ''
  return {
    ok: true,
    ms: Math.round(performance.now() - t0),
    ollamaUrl: url,
    models,
    chatModel,
    message: models.length ? '本地 Ollama 连接正常' : '本地 Ollama 已连接，但还没有 Hunyuan-MT 翻译模型',
  }
}

// ---------- server ----------
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const p = url.pathname
  try {
    if (p === '/api/config') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
      const ai = openaiConfig()
      const installed = ai ? [] : await listTranslateModels()
      const ollamaChat = ai ? '' : await pickChatModel()
      const settings = publicSettings()
      const provider = ai ? 'openai' : 'ollama'
      const defaultModel = ai ? ai.translateModel : pickDefaultModel(installed)
      const models = ai
        ? [{ id: ai.translateModel, label: ai.translateModel }]
        : (installed.length ? installed : [DEFAULT_MODEL]).map((id) => ({ id, label: modelLabel(id) }))
      const chatModel = ai ? ai.chatModel : ollamaChat
      return sendJson(res, 200, {
        provider,
        translateEngine: settings.translateEngine === 'offline' ? 'offline' : 'llm',
        defaultModel,
        models,
        ollama: installed.length > 0,
        voices: voiceList(),
        tts: { sampleRate: SAMPLE_RATE, defaultVoice: 'heart' },
        chatModel,
        features: { wordLookup: true, examples: Boolean(chatModel), favorites: true, roots: true, dictionary: getDictInfo().words > 0 },
        levels: getLevels(),
        settings,
      })
    }
    if (p === '/api/dict/info') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
      return sendJson(res, 200, getDictInfo())
    }
    if (p === '/api/roots/library') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
      return sendJson(res, 200, getRootLibrary())
    }
    if (p === '/api/roots/lookup') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
      return handleRootLookup(res, url)
    }
    if (p === '/api/roots/classify') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleJsonPost(req, res, (body) => classifyLines(body), 1024 * 1024)
    }
    if (p === '/api/settings') {
      if (req.method === 'GET') return sendJson(res, 200, publicSettings())
      if (req.method === 'POST') return await handleJsonPost(req, res, (body) => saveSettings(body))
      return sendJson(res, 405, { error: 'method not allowed' })
    }
    if (p === '/api/settings/test') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleJsonPost(req, res, async (body) => {
        if (body.provider === 'ollama') return probeOllama(body.ollamaUrl)
        const o = body.openai && typeof body.openai === 'object' ? body.openai : {}
        const apiKey = body.apiKey !== undefined ? body.apiKey : o.apiKey
        return probeOpenAi({ baseUrl: body.baseUrl || o.baseUrl, apiKey })
      })
    }
    if (p === '/api/word') {
      if (req.method === 'POST') {
        return await handleJsonPost(req, res, (body) => lookupWord(body.word, { model: body.model, dictOnly: Boolean(body.dictOnly) }))
      }
      if (req.method === 'DELETE') {
        // Forget the cached lookup/examples of one word (e.g. after switching models). Dictionary hits are not cached.
        try {
          return sendJson(res, 200, await removeWord(url.searchParams.get('word') || ''))
        } catch (e) {
          return sendJson(res, e.status || 400, { error: e.message })
        }
      }
      return sendJson(res, 405, { error: 'method not allowed' })
    }
    if (p === '/api/examples') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleJsonPost(req, res, (body) =>
        generateExamples(body.word, { context: body.context, refresh: Boolean(body.refresh), exclude: body.exclude, skipDict: Boolean(body.skipDict) }),
      )
    }
    if (p === '/api/vocab') {
      if (req.method === 'GET') return sendJson(res, 200, await getVocab())
      if (req.method === 'POST') return await handleJsonPost(req, res, (body) => addVocab(body))
      if (req.method === 'DELETE') {
        try {
          return sendJson(res, 200, await removeVocab(url.searchParams.get('word') || ''))
        } catch (e) {
          return sendJson(res, e.status || 400, { error: e.message })
        }
      }
      return sendJson(res, 405, { error: 'method not allowed' })
    }
    if (p === '/api/favorites') {
      if (req.method === 'GET') return sendJson(res, 200, await getFavorites())
      if (req.method === 'POST') return await handleJsonPost(req, res, (body) => addFavorite(body))
      if (req.method === 'DELETE') {
        try {
          return sendJson(res, 200, await removeFavorite(url.searchParams.get('id') || ''))
        } catch (e) {
          return sendJson(res, e.status || 400, { error: e.message })
        }
      }
      return sendJson(res, 405, { error: 'method not allowed' })
    }
    if (p === '/api/history') {
      if (req.method === 'GET') return sendJson(res, 200, { items: await listHistory() })
      if (req.method === 'DELETE') {
        try {
          const u = url.searchParams.get('url')
          return sendJson(res, 200, u !== null ? await removeHistory(u) : await clearHistory())
        } catch (e) {
          return sendJson(res, e.status || 400, { error: e.message })
        }
      }
      return sendJson(res, 405, { error: 'method not allowed' })
    }
    if (p === '/api/subscriptions') {
      if (req.method === 'GET') return sendJson(res, 200, { feeds: await listSubscriptions() })
      if (req.method === 'POST') return await handleJsonPost(req, res, async (body) => ({ feed: await addSubscription(body.url) }))
      if (req.method === 'DELETE') {
        try {
          return sendJson(res, 200, await removeSubscription(url.searchParams.get('id') || ''))
        } catch (e) {
          return sendJson(res, e.status || 400, { error: e.message })
        }
      }
      return sendJson(res, 405, { error: 'method not allowed' })
    }
    if (p === '/api/subscriptions/refresh') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleJsonPost(req, res, async (body) => ({ feeds: await refreshSubscriptions(body.id) }))
    }
    if (p === '/api/subscriptions/read') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleJsonPost(req, res, async (body) => ({ feed: await markSubscriptionRead(body.id, body.itemId) }))
    }
    if (p === '/api/chat') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleChat(req, res)
    }
    if (p === '/api/read') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleRead(req, res)
    }
    if (p === '/api/tts') {
      if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
      return await handleTts(req, res, url)
    }
    if (p === '/api/health') {
      return sendJson(res, 200, { ok: true, tts: voiceList().length, port: PORT })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' })
      return res.end('method not allowed')
    }
    await serveStatic(req, res, p)
  } catch (e) {
    const status = e.status || 500
    if (status >= 500) console.error('[500]', req.method, p, e)
    if (!res.headersSent) return sendJson(res, status, { error: e.message })
    res.end()
  }
})

server.listen(PORT, HOST, () => {
  console.log(`拾页 Shiyé listening on http://localhost:${PORT}`)
  console.log(`  app:    http://localhost:${PORT}/`)
  console.log(`  config: http://localhost:${PORT}/api/config`)
  console.log(`  chat:   POST http://localhost:${PORT}/api/chat {context, messages} (NDJSON stream)`)
  console.log(`  read:   POST http://localhost:${PORT}/api/read {url, model, from?, count?, offline?} (${BATCH_LINES} lines per batch) · GET|DELETE /api/history (reading history, newest first)`)
  console.log(`  dict:   GET /api/dict/info (offline english-vocabulary: ${getDictInfo().words} words) · POST /api/word · POST /api/examples`)
  console.log(`  word:   POST http://localhost:${PORT}/api/word {word} · POST /api/examples {word, context}`)
  console.log(`  vocab:  GET|POST|DELETE http://localhost:${PORT}/api/vocab · GET|POST|DELETE /api/favorites`)
  console.log(`  feeds:  GET|POST|DELETE /api/subscriptions · POST /api/subscriptions/refresh · POST /api/subscriptions/read`)
  console.log(`  roots:  GET /api/roots/library · GET /api/roots/lookup?word= · POST /api/roots/classify {title, lines}`)
  console.log(`  tts:    GET|POST http://localhost:${PORT}/api/tts {text, voice}`)
  console.log(`  models: GET|POST http://localhost:${PORT}/api/settings · POST /api/settings/test (active: ${publicSettings().active})`)
})
