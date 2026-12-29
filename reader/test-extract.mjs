// Unit + smoke tests for the web fetch / extract pipeline (reader/lib/extract.js + extract-core.js).
//   node reader/test-extract.mjs
// No outside network: a local HTTP server on :9468 serves fixture pages, and globalThis.fetch is
// stubbed for the multi-URL / mobile-UA cases. Run with a plain `node` (Node >= 20).
import { createServer } from 'node:http'
import {
  textSize,
  decodeEntities,
  htmlToText,
  visibleText,
  htmlTitle,
  markdownText,
  markdownToText,
  pageObstacle,
  fallbackUrls,
  docsifyUrls,
  docsifySidebarUrls,
  parseDocsifySidebar,
  containerTexts,
  decodeJsString,
  readJsStringAt,
  weixinContent,
  jsonLdArticleBody,
  readabilityText,
} from './lib/extract-core.js'
import { fetchArticle, normalizeUrl } from './lib/extract.js'

let passed = 0
let failed = 0
const ok = (cond, label, extra = '') => {
  if (cond) passed++
  else failed++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`)
}

/* ---------- fixtures ---------- */

const PARAS = [
  'The harbour opened early that morning, and the fishing boats moved out slowly between the two stone breakwaters while the fog was still thick over the water.',
  'By noon the fog had lifted, and the whole town seemed to come out at once: shopkeepers swept their doorsteps, children ran along the sea wall, and the baker put a second tray of bread in the window.',
  'Nobody in the square could remember a busier season. The new road had brought visitors from the city, and the old hotel had been full since the first week of June.',
  'In the evening the mayor stood on the steps of the town hall and thanked the volunteers who had painted the fences and cleared the path to the lighthouse.',
  'When the lamps came on along the promenade, the band began to play, and the crowd drifted slowly towards the sound of the music.',
]
const P = PARAS.map((p) => `<p>${p}</p>`).join('')
const page = (title, body, head = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`

const escJs = (s) => s.replace(/\\/g, '\\\\').replace(/</g, '\\x3c').replace(/>/g, '\\x3e').replace(/"/g, '\\x22')

const WEIXIN_BODY = PARAS.map((p) => `<p>${p}</p>`).join('')
const FIX = {
  '/article': page(
    'A Quiet Morning in the Harbour',
    `<header><nav><a href="/">Home</a> <a href="/news">News</a> <a href="/about">About us</a></nav></header><main><article><h1>A Quiet Morning in the Harbour</h1>${P}</article></main><footer><p>Copyright Test Daily</p></footer>`,
    '<meta property="og:title" content="A Quiet Morning in the Harbour">',
  ),
  // a short article the model does recognise: text mode is the only candidate that keeps the heading
  '/gap': page(
    '跳过没有英文的行',
    `<article><h1>跳过没有英文的行</h1><p>测试作者</p><p>第一句很短。</p><p>第二句也很短。</p><p>……</p><p>第三句说的是翻译。</p><p>第四句说的是朗读。</p></article>`,
  ),
  // a one-paragraph note: webxtract's article model rejects it, document mode (markdown) keeps it
  '/note': page('Short note', `<div class="box"><p>${PARAS[0]}</p></div>`),
  // WeChat: the visible #js_content is empty, the body sits in window.cgiDataNew.content_noencode
  '/weixin': page(
    '公众号文章',
    `<h1>公众号文章</h1><div id="js_content" style="visibility: hidden;"></div><script>window.cgiDataNew = { base_resp: { ret: 0, errmsg: 'ok' }, title: 'x', content_noencode: '${escJs(WEIXIN_BODY)}', create_time: '2026-01-01' };</script>`,
  ),
  // only structured data: no visible body at all
  '/jsonld': page(
    'Structured Article',
    `<div id="app"></div><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'NewsArticle', headline: 'Structured Article', articleBody: PARAS.join('\n\n') })}</script>`,
  ),
  // webxtract finds nothing, the density pass does
  '/density': page('Density Page', `<nav><h1>Density Page</h1>${P}</nav>`),
  // webxtract finds nothing, a named container does (wrapped in <template> so it is not visible text)
  '/container': page('Container Page', `<div id="app"></div><template><div class="post-content">${P}</div></template>`),
  // anti-bot wall (36kr style): webxtract would call it an article of 58 chars
  '/challenge': page(
    'Just a moment',
    `<script type="application/json" id="__waf_verification_challenge">{"v":1}</script><p>火山引擎</p><p>正在进行安全检测...</p><p>为保障您的访问安全，系统正在检测当前网络环境，该过程通常需要几秒钟，请耐心等待</p>`,
  ),
  '/captcha': page('环境异常', `<p>环境异常</p><p>当前环境异常，完成验证后即可继续访问。</p><p><a href="/">去验证</a></p>`),
  '/login': page('请登录', `<p>请登录后查看全文</p>`),
  '/gone': page('提示', `<p>该内容已被发布者删除</p>`),
  '/zhihu': page('知乎', `<div id="zh-zse-ck"></div><p>你访问的页面需要完成验证</p>`),
}

/* ---------- pure helpers ---------- */

ok(textSize('中文 ab cd') === 4 && textSize('') === 0, 'textSize: CJK characters + Latin words')
ok(decodeEntities('a &amp; b &#x4e2d;&#25991; &ldquo;q&rdquo; &nbsp; &bogus;') === 'a & b 中文 “q”   &bogus;', 'decodeEntities: named, decimal and hex entities')
ok(htmlToText('<p>one</p><p>two<br>three</p><script>x()</script>') === 'one\ntwo\nthree', 'htmlToText: blocks per line, script dropped')
ok(visibleText('<p>a</p><style>.x{}</style><b>b</b>') === 'a b', 'visibleText: tags become spaces, style dropped')
ok(htmlTitle('<meta content="OG &amp; title" property="og:title"><title>T</title>') === 'OG & title', 'htmlTitle: prefers og:title')
ok(htmlTitle('<title>  Plain &amp; simple </title>') === 'Plain & simple', 'htmlTitle: falls back to <title>')
ok(htmlTitle('<p>none</p>') === '', 'htmlTitle: empty when there is none')

ok(
  markdownText('# Head\n\nRead [the full story](https://x.test/a) today.\n[the full story](https://x.test/a)\n![alt](img.png)\n**bold** and `code`\n---\n') ===
    'Head\nRead the full story today.\nbold and code',
  'markdownText: strips formatting, drops link-only lines and images',
)
ok(markdownText('[multi\nline link text](https://x.test/c)') === '', 'markdownText: a link wrapped across lines is still a link-only line')
ok(markdownText('Read [more](https://x.test/d) here') === 'Read more here', 'markdownText: an inline link keeps its words')

ok(JSON.stringify(fallbackUrls('https://zhuanlan.zhihu.com/p/123456')) === JSON.stringify(['https://www.zhihu.com/appview/p/123456']), 'fallbackUrls: zhihu column -> appview')
ok(JSON.stringify(fallbackUrls('https://www.zhihu.com/question/1/answer/42')) === JSON.stringify(['https://www.zhihu.com/appview/answer/42']), 'fallbackUrls: zhihu answer -> appview')
ok(JSON.stringify(fallbackUrls('https://www.bilibili.com/read/cv54601776/')) === JSON.stringify(['https://www.bilibili.com/read/mobile?id=54601776']), 'fallbackUrls: bilibili column -> mobile reader')
ok(fallbackUrls('https://example.com/p/1').length === 0 && fallbackUrls('not a url').length === 0, 'fallbackUrls: nothing for other sites')

ok(decodeJsString('a\\x3cb\\u4e2d\\u{1F600}\\n\\"\\/') === 'a<b中😀\n"/', 'decodeJsString: hex, unicode, escapes')
ok(readJsStringAt("x = 'ab\\'c';", 4) === "ab'c" && readJsStringAt('x = 1', 4) === null, 'readJsStringAt: reads one literal, null when not a string')

const wxHtml = `<script>window.cgiDataNew = { title: 't', content_noencode: '${escJs(WEIXIN_BODY)}' };</script>`
ok(weixinContent(wxHtml) === WEIXIN_BODY, 'weixinContent: decodes content_noencode')
ok(weixinContent(`<script>var a = { content_noencode: '${escJs('<p>tiny</p>')}' }</script>`) === null, 'weixinContent: ignores a tiny body')
ok(weixinContent('<p>no script</p>') === null, 'weixinContent: null when absent')

const ldHtml = (o) => `<script type="application/ld+json">${typeof o === 'string' ? o : JSON.stringify(o)}</script>`
ok(jsonLdArticleBody(ldHtml({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Article', articleBody: PARAS.join('\n') }] })) === PARAS.join('\n'), 'jsonLdArticleBody: nested @graph')
ok(jsonLdArticleBody(ldHtml('{broken') + ldHtml({ articleBody: 'x'.repeat(300) })) === 'x'.repeat(300), 'jsonLdArticleBody: skips broken JSON blocks')
ok(jsonLdArticleBody(ldHtml({ articleBody: 'short' })) === '', 'jsonLdArticleBody: ignores a tiny body')

const readHtml = page(
  'Density',
  `<div class="wrap"><div class="side"><h2>Related</h2><ul>${['One', 'Two', 'Three', 'Four'].map((t) => `<li><a href="/x">${t} story headline here</a></li>`).join('')}</ul></div><div class="story"><h1>Density</h1>${P}</div></div>`,
)
const rd = readabilityText(readHtml)
ok(rd.includes(PARAS[0]) && rd.includes(PARAS[4]) && !/story headline/.test(rd) && !/Related/.test(rd), 'readabilityText: keeps the article, drops the link-heavy sidebar', `${textSize(rd)}`)
ok(readabilityText('<div><a href="/a">only</a> <a href="/b">links</a></div>') === '', 'readabilityText: nothing for link-only pages')
ok(readabilityText('<p>tiny</p>') === '', 'readabilityText: ignores a tiny page')

const ctHtml = page(
  'Containers',
  `<div id="article_content">${['A', 'B', 'C', 'D', 'E', 'F'].map((t) => `<a href="/r">${t} ranking headline goes here</a>`).join('<br>')}</div><div class="news_content">${P}</div><article><p>${PARAS[0]}</p><p>${PARAS[1]}</p></article>`,
)
const cts = containerTexts(ctHtml)
ok(
  cts.length === 3 && cts[0].named && cts[2].named && !cts[1].named && cts[0].text.startsWith(PARAS[0]) && /ranking/.test(cts[2].text),
  'containerTexts: best (least link-heavy) first, plain <article> between',
  cts.map((c) => (c.named ? 'N' : 'P') + textSize(c.text)).join(','),
)
ok(containerTexts('<div class="article">x</div>').length === 0, 'containerTexts: tiny containers are ignored')

/* ---------- obstacle detection ---------- */

const obs = (html) => pageObstacle(html, visibleText(html))
ok(obs(FIX['/challenge'])?.kind === 'challenge' && obs(FIX['/challenge']).label === 'waf', 'pageObstacle: WAF challenge (36kr)')
ok(obs(FIX['/captcha'])?.kind === 'challenge', 'pageObstacle: verification interstitial')
ok(obs('<html><body><script src="/jsvmprt.js"></script><p>loading</p></body></html>')?.label === 'bytedance', 'pageObstacle: byte-dance challenge script')
ok(obs(FIX['/zhihu'])?.label === 'zhihu', 'pageObstacle: zhihu challenge element')
ok(obs(FIX['/login'])?.kind === 'login' && obs(FIX['/gone'])?.kind === 'gone', 'pageObstacle: login wall and deleted notice')
ok(
  obs(`<html><head><script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script></head><body><article>${P}</article></body></html>`) === null,
  'pageObstacle: a Cloudflare script on a real article is not a wall',
)
ok(
  obs(`<html><body><h1>Why captchas fail</h1><article><p>${'A study of 环境异常 pages and 人机验证 prompts. '.repeat(20)}</p></article></body></html>`) === null,
  'pageObstacle: an article about captchas is not a wall',
)
ok(
  obs(`<html><head><script src="/jsvmprt.js"></script></head><body><article>${P}</article></body></html>`) === null,
  'pageObstacle: a challenge script on a page that shows real text is not a wall',
)

/* ---------- docsify docs sites ---------- */

{
  const shell = '<script>window.$docsify = { homepage: \'home.md\', basePath: \'/docs/\', loadSidebar: true }</script><script src="docsify.min.js"></script>'
  const u = docsifyUrls('https://example.github.io/Proj/#/guide/start', shell)
  ok(
    u[0] === 'https://example.github.io/docs/guide/start.md' && u[1] === 'https://example.github.io/docs/guide/start/README.md',
    'docsifyUrls: hash route -> markdown under basePath',
    u.join(' , '),
  )
  ok(docsifyUrls('https://example.github.io/Proj/#/', shell)[0] === 'https://example.github.io/docs/home.md', 'docsifyUrls: root route uses homepage')
  ok(
    docsifyUrls('https://example.github.io/Proj/index.html#/a?id=x', '<script>window.$docsify={}</script>')[0] === 'https://example.github.io/Proj/a.md',
    'docsifyUrls: index.html page and ?query in the route ignored',
  )
  ok(docsifyUrls('https://example.github.io/Proj/', '<html><body><div id="app"></div></body></html>').length === 0, 'docsifyUrls: a plain SPA shell is not docsify')
}
{
  const shell = '<script>window.$docsify = { loadSidebar: true, name: \'Info-System-PMP\' }</script><script src="./static/docsify.min.js"></script>'
  const side = docsifySidebarUrls('https://beiding110.github.io/Info-System-PMP/#/docs/1.信息化发展', shell)
  ok(side.length === 1 && side[0] === 'https://beiding110.github.io/Info-System-PMP/_sidebar.md', 'docsifySidebarUrls: _sidebar.md at the site root', side.join(' , '))
  const custom = '<script>window.$docsify = { loadSidebar: \'summary.md\' }</script>'
  ok(
    docsifySidebarUrls('https://example.github.io/Proj/#/a', custom)[0] === 'https://example.github.io/Proj/summary.md',
    'docsifySidebarUrls: custom sidebar file name',
  )
  ok(docsifySidebarUrls('https://example.github.io/Proj/#/a', '<script>window.$docsify = { loadSidebar: false }</script>').length === 0, 'docsifySidebarUrls: no sidebar when loadSidebar is false')
  ok(docsifySidebarUrls('https://example.github.io/Proj/', '<html><body></body></html>').length === 0, 'docsifySidebarUrls: a plain page has no sidebar')

  const md = [
    '# 目录',
    '',
    '- [首页](/)',
    '- [1. 信息化发展](docs/1.信息化发展)',
    '  - [1.1 信息系统](docs/1.信息化发展?id=信息系统)',
    '- [2. 信息技术](docs/2.信息技术.md)',
    '  - [2.1 **外部**链接](https://example.com/x)',
    '- [锚点](#top)',
    '- 纯文本分组',
    '* [绝对路径](/docs/3.md)',
  ].join('\n')
  const nav = parseDocsifySidebar(md, 'https://beiding110.github.io/Info-System-PMP/#/docs/1.信息化发展', shell)
  const want = [
    ['首页', 'https://beiding110.github.io/Info-System-PMP/#/'],
    ['1. 信息化发展', encodeURI('https://beiding110.github.io/Info-System-PMP/#/docs/1.信息化发展')],
    ['2. 信息技术', encodeURI('https://beiding110.github.io/Info-System-PMP/#/docs/2.信息技术')],
    ['2.1 外部链接', 'https://example.com/x'],
    ['绝对路径', 'https://beiding110.github.io/Info-System-PMP/#/docs/3'],
  ]
  // the ?id=… heading link points at the same page as its chapter, so it is not listed twice
  ok(
    nav.length === want.length && want.every(([t, u], i) => nav[i].title === t && nav[i].url === u) && nav[3].depth === 1 && nav[0].depth === 0,
    'parseDocsifySidebar: links -> hash routes, nested depth, external links kept, anchors/plain text dropped',
    JSON.stringify(nav),
  )
  ok(parseDocsifySidebar('', 'https://beiding110.github.io/Info-System-PMP/', shell).length === 0, 'parseDocsifySidebar: an empty sidebar gives no entries')
}
{
  const md = '---\ntitle: x\n---\n# 标题\n\n正文 **加粗** 和 [链接](https://x.test) ![图](a.png)\n\n| 列一 | 列二 |\n| --- | --- |\n| 甲 | 乙 |\n\n```js\nconst a = 1\n```\n\n> 引用\n\n- [ ] 待办\n'
  const t = markdownToText(md)
  ok(t === '标题\n正文 加粗 和 链接\n列一 列二\n甲 乙\nconst a = 1\n引用\n待办', 'markdownToText: headings, links, tables, code, quotes', JSON.stringify(t))
}

/* ---------- fetchArticle against the local fixture server ---------- */

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  if (path === '/data.json') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end('{"ok":true}')
  } else if (FIX[path]) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(FIX[path])
  } else {
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' })
    res.end('<html><body><p>404 Not Found</p></body></html>')
  }
})
await new Promise((r) => server.listen(9468, '127.0.0.1', r))
const B = 'http://127.0.0.1:9468'
const get = async (path, opts) => {
  try {
    return { doc: await fetchArticle(B + path, opts) }
  } catch (e) {
    return { err: e }
  }
}

// long lines are split into several reading lines, so compare on whitespace-normalised text
const flat = (doc) => doc.lines.join(' ').replace(/\s+/g, ' ')
const has = (doc, ...idx) => idx.every((i) => flat(doc).includes(PARAS[i]))
{
  const { doc } = await get('/article')
  ok(
    doc?.extractor === 'text' && has(doc, 0, 4) && doc.title === 'A Quiet Morning in the Harbour' && doc.site === '127.0.0.1' && doc.lang === 'en' && doc.finalUrl === B + '/article',
    'article: fast path (webxtract text)',
    doc && `${doc.lines.length}L ${doc.extractor}`,
  )
}
{
  const { doc } = await get('/gap')
  ok(doc?.extractor === 'text' && doc.lines.length === 7 && doc.lines[0] === '跳过没有英文的行' && doc.lines[2] === '第一句很短。', 'short recognised article: text mode kept (heading line included)', doc && `${doc.lines.length}L ${doc.extractor}`)
}
{
  const { doc } = await get('/note')
  ok(doc?.extractor === 'markdown' && has(doc, 0) && doc.title === 'Short note' && doc.lines.length <= 2, 'short note: accepted through document mode', doc && `${doc.lines.length}L ${doc.extractor}`)
}
{
  const { doc } = await get('/weixin')
  ok(doc?.extractor === 'weixin' && has(doc, 0, 2, 4) && doc.title === '公众号文章' && !/x3c/.test(flat(doc)), 'weixin: body decoded from cgiDataNew', doc && `${doc.lines.length}L ${doc.extractor}`)
}
{
  const { doc } = await get('/jsonld')
  ok(doc?.extractor === 'jsonld' && has(doc, 0, 4) && doc.title === 'Structured Article', 'jsonld: articleBody used when the page has no visible body', doc && `${doc.lines.length}L ${doc.extractor}`)
}
{
  const { doc } = await get('/density')
  ok(doc?.extractor === 'readability' && has(doc, 0, 3, 4), 'density: Readability-style pass when webxtract finds nothing', doc && `${doc.lines.length}L ${doc.extractor}`)
}
{
  const { doc } = await get('/container')
  ok(doc?.extractor === 'container' && has(doc, 1, 4) && doc.title === 'Container Page', 'container: named container text when webxtract finds nothing', doc && `${doc.lines.length}L ${doc.extractor}`)
}
for (const [path, re, label] of [
  ['/challenge', /拦截了自动抓取/, 'waf'],
  ['/captcha', /拦截了自动抓取/, 'captcha'],
  ['/zhihu', /拦截了自动抓取/, 'zhihu'],
  ['/login', /需要登录/, 'login'],
  ['/gone', /已失效或被删除/, 'gone'],
]) {
  const { err } = await get(path)
  ok(err?.status === 422 && re.test(err.message), `obstacle ${label}: 422 with a clear message`, err?.message)
}
{
  const { err } = await get('/missing')
  ok(err?.status === 502 && /HTTP 404/.test(err.message), 'missing page: 502 HTTP 404', err?.message)
}
{
  const { err } = await get('/data.json')
  ok(err?.status === 415 && /不是网页/.test(err.message), 'json response: 415 not a web page', err?.message)
}
{
  const { err } = await get('/article', { timeoutMs: 5 })
  ok(err?.status === 502 && /抓取超时/.test(err.message), 'timeout budget respected: no attempt when there is no time left', err?.message)
}

// older WebKit (iOS 16.6, Safari 16.6) has no AbortSignal.any(): the timeout + caller signal pair is built by hand
{
  const desc = Object.getOwnPropertyDescriptor(AbortSignal, 'any')
  Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true })
  try {
    const { doc } = await get('/article', { signal: new AbortController().signal })
    ok(doc?.extractor === 'text' && has(doc, 0), 'works without AbortSignal.any (iOS 16 WebKit)')
    const ac = new AbortController()
    ac.abort()
    let err = null
    try {
      await fetchArticle(B + '/article', { signal: ac.signal })
    } catch (e) {
      err = e
    }
    ok(err?.name === 'AbortError', 'an already-aborted signal is still honoured without AbortSignal.any')
  } finally {
    if (desc) Object.defineProperty(AbortSignal, 'any', desc)
  }
}

/* ---------- multi-attempt behaviour (fetch stubbed) ---------- */

const realFetch = globalThis.fetch
const reply = (status, body, url, type = 'text/html; charset=utf-8') => ({
  ok: status >= 200 && status < 300,
  status,
  url,
  headers: new Headers({ 'content-type': type }),
  arrayBuffer: async () => new TextEncoder().encode(body).buffer,
})
const stub = (handler) => {
  const calls = []
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, ua: opts?.headers?.['user-agent'] || '' })
    return handler(url, opts, calls.length)
  }
  return calls
}

try {
  // 1. zhihu column: the shared URL answers with a challenge page, the appview URL has the article
  const calls = stub((url) =>
    url.includes('appview')
      ? reply(200, FIX['/article'], url)
      : reply(200, '<html><head><title>知乎</title></head><body><div id="zh-zse-ck"></div><p>你访问的页面需要完成验证</p></body></html>', url),
  )
  const doc = await fetchArticle('https://zhuanlan.zhihu.com/p/123456')
  ok(
    doc.finalUrl === 'https://www.zhihu.com/appview/p/123456' && doc.url === 'https://zhuanlan.zhihu.com/p/123456' && doc.site === 'zhihu.com' && calls.length === 2,
    'zhihu column: challenge page -> appview fallback',
    calls.map((c) => c.url).join(' , '),
  )
  ok(!/Mobile/.test(calls[0].ua) && /Chrome\//.test(calls[0].ua), 'desktop UA is used first')

  // 2. bilibili column: desktop UA gets 403, the mobile reader URL serves the article
  const calls2 = stub((url) => (url.includes('/read/mobile')
    ? reply(200, FIX['/article'], 'https://www.bilibili.com/opus/54601776')
    : reply(403, 'forbidden', url, 'text/plain')))
  const doc2 = await fetchArticle('https://www.bilibili.com/read/cv54601776/')
  ok(
    doc2.finalUrl === 'https://www.bilibili.com/opus/54601776' && doc2.url === 'https://www.bilibili.com/read/cv54601776/' && calls2[1].url === 'https://www.bilibili.com/read/mobile?id=54601776',
    'bilibili column: mobile reader fallback, final URL kept',
    calls2.map((c) => c.url).join(' , '),
  )

  // 3. plain site: 403 for the desktop UA, the mobile UA is tried last and succeeds
  const calls3 = stub((url, opts) => (/Mobile/.test(opts.headers['user-agent']) ? reply(200, FIX['/note'], url) : reply(403, 'no', url)))
  const doc3 = await fetchArticle('https://example.com/post')
  ok(doc3.finalUrl === 'https://example.com/post' && has(doc3, 0) && calls3.length === 2 && /Mobile/.test(calls3[1].ua), 'mobile UA retry when the desktop request is refused', doc3 && `${doc3.lines.length}L ${doc3.extractor}`)

  // 4. the same obstacle on every attempt is reported once, with its kind
  const calls4 = stub((url) => reply(200, FIX['/challenge'], url))
  let err4 = null
  try {
    await fetchArticle('https://example.com/post')
  } catch (e) {
    err4 = e
  }
  ok(err4?.status === 422 && /拦截了自动抓取/.test(err4.message) && calls4.length === 2, 'obstacle on every attempt: 422, desktop + mobile tried', err4?.message)

  // 5. transport failure on all attempts
  const calls5 = stub((url) => {
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
  })
  let err5 = null
  try {
    await fetchArticle('https://example.com/post')
  } catch (e) {
    err5 = e
  }
  ok(err5?.status === 502 && /无法访问该链接（ENOTFOUND）/.test(err5.message) && calls5.length === 2, 'network error on every attempt: 502 with the code', err5?.message)

  // 5b. a page served fine that has no readable body (a script-rendered shell) is not reported as a timeout
  const SPA_SHELL = '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><title>NewsNow</title></head><body><div id="app"></div><script type="module" src="/assets/index.js"></script></body></html>'
  const calls5b = stub((url) => reply(200, SPA_SHELL, url))
  let err5b = null
  try {
    await fetchArticle('https://newsnow.busiyi.world/c/realtime')
  } catch (e) {
    err5b = e
  }
  ok(
    err5b?.status === 422 && /没有从这个页面里抽到正文/.test(err5b.message) && calls5b.length === 2,
    'script-rendered shell: 422 "no body found", not a timeout',
    err5b?.message,
  )

  // 5c. docsify docs site: the shell is empty, the text is the markdown file its hash route names
  const DOCSIFY_SHELL =
    '<!DOCTYPE html><html><head><title>Info-System-PMP</title></head><body><div id="app"></div>' +
    '<script>window.$docsify = { loadSidebar: true, name: \'Info-System-PMP\', search: { paths: \'auto\' } }</script>' +
    '<script src="./static/docsify.min.js"></script></body></html>'
  const DOCSIFY_MD = '# 1. 信息化发展\n\n## 信息\n\n- 不是物质，不是能量\n\n## 信息系统\n\n- 生命周期：系统规划、系统分析、系统设计\n'
  const DOCSIFY_SIDEBAR = '- [首页](/)\n- [1. 信息化发展](docs/1.信息化发展)\n  - [1.1 信息系统](docs/1.信息化发展?id=信息系统)\n- [2. 信息技术](docs/2.信息技术)\n'
  const calls5c = stub((url) =>
    url.endsWith('/_sidebar.md')
      ? reply(200, DOCSIFY_SIDEBAR, url, 'text/markdown; charset=utf-8')
      : url.endsWith('.md')
        ? reply(200, DOCSIFY_MD, url, 'text/markdown; charset=utf-8')
        : reply(200, DOCSIFY_SHELL, 'https://beiding110.github.io/Info-System-PMP/'),
  )
  const doc5c = await fetchArticle('https://beiding110.github.io/Info-System-PMP/#/docs/1.信息化发展')
  ok(
    doc5c.extractor === 'docsify' && doc5c.title === '1. 信息化发展' && doc5c.lines.includes('不是物质，不是能量') &&
      doc5c.site === 'beiding110.github.io' && calls5c.length === 3 &&
      calls5c[1].url === encodeURI('https://beiding110.github.io/Info-System-PMP/docs/1.信息化发展.md') &&
      calls5c[2].url === 'https://beiding110.github.io/Info-System-PMP/_sidebar.md',
    'docsify: markdown page read via the hash route (the response URL has no hash)',
    calls5c.map((c) => c.url).join(' , '),
  )
  ok(
    Array.isArray(doc5c.nav) && doc5c.nav.length === 3 && doc5c.nav[1].title === '1. 信息化发展' &&
      doc5c.nav[1].url === encodeURI('https://beiding110.github.io/Info-System-PMP/#/docs/1.信息化发展') && doc5c.nav[2].title === '2. 信息技术',
    'docsify: the site sidebar comes back as nav (all chapters, hash routes, depth)',
    JSON.stringify(doc5c.nav),
  )

  // 5c-2. a docsify page without a sidebar still reads, just without a table of contents
  const calls5e = stub((url) =>
    url.endsWith('/_sidebar.md')
      ? reply(404, 'Not found', url)
      : url.endsWith('.md')
        ? reply(200, DOCSIFY_MD, url, 'text/markdown; charset=utf-8')
        : reply(200, DOCSIFY_SHELL, 'https://beiding110.github.io/Info-System-PMP/'),
  )
  const doc5e = await fetchArticle('https://beiding110.github.io/Info-System-PMP/#/docs/1.信息化发展')
  ok(
    doc5e.extractor === 'docsify' && Array.isArray(doc5e.nav) && doc5e.nav.length === 0 && calls5e.length === 3,
    'docsify: a missing sidebar leaves nav empty and the page readable',
    JSON.stringify({ nav: doc5e.nav, calls: calls5e.length }),
  )

  // 5d. docsify route whose markdown file does not exist (the site shows its own "Not found")
  const calls5d = stub((url) => (url.endsWith('.md') ? reply(404, 'Not found', url) : reply(200, DOCSIFY_SHELL, url)))
  let err5d = null
  try {
    await fetchArticle('https://beiding110.github.io/Info-System-PMP/#/docs')
  } catch (e) {
    err5d = e
  }
  ok(err5d?.status === 422 && /不存在/.test(err5d.message) && calls5d.length === 3, 'docsify: missing route -> 422 page does not exist', err5d?.message)

  // 6. caller abort is passed through, not turned into a retry
  const calls6 = stub((url) => {
    throw Object.assign(new Error('Aborted'), { name: 'AbortError' })
  })
  const ac = new AbortController()
  ac.abort()
  let err6 = null
  try {
    await fetchArticle('https://example.com/post', { signal: ac.signal })
  } catch (e) {
    err6 = e
  }
  ok(err6?.name === 'AbortError' && calls6.length === 1, 'aborted request is not retried')
} finally {
  globalThis.fetch = realFetch
}

ok(normalizeUrl('example.com/a') === 'https://example.com/a' && normalizeUrl(' http://x.test/b ') === 'http://x.test/b', 'normalizeUrl: adds https, trims')
{
  let bad = null
  try {
    normalizeUrl('ftp://x.test/a')
  } catch (e) {
    bad = e
  }
  ok(bad?.status === 400, 'normalizeUrl: rejects other schemes')
}

server.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
