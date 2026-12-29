// Network-free helpers shared by the reader server (reader/lib/extract.js) and the app
// (app/src/core/extract.js): alternative URLs for dead-end pages, detection of anti-bot / login /
// deleted interstitials, and fallback text extractors used when webxtract finds nothing:
// WeChat's embedded content, JSON-LD articleBody and a Readability-style density pass over raw HTML.

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/g
const WORD_RE = /[A-Za-z0-9]+/g

// Comparable size of two extracts: CJK characters + Latin/digit words.
export function textSize(s) {
  const str = String(s || '')
  return (str.match(CJK_RE) || []).length + (str.match(WORD_RE) || []).length
}

/* ---------- entities & plain HTML -> text ---------- */

const NAMED = {
  nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', laquo: '«', raquo: '»', mdash: '—', ndash: '–',
  hellip: '…', middot: '·', bull: '•', times: '×', divide: '÷', copy: '©', reg: '®', trade: '™',
  deg: '°', yen: '¥', euro: '€', pound: '£', sect: '§', para: '¶', shy: '', zwj: '', zwnj: '',
}

export function decodeEntities(s) {
  return String(s || '').replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z][a-z0-9]*));/gi, (m, hex, dec, name) => {
    if (name) {
      const v = NAMED[name.toLowerCase()]
      return v === undefined ? m : v
    }
    const code = hex ? parseInt(hex, 16) : parseInt(dec, 10)
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
  })
}

const RAW_ELEMENTS = /<(script|style|noscript|template|svg|iframe|object|canvas)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
const BLOCK_CLOSE = /<\/(?:p|div|section|article|main|header|h[1-6]|li|ul|ol|blockquote|pre|tr|td|th|table|figure|figcaption|dd|dt|dl|address)\s*>/gi

// HTML (a page or a fragment) -> text, one block per line.
export function htmlToText(html) {
  const text = decodeEntities(
    String(html || '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(RAW_ELEMENTS, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(BLOCK_CLOSE, '\n\n')
      .replace(/<[^>]*>/g, ''),
  )
  return text
    .split(/\r?\n/)
    .map((s) => s.replace(/[ \t\u00a0\u3000]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

// Rough visible text of a page: scripts/styles/comments removed, tags become spaces.
export function visibleText(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(RAW_ELEMENTS, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
}

// Page title from og:title or <title>.
export function htmlTitle(html) {
  const src = String(html || '')
  const og = /<meta[^>]+(?:property|name)=["']og:title["'][^>]*>/i.exec(src)
  const fromOg = og ? attr(og[0], 'content').trim() : ''
  if (fromOg) return decodeEntities(fromOg).replace(/\s+/g, ' ').trim()
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(src)
  return t ? decodeEntities(t[1]).replace(/\s+/g, ' ').trim() : ''
}

// Markdown (webxtract's document mode) -> text: formatting removed, images and link-only lines dropped.
export function markdownText(md) {
  // links (which may wrap across lines) are marked so that link-only lines can be recognised
  const marked = String(md || '')
    .replace(/\r/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, (m, text) => `\u0001${text.replace(/\s+/g, ' ')}\u0002`)
  const out = []
  for (const raw of marked.split('\n')) {
    let line = raw.trim()
    if (!line || /^```/.test(line) || /^[-*_]{3,}$/.test(line)) continue
    let linkChars = 0
    line = line.replace(/\u0001([^\u0002]*)\u0002/g, (m, text) => {
      linkChars += text.replace(/\s+/g, '').length
      return text
    })
    line = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s?/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+[.)]\s+/, '')
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (!line) continue
    // a line that is (nearly) all link text is navigation or a related list, not prose
    const len = line.replace(/\s+/g, '').length
    if (len && linkChars / len > 0.6) continue
    out.push(decodeEntities(line))
  }
  return out.join('\n')
}

/* ---------- docsify docs sites ---------- */

// Shared setup of a docsify page (window.$docsify + docsify.min.js): the page URL, the script's
// config text, a reader for string options and the site root (basePath, or the page's directory).
function docsifySite(pageUrl, html) {
  const src = String(html || '')
  if (!/\$docsify\s*=|docsify(?:\.min)?\.js/i.test(src)) return null
  let u
  try {
    u = new URL(pageUrl)
  } catch {
    return null
  }
  const at = src.search(/\$docsify\s*=\s*\{/)
  const end = at < 0 ? -1 : src.indexOf('</script>', at)
  const cfg = at < 0 ? '' : src.slice(at, end < 0 ? src.length : end)
  const opt = (name) => {
    const m = new RegExp(`\\b${name}\\s*:\\s*['"\`]([^'"\`]+)['"\`]`).exec(cfg)
    return m ? m[1] : ''
  }
  let root
  if (opt('basePath')) root = new URL(opt('basePath').replace(/^\/?/, '/'), u.origin)
  else {
    // the page's directory: /Proj/ -> /Proj/, /Proj/index.html -> /Proj/, /Proj -> /Proj/
    let path = u.pathname
    if (!path.endsWith('/')) {
      const seg = path.split('/').pop()
      path = /\.[a-z0-9]+$/i.test(seg) ? path.slice(0, -seg.length) : path + '/'
    }
    root = new URL(path || '/', u.origin)
  }
  return { u, cfg, opt, root }
}

function docsifyRoute(u) {
  let route = (u.hash || '').replace(/^#!?/, '').split('?')[0]
  try {
    route = decodeURIComponent(route)
  } catch {
    /* keep the raw route */
  }
  return route
}

// docsify sites (GitHub Pages docs, window.$docsify + docsify.min.js) ship an empty shell; their script
// loads the markdown page named by the hash route: #/docs/1.信息化发展 -> docs/1.信息化发展.md,
// #/ -> README.md. Returns the candidate markdown URLs (best first), or [] for any other page.
export function docsifyUrls(pageUrl, html) {
  const site = docsifySite(pageUrl, html)
  if (!site) return []
  const route = docsifyRoute(site.u)
  let file
  if (!route || route === '/') file = site.opt('homepage') || 'README.md'
  else {
    file = route.replace(/^\/+/, '')
    if (file.endsWith('/')) file += site.opt('homepage') || 'README.md'
  }
  if (!file) return []
  if (/\.(?:md|markdown|html?)$/i.test(file)) return [new URL(file, site.root).href]
  return [new URL(file + '.md', site.root).href, new URL(file + '/README.md', site.root).href]
}

// The docsify sidebar (loadSidebar: true, or a custom file name) lives at the site root. Returns the
// candidate URLs, or [] when the page is not docsify or has no sidebar.
export function docsifySidebarUrls(pageUrl, html) {
  const site = docsifySite(pageUrl, html)
  if (!site) return []
  if (/\bloadSidebar\s*:\s*false\b/.test(site.cfg)) return []
  const opt = site.opt('loadSidebar')
  const file = /\.(?:md|markdown)$/i.test(opt) ? opt : '_sidebar.md'
  return [new URL(file.replace(/^\/+/, ''), site.root).href]
}

// docsify sidebar markdown -> [{ title, url, depth }]: one entry per link, in page order. Links become
// hash routes on the site (#/docs/x); absolute http(s) links are kept as they are; in-page anchors and
// plain text group headings are dropped.
export function parseDocsifySidebar(md, pageUrl, html) {
  const site = docsifySite(pageUrl, html)
  if (!site) return []
  const base = site.root.href.replace(/\/?$/, '/')
  const homepage = site.opt('homepage') || 'README.md'
  const src = String(md || '')
    .replace(/\r/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
  const out = []
  const seen = new Set()
  for (const raw of src.split('\n')) {
    const m = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw)
    if (!m) continue
    const depth = Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2))
    const link = /\[([^\]]+)\]\(([^)\s]+)(?:\s+['"][^'"]*['"])?\)/.exec(m[2])
    if (!link) continue
    const title = decodeEntities(link[1].replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/[*_`]/g, '')).replace(/\s+/g, ' ').trim()
    if (!title) continue
    const href = link[2].replace(/^<|>$/g, '').trim()
    let url = ''
    if (/^https?:\/\//i.test(href)) url = href
    else if (href.startsWith('#')) continue
    else {
      let route = href.replace(/[?#].*$/, '').replace(/^\/+/, '')
      if (route.endsWith('/')) route += homepage
      route = route.replace(/\.(?:md|markdown|html?)$/i, '')
      try {
        url = new URL(base + '#/' + route).href
      } catch {
        continue
      }
    }
    if (seen.has(url)) continue
    seen.add(url)
    out.push({ title, url, depth })
  }
  return out
}

// Markdown of a docs page -> plain text, one block per line: frontmatter, images, table rules and
// formatting marks removed; links reduced to their text; code blocks kept as plain lines.
export function markdownToText(md) {
  const src = String(md || '')
    .replace(/\r/g, '')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
  const out = []
  let fence = false
  for (const raw of src.split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fence = !fence
      continue
    }
    let line = raw.trim()
    if (!line) continue
    if (fence) {
      out.push(line)
      continue
    }
    if (/^[-*_]{3,}$/.test(line) || /^\[toc\]$/i.test(line)) continue
    if (line.includes('-') && /^\|?[\s:|-]+\|?$/.test(line)) continue // table rule row
    if (line.startsWith('|') && line.endsWith('|')) {
      line = line.slice(1, -1).split('|').map((c) => c.trim()).filter(Boolean).join(' ')
    }
    line = line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<(https?:\/\/[^>]+)>/g, '$1')
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s?/, '')
      .replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, '')
      .replace(/^\d+[.)]\s+/, '')
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
      .replace(/~~(.+?)~~/g, '$1')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (!line) continue
    out.push(decodeEntities(line))
  }
  return out.join('\n')
}

/* ---------- anti-bot / login / gone pages ---------- */

const BLOCK_HTML = [
  [/__waf_verification_challenge|_waf_verification_proof/i, 'waf'],
  [/jsvmprt|byted_acrawler/i, 'bytedance'],
  [/id=["']zh-zse-ck["']/i, 'zhihu'],
]
const BLOCK_HTML_SHORT = [
  [/cf-browser-verification|cf_chl_opt|cf-turnstile|cdn-cgi\/challenge-platform/i, 'cloudflare'],
]
const BLOCK_TEXT = [
  [/正在进行安全检测|安全检测中|为保障您的访问安全/, 'waf'],
  [/环境异常|完成验证后即可继续访问/, 'waf'],
  [/请完成(?:安全)?验证|请进行(?:安全)?验证|拖动滑块|滑动验证|人机验证/, 'captcha'],
  [/访问(?:过于|太)频繁|请求过于频繁/, 'rate'],
  [/(?:请|需要)(?:开启|启用)\s*JavaScript|enable JavaScript|JavaScript is (?:disabled|required)/i, 'js'],
  [/just a moment|checking your browser|verify you are human|attention required|access denied|request blocked|403 forbidden|too many requests/i, 'waf'],
]
const LOGIN_TEXT = /请登录后(?:查看|阅读|访问)|登录后(?:查看|阅读)|登录即可|sign in to (?:continue|read)|log in to (?:continue|read)|login required/i
const GONE_TEXT = /该内容已被发布者删除|此内容因违规无法查看|内容已被删除|该文章已被删除|此内容已删除|页面不存在|文章不存在|内容不存在|404 Not Found/i

// A page that is an anti-bot wall, a login wall or a "deleted" notice instead of an article.
// Returns { kind: 'challenge' | 'login' | 'gone', label } or null.
export function pageObstacle(html, text) {
  const source = String(html || '')
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  // Everything below needs a page with almost no text of its own: a real article can embed a
  // Cloudflare or ByteDance script too (ruanyifeng.com does), and may mention captchas in passing.
  if (t.length < 400) {
    for (const [re, label] of BLOCK_HTML) if (re.test(source)) return { kind: 'challenge', label }
    for (const [re, label] of BLOCK_HTML_SHORT) if (re.test(source)) return { kind: 'challenge', label }
    for (const [re, label] of BLOCK_TEXT) if (re.test(t)) return { kind: 'challenge', label }
    if (LOGIN_TEXT.test(t)) return { kind: 'login', label: 'login' }
    if (GONE_TEXT.test(t)) return { kind: 'gone', label: 'gone' }
  }
  return null
}

/* ---------- alternative URLs ---------- */

// Some sites serve their content on another host or path when the shared URL is a dead end.
export function fallbackUrls(url) {
  let u
  try {
    u = new URL(url)
  } catch {
    return []
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  const out = []
  if (host === 'zhuanlan.zhihu.com') {
    const m = u.pathname.match(/^\/p\/(\d+)/)
    if (m) out.push(`https://www.zhihu.com/appview/p/${m[1]}`)
  } else if (host === 'zhihu.com') {
    const m = u.pathname.match(/\/answer\/(\d+)/)
    if (m) out.push(`https://www.zhihu.com/appview/answer/${m[1]}`)
  } else if (host === 'bilibili.com' || host === 'm.bilibili.com') {
    const m = u.pathname.match(/^\/read\/cv(\d+)/)
    if (m) out.push(`https://www.bilibili.com/read/mobile?id=${m[1]}`)
  }
  return out
}

/* ---------- article containers ---------- */

const CONTAINER_NAME =
  /(?:^|[\s_-])(?:js_content|rich_media_content|articlebody|article[-_]body|article[-_]content|article[-_]detail|articlecontent|artibody|post[-_]content|post[-_]body|entry[-_]content|markdown[-_]body|trs_editor|content[-_]body|content[-_]detail|story[-_]body|story[-_]content|detail[-_]content|news[-_]content|news[-_]text|text[-_]content|article[-_]text)(?:$|[\s_-])/i

function innerHtml(html, tag, from) {
  const open = new RegExp(`<${tag}\\b`, 'gi')
  const close = new RegExp(`</${tag}\\s*>`, 'gi')
  const start = from
  let depth = 1
  for (;;) {
    open.lastIndex = from
    close.lastIndex = from
    const o = open.exec(html)
    const c = close.exec(html)
    if (!c) return null
    if (o && o.index < c.index) {
      depth++
      from = o.index + o[0].length
      continue
    }
    depth--
    if (depth === 0) return html.slice(start, c.index)
    from = c.index + c[0].length
  }
}

// Share of the text that sits inside links (menus, related lists and ranking rails are link-heavy).
function linkDensity(inner) {
  const all = htmlToText(inner).length
  if (!all) return 1
  return 1 - htmlToText(inner.replace(/<a\b[^>]*>[\s\S]*?<\/a\s*>/gi, ' ')).length / all
}

// Text of article-like containers: elements whose id, class or itemprop says so (#js_content,
// .post-content, [itemprop=articleBody], .TRS_Editor, ...) and <article> elements. Best first:
// more text, fewer links. At most twelve containers are examined.
export function containerTexts(html) {
  const out = []
  const re = /<(article|div|section|main|td)\b[^>]*>/gi
  let m
  let scanned = 0
  while ((m = re.exec(html)) && scanned < 12) {
    const tag = m[1].toLowerCase()
    const names = `${attr(m[0], 'id')} ${attr(m[0], 'class')} ${attr(m[0], 'itemprop')}`
    const named = CONTAINER_NAME.test(names)
    if (tag !== 'article' && !named) continue
    scanned++
    const inner = innerHtml(html, tag, re.lastIndex)
    if (!inner || inner.length < 200) continue
    const text = htmlToText(inner)
    const size = textSize(text)
    if (size < 20 || (!named && size < 60)) continue
    out.push({ text, named, score: size * (1 - linkDensity(inner)) })
  }
  return out.sort((a, b) => b.score - a.score)
}

/* ---------- JavaScript string literals (WeChat's window.cgiDataNew) ---------- */

export function decodeJsString(src) {
  let out = ''
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const n = src[++i]
    if (n === undefined) break
    if (n === 'x') {
      out += String.fromCharCode(parseInt(src.slice(i + 1, i + 3), 16))
      i += 2
    } else if (n === 'u') {
      if (src[i + 1] === '{') {
        const end = src.indexOf('}', i)
        out += String.fromCodePoint(parseInt(src.slice(i + 2, end), 16))
        i = end
      } else {
        out += String.fromCharCode(parseInt(src.slice(i + 1, i + 5), 16))
        i += 4
      }
    } else if (n === 'n') out += '\n'
    else if (n === 'r') out += '\r'
    else if (n === 't') out += '\t'
    else if (n === 'b') out += '\b'
    else if (n === 'f') out += '\f'
    else if (n === 'v') out += '\v'
    else if (n === '0') out += '\0'
    else if (n === '\n') {
      /* line continuation */
    } else if (n === '\r') {
      if (src[i + 1] === '\n') i++
    } else out += n
  }
  return out
}

// Read the JS string literal whose opening quote is at text[pos]; null when there is none.
export function readJsStringAt(text, pos) {
  const quote = text[pos]
  if (quote !== "'" && quote !== '"') return null
  let i = pos + 1
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === quote) return decodeJsString(text.slice(pos + 1, i))
    i++
  }
  return null
}

// WeChat articles keep the rendered body in window.cgiDataNew.content_noencode; the visible
// #js_content element is empty until their scripts run.
export function weixinContent(html) {
  const m = /content_noencode\s*:\s*/.exec(html)
  if (!m) return null
  const raw = readJsStringAt(html, m.index + m[0].length)
  return raw && raw.length >= 200 ? raw : null
}

/* ---------- JSON-LD ---------- */

export function jsonLdArticleBody(html) {
  let best = ''
  for (const m of String(html).matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data
    try {
      data = JSON.parse(m[1].trim())
    } catch {
      continue
    }
    const stack = [data]
    while (stack.length) {
      const o = stack.pop()
      if (!o || typeof o !== 'object') continue
      if (Array.isArray(o)) {
        stack.push(...o)
        continue
      }
      if (typeof o.articleBody === 'string' && o.articleBody.length > best.length) best = o.articleBody
      for (const k of ['@graph', 'mainEntity', 'hasPart', 'itemListElement']) if (o[k]) stack.push(o[k])
    }
  }
  return best.length >= 200 ? best : ''
}

/* ---------- Readability-style density extraction ---------- */

const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'center', 'dd', 'details', 'dialog', 'dir', 'div', 'dl', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr',
  'html', 'li', 'main', 'menu', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'tr', 'ul',
])
const SKIP = new Set([
  'script', 'style', 'noscript', 'template', 'svg', 'canvas', 'iframe', 'object', 'embed', 'video', 'audio', 'button',
  'select', 'textarea', 'input', 'nav', 'footer', 'aside', 'menu', 'dialog',
])
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
// class / id names of page chrome that is never the article body
const UNLIKELY =
  /(?:^|[\s_-])(?:ad|ads|advert|advertisement|banner|breadcrumb|breadcrumbs|comment|comments|disqus|footer|menu|nav|navbar|navigation|related|recommend|recommended|share|sharing|sidebar|social|sponsor|sponsored|promo|popup|newsletter|subscribe|login|signin|copyright|toolbar|pagination|pager|widget|tags|crumbs|meta)(?:$|[\s_-])/i
const PUNCT_RE = /[，,。.；;！!？?：:、]/g

const TOKEN_RE =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(script|style|noscript|template|svg|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|<![^>]*>/gi

function attr(tag, name) {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : ''
}

const nonSpace = (s) => s.replace(/\s+/g, '').length

// Best-effort main text of a page when the model-based extractor comes up empty: paragraphs
// vote for their parent, grandparent and great-grandparent, the best-scoring container wins.
export function readabilityText(html) {
  const root = { tag: '#root', block: true, parent: null, children: [], direct: '', link: '', skip: false, text: '' }
  const stack = [{ tag: '', block: false, skip: false, link: false, owner: root }]
  const top = () => stack[stack.length - 1]
  const re = new RegExp(TOKEN_RE.source, 'gi')
  let m
  let last = 0
  while ((m = re.exec(html))) {
    const before = html.slice(last, m.index)
    last = re.lastIndex
    if (before) {
      const owner = top().owner
      if (!owner.skip) {
        owner.direct += decodeEntities(before)
        if (top().link) owner.link += decodeEntities(before)
      }
    }
    if (m[1]) continue // raw text element: its content is not text
    if (!m[3]) continue // comment / doctype / cdata
    const closing = m[2] === '/'
    const name = m[3].toLowerCase()
    const tag = m[0]
    if (!closing) {
      if (VOID.has(name) || /\/\s*>$/.test(tag)) {
        if (name === 'br' && !top().skip) top().owner.direct += '\n'
        continue
      }
      const parent = top()
      const isBlock = BLOCK.has(name)
      const skip = parent.skip || SKIP.has(name) || (isBlock && UNLIKELY.test(`${attr(tag, 'class')} ${attr(tag, 'id')}`))
      if (isBlock && !skip) {
        const owner = parent.owner
        const node = { tag: name, block: true, parent: owner, children: [], direct: '', link: '', skip: false, text: '' }
        owner.children.push(node)
        stack.push({ tag: name, block: true, skip: false, link: parent.link, owner: node })
      } else {
        stack.push({ tag: name, block: false, skip, link: parent.link || name === 'a', owner: parent.owner })
      }
    } else {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === name) {
          stack.length = i
          break
        }
      }
    }
  }
  if (last < html.length) {
    const owner = top().owner
    if (!owner.skip) owner.direct += decodeEntities(html.slice(last))
  }

  // score
  let best = null
  const score = (node) => {
    let len = 0
    let link = 0
    node.score = 0
    for (const c of node.children) {
      score(c)
      len += c.textLen
      link += c.linkLen
    }
    const own = node.direct.replace(/[ \t]+/g, ' ').replace(/\n+/g, '\n').trim()
    node.text = own
    node.ownLen = nonSpace(own)
    node.ownLink = nonSpace(node.link)
    node.textLen = len + node.ownLen
    node.linkLen = link + node.ownLink
    if (node === root) return
    const punct = Math.min((own.match(PUNCT_RE) || []).length, 8)
    if (node.ownLen < 12 || node.ownLink / Math.max(node.ownLen, 1) > 0.5) return
    if (node.ownLen < 25 && punct === 0) return
    const pscore = 1 + punct + Math.min(node.ownLen / 100, 3)
    let anc = node.parent
    for (let depth = 1; anc && depth <= 3; depth++, anc = anc.parent) anc.score += pscore / depth
  }
  score(root)
  const walk = (node) => {
    if (node !== root && node.score > 0 && (!best || node.score > best.score)) best = node
    for (const c of node.children) walk(c)
  }
  walk(root)
  if (!best) return ''

  // sibling paragraphs of the winner count as part of the article
  const picked = new Set([best])
  const floor = Math.max(10, best.score * 0.2)
  for (const s of best.parent.children) if (s.score >= floor) picked.add(s)
  const out = []
  const emit = (node) => {
    if (node.text && node.ownLen >= 6 && node.ownLink / Math.max(node.ownLen, 1) <= 0.5) out.push(node.text)
    for (const c of node.children) emit(c)
  }
  for (const node of best.parent.children) if (picked.has(node)) emit(node)
  return out.join('\n')
}
