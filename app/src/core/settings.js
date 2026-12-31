// Model provider settings for the 拾页 app (persisted in the storage adapter, SQLite on device).
//   provider "ollama"  -> Ollama native API at ollamaUrl (default http://127.0.0.1:11434; a phone can point at a PC on the LAN)
//   provider "openai"  -> any OpenAI-compatible /chat/completions endpoint
// The API key is only ever kept in storage and never returned by publicSettings() (masked hint only).
import { getStorage } from './context.js'
import { httpText } from '../platform.js'
import { LEVEL_IDS } from './vocab-level.js'

const httpError = (status, message) => Object.assign(new Error(message), { status })
export const THINKING_MODES = ['auto', 'none', 'reasoning_effort', 'enable_thinking', 'thinking', 'chat_template_kwargs']
export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
const DEFAULTS = () => ({
  provider: 'ollama',
  ollamaUrl: DEFAULT_OLLAMA_URL,
  // article translation engine: "llm" (Ollama / OpenAI-compatible) or "offline" (TinyTranslate WASM zh->en)
  translateEngine: 'llm',
  // vocabulary learning level for translation: "off" (no constraint) or one of LEVEL_IDS
  level: 'off',
  openai: { baseUrl: '', apiKey: '', translateModel: '', chatModel: '', thinkingOff: 'auto', stream: false },
})

// "192.168.1.10:11434" -> "http://192.168.1.10:11434"; empty -> the default; trailing slashes are dropped.
export function normalizeOllamaUrl(input) {
  const s = String(input ?? '').trim()
  if (!s) return DEFAULT_OLLAMA_URL
  let u
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : 'http://' + s)
  } catch {
    throw httpError(400, 'Ollama 地址不是有效的 URL，例如 http://192.168.1.10:11434')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw httpError(400, 'Ollama 地址只支持 http / https')
  return (u.origin + u.pathname.replace(/\/+$/, '')).replace(/\/+$/, '')
}

// "https://api.openai.com" -> "https://api.openai.com/v1"; existing paths (e.g. /v1, /api/v1) are kept.
export function normalizeBaseUrl(input) {
  const s = String(input || '').trim()
  if (!s) return ''
  let u
  try {
    u = new URL(s)
  } catch {
    throw httpError(400, '接口地址不是有效的 URL，例如 https://api.openai.com/v1')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw httpError(400, '接口地址只支持 http / https')
  let path = u.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '').replace(/\/+$/, '')
  if (!path) path = '/v1'
  return u.origin + path
}

let settings = DEFAULTS()
let loadPromise = null

export async function loadSettings() {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const raw = await getStorage().getSetting('model')
        if (!raw) return
        const r = JSON.parse(raw)
        const o = r?.openai && typeof r.openai === 'object' ? r.openai : {}
        let url = DEFAULT_OLLAMA_URL
        if (typeof r?.ollamaUrl === 'string' && r.ollamaUrl.trim()) {
          try {
            url = normalizeOllamaUrl(r.ollamaUrl)
          } catch {}
        }
        settings = {
          provider: r?.provider === 'openai' ? 'openai' : 'ollama',
          ollamaUrl: url,
          translateEngine: r?.translateEngine === 'offline' ? 'offline' : 'llm',
          level: LEVEL_IDS.includes(r?.level) ? r.level : 'off',
          openai: {
            baseUrl: typeof o.baseUrl === 'string' ? o.baseUrl : '',
            apiKey: typeof o.apiKey === 'string' ? o.apiKey : '',
            translateModel: typeof o.translateModel === 'string' ? o.translateModel : '',
            chatModel: typeof o.chatModel === 'string' ? o.chatModel : '',
            thinkingOff: THINKING_MODES.includes(o.thinkingOff) ? o.thinkingOff : 'auto',
            stream: o.stream === true,
          },
        }
      } catch {}
    })()
  }
  await loadPromise
  return settings
}

export function getSettings() {
  return settings
}

export function ollamaUrl() {
  return settings.ollamaUrl || DEFAULT_OLLAMA_URL
}

// Vocabulary learning level in use right now ("off" = no constraint).
export function vocabLevel() {
  return LEVEL_IDS.includes(settings.level) ? settings.level : 'off'
}

// Article translation engine: "llm" (default) or "offline" (TinyTranslate in the browser).
export function translateEngine() {
  return settings.translateEngine === 'offline' ? 'offline' : 'llm'
}

export function openaiConfig() {
  if (settings.provider !== 'openai' || !settings.openai.baseUrl || !settings.openai.translateModel) return null
  return {
    baseUrl: settings.openai.baseUrl,
    apiKey: settings.openai.apiKey,
    translateModel: settings.openai.translateModel,
    chatModel: settings.openai.chatModel || settings.openai.translateModel,
    thinkingOff: settings.openai.thinkingOff || 'auto',
    stream: Boolean(settings.openai.stream),
  }
}

const maskKey = (k) => {
  const s = String(k || '')
  if (!s) return ''
  return s.length <= 8 ? '••••' : `${s.slice(0, 3)}…${s.slice(-4)}`
}

export function publicSettings() {
  return {
    provider: settings.provider,
    active: openaiConfig() ? 'openai' : 'ollama',
    ollamaUrl: ollamaUrl(),
    translateEngine: translateEngine(),
    level: vocabLevel(),
    openai: {
      baseUrl: settings.openai.baseUrl,
      translateModel: settings.openai.translateModel,
      chatModel: settings.openai.chatModel,
      thinkingOff: settings.openai.thinkingOff || 'auto',
      stream: Boolean(settings.openai.stream),
      apiKeySet: Boolean(settings.openai.apiKey),
      apiKeyHint: maskKey(settings.openai.apiKey),
    },
  }
}

export async function saveSettings(input = {}) {
  await loadSettings()
  const provider = input.provider === undefined ? settings.provider : input.provider
  if (provider !== 'ollama' && provider !== 'openai') throw httpError(400, '未知的模型来源')
  const o = input.openai && typeof input.openai === 'object' ? input.openai : {}
  const next = {
    provider,
    ollamaUrl: settings.ollamaUrl || DEFAULT_OLLAMA_URL,
    translateEngine: translateEngine(),
    level: vocabLevel(),
    openai: { ...settings.openai },
  }
  if (input.translateEngine !== undefined) {
    const eng = String(input.translateEngine || '').trim().toLowerCase()
    if (eng !== 'llm' && eng !== 'offline') throw httpError(400, '未知的翻译引擎')
    next.translateEngine = eng
  }
  if (input.level !== undefined) {
    const lv = String(input.level ?? 'off').trim().toLowerCase() || 'off'
    if (!LEVEL_IDS.includes(lv)) throw httpError(400, '未知的学习难度')
    next.level = lv
  }
  if (input.ollamaUrl !== undefined) {
    const raw = String(input.ollamaUrl || '').trim()
    if (provider === 'ollama') next.ollamaUrl = normalizeOllamaUrl(raw)
    else {
      try {
        next.ollamaUrl = normalizeOllamaUrl(raw)
      } catch {
        next.ollamaUrl = raw.slice(0, 400)
      }
    }
  }
  if (o.baseUrl !== undefined) {
    const raw = String(o.baseUrl || '').trim()
    if (provider === 'openai') next.openai.baseUrl = normalizeBaseUrl(raw)
    else {
      try {
        next.openai.baseUrl = normalizeBaseUrl(raw)
      } catch {
        next.openai.baseUrl = raw.slice(0, 400)
      }
    }
  }
  if (o.translateModel !== undefined) next.openai.translateModel = String(o.translateModel || '').trim().slice(0, 120)
  if (o.chatModel !== undefined) next.openai.chatModel = String(o.chatModel || '').trim().slice(0, 120)
  if (o.thinkingOff !== undefined) {
    const t = String(o.thinkingOff || '').trim()
    if (!THINKING_MODES.includes(t)) throw httpError(400, '未知的关闭思考方式')
    next.openai.thinkingOff = t
  }
  if (o.stream !== undefined) next.openai.stream = o.stream === true || o.stream === 'true' || o.stream === 1
  if (input.clearKey) next.openai.apiKey = ''
  else if (typeof o.apiKey === 'string' && o.apiKey.trim()) next.openai.apiKey = o.apiKey.trim().slice(0, 400)
  if (next.provider === 'openai') {
    if (!next.openai.baseUrl) throw httpError(400, '请填写 OpenAI 兼容接口地址（Base URL）')
    if (!next.openai.translateModel) throw httpError(400, '请填写翻译模型名称')
  }
  settings = next
  try {
    await getStorage().setSetting('model', JSON.stringify(settings))
  } catch (e) {
    console.warn('[settings] save failed:', e?.message || e)
  }
  return publicSettings()
}

// Probe the Ollama at probeUrl (an unsaved edit) or the saved address: GET /api/tags.
export async function probeOllama(probeUrl) {
  await loadSettings()
  let url
  try {
    url = probeUrl === undefined || probeUrl === null || String(probeUrl).trim() === '' ? ollamaUrl() : normalizeOllamaUrl(probeUrl)
  } catch (e) {
    throw httpError(e.status || 400, e.message)
  }
  const t0 = performance.now()
  let r
  try {
    r = await httpText(url + '/api/tags', { timeoutMs: 5000 })
  } catch (e) {
    throw httpError(502, `无法连接 Ollama（${url}），请确认 Ollama 已启动，且本机与它网络互通`)
  }
  if (!r.ok) throw httpError(502, `无法连接 Ollama（${url}），请确认 Ollama 已启动，且本机与它网络互通`)
  let j = null
  try {
    j = JSON.parse(r.text)
  } catch {}
  const names = (j?.models || []).map((m) => m.name)
  const models = names.filter((n) => /hy-mt|hunyuan/i.test(n))
  const chat = names.filter((n) => !/hy-mt|hunyuan|embed|ocr|cloud|coder|minicpm|vision|audio|tts|whisper/i.test(n))
  const chatModel = ['qwen3\\.5', 'qwen3', 'qwen2\\.5', 'llama3', 'gemma', 'mistral', 'deepseek', 'ornith', 'glm'].map((p) => chat.find((n) => new RegExp(p, 'i').test(n))).find(Boolean) || chat[0] || ''
  return {
    ok: true,
    ms: Math.round(performance.now() - t0),
    ollamaUrl: url,
    models,
    chatModel,
    message: models.length ? 'Ollama 连接正常' : 'Ollama 已连接，但还没有 Hunyuan-MT 翻译模型',
  }
}

// Ask an OpenAI-compatible endpoint for its model list (GET {base}/models). Used by "测试连接".
export async function probeOpenAi({ baseUrl, apiKey } = {}) {
  await loadSettings()
  const base = normalizeBaseUrl(baseUrl || settings.openai.baseUrl)
  if (!base) throw httpError(400, '请先填写接口地址（Base URL）')
  const key = apiKey === undefined || apiKey === null ? settings.openai.apiKey : String(apiKey).trim()
  const t0 = performance.now()
  let r
  try {
    r = await httpText(base + '/models', { headers: { accept: 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) }, timeoutMs: 10000 })
  } catch (e) {
    throw httpError(502, `无法连接 ${base}（${e?.name === 'TimeoutError' ? '超时' : '网络错误'}）`)
  }
  const text = r.text
  let j = null
  try {
    j = JSON.parse(text)
  } catch {}
  if (!r.ok) {
    const detail = String(j?.error?.message || j?.message || text.replace(/\s+/g, ' ')).slice(0, 160)
    if (r.status === 401 || r.status === 403) throw httpError(502, `鉴权失败（HTTP ${r.status}），请检查 API Key${detail ? '：' + detail : ''}`)
    throw httpError(502, `接口返回 HTTP ${r.status}${detail ? '：' + detail : ''}`)
  }
  if (j === null && text.trim()) throw httpError(502, '接口返回的不是 JSON，请检查 Base URL 是否正确')
  const models = Array.isArray(j?.data) ? j.data.map((m) => m?.id).filter((x) => typeof x === 'string') : []
  return {
    ok: true,
    baseUrl: base,
    ms: Math.round(performance.now() - t0),
    models,
    message: models.length ? `连接成功，发现 ${models.length} 个模型` : '连接成功（接口未返回模型列表，请手动填写模型名称）',
  }
}
