// E-book library storage + foliate-js loader for 拾页.
// Books live in IndexedDB (a small metadata store + a file store), so the desktop page and the
// Capacitor WebView share one implementation without a server round-trip.
// Rendering uses the vendored foliate-js (MIT, see vendor/foliate-js/LICENSE).

// iOS 16 WebKit (Safari < 17.4) has no Object.groupBy / Map.groupBy, but foliate-js's
// epub.js calls them while reading package metadata (OPF). Install spec-shaped fallbacks
// before the dynamic import of view.js so importing an EPUB works on iOS 16.6 too.
if (typeof Object.groupBy !== 'function') {
  Object.groupBy = function groupBy(items, callback) {
    if (items == null) throw new TypeError('Object.groupBy called on null or undefined')
    if (typeof callback !== 'function') throw new TypeError('callback is not a function')
    const out = Object.create(null)
    const list = typeof items[Symbol.iterator] === 'function' ? items : Array.from(items)
    let index = 0
    for (const item of list) {
      const key = callback(item, index++)
      const prop = typeof key === 'symbol' ? key : String(key)
      if (Object.prototype.hasOwnProperty.call(out, prop)) out[prop].push(item)
      else Object.defineProperty(out, prop, { value: [item], writable: true, enumerable: true, configurable: true })
    }
    return out
  }
}
if (typeof Map.groupBy !== 'function') {
  Map.groupBy = function groupBy(items, callback) {
    if (items == null) throw new TypeError('Map.groupBy called on null or undefined')
    if (typeof callback !== 'function') throw new TypeError('callback is not a function')
    const out = new Map()
    const list = typeof items[Symbol.iterator] === 'function' ? items : Array.from(items)
    let index = 0
    for (const item of list) {
      const key = callback(item, index++)
      if (out.has(key)) out.get(key).push(item)
      else out.set(key, [item])
    }
    return out
  }
}

const DB_NAME = 'shiye-books'
const DB_VERSION = 1
const META = 'meta'
const FILES = 'files'
const FOLIATE_VIEW = '/vendor/foliate-js/view.js'

let dbPromise = null
let foliatePromise = null

function openDb() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('当前环境不支持本地书架'))
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('无法打开本地书架'))
    req.onblocked = () => reject(new Error('本地书架被其他页面占用'))
  })
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('书架写入失败'))
    tx.onabort = () => reject(tx.error || new Error('书架写入已取消'))
  })
}

function reqResult(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function listBooks() {
  const db = await openDb()
  const tx = db.transaction(META, 'readonly')
  const items = await reqResult(tx.objectStore(META).getAll())
  return (items || []).sort((a, b) => (b.lastOpenedAt || b.addedAt || 0) - (a.lastOpenedAt || a.addedAt || 0))
}

export async function addBook(meta, buffer) {
  const db = await openDb()
  const tx = db.transaction([META, FILES], 'readwrite')
  tx.objectStore(META).put(meta)
  tx.objectStore(FILES).put({ id: meta.id, data: buffer })
  await txDone(tx)
}

export async function getBookBuffer(id) {
  const db = await openDb()
  const tx = db.transaction(FILES, 'readonly')
  const rec = await reqResult(tx.objectStore(FILES).get(id))
  return rec?.data || null
}

export async function updateBook(id, patch) {
  const db = await openDb()
  const tx = db.transaction(META, 'readwrite')
  const store = tx.objectStore(META)
  const rec = await reqResult(store.get(id))
  if (rec) store.put({ ...rec, ...patch })
  await txDone(tx)
}

export async function deleteBook(id) {
  const db = await openDb()
  const tx = db.transaction([META, FILES], 'readwrite')
  tx.objectStore(META).delete(id)
  tx.objectStore(FILES).delete(id)
  await txDone(tx)
}

export function loadFoliate() {
  if (!foliatePromise) {
    foliatePromise = import(FOLIATE_VIEW).catch((e) => {
      foliatePromise = null
      throw e
    })
  }
  return foliatePromise
}

// foliate-js needs `allow-scripts` on its content iframe for events in WebKit, so untrusted book
// markup must not carry executable script. Strip <script>, inline event handlers, javascript: URLs
// and embedded frames/objects from HTML/XHTML resources as they are loaded.
export function stripBookScripts(text) {
  return String(text)
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi, '$1="#"')
    .replace(/<(iframe|object|embed)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(iframe|object|embed)\b[^>]*\/?>/gi, '')
}

export function attachBookSanitizer(book) {
  const target = book?.transformTarget
  if (!target) return
  target.addEventListener('load', ({ detail }) => {
    if (detail?.isScript) detail.allow = false
  })
  target.addEventListener('data', ({ detail }) => {
    const type = String(detail?.type || '').toLowerCase()
    if (!type.includes('html') && !type.includes('xml')) return
    detail.data = Promise.resolve(detail.data)
      .then((data) => (typeof data === 'string' ? stripBookScripts(data) : data))
      .catch(() => '')
  })
}
