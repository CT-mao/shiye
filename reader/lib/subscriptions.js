// Subscriptions for 拾页 (desktop server): RSS / Atom feeds the reader follows, with the latest items.
// JSON file in reader/data/subscriptions.json (or SHIYE_DATA_DIR). Each feed keeps up to 50 items and
// whether they were opened; refreshing merges new items in and keeps the read flags.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadFeed, feedId, mergeFeedItems, unreadCount, FEED_UA } from './feed-core.js'

const DATA_DIR = process.env.SHIYE_DATA_DIR
  ? resolve(process.env.SHIYE_DATA_DIR)
  : fileURLToPath(new URL('../data/', import.meta.url))
const SUBS_FILE = join(DATA_DIR, 'subscriptions.json')

let feeds = null
let writeChain = Promise.resolve()

const str = (v) => (typeof v === 'string' ? v : '')

function cleanItem(x) {
  if (!x || typeof x.url !== 'string' || !x.url) return null
  return {
    id: str(x.id) || x.url,
    title: str(x.title) || x.url,
    url: x.url,
    summary: str(x.summary).slice(0, 280),
    publishedAt: str(x.publishedAt),
    author: str(x.author),
    read: Boolean(x.read),
  }
}

function cleanFeed(x) {
  if (!x || typeof x.url !== 'string' || !x.url) return null
  return {
    id: str(x.id) || feedId(x.url),
    url: x.url,
    title: str(x.title) || new URL(x.url).hostname.replace(/^www\./, ''),
    site: str(x.site),
    addedAt: Number(x.addedAt) || 0,
    fetchedAt: Number(x.fetchedAt) || 0,
    error: str(x.error),
    items: Array.isArray(x.items) ? x.items.map(cleanItem).filter(Boolean).slice(0, 50) : [],
  }
}

async function load() {
  if (feeds) return feeds
  try {
    const j = JSON.parse(await readFile(SUBS_FILE, 'utf8'))
    feeds = Array.isArray(j?.feeds) ? j.feeds.map(cleanFeed).filter(Boolean) : []
  } catch {
    feeds = []
  }
  return feeds
}

function persist() {
  writeChain = writeChain
    .then(async () => {
      await mkdir(DATA_DIR, { recursive: true })
      const tmp = SUBS_FILE + '.tmp'
      await writeFile(tmp, JSON.stringify({ feeds }, null, 1), 'utf8')
      await rename(tmp, SUBS_FILE)
    })
    .catch((e) => console.warn('[subscriptions] save failed:', e.message))
  return writeChain
}

const getText = async (url, { signal, timeoutMs } = {}) => {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: signal
      ? (typeof AbortSignal.any === 'function'
          ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
          : combine(signal, AbortSignal.timeout(timeoutMs)))
      : AbortSignal.timeout(timeoutMs),
    headers: {
      'user-agent': FEED_UA,
      accept: 'application/rss+xml,application/atom+xml,application/feed+json,application/xml;q=0.9,text/xml;q=0.8,text/html;q=0.8,*/*;q=0.5',
    },
  })
  const buf = Buffer.from(await res.arrayBuffer())
  const type = res.headers.get('content-type') || ''
  let charset = (type.match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8'
  if (charset === 'gb2312') charset = 'gbk'
  let text
  try {
    text = new TextDecoder(charset).decode(buf)
  } catch {
    text = new TextDecoder('utf-8').decode(buf)
  }
  return { ok: res.ok, status: res.status, text, contentType: type, finalUrl: res.url || url }
}

// Same as extract.js: older WebKit has no AbortSignal.any().
function combine(a, b) {
  const c = new AbortController()
  const abort = () => c.abort()
  if (a.aborted || b.aborted) abort()
  else {
    a.addEventListener('abort', abort, { once: true })
    b.addEventListener('abort', abort, { once: true })
  }
  return c.signal
}

export async function listSubscriptions() {
  return (await load()).map((f) => ({ ...f, unread: unreadCount(f) }))
}

export async function addSubscription(inputUrl, { signal } = {}) {
  const list = await load()
  const feed = await loadFeed(inputUrl, getText, { signal })
  const id = feedId(feed.url)
  const existing = list.find((f) => f.id === id)
  const next = {
    id,
    url: feed.url,
    title: feed.title,
    site: feed.site,
    addedAt: existing?.addedAt || Date.now(),
    fetchedAt: Date.now(),
    error: '',
    items: mergeFeedItems(existing?.items || [], feed.items),
  }
  feeds = existing ? list.map((f) => (f.id === id ? next : f)) : [next, ...list]
  await persist()
  return { ...next, unread: unreadCount(next), existed: Boolean(existing) }
}

export async function removeSubscription(id) {
  const key = String(id ?? '').trim()
  if (!key) throw Object.assign(new Error('缺少 id'), { status: 400 })
  const list = await load()
  const next = list.filter((f) => f.id !== key)
  const existed = next.length !== list.length
  if (existed) {
    feeds = next
    await persist()
  }
  return { ok: true, existed, count: feeds.length }
}

export async function refreshSubscriptions(id, { signal } = {}) {
  const key = String(id ?? '').trim()
  const list = await load()
  const targets = key ? list.filter((f) => f.id === key) : list
  if (key && !targets.length) throw Object.assign(new Error('没有这个订阅'), { status: 404 })
  const updated = new Map()
  for (const f of targets) {
    try {
      const feed = await loadFeed(f.url, getText, { signal })
      updated.set(f.id, { ...f, title: feed.title || f.title, site: feed.site || f.site, fetchedAt: Date.now(), error: '', items: mergeFeedItems(f.items, feed.items) })
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') throw e
      updated.set(f.id, { ...f, fetchedAt: Date.now(), error: e?.message || '刷新失败' })
    }
  }
  feeds = list.map((f) => updated.get(f.id) || f)
  await persist()
  return listSubscriptions()
}

// Mark one item read (itemId) or the whole feed read (no itemId).
export async function markSubscriptionRead(id, itemId) {
  const key = String(id ?? '').trim()
  if (!key) throw Object.assign(new Error('缺少 id'), { status: 400 })
  const list = await load()
  const feed = list.find((f) => f.id === key)
  if (!feed) throw Object.assign(new Error('没有这个订阅'), { status: 404 })
  const item = itemId == null ? '' : String(itemId)
  let changed = false
  const items = feed.items.map((x) => {
    if (item && x.id !== item) return x
    if (x.read) return x
    changed = true
    return { ...x, read: true }
  })
  if (changed) {
    feeds = list.map((f) => (f.id === key ? { ...f, items } : f))
    await persist()
  }
  const next = feeds.find((f) => f.id === key)
  return { ...next, unread: unreadCount(next) }
}
