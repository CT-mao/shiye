// Fetch a web page and extract its main article text.
//   1. webxtract's fast path (model-based article detection)
//   2. fallbacks for pages it cannot read: document mode (rich), WeChat's embedded body, JSON-LD
//      articleBody, article-like containers, and a Readability-style density pass over the raw HTML
//   3. a clear error when the site shows an anti-bot wall, a login wall or a "deleted" notice
import { extract } from 'webxtract'
import { splitLines, detectLang } from './text.js'
import {
  textSize,
  decodeEntities,
  htmlToText,
  markdownText,
  markdownToText,
  visibleText,
  pageObstacle,
  fallbackUrls,
  docsifyUrls,
  docsifySidebarUrls,
  parseDocsifySidebar,
  weixinContent,
  jsonLdArticleBody,
  readabilityText,
  containerTexts,
  htmlTitle,
} from './extract-core.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const UA_MOBILE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'

const MAX_HTML_BYTES = 10 * 1024 * 1024
const MIN_TEXT_SIZE = 12

export function normalizeUrl(input) {
  let raw = String(input || '').trim()
  if (!raw) throw Object.assign(new Error('请输入文章链接'), { status: 400 })
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw
  let u
  try {
    u = new URL(raw)
  } catch {
    throw Object.assign(new Error('链接格式不正确，请检查后重试'), { status: 400 })
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw Object.assign(new Error('只支持 http / https 链接'), { status: 400 })
  }
  return u.href
}

function decodeBody(buf, contentType) {
  let charset = (contentType.match(/charset=["']?([\w-]+)/i) || [])[1]
  if (!charset) {
    const head = Buffer.from(buf.subarray(0, 4096)).toString('latin1')
    charset =
      (head.match(/<meta[^>]+charset=["']?\s*([\w-]+)/i) || [])[1] ||
      (head.match(/<meta[^>]+content=["'][^"']*charset=([\w-]+)/i) || [])[1]
  }
  charset = (charset || 'utf-8').toLowerCase()
  if (charset === 'gb2312') charset = 'gbk'
  try {
    return new TextDecoder(charset).decode(buf)
  } catch {
    return new TextDecoder('utf-8').decode(buf)
  }
}

// Best text of one page: { text, lines, truncated, size, extractor, title, authors, publishedAt } or null.
async function extractArticle(html, finalUrl) {
  const push = (list, text, extractor) => {
    const { lines, truncated } = splitLines(text || '')
    if (!lines.length) return null
    const joined = lines.join('\n')
    const item = { text: joined, lines, truncated, size: textSize(joined), extractor }
    list.push(item)
    return item
  }
  const biggest = (list) => list.reduce((a, b) => (b.size > a.size ? b : a), list[0])

  // 1. fast path: webxtract recognised an article
  const page = await extract(html, { url: finalUrl, formats: ['text'], frontmatter: false })
  const meta = { title: page.title, authors: page.authors || [], publishedAt: page.publishedAt }
  const fast = []
  push(fast, page.bodyText, 'text')
  if (fast.length && page.isArticle && biggest(fast).size >= 80) return { ...biggest(fast), ...meta }

  // 2. document mode: best-effort body of pages the article model rejects
  const rich = await extract(html, { url: finalUrl, formats: ['text', 'markdown'], frontmatter: false })
  meta.title ||= rich.title
  if (!meta.authors.length) meta.authors = rich.authors || []
  meta.publishedAt ||= rich.publishedAt
  // markdown (not bodyText) so that link-only lines and image lines can be dropped; a short article
  // the model did recognise keeps its text-mode body, which is the only one that includes the title
  const document = []
  if (page.isArticle && fast.length) push(document, page.bodyText, 'text')
  push(document, markdownText(rich.markdown), 'markdown')

  // 3. clean candidates: site-specific bodies, JSON-LD, article containers, density pass
  const clean = []
  const wx = weixinContent(html)
  if (wx) push(clean, htmlToText(wx), 'weixin')
  const ld = jsonLdArticleBody(html)
  if (ld) push(clean, ld, 'jsonld')
  if (!clean.length || biggest(clean).size < 300) push(clean, readabilityText(html), 'readability')

  const doc = document.length ? biggest(document) : null
  // containers only when document mode came up empty: their text may include page furniture
  if (!doc || doc.size < 40) for (const c of containerTexts(html).slice(0, 2)) push(clean, c.text, 'container')

  // a site body / JSON-LD / container wins over document mode unless it is a small fragment of it;
  // the density pass has to be clearly bigger, since on short pages it tends to find the byline block
  let chosen = doc
  for (const c of clean.sort((a, b) => b.size - a.size)) {
    if (c.size >= 20 && (!doc || c.size >= doc.size * (c.extractor === 'readability' ? 1.2 : 0.5))) {
      chosen = c
      break
    }
  }
  if (!chosen || chosen.size < MIN_TEXT_SIZE) return null
  meta.title ||= htmlTitle(html)
  return { ...chosen, ...meta }
}

// docsify: the page shell is empty and the text lives in markdown files fetched by the page's own
// script. Returns { lines, truncated, extractor, title }, { missing: true } when the route's file is
// 404 (the site's own "Not found" page) or null when this is not a docsify page / nothing was read.
async function docsifyArticle(pageUrl, html, signal, deadline) {
  const urls = docsifyUrls(pageUrl, html)
  if (!urls.length) return null
  let missing = true
  for (const u of urls) {
    const left = deadline - Date.now()
    if (left < 1000) return null
    const timeout = AbortSignal.timeout(Math.min(left, 10000))
    const combined = signal ? combineSignals(signal, timeout) : timeout
    let res
    let md
    try {
      res = await fetch(u, {
        redirect: 'follow',
        signal: combined,
        headers: { 'user-agent': UA, accept: 'text/markdown,text/plain;q=0.9,*/*;q=0.8' },
      })
      if (!res.ok) {
        if (res.status !== 404) return null
        continue
      }
      md = new TextDecoder('utf-8').decode(await res.arrayBuffer())
    } catch (e) {
      if (signal?.aborted) throw e
      return null
    }
    missing = false
    const { lines, truncated } = splitLines(markdownToText(md))
    if (!lines.length || textSize(lines.join('\n')) < MIN_TEXT_SIZE) continue
    const heading = /^#\s+(.+)$/m.exec(md.replace(/\r/g, ''))
    const nav = await docsifyNav(pageUrl, html, signal, deadline)
    return { lines, truncated, extractor: 'docsify', title: heading ? decodeEntities(heading[1].trim()) : htmlTitle(html), nav }
  }
  return missing ? { missing: true } : null
}

// The site's sidebar (all chapters), best effort: a failure or a missing sidebar leaves the page
// without a table of contents rather than failing the read.
async function docsifyNav(pageUrl, html, signal, deadline) {
  for (const u of docsifySidebarUrls(pageUrl, html)) {
    const left = deadline - Date.now()
    if (left < 1000) break
    const timeout = AbortSignal.timeout(Math.min(left, 8000))
    const combined = signal ? combineSignals(signal, timeout) : timeout
    try {
      const res = await fetch(u, {
        redirect: 'follow',
        signal: combined,
        headers: { 'user-agent': UA, accept: 'text/markdown,text/plain;q=0.9,*/*;q=0.8' },
      })
      if (!res.ok) continue
      const nav = parseDocsifySidebar(new TextDecoder('utf-8').decode(await res.arrayBuffer()), pageUrl, html)
      if (nav.length) return nav
    } catch (e) {
      if (signal?.aborted) throw e
    }
  }
  return []
}

// AbortSignal.any() only exists in Safari 17.4+ / iOS 17.4+; older WebKit needs a hand-rolled pair.
function combineSignals(a, b) {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([a, b])
  const c = new AbortController()
  const abort = () => c.abort()
  if (a.aborted || b.aborted) abort()
  else {
    a.addEventListener('abort', abort, { once: true })
    b.addEventListener('abort', abort, { once: true })
  }
  return c.signal
}

export async function fetchArticle(inputUrl, { signal, timeoutMs = 25000 } = {}) {
  const url = normalizeUrl(inputUrl)
  const t0 = performance.now()
  const deadline = Date.now() + timeoutMs
  const targets = [{ url, mobile: false }, ...fallbackUrls(url).map((u) => ({ url: u, mobile: false })), { url, mobile: true }]

  let obstacle = null
  let httpStatus = 0
  let tooLarge = false
  let notHtml = false
  let gotHtml = false
  let missing = false
  let networkError = null

  for (const target of targets) {
    const left = deadline - Date.now()
    if (left < 1500) break
    const timeout = AbortSignal.timeout(Math.min(left, 15000))
    const combined = signal ? combineSignals(signal, timeout) : timeout
    let res
    let buf
    try {
      res = await fetch(target.url, {
        redirect: 'follow',
        signal: combined,
        headers: {
          'user-agent': target.mobile ? UA_MOBILE : UA,
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
      })
      if (!res.ok) {
        httpStatus = res.status
        continue
      }
      buf = Buffer.from(await res.arrayBuffer())
    } catch (e) {
      if (signal?.aborted) throw e
      networkError = e
      continue
    }
    if (buf.length > MAX_HTML_BYTES) {
      tooLarge = true
      break
    }
    const html = decodeBody(buf, res.headers.get('content-type') || '')
    if (!/<html|<body|<article|<p[\s>]/i.test(html)) {
      notHtml = true
      continue
    }
    const finalUrl = res.url || target.url
    const wall = pageObstacle(html, visibleText(html))
    if (wall) {
      obstacle = wall
      continue
    }
    gotHtml = true
    const done = (art) => {
      const site = new URL(finalUrl).hostname.replace(/^www\./, '')
      const lang = detectLang(art.lines.slice(0, 30).join('\n'))
      return {
        url,
        finalUrl,
        site,
        title: (art.title || '').trim() || new URL(finalUrl).hostname,
        authors: art.authors || [],
        publishedAt: art.publishedAt || null,
        lang,
        lines: art.lines,
        truncated: art.truncated,
        extractor: art.extractor,
        nav: art.nav || [],
        ms: Math.round(performance.now() - t0),
      }
    }
    const art = await extractArticle(html, finalUrl)
    if (art) return done(art)
    // the hash route is not part of a response URL; docsify picks its markdown file by it
    const page = new URL(finalUrl)
    if (!page.hash && target.url.includes('#')) page.hash = new URL(target.url).hash
    const dx = await docsifyArticle(page.href, html, signal, deadline)
    if (dx?.lines) return done({ ...dx, authors: [], publishedAt: null })
    if (dx?.missing) {
      missing = true
      break
    }
  }

  const fail = (message, status) => Object.assign(new Error(message), { status })
  if (obstacle?.kind === 'login') throw fail('该页面需要登录后才能查看，暂时无法读取正文', 422)
  if (obstacle?.kind === 'gone') throw fail('该页面内容已失效或被删除', 422)
  if (obstacle) throw fail('目标网站拦截了自动抓取（需要浏览器验证），暂时无法读取正文', 422)
  if (tooLarge) throw fail('页面过大（超过 10 MB），暂不支持', 413)
  if (missing) throw fail('该页面在站点上不存在（HTTP 404）', 422)
  // a page that was served fine but had no readable body (a script-rendered shell, say) is not a timeout
  if (gotHtml) throw fail('没有从这个页面里抽到正文（页面可能由脚本渲染，或需要登录）', 422)
  if (httpStatus) {
    const hint = httpStatus === 403 || httpStatus === 429 || httpStatus === 503 ? '（可能被反爬拦截）' : ''
    throw fail(`目标网站返回 HTTP ${httpStatus}${hint}`, 502)
  }
  if (notHtml) throw fail('该链接不是网页（可能是文件或图片）', 415)
  const msg =
    !networkError || networkError.name === 'TimeoutError'
      ? '抓取超时，目标网站响应太慢'
      : `无法访问该链接（${networkError.cause?.code || networkError.message || 'network error'}）`
  throw fail(msg, 502)
}
