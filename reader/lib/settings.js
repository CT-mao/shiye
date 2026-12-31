// Model provider settings for 拾页 (persisted in reader/data/settings.json).
//   provider "ollama"  -> local Ollama native API (default)
//   provider "openai"  -> any OpenAI-compatible /chat/completions endpoint
// The API key never leaves the server: GET /api/settings only returns a masked hint.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LEVEL_IDS } from './vocab-level.js'

const DATA_DIR = process.env.SHIYE_DATA_DIR
  ? resolve(process.env.SHIYE_DATA_DIR)
  : fileURLToPath(new URL('../data/', import.meta.url))
const FILE = join(DATA_DIR, 'settings.json')

const httpError = (status, message) => Object.assign(new Error(message), { status })
// How to switch off hidden reasoning on OpenAI-compatible models. "auto" probes on empty replies;
// "none" never sends or probes; the others send one specific parameter on every request.
export const THINKING_MODES = ['auto', 'none', 'reasoning_effort', 'enable_thinking', 'thinking', 'chat_template_kwargs']
// Where the local Ollama listens. The default comes from OLLAMA_URL; the app can change it at runtime
// (e.g. a phone reaching the Ollama on a PC over the LAN).
export const DEFAULT_OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '')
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
    throw httpError(400, 'Ollama 地址不是有效的 URL，例如 http://127.0.0.1:11434')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw httpError(400, 'Ollama 地址只支持 http / https')
  return (u.origin + u.pathname.replace(/\/+$/, '')).replace(/\/+$/, '')
}

let settings = DEFAULTS()
let loadPromise = null
let writeChain = Promise.resolve()

export async function loadSettings() {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const raw = JSON.parse(await readFile(FILE, 'utf8'))
        const o = raw?.openai && typeof raw.openai === 'object' ? raw.openai : {}
        let url = DEFAULT_OLLAMA_URL
        if (typeof raw?.ollamaUrl === 'string' && raw.ollamaUrl.trim()) {
          try {
            url = normalizeOllamaUrl(raw.ollamaUrl)
          } catch {}
        }
        settings = {
          provider: raw?.provider === 'openai' ? 'openai' : 'ollama',
          ollamaUrl: url,
          translateEngine: raw?.translateEngine === 'offline' ? 'offline' : 'llm',
          level: LEVEL_IDS.includes(raw?.level) ? raw.level : 'off',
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

// The Ollama base URL in use right now (no trailing slash).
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

// "https://api.openai.com" -> "https://api.openai.com/v1"; existing paths (e.g. /v1, /api/v1) are kept.
// A pasted full endpoint (".../v1/chat/completions") is trimmed back to its base path.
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

// Non-null when OpenAI-compatible mode is active and usable; otherwise the local Ollama path is used.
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
      // Same leniency as the hidden OpenAI Base URL: switching away must not fail on a half-typed address.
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
      // Local Ollama mode should still save even if the hidden OpenAI Base URL is half-typed.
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
  writeChain = writeChain
    .then(async () => {
      await mkdir(DATA_DIR, { recursive: true })
      const tmp = FILE + '.tmp'
      await writeFile(tmp, JSON.stringify(settings, null, 1), 'utf8')
      await rename(tmp, FILE)
    })
    .catch((e) => console.warn('[settings] save failed:', e.message))
  await writeChain
  return publicSettings()
}

// Ask an OpenAI-compatible endpoint for its model list (GET {base}/models). Used by "测试连接".
export async function probeOpenAi({ baseUrl, apiKey } = {}) {
  await loadSettings()
  const base = normalizeBaseUrl(baseUrl || settings.openai.baseUrl)
  if (!base) throw httpError(400, '请先填写接口地址（Base URL）')
  // undefined/null -> use the saved key; '' -> explicitly test without a key.
  const key = apiKey === undefined || apiKey === null ? settings.openai.apiKey : String(apiKey).trim()
  const t0 = performance.now()
  let r
  try {
    r = await fetch(base + '/models', {
      headers: { accept: 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
      signal: AbortSignal.timeout(10000),
    })
  } catch (e) {
    throw httpError(502, `无法连接 ${base}（${e?.name === 'TimeoutError' ? '超时' : '网络错误'}）`)
  }
  const text = await r.text().catch(() => '')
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
