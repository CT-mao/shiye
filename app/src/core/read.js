// /api/read pipeline for the app (port of reader/server.mjs handleRead):
//   URL -> extract article -> translate lines in batches (NDJSON events: meta / title / progress / line / done / error)
// The first request (no `from`) translates the title + the first 10 lines; the page then asks for the
// next batch (from = index of the first untranslated line) whenever the reader scrolls near the end of
// what is translated, so a long article is never translated in one go. `done.next` is the index of the
// next line to translate (-1 when the whole article is done).
// Translated articles are cached in the storage adapter (SQLite table "articles"), keyed like the server cache: sha1(model|url).
// Untranslated lines are '' in the cache, so a half-done article resumes where it stopped.
import { fetchArticle, normalizeUrl } from './extract.js'
import { listTranslateModels, pickDefaultModel, translateLines, BATCH_LINES } from './translate.js'
import { openaiConfig, vocabLevel } from './settings.js'
import { getStorage } from './context.js'
import { addHistory } from './history.js'

const enc = new TextEncoder()
const httpError = (status, message) => Object.assign(new Error(message), { status })
const MAX_BATCH_LINES = 50

// sha1(model|url) as lowercase hex. WebCrypto is available on https://localhost (Android) and capacitor://localhost (iOS).
export async function sha1Hex(text) {
  const buf = await crypto.subtle.digest('SHA-1', enc.encode(text))
  let out = ''
  for (const b of new Uint8Array(buf)) out += b.toString(16).padStart(2, '0')
  return out
}

// Decide what to do with a read request. Everything that can fail with a proper HTTP error happens here,
// before any event is streamed (same contract as the server: network / extraction failures are HTTP errors).
//   -> { status, error }  or  { provider, model, cached, doc, run(emit, signal) }
export async function startRead(body, { signal } = {}) {
  const input = body && typeof body === 'object' ? body : {}
  let url
  try {
    url = normalizeUrl(input.url)
  } catch (e) {
    return { status: e.status || 400, error: e.message }
  }

  // Offline translation: the page fetches + extracts here, then translates the lines locally with TinyTranslate.
  const offline = input.offline === true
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
    model = String(input.model || '').trim() || pickDefaultModel(installed)
    if (installed.length && !installed.includes(model)) {
      return { status: 400, error: `Ollama 里没有模型 ${model}` }
    }
    provider = 'ollama'
  }

  // from: first line to translate (0 = first open); count: lines per request (default 10)
  const from = Number.isInteger(input.from) && input.from > 0 ? input.from : 0
  const count = Number.isInteger(input.count) && input.count > 0 ? Math.min(input.count, MAX_BATCH_LINES) : BATCH_LINES
  const firstOpen = from === 0
  const refresh = Boolean(input.refresh)
  // Keep existing Ollama cache keys valid; OpenAI caches are namespaced by base URL + model.
  // A vocabulary level is part of the key, so switching the level re-translates the article.
  const lv = vocabLevel()
  const cacheModel = (offline ? 'offline' : ai ? `openai|${ai.baseUrl}|${model}` : model) + (lv !== 'off' ? `|level:${lv}` : '')
  const key = await sha1Hex(cacheModel + '|' + url)
  let cached = offline ? null : refresh ? null : await getStorage().articleGet(key)
  if (cached && (!Array.isArray(cached.lines) || !Array.isArray(cached.en) || cached.lines.length !== cached.en.length)) {
    cached = null
  }

  const t0 = performance.now()
  let doc
  let en
  let titleEn = ''
  let extractMs = 0
  let translateMs = 0
  if (cached) {
    doc = cached
    en = cached.en.slice()
    titleEn = cached.titleEn || ''
  } else {
    try {
      doc = await fetchArticle(url, { signal })
    } catch (e) {
      if (e?.name === 'AbortError' || signal?.aborted) return { status: 499, error: '已取消' }
      return { status: e.status || 502, error: e.message || '抓取失败' }
    }
    extractMs = doc.ms
    en = new Array(doc.lines.length).fill('')
  }

  const cachedHit = Boolean(cached)
  const total = doc.lines.length
  const isZh = doc.lang === 'zh'
  const firstEmpty = () => en.findIndex((x) => !x)
  const translated = () => en.filter(Boolean).length
  const translatedBefore = translated()

  const run = async (emit) => {
    const send = (ev) => {
      if (!signal?.aborted) emit(ev)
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
    // Keep what was translated (even if the batch broke off or was stopped); a failed refresh must
    // not destroy the translation that was cached before it, and a batch that produced no line at
    // all (stopped before the first line) leaves no empty cache entry behind.
    const persist = async () => {
      if (!(translated() > translatedBefore)) return
      try {
        await getStorage().articlePut(key, {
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
      } catch (e) {
        console.warn('[read] article cache write failed:', e?.message || e)
      }
    }
    const finish = (extra = {}) =>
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
    try {
      // Reading history: the first request of every read records the article (fresh or cached).
      if (firstOpen) await addHistory({ url: doc.url, title: doc.title, site: doc.site, lang: doc.lang, lines: total })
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
        await persist()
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
          signal,
          batchSize: items.length,
          maxChars: 1600,
          onLine: (i, text) => {
            // Stopped while the model was answering: keep nothing from this batch.
            if (signal?.aborted) return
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

      await persist()
      if (signal?.aborted) return
      if (failure) throw failure

      finish({ range: [start, to] })
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') return
      const message = e?.message || '处理失败'
      console.warn('[read]', url, message)
      send({ type: 'error', message })
    }
  }

  return { provider, model, cached: cachedHit, doc, run }
}

export { httpError }
