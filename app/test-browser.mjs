// Browser end-to-end test of the built app (app/dist) in an isolated headless Chrome — the same bundle the
// Android / iOS WebView loads, driven through the bridge -> local API. (Storage is the in-memory fallback here;
// SQLite is exercised on the emulator.)
//   node test-browser.mjs            (run `npm run build` first)
// Covers: boot + config, offline dictionary/roots through the bridge, Ollama address setting + test + save,
// article fetch/extract/translate stream, word card (dictionary, examples, roots), vocabulary book, favourites,
// root & affix classification dialog, TTS playback (heart v3 + a Phonon voice), stop, console errors, screenshots.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BOOK_EPUB_B64 } from '../reader/tests/epub-fixture.mjs'

const APP = dirname(fileURLToPath(import.meta.url))
const DIST = join(APP, 'dist')
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9446
const APP_BASE = `http://127.0.0.1:9465`
const FIXTURE_PORT = 9466
const FIXTURE_URL = `http://127.0.0.1:${FIXTURE_PORT}/`
const PROFILE = join(process.env.TEMP || process.env.TMP || '.', 'opencode', 'chrome-headless-shiye-app')
const SHOTS = join(APP, 'out', 'screens')
await mkdir(PROFILE, { recursive: true })
await mkdir(SHOTS, { recursive: true })

/* ---------- static server for dist/ (what Capacitor serves to the WebView) ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
}
const staticServer = createServer(async (req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (rel === '/' || rel === '') rel = '/index.html'
  const file = normalize(join(DIST, rel))
  if (!file.startsWith(DIST + sep)) {
    res.writeHead(403)
    return res.end('forbidden')
  }
  try {
    const buf = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': buf.length, 'cache-control': 'no-store' })
    res.end(buf)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
  }
})
await new Promise((r) => staticServer.listen(9465, '127.0.0.1', r))

/* ---------- local fixture article (Chinese, so it is translated line by line) ---------- */
const FIXTURE_PARAS = [
  '这篇文章是本地生成的测试页面，用来验证手机应用在阅读器里的各种状态。',
  '每一段都会被切成一行，翻成英文之后与中文逐行对照显示。',
  '本页故意放进了 divide、discuss、predict、transport、describe 这些词，用来验证词根词缀分类。',
  '第一段讲的是抓取：应用先取回网页，再抽掉导航和评论区，只留下正文。',
  '第二段讲的是翻译：每一批带着行号交给本地的 Hunyuan-MT 模型，再按编号填回去。',
  '第三段讲的是朗读：点击一键阅读之后，应用逐行合成英文音频，播放时把当前行高亮出来。',
  '音频会在内存里缓存，同一行重复播放不会再合成一次。',
  '第四段讲的是查词：先查离线词典，词典里没有的单词再交给对话模型。',
  '第五段讲的是生词本和收藏例句，它们都保存在手机的数据库里。',
  '第六段是收尾：这个测试页面到此结束，谢谢阅读。',
]
const DOCSIFY_MD = '# Guide\n\nThis guide chapter explains how the local documentation site works.\n\n- First item\n- Second item\n'
const DOCSIFY_MD2 = '# Second\n\nAnother chapter of the local documentation site, with enough words to be a page.\n'
const fixture = createServer((req, res) => {
  const path = (req.url || '').split('?')[0]
  const cors = { 'access-control-allow-origin': '*' }
  const send = (type, body) => {
    res.writeHead(200, { 'content-type': type, ...cors })
    res.end(body)
  }
  if (path === '/feed.xml') {
    return send(
      'application/rss+xml; charset=utf-8',
      `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>本地测试订阅</title><link>${FIXTURE_URL}</link><description>测试订阅源</description>
      <item><title>第一篇订阅文章</title><link>${FIXTURE_URL}</link><guid isPermaLink="false">tag:first</guid><pubDate>Mon, 29 Dec 2026 10:00:00 GMT</pubDate><description>第一篇的摘要</description></item>
      <item><title>第二篇订阅文章</title><link>${FIXTURE_URL}second</link><guid isPermaLink="false">tag:second</guid><pubDate>Sun, 28 Dec 2026 10:00:00 GMT</pubDate><description>第二篇的摘要</description></item>
      </channel></rss>`,
    )
  }
  if (path === '/blog/') {
    return send(
      'text/html; charset=utf-8',
      '<!doctype html><html><head><meta charset="utf-8"><title>博客</title><link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml"></head><body><p>博客首页，这里会列出最新文章。</p></body></html>',
    )
  }
  if (path === '/docs/_sidebar.md') return send('text/markdown; charset=utf-8', '- [首页](/)\n- [Guide](guide)\n  - [Second](guide2.md)\n')
  if (path === '/docs/guide.md') return send('text/markdown; charset=utf-8', DOCSIFY_MD)
  if (path === '/docs/guide2.md') return send('text/markdown; charset=utf-8', DOCSIFY_MD2)
  if (path === '/docs/') {
    return send(
      'text/html; charset=utf-8',
      '<!doctype html><html><head><title>本地文档站</title></head><body><div id="app"></div><script>window.$docsify = { loadSidebar: true }</script><script src="./static/docsify.min.js"></script></body></html>',
    )
  }
  if (path !== '/') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end('not found')
  }
  const body = FIXTURE_PARAS.map((p) => `<p>${p}</p>`).join('\n      ')
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'access-control-allow-origin': '*' })
  res.end(`<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8"><title>本地测试文章：应用里的阅读器</title></head>
  <body>
    <article>
      <h1>本地测试文章：应用里的阅读器</h1>
      <p>测试作者</p>
      ${body}
    </article>
  </body>
</html>`)
})
await new Promise((r) => fixture.listen(FIXTURE_PORT, '127.0.0.1', r))

/* ---------- headless Chrome (no web security = CapacitorHttp has no CORS either) ---------- */
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--mute-audio',
    '--disable-web-security',
    '--autoplay-policy=no-user-gesture-required',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--window-size=1280,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`)
}

let targets
for (let i = 0; i < 80; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    if (targets.some((t) => t.type === 'page')) break
  } catch {}
  await sleep(250)
}
const page = targets.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => {
  ws.onopen = res
  ws.onerror = () => rej(new Error('ws error'))
})
let id = 0
const pending = new Map()
const consoleErrors = []
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)
  } else if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text))
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push('console.error ' + m.params.args.map((a) => a.value ?? a.description).join(' '))
  }
}
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const i = ++id
    pending.set(i, { res, rej })
    ws.send(JSON.stringify({ id: i, method, params }))
  })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' })
  await writeFile(join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'))
  console.log('  screenshot', name + '.png')
}
const clickAt = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
}
const clickSelector = async (sel) => {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  if (!r) throw new Error('no element ' + sel)
  await clickAt(r.x, r.y)
}
const pressEscape = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
}
const status = () => evaluate(`document.getElementById('reader-status')?.innerText || ''`)
const waitFor = async (expression, ms = 20000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const v = await evaluate(expression)
    if (v) return v
    await sleep(120)
  }
  return null
}
const waitStatus = async (pred, ms = 30000) => {
  const t0 = Date.now()
  let s = ''
  while (Date.now() - t0 < ms) {
    s = await status()
    if (pred(s)) return s
    await sleep(120)
  }
  return s
}
const api = (method, path, body) =>
  evaluate(`(async () => {
    const r = await fetch(${JSON.stringify(path)}, ${method === 'GET' ? '{ headers: { accept: "application/json" } }' : `{ method: ${JSON.stringify(method)}, headers: { "content-type": "application/json" }, body: ${JSON.stringify(JSON.stringify(body ?? {}))} }`})
    const ct = r.headers.get('content-type') || ''
    const data = ct.includes('json') ? await r.json() : null
    return { status: r.status, j: data }
  })()`)

// Simulate iOS 16.6 WebKit (no Object.groupBy / Map.groupBy): the bundle must install the
// fallbacks before foliate-js loads, so the whole e-book flow below exercises them.
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: 'delete Object.groupBy; delete Map.groupBy;',
})
await send('Page.enable')
await send('Runtime.enable')
await send('Page.navigate', { url: APP_BASE + '/' })

/* ---------- 1. boot ---------- */

const booted = await waitFor(`(() => { const t = document.getElementById('engine-text')?.innerText || ''; return window.fetch.name === 'patchedFetch' && /就绪|OpenAI 兼容|未连接/.test(t) && !document.getElementById('view-hero').hidden ? t : null })()`, 30000)
console.log('  engine:', booted)
ok(!!booted && /就绪|OpenAI 兼容/.test(booted), 'app boots: config loaded, engine pill filled', booted || '')
ok(await evaluate(`String(window.fetch.name) === 'patchedFetch'`), 'fetch is bridged to the local API')
ok(await evaluate(`['#submit-btn', '#settings-btn', '#brand-btn', '#theme-toggle', '#model', '#url'].every((s) => { const el = document.querySelector(s); return el && getComputedStyle(el).webkitTapHighlightColor === 'rgba(0, 0, 0, 0)' })`), 'controls draw no WebView tap highlight (transparent)')
ok((await evaluate(`!document.getElementById('voice') && document.querySelectorAll('#voice-menu [role="option"]').length`)) === 10, 'voice picker: 10 voices in the custom menu (no native select)')
const groupByFallback = await evaluate(`(() => {
  const g = Object.groupBy(['a', 'bb', 'cc', 'ddd'], (s) => s.length)
  const m = Map.groupBy([1, 2, 3, 4], (n) => (n % 2 ? 'odd' : 'even'))
  return {
    og: typeof Object.groupBy, mg: typeof Map.groupBy,
    proto: Object.getPrototypeOf(g) === null,
    even: g[2], odd: g[1], mOdd: m.get('odd'), mEven: m.get('even'),
  }
})()`)
console.log('  groupBy fallback:', JSON.stringify(groupByFallback))
ok(
  groupByFallback.og === 'function' && groupByFallback.mg === 'function' && groupByFallback.proto &&
    groupByFallback.even?.join() === 'bb,cc' && groupByFallback.odd?.join() === 'a' &&
    groupByFallback.mOdd?.join() === '1,3' && groupByFallback.mEven?.join() === '2,4',
  'Object.groupBy / Map.groupBy fallbacks are installed when WebKit lacks them (iOS 16.6)',
  JSON.stringify(groupByFallback),
)

const cfg = (await api('GET', '/api/config')).j
ok(cfg.voices.length === 10 && cfg.features.dictionary === true && cfg.features.roots === true, 'bridge /api/config: 10 voices, dictionary + roots on', `${cfg.provider} · ${cfg.defaultModel}`)
const dinfo = (await api('GET', '/api/dict/info')).j
ok(dinfo.words === 14617 && dinfo.sentences === 31284 && dinfo.phrases === 37162, 'bridge /api/dict/info: offline dictionary loaded', `${dinfo.words} words`)
const lib = (await api('GET', '/api/roots/library')).j
ok(lib.morphemes.length === 375, 'bridge /api/roots/library: 375 morphemes', `${lib.source.entries} words`)
await shot('app-01-hero')

/* ---------- 2. settings: Ollama address ---------- */

await clickSelector('#settings-btn')
await waitFor(`document.getElementById('settings-dialog')?.open`, 5000)
const sUrl = await waitFor(`(() => { const v = document.getElementById('settings-ollama-url')?.value; return v ? v : null })()`, 8000)
ok(sUrl === 'http://127.0.0.1:11434', 'settings dialog shows the Ollama address', sUrl)
await evaluate(`(() => { const i = document.getElementById('settings-ollama-url'); i.value = '127.0.0.1:11434'; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
await clickSelector('#settings-test')
let sStatus = await waitFor(`(() => { const t = document.getElementById('settings-status').innerText; return /Ollama 连接正常|无法连接/.test(t) ? t : null })()`, 15000)
ok(/Ollama 连接正常/.test(sStatus || ''), 'test connection: live Ollama answers', sStatus || '')
await shot('app-02-settings')
await clickSelector('#settings-save')
const toast = await waitFor(`(() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.innerText : null })()`, 8000)
ok(/设置已保存/.test(toast || ''), 'save settings: dialog closes, toast confirms', toast || '')
const saved = (await api('GET', '/api/settings')).j
ok(saved.ollamaUrl === 'http://127.0.0.1:11434', 'saved Ollama address is normalised and persisted', saved.ollamaUrl)

/* ---------- 2b. settings tabs: learning level ---------- */

await clickSelector('#settings-btn')
await waitFor(`document.getElementById('settings-dialog')?.open`, 5000)
const tabInfo = await evaluate(`(() => ({
  tabs: [...document.querySelectorAll('.settings-tabs [role="tab"]')].map((b) => b.innerText.trim()),
  selected: document.getElementById('settings-tab-model').getAttribute('aria-selected'),
  levelHidden: document.getElementById('settings-panel-level').hidden,
}))()`)
ok(tabInfo.tabs.join('/') === '模型设置/学习难度' && tabInfo.selected === 'true' && tabInfo.levelHidden, 'settings dialog has "模型设置" and "学习难度" tabs', tabInfo.tabs.join('/'))
await clickSelector('#settings-tab-level')
const lvInfo = await waitFor(`(() => {
  const p = document.getElementById('settings-panel-level')
  if (p.hidden) return null
  const opts = [...p.querySelectorAll('input[name="level"]')]
  return {
    modelHidden: document.getElementById('settings-panel-model').hidden,
    testHidden: document.getElementById('settings-test').hidden,
    values: opts.map((r) => r.value),
    checked: opts.find((r) => r.checked)?.value,
    words: [...p.querySelectorAll('.level-option small')].map((s) => s.innerText.trim()),
  }
})()`, 5000)
ok(
  lvInfo && lvInfo.modelHidden && lvInfo.testHidden && lvInfo.values.join(',') === 'off,junior,senior,cet4,cet6,kaoyan,toefl,sat' && lvInfo.checked === 'off',
  'level tab lists 8 learning levels with "off" selected by default',
  lvInfo ? lvInfo.words.join(' | ') : '',
)
await evaluate(`(() => { const r = document.querySelector('#settings-panel-level input[value="cet4"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })) })()`)
await shot('app-02b-settings-level')
await clickSelector('#settings-save')
const lvToast = await waitFor(`(() => { const t = document.getElementById('toast'); return t && !t.hidden && /学习难度/.test(t.innerText) ? t.innerText : null })()`, 8000)
const lvSaved = (await api('GET', '/api/settings')).j
ok(lvSaved.level === 'cet4' && /学习难度 四级/.test(lvToast || ''), 'saving the learning level persists it and confirms in the toast', `${lvSaved.level} · ${lvToast || ''}`)
await clickSelector('#settings-btn')
await waitFor(`document.getElementById('settings-dialog')?.open`, 5000)
await clickSelector('#settings-tab-level')
const lvRe = await waitFor(`(() => { const p = document.getElementById('settings-panel-level'); return p.hidden ? null : p.querySelector('input[name="level"]:checked')?.value })()`, 5000)
ok(lvRe === 'cet4', 'reopened settings show the saved learning level', lvRe || '')
await evaluate(`(() => { const r = document.querySelector('#settings-panel-level input[value="off"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })) })()`)
await clickSelector('#settings-save')
const lvOff = await waitFor(`(async () => { const j = await (await fetch('/api/settings')).json(); return j.level === 'off' && !document.getElementById('settings-dialog').open ? j.level : null })()`, 8000)
ok(lvOff === 'off', 'learning level can be switched back to "off"')

/* ---------- 3. read: fetch -> extract -> translate stream ---------- */

await evaluate(`(() => { const i = document.getElementById('url'); i.value = ${JSON.stringify(FIXTURE_URL)}; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
await clickSelector('#submit-btn')
let s = await waitStatus((t) => /已翻译 10 \/ \d+ 行/.test(t) || t.includes('翻译完成') || t.includes('已缓存') || t.includes('处理中断'), 120000)
ok(/已翻译 10 \/ \d+ 行|翻译完成|已缓存/.test(s), 'article translated in batches (first 10 lines)', s)
const firstBatch = await evaluate(`(() => ({
  filled: document.querySelectorAll('#lines .line-en:not(.is-pending)').length,
  total: document.querySelectorAll('#lines .line').length,
  more: document.getElementById('line-more').hidden ? '' : document.getElementById('line-more-btn').innerText,
}))()`)
ok(
  firstBatch.total > 10 ? firstBatch.filled === 10 && /继续翻译 · 剩 \d+ 行/.test(firstBatch.more) : firstBatch.filled === firstBatch.total,
  'first batch = 10 lines, the rest waits for the reader to scroll',
  JSON.stringify(firstBatch),
)
// scroll to the end of the translated text until the article is complete
const tLazy = Date.now()
while (Date.now() - tLazy < 180000) {
  const st = await evaluate(`(() => { const li = document.getElementById('line-more'); if (li && !li.hidden) li.scrollIntoView({ block: 'center', behavior: 'instant' }); return document.getElementById('reader-status').innerText })()`)
  if (/翻译完成|已缓存/.test(st)) break
  await sleep(300)
}
s = await status()
ok(s.includes('翻译完成') || s.includes('已缓存'), 'article translated and streamed line by line', s)
const docInfo = await evaluate(`(() => ({
  lines: document.querySelectorAll('#lines .line').length,
  pending: document.querySelectorAll('#lines .line-en.is-pending').length,
  empty: [...document.querySelectorAll('#lines .line-en')].filter((p) => !p.innerText.trim()).length,
  titleEn: document.getElementById('doc-title-en').hidden ? '' : document.getElementById('doc-title-en').innerText,
  playDisabled: document.getElementById('play-btn').disabled,
  classifyDisabled: document.getElementById('classify-btn').disabled,
  moreHidden: document.getElementById('line-more').hidden,
  docEndHidden: document.getElementById('doc-end').hidden,
}))()`)
console.log('  doc:', JSON.stringify(docInfo))
ok(docInfo.lines >= FIXTURE_PARAS.length, 'lines rendered', String(docInfo.lines))
ok(docInfo.pending === 0 && docInfo.empty === 0 && docInfo.moreHidden && !docInfo.docEndHidden, 'all English lines filled, continue row gone, end marker shown')
ok(docInfo.titleEn.length > 0, 'English title shown', docInfo.titleEn)
ok(!docInfo.playDisabled && !docInfo.classifyDisabled, 'play + classify enabled')
await evaluate(`window.scrollTo(0, 0)`)
await sleep(200)
await shot('app-03-doc')

/* ---------- 3b. reading history (top-left brand button) ---------- */

await clickSelector('#brand-btn')
const hOpen = await waitFor(`(() => {
  const d = document.getElementById('history-dialog')
  if (!d.open) return null
  const items = [...d.querySelectorAll('#history-list .history-item')]
  if (!items.length) return null
  const first = items[0]
  return {
    count: items.length,
    title: first.querySelector('.history-item-title')?.innerText || '',
    meta: first.querySelector('.history-item-meta')?.innerText || '',
    current: first.classList.contains('is-current'),
    countLabel: document.getElementById('history-count').innerText,
    clearDisabled: document.getElementById('history-clear').disabled,
    focusInside: d.contains(document.activeElement),
  }
})()`, 8000)
console.log('  history:', JSON.stringify(hOpen))
ok(
  hOpen && hOpen.count === 1 && hOpen.title === '本地测试文章：应用里的阅读器' && hOpen.current && hOpen.countLabel === '1 篇' && !hOpen.clearDisabled && hOpen.focusInside,
  'brand button opens the reading history with the current article',
  `${hOpen?.title} · ${hOpen?.meta}`,
)
await shot('app-03b-history')
await clickSelector('#history-close')
await sleep(250)
ok(!(await evaluate(`document.getElementById('history-dialog').open`)), 'history dialog closes')
await clickSelector('#brand-btn')
await waitFor(`document.querySelector('#history-list .history-item.is-current .history-open')`, 8000)
await clickSelector('#history-list .history-item.is-current .history-open')
await sleep(400)
ok(
  !(await evaluate(`document.getElementById('history-dialog').open`)) && !(await evaluate(`document.getElementById('view-doc').hidden`)),
  'reopening the current article from history keeps the page',
)

/* ---------- 4. word card: offline dictionary first ---------- */

const pickWord = (lineIndex, min = 6) =>
  evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[${lineIndex}]
    const node = [...p.childNodes].find((n) => n.nodeType === 3 && /[A-Za-z]{${min},}/.test(n.textContent))
    const m = new RegExp('[A-Za-z]{${min},}').exec(node.textContent)
    const r = document.createRange()
    r.setStart(node, m.index)
    r.setEnd(node, m.index + m[0].length)
    const b = r.getBoundingClientRect()
    return { word: m[0], x: b.left + b.width / 2, y: b.top + b.height / 2 }
  })()`)
// find a line whose first long word is in the offline dictionary (the fixture translation is model output, so probe)
let w1 = null
for (let li = 0; li < docInfo.lines && !w1; li++) {
  const cand = await pickWord(li)
  const hit = await api('POST', '/api/word', { word: cand.word, dictOnly: true })
  if (hit.j.source === 'dict') w1 = { ...cand, line: li }
}
ok(!!w1, 'found a dictionary word on the page', w1 ? `${w1.word} (line ${w1.line})` : '')
await evaluate(`window.scrollTo(0, 0)`)
await sleep(200)
if (w1) {
  const box = await evaluate(`(() => { const p = document.querySelectorAll('#lines .line .line-en')[${w1.line}]; const r = p.getBoundingClientRect(); return r.top })()`)
  if (box < 0 || box > 700) await evaluate(`document.querySelectorAll('#lines .line')[${w1.line}].scrollIntoView({ block: 'center', behavior: 'instant' })`)
  await sleep(250)
  const pos = await pickWord(w1.line)
  await clickAt(pos.x, pos.y)
  const card = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.matches(':popover-open')) return null
    const m = document.getElementById('wp-meaning').innerText.trim()
    if (!m || m.includes('查询中')) return null
    return {
      word: document.getElementById('wp-word').innerText,
      meaning: m,
      source: document.getElementById('wp-source').hidden ? '' : document.getElementById('wp-source').innerText,
      phonetic: document.getElementById('wp-phonetic').hidden ? '' : document.getElementById('wp-phonetic').innerText,
      phrases: document.querySelectorAll('#wp-phrase-list .wp-phrase').length,
      examples: document.querySelectorAll('#wp-example-list .ex-item').length,
      roots: document.getElementById('wp-roots').hidden ? 0 : document.querySelectorAll('#wp-root-list li').length,
      addLabel: document.getElementById('wp-add').innerText,
    }
  })()`, 15000)
  console.log('  word card:', JSON.stringify(card))
  ok(card && card.word.toLowerCase() === pos.word.toLowerCase(), 'word card opens on tap', pos.word)
  ok(card && card.source.startsWith('离线词典') && /[\u4e00-\u9fff]/.test(card.meaning), 'meaning comes from the offline dictionary', `${card?.source} · ${card?.meaning?.split('\n')[0]}`)
  ok(card && card.examples >= 1 && card.examples <= 3, 'dictionary example sentences shown on the card', `${card?.examples} sentences`)
  await shot('app-04-word-card')

  // roots breakdown (when the word is in the cigen library)
  const lk = (await api('GET', '/api/roots/lookup?word=' + encodeURIComponent(pos.word))).j
  ok((card?.roots > 0) === Boolean(lk.entry), 'root breakdown shown exactly for words in the cigen library', `${pos.word} → ${lk.base || 'not in library'}`)

  // vocabulary book + favourite example
  await clickSelector('#wp-add')
  const vocab = await waitFor(`(async () => { const j = await (await fetch('/api/vocab')).json(); return j.count === 1 ? j : null })()`, 8000)
  ok(vocab && vocab.words[0].word.toLowerCase() === pos.word.toLowerCase() && vocab.words[0].examples.length >= 1, 'add to vocabulary book (stored via the local API)', vocab?.words?.[0]?.word)
  const favBtn = await waitFor(`(() => { const b = document.querySelector('#wp-example-list [data-ex-fav]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`, 8000)
  if (favBtn) await clickAt(favBtn.x, favBtn.y)
  const favs = await waitFor(`(async () => { const j = await (await fetch('/api/favorites')).json(); return j.count === 1 ? j : null })()`, 8000)
  ok(favs && favs.items[0].word.toLowerCase() === pos.word.toLowerCase(), 'favourite an example sentence (stored via the local API)', favs?.items?.[0]?.en?.slice(0, 40))
  await shot('app-05-word-card-saved')
  await pressEscape()
  await sleep(250)
  ok(!(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)), 'Escape closes the word card')

  // reopen: the × stays fixed while the card body scrolls; a click on blank page closes the card
  await clickAt(pos.x, pos.y)
  await waitFor(`(() => { const p = document.getElementById('word-pop'); return p.matches(':popover-open') && !document.getElementById('wp-meaning').innerText.includes('查询中') })()`, 10000)
  const cardHead = await evaluate(`(() => {
    const p = document.getElementById('word-pop')
    const body = document.getElementById('wp-body')
    const head = p.querySelector('.wp-head')
    const close = document.getElementById('wp-close')
    const top0 = head.getBoundingClientRect().top
    const spacer = document.createElement('div')
    spacer.style.height = '1200px'
    body.append(spacer)
    body.scrollTop = 300
    const scrolled = body.scrollTop
    const top1 = head.getBoundingClientRect().top
    const pr = p.getBoundingClientRect()
    const cr = close.getBoundingClientRect()
    const out = {
      headOutsideBody: !body.contains(head) && !body.contains(close),
      bodyOverflow: getComputedStyle(body).overflowY,
      scrolled,
      moved: Math.round(top1 - top0),
      closeVisible: cr.top >= pr.top - 0.5 && cr.bottom <= pr.bottom + 0.5 && cr.right <= pr.right + 0.5,
    }
    spacer.remove()
    body.scrollTop = 0
    return out
  })()`)
  console.log('  word card head:', JSON.stringify(cardHead))
  ok(
    cardHead.headOutsideBody && cardHead.bodyOverflow === 'auto' && cardHead.scrolled > 100 && Math.abs(cardHead.moved) < 1 && cardHead.closeVisible,
    'word card: the head with × stays fixed while only the body scrolls',
    `moved ${cardHead.moved}px · body scrolled ${cardHead.scrolled}px`,
  )
  const vw = await evaluate(`document.documentElement.clientWidth`)
  await clickAt(vw - 12, 300)
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)), 'clicking a blank area of the page closes the word card')

  // iOS 16 (WebKit 16.6) has no Popover API: the card must open through the .is-open fallback.
  await evaluate(`(() => { window.__showPopover = HTMLElement.prototype.showPopover; delete HTMLElement.prototype.showPopover })()`)
  const pos2 = await pickWord(w1.line)
  await clickAt(pos2.x, pos2.y)
  const fCard = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.classList.contains('is-open')) return null
    const cs = getComputedStyle(p)
    const r = p.getBoundingClientRect()
    const m = document.getElementById('wp-meaning').innerText.trim()
    if (cs.display !== 'flex' || r.width < 100 || r.height < 40 || !m || m.includes('查询中')) return null
    return { word: document.getElementById('wp-word').innerText, display: cs.display, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), vw: document.documentElement.clientWidth, vh: window.innerHeight }
  })()`, 15000)
  console.log('  no-popover word card:', JSON.stringify(fCard))
  ok(
    fCard && fCard.word.toLowerCase() === pos2.word.toLowerCase() && fCard.left >= 0 && fCard.right <= fCard.vw + 0.5 && fCard.top >= 0 && fCard.bottom <= fCard.vh + 0.5,
    'word card opens without the Popover API (iOS 16 fallback): display flex, inside the viewport',
    `${fCard?.display} ${fCard?.left},${fCard?.top}–${fCard?.right},${fCard?.bottom}`,
  )
  // (the card is position: fixed and repositioned on scroll, so click the × directly instead of scrolling to it)
  await evaluate(`document.getElementById('wp-close').click()`)
  await sleep(250)
  const fClosed = await evaluate(`(() => { const p = document.getElementById('word-pop'); return { cls: p.classList.contains('is-open'), display: getComputedStyle(p).display } })()`)
  ok(!fClosed.cls && fClosed.display === 'none', 'the fallback word card closes with ×', JSON.stringify(fClosed))
  await evaluate(`(() => { if (window.__showPopover) HTMLElement.prototype.showPopover = window.__showPopover; delete window.__showPopover })()`)
}

/* ---------- 5. vocabulary dialog ---------- */

await clickSelector('#vocab-btn')
const vocabDialog = await waitFor(`document.getElementById('vocab-dialog')?.open`, 5000)
ok(!!vocabDialog, 'vocabulary dialog opens')
ok((await evaluate(`document.querySelectorAll('#vocab-list .vocab-item, #vocab-list > li').length`)) >= 1, 'vocabulary book lists the saved word')
await shot('app-06-vocab')
await clickSelector('#tab-favorites')
await sleep(300)
ok((await evaluate(`document.querySelectorAll('#favorites-list > li').length`)) >= 1, 'favourites tab lists the saved example')
await pressEscape()
await sleep(300)

/* ---------- 6. root & affix classification ---------- */

await clickSelector('#classify-btn')
const clsOpen = await waitFor(`document.getElementById('classify-dialog')?.open`, 5000)
ok(!!clsOpen, 'classification dialog opens')
const cls = await waitFor(`(() => {
  const groups = document.querySelectorAll('#cl-groups-wrap .cl-group').length
  const empty = document.querySelector('#cl-groups-wrap .cl-empty') ? 1 : 0
  return groups || empty ? { groups, empty } : null
})()`, 20000)
console.log('  classify:', JSON.stringify(cls))
ok(cls && cls.groups > 0, 'article words grouped by root / prefix / suffix', `${cls?.groups} groups`)
await shot('app-07-classify')
await clickSelector('#classify-close')
await sleep(300)

/* ---------- 7. TTS: heart (v3) + Phonon voice, playback + stop ---------- */

const ttsHeart = await evaluate(`(async () => {
  const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Hello there. This is the app reading English aloud.', voice: 'heart' }) })
  const b = await r.arrayBuffer()
  return { status: r.status, type: r.headers.get('content-type'), voice: r.headers.get('x-voice'), rate: r.headers.get('x-sample-rate'), seconds: Number(r.headers.get('x-audio-seconds')), bytes: b.byteLength }
})()`)
console.log('  tts heart:', JSON.stringify(ttsHeart))
ok(ttsHeart.status === 200 && ttsHeart.type === 'audio/wav' && ttsHeart.bytes > 44 + 24000 && ttsHeart.seconds > 1 && ttsHeart.rate === '24000', 'TTS heart: 24 kHz WAV with more than a second of audio', `${ttsHeart.bytes} bytes · ${ttsHeart.seconds}s · ${ttsHeart.voice}`)
const ttsWren = await evaluate(`(async () => {
  const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'No server is reading this to you.', voice: 'wren' }) })
  const b = await r.arrayBuffer()
  return { status: r.status, type: r.headers.get('content-type'), voice: r.headers.get('x-voice'), seconds: Number(r.headers.get('x-audio-seconds')), bytes: b.byteLength }
})()`)
console.log('  tts wren:', JSON.stringify(ttsWren))
ok(ttsWren.status === 200 && ttsWren.type === 'audio/wav' && ttsWren.bytes > 44 + 24000 && ttsWren.seconds > 1, 'TTS Phonon voice (wren): WAV from the pv engine', `${ttsWren.bytes} bytes · ${ttsWren.seconds}s · ${ttsWren.voice}`)
const ttsErr = await api('POST', '/api/tts', { text: '', voice: 'heart' })
ok(ttsErr.status === 400, 'TTS: empty text -> 400')
// a line with no speakable content (e.g. a name left in Chinese) yields a short silence instead of an error,
// so "一键阅读" skips over it like the desktop engine does
const ttsSilent = await evaluate(`(async () => {
  const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '拾页', voice: 'heart' }) })
  const b = await r.arrayBuffer()
  return { status: r.status, type: r.headers.get('content-type'), seconds: Number(r.headers.get('x-audio-seconds')), bytes: b.byteLength }
})()`)
ok(ttsSilent.status === 200 && ttsSilent.type === 'audio/wav' && ttsSilent.bytes === 44 + 240 * 2 && ttsSilent.seconds < 0.05, 'TTS: unspeakable text -> 200 with a 10 ms silence', `${ttsSilent.bytes} bytes · ${ttsSilent.seconds}s`)
const ttsErr2 = await api('POST', '/api/tts', { text: 'Hello', voice: 'nobody' })
ok(ttsErr2.status === 400 && /未知音色/.test(ttsErr2.j.error || ''), 'TTS: unknown voice -> 400 with the list', ttsErr2.j.error)

await evaluate(`window.scrollTo(0, 0)`)
await sleep(300)
await clickSelector('#play-btn')
s = await waitStatus((t) => t.startsWith('正在朗读'), 30000)
ok(s.startsWith('正在朗读'), 'playback started (heart)', s)
await sleep(1600)
const playing = await evaluate(`(() => ({
  status: document.getElementById('reader-status').innerText,
  active: [...document.querySelectorAll('#lines .line')].findIndex((li) => li.classList.contains('is-active')),
  label: document.querySelector('#play-btn .play-label').innerText,
}))()`)
console.log('  playback:', JSON.stringify(playing))
ok(playing.active >= 0, 'active line highlighted while reading', String(playing.active))
ok(playing.label === '停止阅读', 'button switched to stop')
await shot('app-08-playing')
await clickSelector('#play-btn')
await sleep(400)
s = await status()
ok(s.includes('已停止朗读'), 'playback stopped', s)

const vOpen = await evaluate(`(async () => {
  document.getElementById('voice-btn').click()
  await new Promise((r) => setTimeout(r, 200))
  const menu = document.getElementById('voice-menu')
  const m = menu.getBoundingClientRect()
  return { open: menu.matches(':popover-open'), options: menu.querySelectorAll('[role="option"]').length, selected: menu.querySelector('[role="option"][aria-selected="true"]')?.dataset.voice || '', inView: m.left >= 0 && m.top >= 0 && m.right <= document.documentElement.clientWidth && m.bottom <= window.innerHeight }
})()`)
ok(vOpen.open && vOpen.options === 10 && vOpen.selected === 'heart' && vOpen.inView, 'voice picker: themed menu opens in view with Heart checked', JSON.stringify(vOpen))
await evaluate(`document.getElementById('voice-opt-edwin').click()`)
await sleep(250)
await clickSelector('#play-btn')
s = await waitStatus((t) => t.startsWith('正在朗读'), 40000)
ok(s.startsWith('正在朗读') && s.includes('Edwin'), 'second voice (edwin, Phonon) plays', s)
await sleep(1500)
ok(await evaluate(`[...document.querySelectorAll('#lines .line')].some((li) => li.classList.contains('is-active'))`), 'edwin active line highlighted')
await clickSelector('#play-btn')
await sleep(300)
ok((await status()).includes('已停止朗读'), 'edwin playback stopped')

/* ---------- 7b. reading history: clearing asks for a second click ---------- */

await clickSelector('#brand-btn')
await waitFor(`document.getElementById('history-dialog').open && document.querySelectorAll('#history-list .history-item').length === 1`, 8000)
await clickSelector('#history-clear')
await sleep(150)
const hConfirm = await evaluate(`({ text: document.getElementById('history-clear').innerText, items: document.querySelectorAll('#history-list .history-item').length })`)
ok(hConfirm.text.includes('再点一次') && hConfirm.items === 1, 'clearing history asks for a second click', hConfirm.text)
await clickSelector('#history-clear')
const hEmpty = await waitFor(`(() => {
  const e = document.getElementById('history-empty')
  if (e.hidden || document.querySelectorAll('#history-list .history-item').length) return null
  return { text: e.innerText, disabled: document.getElementById('history-clear').disabled, count: document.getElementById('history-count').innerText }
})()`, 8000)
ok(hEmpty && hEmpty.disabled && hEmpty.count === '' && /还没有阅读记录/.test(hEmpty.text), 'history cleared: empty state shown and clear disabled', JSON.stringify(hEmpty))
const hApi = await api('GET', '/api/history')
ok(hApi.status === 200 && hApi.j.items.length === 0, 'history: the local API list is empty after clearing')
await clickSelector('#history-close')
await sleep(250)
ok(!(await evaluate(`document.getElementById('history-dialog').open`)), 'history dialog closed after clearing')

/* ---------- 7c. subscriptions (RSS / Atom) ---------- */

await clickSelector('#subs-btn')
await waitFor(`document.getElementById('subs-dialog')?.open`, 5000)
const subsEmpty = await waitFor(`(() => {
  const e = document.getElementById('subs-empty')
  return /还没有订阅/.test(e.innerText) ? { text: e.innerText, hidden: e.hidden } : null
})()`, 5000)
ok(subsEmpty && !subsEmpty.hidden && /还没有订阅/.test(subsEmpty.text), 'subscriptions dialog opens with the empty state', subsEmpty.text)
await evaluate(`(() => { const i = document.getElementById('subs-url'); i.value = ${JSON.stringify(FIXTURE_URL + 'blog/')}; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
await clickSelector('#subs-add')
const subAdded = await waitFor(`(() => {
  const feeds = document.querySelectorAll('#subs-list .subs-feed')
  if (feeds.length !== 1) return null
  return {
    title: feeds[0].querySelector('.subs-feed-title')?.innerText || '',
    items: [...feeds[0].querySelectorAll('.subs-open .subs-item-title')].map((x) => x.innerText),
    status: document.getElementById('subs-status').innerText,
    badge: document.getElementById('subs-count').innerText,
    badgeHidden: document.getElementById('subs-count').hidden,
  }
})()`, 10000)
ok(
  subAdded && subAdded.title === '本地测试订阅' && subAdded.items.join('|') === '第一篇订阅文章|第二篇订阅文章' && /已订阅/.test(subAdded.status) &&
    subAdded.badge === '2' && !subAdded.badgeHidden,
  'subscriptions: a site URL finds its feed, lists the items, unread badge set',
  JSON.stringify(subAdded),
)
await shot('app-07c-subscriptions')
await clickSelector('#subs-list .subs-open')
const subRead = await waitFor(`(() => {
  const d = document.getElementById('subs-dialog')
  const doc = document.getElementById('view-doc')
  const title = document.getElementById('doc-title')?.innerText || ''
  return !d.open && !doc.hidden && /本地测试文章/.test(title) ? { title, navBtnHidden: document.getElementById('doc-nav-btn').hidden } : null
})()`, 15000)
ok(subRead && subRead.navBtnHidden === true, 'subscriptions: clicking an item closes the dialog and opens the article (no contents button for a normal page)', JSON.stringify(subRead))
await waitStatus((t) => /已缓存|翻译完成/.test(t), 30000)
const subState = await api('GET', '/api/subscriptions')
const sf = subState.j.feeds?.[0]
ok(
  subState.status === 200 && sf?.unread === 1 && sf.items[0].read === true && sf.items[1].read === false,
  'subscriptions: the opened item is marked read',
  JSON.stringify({ unread: sf?.unread, read: sf?.items?.map((x) => x.read) }),
)
await sleep(200)
const badge1 = await evaluate(`({ text: document.getElementById('subs-count').innerText, hidden: document.getElementById('subs-count').hidden })`)
ok(badge1.text === '1' && !badge1.hidden, 'subscriptions: the unread badge follows', JSON.stringify(badge1))
await clickSelector('#subs-btn')
await waitFor(`document.getElementById('subs-dialog')?.open && document.querySelectorAll('#subs-list .subs-feed').length === 1`, 5000)
await clickSelector('#subs-refresh')
const subRef = await waitFor(`document.getElementById('subs-status').innerText === '已是最新' && !document.getElementById('subs-refresh').disabled ? true : null`, 8000)
ok(!!subRef, 'subscriptions: refresh all reports up to date')
await clickSelector('#subs-list .subs-remove')
const subGone = await waitFor(`(() => {
  const n = document.querySelectorAll('#subs-list .subs-feed').length
  const e = document.getElementById('subs-empty')
  return n === 0 && !e.hidden && /还没有订阅/.test(e.innerText) ? true : null
})()`, 8000)
ok(!!subGone && (await api('GET', '/api/subscriptions')).j.feeds.length === 0, 'subscriptions: removing the feed empties the list')
await clickSelector('#subs-close')
await sleep(200)

/* ---------- 7d. docsify site: table of contents ---------- */

await evaluate(`(() => { const i = document.getElementById('url'); i.value = ${JSON.stringify(FIXTURE_URL + 'docs/#/guide')}; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('url-form').requestSubmit() })()`)
const dxDoc = await waitFor(`(() => {
  const t = document.getElementById('doc-title')?.innerText || ''
  const btn = document.getElementById('doc-nav-btn')
  return t === 'Guide' && btn && !btn.hidden ? { title: t, count: document.getElementById('doc-nav-count').innerText, src: document.getElementById('doc-source').innerText } : null
})()`, 20000)
ok(dxDoc && dxDoc.count === '3' && /127\.0\.0\.1/.test(dxDoc.src), 'docsify: the read page shows the contents button with the chapter count', JSON.stringify(dxDoc))
await waitStatus((t) => /原文为英文|翻译完成/.test(t), 20000)
await clickSelector('#doc-nav-btn')
const navOpen = await waitFor(`(() => {
  const d = document.getElementById('nav-dialog')
  if (!d.open) return null
  return {
    items: [...d.querySelectorAll('.nav-open')].map((b) => b.innerText),
    current: d.querySelector('.nav-open.is-current')?.innerText || '',
    sub: document.getElementById('nav-sub').innerText,
  }
})()`, 5000)
ok(
  navOpen && navOpen.items.join('|') === '首页|Guide|Second' && navOpen.current === 'Guide' && /3 章/.test(navOpen.sub),
  'docsify: the dialog lists every chapter and highlights the current one',
  JSON.stringify(navOpen),
)
await shot('app-07d-docsify-nav')
await clickSelector('#nav-list .nav-item:nth-child(3) .nav-open')
const dxSecond = await waitFor(`(() => {
  const t = document.getElementById('doc-title')?.innerText || ''
  const d = document.getElementById('nav-dialog')
  return t === 'Second' && !d.open ? { title: t, count: document.getElementById('doc-nav-count').innerText } : null
})()`, 20000)
ok(dxSecond && dxSecond.count === '3', 'docsify: picking another chapter opens it through the normal read flow', JSON.stringify(dxSecond))
await waitStatus((t) => /原文为英文|翻译完成/.test(t), 20000)
const dxHist = await api('GET', '/api/history')
ok(
  dxHist.j.items?.[0]?.url === FIXTURE_URL + 'docs/#/guide2' && dxHist.j.items?.[0]?.title === 'Second' && dxHist.j.items.some((x) => x.url === FIXTURE_URL + 'docs/#/guide'),
  'docsify: chapters opened from the contents go into reading history',
  JSON.stringify(dxHist.j.items?.map((x) => x.title)),
)

/* ---------- 7e. phone layout: icon-only top bar, tall bottom sheets ---------- */

await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await sleep(500)
const mTop = await evaluate(`(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) } }
  const text = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && !n.classList.contains('vocab-count'))).map((n) => n.textContent.trim()).join('')
  const subs = document.getElementById('subs-btn')
  const books = document.getElementById('books-btn')
  const vocab = document.getElementById('vocab-btn')
  const buttons = ['settings-btn', 'subs-btn', 'books-btn', 'vocab-btn', 'theme-toggle'].map((id) => ({ id, ...rect(document.getElementById(id)) }))
  return {
    subsText: text(subs), booksText: text(books), vocabText: text(vocab),
    booksIcons: books.querySelectorAll('svg').length, vocabIcons: vocab.querySelectorAll('svg').length,
    subsLabel: subs.getAttribute('aria-label'), booksLabel: books.getAttribute('aria-label'), vocabLabel: vocab.getAttribute('aria-label'),
    buttons, sameRow: new Set(buttons.map((b) => b.top)).size === 1,
    brand: rect(document.getElementById('brand-btn')),
    actionsRight: Math.round(document.querySelector('.topbar-actions').getBoundingClientRect().right),
    vw: document.documentElement.clientWidth,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }
})()`)
console.log('  phone top bar:', JSON.stringify(mTop))
ok(
  mTop.subsText === '' && mTop.booksText === '' && mTop.vocabText === '' && mTop.booksIcons === 1 && mTop.vocabIcons === 1 &&
    mTop.subsLabel && mTop.booksLabel && mTop.vocabLabel && mTop.sameRow &&
    mTop.buttons.every((b) => b.width >= 38 && b.height >= 38 && b.left >= 0 && b.right <= mTop.vw) &&
    mTop.actionsRight <= mTop.vw && mTop.brand.right < mTop.buttons[0].left && !mTop.overflow,
  'phone: the top bar is icon-only for subscriptions, e-books and vocabulary, one row, nothing clipped',
  `${mTop.buttons.map((b) => b.width + 'x' + b.height).join(' ')} · brand ${mTop.brand.width}px`,
)
await shot('app-09-phone-topbar')

await clickSelector('#settings-btn')
await waitFor(`document.getElementById('settings-dialog')?.open`, 5000)
await sleep(300)
const mSet = await evaluate(`(() => {
  const d = document.getElementById('settings-dialog')
  const r = d.getBoundingClientRect()
  const body = document.getElementById('settings-panel-model')
  return { height: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, bodyHeight: Math.round(body.getBoundingClientRect().height), scrollable: body.scrollHeight > body.clientHeight }
})()`)
console.log('  phone settings sheet:', JSON.stringify(mSet))
ok(mSet.height >= mSet.vh * 0.75 && mSet.top >= 0 && mSet.bottom <= mSet.vh + 0.5 && mSet.bodyHeight >= 200, 'phone: the settings bottom sheet is tall enough to work in (not collapsed)', `${mSet.height}px tall · body ${mSet.bodyHeight}px · scrollable ${mSet.scrollable}`)
const legendInfo = `[...document.querySelectorAll('#settings-dialog fieldset')].filter((fs) => !fs.closest('[hidden]')).map((fs) => {
  const lg = fs.querySelector('legend')
  const r = lg.getBoundingClientRect()
  return { text: lg.innerText.trim(), width: Math.round(r.width), height: Math.round(r.height), fsDisplay: getComputedStyle(fs).display }
})`
const lgModel = await evaluate(`(() => (${legendInfo}))()`)
await clickSelector('#settings-tab-level')
await sleep(300)
const lgLevel = await evaluate(`(() => (${legendInfo}))()`)
await clickSelector('#settings-tab-model')
await sleep(250)
const lgAll = [...lgModel, ...lgLevel]
console.log('  phone settings legends:', JSON.stringify(lgAll))
ok(
  lgAll.length >= 3 && lgAll.some((l) => l.text === '模型来源') && lgAll.some((l) => l.text === '单词学习水平') &&
    lgAll.every((l) => l.fsDisplay === 'block' && l.height <= 32 && l.width >= 40),
  'phone: settings fieldset legends stay on one line (no grid fieldset)',
  lgAll.map((l) => `${l.text} ${l.width}×${l.height}`).join(' · '),
)
await shot('app-09-settings-mobile')
await clickSelector('#settings-close')
await sleep(250)

await clickSelector('#brand-btn')
await waitFor(`document.getElementById('history-dialog')?.open && document.querySelectorAll('#history-list .history-item').length > 0`, 5000)
await sleep(300)
const mHist = await evaluate(`(() => {
  const d = document.getElementById('history-dialog')
  const r = d.getBoundingClientRect()
  const body = document.getElementById('history-panel')
  return { height: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, items: document.querySelectorAll('#history-list .history-item').length, bodyHeight: Math.round(body.getBoundingClientRect().height) }
})()`)
console.log('  phone history sheet:', JSON.stringify(mHist))
ok(mHist.height >= mHist.vh * 0.6 && mHist.top >= 0 && mHist.bottom <= mHist.vh + 0.5 && mHist.items > 0 && mHist.bodyHeight >= 120, 'phone: the reading-history bottom sheet is tall enough to work in (not collapsed)', `${mHist.height}px tall · ${mHist.items} item(s) · body ${mHist.bodyHeight}px`)
await shot('app-10-history-mobile')
await clickSelector('#history-close')
await sleep(200)

/* ---------- 7f. e-books: IndexedDB shelf, foliate-js reader, word lookup (bundled vendor/foliate-js) ---------- */

await evaluate(`new Promise((r) => { const q = indexedDB.deleteDatabase('shiye-books'); q.onsuccess = q.onerror = q.onblocked = () => r(true) })`)
await clickSelector('#books-btn')
const appShelf = await waitFor(`(() => {
  const d = document.getElementById('books-dialog')
  if (!d.open) return null
  const e = document.getElementById('books-empty')
  if (e.hidden || e.innerText === '正在读取书架…') return null
  const r = d.getBoundingClientRect()
  const panel = document.getElementById('books-panel').getBoundingClientRect()
  return {
    empty: e.innerText, items: document.querySelectorAll('#books-list .book-item').length,
    left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), height: Math.round(r.height),
    panelHeight: Math.round(panel.height), vw: document.documentElement.clientWidth, vh: window.innerHeight,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }
})()`, 8000)
console.log('  app books shelf:', JSON.stringify(appShelf))
ok(
  appShelf && appShelf.items === 0 && /还没有电子书/.test(appShelf.empty) && appShelf.left >= 0 && appShelf.right <= 390.5 &&
    appShelf.bottom <= appShelf.vh + 0.5 && appShelf.height >= appShelf.vh * 0.75 && appShelf.panelHeight >= 150 && !appShelf.overflow,
  'app: the e-book shelf opens as a tall bottom sheet with an empty state',
  JSON.stringify(appShelf),
)
await shot('app-11-books-shelf')

await evaluate(`(() => {
  const bin = atob(${JSON.stringify(BOOK_EPUB_B64)})
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const dt = new DataTransfer()
  dt.items.add(new File([bytes], 'little-garden.epub', { type: 'application/epub+zip' }))
  const input = document.getElementById('books-file')
  input.files = dt.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
})()`)
const appListed = await waitFor(`(() => {
  const item = document.querySelector('#books-list .book-item')
  if (!item) return null
  return {
    title: item.querySelector('.history-item-title').innerText,
    meta: item.querySelector('.history-item-meta').innerText,
    status: document.getElementById('books-status').innerText,
  }
})()`, 15000)
console.log('  app book imported:', JSON.stringify(appListed))
ok(
  appListed && appListed.title === 'The Little Garden' && /Ada Writer/.test(appListed.meta) && /EPUB/.test(appListed.meta) && /已导入 1 本电子书/.test(appListed.status),
  'app: importing an EPUB stores it in IndexedDB with its metadata',
  JSON.stringify(appListed),
)

await clickSelector('#books-list .book-item .history-open')
const appBook = await waitFor(`(() => {
  if (document.getElementById('view-book').hidden) return null
  const v = document.querySelector('#book-stage foliate-view')
  if (!v || !v.book || !document.getElementById('book-loading').hidden) return null
  const c = v.renderer?.getContents?.()[0]
  const text = c?.doc?.body?.innerText || ''
  if (text.length < 200) return null
  const stage = document.getElementById('book-stage').getBoundingClientRect()
  const prev = document.getElementById('book-prev').getBoundingClientRect()
  const next = document.getElementById('book-next').getBoundingClientRect()
  const slider = document.getElementById('book-progress').getBoundingClientRect()
  return {
    title: document.getElementById('book-title').innerText,
    meta: document.getElementById('book-meta').innerText,
    toc: !document.getElementById('book-toc-btn').hidden,
    tocCount: document.getElementById('book-toc-count').innerText,
    dialogClosed: !document.getElementById('books-dialog').open,
    query: location.search,
    len: text.length,
    script: Boolean(window.__bookScriptRan),
    scriptTags: c.doc.querySelectorAll('script').length,
    onclick: c.doc.querySelector('p')?.hasAttribute('onclick') || false,
    stage: { left: Math.round(stage.left), right: Math.round(stage.right), height: Math.round(stage.height) },
    prevLeft: Math.round(prev.left), nextRight: Math.round(next.right), sliderWidth: Math.round(slider.width),
    vw: document.documentElement.clientWidth,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }
})()`, 20000)
console.log('  app book opened:', JSON.stringify(appBook))
ok(
  appBook && appBook.title === 'The Little Garden' && /Ada Writer/.test(appBook.meta) && appBook.toc && appBook.tocCount === '2' &&
    appBook.dialogClosed && /^\?book=/.test(appBook.query),
  'app: the bundled foliate-js renders the EPUB with title, table of contents and ?book= in the URL',
  JSON.stringify({ title: appBook?.title, toc: appBook?.tocCount, query: appBook?.query }),
)
ok(
  appBook && !appBook.script && appBook.scriptTags === 0 && !appBook.onclick,
  'app: scripts and inline event handlers are stripped from book markup',
  JSON.stringify({ script: appBook?.script, tags: appBook?.scriptTags, onclick: appBook?.onclick }),
)
ok(
  appBook && !appBook.overflow && appBook.stage.left >= 0 && appBook.stage.right <= appBook.vw + 0.5 && appBook.stage.height >= 280 &&
    appBook.prevLeft >= 0 && appBook.nextRight <= appBook.vw + 0.5 && appBook.sliderWidth >= 60,
  'app: the e-book reader fits the phone (stage, page buttons and progress slider inside the viewport)',
  JSON.stringify({ stage: appBook?.stage, prevLeft: appBook?.prevLeft, nextRight: appBook?.nextRight, slider: appBook?.sliderWidth }),
)
await shot('app-12-book-phone')

const appBookWord = await evaluate(`(() => {
  const v = document.querySelector('#book-stage foliate-view')
  const doc = v.renderer.getContents()[0].doc
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  let node
  while ((node = walker.nextNode())) {
    const m = /\\brecent\\b/i.exec(node.textContent)
    if (!m) continue
    const r = doc.createRange()
    r.setStart(node, m.index)
    r.setEnd(node, m.index + m[0].length)
    const rr = r.getBoundingClientRect()
    const fr = doc.defaultView.frameElement.getBoundingClientRect()
    const x = rr.left + rr.width / 2 + fr.left
    const y = rr.top + rr.height / 2 + fr.top
    if (y < 80 || y > innerHeight - 80) continue
    return { x, y }
  }
  return null
})()`)
ok(!!appBookWord, 'app: found a dictionary word inside the rendered book page', JSON.stringify(appBookWord))
if (appBookWord) {
  await clickAt(appBookWord.x, appBookWord.y)
  const appCard = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!(p.matches(':popover-open') || p.classList.contains('is-open'))) return null
    const m = document.getElementById('wp-meaning').innerText.trim()
    const source = document.getElementById('wp-source').innerText.trim()
    if (!m || m.includes('查询中') || !source) return null
    const r = p.getBoundingClientRect()
    return {
      word: document.getElementById('wp-word').innerText, source,
      left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom),
      vw: document.documentElement.clientWidth, vh: window.innerHeight,
    }
  })()`, 15000)
  console.log('  app book word card:', JSON.stringify(appCard))
  ok(
    appCard && appCard.word.toLowerCase() === 'recent' && /离线词典/.test(appCard.source) &&
      appCard.left >= 0 && appCard.right <= appCard.vw + 0.5 && appCard.top >= 0 && appCard.bottom <= appCard.vh + 0.5 &&
      appCard.left <= appBookWord.x && appBookWord.x <= appCard.right,
    'app: tapping a word in the book opens the word card (offline dictionary) next to the word inside the viewport',
    JSON.stringify(appCard),
  )
  await evaluate(`document.getElementById('wp-close').click()`)
  await sleep(200)
}

// contents, page turn, progress and back to the shelf
await clickSelector('#book-toc-btn')
const appToc = await waitFor(`(() => {
  const d = document.getElementById('book-toc-dialog')
  if (!d.open) return null
  const items = [...d.querySelectorAll('#book-toc-list .nav-open')].map((b) => b.innerText)
  return items.length ? items : null
})()`, 5000)
ok(appToc && appToc.join('|') === 'Chapter One|Chapter Two', 'app: the contents dialog lists both chapters', JSON.stringify(appToc))
await clickSelector('#book-toc-list .nav-item:nth-child(2) .nav-open')
const appCh2 = await waitFor(`(() => {
  const v = document.querySelector('#book-stage foliate-view')
  const t = v.renderer.getContents()[0]?.doc?.body?.innerText || ''
  return !document.getElementById('book-toc-dialog').open && t.includes('Second chapter begins') ? t.slice(0, 50) : null
})()`, 10000)
ok(!!appCh2, 'app: picking a chapter in the contents jumps to it', String(appCh2))
const appBefore = await evaluate(`Number(document.getElementById('book-progress').value)`)
await clickSelector('#book-next')
const appNext = await waitFor(`(() => { const v = Number(document.getElementById('book-progress').value); return v > ${appBefore} ? v : null })()`, 5000)
ok(!!appNext, 'app: the next-page button turns the page and updates progress', `${appBefore} → ${appNext}`)
await clickSelector('#book-back')
const appShelfBack = await waitFor(`(() => {
  const d = document.getElementById('books-dialog')
  if (!d.open || !document.getElementById('view-book').hidden) return null
  const item = document.querySelector('#books-list .book-item')
  if (!item) return null
  return { meta: item.querySelector('.history-item-meta').innerText, query: location.search, hero: !document.getElementById('view-hero').hidden }
})()`, 8000)
console.log('  app shelf after back:', JSON.stringify(appShelfBack))
ok(appShelfBack && appShelfBack.hero && appShelfBack.query === '' && /已读/.test(appShelfBack.meta), 'app: back saves progress, returns to the shelf and clears ?book=', JSON.stringify(appShelfBack))

await clickSelector('#books-list .book-item .history-open')
const appReopened = await waitFor(`(() => {
  if (document.getElementById('view-book').hidden) return null
  const v = document.querySelector('#book-stage foliate-view')
  if (!v || !v.book || !document.getElementById('book-loading').hidden) return null
  const c = v.renderer?.getContents?.()[0]
  if (!c) return null
  return { pct: Number(document.getElementById('book-progress').value), percent: document.getElementById('book-percent').innerText }
})()`, 15000)
ok(appReopened && appReopened.pct > 0.3, 'app: reopening restores the saved position from IndexedDB', JSON.stringify(appReopened))
await clickSelector('#book-back')
await waitFor(`document.getElementById('books-dialog')?.open && document.querySelectorAll('#books-list .book-item').length === 1`, 8000)
await clickSelector('#books-list .book-item .history-remove')
const appGone = await waitFor(`(() => {
  const e = document.getElementById('books-empty')
  return document.querySelectorAll('#books-list .book-item').length === 0 && !e.hidden && e.innerText !== '正在读取书架…' ? e.innerText : null
})()`, 8000)
ok(!!appGone && /还没有电子书/.test(appGone), 'app: deleting removes the book from the shelf', String(appGone))
await clickSelector('#books-close')
await sleep(250)

/* ---------- 8. errors ---------- */

const ignored = consoleErrors.filter((e) => !/favicon/.test(e))
ok(ignored.length === 0, 'no console errors or exceptions', ignored.slice(0, 3).join(' | '))

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} passed, ${fail} failed`)
ws.close()
chrome.kill()
staticServer.close()
fixture.close()
process.exit(fail ? 1 : 0)
