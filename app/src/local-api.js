// Local API for the 拾页 app: the same routes and payloads as reader/server.mjs, running inside the WebView.
// The bridge (bridge.js) sends every fetch("/api/...") here; there is no HTTP server and no network hop for data.
import { boot } from './boot.js'
import { getConfig } from './core/config.js'
import { getDictInfo } from './core/dict.js'
import { getRootLibrary, lookupRoot, classifyLines } from './core/roots.js'
import { publicSettings, saveSettings, probeOllama, probeOpenAi } from './core/settings.js'
import {
  lookupWord,
  generateExamples,
  getVocab,
  addVocab,
  removeVocab,
  getFavorites,
  addFavorite,
  removeFavorite,
  removeWord,
} from './core/words.js'
import { startRead } from './core/read.js'
import { streamChat, resolveChatTarget, buildChatMessages } from './core/chat.js'
import { listHistory, removeHistory, clearHistory } from './core/history.js'
import { listSubscriptions, addSubscription, removeSubscription, refreshSubscriptions, markSubscriptionRead } from './core/subscriptions.js'
import { synthesize, voiceList, SAMPLE_RATE } from './core/tts.js'
import { isProviderUnavailable } from './core/translate.js'

const json = (status, obj) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

const errorStatus = (e) => e?.status || (isProviderUnavailable(e) ? 503 : e?.code === 'OPENAI_EMPTY' ? 502 : 500)

async function jsonPost(fn) {
  try {
    return json(200, await fn())
  } catch (e) {
    const status = errorStatus(e)
    if (status >= 500) console.error('[api]', e?.message || e)
    return json(status, { error: e?.message || '处理失败' })
  }
}

async function queryDelete(fn) {
  try {
    return json(200, await fn())
  } catch (e) {
    return json(e?.status || 400, { error: e?.message || '处理失败' })
  }
}

// NDJSON stream for POST /api/read and /api/chat (the front end reads res.body through TextDecoderStream).
function streamRun(run, signal) {
  const enc = new TextEncoder()
  const stream = new ReadableStream({
    start(controller) {
      let closed = false
      const emit = (ev) => {
        if (closed) return
        try {
          controller.enqueue(enc.encode(JSON.stringify(ev) + '\n'))
        } catch {
          closed = true
        }
      }
      const onAbort = () => {
        if (closed) return
        closed = true
        try {
          controller.error(new DOMException('Aborted', 'AbortError'))
        } catch {}
      }
      if (signal) {
        if (signal.aborted) return onAbort()
        signal.addEventListener('abort', onAbort, { once: true })
      }
      run(emit).then(
        () => {
          if (closed) return
          closed = true
          try {
            controller.close()
          } catch {}
        },
        (e) => {
          if (closed) return
          closed = true
          try {
            controller.error(e)
          } catch {}
        },
      )
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-cache, no-transform' },
  })
}

function streamRead(r, signal) {
  return streamRun(r.run, signal)
}

// method: HTTP verb; target: URL | path+query string; body: parsed JSON body (or undefined); signal: AbortSignal
export async function handleApi(method, target, body, { signal } = {}) {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const url = target instanceof URL ? target : new URL(String(target || '/'), 'https://shiye.local')
  const p = url.pathname
  const m = String(method || 'GET').toUpperCase()
  const b = body && typeof body === 'object' ? body : {}
  await boot()

  try {
    if (p === '/api/config') {
      if (m !== 'GET') return json(405, { error: 'method not allowed' })
      return json(200, await getConfig())
    }
    if (p === '/api/dict/info') {
      if (m !== 'GET') return json(405, { error: 'method not allowed' })
      return json(200, getDictInfo())
    }
    if (p === '/api/roots/library') {
      if (m !== 'GET') return json(405, { error: 'method not allowed' })
      return json(200, getRootLibrary())
    }
    if (p === '/api/roots/lookup') {
      if (m !== 'GET') return json(405, { error: 'method not allowed' })
      return await queryDelete(() => lookupRoot(url.searchParams.get('word') || ''))
    }
    if (p === '/api/roots/classify') {
      if (m !== 'POST') return json(405, { error: 'method not allowed' })
      return await jsonPost(() => classifyLines(b))
    }
    if (p === '/api/settings') {
      if (m === 'GET') return json(200, publicSettings())
      if (m === 'POST') return await jsonPost(() => saveSettings(b))
      return json(405, { error: 'method not allowed' })
    }
    if (p === '/api/settings/test') {
      if (m !== 'POST') return json(405, { error: 'method not allowed' })
      return await jsonPost(async () => {
        if (b.provider === 'ollama') return probeOllama(b.ollamaUrl)
        const o = b.openai && typeof b.openai === 'object' ? b.openai : {}
        const apiKey = b.apiKey !== undefined ? b.apiKey : o.apiKey
        return probeOpenAi({ baseUrl: b.baseUrl || o.baseUrl, apiKey })
      })
    }
    if (p === '/api/word') {
      if (m === 'POST') {
        return await jsonPost(() => lookupWord(b.word, { model: b.model, dictOnly: Boolean(b.dictOnly) }))
      }
      if (m === 'DELETE') {
        // Forget the cached lookup/examples of one word (e.g. after switching models). Dictionary hits are not cached.
        return await queryDelete(() => removeWord(url.searchParams.get('word') || ''))
      }
      return json(405, { error: 'method not allowed' })
    }
    if (p === '/api/examples') {
      if (m !== 'POST') return json(405, { error: 'method not allowed' })
      return await jsonPost(() =>
        generateExamples(b.word, { context: b.context, refresh: Boolean(b.refresh), exclude: b.exclude, skipDict: Boolean(b.skipDict) }),
      )
    }
    if (p === '/api/vocab') {
      if (m === 'GET') return json(200, await getVocab())
      if (m === 'POST') return await jsonPost(() => addVocab(b))
      if (m === 'DELETE') return await queryDelete(() => removeVocab(url.searchParams.get('word') || ''))
      return json(405, { error: 'method not allowed' })
    }
    if (p === '/api/favorites') {
      if (m === 'GET') return json(200, await getFavorites())
      if (m === 'POST') return await jsonPost(() => addFavorite(b))
      if (m === 'DELETE') return await queryDelete(() => removeFavorite(url.searchParams.get('id') || ''))
      return json(405, { error: 'method not allowed' })
    }
    if (p === '/api/history') {
      if (m === 'GET') return json(200, { items: await listHistory() })
      if (m === 'DELETE') {
        if (url.searchParams.has('url')) return await queryDelete(() => removeHistory(url.searchParams.get('url') || ''))
        return await queryDelete(() => clearHistory())
      }
      return json(405, { error: 'method not allowed' })
    }
    if (p === '/api/subscriptions') {
      if (m === 'GET') return json(200, { feeds: await listSubscriptions() })
      if (m === 'POST') return await jsonPost(() => addSubscription(b.url, { signal }).then((feed) => ({ feed })))
      if (m === 'DELETE') return await queryDelete(() => removeSubscription(url.searchParams.get('id') || ''))
      return json(405, { error: 'method not allowed' })
    }
    if (p === '/api/subscriptions/refresh') {
      if (m !== 'POST') return json(405, { error: 'method not allowed' })
      return await jsonPost(() => refreshSubscriptions(b.id, { signal }).then((feeds) => ({ feeds })))
    }
    if (p === '/api/subscriptions/read') {
      if (m !== 'POST') return json(405, { error: 'method not allowed' })
      return await jsonPost(() => markSubscriptionRead(b.id, b.itemId).then((feed) => ({ feed })))
    }
    if (p === '/api/chat') {
      if (m !== 'POST') return json(405, { error: 'method not allowed' })
      let target
      try {
        buildChatMessages(b.context, b.messages)
        target = await resolveChatTarget()
      } catch (e) {
        return json(e?.status || 503, { error: e?.message || '没有可用的对话模型' })
      }
      const run = async (emit) => {
        emit({ type: 'meta', provider: target.provider, model: target.model })
        try {
          const r = await streamChat({
            context: b.context,
            messages: b.messages,
            signal,
            target,
            onDelta: (text) => emit({ type: 'delta', text }),
          })
          emit({ type: 'done', text: r.text, provider: r.provider, model: r.model, ms: r.ms })
        } catch (e) {
          if (signal?.aborted || e?.name === 'AbortError') return
          emit({ type: 'error', message: e?.message || '回答失败' })
        }
      }
      return streamRun(run, signal)
    }
    if (p === '/api/read') {
      if (m !== 'POST') return json(405, { error: 'method not allowed' })
      const r = await startRead(b, { signal })
      if (r.error) return json(r.status, { error: r.error })
      return streamRead(r, signal)
    }
    if (p === '/api/tts') {
      if (m !== 'GET' && m !== 'POST') return json(405, { error: 'method not allowed' })
      const params = m === 'POST' ? b : Object.fromEntries(url.searchParams)
      const r = await synthesize(params)
      return new Response(r.wav, {
        status: 200,
        headers: {
          'content-type': 'audio/wav',
          'cache-control': 'no-store',
          'x-voice': encodeURIComponent(r.label),
          'x-audio-seconds': r.seconds.toFixed(2),
          'x-synth-ms': r.ms.toFixed(0),
          'x-realtime-factor': ((r.seconds * 1000) / Math.max(1, r.ms)).toFixed(0),
          'x-load-ms': r.loadMs.toFixed(0),
          'x-sample-rate': String(SAMPLE_RATE),
        },
      })
    }
    if (p === '/api/health') {
      return json(200, { ok: true, tts: voiceList().length, port: 0 })
    }
    return json(404, { error: 'not found' })
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    const status = errorStatus(e)
    if (status >= 500) console.error('[api]', m, p, e)
    return json(status, { error: e?.message || '处理失败' })
  }
}
