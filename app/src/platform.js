// Platform adapter for the 拾页 app: native (Capacitor) vs a plain browser (dev / Node tests).
//   - httpRequest: one request API on top of CapacitorHttp (native network stack, no CORS) or fetch (web)
//   - ASSET_BASE: where the bundled web assets (index.html, data/, tts/) live
import { Capacitor, CapacitorHttp } from '@capacitor/core'

export const isNative = Capacitor.isNativePlatform()
export const platform = Capacitor.getPlatform() // 'android' | 'ios' | 'web'

// Root URL of the bundled web assets (the page itself; works for the esbuild bundle and for plain modules).
export const ASSET_BASE = (() => {
  try {
    if (typeof document !== 'undefined' && document.baseURI) return new URL('./', document.baseURI).href
  } catch {}
  try {
    return new URL('./', import.meta.url).href
  } catch {
    return './'
  }
})()

function b64ToBytes(b64) {
  const bin = atob(String(b64 || ''))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function lowerHeaders(h) {
  const out = {}
  for (const [k, v] of Object.entries(h || {})) out[String(k).toLowerCase()] = String(v)
  return out
}

const abortError = () => new DOMException('Aborted', 'AbortError')

function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms)
  const c = new AbortController()
  setTimeout(() => c.abort(), ms)
  return c.signal
}

// One HTTP request. Never throws on HTTP error statuses; throws (TimeoutError / TypeError / AbortError) on transport failures.
// opts: { method, headers, json (object -> JSON body), body (string), timeoutMs, responseType: 'text' | 'bytes', signal }
export async function httpRequest(url, opts = {}) {
  const { method = 'GET', headers = {}, json, body, timeoutMs = 30000, responseType = 'text', signal } = opts
  if (signal?.aborted) throw abortError()
  const reqHeaders = { ...headers }
  let data
  if (json !== undefined) {
    data = json
    if (!Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-type')) reqHeaders['content-type'] = 'application/json'
  } else if (body !== undefined) {
    data = body
  }

  if (!isNative) {
    const t = timeoutSignal(timeoutMs)
    const sig = signal ? (typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, t]) : signal) : t
    const res = await fetch(url, {
      method,
      headers: reqHeaders,
      body: data === undefined ? undefined : typeof data === 'string' ? data : JSON.stringify(data),
      signal: sig,
    })
    const bytes = new Uint8Array(await res.arrayBuffer())
    const text = new TextDecoder().decode(bytes)
    return { status: res.status, ok: res.ok, url: res.url || url, headers: lowerHeaders(Object.fromEntries(res.headers.entries())), bytes, text }
  }

  let res
  try {
    const req = CapacitorHttp.request({
      url,
      method,
      headers: reqHeaders,
      data,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: responseType === 'bytes' ? 'arraybuffer' : 'text',
    })
    if (signal) {
      const abort = new Promise((_, reject) => {
        if (signal.aborted) reject(abortError())
        else signal.addEventListener('abort', () => reject(abortError()), { once: true })
      })
      res = await Promise.race([req, abort])
    } else {
      res = await req
    }
  } catch (e) {
    if (e?.name === 'AbortError' || signal?.aborted) throw abortError()
    const msg = String(e?.message || e || '')
    const timeout = /time|timeout|timed out/i.test(msg)
    throw Object.assign(new Error(timeout ? '请求超时' : '网络请求失败'), {
      name: timeout ? 'TimeoutError' : 'TypeError',
      cause: { code: msg.slice(0, 120) },
    })
  }
  const h = lowerHeaders(res.headers)
  const status = Number(res.status) || 0
  if (responseType === 'bytes') {
    const bytes = typeof res.data === 'string' ? b64ToBytes(res.data) : new Uint8Array(res.data || [])
    return { status, ok: status >= 200 && status < 300, url: res.url || url, headers: h, bytes, text: new TextDecoder().decode(bytes) }
  }
  const text = typeof res.data === 'string' ? res.data : res.data == null ? '' : typeof res.data === 'object' ? JSON.stringify(res.data) : String(res.data)
  return { status, ok: status >= 200 && status < 300, url: res.url || url, headers: h, bytes: new TextEncoder().encode(text), text }
}

export const httpText = (url, opts) => httpRequest(url, { ...opts, responseType: 'text' })
export const httpBytes = (url, opts) => httpRequest(url, { ...opts, responseType: 'bytes' })
