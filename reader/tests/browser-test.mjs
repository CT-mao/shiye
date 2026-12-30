// Browser end-to-end test for the 拾页 reader app in an isolated headless Chrome.
//   node reader/tests/browser-test.mjs [--base=http://127.0.0.1:8081]
// Runs against its own server instance on :9444 with a fresh data directory (default settings: local Ollama,
// level "off"), so it never depends on — or changes — a server that is already running on :8081.
// (The translated-article cache in reader/cache is shared, so the sample article is usually served warm.)
// Covers: hero, model settings dialog (Ollama / OpenAI-compatible, test connection, save, restore),
// sample load, line rendering, playback with highlight, stop, voice switch, back navigation,
// word card (offline dictionary first, then model fallback, root & affix breakdown), vocabulary classification dialog
// (article groups, library search/filter, flash cards, quiz, mastered/vocab/locate actions),
// dark mode, mobile layout, screenshots, console errors.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { BOOK_EPUB_B64 } from './epub-fixture.mjs'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9445
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (cond, label, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`)

// ---- own server instance: default settings, empty vocabulary book / favourites ----
const argBase = process.argv.find((a) => a.startsWith('--base='))
let BASE = argBase ? argBase.slice(7).replace(/\/$/, '') : ''
let serverProc = null
let DATA_DIR = ''
if (!BASE) {
  const TEST_PORT = Number(process.env.SHIYE_TEST_PORT || 9444)
  BASE = `http://127.0.0.1:${TEST_PORT}`
  DATA_DIR = await mkdtemp(join(tmpdir(), 'shiye-browser-'))
  serverProc = spawn(process.execPath, ['server.mjs', '--port', String(TEST_PORT)], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, SHIYE_DATA_DIR: DATA_DIR, SHIYE_CHAT_MODEL: '' },
    stdio: 'ignore',
  })
  let up = false
  for (let i = 0; i < 80 && !up; i++) {
    try {
      up = (await fetch(BASE + '/api/health')).ok
    } catch {}
    if (!up) await sleep(200)
  }
  if (!up) {
    console.log('test server did not start on', BASE)
    process.exit(1)
  }
}
const OWN_SERVER = Boolean(serverProc) // destructive checks (history clear) only run against our own instance
const PROFILE = 'C:\\Users\\TC16045\\AppData\\Local\\Temp\\opencode\\chrome-headless-shiye'
const SHOTS = fileURLToPath(new URL('../out/screens/', import.meta.url))
await mkdir(PROFILE, { recursive: true })
await mkdir(SHOTS, { recursive: true })

// Local fixture article so the "stop translation" / lazy translation flows never depend on the network.
// Every path serves the article (a fresh path = a fresh cache entry); the paragraphs are long enough
// that ten lines are well past one screen, so the next batch is only asked for when the reader scrolls.
const FIXTURE_PORT = 9455
const FIXTURE_URL = `http://127.0.0.1:${FIXTURE_PORT}/`
const FIXTURE_PARAS = [
  '这篇文章是本地生成的测试页面，用来验证阅读器在翻译过程中的各种状态。每一段都会单独成为一行，方便逐行对照和朗读，也方便截图检查排版效果。',
  '翻译是分批进行的：服务端每次只翻译十行，翻好一批就先把结果交给页面，剩下的行等读者往下滚动时再继续翻译。这样打开长文章不用等全文翻完，电脑上的模型也只在需要时才工作。',
  '第一段讲的是抓取：服务端先取回网页，再用 webxtract 抽掉导航、广告和评论区，只留下真正的正文内容。正文会被切成一行一行，太长的地方按句号、问号、感叹号切开。',
  '第二段讲的是分批：每一批最多十行，标题跟着第一批一起翻译；整批带着行号交给本地的 Hunyuan-MT 模型，模型按编号返回英文，程序再把编号去掉填回对应的行。',
  '如果模型漏了某一行，程序会把这一批拆成两半重试，仍然失败就退回逐行翻译。这样偶尔慢一点，也不会丢内容，更不会把上一行的英文错填到下一行去。',
  '第三段讲的是滚动：当已经翻好的内容快要读到尽头时，页面会自动请求下一批，读者几乎感觉不到停顿。页面底部的那一行提示告诉读者还剩多少行，点一下也能继续。',
  '第四段讲的是停止：翻译进行到一半时可以随时停下来，已经翻好的行会保留在缓存里，剩下的行保持占位。停下来之后提示仍然留在原处，点一下就能接着翻译。',
  '第五段讲的是缓存：同一篇文章、同一个模型再次打开时，会直接从磁盘读回结果，已经翻好的部分不会再翻一次，没翻完的部分从断掉的地方接着往下翻。',
  '缓存按模型、接口地址和学习难度区分；换模型或换学习难度会重新翻译，而切换回原来的设置又能用回旧的缓存，不会因为试了几个模型就白翻一遍。',
  '第六段讲的是朗读：点击一键阅读之后，浏览器逐行请求英文音频，播放时把当前行高亮出来，并自动滚动到视线范围内，读完一行再读下一行。',
  '朗读到还没翻译的行时会先等下一批译文，所以即使不滚动页面，一键阅读也能把整篇文章从头读到尾，不需要读者一边听一边手动往下滑。',
  '音频会在内存里缓存，同一行重复播放不会再向服务端要一次；离开文章或者切换音色时，这些临时地址会被释放，不会越积越多。',
  '第七段讲的是查词：点一下英文里的单词，就会弹出单词卡，先查随包附带的离线词典；词典里没有的生词，再交给对话模型生成释义和例句。',
  '第八段讲的是生词本和收藏例句：生词本、收藏例句和学习难度都保存在本地，重启浏览器或者重启服务之后仍然存在，不需要登录任何账号。',
  '第九段讲的是排版：英文使用衬线字体，中文使用无衬线字体，行号在左侧，朗读按钮在右侧，深浅两种主题都可以使用，选择会被记住。',
  '第十段讲的是移动端：窄屏上朗读栏会收成一行，按钮和音色选择并排显示，手指更容易点中，也不占屏幕空间，滚动时始终停在顶部。',
  '第十一段讲的是可访问性：状态变化会通过无障碍区域播报，所有按钮都是真正的按钮，可以用键盘聚焦，焦点环清晰可见，读屏软件也能操作。',
  '第十二段讲的是词根词缀：译文里的单词会按前缀、词根、后缀归类，配合词根词缀库做成卡片和测验，帮助在语境里记住单词的构成。',
  '第十三段讲的是历史记录：读过的文章会出现在左上角的历史列表里，最新的排在最前面，可以单独删除，也可以一次清空，清空历史不会删掉译文缓存。',
  '第十四段是收尾：这个测试页面到此结束，谢谢阅读。如果看到这里，说明滚动继续翻译已经把你带到了文章的最后一行。',
]

// Very short lines for the "playback keeps going past the first batch" check: TTS synthesises them in about a second.
const SHORT_PARAS = [
  '第一句很短。',
  '第二句也很短。',
  '第三句说的是翻译。',
  '第四句说的是滚动。',
  '第五句说的是朗读。',
  '第六句说的是停止。',
  '第七句说的是缓存。',
  '第八句说的是查词。',
  '第九句说的是生词本。',
  '第十句说的是收藏。',
  '第十一句说的是分类。',
  '第十二句是最后一句。',
]

// Lines with nothing English to read aloud: the ellipsis line is "trivial" (no letters), so it keeps its
// Chinese text as its English line and must be skipped while reading in order — no toast, no pause.
const GAP_PARAS = ['第一句很短。', '第二句也很短。', '……', '第三句说的是翻译。', '第四句说的是朗读。']

const fixture = createServer((req, res) => {
  const path = req.url || '/'
  const short = path.startsWith('/short')
  const lazy = path.startsWith('/lazy')
  const gap = path.startsWith('/gap')
  const title = short
    ? '本地测试文章：朗读时自动续翻'
    : lazy
      ? '本地测试文章：滚动时继续翻译'
      : gap
        ? '本地测试文章：跳过没有英文的行'
        : '本地测试文章：翻译过程中可以停止'
  const body = (short ? SHORT_PARAS : gap ? GAP_PARAS : FIXTURE_PARAS).map((p) => `<p>${p}</p>`).join('\n      ')
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8"><title>${title}</title></head>
  <body>
    <article>
      <h1>${title}</h1>
      <p>测试作者</p>
      ${body}
    </article>
  </body>
</html>`)
})
await new Promise((r) => fixture.listen(FIXTURE_PORT, '127.0.0.1', r))

// Tiny OpenAI-compatible mock used by the "测试连接" button in the model-settings dialog.
const MOCK_PORT = 9456
const mockOpenAi = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    return res.end(
      JSON.stringify({
        object: 'list',
        data: [{ id: 'mock-translate' }, { id: 'mock-chat' }, { id: 'gpt-4o-mini' }],
      }),
    )
  }
  res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({ error: { message: 'not found' } }))
})
await new Promise((r) => mockOpenAi.listen(MOCK_PORT, '127.0.0.1', r))

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--mute-audio',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--window-size=1280,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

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
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  if (!r) throw new Error('no element ' + sel)
  await clickAt(r.x, r.y)
}
// Same as clickSelector, but scrolls the element into view first (works inside scrollable dialogs).
const clickVisible = async (sel) => {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  if (!r) throw new Error('no element ' + sel)
  await clickAt(r.x, r.y)
}
const pressKey = async (key, windowsVirtualKeyCode) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode })
}
const status = () => evaluate(`document.getElementById('reader-status')?.innerText || ''`)
// Mirrors reusesOriginal() in lib/words.js: does an example copy / reword the article sentence?
const reusesText = (a, b) => {
  const tok = (s) => String(s || '').toLowerCase().match(/[a-z0-9']+/g) || []
  const sa = tok(a).join(' ')
  const sb = tok(b).join(' ')
  if (!sa || !sb) return false
  if (sa === sb) return true
  const A = new Set(tok(a))
  const B = new Set(tok(b))
  const min = Math.min(A.size, B.size)
  let shared = 0
  for (const w of A) if (B.has(w)) shared++
  if (min >= 4 && (sa.includes(sb) || sb.includes(sa))) return true
  return shared / min >= (min >= 4 ? 0.7 : 0.9)
}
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

let s = ''
let originalSettings = null

// Restore the server's model settings after the UI test. The API key is never sent, so a stored key is kept.
const restoreSettings = async (snap) => {
  if (!snap) return
  await fetch(BASE + '/api/settings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      provider: snap.provider,
      level: snap.level || 'off',
      openai: {
        baseUrl: snap.openai?.baseUrl || '',
        translateModel: snap.openai?.translateModel || '',
        chatModel: snap.openai?.chatModel || '',
        thinkingOff: snap.openai?.thinkingOff || 'auto',
        stream: snap.openai?.stream === true,
      },
    }),
  }).catch(() => {})
}

try {
  // start from an empty vocabulary book and no favourite examples so the assertions are deterministic
  try {
    originalSettings = await (await fetch(BASE + '/api/settings')).json()
  } catch {}
  try {
    const v = await (await fetch(BASE + '/api/vocab')).json()
    for (const w of v.words || []) await fetch(BASE + '/api/vocab?word=' + encodeURIComponent(w.word), { method: 'DELETE' })
    const f = await (await fetch(BASE + '/api/favorites')).json()
    for (const x of f.items || []) await fetch(BASE + '/api/favorites?id=' + encodeURIComponent(x.id), { method: 'DELETE' })
  } catch {}

  await send('Runtime.enable')
  await send('Page.enable')
  await send('Page.navigate', { url: BASE + '/' })

  await sleep(1200)
  // normalize the theme and the classification study progress so screenshots and counts are deterministic
  await evaluate(`localStorage.setItem('shiye-theme', 'light')`)
  await evaluate(`localStorage.removeItem('shiye-classify-mastered'); localStorage.removeItem('shiye-classify-quiz')`)
  await evaluate(`new Promise((r) => { const q = indexedDB.deleteDatabase('shiye-books'); q.onsuccess = q.onerror = q.onblocked = () => r(true) })`)
  await send('Page.reload')
  await sleep(1200)
  ok((await evaluate(`!!document.querySelector('.hero h1')`)) && !(await evaluate(`document.getElementById('view-hero').hidden`)), 'hero visible')
  ok((await evaluate(`['#submit-btn', '#settings-btn', '#brand-btn', '#theme-toggle', '#model', '#url'].every((s) => { const el = document.querySelector(s); return el && getComputedStyle(el).webkitTapHighlightColor === 'rgba(0, 0, 0, 0)' })`)), 'controls draw no WebView tap highlight (transparent)')
  ok((await evaluate(`!document.getElementById('voice') && document.querySelectorAll('#voice-menu [role="option"]').length`)) === 10, 'voice options: 10 in the custom picker menu (no native select)', String(await evaluate(`document.querySelectorAll('#voice-menu [role="option"]').length`)))
  ok((await evaluate(`document.getElementById('model').options.length`)) >= 1, 'model options')
  await shot('01-hero-light')

  await clickSelector('#theme-toggle')
  await sleep(300)
  ok((await evaluate(`document.documentElement.dataset.theme`)) === 'dark', 'theme toggled to dark')
  await shot('02-hero-dark')
  await clickSelector('#theme-toggle')
  await sleep(300)

  // ---- model settings dialog (OpenAI-compatible custom provider) ----
  await clickSelector('#settings-btn')
  await sleep(350)
  const st0 = await evaluate(`(() => {
    const d = document.getElementById('settings-dialog')
    return {
      open: d.open,
      modal: d.matches(':modal'),
      title: document.getElementById('settings-title').innerText,
      tabModel: document.getElementById('settings-tab-model').getAttribute('aria-selected'),
      tabLevel: document.getElementById('settings-tab-level').getAttribute('aria-selected'),
      modelPanel: !document.getElementById('settings-panel-model').hidden,
      levelPanel: !document.getElementById('settings-panel-level').hidden,
      ollama: document.getElementById('provider-ollama').checked,
      fieldsHidden: document.getElementById('settings-openai-fields').hidden,
      fieldsDisabled: document.getElementById('settings-openai-fields').disabled,
      focusInside: d.contains(document.activeElement),
      closeLabel: document.getElementById('settings-close').getAttribute('aria-label'),
      scrollY: window.scrollY,
      thinkingOff: document.getElementById('settings-thinking-off').value,
      stream: document.getElementById('settings-stream').checked,
    }
  })()`)
  console.log('  settings dialog:', JSON.stringify(st0))
  ok(st0.open && st0.modal && st0.title === '设置' && st0.ollama && st0.fieldsHidden && st0.fieldsDisabled, 'settings dialog opens with Ollama as default')
  ok(st0.tabModel === 'true' && st0.tabLevel === 'false' && st0.modelPanel && !st0.levelPanel, 'settings dialog opens on the "model" tab with the "learning level" tab hidden')
  ok(st0.thinkingOff === 'auto' && st0.stream === false, 'settings dialog defaults to auto thinking-off and non-streaming', `${st0.thinkingOff} · stream ${st0.stream}`)
  ok(st0.focusInside && st0.closeLabel.length > 0, 'settings dialog focuses a control and has a named close button')
  await shot('15-settings-ollama')

  // learning level tab: 8 levels, "off" by default, test-connection button only on the model tab
  await clickSelector('#settings-tab-level')
  await sleep(200)
  const lv0 = await evaluate(`(() => {
    const panel = document.getElementById('settings-panel-level')
    return {
      tabLevel: document.getElementById('settings-tab-level').getAttribute('aria-selected'),
      modelPanel: !document.getElementById('settings-panel-model').hidden,
      levelPanel: !panel.hidden,
      testHidden: document.getElementById('settings-test').hidden,
      options: [...panel.querySelectorAll('input[name="level"]')].map((r) => r.value),
      checked: panel.querySelector('input[name="level"]:checked')?.value,
      focus: document.activeElement?.id || '',
    }
  })()`)
  console.log('  level tab:', JSON.stringify(lv0))
  ok(lv0.tabLevel === 'true' && !lv0.modelPanel && lv0.levelPanel && lv0.testHidden, 'learning-level tab swaps the panel and hides "test connection"')
  ok(lv0.options.join(',') === 'off,junior,senior,cet4,cet6,kaoyan,toefl,sat' && lv0.checked === 'off', 'learning-level tab lists 8 levels with "off" selected by default', lv0.options.join(','))
  await evaluate(`(() => { const r = document.querySelector('#settings-panel-level input[value="junior"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await shot('15b-settings-level')
  // arrow keys move between the tabs
  await evaluate(`document.getElementById('settings-tab-level').focus()`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 })
  await sleep(200)
  const lvArrow = await evaluate(`(() => ({ model: document.getElementById('settings-tab-model').getAttribute('aria-selected'), focus: document.activeElement?.id, panel: !document.getElementById('settings-panel-model').hidden }))()`)
  ok(lvArrow.model === 'true' && lvArrow.focus === 'settings-tab-model' && lvArrow.panel, 'arrow keys switch between the settings tabs', JSON.stringify(lvArrow))

  // switch to OpenAI-compatible: fields appear and empty Base URL is rejected inline
  await clickSelector('#provider-openai')
  await sleep(200)
  const st1 = await evaluate(`(() => ({
    hidden: document.getElementById('settings-openai-fields').hidden,
    disabled: document.getElementById('settings-openai-fields').disabled,
    required: document.getElementById('settings-base-url').required && document.getElementById('settings-translate-model').required,
  }))()`)
  ok(!st1.hidden && !st1.disabled && st1.required, 'OpenAI-compatible fields revealed and required')
  await clickSelector('#settings-test')
  await sleep(250)
  ok(
    await evaluate(`document.getElementById('settings-status').classList.contains('is-error') && /Base URL|接口地址/.test(document.getElementById('settings-status').innerText)`),
    'settings test: empty Base URL is rejected inline',
  )
  ok(await evaluate(`document.activeElement === document.getElementById('settings-base-url')`), 'settings test: focus moves to the missing Base URL')

  // fill the mock endpoint + a fake key, toggle key visibility, test the connection
  await evaluate(`(() => {
    const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })) }
    set('settings-base-url', 'http://127.0.0.1:9456/v1')
    set('settings-api-key', 'sk-browser-ui-demo')
    set('settings-translate-model', 'mock-translate')
    set('settings-chat-model', 'mock-chat')
  })()`)
  await evaluate(`(() => {
    const t = document.getElementById('settings-thinking-off')
    t.value = 'enable_thinking'
    t.dispatchEvent(new Event('change', { bubbles: true }))
    const s = document.getElementById('settings-stream')
    s.checked = true
    s.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  const adv = await evaluate(`(() => ({ thinkingOff: document.getElementById('settings-thinking-off').value, stream: document.getElementById('settings-stream').checked }))()`)
  ok(adv.thinkingOff === 'enable_thinking' && adv.stream === true, 'thinking-off mode and streaming output can be selected', JSON.stringify(adv))
  await clickSelector('#settings-key-toggle')
  const keyShown = await evaluate(`(() => { const i = document.getElementById('settings-api-key'); const b = document.getElementById('settings-key-toggle'); return { type: i.type, pressed: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label') } })()`)
  ok(keyShown.type === 'text' && keyShown.pressed === 'true' && /隐藏/.test(keyShown.label), 'API key visibility toggle works', JSON.stringify(keyShown))
  await clickSelector('#settings-key-toggle')
  ok(await evaluate(`document.getElementById('settings-api-key').type === 'password'`), 'API key hides again')

  await clickSelector('#settings-test')
  const tested = await waitFor(`(() => {
    const s = document.getElementById('settings-status')
    if (!s.classList.contains('is-ok')) return null
    return { text: s.innerText, models: [...document.querySelectorAll('#settings-models option')].map(o => o.value) }
  })()`, 8000)
  console.log('  settings test:', JSON.stringify(tested))
  ok(tested && tested.models.includes('mock-translate') && tested.models.includes('mock-chat'), 'settings test: mock OpenAI endpoint succeeds and fills model suggestions')
  await shot('16-settings-openai')
  await evaluate(`(() => { const b = document.querySelector('#settings-dialog .settings-body'); b.scrollTop = b.scrollHeight })()`)
  await sleep(250)
  await shot('16b-settings-openai-thinking')

  // Save with a blank key so any key already stored on this machine is preserved.
  await evaluate(`(() => { const el = document.getElementById('settings-api-key'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await clickSelector('#settings-save')
  const savedUi = await waitFor(`(() => {
    const d = document.getElementById('settings-dialog')
    const pill = document.getElementById('engine-text').innerText
    const sel = document.getElementById('model')
    return !d.open && pill.includes('OpenAI 兼容') ? { pill, model: sel.value, options: sel.options.length, note: document.getElementById('model-note').innerText } : null
  })()`, 8000)
  console.log('  settings saved:', JSON.stringify(savedUi))
  ok(savedUi && savedUi.model === 'mock-translate' && savedUi.options === 1 && /OpenAI 兼容/.test(savedUi.note), 'saving OpenAI-compatible settings updates the hero and engine pill')
  const savedApi = await (await fetch(BASE + '/api/settings')).json()
  ok(
    savedApi.provider === 'openai' &&
      savedApi.active === 'openai' &&
      savedApi.openai.baseUrl === 'http://127.0.0.1:9456/v1' &&
      savedApi.openai.translateModel === 'mock-translate' &&
      savedApi.openai.chatModel === 'mock-chat' &&
      savedApi.openai.thinkingOff === 'enable_thinking' &&
      savedApi.openai.stream === true &&
      savedApi.level === 'junior' &&
      savedApi.openai.apiKeySet === Boolean(originalSettings?.openai?.apiKeySet),
    'saved settings persist on the server without overwriting the stored key',
    JSON.stringify(savedApi),
  )
  await shot('17-hero-openai')

  // reopen: saved fields come back, the raw key never does
  await clickSelector('#settings-btn')
  await sleep(350)
  const st2 = await evaluate(`(() => ({
    openai: document.getElementById('provider-openai').checked,
    baseUrl: document.getElementById('settings-base-url').value,
    keyValue: document.getElementById('settings-api-key').value,
    keyPlaceholder: document.getElementById('settings-api-key').placeholder,
    thinkingOff: document.getElementById('settings-thinking-off').value,
    stream: document.getElementById('settings-stream').checked,
    level: document.querySelector('#settings-panel-level input[name="level"]:checked')?.value,
    tab: document.getElementById('settings-tab-model').getAttribute('aria-selected'),
  }))()`)
  ok(
    st2.openai && st2.baseUrl === 'http://127.0.0.1:9456/v1' && st2.keyValue === '' && st2.thinkingOff === 'enable_thinking' && st2.stream === true && st2.level === 'junior' && st2.tab === 'true',
    'reopened settings show saved OpenAI-compatible fields, the saved level and never the raw key',
    JSON.stringify(st2),
  )

  // restore defaults in the form
  await clickSelector('#settings-reset')
  await sleep(200)
  const st3 = await evaluate(`(() => ({
    ollama: document.getElementById('provider-ollama').checked,
    hidden: document.getElementById('settings-openai-fields').hidden,
    disabled: document.getElementById('settings-openai-fields').disabled,
    baseUrl: document.getElementById('settings-base-url').value,
    thinkingOff: document.getElementById('settings-thinking-off').value,
    stream: document.getElementById('settings-stream').checked,
    level: document.querySelector('#settings-panel-level input[name="level"]:checked')?.value,
    status: document.getElementById('settings-status').innerText,
  }))()`)
  ok(
    st3.ollama && st3.hidden && st3.disabled && st3.baseUrl === '' && st3.thinkingOff === 'auto' && st3.stream === false && st3.level === 'off' && /恢复默认/.test(st3.status),
    'restore defaults resets the form to local Ollama, auto thinking-off, non-streaming and level "off"',
    st3.status,
  )
  if (!originalSettings?.openai?.apiKeySet) {
    await clickSelector('#settings-save')
    const backUi = await waitFor(`(() => { const d = document.getElementById('settings-dialog'); return !d.open && !document.getElementById('engine-text').innerText.includes('OpenAI 兼容') ? document.getElementById('model').value : null })()`, 8000)
    ok(backUi && /hy-mt|hunyuan/i.test(backUi), 'saving restored defaults switches back to local Ollama', backUi)
  } else {
    // Never clear a real API key from the UI test: close without saving.
    await clickSelector('#settings-close')
    await sleep(250)
    ok(!(await evaluate(`document.getElementById('settings-dialog').open`)), 'settings dialog closes without saving when a key is stored')
  }

  // put the server's original settings back, then reload so the page reflects them
  await restoreSettings(originalSettings)
  await send('Page.navigate', { url: BASE + '/' })
  await sleep(1200)

  // ---- lazy translation against the local fixture: 10 lines per request, the next one on scroll ----
  // (fresh URL per run: a fresh cache entry, no external network involved)
  const fixtureUrl = (tag) => `${FIXTURE_URL}${tag}-${Date.now()}`
  const submitUrl = async (u) => {
    await evaluate(`(() => {
      const input = document.getElementById('url')
      input.value = ${JSON.stringify(u)}
      input.dispatchEvent(new Event('input', { bubbles: true }))
      document.getElementById('url-form').requestSubmit()
    })()`)
  }
  const docState = () => evaluate(`(() => {
    const li = document.getElementById('line-more')
    const btn = document.getElementById('line-more-btn')
    const lines = [...document.querySelectorAll('#lines .line')]
    return {
      total: lines.length,
      filled: document.querySelectorAll('#lines .line-en:not(.is-pending)').length,
      pending: document.querySelectorAll('#lines .line-en.is-pending').length,
      moreHidden: li.hidden,
      moreText: btn.innerText,
      moreDisabled: btn.disabled,
      moreBefore: li.nextElementSibling ? Number(li.nextElementSibling.dataset.index) : -1,
      docEndHidden: document.getElementById('doc-end').hidden,
      playDisabled: document.getElementById('play-btn').disabled,
      stopHidden: document.getElementById('stop-read').hidden,
      status: document.getElementById('reader-status').innerText,
      sentinelTop: li.hidden ? -1 : Math.round(li.getBoundingClientRect().top),
      innerHeight: window.innerHeight,
    }
  })()`)

  // 1) stop during the first batch, then resume from the "continue translating" row
  await submitUrl(fixtureUrl('stop'))
  s = await waitStatus((t) => t.includes('正在翻译第 1–10 行'), 60000)
  ok(s.includes('正在翻译第 1–10 行'), 'local article: the first batch of 10 lines is being translated', s)
  const ahead = await docState()
  ok(
    ahead.filled === 0 && ahead.pending === ahead.total && ahead.pending > 10,
    'nothing is translated ahead of the first batch (skeleton lines only)',
    JSON.stringify({ filled: ahead.filled, pending: ahead.pending }),
  )
  await clickSelector('#stop-read')
  await sleep(500)
  s = await status()
  ok(s.includes('已停止翻译'), 'translation stopped', s)
  const stopped = await docState()
  ok(
    !stopped.moreHidden && /继续翻译 · 剩 \d+ 行/.test(stopped.moreText) && !stopped.moreDisabled,
    'after stopping, the "continue translating" row offers to resume',
    JSON.stringify({ text: stopped.moreText, disabled: stopped.moreDisabled }),
  )
  ok(stopped.moreBefore === stopped.filled, 'the row sits right before the first untranslated line', `${stopped.moreBefore} vs ${stopped.filled}`)
  await shot('03b-doc-stopped')
  await clickVisible('#line-more-btn')
  s = await waitStatus((t) => /已翻译 10 \/ \d+ 行/.test(t), 90000)
  ok(/已翻译 10 \/ \d+ 行 · 下滑继续翻译/.test(s), 'clicking the row translates exactly the next 10 lines', s)
  await sleep(1500)
  const afterOne = await docState()
  ok(
    afterOne.filled === 10 && afterOne.pending === afterOne.total - 10 && afterOne.moreBefore === 10 && /继续翻译 · 剩 \d+ 行/.test(afterOne.moreText),
    'the rest of the article waits for the reader (no request without scrolling)',
    JSON.stringify({ filled: afterOne.filled, total: afterOne.total, text: afterOne.moreText, top: afterOne.sentinelTop }),
  )
  ok(
    afterOne.docEndHidden && !afterOne.playDisabled && afterOne.stopHidden && afterOne.sentinelTop > afterOne.innerHeight,
    'partial article: end marker hidden, play enabled, stop button hidden, row below the fold',
    JSON.stringify({ docEndHidden: afterOne.docEndHidden, play: !afterOne.playDisabled, stopHidden: afterOne.stopHidden, top: afterOne.sentinelTop, vh: afterOne.innerHeight }),
  )

  // 2) scrolling to the end of the translated text loads the remaining batches
  const tScroll = Date.now()
  while (Date.now() - tScroll < 240000) {
    const st = await evaluate(`(() => { const li = document.getElementById('line-more'); if (li && !li.hidden) li.scrollIntoView({ block: 'center', behavior: 'instant' }); return document.getElementById('reader-status').innerText })()`)
    if (/翻译完成/.test(st)) break
    await sleep(300)
  }
  const allDone = await docState()
  ok(
    /^\d+ 行 · 翻译完成$/.test(allDone.status) && allDone.filled === allDone.total && allDone.pending === 0 && allDone.moreHidden && !allDone.docEndHidden && allDone.playDisabled === false,
    'scrolling to the end translates the remaining batches until the whole article is done',
    JSON.stringify({ total: allDone.total, status: allDone.status }),
  )
  await shot('03-doc-lazy-done')
  await clickVisible('#back-btn')
  await sleep(400)

  // 3) "一键阅读" keeps going past line 10 by asking for the next batch itself
  // (short lines so the 10 lines before the gap take a few seconds to read aloud)
  await submitUrl(fixtureUrl('short'))
  s = await waitStatus((t) => /已翻译 10 \/ \d+ 行/.test(t), 90000)
  ok(/已翻译 10 \/ 14 行 · 下滑继续翻译/.test(s), 'a fresh article stops after the first 10 lines', s)
  await clickSelector('#play-btn')
  s = await waitStatus((t) => t.startsWith('正在朗读'), 20000)
  ok(s.startsWith('正在朗读'), 'playback started', s)
  const reached = await waitFor(`(() => { const a = [...document.querySelectorAll('#lines .line')].findIndex(li => li.classList.contains('is-active')); return a >= 10 ? a : null })()`, 180000)
  ok(reached !== null, 'playback reads past line 10 by fetching the next batch on its own', `active line ${reached}`)
  const playingOn = await docState()
  ok(playingOn.total === 14 && playingOn.filled === 14, 'the next batch was translated while reading', JSON.stringify({ filled: playingOn.filled, total: playingOn.total }))
  await clickSelector('#play-btn')
  await sleep(400)
  s = await status()
  ok(s.includes('已停止朗读'), 'playback stopped', s)
  await clickVisible('#back-btn')
  await sleep(400)

  // 3b) lines with no English text (symbols only, numbers, a name left in Chinese) are skipped while reading in
  // order: no toast, no pause, straight on to the next line that has English
  await submitUrl(fixtureUrl('gap'))
  s = await waitStatus((t) => /翻译完成/.test(t), 90000)
  ok(/7 行 · 翻译完成/.test(s), 'gap article: 7 lines translated (the ellipsis line keeps its Chinese text)', s)
  await evaluate(`(() => {
    window.__seen = []
    window.__toasts = []
    const lines = document.getElementById('lines')
    new MutationObserver(() => {
      const i = [...lines.querySelectorAll('.line')].findIndex((li) => li.classList.contains('is-active'))
      if (i >= 0 && window.__seen[window.__seen.length - 1] !== i) window.__seen.push(i)
    }).observe(lines, { subtree: true, attributes: true, attributeFilter: ['class'] })
    const t = document.getElementById('toast')
    new MutationObserver(() => { if (!t.hidden) window.__toasts.push(t.textContent) }).observe(t, { attributes: true, attributeFilter: ['hidden'] })
  })()`)
  await clickSelector('#play-btn')
  s = await waitStatus((t) => t.startsWith('正在朗读'), 20000)
  ok(s.startsWith('正在朗读'), 'gap: playback started', s)
  const gapEnd = await waitStatus((t) => t.startsWith('已读完'), 90000)
  const gapSeen = await evaluate(`window.__seen`)
  const gapToasts = await evaluate(`window.__toasts`)
  ok(
    Array.isArray(gapSeen) && gapSeen.includes(5) && !gapSeen.includes(4),
    'gap: the line without English (4) is skipped and the next English line (5) is read',
    JSON.stringify(gapSeen),
  )
  ok(
    Array.isArray(gapToasts) && gapToasts.length === 0 && gapEnd.startsWith('已读完') && !gapEnd.includes('暂停'),
    'gap: no toast and no pause for the skipped line',
    JSON.stringify({ toasts: gapToasts, status: gapEnd }),
  )
  await clickVisible('#back-btn')
  await sleep(400)

  // load the sample article (cache is warm from test-server)
  await clickSelector('.chip[data-url*="gcores"]')
  let sawStreaming = false
  const tWait = Date.now()
  while (Date.now() - tWait < 60000) {
    s = await status()
    if (s.includes('正在逐行翻译')) {
      sawStreaming = true
      break
    }
    if (/翻译完成|已缓存/.test(s)) break
    await sleep(100)
  }
  if (sawStreaming) {
    const pending = await evaluate(`document.querySelectorAll('#lines .line-en.is-pending').length`)
    ok(pending > 0, 'skeleton lines while translating', String(pending))
    await sleep(700)
    await shot('03-doc-translating')
  }
  s = await waitStatus((t) => t.includes('翻译完成') || t.includes('已缓存'), 60000)
  ok(/翻译完成|已缓存/.test(s), 'translation finished', s)

  const docInfo = await evaluate(`(() => ({
    title: document.getElementById('doc-title').innerText,
    titleEn: document.getElementById('doc-title-en').hidden ? '' : document.getElementById('doc-title-en').innerText,
    lines: document.querySelectorAll('#lines .line').length,
    pending: document.querySelectorAll('#lines .line-en.is-pending').length,
    empty: [...document.querySelectorAll('#lines .line-en')].filter(p => !p.innerText.trim()).length,
    meta: document.getElementById('doc-meta').innerText.replace(/\\s+/g, ' '),
    source: document.getElementById('doc-source').innerText,
  }))()`)
  console.log('  doc:', JSON.stringify(docInfo))
  ok(docInfo.lines > 20, 'lines rendered', String(docInfo.lines))
  ok(docInfo.pending === 0 && docInfo.empty === 0, 'all English lines filled')
  ok(docInfo.titleEn.length > 0, 'English title shown')
  ok(!(await evaluate(`document.getElementById('play-btn').disabled`)), 'play button enabled')
  await shot('03-doc-light')

  // ---- reading history: the top-left brand button opens the list of read articles ----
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
      ariaCurrent: first.querySelector('.history-open')?.getAttribute('aria-current') || '',
      countLabel: document.getElementById('history-count').innerText,
      emptyHidden: document.getElementById('history-empty').hidden,
      clearDisabled: document.getElementById('history-clear').disabled,
      focusInside: d.contains(document.activeElement),
    }
  })()`, 8000)
  console.log('  history:', JSON.stringify(hOpen))
  ok(
    hOpen && hOpen.title === docInfo.title && hOpen.current && hOpen.ariaCurrent === 'true' && hOpen.count >= 1 && hOpen.countLabel === `${hOpen.count} 篇` && hOpen.emptyHidden && !hOpen.clearDisabled && hOpen.focusInside,
    'brand button opens the reading history with the current article first',
    `${hOpen?.count} item(s) · ${hOpen?.title} · ${hOpen?.meta}`,
  )
  await shot('03c-history')
  await clickSelector('#history-close')
  await sleep(250)
  ok(!(await evaluate(`document.getElementById('history-dialog').open`)), 'history dialog closes')

  // picking the current article just closes the list; the page stays as it is
  await clickSelector('#brand-btn')
  await waitFor(`document.querySelector('#history-list .history-item.is-current .history-open')`, 8000)
  await clickSelector('#history-list .history-item.is-current .history-open')
  await sleep(500)
  ok(
    !(await evaluate(`document.getElementById('history-dialog').open`)) && !(await evaluate(`document.getElementById('view-doc').hidden`)) && /翻译完成|已缓存/.test(await status()),
    'reopening the current article from history keeps the page',
  )

  // ---- word lookup: the offline dictionary answers first ----
  // The wording of the first line changes with every translation run, so the word cannot be hard-coded:
  // take the first dictionary word in the article that has exactly three example sentences (the card shows
  // all three, so the next "换一批例句" is written by the chat model) and scroll its line into view.
  const picked = await evaluate(`(async () => {
    const post = async (path, body) => (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()
    const seen = new Map()
    const lines = [...document.querySelectorAll('#lines .line .line-en')]
    for (let li = 0; li < lines.length; li++) {
      for (const node of lines[li].childNodes) {
        if (node.nodeType !== 3) continue
        for (const m of node.textContent.matchAll(/[A-Za-z]{6,}/g)) {
          const key = m[0].toLowerCase()
          if (!seen.has(key)) seen.set(key, await post('/api/word', { word: m[0], dictOnly: true }))
          const wd = seen.get(key)
          if (wd.source === 'dict' && wd.examples?.length === 3 && wd.exRemaining === 0 && wd.books?.length) {
            lines[li].scrollIntoView({ block: 'center', behavior: 'instant' })
            const r = document.createRange()
            r.setStart(node, m.index)
            r.setEnd(node, m.index + m[0].length)
            const b = r.getBoundingClientRect()
            return { word: m[0], line: li, wd, x: b.left + b.width / 2, y: b.top + b.height / 2 }
          }
        }
      }
    }
    return null
  })()`)
  ok(Boolean(picked), 'found a dictionary word with example sentences in the article', picked ? `${picked.word} → ${picked.wd.base || picked.word} (line ${picked.line + 1})` : '')
  const wordInfo = picked?.word || ''
  const wd = picked?.wd || {}
  const expectedSource = ['离线词典', wd.base ? `原形 ${wd.base}` : '', (wd.books || []).join(' / ')].filter(Boolean).join(' · ')
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim()
  const w1 = { x: picked?.x ?? 0, y: picked?.y ?? 0 }
  await clickAt(w1.x, w1.y)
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
      hint: document.getElementById('wp-examples-hint').innerText,
      btn: document.getElementById('wp-examples-btn').innerText,
    }
  })()`, 15000)
  console.log('  word card:', JSON.stringify(card))
  ok(card && card.word.toLowerCase() === wordInfo.toLowerCase(), 'word card opens on click', wordInfo)
  ok(
    card && card.source === expectedSource && norm(card.meaning) === norm(wd.meaning) && norm(wd.meaning).length > 0,
    'meaning comes from the offline dictionary (with book labels)',
    `${card?.source} · ${card?.meaning}`,
  )
  ok(card && card.phonetic === wd.phonetic, 'dictionary phonetic shown', card?.phonetic)
  ok(card && card.examples === 3 && card.hint.startsWith('离线词典') && card.btn === '换一批例句', 'dictionary example sentences are shown on the card', `${card?.examples} sentences · ${card?.hint} · ${card?.btn}`)
  ok(await evaluate(`typeof CSS !== 'undefined' && !!CSS.highlights && CSS.highlights.has('word-lookup')`), 'word highlighted via CSS highlight API')
  {
    const lk = await (await fetch(BASE + '/api/roots/lookup?word=' + encodeURIComponent(wordInfo))).json()
    const hidden = await evaluate(`document.getElementById('wp-roots').hidden`)
    ok(hidden === !lk.entry, 'word card shows root breakdown only for words in the cigen library', `${wordInfo} → ${lk.base || 'not in library'}`)
  }

  // clicking any blank part of the page closes the word card (a point outside the card and not on a word)
  {
    const blank = await evaluate(`(() => {
      const pop = document.getElementById('word-pop')
      const vw = document.documentElement.clientWidth, vh = window.innerHeight
      const pts = [[vw - 12, vh - 24], [8, vh - 24], [vw - 12, 360], [8, 360], [vw - 12, 80], [vw / 2, 8]]
      for (const [x, y] of pts) {
        const hit = document.elementFromPoint(x, y)
        if (hit && !pop.contains(hit) && !hit.closest?.('.line-en') && !hit.closest?.('button, a, input, select, summary, label, dialog')) return { x, y }
      }
      return null
    })()`)
    if (blank) await clickAt(blank.x, blank.y)
    await sleep(250)
    ok(
      Boolean(blank) &&
        !(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)) &&
        !(await evaluate(`typeof CSS !== 'undefined' && !!CSS.highlights && CSS.highlights.has('word-lookup')`)),
      'clicking a blank area of the page closes the word card',
      blank ? `${Math.round(blank.x)},${Math.round(blank.y)}` : '',
    )
    // reopen, then click non-word text inside the article (a Chinese translation line): still closes
    await clickAt(w1.x, w1.y)
    await waitFor(`(() => { const p = document.getElementById('word-pop'); return p.matches(':popover-open') && !document.getElementById('wp-meaning').innerText.includes('查询中') })()`, 10000)
    await sleep(400) // let the card settle (height changes re-position it)
    // pick a point on a Chinese line that is neither covered by the card nor on an English word
    const tPt = await evaluate(`(() => {
      const pop = document.getElementById('word-pop')
      for (const zh of document.querySelectorAll('#lines .line .line-zh')) {
        const r = zh.getBoundingClientRect()
        if (r.bottom < 0 || r.top > window.innerHeight - 4 || !r.width) continue
        for (let y = Math.max(4, r.top + 3); y < Math.min(window.innerHeight - 4, r.bottom - 1); y += 5) {
          for (let x = r.left + 6; x < r.right - 6; x += 12) {
            const hit = document.elementFromPoint(x, y)
            if (hit && (zh.contains(hit) || hit === zh) && !pop.contains(hit) && !hit.closest?.('.line-en')) return { x, y }
          }
        }
      }
      return null
    })()`)
    if (tPt) await clickAt(tPt.x, tPt.y)
    await sleep(250)
    ok(Boolean(tPt) && !(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)), 'clicking non-word text inside the article also closes the word card', JSON.stringify(tPt))
    // reopen for the checks below
    await clickAt(w1.x, w1.y)
    await waitFor(`(() => { const p = document.getElementById('word-pop'); return p.matches(':popover-open') && !document.getElementById('wp-meaning').innerText.includes('查询中') })()`, 10000)
  }

  // 换一批: all 3 dictionary sentences are already shown → the chat model writes 2 fresh ones
  await clickVisible('#wp-examples-btn')
  const llmCount = await waitFor(`(() => {
    const n = document.querySelectorAll('#wp-example-list .ex-item').length
    return document.getElementById('wp-examples-hint').innerText.startsWith('可朗读') && !document.getElementById('wp-examples-btn').disabled && n >= 2 ? n : 0
  })()`, 60000)
  ok(llmCount >= 2, 'chat model writes fresh sentences once the dictionary is used up', String(llmCount))
  ok(
    await evaluate(`!document.getElementById('wp-phonetic').hidden && document.getElementById('wp-source').innerText === ${JSON.stringify(expectedSource)} && document.getElementById('wp-meaning').innerText.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(norm(wd.meaning))}`),
    'dictionary meaning, phonetic and source stay after the model wrote examples',
  )

  // example sentences: fresh (never the article sentence), with play + favourite buttons
  const exInfo = await evaluate(`(() => {
    const li = document.querySelector('#wp-example-list .ex-item')
    return {
      count: document.querySelectorAll('#wp-example-list .ex-item').length,
      en: li.dataset.exEn, zh: li.dataset.exZh,
      context: document.getElementById('wp-context').innerText.trim(),
      buttons: [...li.querySelectorAll('.ex-btn')].map((b) => (b.dataset.exSpeak !== undefined ? 'play' : 'fav')),
    }
  })()`)
  console.log('  example:', JSON.stringify({ en: exInfo.en, zh: exInfo.zh, buttons: exInfo.buttons }))
  ok(exInfo.buttons.join(',') === 'play,fav', 'each example has play and favourite buttons', exInfo.buttons.join(','))
  ok(!reusesText(exInfo.en, exInfo.context), 'example does not reuse the article sentence')

  // play an example sentence (turns into a stop button while playing, back when it ends)
  await clickSelector('#wp-example-list .ex-item .ex-btn[data-ex-speak]')
  ok(await waitFor(`document.querySelector('#wp-example-list .ex-item .ex-btn[data-ex-speak]').classList.contains('is-playing')`, 8000), 'example starts playing')
  ok(await waitFor(`!document.querySelector('#wp-example-list .ex-item .ex-btn[data-ex-speak]').classList.contains('is-playing')`, 15000), 'example playback ends')

  // favourite the first example — only the example itself, never the article sentence
  await clickSelector('#wp-example-list .ex-item .ex-btn[data-ex-fav]')
  ok(await waitFor(`document.querySelector('#wp-example-list .ex-item .ex-btn[data-ex-fav]').getAttribute('aria-pressed') === 'true'`, 8000), 'example favourited from word card')
  ok(await evaluate(`document.querySelector('#wp-example-list .ex-item .ex-btn[data-ex-fav]').classList.contains('is-fav')`), 'favourite star is filled')
  const favBadge = await waitFor(`(() => { const c = document.getElementById('vocab-count'); return c && !c.hidden && c.textContent === '1' ? c.textContent : null })()`, 8000)
  ok(favBadge === '1', 'badge counts the favourite example', String(favBadge))
  const savedFav = await (await fetch(BASE + '/api/favorites')).json()
  ok(
    savedFav.items.length === 1 && savedFav.items[0].en === exInfo.en && !('context' in savedFav.items[0]) && !JSON.stringify(savedFav.items[0]).includes('Refantazio'),
    'server stores the example only (no article sentence)',
    JSON.stringify(savedFav.items[0]).slice(0, 110),
  )

  // add to vocabulary book
  await clickSelector('#wp-add')
  const cnt = await waitFor(`(() => { const c = document.getElementById('vocab-count'); return c && !c.hidden && c.textContent === '2' ? c.textContent : null })()`, 8000)
  ok(cnt === '2', 'word added to vocabulary book', String(cnt))
  ok((await evaluate(`document.getElementById('wp-add').innerText`)).includes('已在生词本'), 'add button reflects saved state')
  await waitFor(`document.getElementById('wp-note').hidden && !document.getElementById('wp-examples-btn').disabled`, 10000)
  await sleep(150)
  await shot('09-word-card')

  // open the vocabulary book dialog (the word card scrolled the page, so bring the top bar back into view)
  await clickVisible('#vocab-btn')
  await sleep(400)
  const vb = await evaluate(`(() => ({
    open: document.getElementById('vocab-dialog').open,
    items: document.querySelectorAll('#vocab-list .vocab-item').length,
    word: document.querySelector('#vocab-list .vi-word')?.innerText || '',
    meaning: document.querySelector('#vocab-list .vi-meaning')?.innerText || '',
    examples: document.querySelectorAll('#vocab-list .vi-examples .ex-item').length,
    exButtons: document.querySelectorAll('#vocab-list .vi-examples .ex-btn').length,
    exFav: document.querySelector('#vocab-list .vi-examples .ex-btn[data-ex-fav]')?.getAttribute('aria-pressed') || '',
    context: document.querySelector('#vocab-list .vi-context')?.innerText || '',
    tabs: [...document.querySelectorAll('#vocab-dialog .vocab-tab')].map((t) => t.innerText.replace(/\\s+/g, ' ')),
  }))()`)
  console.log('  vocab dialog:', JSON.stringify(vb))
  ok(vb.open && vb.items === 1, 'vocab dialog lists saved word', JSON.stringify(vb))
  ok(vb.word.toLowerCase() === wordInfo.toLowerCase() && vb.meaning.length > 0, 'vocab entry has word and meaning')
  ok(vb.examples >= 2 && vb.context.length > 0, 'vocab entry keeps examples and source sentence')
  ok(vb.exButtons === vb.examples * 2 && vb.exFav === 'true', 'vocab examples have play + favourite buttons in sync', `${vb.exButtons} buttons`)
  ok(vb.tabs.join('|') === '生词 1|收藏例句 1', 'dialog shows tabs with counts', vb.tabs.join('|'))
  await shot('10-vocab')

  // favourites tab: only the example, never the article sentence
  await clickSelector('#tab-favorites')
  await sleep(250)
  const favView = await evaluate(`(() => {
    const items = [...document.querySelectorAll('#favorites-list .ex-item')]
    return {
      selected: document.getElementById('tab-favorites').getAttribute('aria-selected'),
      wordsHidden: document.getElementById('vocab-panel-words').hidden,
      count: items.length,
      word: items[0]?.querySelector('.ex-word')?.innerText || '',
      en: items[0]?.dataset.exEn || '',
      zh: items[0]?.dataset.exZh || '',
      buttons: items[0] ? items[0].querySelectorAll('.ex-btn').length : 0,
      text: document.getElementById('favorites-list').innerText,
    }
  })()`)
  console.log('  favourites tab:', JSON.stringify({ ...favView, text: undefined }))
  ok(favView.selected === 'true' && favView.wordsHidden === true, 'favourites tab selected')
  ok(favView.count === 1 && favView.en === exInfo.en && favView.zh === exInfo.zh && favView.word.toLowerCase() === wordInfo.toLowerCase(), 'favourites list shows the saved example')
  ok(favView.buttons === 2 && !favView.text.includes('Refantazio') && !favView.text.includes(exInfo.context), 'favourites tab has play button and no article sentence')
  await shot('13-favorites')

  // tabs support arrow keys
  await evaluate(`document.getElementById('tab-favorites').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`)
  await sleep(150)
  ok(await evaluate(`document.getElementById('tab-words').getAttribute('aria-selected') === 'true' && document.getElementById('vocab-panel-favorites').hidden`), 'arrow key switches tabs')
  await clickSelector('#tab-favorites')
  await sleep(200)

  // unfavourite from the favourites tab, then favourite again from the word entry's example
  await clickSelector('#favorites-list .ex-item .ex-btn[data-ex-fav]')
  ok(await waitFor(`document.querySelectorAll('#favorites-list .ex-item').length === 0 && !document.getElementById('favorites-empty').hidden`, 8000), 'unfavourite removes the example from the tab')
  ok(await waitFor(`document.getElementById('vocab-count').textContent === '1'`, 5000), 'badge drops back after unfavourite')
  await clickSelector('#tab-words')
  await sleep(200)
  await clickSelector('#vocab-list .vi-examples .ex-item .ex-btn[data-ex-fav]')
  ok(await waitFor(`document.getElementById('vocab-count').textContent === '2' && document.getElementById('favorites-total').textContent === '1'`, 8000), 'favourite again from the word entry')
  await sleep(200)
  await clickSelector('#vocab-close')
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('vocab-dialog').open`)), 'vocab dialog closed')

  // ---- root & affix vocabulary classification (cigen) ----
  // The expected numbers come from the local API for the article as it is translated right now
  // (model output differs between runs, so the article's words and statistics are not hard-coded).
  const clExp = await evaluate(`(async () => {
    const title = document.getElementById('doc-title-en').hidden ? '' : document.getElementById('doc-title-en').innerText
    const lines = [...document.querySelectorAll('#lines .line .line-en')].map((p) => p.innerText.trim())
    const r = await fetch('/api/roots/classify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, lines }) })
    return r.json()
  })()`)
  const roleLabel = { prefix: '前缀', root: '词根', suffix: '后缀' }
  const formOf = (m) => (m.role === 'prefix' ? m.morpheme + '-' : m.role === 'suffix' ? '-' + m.morpheme : m.morpheme)
  const clReady = await waitFor(`(() => {
    const b = document.getElementById('classify-btn')
    const badge = document.getElementById('classify-badge')
    return !b.disabled && !badge.hidden ? badge.textContent : null
  })()`, 15000)
  ok(clReady === String(clExp.stats.matched), 'classify button enabled with matched-word badge', `${clReady} (API ${clExp.stats.matched})`)
  await clickSelector('#classify-btn')
  const clOpen = await waitFor(`(() => {
    const d = document.getElementById('classify-dialog')
    if (!d.open || !document.querySelectorAll('#cl-article-body details.cl-group').length) return null
    return {
      open: d.open, modal: d.matches(':modal'), closedby: d.getAttribute('closedby'),
      labelledby: d.getAttribute('aria-labelledby'), title: document.getElementById('classify-title').innerText,
      focusInside: d.contains(document.activeElement),
      stats: [...document.querySelectorAll('#cl-article-body .cl-stat')].map((x) => x.innerText.replace(/\\s+/g, ' ')),
      groups: document.querySelectorAll('#cl-article-body details.cl-group').length,
      openGroups: document.querySelectorAll('#cl-article-body details.cl-group[open]').length,
      tabs: ['article', 'library', 'flash', 'quiz'].map((k) => document.getElementById('cl-tab-' + k).getAttribute('aria-selected')),
      panels: ['article', 'library', 'flash', 'quiz'].map((k) => document.getElementById('cl-panel-' + k).hidden),
      headingInSummary: document.querySelectorAll('#cl-article-body summary :is(h1,h2,h3,h4,h5,h6)').length,
      firstOpen: document.querySelector('#cl-article-body details.cl-group')?.open,
      firstSummary: document.querySelector('#cl-article-body details.cl-group summary')?.innerText.replace(/\\s+/g, ' '),
      meta: document.querySelector('#cl-article-body .cl-meta')?.innerText || '',
    }
  })()`, 15000)
  console.log('  classify dialog:', JSON.stringify({ ...clOpen, firstSummary: undefined }))
  ok(
    clOpen && clOpen.open && clOpen.modal && clOpen.closedby === 'any' && clOpen.labelledby === 'classify-title' && clOpen.title === '词汇分类学习' && clOpen.focusInside,
    'classify dialog opens modally with light dismiss, label and focus inside',
  )
  ok(
    clOpen && clOpen.tabs.join(',') === 'true,false,false,false' && clOpen.panels.join(',') === 'false,true,true,true',
    'classify tabs: initial state rendered in HTML (article selected, other panels hidden)',
  )
  ok(
    clOpen && clOpen.stats.join('|') === `命中单词 ${clExp.stats.matched}|词根词缀 ${clExp.stats.groups}|出现次数 ${clExp.stats.occurrences}`,
    'classify stats for the translated article',
    (clOpen?.stats || []).join(' | '),
  )
  ok(
    clOpen && clOpen.groups === clExp.stats.groups && clOpen.openGroups === 2 && clOpen.firstOpen === true && clOpen.headingInSummary === 0,
    'classify groups: details accordion with the first two open and no headings inside summary',
    `${clOpen?.groups} groups (API ${clExp.stats.groups})`,
  )
  const g0 = clExp.groups[0]
  const g0Text = `${formOf(g0)} ${roleLabel[g0.role] || '词素'} ${g0.gloss || '结合例词记忆'} ${g0.count} 词 · 库中 ${g0.libraryCount} 词`
  ok(
    clOpen && clOpen.firstSummary.startsWith(g0Text) && /cigen · MIT/.test(clOpen.meta),
    'classify group summary and cigen attribution',
    clOpen?.firstSummary,
  )
  await shot('19-classify-article')

  // accordion: expand a third group (not exclusive)
  await clickVisible('#cl-groups-wrap .cl-groups > details.cl-group:nth-child(3) > summary')
  const acc = await waitFor(`(() => {
    const d = document.querySelectorAll('#cl-groups-wrap .cl-groups > details.cl-group')[2]
    return d && d.open ? document.querySelectorAll('#cl-article-body details.cl-group[open]').length : null
  })()`, 5000)
  ok(acc === 3, 'accordion: clicking a summary expands that group (non-exclusive)', String(acc))

  // role filter
  await clickVisible('#cl-article-body [data-cl-role="prefix"]')
  await sleep(200)
  const filt = await evaluate(`(() => ({
    pressed: [...document.querySelectorAll('#cl-article-body [data-cl-role]')].map((b) => b.dataset.clRole + ':' + b.getAttribute('aria-pressed')).join(' '),
    roles: [...new Set([...document.querySelectorAll('#cl-groups-wrap details.cl-group .cl-role')].map((x) => x.innerText))],
    groups: document.querySelectorAll('#cl-groups-wrap details.cl-group').length,
  }))()`)
  ok(filt.pressed === 'all:false prefix:true root:false suffix:false' && filt.roles.join(',') === '前缀' && filt.groups > 0 && filt.groups < clExp.stats.groups, 'classify role filter keeps only prefix groups', JSON.stringify({ groups: filt.groups }))
  await clickVisible('#cl-article-body [data-cl-role="all"]')
  await sleep(200)
  ok((await evaluate(`document.querySelectorAll('#cl-groups-wrap details.cl-group').length`)) === clExp.stats.groups, 'classify role filter "all" restores every group')

  // mark a group as mastered (aria-pressed + localStorage) — a group of this article
  const masterKey = (clExp.groups.find((g) => g.key === 'prefix:de') || clExp.groups[0]).key
  await clickVisible(`#cl-article-body [data-cl-master="${masterKey}"]`)
  const m1 = await waitFor(`(() => {
    const b = document.querySelector('#cl-article-body [data-cl-master=${JSON.stringify(masterKey)}]')
    if (!b || b.getAttribute('aria-pressed') !== 'true') return null
    return JSON.parse(localStorage.getItem('shiye-classify-mastered') || '[]')
  })()`, 5000)
  ok(Array.isArray(m1) && m1.join(',') === masterKey, 'mark a group as mastered (aria-pressed + localStorage)', JSON.stringify(m1))
  ok(
    await evaluate(`document.querySelector('#cl-groups-wrap details.cl-group[data-group=${JSON.stringify(masterKey)}]')?.classList.contains('is-mastered')`),
    'mastered group is marked visually',
  )

  // add to / remove from the vocabulary book from the classify dialog
  const addWord = await evaluate(`(() => {
    const b = [...document.querySelectorAll('#cl-article-body [data-cl-add]')].find((x) => x.dataset.clAdd !== ${JSON.stringify(wordInfo.toLowerCase())})
    return b ? b.dataset.clAdd : null
  })()`)
  const addSel = '#cl-article-body [data-cl-add="' + addWord + '"]'
  await clickVisible(addSel)
  const v3 = await waitFor(`(() => {
    const c = document.getElementById('vocab-count')
    const b = document.querySelector(${JSON.stringify(addSel)})
    return c && c.textContent === '3' && b && b.innerText.includes('已在生词本') ? c.textContent : null
  })()`, 8000)
  ok(v3 === '3', 'add to vocabulary book from the classify dialog', `${addWord} → badge ${v3}`)
  const savedCl = (await (await fetch(BASE + '/api/vocab')).json()).words.find((w) => w.word === addWord)
  ok(
    Boolean(savedCl) && savedCl.meaning.length > 0 && savedCl.context?.sentence.length > 0 && savedCl.context?.url.includes('gcores') && savedCl.context?.title.length > 0,
    'classify vocab entry keeps meaning, sentence, title and url',
    JSON.stringify(savedCl?.context || {}).slice(0, 120),
  )
  await clickVisible(addSel)
  const v2 = await waitFor(`(() => {
    const c = document.getElementById('vocab-count')
    const b = document.querySelector(${JSON.stringify(addSel)})
    return c && c.textContent === '2' && b && !b.innerText.includes('已在生词本') ? c.textContent : null
  })()`, 8000)
  ok(v2 === '2' && !(await (await fetch(BASE + '/api/vocab')).json()).words.some((w) => w.word === addWord), 'remove from vocabulary book from the classify dialog', `${addWord} → badge ${v2}`)

  // locate the translated line: closes the dialog, highlights and focuses the line
  const locSel = '#cl-article-body [data-cl-locate]'
  const locIndex = await evaluate(`document.querySelector(${JSON.stringify(locSel)}).dataset.clLocate`)
  await clickVisible(locSel)
  const locInView = await waitFor(`(() => {
    const li = document.querySelector('#lines .line.is-located')
    if (!li) return null
    const r = li.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= window.innerHeight + 1 ? true : null
  })()`, 5000)
  await sleep(250)
  const loc = await evaluate(`(() => {
    const li = document.querySelector('#lines .line.is-located')
    return {
      dialogOpen: document.getElementById('classify-dialog').open,
      located: document.querySelectorAll('#lines .line.is-located').length,
      index: li?.dataset.index,
      focused: document.activeElement === li,
      live: document.getElementById('live').innerText,
    }
  })()`)
  console.log('  locate line:', JSON.stringify({ ...loc, expected: locIndex }))
  ok(
    locInView && !loc.dialogOpen && loc.located === 1 && loc.index === locIndex && loc.focused && /已定位到译文第 \d+ 行/.test(loc.live),
    'locate jumps to the translated line, highlights and focuses it, and closes the dialog',
    `line ${Number(loc.index) + 1}`,
  )

  // tabs: keyboard navigation + panels in sync
  await clickSelector('#classify-btn')
  await waitFor(`document.getElementById('classify-dialog').open && document.querySelectorAll('#cl-article-body details.cl-group').length > 0`, 8000)
  await evaluate(`document.getElementById('cl-tab-article').focus()`)
  await pressKey('ArrowRight', 39)
  await sleep(250)
  ok(
    await evaluate(`document.getElementById('cl-tab-library').getAttribute('aria-selected') === 'true' && !document.getElementById('cl-panel-library').hidden && document.getElementById('cl-panel-article').hidden && document.activeElement === document.getElementById('cl-tab-library')`),
    'classify tabs: ArrowRight selects the next tab, shows its panel and moves focus',
  )
  const libLoaded = await waitFor(`(() => { const n = document.querySelectorAll('#cl-lib-body .cl-lib-item').length; return n === 375 ? n : null })()`, 15000)
  ok(libLoaded === 375, 'library lists all 375 morphemes', String(libLoaded))
  const libInfo = await evaluate(`(() => ({
    total: document.getElementById('cl-library-total').textContent,
    count: document.getElementById('cl-lib-count').innerText,
    searchLabel: document.querySelector('label[for="cl-search"]')?.innerText || '',
    inSearch: !!document.getElementById('cl-search').closest('search'),
    first: document.querySelector('#cl-lib-body .cl-lib-item')?.innerText.replace(/\\s+/g, ' ').slice(0, 70),
  }))()`)
  ok(
    libInfo.total === '375' && /共 375 个词根词缀/.test(libInfo.count) && libInfo.searchLabel.length > 0 && libInfo.inSearch,
    'library header, count and labelled search control',
    libInfo.count,
  )
  await shot('20-classify-library')

  // library search: morpheme, Chinese gloss and reverse lookup through library words
  const search = async (value) => {
    await evaluate(`(() => { const i = document.getElementById('cl-search'); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await sleep(220)
    return evaluate(`(() => ({
      count: document.getElementById('cl-lib-count').innerText,
      items: [...document.querySelectorAll('#cl-lib-body .cl-lib-item')].map((x) => x.querySelector('.cl-form').innerText + ' ' + x.querySelector('.cl-role').innerText + ' ' + x.querySelector('.cl-gloss').innerText),
    }))()`)
  }
  const s1 = await search('discuss')
  ok(
    s1.items.length === 2 && /显示 2 \/ 375/.test(s1.count) && s1.items[0].startsWith('dis- 前缀') && s1.items[1].startsWith('cuss 词根'),
    'library search finds morphemes through a library word',
    JSON.stringify(s1.items),
  )
  const s2 = await search('否定')
  ok(
    s2.items.length > 0 && s2.items.some((x) => x.startsWith('un- 前缀')) && /显示 \d+ \/ 375/.test(s2.count),
    'library search matches Chinese glosses',
    `${s2.items.length} items · ${s2.items[0]}`,
  )
  await search('')

  // library role filter
  await clickVisible('#cl-lib-filters [data-cl-lib-role="suffix"]')
  await sleep(220)
  const s3 = await evaluate(`(() => ({
    pressed: [...document.querySelectorAll('#cl-lib-filters [data-cl-lib-role]')].map((b) => b.dataset.clLibRole + ':' + b.getAttribute('aria-pressed')).join(' '),
    count: document.getElementById('cl-lib-count').innerText,
    items: document.querySelectorAll('#cl-lib-body .cl-lib-item').length,
    roles: [...new Set([...document.querySelectorAll('#cl-lib-body .cl-role')].map((x) => x.innerText))],
  }))()`)
  ok(s3.pressed === 'all:false prefix:false root:false suffix:true' && s3.items === 55 && s3.roles.join(',') === '后缀' && /显示 55 \/ 375/.test(s3.count), 'library role filter shows only suffixes', JSON.stringify({ items: s3.items }))
  await clickVisible('#cl-lib-filters [data-cl-lib-role="all"]')
  await sleep(200)
  ok((await evaluate(`document.querySelectorAll('#cl-lib-body .cl-lib-item').length`)) === 375, 'library role filter "all" restores the list')

  // mark / unmark a morpheme as mastered from the library
  const libKey = await evaluate(`document.querySelector('#cl-lib-body [data-cl-master]').dataset.clMaster`)
  await clickVisible('#cl-lib-body [data-cl-master]')
  const m2 = await waitFor(`(() => {
    const b = document.querySelector('#cl-lib-body [data-cl-master]')
    if (!b || b.getAttribute('aria-pressed') !== 'true') return null
    return { key: b.dataset.clMaster, stored: JSON.parse(localStorage.getItem('shiye-classify-mastered') || '[]') }
  })()`, 5000)
  ok(m2 && m2.key === libKey && m2.stored.length === 2 && m2.stored.includes(libKey), 'mark a morpheme as mastered from the library', JSON.stringify(m2))
  await clickVisible('#cl-lib-body [data-cl-master="' + libKey + '"]')
  const libMasterSel = '#cl-lib-body [data-cl-master="' + libKey + '"]'
  const m3 = await waitFor(`(() => {
    const b = document.querySelector(${JSON.stringify(libMasterSel)})
    if (!b || b.getAttribute('aria-pressed') !== 'false') return null
    return JSON.parse(localStorage.getItem('shiye-classify-mastered') || '[]')
  })()`, 5000)
  ok(Array.isArray(m3) && m3.join(',') === masterKey, 'unmark a morpheme as mastered from the library', JSON.stringify(m3))

  // tabs: End / Home / wrap-around
  await evaluate(`document.getElementById('cl-tab-library').focus()`)
  await pressKey('End', 35)
  await sleep(250)
  ok(
    await evaluate(`document.getElementById('cl-tab-quiz').getAttribute('aria-selected') === 'true' && !document.getElementById('cl-panel-quiz').hidden && document.getElementById('cl-panel-library').hidden && document.activeElement === document.getElementById('cl-tab-quiz')`),
    'classify tabs: End jumps to the last tab',
  )
  await pressKey('Home', 36)
  await sleep(200)
  await pressKey('ArrowLeft', 37)
  await sleep(200)
  ok(
    await evaluate(`document.getElementById('cl-tab-quiz').getAttribute('aria-selected') === 'true' && document.getElementById('cl-panel-article').hidden && document.getElementById('cl-panel-quiz').hidden === false`),
    'classify tabs: Home and ArrowLeft wrap around',
  )

  // flash cards
  await clickVisible('#cl-tab-flash')
  const f1 = await waitFor(`(() => {
    const top = document.querySelector('#cl-flash-body .cl-count')
    const card = document.querySelector('#cl-flash-body .cl-flash-card')
    if (!top || !card) return null
    return {
      top: top.innerText,
      form: card.querySelector('.cl-flash-form')?.innerText,
      prompt: card.querySelector('.cl-flash-prompt')?.innerText,
      glossHidden: !card.querySelector('.cl-flash-gloss'),
      buttons: [...document.querySelectorAll('#cl-flash-body .cl-flash-actions button')].map((b) => b.innerText),
      focus: document.activeElement?.id,
    }
  })()`, 8000)
  ok(
    f1 && f1.top === '第 1 / 374 张 · 已掌握 1 / 375' && f1.glossHidden && f1.prompt === '它表示什么意思？' && f1.buttons.join(',') === '显示答案' && f1.focus === 'cl-tab-flash',
    'flash card asks for recall before revealing',
    JSON.stringify({ top: f1?.top, form: f1?.form }),
  )
  await shot('21-classify-flash')
  await clickSelector('#cl-flash-body [data-cl-flash-reveal]')
  const f2 = await waitFor(`(() => {
    const card = document.querySelector('#cl-flash-body .cl-flash-card')
    const g = card?.querySelector('.cl-flash-gloss')
    if (!g) return null
    return {
      form: card.querySelector('.cl-flash-form')?.innerText,
      gloss: g.innerText,
      examples: card.querySelector('.cl-flash-examples')?.innerText || '',
      buttons: [...document.querySelectorAll('#cl-flash-body .cl-flash-actions button')].map((b) => b.innerText),
      focus: document.activeElement?.innerText,
    }
  })()`, 5000)
  ok(
    f2 && f2.form === f1.form && f2.gloss.length > 0 && f2.examples.includes('例词') && f2.buttons.join(',') === '再想想,认识了' && f2.focus === '认识了',
    'flash card reveals gloss and examples',
    JSON.stringify({ form: f2?.form, gloss: f2?.gloss }),
  )
  await clickSelector('#cl-flash-body [data-cl-flash-know]')
  const f3 = await waitFor(`(() => {
    const top = document.querySelector('#cl-flash-body .cl-count')
    const g = document.querySelector('#cl-flash-body .cl-flash-gloss')
    const stored = JSON.parse(localStorage.getItem('shiye-classify-mastered') || '[]')
    return top && !g && stored.length === 2 ? { top: top.innerText, form: document.querySelector('#cl-flash-body .cl-flash-form')?.innerText, stored } : null
  })()`, 5000)
  ok(f3 && f3.top === '第 1 / 373 张 · 已掌握 2 / 375' && f3.form !== f1.form, 'flash "认识了" masters the card, drops it from the deck and shows the next', JSON.stringify({ top: f3?.top, stored: f3?.stored }))
  await clickSelector('#cl-flash-body [data-cl-flash-reveal]')
  await waitFor(`!!document.querySelector('#cl-flash-body .cl-flash-gloss')`, 4000)
  await clickSelector('#cl-flash-body [data-cl-flash-skip]')
  const f4 = await waitFor(`(() => {
    const top = document.querySelector('#cl-flash-body .cl-count')
    const g = document.querySelector('#cl-flash-body .cl-flash-gloss')
    return top && !g ? top.innerText : null
  })()`, 4000)
  ok(f4 === '第 2 / 373 张 · 已掌握 2 / 375', 'flash "再想想" skips to the next card without mastering', String(f4))

  // quiz
  await clickVisible('#cl-tab-quiz')
  const q1 = await waitFor(`(() => {
    const opts = document.querySelectorAll('#cl-quiz-body .cl-option')
    const prompt = document.querySelector('#cl-quiz-body .cl-quiz-prompt')
    if (opts.length !== 4 || !prompt) return null
    return {
      prompt: prompt.innerText,
      options: [...opts].map((b) => b.innerText.replace(/\\s+/g, ' ')),
      disabled: [...opts].some((b) => b.disabled),
      feedback: document.querySelector('#cl-quiz-body .cl-quiz-feedback')?.innerText || '',
      count: document.querySelector('#cl-quiz-body .cl-count')?.innerText,
      focus: document.activeElement?.id,
    }
  })()`, 8000)
  ok(
    q1 && q1.options.length === 4 && !q1.disabled && q1.feedback === '' && q1.count === '累计答对 0 / 0 题' && /^A /.test(q1.options[0]) && q1.focus === 'cl-tab-quiz',
    'quiz shows a question with four options and zero stats',
    JSON.stringify({ prompt: q1?.prompt, count: q1?.count }),
  )
  await shot('22-classify-quiz')
  await clickSelector('#cl-quiz-body [data-cl-quiz-answer="0"]')
  const q2 = await waitFor(`(() => {
    const opts = [...document.querySelectorAll('#cl-quiz-body .cl-option')]
    const fb = document.querySelector('#cl-quiz-body .cl-quiz-feedback')
    if (!fb || !fb.innerText) return null
    return {
      cls: opts.map((b) => b.className),
      disabled: opts.every((b) => b.disabled),
      feedback: fb.innerText,
      role: fb.getAttribute('role'),
      stored: JSON.parse(localStorage.getItem('shiye-classify-quiz') || '{}'),
      count: document.querySelector('#cl-quiz-body .cl-count')?.innerText,
      focus: document.activeElement?.innerText,
    }
  })()`, 5000)
  const q2ok = q2 && q2.cls[0].includes('is-correct')
  ok(
    q2 && q2.cls.filter((c) => c.includes('is-correct')).length === 1 && q2.cls.filter((c) => c.includes('is-wrong')).length === (q2ok ? 0 : 1) &&
      q2.disabled && q2.role === 'status' && q2.stored.answered === 1 && q2.stored.correct === (q2ok ? 1 : 0) && q2.focus === '下一题' &&
      /^(答对了！|答错了。正确答案是)/.test(q2.feedback),
    'quiz marks the answer, announces feedback through a status region and stores stats',
    JSON.stringify({ count: q2?.count, stored: q2?.stored }),
  )
  await clickSelector('#cl-quiz-body [data-cl-quiz-next]')
  const q3 = await waitFor(`(() => {
    const opts = [...document.querySelectorAll('#cl-quiz-body .cl-option')]
    const fb = document.querySelector('#cl-quiz-body .cl-quiz-feedback')
    if (opts.length !== 4 || opts.some((b) => b.disabled)) return null
    return {
      prompt: document.querySelector('#cl-quiz-body .cl-quiz-prompt')?.innerText,
      feedback: fb?.innerText || '',
      focus: document.activeElement?.dataset?.clQuizAnswer,
      count: document.querySelector('#cl-quiz-body .cl-count')?.innerText,
    }
  })()`, 5000)
  ok(
    q3 && q3.prompt !== q1.prompt && q3.feedback === '' && q3.focus === '0' && /累计答对 [01] \/ 1 题/.test(q3.count),
    'quiz "下一题" resets the options and focuses the first one',
    JSON.stringify({ count: q3?.count }),
  )
  await clickSelector('#cl-quiz-body [data-cl-quiz-answer="1"]')
  await waitFor(`(() => { const fb = document.querySelector('#cl-quiz-body .cl-quiz-feedback'); return fb && fb.innerText ? true : null })()`, 5000)
  const q4 = await evaluate(`(() => ({ stored: JSON.parse(localStorage.getItem('shiye-classify-quiz') || '{}'), count: document.querySelector('#cl-quiz-body .cl-count')?.innerText }))()`)
  ok(
    q4.stored.answered === 2 && q4.stored.correct >= q2.stored.correct && q4.stored.correct <= 2 && /累计答对 \d \/ 2 题/.test(q4.count),
    'quiz stats accumulate in localStorage',
    JSON.stringify(q4),
  )
  await clickSelector('#cl-quiz-body [data-cl-quiz-reset]')
  const q5 = await waitFor(`(() => {
    const c = document.querySelector('#cl-quiz-body .cl-count')?.innerText
    return c === '累计答对 0 / 0 题' ? JSON.parse(localStorage.getItem('shiye-classify-quiz') || '{}') : null
  })()`, 5000)
  ok(q5 && q5.answered === 0 && q5.correct === 0, 'quiz stats can be reset', JSON.stringify(q5))

  // close: close button returns focus to the trigger, Escape and light dismiss (backdrop click) close too
  await clickSelector('#classify-close')
  await sleep(300)
  ok(
    !(await evaluate(`document.getElementById('classify-dialog').open`)) && (await evaluate(`document.activeElement === document.getElementById('classify-btn')`)),
    'classify close button closes the dialog and returns focus to its trigger',
  )
  await clickSelector('#classify-btn')
  await waitFor(`document.getElementById('classify-dialog').open`, 3000)
  await sleep(200)
  await pressKey('Escape', 27)
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('classify-dialog').open`)), 'Escape closes the classify dialog')
  await clickSelector('#classify-btn')
  await waitFor(`document.getElementById('classify-dialog').open`, 3000)
  await sleep(250)
  await clickAt(12, 12)
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('classify-dialog').open`)), 'light dismiss (backdrop click) closes the classify dialog')

  // ---- long press on a word (touch) opens the card too ----
  const lpWord = await evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[2]
    const node = [...p.childNodes].find((n) => n.nodeType === 3 && /[A-Za-z]{6,}/.test(n.textContent))
    const m = /[A-Za-z]{6,}/.exec(node.textContent)
    const r = document.createRange()
    r.setStart(node, m.index)
    r.setEnd(node, m.index + m[0].length)
    const b = r.getBoundingClientRect()
    window.scrollTo({ top: Math.max(0, window.scrollY + b.top - window.innerHeight / 2), behavior: 'instant' })
    const b2 = r.getBoundingClientRect()
    p.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 9, clientX: b2.left + b2.width / 2, clientY: b2.top + b2.height / 2 }))
    return m[0]
  })()`)
  await sleep(700)
  const lpCard = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.matches(':popover-open')) return null
    const m = document.getElementById('wp-meaning').innerText.trim()
    if (!m || m.includes('查询中')) return null
    return { word: document.getElementById('wp-word').innerText, meaning: m }
  })()`, 15000)
  ok(lpCard && lpCard.word.toLowerCase() === lpWord.toLowerCase(), 'long press opens word card', `${lpWord} -> ${JSON.stringify(lpCard)}`)
  await evaluate(`document.querySelectorAll('#lines .line .line-en')[2].dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 9 }))`)

  // Esc closes the card and clears the highlight
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)), 'Escape closes word card')
  ok(!(await evaluate(`typeof CSS !== 'undefined' && !!CSS.highlights && CSS.highlights.has('word-lookup')`)), 'highlight cleared on close')

  // word card: root & affix breakdown for a word in the cigen library that the article contains
  // ("divided" → 原形 divide, di- + vide). The article's translation changes between runs, so the word is
  // looked up through the API; a word whose base form differs from the word as written is preferred.
  const rwPick = await evaluate(`(async () => {
    const lines = [...document.querySelectorAll('#lines .line .line-en')]
    const seen = new Set()
    let fallback = null
    const post = async (path, body) => (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()
    for (let li = 0; li < lines.length; li++) {
      for (const n of lines[li].childNodes) {
        if (n.nodeType !== 3) continue
        for (const m of n.textContent.matchAll(/[A-Za-z]{4,}/g)) {
          const w = m[0].toLowerCase()
          if (seen.has(w)) continue
          seen.add(w)
          const lk = await (await fetch('/api/roots/lookup?word=' + encodeURIComponent(w))).json()
          if (!lk.entry || lk.entry.components.length < 2) continue
          const wd = await post('/api/word', { word: w, dictOnly: true })
          if (wd.source !== 'dict' || wd.base !== lk.base) continue
          const cand = { word: m[0], line: li, base: lk.base, inflected: wd.base !== w, components: lk.entry.components }
          if (cand.inflected) return cand
          fallback = fallback || cand
        }
      }
    }
    return fallback
  })()`)
  ok(!!rwPick, 'found a library word in the article', rwPick ? `${rwPick.word} → ${rwPick.base}` : '')
  const rw = await evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[${rwPick.line}]
    for (const n of p.childNodes) {
      if (n.nodeType !== 3) continue
      const m = new RegExp('\\\\b' + ${JSON.stringify(rwPick.word)} + '\\\\b', 'i').exec(n.textContent)
      if (!m) continue
      const r = document.createRange()
      r.setStart(n, m.index)
      r.setEnd(n, m.index + m[0].length)
      window.scrollTo({ top: Math.max(0, window.scrollY + r.getBoundingClientRect().top - window.innerHeight / 2), behavior: 'instant' })
      const b = r.getBoundingClientRect()
      return { word: m[0], x: b.left + b.width / 2, y: b.top + b.height / 2 }
    }
    return null
  })()`)
  // the touch long-press above suppresses the synthetic click for a short while
  await sleep(500)
  await clickAt(rw.x, rw.y)
  const rCard = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.matches(':popover-open')) return null
    const r = document.getElementById('wp-roots')
    if (r.hidden) return null
    return {
      word: document.getElementById('wp-word').innerText,
      title: r.querySelector('.wp-section-title')?.innerText || '',
      roots: [...document.querySelectorAll('#wp-root-list .wp-root')].map((li) => li.innerText.replace(/\\s+/g, ' ')),
    }
  })()`, 15000)
  console.log('  word roots:', JSON.stringify(rCard))
  const rwExpected = rwPick.components.map((c) => `${formOf(c)} ${roleLabel[c.role] || '词素'}`)
  ok(
    rCard && rCard.word.toLowerCase() === rwPick.word.toLowerCase() && rCard.title === (rwPick.inflected ? `词根词缀 · 原形 ${rwPick.base}` : '词根词缀') && rCard.roots.length === rwExpected.length && rwExpected.every((t, i) => rCard.roots[i].startsWith(t)),
    'word card shows the root & affix breakdown with the base form',
    `${rCard?.word}: ${rCard?.title} · ${rCard?.roots?.join(' / ')}`,
  )
  await shot('09b-word-card-roots')
  await pressKey('Escape', 27)
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)), 'Escape closes the root breakdown card')

  // word card: an inflected word with a second dictionary batch ("starkly" → 原形 stark, 6 sentences).
  // Picked from the article for the same reason as above: it resolves to another headword and has 3 more examples.
  const swPick = await evaluate(`(async () => {
    const lines = [...document.querySelectorAll('#lines .line .line-en')]
    const seen = new Set()
    const post = async (path, body) => (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()
    for (let li = 0; li < lines.length; li++) {
      for (const n of lines[li].childNodes) {
        if (n.nodeType !== 3) continue
        for (const m of n.textContent.matchAll(/[A-Za-z]{5,}/g)) {
          const w = m[0].toLowerCase()
          if (seen.has(w)) continue
          seen.add(w)
          const wd = await post('/api/word', { word: w, dictOnly: true })
          if (wd.source === 'dict' && wd.base && wd.base !== w && (wd.exRemaining || 0) >= 3 && (wd.phrases || []).length >= 1) {
            return { word: m[0], line: li, base: wd.base, books: wd.books || [], phrase: wd.phrases[0].phrase }
          }
        }
      }
    }
    return null
  })()`)
  ok(!!swPick, 'found an inflected dictionary word with two example batches in the article', swPick ? `${swPick.word} → ${swPick.base}` : '')
  const sw = await evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[${swPick.line}]
    for (const n of p.childNodes) {
      if (n.nodeType !== 3) continue
      const m = new RegExp('\\\\b' + ${JSON.stringify(swPick.word)} + '\\\\b', 'i').exec(n.textContent)
      if (!m) continue
      const r = document.createRange()
      r.setStart(n, m.index)
      r.setEnd(n, m.index + m[0].length)
      window.scrollTo({ top: Math.max(0, window.scrollY + r.getBoundingClientRect().top - window.innerHeight / 2), behavior: 'instant' })
      const b = r.getBoundingClientRect()
      return { word: m[0], x: b.left + b.width / 2, y: b.top + b.height / 2 }
    }
    return null
  })()`)
  await sleep(500)
  await clickAt(sw.x, sw.y)
  const sCard = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.matches(':popover-open')) return null
    const m = document.getElementById('wp-meaning').innerText.trim()
    if (!m || m.includes('查询中')) return null
    return {
      word: document.getElementById('wp-word').innerText,
      source: document.getElementById('wp-source').innerText,
      phrases: [...document.querySelectorAll('#wp-phrase-list .wp-phrase')].map((li) => li.innerText.replace(/\\s+/g, ' ')),
      hint: document.getElementById('wp-examples-hint').innerText,
      examples: [...document.querySelectorAll('#wp-example-list .ex-item')].map((li) => li.dataset.exEn),
      btn: document.getElementById('wp-examples-btn').innerText,
    }
  })()`, 15000)
  console.log('  dictionary card:', JSON.stringify(sCard))
  const swSource = '离线词典 · 原形 ' + swPick.base + (swPick.books.length ? ' · ' + swPick.books.join(' / ') : '')
  ok(
    sCard && sCard.word.toLowerCase() === swPick.word.toLowerCase() && sCard.source === swSource && sCard.phrases.length >= 1 && sCard.phrases[0].toLowerCase().includes(swPick.base.toLowerCase()) && sCard.examples.length === 3 && sCard.hint.startsWith('离线词典') && sCard.btn === '换一批例句',
    'inflected word resolves to its dictionary headword (原形 + book + phrases + first batch)',
    `${sCard?.source} · ${sCard?.phrases?.join(' / ')}`,
  )
  await shot('09c-word-card-dictionary')
  // the card is taller than the popover: scroll the button into view before clicking it
  await clickVisible('#wp-examples-btn')
  const nextBatch = await waitFor(`(() => {
    const btn = document.getElementById('wp-examples-btn')
    if (btn.disabled || btn.innerText !== '换一批例句') return null
    const ex = [...document.querySelectorAll('#wp-example-list .ex-item')].map((li) => li.dataset.exEn)
    const first = ${JSON.stringify(sCard.examples)}
    return ex.length === 3 && ex.every((e) => !first.includes(e)) && document.getElementById('wp-examples-hint').innerText.startsWith('离线词典') ? ex : null
  })()`, 15000)
  ok(
    nextBatch && nextBatch.length === 3 && nextBatch.every((e) => !sCard.examples.includes(e)),
    '换一批 walks to the next dictionary batch',
    nextBatch?.map((e) => e.slice(0, 28)).join(' / '),
  )
  await pressKey('Escape', 27)
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)), 'Escape closes the dictionary card')
  await evaluate(`window.scrollTo(0, 0)`)
  await sleep(300)

  // play from the first line with a real mouse click (user gesture)
  await clickSelector('#play-btn')
  s = await waitStatus((t) => t.startsWith('正在朗读'), 20000)
  ok(s.startsWith('正在朗读'), 'playback started', s)
  await sleep(1600)
  const playing = await evaluate(`(() => ({
    status: document.getElementById('reader-status').innerText,
    active: [...document.querySelectorAll('#lines .line')].findIndex(li => li.classList.contains('is-active')),
    label: document.querySelector('#play-btn .play-label').innerText,
  }))()`)
  console.log('  playback:', JSON.stringify(playing))
  ok(playing.active >= 0, 'active line highlighted', String(playing.active))
  ok(playing.label === '停止阅读', 'button switched to stop')
  await shot('04-doc-playing')

  await clickSelector('#play-btn')
  await sleep(400)
  s = await status()
  ok(s.includes('已停止朗读'), 'playback stopped', s)

  // switch voice and play again: open the themed voice menu, check it, pick Edwin
  await clickVisible('#voice-btn')
  await sleep(250)
  const vMenu = await evaluate(`(() => {
    const menu = document.getElementById('voice-menu')
    const m = menu.getBoundingClientRect()
    return {
      open: menu.matches(':popover-open'),
      expanded: document.getElementById('voice-btn').getAttribute('aria-expanded'),
      options: menu.querySelectorAll('[role="option"]').length,
      selected: menu.querySelector('[role="option"][aria-selected="true"]')?.dataset.voice || '',
      inView: m.left >= 0 && m.top >= 0 && m.right <= document.documentElement.clientWidth && m.bottom <= window.innerHeight,
    }
  })()`)
  console.log('  voice menu:', JSON.stringify(vMenu))
  ok(vMenu.open && vMenu.expanded === 'true' && vMenu.options === 10 && vMenu.selected === 'heart' && vMenu.inView, 'voice picker: themed popover menu opens in view with the current voice checked', `${vMenu.options} options`)
  await shot('04b-voice-menu')
  await clickVisible('#voice-opt-edwin')
  await sleep(250)
  const vPicked = await evaluate(`({ name: document.getElementById('voice-name').innerText, open: document.getElementById('voice-menu').matches(':popover-open'), expanded: document.getElementById('voice-btn').getAttribute('aria-expanded') })`)
  ok(vPicked.name === 'Edwin' && !vPicked.open && vPicked.expanded === 'false', 'picking a voice closes the menu and shows it on the pill', vPicked.name)
  await clickSelector('#play-btn')
  s = await waitStatus((t) => t.startsWith('正在朗读'), 20000)
  ok(s.includes('Edwin'), 'edwin voice playing', s)
  await sleep(700)
  ok((await evaluate(`[...document.querySelectorAll('#lines .line')].some(li => li.classList.contains('is-active'))`)), 'edwin active line')
  await clickSelector('#play-btn')
  await sleep(300)

  // dark document
  await clickSelector('#theme-toggle')
  await sleep(300)
  await shot('05-doc-dark')

  // back to hero
  await clickSelector('#back-btn')
  await sleep(400)
  ok(!(await evaluate(`document.getElementById('view-hero').hidden`)), 'back to hero')
  ok((await evaluate(`document.getElementById('view-doc').hidden`)), 'doc hidden after back')
  ok(
    (await evaluate(`document.getElementById('classify-btn').disabled && document.getElementById('classify-badge').hidden && document.querySelectorAll('#lines .line.is-located').length === 0`)),
    'classify state resets when leaving the article',
  )

  // ---- e-books: import an EPUB into the local shelf, read it with foliate-js, look up a word ----
  // Simulate iOS 16.6 WebKit (no Object.groupBy / Map.groupBy): loading books.js must install
  // the fallbacks foliate-js's epub.js needs while parsing package metadata.
  const groupByFallback = await evaluate(`(async () => {
    delete Object.groupBy
    delete Map.groupBy
    try {
      await import('/books.js?fallback-test=' + Date.now())
      const g = Object.groupBy(['a', 'bb', 'cc', 'ddd'], (s) => s.length)
      const m = Map.groupBy([1, 2, 3, 4], (n) => (n % 2 ? 'odd' : 'even'))
      return {
        og: typeof Object.groupBy, mg: typeof Map.groupBy, proto: Object.getPrototypeOf(g) === null,
        even: g[2], odd: g[1], mOdd: m.get('odd'), mEven: m.get('even'),
      }
    } catch (e) {
      return { error: String(e) }
    }
  })()`)
  console.log('  groupBy fallback:', JSON.stringify(groupByFallback))
  ok(
    groupByFallback.og === 'function' && groupByFallback.mg === 'function' && groupByFallback.proto &&
      groupByFallback.even?.join() === 'bb,cc' && groupByFallback.odd?.join() === 'a' &&
      groupByFallback.mOdd?.join() === '1,3' && groupByFallback.mEven?.join() === '2,4',
    'books: Object.groupBy / Map.groupBy fallbacks are installed when WebKit lacks them (iOS 16.6)',
    JSON.stringify(groupByFallback),
  )

  await clickSelector('#books-btn')
  const shelfOpen = await waitFor(`(() => {
    const d = document.getElementById('books-dialog')
    if (!d.open) return null
    const e = document.getElementById('books-empty')
    if (e.hidden || e.innerText === '正在读取书架…') return null
    return { empty: e.innerText, items: document.querySelectorAll('#books-list .book-item').length, count: document.getElementById('books-count-text').innerText }
  })()`, 8000)
  ok(shelfOpen && shelfOpen.items === 0 && /还没有电子书/.test(shelfOpen.empty) && shelfOpen.count === '', 'books: the top-bar button opens the local shelf (empty at first)', JSON.stringify(shelfOpen))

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
  const bookListed = await waitFor(`(() => {
    const item = document.querySelector('#books-list .book-item')
    if (!item) return null
    return {
      title: item.querySelector('.history-item-title').innerText,
      meta: item.querySelector('.history-item-meta').innerText,
      status: document.getElementById('books-status').innerText,
      count: document.getElementById('books-count-text').innerText,
    }
  })()`, 15000)
  console.log('  book imported:', JSON.stringify(bookListed))
  ok(
    bookListed && bookListed.title === 'The Little Garden' && /Ada Writer/.test(bookListed.meta) && /EPUB/.test(bookListed.meta) &&
      /已导入 1 本电子书/.test(bookListed.status) && bookListed.count === '1 本',
    'books: importing an EPUB stores it with its title, author and format',
    JSON.stringify(bookListed),
  )

  await clickSelector('#books-list .book-item .history-open')
  const bookOpened = await waitFor(`(() => {
    if (document.getElementById('view-book').hidden) return null
    const v = document.querySelector('#book-stage foliate-view')
    if (!v || !v.book) return null
    const c = v.renderer?.getContents?.()[0]
    const text = c?.doc?.body?.innerText || ''
    if (text.length < 200) return null
    return {
      title: document.getElementById('book-title').innerText,
      meta: document.getElementById('book-meta').innerText,
      loading: !document.getElementById('book-loading').hidden,
      toc: !document.getElementById('book-toc-btn').hidden,
      tocCount: document.getElementById('book-toc-count').innerText,
      dialogClosed: !document.getElementById('books-dialog').open,
      heroHidden: document.getElementById('view-hero').hidden,
      docHidden: document.getElementById('view-doc').hidden,
      query: location.search,
      len: text.length,
      script: Boolean(window.__bookScriptRan),
      scriptTags: c.doc.querySelectorAll('script').length,
      onclick: c.doc.querySelector('p')?.hasAttribute('onclick') || false,
    }
  })()`, 20000)
  console.log('  book opened:', JSON.stringify(bookOpened))
  ok(
    bookOpened && bookOpened.title === 'The Little Garden' && /Ada Writer/.test(bookOpened.meta) && !bookOpened.loading &&
      bookOpened.toc && bookOpened.tocCount === '2' && bookOpened.dialogClosed && bookOpened.heroHidden && bookOpened.docHidden &&
      /^\?book=/.test(bookOpened.query),
    'books: the EPUB renders in foliate-view with title, metadata, table of contents and ?book= in the URL',
    JSON.stringify(bookOpened),
  )
  ok(
    bookOpened && !bookOpened.script && bookOpened.scriptTags === 0 && !bookOpened.onclick,
    'books: scripts and inline event handlers are stripped from book markup',
    JSON.stringify({ script: bookOpened?.script, tags: bookOpened?.scriptTags, onclick: bookOpened?.onclick }),
  )

  // the book follows the app theme (currently dark) and re-styles live when the theme is toggled
  const bookBg = () => evaluate(`(() => {
    const v = document.querySelector('#book-stage foliate-view')
    const doc = v.renderer.getContents()[0].doc
    const cs = doc.defaultView.getComputedStyle(doc.body)
    return { bg: cs.backgroundColor, color: cs.color }
  })()`)
  const darkBg = await bookBg()
  await clickSelector('#theme-toggle')
  await sleep(400)
  const lightBg = await bookBg()
  await clickSelector('#theme-toggle')
  await sleep(400)
  const darkBg2 = await bookBg()
  const lum = (rgb) => {
    const m = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(rgb) || []
    return Number(m[1]) + Number(m[2]) + Number(m[3])
  }
  console.log('  book theme:', JSON.stringify({ darkBg, lightBg, darkBg2 }))
  ok(lum(darkBg.bg) < 200 && lum(lightBg.bg) > 600 && darkBg2.bg === darkBg.bg, 'books: the reading view follows the theme and re-styles live', `${darkBg.bg} → ${lightBg.bg} → ${darkBg2.bg}`)

  const bookWord = await evaluate(`(() => {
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
      return { x, y, word: m[0], frame: [Math.round(fr.left), Math.round(fr.top)] }
    }
    return null
  })()`)
  ok(!!bookWord, 'books: found a dictionary word inside the rendered chapter', JSON.stringify(bookWord))
  if (bookWord) {
    await clickAt(bookWord.x, bookWord.y)
    const bCard = await waitFor(`(() => {
      const p = document.getElementById('word-pop')
      if (!(p.matches(':popover-open') || p.classList.contains('is-open'))) return null
      const m = document.getElementById('wp-meaning').innerText.trim()
      const source = document.getElementById('wp-source').innerText.trim()
      if (!m || m.includes('查询中') || !source) return null
      const r = p.getBoundingClientRect()
      return {
        word: document.getElementById('wp-word').innerText, meaning: m.slice(0, 40),
        source,
        left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom),
        vw: document.documentElement.clientWidth, vh: window.innerHeight,
      }
    })()`, 15000)
    console.log('  book word card:', JSON.stringify(bCard))
    ok(bCard && bCard.word.toLowerCase() === 'recent' && bCard.meaning.length > 0 && /离线词典/.test(bCard.source), 'books: tapping a word in the book opens the word card with dictionary data', JSON.stringify(bCard))
    ok(
      bCard && bCard.left >= 0 && bCard.right <= bCard.vw + 0.5 && bCard.top >= 0 && bCard.bottom <= bCard.vh + 0.5 &&
        bCard.left <= bookWord.x && bookWord.x <= bCard.right && bCard.top >= bookWord.y - 400 && bCard.top <= bookWord.y + 120,
      'books: the word card is positioned next to the word inside the iframe (iframe offset applied)',
      `${bCard?.left},${bCard?.top} vs word ${Math.round(bookWord.x)},${Math.round(bookWord.y)}`,
    )
    await evaluate(`document.getElementById('wp-close').click()`)
    await sleep(200)
  }

  await clickSelector('#book-toc-btn')
  const bToc = await waitFor(`(() => {
    const d = document.getElementById('book-toc-dialog')
    if (!d.open) return null
    const items = [...d.querySelectorAll('#book-toc-list .nav-open')].map((b) => b.innerText)
    return items.length ? { items, sub: document.getElementById('book-toc-sub').innerText, emptyHidden: document.getElementById('book-toc-empty').hidden } : null
  })()`, 5000)
  console.log('  book toc:', JSON.stringify(bToc))
  ok(bToc && bToc.items.join('|') === 'Chapter One|Chapter Two' && /2 章/.test(bToc.sub) && bToc.emptyHidden, 'books: the contents dialog lists both chapters', JSON.stringify(bToc))
  await clickSelector('#book-toc-list .nav-item:nth-child(2) .nav-open')
  const bCh2 = await waitFor(`(() => {
    const v = document.querySelector('#book-stage foliate-view')
    const t = v.renderer.getContents()[0]?.doc?.body?.innerText || ''
    return !document.getElementById('book-toc-dialog').open && t.includes('Second chapter begins') ? t.slice(0, 60) : null
  })()`, 10000)
  ok(!!bCh2, 'books: picking a chapter in the contents jumps to it', String(bCh2))

  const bBefore = await evaluate(`Number(document.getElementById('book-progress').value)`)
  await clickSelector('#book-next')
  const bNext = await waitFor(`(() => { const v = Number(document.getElementById('book-progress').value); return v > ${bBefore} ? v : null })()`, 5000)
  await sleep(600)
  await clickSelector('#book-prev')
  const bPrev = await waitFor(`(() => { const v = Number(document.getElementById('book-progress').value); return v < ${bNext ?? bBefore} - 0.005 ? v : null })()`, 5000)
  console.log('  book pages:', bBefore, bNext, bPrev)
  ok(bNext && bNext > bBefore && bPrev && bPrev <= bNext, 'books: next / previous page buttons turn the page and update progress', `${bBefore} → ${bNext} → ${bPrev}`)

  await sleep(900)
  await evaluate(`(() => { const i = document.getElementById('book-progress'); i.value = '0.5'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const bHalf = await waitFor(`(() => {
    const v = Number(document.getElementById('book-progress').value)
    const p = parseInt(document.getElementById('book-percent').innerText, 10)
    const view = document.querySelector('#book-stage foliate-view')
    const t = view?.renderer?.getContents?.()[0]?.doc?.body?.innerText || ''
    return Math.abs(v - 0.5) < 0.03 && Math.abs(p - 50) <= 3 && /Chapter One/.test(t) && !/Second chapter begins/.test(t)
      ? { v, p, head: t.slice(0, 30) } : null
  })()`, 10000)
  ok(!!bHalf, 'books: the progress slider jumps to a fraction of the book', JSON.stringify(bHalf))

  const bKeyBefore = await evaluate(`Number(document.getElementById('book-progress').value)`)
  await pressKey('ArrowRight', 39)
  const bKey = await waitFor(`(() => { const v = Number(document.getElementById('book-progress').value); return v > ${bKeyBefore} + 0.005 ? v : null })()`, 8000)
  ok(!!bKey, 'books: ArrowRight turns to the next page', `${bKeyBefore} → ${bKey}`)
  await sleep(900)
  const savedPct = await evaluate(`Number(document.getElementById('book-progress').value)`)

  await clickSelector('#book-back')
  const shelfBack = await waitFor(`(() => {
    const d = document.getElementById('books-dialog')
    if (!d.open || !document.getElementById('view-book').hidden) return null
    const item = document.querySelector('#books-list .book-item')
    if (!item) return null
    return {
      meta: item.querySelector('.history-item-meta').innerText,
      hero: !document.getElementById('view-hero').hidden,
      doc: document.getElementById('view-doc').hidden,
      query: location.search,
    }
  })()`, 8000)
  console.log('  shelf after back:', JSON.stringify(shelfBack))
  ok(shelfBack && shelfBack.hero && shelfBack.doc && shelfBack.query === '' && /已读/.test(shelfBack.meta), 'books: back saves progress, returns to the shelf and clears ?book=', JSON.stringify(shelfBack))

  await clickSelector('#books-list .book-item .history-open')
  const bookReopened = await waitFor(`(() => {
    if (document.getElementById('view-book').hidden) return null
    const v = document.querySelector('#book-stage foliate-view')
    if (!v || !v.book || !document.getElementById('book-loading').hidden) return null
    const c = v.renderer?.getContents?.()[0]
    if (!c) return null
    return { pct: Number(document.getElementById('book-progress').value), percent: document.getElementById('book-percent').innerText, text: (c.doc.body.innerText || '').slice(0, 50) }
  })()`, 15000)
  console.log('  book reopened:', JSON.stringify({ ...bookReopened, savedPct }))
  ok(bookReopened && Math.abs(bookReopened.pct - savedPct) < 0.03, 'books: reopening restores the saved position', `${savedPct} → ${bookReopened?.pct}`)

  await clickSelector('#book-back')
  await waitFor(`document.getElementById('books-dialog')?.open && document.querySelectorAll('#books-list .book-item').length === 1`, 8000)
  await clickSelector('#books-list .book-item .history-remove')
  const bookGone = await waitFor(`(() => {
    const e = document.getElementById('books-empty')
    return document.querySelectorAll('#books-list .book-item').length === 0 && !e.hidden && e.innerText !== '正在读取书架…'
      ? { text: e.innerText, count: document.getElementById('books-count-text').innerText }
      : null
  })()`, 8000)
  ok(bookGone && /还没有电子书/.test(bookGone.text) && bookGone.count === '', 'books: deleting removes the book from the shelf', JSON.stringify(bookGone))
  await clickSelector('#books-close')
  await sleep(250)
  ok(!(await evaluate(`document.getElementById('books-dialog').open`)) && !(await evaluate(`document.getElementById('view-hero').hidden`)), 'books: the shelf dialog closes back to the hero')

  // mobile
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Page.navigate', { url: BASE + '/' })
  await sleep(1200)
  await shot('06-hero-mobile')
  await clickSelector('.chip[data-url*="gcores"]')
  s = await waitStatus((t) => t.includes('翻译完成') || t.includes('已缓存'), 30000)
  await sleep(300)
  await shot('07-doc-mobile')
  const overflow = await evaluate(`document.documentElement.scrollWidth > document.documentElement.clientWidth + 1`)
  ok(!overflow, 'no horizontal overflow on mobile')

  // mobile: the top bar is icon-only for subscriptions and the vocabulary book (no text labels) and fits on one row
  const topbarInfo = () => evaluate(`(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) } }
    const text = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && !n.classList.contains('vocab-count'))).map((n) => n.textContent.trim()).join('')
    const subs = document.getElementById('subs-btn')
    const books = document.getElementById('books-btn')
    const vocab = document.getElementById('vocab-btn')
    const buttons = ['settings-btn', 'subs-btn', 'books-btn', 'vocab-btn', 'theme-toggle'].map((id) => ({ id, ...rect(document.getElementById(id)) }))
    return {
      subsText: text(subs),
      booksText: text(books),
      vocabText: text(vocab),
      subsIcons: subs.querySelectorAll('svg').length,
      booksIcons: books.querySelectorAll('svg').length,
      vocabIcons: vocab.querySelectorAll('svg').length,
      subsLabel: subs.getAttribute('aria-label'),
      booksLabel: books.getAttribute('aria-label'),
      vocabLabel: vocab.getAttribute('aria-label'),
      subsTitle: subs.title,
      booksTitle: books.title,
      vocabTitle: vocab.title,
      buttons,
      sameRow: new Set(buttons.map((b) => b.top)).size === 1,
      brand: rect(document.getElementById('brand-btn')),
      actionsRight: Math.round(document.querySelector('.topbar-actions').getBoundingClientRect().right),
      vw: document.documentElement.clientWidth,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }
  })()`)
  const topbarOk = (t) =>
    t.subsText === '' && t.booksText === '' && t.vocabText === '' && t.subsIcons === 1 && t.booksIcons === 1 && t.vocabIcons === 1 &&
    t.subsLabel && t.booksLabel && t.vocabLabel && t.subsTitle && t.booksTitle && t.vocabTitle &&
    t.buttons.every((b) => b.width >= 38 && b.height >= 38 && b.left >= 0 && b.right <= t.vw) &&
    t.sameRow && t.actionsRight <= t.vw && t.brand.right < t.buttons[0].left && !t.overflow
  const mTop = await topbarInfo()
  console.log('  mobile topbar:', JSON.stringify(mTop))
  ok(topbarOk(mTop), 'mobile: subscriptions, e-books and vocabulary are icon-only in the top bar, one row, nothing clipped', `${mTop.buttons.map((b) => b.width + 'x' + b.height).join(' ')} · brand ${mTop.brand.width}px`)
  await shot('06b-hero-mobile-topbar')
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 2, mobile: true })
  await sleep(300)
  const mTop360 = await topbarInfo()
  ok(topbarOk(mTop360), 'mobile: the icon-only top bar still fits a 360 px phone', JSON.stringify({ buttons: mTop360.buttons.map((b) => b.width), brand: mTop360.brand.width, vw: mTop360.vw }))
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(300)

  // mobile: the sticky reader bar is one compact row — play and voice share a line
  const mBar = await evaluate(`(() => {
    const bar = document.querySelector('.reader-bar').getBoundingClientRect()
    const play = document.getElementById('play-btn').getBoundingClientRect()
    const voice = document.getElementById('voice-btn').getBoundingClientRect()
    const classify = document.getElementById('classify-btn').getBoundingClientRect()
    const mid = (r) => r.top + r.height / 2
    return {
      barHeight: Math.round(bar.height),
      playVoiceSameRow: Math.abs(mid(play) - mid(voice)) < 6,
      classifySameRow: Math.abs(mid(classify) - mid(voice)) < 6,
      playRight: Math.round(play.right), voiceLeft: Math.round(voice.left), voiceRight: Math.round(voice.right),
      vw: document.documentElement.clientWidth,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }
  })()`)
  console.log('  mobile reader bar:', JSON.stringify(mBar))
  ok(
    mBar.playVoiceSameRow && mBar.classifySameRow && mBar.barHeight < 64 && mBar.voiceRight <= mBar.vw && !mBar.overflow,
    'mobile: play button and voice picker share one compact sticky row',
    `${mBar.barHeight}px tall`,
  )
  await evaluate(`window.scrollTo({ top: 1500, behavior: 'instant' })`)
  await sleep(300)
  const mBarSticky = await evaluate(`(() => {
    const r = document.querySelector('.reader-bar').getBoundingClientRect()
    return { top: Math.round(r.top), height: Math.round(r.height), scrolled: Math.round(window.scrollY) }
  })()`)
  ok(mBarSticky.scrolled > 500 && mBarSticky.top >= 0 && mBarSticky.top <= 16 && mBarSticky.height < 64, 'mobile: sticky reader bar stays a short single row after scrolling', JSON.stringify(mBarSticky))
  await shot('07b-doc-mobile-scrolled')
  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`)
  await sleep(300)

  // mobile: the voice picker opens as a themed menu inside the viewport
  await clickVisible('#voice-btn')
  await sleep(300)
  const mVoice = await evaluate(`(() => {
    const menu = document.getElementById('voice-menu')
    const m = menu.getBoundingClientRect()
    return { open: menu.matches(':popover-open'), left: Math.round(m.left), top: Math.round(m.top), right: Math.round(m.right), bottom: Math.round(m.bottom), vw: document.documentElement.clientWidth, vh: window.innerHeight, options: menu.querySelectorAll('[role="option"]').length }
  })()`)
  console.log('  mobile voice menu:', JSON.stringify(mVoice))
  ok(mVoice.open && mVoice.options === 10 && mVoice.left >= 0 && mVoice.top >= 0 && mVoice.right <= mVoice.vw && mVoice.bottom <= mVoice.vh, 'mobile: voice picker menu fits the screen', `${mVoice.left},${mVoice.top}–${mVoice.right},${mVoice.bottom} in ${mVoice.vw}×${mVoice.vh}`)
  await shot('07c-voice-menu-mobile')
  await pressKey('Escape', 27)
  await sleep(200)
  ok(!(await evaluate(`document.getElementById('voice-menu').matches(':popover-open')`)), 'mobile: Escape closes the voice menu')

  // mobile: vocabulary classification dialog fits as a bottom sheet
  ok(await waitFor(`!document.getElementById('classify-btn').disabled && !document.getElementById('classify-badge').hidden`, 15000), 'mobile: classify button enabled after translation')
  await clickSelector('#classify-btn')
  await waitFor(`document.querySelectorAll('#cl-article-body details.cl-group').length > 0`, 15000)
  await sleep(400)
  const mCl = await evaluate(`(() => {
    const d = document.getElementById('classify-dialog')
    const r = d.getBoundingClientRect()
    const tabs = document.querySelector('.classify-tabs')
    const tabTops = [...tabs.querySelectorAll('.vocab-tab')].map((t) => Math.round(t.getBoundingClientRect().top))
    return {
      open: d.open,
      left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height),
      panelHeight: Math.round(document.getElementById('cl-panel-article').getBoundingClientRect().height),
      vw: document.documentElement.clientWidth, vh: window.innerHeight,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      dialogOverflow: d.scrollWidth > d.clientWidth + 1,
      tabsSingleRow: new Set(tabTops).size === 1,
      groups: document.querySelectorAll('#cl-article-body details.cl-group').length,
    }
  })()`)
  console.log('  mobile classify dialog:', JSON.stringify(mCl))
  ok(
    mCl.open && mCl.left >= 0 && mCl.right <= 390.5 && mCl.top >= 0 && mCl.bottom <= mCl.vh + 0.5 && !mCl.overflow && !mCl.dialogOverflow && mCl.tabsSingleRow && mCl.groups > 0,
    'mobile classify dialog fits the screen with tabs on one row',
    `${mCl.groups} groups`,
  )
  ok(mCl.height >= mCl.vh * 0.75 && mCl.panelHeight >= 200, 'mobile: the classify bottom sheet is tall enough to work in (not collapsed)', `${mCl.height}px tall · panel ${mCl.panelHeight}px`)
  await shot('23-classify-mobile')
  await clickSelector('#cl-tab-library')
  const mLib = await waitFor(`(() => {
    const n = document.querySelectorAll('#cl-lib-body .cl-lib-item').length
    if (n !== 375) return null
    const d = document.getElementById('classify-dialog')
    const r = d.getBoundingClientRect()
    return { n, left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), vh: window.innerHeight, overflow: d.scrollWidth > d.clientWidth + 1 }
  })()`, 15000)
  ok(mLib && mLib.left >= 0 && mLib.right <= 390.5 && mLib.bottom <= mLib.vh + 0.5 && !mLib.overflow, 'mobile library tab lists the full library inside the sheet', JSON.stringify({ n: mLib?.n }))
  await shot('24-classify-library-mobile')
  await clickSelector('#classify-close')
  await sleep(300)
  ok(!(await evaluate(`document.getElementById('classify-dialog').open`)), 'mobile classify dialog closed')

  // mobile: tap a word -> card stays inside the viewport; vocabulary book fits the screen
  const mw = await evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[0]
    const node = [...p.childNodes].find((n) => n.nodeType === 3 && /[A-Za-z]{6,}/.test(n.textContent))
    const m = /[A-Za-z]{6,}/.exec(node.textContent)
    const r = document.createRange()
    r.setStart(node, m.index)
    r.setEnd(node, m.index + m[0].length)
    const b = r.getBoundingClientRect()
    window.scrollTo({ top: Math.max(0, window.scrollY + b.top - 320), behavior: 'instant' })
    const b2 = r.getBoundingClientRect()
    return { word: m[0], x: b2.left + b2.width / 2, y: b2.top + b2.height / 2 }
  })()`)
  await clickAt(mw.x, mw.y)
  const mCard = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.matches(':popover-open')) return null
    const m = document.getElementById('wp-meaning').innerText.trim()
    const source = document.getElementById('wp-source').hidden ? '' : document.getElementById('wp-source').innerText
    if (!m || m.includes('查询中') || !source) return null
    const r = p.getBoundingClientRect()
    return { word: document.getElementById('wp-word').innerText, source: document.getElementById('wp-source').innerText, left: Math.round(r.left), right: Math.round(r.right), vw: document.documentElement.clientWidth, bottom: Math.round(r.bottom), vh: window.innerHeight }
  })()`, 15000)
  console.log('  mobile word card:', JSON.stringify(mCard))
  ok(mCard && mCard.word.toLowerCase() === mw.word.toLowerCase() && mCard.source.includes('离线词典'), 'mobile tap opens word card with dictionary data', `${mw.word} · ${mCard?.source}`)
  ok(mCard && mCard.left >= 0 && mCard.right <= mCard.vw + 0.5 && mCard.bottom <= mCard.vh + 0.5, 'word card stays inside viewport')
  await shot('11-word-card-mobile')

  // the head with × stays put while only the card body scrolls
  const mCardHead = await evaluate(`(() => {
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
      popOverflow: getComputedStyle(p).overflowY,
      scrolled,
      moved: Math.round(top1 - top0),
      closeVisible: cr.top >= pr.top - 0.5 && cr.bottom <= pr.bottom + 0.5 && cr.right <= pr.right + 0.5,
      popHeight: Math.round(pr.height),
      vh: window.innerHeight,
    }
    spacer.remove()
    body.scrollTop = 0
    return out
  })()`)
  console.log('  mobile word card head:', JSON.stringify(mCardHead))
  ok(
    mCardHead.headOutsideBody && mCardHead.bodyOverflow === 'auto' && mCardHead.popOverflow === 'hidden' && mCardHead.scrolled > 100 && Math.abs(mCardHead.moved) < 1 && mCardHead.closeVisible && mCardHead.popHeight <= mCardHead.vh * 0.7 + 1,
    'word card: the head with × stays fixed while only the body scrolls',
    `moved ${mCardHead.moved}px · body scrolled ${mCardHead.scrolled}px`,
  )

  // tapping a blank part of the page closes the word card
  const mBlank = await evaluate(`(() => {
    const pop = document.getElementById('word-pop')
    const w = document.documentElement.clientWidth
    const h = window.innerHeight
    for (const [x, y] of [[6, 140], [6, h / 2], [w - 6, h / 2], [w / 2, 90]]) {
      const el = document.elementFromPoint(x, y)
      if (el && !pop.contains(el) && !el.closest?.('.reader-bar')) return { x, y }
    }
    return null
  })()`)
  if (mBlank) await clickAt(mBlank.x, mBlank.y)
  await sleep(300)
  ok(
    Boolean(mBlank) && !(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)),
    'mobile: tapping a blank area of the page closes the word card',
    JSON.stringify(mBlank),
  )

  // iOS 16 (WebKit 16.6) has no Popover API: the card must open through the .is-open fallback, which
  // needs its own display rule (WebKit drops a selector list containing :popover-open as a whole).
  await evaluate(`(() => { window.__showPopover = HTMLElement.prototype.showPopover; delete HTMLElement.prototype.showPopover })()`)
  const fw = await evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[1]
    const node = [...p.childNodes].find((n) => n.nodeType === 3 && /[A-Za-z]{6,}/.test(n.textContent))
    const m = /[A-Za-z]{6,}/.exec(node.textContent)
    const r = document.createRange()
    r.setStart(node, m.index)
    r.setEnd(node, m.index + m[0].length)
    const b = r.getBoundingClientRect()
    window.scrollTo({ top: Math.max(0, window.scrollY + b.top - 320), behavior: 'instant' })
    const b2 = r.getBoundingClientRect()
    return { word: m[0], x: b2.left + b2.width / 2, y: b2.top + b2.height / 2 }
  })()`)
  await clickAt(fw.x, fw.y)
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
    fCard && fCard.word.toLowerCase() === fw.word.toLowerCase() && fCard.left >= 0 && fCard.right <= fCard.vw + 0.5 && fCard.top >= 0 && fCard.bottom <= fCard.vh + 0.5,
    'word card opens without the Popover API (iOS 16 fallback): display flex, inside the viewport',
    `${fCard?.display} ${fCard?.left},${fCard?.top}–${fCard?.right},${fCard?.bottom}`,
  )
  await shot('11b-word-card-mobile-nopopover')
  await clickSelector('#wp-close')
  await sleep(250)
  const fClosed = await evaluate(`(() => { const p = document.getElementById('word-pop'); return { cls: p.classList.contains('is-open'), display: getComputedStyle(p).display } })()`)
  ok(!fClosed.cls && fClosed.display === 'none', 'word card closes through the fallback (× hides it)', JSON.stringify(fClosed))
  const fp = await evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[2]
    const node = [...p.childNodes].find((n) => n.nodeType === 3 && /[A-Za-z]{6,}/.test(n.textContent))
    const m = /[A-Za-z]{6,}/.exec(node.textContent)
    const r = document.createRange()
    r.setStart(node, m.index)
    r.setEnd(node, m.index + m[0].length)
    const b = r.getBoundingClientRect()
    window.scrollTo({ top: Math.max(0, window.scrollY + b.top - window.innerHeight / 2), behavior: 'instant' })
    const b2 = r.getBoundingClientRect()
    p.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 11, clientX: b2.left + b2.width / 2, clientY: b2.top + b2.height / 2 }))
    return m[0]
  })()`)
  await sleep(700)
  const fLong = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.classList.contains('is-open')) return null
    const m = document.getElementById('wp-meaning').innerText.trim()
    if (!m || m.includes('查询中')) return null
    return { word: document.getElementById('wp-word').innerText, display: getComputedStyle(p).display }
  })()`, 15000)
  ok(fLong && fLong.word.toLowerCase() === fp.toLowerCase() && fLong.display === 'flex', 'long press opens the word card through the fallback', `${fp} → ${JSON.stringify(fLong)}`)
  await evaluate(`document.querySelectorAll('#lines .line .line-en')[2].dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 11 }))`)
  await evaluate(`document.getElementById('wp-close').click()`)
  await sleep(200)
  await evaluate(`(() => { if (window.__showPopover) HTMLElement.prototype.showPopover = window.__showPopover; delete window.__showPopover })()`)

  await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`)
  await sleep(300)
  await clickSelector('#vocab-btn')
  await sleep(400)
  const mVb = await evaluate(`(() => {
    const d = document.getElementById('vocab-dialog')
    const r = d.getBoundingClientRect()
    return { open: d.open, items: document.querySelectorAll('#vocab-list .vocab-item').length, left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), height: Math.round(r.height), panelHeight: Math.round(document.getElementById('vocab-panel-words').getBoundingClientRect().height), vh: window.innerHeight }
  })()`)
  console.log('  mobile vocab dialog:', JSON.stringify(mVb))
  ok(mVb.open && mVb.items >= 1 && mVb.left >= 0 && mVb.right <= 390.5 && mVb.bottom <= mVb.vh + 0.5, 'mobile vocab dialog fits screen')
  ok(mVb.height >= mVb.vh * 0.75 && mVb.panelHeight >= 150, 'mobile: the vocabulary bottom sheet is tall enough to work in (not collapsed)', `${mVb.height}px tall · panel ${mVb.panelHeight}px`)
  await shot('12-vocab-mobile')
  await clickSelector('#tab-favorites')
  await sleep(250)
  const mFav = await evaluate(`(() => {
    const d = document.getElementById('vocab-dialog')
    const r = d.getBoundingClientRect()
    return { open: d.open, items: document.querySelectorAll('#favorites-list .ex-item').length, left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), vh: window.innerHeight }
  })()`)
  console.log('  mobile favourites tab:', JSON.stringify(mFav))
  ok(mFav.open && mFav.items >= 1 && mFav.left >= 0 && mFav.right <= 390.5 && mFav.bottom <= mFav.vh + 0.5, 'mobile favourites tab fits screen')
  await shot('14-favorites-mobile')
  await clickSelector('#tab-words')
  await clickSelector('#vocab-close')
  await sleep(250)
  ok(!(await evaluate(`document.getElementById('vocab-dialog').open`)), 'mobile vocab dialog closed')

  // mobile: model settings dialog fits as a bottom sheet, OpenAI fields included
  await clickSelector('#settings-btn')
  await sleep(400)
  await clickSelector('#provider-openai')
  await sleep(250)
  const mSet = await evaluate(`(() => {
    const d = document.getElementById('settings-dialog')
    const r = d.getBoundingClientRect()
    return {
      open: d.open,
      left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height),
      panelHeight: Math.round(document.getElementById('settings-panel-model').getBoundingClientRect().height),
      vw: document.documentElement.clientWidth, vh: window.innerHeight,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      fieldsVisible: !document.getElementById('settings-openai-fields').hidden,
    }
  })()`)
  console.log('  mobile settings dialog:', JSON.stringify(mSet))
  ok(mSet.open && mSet.fieldsVisible && mSet.left >= 0 && mSet.right <= 390.5 && mSet.top >= 0 && mSet.bottom <= mSet.vh + 0.5 && !mSet.overflow, 'mobile settings dialog fits the screen with OpenAI fields')
  ok(mSet.height >= mSet.vh * 0.75 && mSet.panelHeight >= 200, 'mobile: the settings bottom sheet is tall enough to work in (not collapsed)', `${mSet.height}px tall · panel ${mSet.panelHeight}px`)
  // iOS 16 (WebKit 16.6) renders a <legend> inside a grid fieldset as a shrink-to-fit item, so "模型来源"
  // and "单词学习水平" wrapped to one character per line; the fieldsets are plain blocks now.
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
  console.log('  settings legends:', JSON.stringify(lgAll))
  ok(
    lgAll.length >= 3 && lgAll.some((l) => l.text === '模型来源') && lgAll.some((l) => l.text === '单词学习水平') &&
      lgAll.every((l) => l.fsDisplay === 'block' && l.height <= 32 && l.width >= 40),
    'mobile: settings fieldset legends stay on one line (no grid fieldset)',
    lgAll.map((l) => `${l.text} ${l.width}×${l.height}`).join(' · '),
  )
  await shot('18-settings-mobile')
  await clickSelector('#settings-close')
  await sleep(250)
  ok(!(await evaluate(`document.getElementById('settings-dialog').open`)), 'mobile settings dialog closed')

  // mobile: reading history fits as a bottom sheet; clearing asks for a second click
  await clickSelector('#brand-btn')
  const mHist = await waitFor(`(() => {
    const d = document.getElementById('history-dialog')
    if (!d.open) return null
    const items = d.querySelectorAll('#history-list .history-item')
    if (!items.length) return null
    const r = d.getBoundingClientRect()
    return {
      items: items.length,
      current: items[0].classList.contains('is-current'),
      left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height),
      panelHeight: Math.round(document.getElementById('history-panel').getBoundingClientRect().height),
      vw: document.documentElement.clientWidth, vh: window.innerHeight,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }
  })()`, 8000)
  console.log('  mobile history dialog:', JSON.stringify(mHist))
  ok(
    mHist && mHist.items >= 2 && mHist.current && mHist.left >= 0 && mHist.right <= 390.5 && mHist.bottom <= mHist.vh + 0.5 && !mHist.overflow,
    'mobile: reading history dialog fits the screen',
    `${mHist?.items} item(s)`,
  )
  ok(mHist && mHist.height >= mHist.vh * 0.6 && mHist.panelHeight >= 120, 'mobile: the history bottom sheet is tall enough to work in (not collapsed)', `${mHist?.height}px tall · panel ${mHist?.panelHeight}px`)
  await shot('25-history-mobile')
  if (OWN_SERVER) {
    await clickSelector('#history-clear')
    await sleep(150)
    const hConfirm = await evaluate(`({ text: document.getElementById('history-clear').innerText, items: document.querySelectorAll('#history-list .history-item').length })`)
    ok(hConfirm.text.includes('再点一次') && hConfirm.items === mHist.items, 'clearing history asks for a second click', hConfirm.text)
    await clickSelector('#history-clear')
    const hEmpty = await waitFor(`(() => {
      const e = document.getElementById('history-empty')
      if (e.hidden || document.querySelectorAll('#history-list .history-item').length) return null
      return { text: e.innerText, disabled: document.getElementById('history-clear').disabled, count: document.getElementById('history-count').innerText }
    })()`, 8000)
    ok(hEmpty && hEmpty.disabled && hEmpty.count === '' && /还没有阅读记录/.test(hEmpty.text), 'history cleared: empty state shown and clear disabled', JSON.stringify(hEmpty))
    const hApi = await (await fetch(BASE + '/api/history')).json()
    ok(Array.isArray(hApi.items) && hApi.items.length === 0, 'history: the server list is empty after clearing')
  }
  await clickSelector('#history-close')
  await sleep(250)
  ok(!(await evaluate(`document.getElementById('history-dialog').open`)), 'mobile history dialog closed')

  // mobile: e-books — the shelf sheet fits the phone; a book renders, turns pages and looks up words on the small screen
  await clickSelector('#books-btn')
  const mShelf = await waitFor(`(() => {
    const d = document.getElementById('books-dialog')
    if (!d.open) return null
    const e = document.getElementById('books-empty')
    if (e.hidden || e.innerText === '正在读取书架…') return null
    const r = d.getBoundingClientRect()
    return {
      left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height),
      panelHeight: Math.round(document.getElementById('books-panel').getBoundingClientRect().height),
      vw: document.documentElement.clientWidth, vh: window.innerHeight,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }
  })()`, 8000)
  console.log('  mobile books dialog:', JSON.stringify(mShelf))
  ok(mShelf && mShelf.left >= 0 && mShelf.right <= 390.5 && mShelf.bottom <= mShelf.vh + 0.5 && !mShelf.overflow, 'mobile: the e-book shelf fits the screen as a bottom sheet', JSON.stringify(mShelf))
  ok(mShelf && mShelf.height >= mShelf.vh * 0.75 && mShelf.panelHeight >= 150, 'mobile: the e-book shelf sheet is tall enough to work in (not collapsed)', `${mShelf?.height}px tall · panel ${mShelf?.panelHeight}px`)
  await shot('26-books-mobile')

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
  const mListed = await waitFor(`(() => {
    const item = document.querySelector('#books-list .book-item')
    return item && item.querySelector('.history-item-title').innerText === 'The Little Garden' ? true : null
  })()`, 15000)
  ok(!!mListed, 'mobile: importing an EPUB from the shelf sheet works')
  await clickSelector('#books-list .book-item .history-open')
  const mBook = await waitFor(`(() => {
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
    const title = document.getElementById('book-title').getBoundingClientRect()
    return {
      title: document.getElementById('book-title').innerText,
      stage: { left: Math.round(stage.left), right: Math.round(stage.right), width: Math.round(stage.width), height: Math.round(stage.height) },
      prev: { left: Math.round(prev.left), right: Math.round(prev.right), width: Math.round(prev.width) },
      next: { left: Math.round(next.left), right: Math.round(next.right), width: Math.round(next.width) },
      sliderWidth: Math.round(slider.width),
      titleTop: Math.round(title.top),
      vw: document.documentElement.clientWidth, vh: window.innerHeight,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    }
  })()`, 20000)
  console.log('  mobile book view:', JSON.stringify(mBook))
  ok(
    mBook && mBook.title === 'The Little Garden' && !mBook.overflow &&
      mBook.stage.left >= 0 && mBook.stage.right <= mBook.vw + 0.5 && mBook.stage.height >= 280 &&
      mBook.prev.left >= 0 && mBook.next.right <= mBook.vw + 0.5 && mBook.sliderWidth >= 60,
    'mobile: the e-book reader fits the phone (stage, page buttons and progress slider inside the viewport)',
    JSON.stringify(mBook),
  )
  await shot('27-book-mobile')
  const mBookWord = await evaluate(`(() => {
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
  ok(!!mBookWord, 'mobile: found a word in the rendered book page', JSON.stringify(mBookWord))
  if (mBookWord) {
    await clickAt(mBookWord.x, mBookWord.y)
    const mCard = await waitFor(`(() => {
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
    console.log('  mobile book word card:', JSON.stringify(mCard))
    ok(
      mCard && mCard.word.toLowerCase() === 'recent' && /离线词典/.test(mCard.source) && mCard.left >= 0 && mCard.right <= mCard.vw + 0.5 &&
        mCard.top >= 0 && mCard.bottom <= mCard.vh + 0.5 && mCard.left <= mBookWord.x && mBookWord.x <= mCard.right,
      'mobile: tapping a word in the book opens the card inside the viewport next to the word',
      JSON.stringify(mCard),
    )
    await evaluate(`document.getElementById('wp-close').click()`)
    await sleep(200)
  }
  const mPctBefore = await evaluate(`Number(document.getElementById('book-progress').value)`)
  await clickSelector('#book-next')
  const mPctAfter = await waitFor(`(() => { const v = Number(document.getElementById('book-progress').value); return v > ${mPctBefore} ? v : null })()`, 5000)
  ok(!!mPctAfter, 'mobile: the next-page button turns the page', `${mPctBefore} → ${mPctAfter}`)
  await clickSelector('#book-back')
  await waitFor(`document.getElementById('books-dialog')?.open && document.querySelectorAll('#books-list .book-item').length === 1`, 8000)
  await clickSelector('#books-list .book-item .history-remove')
  const mGone = await waitFor(`(() => {
    const e = document.getElementById('books-empty')
    return document.querySelectorAll('#books-list .book-item').length === 0 && !e.hidden && e.innerText !== '正在读取书架…' ? e.innerText : null
  })()`, 8000)
  ok(!!mGone && /还没有电子书/.test(mGone), 'mobile: deleting the book returns the shelf to its empty state', String(mGone))
  await clickSelector('#books-close')
  await sleep(250)

  await send('Emulation.clearDeviceMetricsOverride')

  // English source: no translation, styled as a single-language article
  await send('Page.navigate', { url: BASE + '/?url=' + encodeURIComponent('https://paulgraham.com/greatwork.html') })
  s = await waitStatus((t) => t.includes('原文为英文'), 40000)
  ok(s.includes('原文为英文'), 'english source detected', s)
  const enDoc = await evaluate(`(() => ({
    meta: document.getElementById('doc-meta').innerText.replace(/\\s+/g, ' '),
    sameLang: document.querySelectorAll('#lines .line.is-source-en').length,
    lines: document.querySelectorAll('#lines .line').length,
  }))()`)
  console.log('  english doc:', JSON.stringify(enDoc))
  ok(enDoc.meta.includes('English 原文'), 'english meta chip')
  ok(enDoc.sameLang > 0, 'english lines marked', String(enDoc.sameLang))
  if ((await evaluate(`document.documentElement.dataset.theme`)) === 'dark') await clickSelector('#theme-toggle')
  await sleep(300)
  await shot('08-doc-english')

  // ---- stylesheet guards for iOS 16 (WebKit 16.6) ----
  const css = await readFile(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8')
  const mixed = []
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) {
    const sel = m[1].trim()
    if (sel.startsWith('@') || !sel.includes(':popover-open')) continue
    if (sel.split(',').some((p) => !p.trim().includes(':popover-open'))) mixed.push(sel)
  }
  ok(mixed.length === 0, 'style.css: no selector list mixes :popover-open with a fallback (WebKit 16 drops the whole rule)', mixed.join(' | '))
  ok(/\.word-pop\.is-open\s*\{[^}]*display:\s*flex/.test(css), 'style.css: the word card has its own class-based display rule')
  ok(/@supports not selector\(:popover-open\)\s*\{[^}]*\.word-pop\s*\{[^}]*display:\s*none/.test(css), 'style.css: the word card is hidden by default without the Popover API')
  ok(/@media \(hover: none\)\s*\{[\s\S]{0,400}\.line-en[\s\S]{0,400}-webkit-touch-callout:\s*none/.test(css), 'style.css: touch long press on English text suppresses the OS selection callout')

  ok(consoleErrors.length === 0, 'no console errors', consoleErrors.join(' | ').slice(0, 300))
} catch (e) {
  console.log('TEST ERROR', e.message)
} finally {
  await restoreSettings(originalSettings)
  if (consoleErrors.length) console.log('console errors:', consoleErrors.slice(0, 10).join('\n'))
  ws.close()
  chrome.kill()
  fixture.close()
  mockOpenAi.close()
  if (serverProc) serverProc.kill()
  if (DATA_DIR) await rm(DATA_DIR, { recursive: true, force: true }).catch(() => {})
}
process.exit(0)
