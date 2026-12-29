// Subscriptions for the app (port of reader/lib/subscriptions.js): RSS / Atom / JSON feeds the reader
// follows, with the latest items. Stored as one JSON string in the settings table ("subscriptions"),
// so the same code runs on SQLite and the in-memory storage used by the tests. Each feed keeps up to
// 50 items and whether they were opened; refreshing merges new items in and keeps the read flags.
import { getStorage } from './context.js'
import { httpBytes } from '../platform.js'
import { loadFeed, feedId, mergeFeedItems, unreadCount, FEED_UA } from '../../../reader/lib/feed-core.js'

const KEY = 'subscriptions'

let feeds = null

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
    const j = JSON.parse((await getStorage().getSetting(KEY)) || '{}')
    feeds = Array.isArray(j?.feeds) ? j.feeds.map(cleanFeed).filter(Boolean) : []
  } catch {
    feeds = []
  }
  return feeds
}

async function persist() {
  try {
    await getStorage().setSetting(KEY, JSON.stringify({ feeds }))
  } catch (e) {
    console.warn('[subscriptions] save failed:', e?.message || e)
  }
}

function decode(bytes, contentType) {
  const charset = ((contentType.match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8').toLowerCase()
  try {
    return new TextDecoder(charset === 'gb2312' ? 'gbk' : charset).decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

const getText = async (url, { signal, timeoutMs } = {}) => {
  const res = await httpBytes(url, {
    headers: {
      'user-agent': FEED_UA,
      accept:
        'application/rss+xml,application/atom+xml,application/feed+json,application/xml;q=0.9,text/xml;q=0.8,text/html;q=0.8,*/*;q=0.5',
    },
    timeoutMs,
    signal,
  })
  const contentType = res.headers?.['content-type'] || ''
  return { ok: res.ok, status: res.status, text: decode(res.bytes, contentType), contentType, finalUrl: res.url || url }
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
      updated.set(f.id, {
        ...f,
        title: feed.title || f.title,
        site: feed.site || f.site,
        fetchedAt: Date.now(),
        error: '',
        items: mergeFeedItems(f.items, feed.items),
      })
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

// For tests: drop the in-memory copy so the next call re-reads the storage.
export function resetSubscriptionsCache() {
  feeds = null
}
