// Fetch a web page and extract its main article text with webxtract (local, zero-DOM extraction).
import { extract } from 'webxtract'
import { splitLines, detectLang } from './text.js'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

const MAX_HTML_BYTES = 6 * 1024 * 1024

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

export async function fetchArticle(inputUrl, { signal, timeoutMs = 25000 } = {}) {
  const url = normalizeUrl(inputUrl)
  const t0 = performance.now()
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout

  let res
  try {
    res = await fetch(url, {
      redirect: 'follow',
      signal: combined,
      headers: {
        'user-agent': UA,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    })
  } catch (e) {
    const msg = e?.name === 'TimeoutError' ? '抓取超时，目标网站响应太慢' : `无法访问该链接（${e?.cause?.code || e?.message || 'network error'}）`
    throw Object.assign(new Error(msg), { status: 502 })
  }
  if (!res.ok) {
    throw Object.assign(new Error(`目标网站返回 HTTP ${res.status}`), { status: 502 })
  }

  const type = res.headers.get('content-type') || ''
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > MAX_HTML_BYTES) {
    throw Object.assign(new Error('页面过大（超过 6 MB），暂不支持'), { status: 413 })
  }
  const html = decodeBody(buf, type)
  if (!/<html|<body|<article|<p[\s>]/i.test(html)) {
    throw Object.assign(new Error('该链接不是网页（可能是文件或图片）'), { status: 415 })
  }

  const page = await extract(html, { url: res.url || url, formats: ['text'], frontmatter: false })
  const { lines, truncated } = splitLines(page.bodyText || '')
  if (!lines.length || (page.isArticle === false && lines.length < 3)) {
    throw Object.assign(new Error('没有从这个页面里抽到正文（可能是需要登录或由脚本渲染的页面）'), { status: 422 })
  }

  const finalUrl = res.url || url
  const site = new URL(finalUrl).hostname.replace(/^www\./, '')
  const lang = detectLang(lines.slice(0, 30).join('\n'))
  return {
    url,
    finalUrl,
    site,
    title: (page.title || '').trim() || new URL(finalUrl).hostname,
    authors: page.authors || [],
    publishedAt: page.publishedAt || null,
    lang,
    lines,
    truncated,
    ms: Math.round(performance.now() - t0),
  }
}
