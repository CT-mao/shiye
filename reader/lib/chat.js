// Article chat (问文章) for the reader server: stream an answer from the configured LLM.
//   provider "openai" -> OpenAI-compatible /chat/completions (chatModel or translateModel), SSE streaming
//   provider "ollama" -> local Ollama /api/chat (pickChatModel), NDJSON streaming
// The page sends { context, messages } and receives onDelta(text) chunks.
import { openaiConfig, THINKING_MODES, ollamaUrl } from './settings.js'
import { pickChatModel } from './words.js'

const httpError = (status, message) => Object.assign(new Error(message), { status })
const providerError = (code, message) => Object.assign(new Error(message), { code })

export const NO_CHAT_MODEL =
  '没有可用的对话模型：请在 Ollama 里安装一个通用对话模型（如 qwen3.5），或在「模型设置」里配置 OpenAI 兼容接口'

const THINK_VARIANTS = [
  ['reasoning_effort', { reasoning_effort: 'none' }],
  ['enable_thinking', { enable_thinking: false }],
  ['thinking', { thinking: { type: 'disabled' } }],
  ['chat_template_kwargs', { chat_template_kwargs: { enable_thinking: false } }],
]
const THINK_LABEL = {
  auto: '自动',
  none: '不发送（模型默认）',
  reasoning_effort: 'reasoning_effort: "none"',
  enable_thinking: 'enable_thinking: false',
  thinking: 'thinking: {"type":"disabled"}',
  chat_template_kwargs: 'chat_template_kwargs: {"enable_thinking":false}',
}
const thinkingCache = new Map()

function systemPrompt(context) {
  const body = String(context || '').trim().slice(0, 60000)
  return (
    '你是「拾页」的阅读助手。下面是用户正在阅读的文章内容（每行前有行号；中文文章附有英文译文）。\n' +
    '请基于这些内容回答用户的问题：\n' +
    '- 优先依据原文，必要时引用行号，例如「第 12 行」。\n' +
    '- 文章没有提到的内容要明确说明，不要编造。\n' +
    '- 回答简洁、有条理，使用与用户提问相同的语言。\n' +
    '- 可以使用简单的 Markdown（列表、加粗、引用）。\n\n' +
    (body ? `<article>\n${body}\n</article>` : '（用户没有提供文章正文；请根据标题和问题回答，并说明看不到正文。）')
  )
}

// Turn the page's chat turns + article context into LLM messages.
export function buildChatMessages(context, turns) {
  const history = []
  for (const t of Array.isArray(turns) ? turns.slice(-24) : []) {
    if (!t || (t.role !== 'user' && t.role !== 'assistant')) continue
    const content = String(t.content ?? '').trim().slice(0, 6000)
    if (content) history.push({ role: t.role, content })
  }
  while (history.length && history[0].role !== 'user') history.shift()
  if (!history.length || history[history.length - 1].role !== 'user') {
    throw httpError(400, '缺少提问内容')
  }
  return [{ role: 'system', content: systemPrompt(context) }, ...history]
}

export async function resolveChatTarget() {
  const cfg = openaiConfig()
  if (cfg) return { provider: 'openai', model: cfg.chatModel || cfg.translateModel, cfg }
  const model = await pickChatModel()
  if (!model) throw httpError(503, NO_CHAT_MODEL)
  return { provider: 'ollama', model, cfg: null }
}

function withTimeout(signal, ms) {
  const timeout = AbortSignal.timeout(ms)
  if (!signal) return timeout
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal
}

function openAiDetailFrom(text, j) {
  const raw = j?.error?.message ?? j?.error ?? j?.message ?? text ?? ''
  return String(typeof raw === 'string' ? raw : JSON.stringify(raw)).replace(/\s+/g, ' ').slice(0, 200)
}

function openAiFailure(status, detail, model) {
  if (status === 401 || status === 403) {
    return providerError('OPENAI_AUTH', `OpenAI 兼容接口鉴权失败（HTTP ${status}），请检查 API Key${detail ? '：' + detail : ''}`)
  }
  if (
    status === 404 ||
    (status === 400 && /model[^.]{0,60}(not found|not exist|does not exist|unknown|invalid)|unknown model|invalid model/i.test(detail))
  ) {
    return providerError('MODEL_MISSING', `OpenAI 兼容接口找不到模型 ${model} 或接口路径（HTTP ${status}）${detail ? '：' + detail : ''}`)
  }
  if (status === 429) return providerError('OPENAI_HTTP', `OpenAI 兼容接口限流或额度不足（HTTP 429）${detail ? '：' + detail : ''}`)
  return providerError('OPENAI_HTTP', `OpenAI 兼容接口返回 HTTP ${status}${detail ? '：' + detail : ''}`)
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

function deltaText(d) {
  let piece = d?.content
  if (Array.isArray(piece)) piece = piece.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
  return typeof piece === 'string' ? piece : ''
}

async function readOpenAiStream(r, model, onDelta) {
  const ct = String(r.headers.get('content-type') || '').toLowerCase()
  if (!ct.includes('text/event-stream') && r.body) {
    // Some gateways ignore stream:true and return one JSON body.
    const text = await r.text()
    let j = null
    try {
      j = JSON.parse(text)
    } catch {}
    if (j?.error) throw openAiFailure(200, openAiDetailFrom(text, j), model)
    const piece = deltaText(j?.choices?.[0]?.message || j?.choices?.[0]?.delta)
    if (piece) onDelta(piece)
    return piece
  }
  if (!r.body) return ''
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let content = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (!data || data === '[DONE]') continue
        let j
        try {
          j = JSON.parse(data)
        } catch {
          continue
        }
        if (j?.error) throw openAiFailure(200, openAiDetailFrom('', j), model)
        const piece = deltaText(j?.choices?.[0]?.delta || j?.choices?.[0]?.message)
        if (piece) {
          content += piece
          onDelta(piece)
        }
      }
    }
    const tail = buf.trim()
    if (tail.startsWith('data:')) {
      const data = tail.slice(5).trim()
      if (data && data !== '[DONE]') {
        try {
          const j = JSON.parse(data)
          if (j?.error) throw openAiFailure(200, openAiDetailFrom('', j), model)
          const piece = deltaText(j?.choices?.[0]?.delta || j?.choices?.[0]?.message)
          if (piece) {
            content += piece
            onDelta(piece)
          }
        } catch (e) {
          if (e?.code) throw e
        }
      }
    }
  } finally {
    reader.cancel().catch(() => {})
  }
  return content
}

async function streamOpenAi(cfg, model, messages, signal, onDelta, timeoutMs) {
  const base = String(cfg?.baseUrl || '').replace(/\/+$/, '')
  if (!base) throw providerError('OPENAI_DOWN', 'OpenAI 兼容接口尚未配置 Base URL')
  const url = base + '/chat/completions'
  const headers = { 'content-type': 'application/json', accept: 'text/event-stream, application/json' }
  if (cfg.apiKey) headers.authorization = 'Bearer ' + cfg.apiKey
  const mode = THINKING_MODES.includes(cfg?.thinkingOff) ? cfg.thinkingOff : 'auto'

  const attempt = async (variant) => {
    const body = { model, messages, stream: true, temperature: 0.4, max_tokens: 1600 }
    const v = THINK_VARIANTS.find((x) => x[0] === variant)
    if (v) Object.assign(body, v[1])
    let r
    try {
      r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: withTimeout(signal, timeoutMs) })
    } catch (e) {
      if (signal?.aborted) throw e
      if (e?.name === 'TimeoutError') throw providerError('OPENAI_TIMEOUT', `OpenAI 兼容接口请求超时（${Math.round(timeoutMs / 1000)} s）`)
      throw providerError('OPENAI_DOWN', `无法连接 OpenAI 兼容接口（${base}），请检查 Base URL 与网络`)
    }
    if (!r.ok) {
      const text = await r.text().catch(() => '')
      let j = null
      try {
        j = JSON.parse(text)
      } catch {}
      throw openAiFailure(r.status, openAiDetailFrom(text, j), model)
    }
    try {
      return await readOpenAiStream(r, model, onDelta)
    } catch (e) {
      if (e?.code) throw e
      if (signal?.aborted) throw e
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
        throw providerError('OPENAI_TIMEOUT', `OpenAI 兼容接口响应超时（${Math.round(timeoutMs / 1000)} s）`)
      }
      throw providerError('OPENAI_DOWN', 'OpenAI 兼容接口响应中断，请检查网络')
    }
  }

  if (mode !== 'auto') {
    const content = await attempt(mode === 'none' ? '' : mode)
    if (!String(content).trim()) throw emptyReplyError(mode)
    return content
  }

  const key = base + '|' + model
  const remembered = thinkingCache.get(key) || ''
  let content = await attempt(remembered)
  if (String(content).trim()) {
    if (remembered) thinkingCache.set(key, remembered)
    return content
  }
  for (const [variant] of THINK_VARIANTS) {
    if (variant === remembered) continue
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    content = await attempt(variant)
    if (String(content).trim()) {
      thinkingCache.set(key, variant)
      return content
    }
  }
  throw emptyReplyError('auto')
}

async function streamOllama(model, messages, signal, onDelta, timeoutMs) {
  const base = ollamaUrl()
  const run = async (think) => {
    const body = {
      model,
      messages,
      stream: true,
      keep_alive: '20m',
      options: { temperature: 0.4, num_predict: 1600 },
    }
    if (think === false) body.think = false
    let r
    try {
      r = await fetch(base + '/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: withTimeout(signal, timeoutMs),
      })
    } catch (e) {
      if (signal?.aborted) throw e
      if (e?.name === 'TimeoutError') throw providerError('OLLAMA_TIMEOUT', 'Ollama 回答超时')
      throw providerError('OLLAMA_DOWN', `无法连接 Ollama（${base}），请确认 Ollama 已启动，且本机与它网络互通`)
    }
    if (r.status === 404) {
      const text = await r.text().catch(() => '')
      throw providerError('MODEL_MISSING', `Ollama 里没有模型 ${model}${text ? '（' + text.slice(0, 120) + '）' : ''}`)
    }
    if (r.status === 400 && think === false) return { retry: true }
    if (!r.ok) {
      throw providerError('OLLAMA_HTTP', `Ollama 返回 HTTP ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`)
    }
    const ct = String(r.headers.get('content-type') || '').toLowerCase()
    if (!r.body || ct.includes('application/json')) {
      const j = await r.json().catch(() => null)
      if (j?.error) throw providerError('OLLAMA_HTTP', String(j.error).slice(0, 200))
      const piece = String(j?.message?.content || '')
      if (piece) onDelta(piece)
      return { content: piece }
    }
    const reader = r.body.getReader()
    const dec = new TextDecoder()
    let buf = ''
    let content = ''
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let nl
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim()
          buf = buf.slice(nl + 1)
          if (!line) continue
          let j
          try {
            j = JSON.parse(line)
          } catch {
            continue
          }
          if (j?.error) throw providerError('OLLAMA_HTTP', String(j.error).slice(0, 200))
          const piece = String(j?.message?.content || '')
          if (piece) {
            content += piece
            onDelta(piece)
          }
          if (j?.done) return { content }
        }
      }
    } catch (e) {
      if (e?.code) throw e
      if (signal?.aborted) throw e
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw providerError('OLLAMA_TIMEOUT', 'Ollama 回答超时')
      throw providerError('OLLAMA_DOWN', 'Ollama 连接中断')
    } finally {
      reader.cancel().catch(() => {})
    }
    return { content }
  }
  let res = await run(false)
  if (res?.retry) res = await run(undefined)
  if (!String(res?.content || '').trim()) {
    throw providerError('OLLAMA_EMPTY', 'Ollama 返回了空回答：请换一个通用对话模型（如 qwen3.5）或在「模型设置」里关闭思考')
  }
  return res.content
}

// Stream an answer. onDelta(text) is called with each chunk. Returns { provider, model, text, ms }.
export async function streamChat({ context = '', messages = [], signal, onDelta, target: preset } = {}) {
  const msgs = buildChatMessages(context, messages)
  const target = preset || (await resolveChatTarget())
  const t0 = performance.now()
  let text = ''
  const emit = (piece) => {
    if (!piece) return
    text += piece
    onDelta?.(piece)
  }
  if (target.provider === 'openai') {
    await streamOpenAi(target.cfg, target.model, msgs, signal, emit, 180000)
  } else {
    await streamOllama(target.model, msgs, signal, emit, 180000)
  }
  return { provider: target.provider, model: target.model, text, ms: Math.round(performance.now() - t0) }
}
