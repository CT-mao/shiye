// Bundled read-only assets (dictionary, roots, voices.json, TTS engine files).
//   configureAssets({ baseUrl })   where the bundled files live (the app root, next to index.html)
//   configureAssets({ load })      optional custom loader: (url, rel) => Promise<Response-like { ok, arrayBuffer(), text() }>
//                                  (Node tests read app/dist from disk through it)
let base = null
let loader = null

export function configureAssets({ baseUrl, load } = {}) {
  if (baseUrl) base = new URL(baseUrl, typeof document !== 'undefined' ? document.baseURI : import.meta.url).href
  if (load) loader = load
}

export function assetUrl(rel) {
  if (!base) base = new URL('./', typeof document !== 'undefined' ? document.baseURI : import.meta.url).href
  return new URL(rel, base).href
}

async function defaultLoad(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
  return r
}

export async function loadAssetBytes(rel) {
  const r = await (loader ? loader(assetUrl(rel), rel) : defaultLoad(assetUrl(rel)))
  return new Uint8Array(await r.arrayBuffer())
}

export async function loadAssetText(rel) {
  const r = await (loader ? loader(assetUrl(rel), rel) : defaultLoad(assetUrl(rel)))
  return r.text()
}

export async function loadAssetJson(rel) {
  return JSON.parse(await loadAssetText(rel))
}
