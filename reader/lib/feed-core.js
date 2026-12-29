// Feed (RSS 2.0 / Atom / RDF / JSON Feed) helpers shared by the reader server and the app:
// discovering a feed on a web page, parsing it (feedsmith), merging items across refreshes.
// Network-free: the caller passes a `getText(url, { signal, timeoutMs })` function that resolves
// { ok, status, text, contentType, finalUrl } and throws on transport errors.
import { parseFeed } from 'feedsmith'
import { decodeEntities, htmlToText } from './extract-core.js'

const MAX_ITEMS = 50
const MAX_SUMMARY = 280
const FEED_TYPE =
  /^(?:application\/(?:rss|atom|feed|rdf)\+xml|application\/feed\+json|text\/xml|application\/xml)$/i
const COMMON_PATHS = ['/feed', '/rss.xml', '/atom.xml', '/feed.xml', '/index.xml']
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

const fail = (message, status) => Object.assign(new Error(message), { status })

function attr(tag, name) {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : ''
}

export function normalizeFeedUrl(input) {
  let raw = String(input || '').trim()
  if (!raw) throw fail('请输入网站或 RSS 链接', 400)
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw
  let u
  try {
    u = new URL(raw)
  } catch {
    throw fail('链接格式不正确，请检查后重试', 400)
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw fail('只支持 http / https 链接', 400)
  return u.href
}

// <link rel="alternate" type="application/rss+xml" href="…"> (RSS, Atom, JSON Feed) on a page.
export function discoverFeeds(html, pageUrl) {
  const out = []
  const seen = new Set()
  const re = /<link\b[^>]*>/gi
  let m
  while ((m = re.exec(String(html || '')))) {
    const tag = m[0]
    const rel = attr(tag, 'rel').toLowerCase()
    const type = attr(tag, 'type').toLowerCase().split(';')[0].trim()
    if (!/\balternate\b/.test(rel) || !FEED_TYPE.test(type)) continue
    const href = decodeEntities(attr(tag, 'href')).trim()
    if (!href) continue
    let url
    try {
      url = new URL(href, pageUrl).href
    } catch {
      continue
    }
    if (seen.has(url)) continue
    seen.add(url)
    out.push({ url, title: decodeEntities(attr(tag, 'title')).trim(), type })
  }
  return out
}

// Does this text look like a feed at all? (cheap check before handing it to the XML parser)
export function isFeedText(text) {
  const s = String(text || '').replace(/^\uFEFF/, '').trimStart()
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?(?:<rss[\s>]|<feed[\s>]|<rdf:RDF[\s>])/i.test(s)) return true
  if (/^[{[]/.test(s)) {
    try {
      const j = JSON.parse(s)
      return typeof j?.version === 'string' && /jsonfeed\.org/i.test(j.version)
    } catch {
      return false
    }
  }
  return false
}

const textOf = (v) => {
  if (v == null) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'object') return String(v.value ?? v.text ?? '')
  return String(v)
}
const collapse = (s) => String(s || '').replace(/\s+/g, ' ').trim()
const plain = (v) => collapse(htmlToText(decodeEntities(textOf(v))))

function isoDate(v) {
  const s = textOf(v).trim()
  if (!s) return ''
  const t = Date.parse(s)
  return Number.isFinite(t) ? new Date(t).toISOString() : ''
}

function absLink(href, base) {
  if (!href) return ''
  try {
    const u = new URL(String(href).trim(), base)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : ''
  } catch {
    return ''
  }
}

// feedsmith's parsed feed -> { title, site, items: [{ id, title, url, summary, publishedAt, author }] }
export function normalizeParsedFeed(parsed, feedUrl) {
  const { format, feed } = parsed
  const atomLink = (links) => {
    const list = Array.isArray(links) ? links : []
    const alt = list.find((l) => (l?.rel || 'alternate') === 'alternate' && l?.href)
    return (alt || list.find((l) => l?.href))?.href || ''
  }
  const title = collapse(decodeEntities(textOf(feed.title))) || ''
  const site =
    absLink(format === 'atom' ? atomLink(feed.links) : format === 'json' ? feed.home_page_url : textOf(feed.link), feedUrl) ||
    new URL(feedUrl).origin
  const raw = format === 'atom' ? feed.entries : feed.items
  const items = []
  const seen = new Set()
  ;(Array.isArray(raw) ? raw : []).forEach((it, index) => {
    if (!it || typeof it !== 'object') return
    const link = format === 'atom' ? atomLink(it.links) : format === 'json' ? it.url || it.external_url : textOf(it.link)
    const url = absLink(link, feedUrl)
    if (!url) return
    const id =
      collapse(textOf(format === 'json' ? it.id : it.guid?.value ?? it.guid ?? it.id)) ||
      collapse(decodeEntities(textOf(it.title))) + '|' + url
    if (seen.has(id)) return
    seen.add(id)
    const body =
      format === 'atom'
        ? it.content ?? it.summary
        : format === 'json'
          ? it.content_text || it.content_html || it.summary
          : it.content?.encoded ?? it.content ?? it.description
    const author = collapse(
      textOf(
        format === 'atom'
          ? it.authors?.[0]?.name
          : format === 'json'
            ? it.authors?.[0]?.name ?? it.author?.name
            : it.dc?.creators?.[0] ?? it.author ?? it.authors?.[0]?.name,
      ),
    )
    const publishedAt = isoDate(
      format === 'atom'
        ? it.published ?? it.updated
        : format === 'json'
          ? it.date_published ?? it.date_modified
          : it.pubDate ?? it.dc?.dates?.[0] ?? it.date,
    )
    items.push({
      id: id.slice(0, 200),
      title: collapse(decodeEntities(textOf(it.title))) || url,
      url,
      summary: plain(body).slice(0, MAX_SUMMARY),
      publishedAt,
      author,
      index,
    })
  })
  items.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '') || a.index - b.index)
  return {
    format,
    title: title || new URL(feedUrl).hostname.replace(/^www\./, ''),
    site,
    items: items.slice(0, MAX_ITEMS).map(({ index, ...it }) => it),
  }
}

// Text of a feed -> normalized feed, or null when the text is not a valid feed.
export function parseFeedText(text, feedUrl) {
  if (!isFeedText(text)) return null
  try {
    return normalizeParsedFeed(parseFeed(String(text)), feedUrl)
  } catch {
    return null
  }
}

// Stable id for a feed URL (so subscribing twice replaces instead of duplicating).
export function feedId(url) {
  let h = 5381
  const s = String(url || '')
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return 'f' + h.toString(36)
}

// Items of a new fetch merged with the previous ones: the read flags survive, items the feed has
// dropped stay (up to MAX_ITEMS), newest first.
export function mergeFeedItems(oldItems, newItems, max = MAX_ITEMS) {
  const read = new Map((oldItems || []).map((x) => [x.id, Boolean(x.read)]))
  const seen = new Set()
  const out = []
  for (const it of newItems || []) {
    if (seen.has(it.id)) continue
    seen.add(it.id)
    out.push({ ...it, read: read.get(it.id) ?? false })
  }
  for (const it of oldItems || []) {
    if (seen.has(it.id)) continue
    seen.add(it.id)
    out.push({ ...it, read: Boolean(it.read) })
  }
  return out.slice(0, max)
}

export function unreadCount(feed) {
  return (feed?.items || []).filter((x) => !x.read).length
}

// Resolve a subscription input: a feed URL, or a web page that links to one (or serves one at a
// common path). `getText(url, { signal, timeoutMs })` does the actual HTTP request.
export async function loadFeed(inputUrl, getText, { signal, timeoutMs = 20000 } = {}) {
  const url = normalizeFeedUrl(inputUrl)
  const deadline = Date.now() + timeoutMs
  const get = async (u) => {
    const left = deadline - Date.now()
    if (left < 800) throw fail('抓取超时，目标网站响应太慢', 502)
    try {
      return await getText(u, { signal, timeoutMs: Math.min(left, 10000) })
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') throw e
      const code = e?.cause?.code || e?.message || 'network error'
      throw fail(`无法访问该链接（${code}）`, 502)
    }
  }
  const fetchFeed = async (u) => {
    const res = await get(u)
    if (!res.ok) return { status: res.status }
    const parsed = parseFeedText(res.text, res.finalUrl || u)
    return parsed ? { feed: { ...parsed, url: res.finalUrl || u } } : { text: res.text, finalUrl: res.finalUrl || u }
  }

  let first
  try {
    first = await fetchFeed(url)
  } catch (e) {
    if (signal?.aborted || e?.name === 'AbortError') throw e
    throw e
  }
  if (first.feed) return first.feed
  if (first.status) {
    const hint = first.status === 403 || first.status === 429 || first.status === 503 ? '（可能被反爬拦截）' : ''
    throw fail(`目标网站返回 HTTP ${first.status}${hint}`, 502)
  }

  // Not a feed: look for <link rel="alternate"> on the page, then for the usual feed paths —
  // at the site root and next to the page (a blog's feed is often /blog/atom.xml).
  const base = new URL(first.finalUrl || url)
  const links = discoverFeeds(first.text, base.href)
  const candidates = links.map((l) => l.url)
  const seen = new Set(candidates)
  const add = (u) => {
    if (!seen.has(u)) {
      seen.add(u)
      candidates.push(u)
    }
  }
  for (const p of COMMON_PATHS) add(new URL(p, base.origin).href)
  if (base.pathname !== '/' && base.pathname !== '/index.html') {
    const dir = base.href.replace(/[^/]*$/, '')
    for (const p of COMMON_PATHS) add(new URL(p.slice(1), dir).href)
  }
  for (const c of candidates) {
    let r
    try {
      r = await fetchFeed(c)
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') throw e
      continue
    }
    if (r.feed) return r.feed
  }
  throw fail(
    links.length ? '这个页面的订阅源无法解析' : '没有在这个页面找到 RSS / Atom 订阅源（可以试试它的 RSS 地址）',
    422,
  )
}

export { UA as FEED_UA }
