// Article chat (问文章) for the app: same contract as reader/lib/chat.js, using the native HTTP adapter.
// The app's HTTP adapter buffers responses, so the answer arrives in one piece and is emitted as one delta.
import { openaiConfig, THINKING_MODES, ollamaUrl } from './settings.js'
import { pickChatModel } from './words.js'
import { httpText } from '../platform.js'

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

export function buildChatMessages(context, turns) {
  const history = []
  for (const t of Array.isArray(turns) ? turns.slice(-24) : []) {
    if (!t || (t.role !== 'user' && t.role !== 'assistant')) continue
    const content = String(t.content ?? '').trim().slice(0, 6000)
    if (content) history.push({ role: t.role, content })
  }
  while (history.length && history[0].role !== 'user') history.shift()
  if (!history.length || history[history.length - 1].role !== 'user') throw httpError(400, '缺少提问内容')
  return [{ role: 'system', content: systemPrompt(context) }, ...history]
}

export async function resolveChatTarget() {
  const cfg = openaiConfig()
  if (cfg) return { provider: 'openai', model: cfg.chatModel || cfg.translateModel, cfg }
  const model = await pickChatModel()
  if (!model) throw httpError(503, NO_CHAT_MODEL)
  return { provider: 'ollama', model, cfg: null }
}

function contentFromMessage(msg) {
  let c = msg?.content
  if (Array.isArray(c)) c = c.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
  return typeof c === 'string' ? c : ''
}

function parseSseText(text) {
  let content = ''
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
    content += contentFromMessage(ch.delta || ch.message)
  }
  if (err) throw providerError('OPENAI_HTTP', `OpenAI 兼容接口返回错误：${String(err?.message || err).slice(0, 200)}`)
  return content
}

function openAiDetail(r, j) {
  const raw = j?.error?.message ?? j?.error ?? j?.message ?? r.text ?? ''
  return String(typeof raw === 'string' ? raw : JSON.stringify(raw)).replace(/\s+/g, ' ').slice(0, 200)
}

function openAiFailure(r, j, model) {
  const detail = openAiDetail(r, j)
  if (r.status === 401 || r.status === 403) {
    return providerError('OPENAI_AUTH', `OpenAI 兼容接口鉴权失败（HTTP ${r.status}），请检查 API Key${detail ? '：' + detail : ''}`)
  }
  if (
    r.status === 404 ||
    (r.status === 400 && /model[^.]{0,60}(not found|not exist|does not exist|unknown|invalid)|unknown model|invalid model/i.test(detail))
  ) {
    return providerError('MODEL_MISSING', `OpenAI 兼容接口找不到模型 ${model} 或接口路径（HTTP ${r.status}）${detail ? '：' + detail : ''}`)
  }
  if (r.status === 429) return providerError('OPENAI_HTTP', `OpenAI 兼容接口限流或额度不足（HTTP 429）${detail ? '：' + detail : ''}`)
  return providerError('OPENAI_HTTP', `OpenAI 兼容接口返回 HTTP ${r.status}${detail ? '：' + detail : ''}`)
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

async function chatOpenAi(cfg, model, messages, signal, timeoutMs) {
  const base = String(cfg?.baseUrl || '').replace(/\/+$/, '')
  if (!base) throw providerError('OPENAI_DOWN', 'OpenAI 兼容接口尚未配置 Base URL')
  const url = base + '/chat/completions'
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }
  if (cfg.apiKey) headers.authorization = 'Bearer ' + cfg.apiKey
  const mode = THINKING_MODES.includes(cfg?.thinkingOff) ? cfg.thinkingOff : 'auto'

  const attempt = async (variant) => {
    const body = { model, messages, stream: false, temperature: 0.4, max_tokens: 1600 }
    const v = THINK_VARIANTS.find((x) => x[0] === variant)
    if (v) Object.assign(body, v[1])
    let r
    try {
      r = await httpText(url, { method: 'POST', headers, json: body, timeoutMs, signal })
    } catch (e) {
      if (signal?.aborted) throw e
      if (e?.name === 'TimeoutError') throw providerError('OPENAI_TIMEOUT', `OpenAI 兼容接口请求超时（${Math.round(timeoutMs / 1000)} s）`)
      throw providerError('OPENAI_DOWN', `无法连接 OpenAI 兼容接口（${base}），请检查 Base URL 与网络`)
    }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const text = r.text || ''
    const ct = String(r.headers?.['content-type'] || '').toLowerCase()
    let j = null
    if (r.ok && (ct.includes('text/event-stream') || /^\s*(?:data|event):/.test(text))) {
      const content = parseSseText(text)
      if (!String(content).trim()) throw emptyReplyError(variant)
      return content
    }
    try {
      j = JSON.parse(text)
    } catch {}
    if (!r.ok) throw openAiFailure(r, j, model)
    if (j?.error) throw openAiFailure(r, j, model)
    const content = contentFromMessage(j?.choices?.[0]?.message).trim()
    if (!content) throw emptyReplyError(variant)
    return content
  }

  if (mode !== 'auto') return attempt(mode === 'none' ? '' : mode)
  const key = base + '|' + model
  const remembered = thinkingCache.get(key) || ''
  try {
    const content = await attempt(remembered)
    if (remembered) thinkingCache.set(key, remembered)
    return content
  } catch (e) {
    if (e?.code !== 'OPENAI_EMPTY') throw e
  }
  for (const [variant] of THINK_VARIANTS) {
    if (variant === remembered) continue
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      const content = await attempt(variant)
      thinkingCache.set(key, variant)
      return content
    } catch (e) {
      if (e?.code !== 'OPENAI_EMPTY') throw e
    }
  }
  throw emptyReplyError('auto')
}

async function chatOllama(model, messages, signal, timeoutMs) {
  const base = ollamaUrl()
  const run = async (think) => {
    const body = {
      model,
      messages,
      stream: false,
      keep_alive: '20m',
      options: { temperature: 0.4, num_predict: 1600 },
    }
    if (think === false) body.think = false
    let r
    try {
      r = await httpText(base + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, json: body, timeoutMs, signal })
    } catch (e) {
      if (signal?.aborted) throw e
      if (e?.name === 'TimeoutError') throw providerError('OLLAMA_TIMEOUT', 'Ollama 回答超时')
      throw providerError('OLLAMA_DOWN', `无法连接 Ollama（${base}），请确认 Ollama 已启动，且本机与它网络互通`)
    }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    let j = null
    try {
      j = JSON.parse(r.text || '')
    } catch {}
    if (r.status === 400 && think === false) return { retry: true }
    if (r.status === 404) {
      throw providerError('MODEL_MISSING', `Ollama 里没有模型 ${model}${r.text ? '（' + r.text.slice(0, 120) + '）' : ''}`)
    }
    if (!r.ok) throw providerError('OLLAMA_HTTP', `Ollama 返回 HTTP ${r.status}: ${(r.text || '').slice(0, 200)}`)
    if (j?.error) throw providerError('OLLAMA_HTTP', String(j.error).slice(0, 200))
    return { content: contentFromMessage(j?.message).trim() }
  }
  let res = await run(false)
  if (res?.retry) res = await run(undefined)
  if (!res?.content) {
    throw providerError('OLLAMA_EMPTY', 'Ollama 返回了空回答：请换一个通用对话模型（如 qwen3.5）或在「模型设置」里关闭思考')
  }
  return res.content
}

export async function streamChat({ context = '', messages = [], signal, onDelta, target: preset } = {}) {
  const msgs = buildChatMessages(context, messages)
  const target = preset || (await resolveChatTarget())
  const t0 = performance.now()
  const text =
    target.provider === 'openai'
      ? await chatOpenAi(target.cfg, target.model, msgs, signal, 180000)
      : await chatOllama(target.model, msgs, signal, 180000)
  if (text) onDelta?.(text)
  return { provider: target.provider, model: target.model, text, ms: Math.round(performance.now() - t0) }
}
