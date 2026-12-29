// Route fetch("/api/...") to the in-app local API (local-api.js). Everything else goes to the real fetch.
// The shared reader front end (reader/public/app.js) is not modified: it still calls fetch('/api/...').
import { handleApi } from './local-api.js'

const nativeFetch = window.fetch.bind(window)

function apiTarget(input) {
  let raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url
  if (typeof raw !== 'string') return null
  if (raw.startsWith('/api/')) return new URL(raw, location.href)
  try {
    const u = new URL(raw, location.href)
    if (u.origin === location.origin && u.pathname.startsWith('/api/')) return u
  } catch {}
  return null
}

window.fetch = async function patchedFetch(input, init = {}) {
  const target = apiTarget(input)
  if (!target) return nativeFetch(input, init)

  const method = String(init.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase()
  let body
  if (init.body !== undefined && init.body !== null) {
    body = typeof init.body === 'string' ? init.body : String(init.body)
  }
  let parsed
  if (body) {
    try {
      parsed = JSON.parse(body)
    } catch {
      return new Response(JSON.stringify({ error: '请求格式不正确' }), {
        status: 400,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      })
    }
  }
  // Errors become JSON error responses inside handleApi; only an abort is rethrown (as fetch would).
  return handleApi(method, target, parsed, { signal: init.signal })
}
