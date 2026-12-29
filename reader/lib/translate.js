// Translate Chinese lines into English with Hunyuan-MT (local Ollama) or an OpenAI-compatible chat model.
// Uses the prompt format from Tencent's Hunyuan-MT model card and batches numbered lines;
// falls back to one request per line if a batch comes back malformed.

import { openaiConfig, THINKING_MODES, ollamaUrl, vocabLevel } from './settings.js'
import { levelRule, outOfLevelWords, rewritePrompt } from './vocab-level.js'

const FALLBACK_MODEL = process.env.OLLAMA_MODEL || 'maternion/hy-mt2:1.8b'
export const DEFAULT_MODEL = FALLBACK_MODEL
// Lines translated per /api/read request. The page asks for the next batch when the reader scrolls
// down, so a long article is never translated in one go.
export const BATCH_LINES = 10

const HY_RE = /hy-mt|hunyuan/i

export function modelLabel(name) {
  if (/hy-mt2/i.test(name)) return 'Hunyuan-MT 2 · 1.8B'
  if (/hy-mt1\.5/i.test(name)) return 'Hunyuan-MT 1.5 · 7.5B'
  if (/hunyuan/i.test(name)) return name
  return name
}

// Installed Ollama models that are Hunyuan-MT family. Falls back to [] when Ollama is down.
export async function listTranslateModels() {
  try {
    const r = await fetch(ollamaUrl() + '/api/tags', { signal: AbortSignal.timeout(3000) })
    if (!r.ok) return []
    const j = await r.json()
    return (j.models || [])
      .map((m) => m.name)
      .filter((n) => HY_RE.test(n))
  } catch {
    return []
  }
}

// Prefer the newer/faster Hunyuan-MT 2 build, then 1.5, then the first installed Hunyuan-MT model.
export function pickDefaultModel(models) {
  const list = models?.length ? models : []
  return (
    list.find((m) => /hy-mt2/i.test(m)) ||
    list.find((m) => /hy-mt1\.5/i.test(m)) ||
    list[0] ||
    FALLBACK_MODEL
  )
}

function ollamaError(e) {
  const err = new Error('无法连接本机 Ollama（' + ollamaUrl() + '），请确认 Ollama 已启动')
  err.code = 'OLLAMA_DOWN'
  err.cause = e
  return err
}

async function generateOllama(model, prompt, { signal, numPredict = 1024, temperature = 0, think, format, timeoutMs = 180000 } = {}) {
  const payload = {
    model,
    prompt,
    stream: false,
    keep_alive: '20m',
    options: { temperature, num_predict: numPredict },
  }
  if (think !== undefined) payload.think = think
  if (format) payload.format = format
  let r
  try {
    r = await fetch(ollamaUrl() + '/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(payload),
    })
  } catch (e) {
    if (signal?.aborted) throw e
    if (e?.name === 'TimeoutError') throw Object.assign(new Error('Ollama 翻译超时'), { code: 'OLLAMA_TIMEOUT' })
    throw ollamaError(e)
  }
  if (r.status === 404) {
    const text = await r.text().catch(() => '')
    throw Object.assign(new Error(`Ollama 里没有模型 ${model}${text ? '（' + text.slice(0, 120) + '）' : ''}`), { code: 'MODEL_MISSING' })
  }
  if (!r.ok) {
    throw Object.assign(new Error(`Ollama 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`), { code: 'OLLAMA_HTTP' })
  }
  const j = await r.json()
  return String(j.response || '').trim()
}

/* ---------- OpenAI-compatible provider ---------- */

const providerError = (code, message) => Object.assign(new Error(message), { code })

// Parameters that switch off hidden reasoning on common OpenAI-compatible servers, tried in this order
// when the model returns an empty reply and "关闭思考" is set to 自动 (auto).
const THINK_VARIANTS = [
  ['reasoning_effort', { reasoning_effort: 'none' }], // OpenAI reasoning models, Ollama /v1 (qwen3.5), vLLM
  ['enable_thinking', { enable_thinking: false }], // DashScope / SiliconFlow / vLLM Qwen3
  ['thinking', { thinking: { type: 'disabled' } }], // Zhipu GLM, Kimi, Doubao, DeepSeek gateways
  ['chat_template_kwargs', { chat_template_kwargs: { enable_thinking: false } }], // llama.cpp server, vLLM
]
const THINK_LABEL = {
  auto: '自动',
  none: '不发送（模型默认）',
  reasoning_effort: 'reasoning_effort: "none"',
  enable_thinking: 'enable_thinking: false',
  thinking: 'thinking: {"type":"disabled"}',
  chat_template_kwargs: 'chat_template_kwargs: {"enable_thinking":false}',
}
// Remember which switch silenced reasoning, per endpoint + model, so later calls skip the empty probe.
const thinkingCache = new Map()

function openAiContent(j) {
  const msg = j?.choices?.[0]?.message
  let c = msg?.content
  if (Array.isArray(c)) {
    c = c.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
  }
  return typeof c === 'string' ? c : ''
}

// Rebuild a non-streaming chat.completion from an SSE body (stream: true). Reasoning deltas are ignored.
function parseSseCompletion(text) {
  let content = ''
  let finish = null
  let err = null
  for (const block of String(text || '').split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n')
      .trim()
    if (!data || data === '[DONE]') continue
    let j
    try {
      j = JSON.parse(data)
    } catch {
      continue
    }
    if (j?.error) {
      err = j.error
      continue
    }
    const ch = j?.choices?.[0]
    if (!ch) continue
    const d = ch.delta || ch.message || {}
    let piece = d.content
    if (Array.isArray(piece)) piece = piece.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
    if (typeof piece === 'string') content += piece
    if (ch.finish_reason) finish = ch.finish_reason
  }
  const out = { choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }] }
  if (err) out.error = err
  return out
}

function openAiDetail(res) {
  const raw = res.j?.error?.message ?? res.j?.error ?? res.j?.message ?? res.text ?? ''
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw)
  return String(text || '').replace(/\s+/g, ' ').slice(0, 200)
}

function openAiFailure(res, model) {
  const detail = openAiDetail(res)
  const status = res.r.status
  if (status === 200) {
    return providerError('OPENAI_HTTP', `OpenAI 兼容接口返回错误${detail ? '：' + detail : ''}`)
  }
  if (status === 401 || status === 403) {
    return providerError('OPENAI_AUTH', `OpenAI 兼容接口鉴权失败（HTTP ${status}），请检查 API Key${detail ? '：' + detail : ''}`)
  }
  if (
    status === 404 ||
    (status === 400 && /model[^.]{0,60}(not found|not exist|does not exist|unknown|invalid)|unknown model|invalid model/i.test(detail))
  ) {
    return providerError(
      'MODEL_MISSING',
      `OpenAI 兼容接口找不到模型 ${model} 或接口路径（HTTP ${status}）${detail ? '：' + detail : ''}`,
    )
  }
  if (status === 429) {
    return providerError('OPENAI_HTTP', `OpenAI 兼容接口限流或额度不足（HTTP 429）${detail ? '：' + detail : ''}`)
  }
  return providerError('OPENAI_HTTP', `OpenAI 兼容接口返回 HTTP ${status}${detail ? '：' + detail : ''}`)
}

async function callOpenAi(url, headers, body, signal, timeoutMs) {
  let r
  try {
    r = await fetch(url, {
      method: 'POST',
      headers,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(body),
    })
  } catch (e) {
    if (signal?.aborted) throw e
    if (e?.name === 'TimeoutError') {
      throw providerError('OPENAI_TIMEOUT', `OpenAI 兼容接口请求超时（${Math.round(timeoutMs / 1000)} s）`)
    }
    throw providerError('OPENAI_DOWN', `无法连接 OpenAI 兼容接口（${url.replace(/\/chat\/completions$/, '')}），请检查 Base URL 与网络`)
  }
  let text
  try {
    text = await r.text()
  } catch (e) {
    if (signal?.aborted) throw e
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      throw providerError('OPENAI_TIMEOUT', `OpenAI 兼容接口响应超时（${Math.round(timeoutMs / 1000)} s）`)
    }
    throw providerError('OPENAI_DOWN', 'OpenAI 兼容接口响应中断，请检查 Base URL 与网络')
  }
  const ct = String(r.headers.get('content-type') || '').toLowerCase()
  if (r.ok && (ct.includes('text/event-stream') || /^\s*(?:data|event):/.test(text))) {
    return { r, text, j: parseSseCompletion(text) }
  }
  let j = null
  try {
    j = JSON.parse(text)
  } catch {}
  return { r, text, j }
}

function openAiBody(cfg, model, prompt, { numPredict, temperature, format }, variant = '') {
  const body = {
    model,
    messages: [{ role: 'user', content: prompt }],
    stream: Boolean(cfg?.stream),
    temperature,
    max_tokens: numPredict,
  }
  if (format === 'json') body.response_format = { type: 'json_object' }
  const v = THINK_VARIANTS.find((x) => x[0] === variant)
  if (v) Object.assign(body, v[1])
  return body
}

function emptyReplyError(mode) {
  const how =
    mode === 'auto'
      ? '已自动尝试 reasoning_effort、enable_thinking、thinking、chat_template_kwargs 四种关闭思考的参数'
      : mode === 'none'
        ? '「关闭思考」当前设为「不发送（模型默认）」'
        : `所选「关闭思考」方式（${THINK_LABEL[mode] || mode}）`
  return providerError(
    'OPENAI_EMPTY',
    `OpenAI 兼容接口返回了空内容：模型可能把 token 额度都花在了思考上，且${how}没有生效。请在「模型设置」里改用「自动」或其他方式，或换一个非思考模型`,
  )
}

async function generateOpenAi(cfg, model, prompt, { signal, numPredict = 1024, temperature = 0, format, timeoutMs = 180000 } = {}) {
  const base = String(cfg?.baseUrl || '').replace(/\/+$/, '')
  if (!base) throw providerError('OPENAI_DOWN', 'OpenAI 兼容接口尚未配置 Base URL')
  const url = base + '/chat/completions'
  const stream = Boolean(cfg?.stream)
  const headers = { 'content-type': 'application/json', accept: stream ? 'text/event-stream, application/json' : 'application/json' }
  if (cfg.apiKey) headers.authorization = 'Bearer ' + cfg.apiKey
  const mode = THINKING_MODES.includes(cfg?.thinkingOff) ? cfg.thinkingOff : 'auto'
  const opts = { numPredict, temperature, format }
  const rejected = (res) => res.r.status === 400 || res.r.status === 422

  // One logical attempt with a thinking switch attached. Some servers reject response_format:
  // retry once without it (prompt-only JSON) before giving up on this attempt.
  const attempt = async (variant) => {
    const body = openAiBody(cfg, model, prompt, opts, variant)
    let res = await callOpenAi(url, headers, body, signal, timeoutMs)
    if (!res.r.ok && rejected(res) && 'response_format' in body) {
      const fb = { ...body }
      delete fb.response_format
      res = await callOpenAi(url, headers, fb, signal, timeoutMs)
    }
    return res
  }
  const contentOf = (res, variant) => {
    if (!res.r.ok) throw openAiFailure(res, model)
    if (res.j?.error) throw openAiFailure(res, model)
    const content = String(openAiContent(res.j) || '').trim()
    if (!content) throw emptyReplyError(variant)
    return content
  }

  // Explicit switch from settings: send it on every request (no probing).
  if (mode !== 'auto') {
    return contentOf(await attempt(mode === 'none' ? '' : mode), mode)
  }

  // 自动: plain request first, or the switch remembered for this endpoint + model.
  const cacheKey = base + '|' + model
  const remembered = thinkingCache.get(cacheKey) || ''
  let res = await attempt(remembered)
  if (remembered && rejected(res)) {
    // The provider stopped accepting the remembered parameter: forget it and start over.
    thinkingCache.delete(cacheKey)
    res = await attempt('')
  }
  if (!res.r.ok) throw openAiFailure(res, model)
  if (res.j?.error) throw openAiFailure(res, model)
  let content = String(openAiContent(res.j) || '').trim()
  if (content) {
    if (remembered) thinkingCache.set(cacheKey, remembered)
    return content
  }

  // Empty reply: the model spent the whole budget on hidden reasoning. Try the known switches one by
  // one; a switch the server rejects (400/422) is skipped. Remember the first one that works.
  for (const [variant] of THINK_VARIANTS) {
    if (variant === remembered) continue
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const r2 = await attempt(variant)
    if (rejected(r2)) continue
    if (!r2.r.ok) throw openAiFailure(r2, model)
    if (r2.j?.error) throw openAiFailure(r2, model)
    content = String(openAiContent(r2.j) || '').trim()
    if (content) {
      thinkingCache.set(cacheKey, variant)
      return content
    }
  }
  throw emptyReplyError('auto')
}

// Use the OpenAI-compatible endpoint when it is active; otherwise the local Ollama model.
async function generateActive(model, prompt, opts = {}) {
  const cfg = openaiConfig()
  if (cfg) return generateOpenAi(cfg, cfg.translateModel, prompt, opts)
  return generateOllama(model, prompt, opts)
}

// Provider failures that retrying smaller batches or single lines cannot fix.
export function isProviderUnavailable(e) {
  return ['OLLAMA_DOWN', 'OLLAMA_TIMEOUT', 'MODEL_MISSING', 'OPENAI_DOWN', 'OPENAI_TIMEOUT', 'OPENAI_AUTH'].includes(e?.code)
}
function isProviderFatal(e) {
  return isProviderUnavailable(e) || e?.code === 'OPENAI_HTTP' || e?.code === 'OPENAI_EMPTY'
}

function cleanEn(s) {
  let t = String(s || '').replace(/\s+/g, ' ').trim()
  t = t.replace(/^(?:English|Translation|Translated text)\s*[:：]\s*/i, '')
  t = t.replace(/\*+/g, '') // strip markdown emphasis the TTS would otherwise see
  const pairs = [['"', '"'], ["'", "'"], ['“', '”'], ['‘', '’']]
  for (const [a, b] of pairs) {
    if (t.length > 1 && t.startsWith(a) && t.endsWith(b)) t = t.slice(1, -1).trim()
  }
  return t
}

function batchPrompt(lines, strict = false, level = 'off') {
  const rule = levelRule(level)
  const tip = rule ? ' ' + rule : ''
  if (strict) {
    return (
      `Translate each of the ${lines.length} numbered lines below into English.${tip} ` +
      `Reply with exactly ${lines.length} lines, each starting with its number (1. to ${lines.length}.), ` +
      'in the same order. No explanations, no extra text.\n\n' +
      lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
    )
  }
  return (
    `Translate the following lines into English, without additional explanation.${tip} ` +
    'Keep exactly one output line per input line, in the same order, and keep the leading line numbers.\n\n' +
    lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
  )
}

// Parse "1. ...\n2. ..." output. A non-numbered line is treated as a wrapped continuation only
// while earlier items are still missing; text after the last item is ignored.
export function parseNumbered(text, n) {
  const got = new Array(n).fill(null)
  let last = -1
  let complete = 0
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const m = line.match(/^(\d+)\s*[.)、:：]\s*(.+)$/)
    if (m) {
      const i = Number(m[1]) - 1
      if (i >= 0 && i < n) {
        last = i
        if (got[i] == null) {
          got[i] = m[2]
          complete++
        } else {
          got[i] += ' ' + m[2]
        }
      }
      continue
    }
    if (last >= 0 && complete < n) got[last] += ' ' + line
  }
  return got.map((x) => (x == null ? null : cleanEn(x)))
}

function looksSane(zh, en) {
  if (!en || en.length < 2) return false
  if (en.length > zh.length * 8 + 160) return false // runaway / explanation appended
  return true
}

function onePrompt(text, level = 'off') {
  const rule = levelRule(level)
  return 'Translate the following segment into English, without additional explanation.' + (rule ? ' ' + rule : '') + '\n\n' + text
}

// Best-effort vocabulary check: lines whose English still has words outside the level go back to the model
// once for a simpler wording. A rewritten line is kept only when it has fewer out-of-level words;
// failures keep the original translation.
async function simplifyLines(results, zhLines, level, model, signal) {
  const flagged = []
  results.forEach((en, k) => {
    const words = outOfLevelWords(en, level)
    if (words.length) flagged.push({ k, words })
  })
  if (!flagged.length) return results
  const words = [...new Set(flagged.flatMap((f) => f.words))]
  const budget = Math.min(2048, Math.max(160, Math.round(flagged.reduce((a, f) => a + String(results[f.k]).length, 0) * 1.5) + 100))
  let parsed = null
  try {
    const raw = await generateActive(model, rewritePrompt(flagged.map((f) => results[f.k]), level, words), { signal, numPredict: budget })
    parsed = parseNumbered(raw, flagged.length)
  } catch (e) {
    if (signal?.aborted) throw e
    console.warn('[translate] simplify failed:', e.message)
    return results
  }
  if (!parsed) return results
  const next = results.slice()
  flagged.forEach((f, j) => {
    const en = parsed[j]
    if (!en || !looksSane(zhLines[f.k], en)) return
    if (outOfLevelWords(en, level).length < f.words.length) next[f.k] = en
  })
  return next
}

function isTrivial(text) {
  // numbers, punctuation, symbols only -> no translation needed
  return !/[\p{L}]/u.test(text)
}

// Translate an array of lines. Calls onLine(index, english) as each line is ready and
// onProgress(done, total) after each batch. Returns the English array (same length/order).
export async function translateLines(lines, { model = DEFAULT_MODEL, onLine, onProgress, signal, batchSize = 8, maxChars = 1400 } = {}) {
  const total = lines.length
  const out = new Array(total).fill('')
  let done = 0
  const level = vocabLevel()

  const todo = []
  for (let i = 0; i < total; i++) {
    const zh = String(lines[i] ?? '').trim()
    if (!zh || isTrivial(zh)) {
      out[i] = zh
      done++
      onLine?.(i, zh)
    } else {
      todo.push({ i, zh })
    }
  }
  onProgress?.(done, total)

  // Pack into batches bounded by line count and character budget.
  const batches = []
  let cur = []
  let chars = 0
  for (const item of todo) {
    if (cur.length && (cur.length >= batchSize || chars + item.zh.length > maxChars)) {
      batches.push(cur)
      cur = []
      chars = 0
    }
    cur.push(item)
    chars += item.zh.length
  }
  if (cur.length) batches.push(cur)

  for (const batch of batches) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    let results = null

    const tryBatch = async (items, strict = false) => {
      const budget = Math.min(2048, Math.max(160, Math.round(items.reduce((a, t) => a + t.zh.length, 0) * 2) + 100))
      const raw = await generateActive(model, batchPrompt(items.map((t) => t.zh), strict, level), { signal, numPredict: budget })
      const parsed = parseNumbered(raw, items.length)
      if (!parsed.every((en, k) => en && looksSane(items[k].zh, en))) return null
      return parsed
    }

    try {
      results = await tryBatch(batch)
    } catch (e) {
      if (signal?.aborted) throw e
      if (isProviderFatal(e)) throw e
      console.warn('[translate] batch failed:', e.message)
    }

    // Retry as two smaller, stricter batches before giving up on the batch format.
    if (!results) {
      results = []
      for (let k = 0; k < batch.length; k += 4) {
        const half = batch.slice(k, k + 4)
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
        let part = null
        try {
          part = await tryBatch(half, true)
        } catch (e) {
          if (signal?.aborted) throw e
          if (isProviderFatal(e)) throw e
        }
        if (part) {
          results.push(...part)
          continue
        }
        // Last resort: one request per line.
        for (const t of half) {
          if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
          let en = ''
          try {
            const budget = Math.min(1024, Math.max(128, t.zh.length * 4))
            en = cleanEn(await generateActive(model, onePrompt(t.zh, level), { signal, numPredict: budget }))
          } catch (e) {
            if (signal?.aborted) throw e
            if (isProviderFatal(e)) throw e
            console.warn('[translate] line failed:', e.message)
          }
          results.push(en || t.zh)
        }
      }
    }

    if (level !== 'off') results = await simplifyLines(results, batch.map((t) => t.zh), level, model, signal)

    batch.forEach((t, k) => {
      out[t.i] = results[k] || t.zh
      onLine?.(t.i, out[t.i])
    })
    done += batch.length
    onProgress?.(done, total)
  }
  return out
}

export { generateOllama, generateOpenAi }
