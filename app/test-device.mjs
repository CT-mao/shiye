// On-device smoke test of the installed app (a USB-connected phone or an emulator), driven over Chrome DevTools Protocol.
//   adb reverse tcp:11434 tcp:11434          Ollama on this computer
//   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid of com.shiye.reader>   (the script renews this)
//   node test-device.mjs [--serial=XXXX] [--no-restart]
// The fixture article is served here on 127.0.0.1:9467 and reached from the device through `adb reverse tcp:9467 tcp:9467`.
// What only a device can show: CapacitorHttp (native network stack, cleartext), SQLite storage (persisted across
// restarts), the TTS worker (module worker + wasm) inside the WebView. Screenshots go to out/device/.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BOOK_EPUB_B64 } from '../reader/tests/epub-fixture.mjs'

const APP = dirname(fileURLToPath(import.meta.url))
const SHOTS = join(APP, 'out', 'device')
const CDP = process.env.CDP_PORT || 9222
const ADB = process.env.ADB || 'D:\\devTools\\AndroidSDK\\platform-tools\\adb.exe'
const PKG = 'com.shiye.reader'
const FIXTURE_PORT = 9467
// Every run gets its own URL prefix so the phone's SQLite translation cache from an earlier run
// (the articles table keeps every URL it has seen) never turns the "fresh article" checks into cache hits.
const RUN = Date.now().toString(36)
const FIXTURE_URL = `http://127.0.0.1:${FIXTURE_PORT}/${RUN}/` // via adb reverse: the device's localhost is this computer
const RESTART = !process.argv.includes('--no-restart')
await mkdir(SHOTS, { recursive: true })

const PARAS = [
  '这篇文章是电脑上的本地测试页面，用来验证手机应用在真机上的阅读流程。',
  '每一段都会被切成一行，翻成英文之后与中文逐行对照显示。',
  '应用通过原生的网络组件取回网页，再抽掉导航和评论区，只留下正文。',
  '翻译请求发往电脑上的 Ollama，模拟器里的本地地址已经反向转发过去。',
  '点一下英文里的单词，就会弹出单词卡，先查随包附带的离线词典。',
  '朗读使用打包在应用里的语音引擎，不需要联网，也不需要电脑上的服务。',
  '生词本、收藏例句和模型设置保存在手机本地的数据库里，重启应用之后仍然存在。',
  '最后一句话用来收尾，这个测试页面到此结束，谢谢阅读。',
]
// Longer fixture (16 paragraphs + "拾页" = 17 lines): more than one batch of 10.
const LAZY_PARAS = [
  '这篇文章比之前的测试页面更长，用来验证手机上滚动时继续翻译的体验。',
  '打开文章时只会先翻译标题和最前面的十行，后面的内容先放着不翻。',
  '已翻译的十行下面是继续翻译的按钮，读者往下滑动看到它时就会自动接着翻译。',
  '每一批仍然是最多十行，翻好一批就写进手机的数据库，没翻到的行先保持空白。',
  '如果翻译到一半想停下来，可以点顶部的停止按钮，已经翻好的行不会丢失。',
  '停下来之后继续翻译的按钮仍然在那里，点一下就会从断掉的地方接着往下翻。',
  '翻译请求通过原生的网络组件发到电脑上的 Ollama，和之前的流程完全一样。',
  '电脑上的模型每次只处理十行，不用一口气翻完整篇文章，负担更小，等待也更短。',
  '朗读的时候如果读到了还没翻译的行，应用会自己请求下一批，不需要手动滚动。',
  '再次打开这篇文章时，已经翻好的部分直接从缓存读出来，没翻完的部分继续往下翻。',
  '这些行为在电脑上的浏览器里已经验证过，这里要在真机上再确认一遍。',
  '真机和电脑的区别主要在网络组件、数据库和语音引擎，界面和逻辑是同一套代码。',
  '往下滚动的时候，继续翻译的按钮会先出现在屏幕中间，然后被新翻译的英文行推到下面。',
  '每一批翻译完成后，按钮上的剩余行数会变少，直到全部翻完，按钮消失，出现结束标记。',
  '这一段用来让这篇文章超过一批的长度，确保至少需要两次请求才能翻完。',
  '最后一段是收尾，看到这里说明滚动继续翻译已经带着你读完了整篇文章。',
]
const fixture = createServer((req, res) => {
  // URLs look like /<run>/lazy — strip the per-run prefix, then route like before
  const path = (req.url || '/').split('?')[0].replace(/^\/[0-9a-z]+\//, '/')
  if (path === '/feed.xml') {
    res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
    return res.end(
      `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>手机测试订阅</title><link>${FIXTURE_URL}</link><description>真机测试用的订阅源</description>` +
        `<item><title>订阅测试：第一篇</title><link>${FIXTURE_URL}</link><guid isPermaLink="false">tag:phone:1</guid><pubDate>Mon, 29 Dec 2026 10:00:00 GMT</pubDate><description>第一篇的摘要</description></item>` +
        `<item><title>订阅测试：第二篇</title><link>${FIXTURE_URL}lazy</link><guid isPermaLink="false">tag:phone:2</guid><pubDate>Sun, 28 Dec 2026 10:00:00 GMT</pubDate><description>第二篇的摘要</description></item>` +
        `</channel></rss>`,
    )
  }
  if (!['/', '/lazy', '/stop'].includes(path)) {
    res.writeHead(404)
    return res.end('not found')
  }
  const title = path === '/lazy' ? '手机应用测试文章：滚动时继续翻译' : path === '/stop' ? '手机应用测试文章：停止与继续' : '手机应用测试文章：本地阅读流程'
  const paras = path === '/' ? PARAS : LAZY_PARAS
  const body = paras.map((p) => `<p>${p}</p>`).join('\n')
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title></head><body><article><h1>${title}</h1><p>拾页</p>${body}</article></body></html>`)
})
await new Promise((r) => fixture.listen(FIXTURE_PORT, '127.0.0.1', r))
const LAZY_URL = FIXTURE_URL + 'lazy'
const STOP_URL = FIXTURE_URL + 'stop'

const adbRaw = (...args) => execFileSync(ADB, args, { encoding: 'utf8' }).trim()
const SERIAL = (() => {
  const flag = process.argv.find((a) => a.startsWith('--serial='))
  if (flag) return flag.slice('--serial='.length)
  if (process.env.ANDROID_SERIAL) return process.env.ANDROID_SERIAL
  const devices = adbRaw('devices')
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(/\s+/))
    .filter((p) => p[1] === 'device')
    .map((p) => p[0])
  // a phone plugged in over USB wins over a running emulator
  return devices.find((d) => !d.startsWith('emulator-')) || devices[0] || ''
})()
if (!SERIAL) {
  console.error('no device: connect a phone over USB (USB debugging) or start an emulator')
  process.exit(1)
}
const adb = (...args) => adbRaw('-s', SERIAL, ...args)
// NeuTTS native libraries ship for arm64-v8a only; an x86_64 emulator has none, so those checks are skipped there.
const ARM64 = adb('shell', 'getprop', 'ro.product.cpu.abilist').split(',').includes('arm64-v8a')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// The WebView's DevTools socket is named after the app's pid, so the forward has to be renewed after a restart.
const forwardDevtools = () => {
  const pid = adb('shell', 'pidof', PKG)
  if (pid) adb('forward', `tcp:${CDP}`, `localabstract:webview_devtools_remote_${pid.split(/\s+/)[0]}`)
}
// Reverse forwards: Ollama on this computer + the fixture article
adb('reverse', 'tcp:11434', 'tcp:11434')
adb('reverse', `tcp:${FIXTURE_PORT}`, `tcp:${FIXTURE_PORT}`)
console.log(`device: ${SERIAL} · ${adb('shell', 'getprop', 'ro.product.model')} · Android ${adb('shell', 'getprop', 'ro.build.version.release')}`)
// (Re)start the app now that the forwards exist, so its boot probe of Ollama runs against them
adb('shell', 'am', 'force-stop', PKG)
adb('shell', 'am', 'start', '-n', PKG + '/.MainActivity')
await sleep(4000)

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()
      const page = list.find((t) => t.type === 'page' && /localhost|shiye/.test(t.url))
      if (page) return page
    } catch {}
    await sleep(500)
  }
  throw new Error('no WebView page on CDP port ' + CDP)
}

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`)
}

forwardDevtools()
const page = await connect()
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => {
  ws.onopen = res
  ws.onerror = () => rej(new Error('ws error'))
})
let id = 0
const pending = new Map()
const errors = []
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id)
    pending.delete(m.id)
    m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result)
  } else if (m.method === 'Runtime.exceptionThrown') {
    errors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text))
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push('console.error ' + m.params.args.map((a) => a.value ?? a.description).join(' '))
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
const waitFor = async (expression, ms = 20000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const v = await evaluate(expression)
    if (v) return v
    await sleep(200)
  }
  return null
}
// Screenshots go through `adb exec-out screencap` rather than CDP Page.captureScreenshot: after a WebView reload the
// CDP call can sit for many minutes waiting for a compositor frame, while screencap answers at once and captures
// exactly what is on the phone's screen.
const shot = async (name) => {
  const png = execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 })
  await writeFile(join(SHOTS, name + '.png'), png)
  console.log('  screenshot', 'out/device/' + name + '.png')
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
const status = () => evaluate(`document.getElementById('reader-status')?.innerText || ''`)
const waitStatus = async (pred, ms = 60000) => {
  const t0 = Date.now()
  let s = ''
  while (Date.now() - t0 < ms) {
    s = await status()
    if (pred(s)) return s
    await sleep(250)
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
await send('Runtime.enable')
await send('Page.enable')

/* ---------- 1. boot on the device ---------- */

const booted = await waitFor(`(() => { const t = document.getElementById('engine-text')?.innerText || ''; return window.fetch.name === 'patchedFetch' && /就绪|OpenAI 兼容|未连接/.test(t) && !document.getElementById('view-hero').hidden ? t : null })()`, 30000)
console.log('  engine:', booted)
ok(!!booted && /就绪/.test(booted), 'app boots on the device: engine pill filled (Ollama reachable via adb reverse)', booted || '')
ok(await evaluate(`String(window.fetch.name) === 'patchedFetch'`), 'fetch is bridged to the in-app local API')
const voiceIds = await evaluate(`[...document.querySelectorAll('#voice-menu [role="option"]')].map((o) => o.dataset.voice)`)
ok(ARM64 ? voiceIds.length === 15 && ['neu-amelia', 'neu-oscar', 'neu-wei', 'neu-mei', 'neu-hao'].every((id) => voiceIds.includes(id)) : voiceIds.length === 10, ARM64 ? 'voice picker lists 15 voices (10 built-in + 5 NeuTTS)' : 'voice picker lists the 10 built-in voices (no arm64-v8a here, NeuTTS skipped)', voiceIds.slice(10).join(', '))
// start from an empty vocabulary book and no favourite examples (data left by an earlier run would flip the
// "add to vocabulary book" button into its "移出" state) so the assertions below are deterministic.
// What was on the phone is snapshotted first and put back at the end of the test, so running it on a phone
// that is in daily use never loses the user's vocabulary book, favourites, history or settings.
const snapshot = await evaluate(`(async () => {
  const get = (p) => fetch(p).then((r) => r.json())
  const v = await get('/api/vocab'); const f = await get('/api/favorites'); const st = await get('/api/settings'); const h = await get('/api/history'); const su = await get('/api/subscriptions')
  return { vocab: v.words || [], favs: f.items || [], level: st.level, ollamaUrl: st.ollamaUrl, history: (h.items || []).length, subs: (su.feeds || []).length }
})()`)
console.log('  snapshot:', JSON.stringify({ vocab: snapshot.vocab.map((w) => w.word), favs: snapshot.favs.map((f) => f.en), level: snapshot.level }))
const RESTORE = `(async () => {
  const snap = ${JSON.stringify(snapshot)}
  const get = (p) => fetch(p).then((r) => r.json())
  const post = (p, b) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json())
  const del = (p) => fetch(p, { method: 'DELETE' })
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase()
  for (const w of (await get('/api/vocab')).words || []) if (!snap.vocab.some((s) => same(s.word, w.word))) await del('/api/vocab?word=' + encodeURIComponent(w.word))
  for (const w of snap.vocab) await post('/api/vocab', { word: w.word, meaning: w.meaning, phonetic: w.phonetic, examples: w.examples, context: w.context })
  for (const f of (await get('/api/favorites')).items || []) if (!snap.favs.some((s) => s.id === f.id)) await del('/api/favorites?id=' + encodeURIComponent(f.id))
  for (const f of snap.favs) await post('/api/favorites', { word: f.word, en: f.en, zh: f.zh })
  for (const h of (await get('/api/history')).items || []) if (h.url.startsWith(${JSON.stringify(FIXTURE_URL)})) await del('/api/history?url=' + encodeURIComponent(h.url))
  for (const f of (await get('/api/subscriptions')).feeds || []) if (String(f.url).startsWith(${JSON.stringify(FIXTURE_URL)})) await del('/api/subscriptions?id=' + encodeURIComponent(f.id))
  await post('/api/settings', { level: snap.level })
  return { vocab: (await get('/api/vocab')).count, favs: (await get('/api/favorites')).count, history: (await get('/api/history')).items.length, level: (await get('/api/settings')).level, subs: ((await get('/api/subscriptions')).feeds || []).length }
})()`
const cleared = await evaluate(`(async () => {
  let words = 0, favs = 0
  for (const w of (await (await fetch('/api/vocab')).json()).words || []) { await fetch('/api/vocab?word=' + encodeURIComponent(w.word), { method: 'DELETE' }); words++ }
  for (const x of (await (await fetch('/api/favorites')).json()).items || []) { await fetch('/api/favorites?id=' + encodeURIComponent(x.id), { method: 'DELETE' }); favs++ }
  return { words, favs }
})()`)
console.log('  cleared before test:', JSON.stringify(cleared))
// the app keeps its own copy of the vocabulary book / favourites in memory: reload so the UI matches the server again
await evaluate(`location.reload()`)
await sleep(1000)
const bootedAgain = await waitFor(`(() => { const t = document.getElementById('engine-text')?.innerText || ''; return window.fetch.name === 'patchedFetch' && /就绪|OpenAI 兼容|未连接/.test(t) && !document.getElementById('view-hero').hidden ? t : null })()`, 30000)
ok(!!bootedAgain, 'app reloaded with an empty vocabulary book / favourites', bootedAgain || '')
const platform = await evaluate(`({ origin: location.origin, ua: navigator.userAgent })`)
console.log('  origin:', platform.origin)
ok(platform.origin.startsWith('https://localhost'), 'page is served by the Capacitor WebView local server', platform.origin)
const cfg = (await api('GET', '/api/config')).j
ok(cfg.voices.length === 15 && cfg.voices.filter((v) => v.engine === 'neutts-mini-1').length === 5 && cfg.features.dictionary === true && cfg.features.roots === true && cfg.ollama === true, 'bridge /api/config: 15 voices (5 NeuTTS), dictionary + roots on, Ollama connected', `${cfg.provider} · ${cfg.defaultModel}`)
const dinfo = (await api('GET', '/api/dict/info')).j
ok(dinfo.words === 14617 && dinfo.sentences === 31284 && dinfo.phrases === 37162, 'bridge /api/dict/info: bundled offline dictionary loaded', `${dinfo.words} words`)
const lib = (await api('GET', '/api/roots/library')).j
ok(lib.morphemes.length === 375, 'bridge /api/roots/library: 375 morphemes', `${lib.source.entries} words`)
const dbs = adb('shell', 'run-as', PKG, 'ls', '-l', 'databases')
ok(/shiyeSQLite\.db/.test(dbs), 'SQLite database file exists in the app sandbox (databases/shiyeSQLite.db)')
await shot('01-hero')

/* ---------- 2. settings: Ollama address over the native network stack ---------- */

await clickSelector('#settings-btn')
await waitFor(`document.getElementById('settings-dialog')?.open`, 5000)
await sleep(300)
// bottom sheet must be tall enough to use (WebKit 16 collapsed a fit-content dialog holding a scroll panel)
const sSheet = await evaluate(`(() => {
  const d = document.getElementById('settings-dialog')
  const r = d.getBoundingClientRect()
  const p = document.getElementById('settings-panel-model')
  return { height: Math.round(r.height), vh: window.innerHeight, panelHeight: Math.round(p.getBoundingClientRect().height), bottom: Math.round(r.bottom), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }
})()`)
console.log('  settings sheet:', JSON.stringify(sSheet))
ok(
  sSheet.height >= sSheet.vh * 0.75 && sSheet.bottom <= sSheet.vh + 0.5 && sSheet.panelHeight >= 200 && !sSheet.overflow,
  'settings bottom sheet is tall enough to work in (not collapsed)',
  `${sSheet.height}px of ${sSheet.vh}px · panel ${sSheet.panelHeight}px`,
)
const legendInfo = `[...document.querySelectorAll('#settings-dialog fieldset')].filter((fs) => !fs.closest('[hidden]')).map((fs) => {
  const lg = fs.querySelector('legend')
  const r = lg.getBoundingClientRect()
  return { text: lg.innerText.trim(), width: Math.round(r.width), height: Math.round(r.height), fsDisplay: getComputedStyle(fs).display }
})`
const lgModel = await evaluate(`(() => (${legendInfo}))()`)
console.log('  settings legends (model tab):', JSON.stringify(lgModel))
ok(
  lgModel.length >= 2 && lgModel.some((l) => l.text === '模型来源') && lgModel.every((l) => l.fsDisplay === 'block' && l.height <= 32 && l.width >= 40),
  'settings fieldset legends stay on one line (no grid fieldset)',
  lgModel.map((l) => `${l.text} ${l.width}×${l.height}`).join(' · '),
)
const sUrl = await waitFor(`(() => { const v = document.getElementById('settings-ollama-url')?.value; return v ? v : null })()`, 8000)
ok(sUrl === 'http://127.0.0.1:11434', 'settings dialog shows the Ollama address', sUrl)
await evaluate(`(() => { const i = document.getElementById('settings-ollama-url'); i.value = '127.0.0.1:11434'; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
await clickSelector('#settings-test')
const sStatus = await waitFor(`(() => { const t = document.getElementById('settings-status').innerText; return /Ollama 连接正常|无法连接|失败/.test(t) ? t : null })()`, 20000)
ok(/Ollama 连接正常/.test(sStatus || ''), 'test connection from the app (CapacitorHttp → 127.0.0.1:11434): live Ollama answers', sStatus || '')
await shot('02-settings')
await clickSelector('#settings-save')
// the toast shows for 4.5 s; the live region keeps the same sentence, so accept either (a slow poll must not flake)
const toast = await waitFor(`(() => {
  const t = document.getElementById('toast')
  const live = document.getElementById('live')
  const msg = (!t.hidden && t.innerText) || live.innerText || ''
  return !document.getElementById('settings-dialog').open && /设置已保存/.test(msg) ? msg : null
})()`, 12000)
ok(/设置已保存/.test(toast || ''), 'save settings: dialog closes, toast confirms', toast || JSON.stringify(await evaluate(`({ open: document.getElementById('settings-dialog').open, toast: document.getElementById('toast').innerText, live: document.getElementById('live').innerText, saveDisabled: document.getElementById('settings-save').disabled, status: document.getElementById('settings-status').innerText })`)))
ok((await api('GET', '/api/settings')).j.ollamaUrl === 'http://127.0.0.1:11434', 'saved Ollama address is normalised and persisted')

// learning-level tab: pick "初中", save, confirm in the toast and in the stored settings, then switch back to "off"
await clickSelector('#settings-btn')
await waitFor(`document.getElementById('settings-dialog')?.open`, 5000)
await clickSelector('#settings-tab-level')
const lvUi = await waitFor(`(() => {
  const p = document.getElementById('settings-panel-level')
  if (p.hidden) return null
  const opts = [...p.querySelectorAll('input[name="level"]')]
  return { values: opts.map((r) => r.value), checked: opts.find((r) => r.checked)?.value, modelHidden: document.getElementById('settings-panel-model').hidden, testHidden: document.getElementById('settings-test').hidden }
})()`, 8000)
ok(
  lvUi && lvUi.modelHidden && lvUi.testHidden && lvUi.values.join(',') === 'off,junior,senior,cet4,cet6,kaoyan,toefl,sat' && lvUi.values.includes(lvUi.checked),
  'learning-level tab shows 8 levels and hides the model fields',
  lvUi ? `${lvUi.values.join(',')} · checked ${lvUi.checked}` : '',
)
await evaluate(`(() => { const r = document.querySelector('#settings-panel-level input[value="junior"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })) })()`)
await shot('02b-settings-level')
await clickSelector('#settings-save')
const lvToast = await waitFor(`(() => {
  const t = document.getElementById('toast')
  const live = document.getElementById('live')
  const msg = (!t.hidden && t.innerText) || live.innerText || ''
  return !document.getElementById('settings-dialog').open && /学习难度 初中/.test(msg) ? msg : null
})()`, 12000)
const lvSaved = (await api('GET', '/api/settings')).j
ok(lvSaved.level === 'junior' && /学习难度 初中/.test(lvToast || ''), 'learning level "初中" is saved and confirmed in the toast', `${lvSaved.level} · ${lvToast || ''}`)
await clickSelector('#settings-btn')
await waitFor(`document.getElementById('settings-dialog')?.open`, 5000)
await clickSelector('#settings-tab-level')
const lvRe = await waitFor(`(() => { const p = document.getElementById('settings-panel-level'); return p.hidden ? null : p.querySelector('input[name="level"]:checked')?.value })()`, 8000)
ok(lvRe === 'junior', 'reopened settings show the saved learning level', lvRe || '')
const lgLevel = await evaluate(`(() => (${legendInfo}))()`)
console.log('  settings legends (level tab):', JSON.stringify(lgLevel))
ok(
  lgLevel.length >= 1 && lgLevel.some((l) => l.text === '单词学习水平') && lgLevel.every((l) => l.fsDisplay === 'block' && l.height <= 32 && l.width >= 40),
  'learning-level legend stays on one line (no grid fieldset)',
  lgLevel.map((l) => `${l.text} ${l.width}×${l.height}`).join(' · '),
)
await evaluate(`(() => { const r = document.querySelector('#settings-panel-level input[value="off"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })) })()`)
await clickSelector('#settings-save')
const lvOff = await waitFor(`(async () => { const j = await (await fetch('/api/settings')).json(); return j.level === 'off' && !document.getElementById('settings-dialog').open ? j.level : null })()`, 12000)
ok(lvOff === 'off', 'learning level switched back to "off"')

/* ---------- 3. read: native fetch → extract → translate stream ---------- */

await evaluate(`(() => { const i = document.getElementById('url'); i.value = ${JSON.stringify(FIXTURE_URL)}; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
await clickSelector('#submit-btn')
let s = await waitStatus((t) => t.includes('翻译完成') || t.includes('已缓存') || t.includes('中断') || t.includes('失败'), 120000)
ok(s.includes('翻译完成') || s.includes('已缓存'), 'article fetched over CapacitorHttp, extracted and translated line by line', s)
const docInfo = await evaluate(`(() => ({
  lines: document.querySelectorAll('#lines .line').length,
  pending: document.querySelectorAll('#lines .line-en.is-pending').length,
  empty: [...document.querySelectorAll('#lines .line-en')].filter((p) => !p.innerText.trim()).length,
  titleEn: document.getElementById('doc-title-en').hidden ? '' : document.getElementById('doc-title-en').innerText,
  playDisabled: document.getElementById('play-btn').disabled,
  classifyDisabled: document.getElementById('classify-btn').disabled,
}))()`)
console.log('  doc:', JSON.stringify(docInfo))
ok(docInfo.lines >= PARAS.length && docInfo.pending === 0 && docInfo.empty === 0, 'lines rendered, all English lines filled', String(docInfo.lines))
ok(docInfo.titleEn.length > 0 && !docInfo.playDisabled && !docInfo.classifyDisabled, 'English title shown; play + classify enabled', docInfo.titleEn)
await shot('03-doc')

/* ---------- 3b. reading history (top-left brand button) ---------- */

await clickSelector('#brand-btn')
const hOpen = await waitFor(`(() => {
  const d = document.getElementById('history-dialog')
  if (!d.open) return null
  const items = [...d.querySelectorAll('#history-list .history-item')]
  if (!items.length) return null
  const first = items[0]
  const r = d.getBoundingClientRect()
  return {
    count: items.length,
    title: first.querySelector('.history-item-title')?.innerText || '',
    meta: first.querySelector('.history-item-meta')?.innerText || '',
    current: first.classList.contains('is-current'),
    countLabel: document.getElementById('history-count').innerText,
    clearDisabled: document.getElementById('history-clear').disabled,
    fits: r.left >= -0.5 && r.right <= document.documentElement.clientWidth + 0.5 && r.bottom <= window.innerHeight + 0.5,
    height: Math.round(r.height),
    vh: window.innerHeight,
    panelHeight: Math.round(document.getElementById('history-panel').getBoundingClientRect().height),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }
})()`, 8000)
console.log('  history:', JSON.stringify(hOpen))
ok(
  hOpen && hOpen.count >= 1 && hOpen.title === '手机应用测试文章：本地阅读流程' && hOpen.current && hOpen.countLabel === `${hOpen.count} 篇` && !hOpen.clearDisabled && hOpen.fits && !hOpen.overflow,
  'brand button opens the reading history with the current article first',
  `${hOpen?.count} item(s) · ${hOpen?.meta}`,
)
ok(
  hOpen && hOpen.height >= hOpen.vh * 0.6 && hOpen.panelHeight >= 120,
  'history bottom sheet is tall enough to work in (not collapsed)',
  `${hOpen?.height}px of ${hOpen?.vh}px · panel ${hOpen?.panelHeight}px`,
)
const topIcons = await evaluate(`(() => {
  const text = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && !n.classList.contains('vocab-count'))).map((n) => n.textContent.trim()).join('')
  const subs = document.getElementById('subs-btn')
  const books = document.getElementById('books-btn')
  const vocab = document.getElementById('vocab-btn')
  const r = (el) => el.getBoundingClientRect()
  const ids = ['settings-btn', 'subs-btn', 'books-btn', 'vocab-btn', 'theme-toggle']
  return {
    subsText: text(subs), booksText: text(books), vocabText: text(vocab),
    booksIcons: books.querySelectorAll('svg').length, vocabIcons: vocab.querySelectorAll('svg').length,
    booksLabel: books.getAttribute('aria-label'),
    sameRow: new Set(ids.map((id) => Math.round(r(document.getElementById(id)).top))).size === 1,
    widths: ids.map((id) => Math.round(r(document.getElementById(id)).width)),
    actionsRight: Math.round(r(document.querySelector('.topbar-actions')).right),
    vw: document.documentElement.clientWidth,
  }
})()`)
console.log('  top bar:', JSON.stringify(topIcons))
ok(
  topIcons.subsText === '' && topIcons.booksText === '' && topIcons.vocabText === '' && topIcons.booksIcons === 1 && topIcons.vocabIcons === 1 &&
    topIcons.booksLabel && topIcons.sameRow && topIcons.widths.every((w) => w >= 38) && topIcons.actionsRight <= topIcons.vw,
  'top bar: subscriptions, e-books and vocabulary are icon-only, one row, nothing clipped',
  `${topIcons.widths.join('x')} · right ${topIcons.actionsRight}/${topIcons.vw}`,
)
await shot('03b-history')
await clickSelector('#history-close')
await sleep(300)
ok(!(await evaluate(`document.getElementById('history-dialog').open`)), 'history dialog closes')
await clickSelector('#brand-btn')
await waitFor(`document.querySelector('#history-list .history-item.is-current .history-open')`, 8000)
await clickSelector('#history-list .history-item.is-current .history-open')
await sleep(500)
ok(
  !(await evaluate(`document.getElementById('history-dialog').open`)) && !(await evaluate(`document.getElementById('view-doc').hidden`)),
  'reopening the current article from history keeps the page',
)

/* ---------- 3c. phone layout: the reader bar is one compact row ---------- */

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
console.log('  reader bar:', JSON.stringify(mBar))
ok(
  mBar.playVoiceSameRow && mBar.classifySameRow && mBar.barHeight < 64 && mBar.voiceRight <= mBar.vw && !mBar.overflow,
  'phone: play button and voice picker share one compact sticky row',
  `${mBar.barHeight}px tall`,
)

/* ---------- 3d. voice picker: a themed menu (not the native <select> popup) ---------- */

const vp = await evaluate(`(async () => {
  const btn = document.getElementById('voice-btn')
  const menu = document.getElementById('voice-menu')
  btn.click()
  await new Promise((r) => setTimeout(r, 350))
  const m = menu.getBoundingClientRect()
  return {
    open: menu.matches(':popover-open'),
    items: menu.querySelectorAll('[role="option"]').length,
    groups: [...menu.querySelectorAll('.vm-group-title')].map((t) => t.innerText),
    selected: menu.querySelector('[role="option"][aria-selected="true"]')?.dataset.voice || '',
    left: Math.round(m.left), top: Math.round(m.top), right: Math.round(m.right), bottom: Math.round(m.bottom),
    vw: document.documentElement.clientWidth, vh: window.innerHeight,
    themed: !document.getElementById('voice'),
  }
})()`)
console.log('  voice menu:', JSON.stringify(vp))
await shot('03g-voice-menu')
const vpPick = await evaluate(`(async () => {
  document.getElementById('voice-opt-wren').click()
  await new Promise((r) => setTimeout(r, 250))
  const wren = { name: document.getElementById('voice-name').innerText, closed: !document.getElementById('voice-menu').matches(':popover-open'), expanded: document.getElementById('voice-btn').getAttribute('aria-expanded') }
  document.getElementById('voice-btn').click()
  await new Promise((r) => setTimeout(r, 300))
  document.getElementById('voice-opt-heart').click()
  await new Promise((r) => setTimeout(r, 250))
  return { ...wren, back: document.getElementById('voice-name').innerText }
})()`)
ok(
  vp.open && vp.themed && vp.selected === 'heart' && vp.items === (ARM64 ? 15 : 10) && vp.left >= 0 && vp.top >= 0 && vp.right <= vp.vw && vp.bottom <= vp.vh && vpPick.name === 'Wren' && vpPick.closed && vpPick.expanded === 'false' && vpPick.back === 'Heart',
  'voice picker: themed menu opens on screen, picking Wren closes it and switches the pill, then back to Heart',
  `${vp.items} items · groups ${vp.groups.join(' / ')} · ${vp.left},${vp.top}–${vp.right},${vp.bottom} in ${vp.vw}×${vp.vh}`,
)
await evaluate(`window.scrollTo({ top: 1500, behavior: 'instant' })`)
await sleep(400)
const mBarSticky = await evaluate(`(() => { const r = document.querySelector('.reader-bar').getBoundingClientRect(); return { top: Math.round(r.top), height: Math.round(r.height), scrolled: Math.round(window.scrollY) } })()`)
ok(mBarSticky.scrolled > 500 && mBarSticky.top >= 0 && mBarSticky.top <= 16 && mBarSticky.height < 64, 'phone: sticky reader bar stays a short single row after scrolling', JSON.stringify(mBarSticky))
await shot('03c-doc-scrolled')
await evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`)
await sleep(400)

/* ---------- 3d. lazy translation on the phone: 10 lines per batch, scroll / stop / continue ---------- */

const submitUrl = async (u) => {
  await evaluate(`(() => { const i = document.getElementById('url'); i.value = ${JSON.stringify(u)}; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await clickSelector('#submit-btn')
}
const docState = () => evaluate(`(() => {
  const li = document.getElementById('line-more')
  const btn = document.getElementById('line-more-btn')
  return {
    total: document.querySelectorAll('#lines .line').length,
    filled: document.querySelectorAll('#lines .line-en:not(.is-pending)').length,
    pending: document.querySelectorAll('#lines .line-en.is-pending').length,
    moreHidden: li.hidden,
    moreText: btn.innerText,
    docEndHidden: document.getElementById('doc-end').hidden,
    status: document.getElementById('reader-status').innerText,
  }
})()`)

// scrolling: the first batch is translated, the rest waits until the reader scrolls down to the row
await clickSelector('#back-btn')
await sleep(400)
await submitUrl(LAZY_URL)
s = await waitStatus((t) => /已翻译 10 \/ \d+ 行/.test(t) || t.includes('翻译完成') || t.includes('已缓存') || t.includes('中断') || t.includes('失败'), 120000)
let lazy = await docState()
ok(
  /已翻译 10 \/ 17 行 · 下滑继续翻译/.test(s) && lazy.total === 17 && lazy.filled === 10 && lazy.pending === 7 && !lazy.moreHidden && /继续翻译 · 剩 7 行/.test(lazy.moreText) && lazy.docEndHidden,
  'phone: first batch = 10 lines, the rest waits behind the "continue" row',
  JSON.stringify({ status: s, total: lazy.total, filled: lazy.filled, more: lazy.moreText }),
)
await shot('03d-lazy-first-batch')
const tLazy = Date.now()
while (Date.now() - tLazy < 180000) {
  const st = await evaluate(`(() => { const li = document.getElementById('line-more'); if (li && !li.hidden) li.scrollIntoView({ block: 'center', behavior: 'instant' }); return document.getElementById('reader-status').innerText })()`)
  if (/翻译完成/.test(st)) break
  await sleep(300)
}
lazy = await docState()
ok(
  /^17 行 · 翻译完成$/.test(lazy.status) && lazy.filled === 17 && lazy.pending === 0 && lazy.moreHidden && !lazy.docEndHidden,
  'phone: scrolling to the row translates the next batch until the article is complete',
  JSON.stringify({ status: lazy.status, filled: lazy.filled }),
)
await shot('03e-lazy-done')

// stopping during the first batch, then continuing from the row
await clickSelector('#back-btn')
await sleep(400)
await submitUrl(STOP_URL)
s = await waitStatus((t) => t.includes('正在翻译第 1–10 行'), 60000)
ok(s.includes('正在翻译第 1–10 行'), 'phone: a fresh article starts with the first batch of 10 lines', s)
await clickSelector('#stop-read')
s = await waitStatus((t) => t.includes('已停止翻译'), 8000)
lazy = await docState()
ok(
  /已停止翻译 · 0 \/ 17 行/.test(s) && !lazy.moreHidden && /继续翻译 · 剩 17 行/.test(lazy.moreText) && lazy.filled === 0,
  'phone: stopping keeps the "continue" row instead of giving up',
  JSON.stringify({ status: s, text: lazy.moreText }),
)
await shot('03f-lazy-stopped')
await clickSelector('#line-more-btn')
s = await waitStatus((t) => /已翻译 10 \/ \d+ 行/.test(t) || t.includes('中断') || t.includes('失败'), 120000)
lazy = await docState()
ok(
  /已翻译 10 \/ 17 行 · 下滑继续翻译/.test(s) && lazy.filled === 10 && lazy.pending === 7 && /继续翻译 · 剩 7 行/.test(lazy.moreText),
  'phone: tapping the row resumes and translates the next 10 lines',
  JSON.stringify({ status: s, filled: lazy.filled }),
)
await clickSelector('#back-btn')
await sleep(400)

// back to the short article for the word card / TTS sections (served from the SQLite cache)
await submitUrl(FIXTURE_URL)
s = await waitStatus((t) => t.includes('已缓存') || t.includes('翻译完成') || t.includes('失败') || t.includes('中断'), 60000)
ok(
  s.includes('已缓存') && (await evaluate(`document.querySelectorAll('#lines .line-en:not(.is-pending)').length`)) === 10,
  'phone: the short article reopens from the cache for the remaining sections',
  s,
)

/* ---------- 3g. subscriptions (RSS) over the native network stack ---------- */

const FEED_URL = FIXTURE_URL + 'feed.xml'
await clickSelector('#back-btn')
await sleep(400)
await clickSelector('#subs-btn')
await waitFor(`document.getElementById('subs-dialog')?.open`, 5000)
const subsLoaded = await waitFor(`(() => {
  const e = document.getElementById('subs-empty')
  const c = document.getElementById('subs-count-text').innerText
  return e.innerText !== '正在读取…' && (c || !e.hidden) ? true : null
})()`, 8000)
ok(!!subsLoaded, 'phone: the subscriptions dialog opens and lists what is stored')
const feedsBefore = await evaluate(`document.querySelectorAll('#subs-list .subs-feed').length`)
await evaluate(`(() => { const i = document.getElementById('subs-url'); i.value = ${JSON.stringify(FEED_URL)}; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
await clickSelector('#subs-add')
const subAdded = await waitFor(`(() => {
  const st = document.getElementById('subs-status').innerText
  const li = [...document.querySelectorAll('#subs-list .subs-feed')].find((x) => x.querySelector('.subs-feed-title')?.innerText === '手机测试订阅')
  if (!/已订阅/.test(st) || !li) return null
  return {
    status: st,
    items: [...li.querySelectorAll('.subs-open .subs-item-title')].map((x) => x.innerText),
    feeds: document.querySelectorAll('#subs-list .subs-feed').length,
  }
})()`, 30000)
const subsApi = (await api('GET', '/api/subscriptions')).j.feeds?.find((f) => f.url === FEED_URL)
ok(
  subAdded && subAdded.items.join('|') === '订阅测试：第一篇|订阅测试：第二篇' && subAdded.feeds === feedsBefore + 1 && subsApi?.unread === 2,
  'phone: subscribing to a feed URL fetches and parses it over the native network stack',
  JSON.stringify({ status: subAdded?.status, items: subAdded?.items, unread: subsApi?.unread }),
)
await shot('03g-subscriptions')
await clickSelector('#subs-list .subs-feed[data-feed="' + subsApi.id + '"] .subs-open')
s = await waitStatus((t) => t.includes('已缓存') || t.includes('翻译完成') || t.includes('失败') || t.includes('中断'), 60000)
const subRead = (await api('GET', '/api/subscriptions')).j.feeds?.find((f) => f.url === FEED_URL)
ok(
  !(await evaluate(`document.getElementById('subs-dialog').open`)) && s.includes('已缓存') && subRead?.unread === 1 && subRead.items[0].read === true && subRead.items[1].read === false,
  'phone: tapping a subscription item marks it read and opens the article through the normal read flow',
  JSON.stringify({ status: s, unread: subRead?.unread, read: subRead?.items?.map((x) => x.read) }),
)
await sleep(300)
ok(
  !(await evaluate(`document.getElementById('subs-count').hidden`)) && (await evaluate(`document.getElementById('subs-btn').title`)).includes('未读'),
  'phone: the unread badge on the top bar follows',
  await evaluate(`document.getElementById('subs-btn').title`),
)

/* ---------- 4. word card: offline dictionary, examples, roots ---------- */

const pick = await evaluate(`(async () => {
  const lines = [...document.querySelectorAll('#lines .line .line-en')]
  const post = async (path, body) => (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()
  for (let li = 0; li < lines.length; li++) {
    for (const n of lines[li].childNodes) {
      if (n.nodeType !== 3) continue
      for (const m of n.textContent.matchAll(/[A-Za-z]{6,}/g)) {
        const wd = await post('/api/word', { word: m[0], dictOnly: true })
        if (wd.source === 'dict' && wd.meanings?.length >= 1 && wd.examples?.length >= 1) {
          const lk = await (await fetch('/api/roots/lookup?word=' + encodeURIComponent(m[0]))).json()
          return { word: m[0], line: li, base: wd.base, roots: Boolean(lk.entry) }
        }
      }
    }
  }
  return null
})()`)
ok(!!pick, 'found a dictionary word on the page', pick ? `${pick.word} → ${pick.base} (line ${pick.line})` : '')
if (pick) {
  const pos = await evaluate(`(() => {
    const p = document.querySelectorAll('#lines .line .line-en')[${pick.line}]
    for (const n of p.childNodes) {
      if (n.nodeType !== 3) continue
      const m = new RegExp('\\\\b' + ${JSON.stringify(pick.word)} + '\\\\b', 'i').exec(n.textContent)
      if (!m) continue
      const r = document.createRange()
      r.setStart(n, m.index)
      r.setEnd(n, m.index + m[0].length)
      window.scrollTo({ top: Math.max(0, window.scrollY + r.getBoundingClientRect().top - window.innerHeight / 2), behavior: 'instant' })
      const b = r.getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    }
    return null
  })()`)
  await sleep(400)
  await clickAt(pos.x, pos.y)
  const card = await waitFor(`(() => {
    const p = document.getElementById('word-pop')
    if (!p.matches(':popover-open')) return null
    const m = document.getElementById('wp-meaning').innerText.trim()
    if (!m || m.includes('查询中')) return null
    return {
      word: document.getElementById('wp-word').innerText,
      meaning: m,
      source: document.getElementById('wp-source').innerText,
      examples: document.querySelectorAll('#wp-example-list .ex-item').length,
      roots: document.getElementById('wp-roots').hidden ? 0 : document.querySelectorAll('#wp-root-list li').length,
      addLabel: document.getElementById('wp-add').innerText,
    }
  })()`, 15000)
  console.log('  word card:', JSON.stringify(card))
  ok(card && card.word.toLowerCase() === pick.word.toLowerCase() && card.source.startsWith('离线词典') && /[\u4e00-\u9fff]/.test(card.meaning) && card.examples >= 1, 'word card opens on tap with the offline dictionary meaning and examples', `${card?.source} · ${card?.examples} sentences`)
  ok((card?.roots > 0) === pick.roots, 'root breakdown shown exactly for words in the cigen library', `${pick.word}: ${card?.roots} morphemes`)
  await shot('04-word-card')
  if (card) {
    await clickSelector('#wp-add')
    const vocab = await waitFor(`(async () => { const j = await (await fetch('/api/vocab')).json(); return j.count >= 1 ? j : null })()`, 8000)
    ok(vocab && vocab.words.some((w) => w.word.toLowerCase() === pick.word.toLowerCase()), 'add to vocabulary book', vocab?.words?.[0]?.word)
    const favBtn = await waitFor(`(() => { const b = document.querySelector('#wp-example-list [data-ex-fav]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`, 8000)
    if (favBtn) await clickAt(favBtn.x, favBtn.y)
    const favs = await waitFor(`(async () => { const j = await (await fetch('/api/favorites')).json(); return j.count >= 1 ? j : null })()`, 8000)
    ok(favs && favs.items.some((f) => f.word.toLowerCase() === pick.word.toLowerCase()), 'favourite an example sentence', favs?.items?.[0]?.en?.slice(0, 40))
    await shot('05-word-card-saved')

    // the head with × stays fixed while only the card body scrolls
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
    console.log('  word card head:', JSON.stringify(cardHead))
    ok(
      cardHead.headOutsideBody && cardHead.bodyOverflow === 'auto' && cardHead.popOverflow === 'hidden' && cardHead.scrolled > 100 && Math.abs(cardHead.moved) < 1 && cardHead.closeVisible && cardHead.popHeight <= cardHead.vh * 0.7 + 1,
      'word card: the head with × stays fixed while only the body scrolls',
      `moved ${cardHead.moved}px · body scrolled ${cardHead.scrolled}px`,
    )

    // tapping a blank part of the page closes the word card (no Escape needed)
    const blank = await evaluate(`(() => {
      const pop = document.getElementById('word-pop')
      const w = document.documentElement.clientWidth
      const h = window.innerHeight
      for (let y = 60; y < h - 8; y += 20) {
        for (let x = 4; x < w - 4; x += 20) {
          const el = document.elementFromPoint(x, y)
          if (!el || pop.contains(el)) continue
          if (el.closest?.('.reader-bar, .reader-top, .line-en, .topbar')) continue
          return { x, y, hit: el.id || el.className || el.tagName }
        }
      }
      return null
    })()`)
    if (blank) await clickAt(blank.x, blank.y)
    await sleep(350)
    ok(
      Boolean(blank) && !(await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)),
      'phone: tapping a blank area of the page closes the word card',
      JSON.stringify(blank),
    )
    if (await evaluate(`document.getElementById('word-pop').matches(':popover-open')`)) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      await sleep(300)
    }
  }
}

/* ---------- 5. classification ---------- */

await clickSelector('#classify-btn')
await waitFor(`document.getElementById('classify-dialog')?.open`, 5000)
const cls = await waitFor(`(() => {
  const groups = document.querySelectorAll('#cl-groups-wrap .cl-group').length
  const empty = document.querySelector('#cl-groups-wrap .cl-empty') ? 1 : 0
  return groups || empty ? { groups, empty, stats: [...document.querySelectorAll('#cl-article-body .cl-stat')].map((x) => x.innerText.replace(/\\s+/g, ' ')) } : null
})()`, 20000)
ok(cls && cls.groups > 0, 'article words grouped by root / prefix / suffix', `${cls?.groups} groups · ${cls?.stats?.join(' | ')}`)
await shot('06-classify')
await clickSelector('#classify-close')
await sleep(300)

/* ---------- 6. TTS inside the WebView (module worker + wasm) ---------- */

for (const voice of ['heart', 'wren']) {
  const t = await evaluate(`(async () => {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Hello there. This is the app reading English aloud.', voice: ${JSON.stringify(voice)} }) })
    const b = await r.arrayBuffer()
    return { status: r.status, type: r.headers.get('content-type'), hdr: r.headers.get('x-voice'), seconds: Number(r.headers.get('x-audio-seconds')), bytes: b.byteLength }
  })()`)
  console.log(`  tts ${voice}:`, JSON.stringify(t))
  ok(t.status === 200 && t.type === 'audio/wav' && t.bytes > 44 + 24000 && t.seconds > 1, `TTS ${voice} renders WAV in the WebView worker`, `${t.bytes} bytes · ${t.seconds}s`)
}

// NeuTTS Mini 1: native plugin (libneutts.so through JNI). The first call copies assets/neutts to filesDir once and
// loads the model; English (Amelia) and Mandarin (Wei) are checked here.
if (ARM64) {
  const neuStatus = await evaluate(`window.Capacitor.Plugins.NeuTts.status()`)
  console.log('  neutts status:', JSON.stringify(neuStatus))
  ok(neuStatus.supported === true && neuStatus.telemetry === false && neuStatus.voices.length === 5 && neuStatus.sampleRate === 24000, 'NeuTts plugin registered: 5 voices, 24 kHz, telemetry off', `${neuStatus.version || ''} · telemetry=${neuStatus.telemetry}`)
  for (const [voice, text] of [['neu-amelia', 'Hello there. This is the app reading English aloud.'], ['neu-wei', '你好，这是一段在手机上合成的中文测试。']]) {
    const t = await evaluate(`(async () => {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: ${JSON.stringify(text)}, voice: ${JSON.stringify(voice)} }) })
      const b = await r.arrayBuffer()
      return { status: r.status, type: r.headers.get('content-type'), hdr: r.headers.get('x-voice'), seconds: Number(r.headers.get('x-audio-seconds')), ms: Number(r.headers.get('x-synth-ms')), loadMs: Number(r.headers.get('x-load-ms')), bytes: b.byteLength, err: r.status === 200 ? '' : new TextDecoder().decode(b).slice(0, 300) }
    })()`)
    console.log(`  tts ${voice}:`, JSON.stringify(t))
    ok(t.status === 200 && t.type === 'audio/wav' && t.bytes > 44 + 12000 && t.seconds > 0.5, `NeuTTS ${voice} renders WAV natively on the phone`, `${t.bytes} bytes · ${t.seconds}s · synth ${t.ms} ms · load ${t.loadMs} ms${t.err ? ' · ' + t.err : ''}`)
  }
} else {
  console.log('  SKIP  NeuTTS: this device has no arm64-v8a (the native library is arm64-only)')
}

// real playback from the first line (user gesture), highlight, stop
// (record the active lines in order and any toast that pops up while reading; a toast left over from an earlier step
// is not counted)
await evaluate(`(() => {
  window.__playSeen = []
  window.__playToasts = []
  const lines = document.getElementById('lines')
  new MutationObserver(() => {
    const i = [...lines.querySelectorAll('.line')].findIndex((li) => li.classList.contains('is-active'))
    if (i >= 0 && window.__playSeen[window.__playSeen.length - 1] !== i) window.__playSeen.push(i)
  }).observe(lines, { subtree: true, attributes: true, attributeFilter: ['class'] })
  const t = document.getElementById('toast')
  new MutationObserver(() => { if (!t.hidden) window.__playToasts.push(t.textContent) }).observe(t, { attributes: true, attributeFilter: ['hidden'] })
  window.scrollTo(0, 0)
})()`)
await sleep(400)
await clickSelector('#play-btn')
s = await waitStatus((t) => t.startsWith('正在朗读'), 40000)
ok(s.startsWith('正在朗读'), 'playback started on the device', s)
await sleep(1800)
const playing = await evaluate(`(() => ({ active: [...document.querySelectorAll('#lines .line')].findIndex((li) => li.classList.contains('is-active')), label: document.querySelector('#play-btn .play-label').innerText }))()`)
ok(playing.active >= 0 && playing.label === '停止阅读', 'active line highlighted while reading', `line ${playing.active}`)
// line 2 (index 1) is the author name "拾页", left in Chinese, so it has no English text: it is skipped without a
// toast or a pause and playback goes straight on to the next English line
const advanced = await waitFor(`(() => { const i = [...document.querySelectorAll('#lines .line')].findIndex((li) => li.classList.contains('is-active')); return i >= 2 ? i : null })()`, 30000)
ok(advanced >= 2, 'playback reaches the line after the Chinese author line', `line ${advanced}`)
const skipState = await evaluate(`({ seen: window.__playSeen, authorEn: document.querySelectorAll('#lines .line-en')[1]?.innerText || '', toasts: window.__playToasts, status: document.getElementById('reader-status').innerText, label: document.querySelector('#play-btn .play-label').innerText })`)
ok(
  skipState.toasts.length === 0 &&
    skipState.label === '停止阅读' &&
    !/暂停/.test(skipState.status) &&
    (/[A-Za-z]/.test(skipState.authorEn) || !skipState.seen.includes(1)),
  'a line without English text is skipped silently: no toast, no pause',
  JSON.stringify(skipState),
)
await shot('07-playing')
await clickSelector('#play-btn')
await sleep(500)
ok((await status()).includes('已停止朗读'), 'playback stopped', await status())

/* ---------- 6b. e-books: IndexedDB shelf, bundled foliate-js reader, offline dictionary lookup ---------- */

const BOOK_TITLE = 'The Little Garden'
await clickSelector('#books-btn')
const devShelf = await waitFor(`(() => {
  const d = document.getElementById('books-dialog')
  if (!d.open) return null
  const e = document.getElementById('books-empty')
  if (e.hidden || e.innerText === '正在读取书架…') return null
  const r = d.getBoundingClientRect()
  const panel = document.getElementById('books-panel').getBoundingClientRect()
  return {
    items: document.querySelectorAll('#books-list .book-item').length,
    left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), height: Math.round(r.height),
    panelHeight: Math.round(panel.height), vw: document.documentElement.clientWidth, vh: window.innerHeight,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }
})()`, 8000)
console.log('  device books shelf:', JSON.stringify(devShelf))
ok(
  devShelf && devShelf.left >= 0 && devShelf.right <= devShelf.vw + 0.5 && devShelf.bottom <= devShelf.vh + 0.5 && !devShelf.overflow &&
    devShelf.height >= devShelf.vh * 0.75 && devShelf.panelHeight >= 150,
  'device: the e-book shelf opens as a tall bottom sheet',
  JSON.stringify(devShelf),
)
const booksBefore = await evaluate(`[...document.querySelectorAll('#books-list .book-item .history-item-title')].map((x) => x.innerText)`)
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
const devListed = await waitFor(`(() => {
  const item = [...document.querySelectorAll('#books-list .book-item')].find((x) => x.querySelector('.history-item-title').innerText === ${JSON.stringify(BOOK_TITLE)})
  if (!item) return null
  return {
    meta: item.querySelector('.history-item-meta').innerText,
    status: document.getElementById('books-status').innerText,
    total: document.querySelectorAll('#books-list .book-item').length,
  }
})()`, 15000)
console.log('  device book imported:', JSON.stringify(devListed))
ok(
  devListed && /Ada Writer/.test(devListed.meta) && /EPUB/.test(devListed.meta) && /已导入 1 本电子书/.test(devListed.status) && devListed.total === booksBefore.length + 1,
  'device: importing an EPUB stores it in IndexedDB with its metadata',
  JSON.stringify(devListed),
)
const devBookId = await evaluate(`(() => {
  const item = [...document.querySelectorAll('#books-list .book-item')].find((x) => x.querySelector('.history-item-title').innerText === ${JSON.stringify(BOOK_TITLE)})
  return item?.dataset.book || ''
})()`)
await clickSelector('#books-list .book-item[data-book="' + devBookId + '"] .history-open')
const devBook = await waitFor(`(() => {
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
console.log('  device book opened:', JSON.stringify(devBook))
ok(
  devBook && devBook.title === BOOK_TITLE && devBook.toc && devBook.tocCount === '2' && devBook.dialogClosed && /^\?book=/.test(devBook.query),
  'device: the bundled foliate-js renders the EPUB with title, table of contents and ?book= in the URL',
  JSON.stringify({ title: devBook?.title, toc: devBook?.tocCount, query: devBook?.query }),
)
ok(
  devBook && !devBook.script && devBook.scriptTags === 0 && !devBook.onclick,
  'device: scripts and inline event handlers are stripped from book markup',
  JSON.stringify({ script: devBook?.script, tags: devBook?.scriptTags, onclick: devBook?.onclick }),
)
ok(
  devBook && !devBook.overflow && devBook.stage.left >= 0 && devBook.stage.right <= devBook.vw + 0.5 && devBook.stage.height >= 280 &&
    devBook.prevLeft >= 0 && devBook.nextRight <= devBook.vw + 0.5 && devBook.sliderWidth >= 60,
  'device: the e-book reader fits the phone (stage, page buttons and progress slider inside the viewport)',
  JSON.stringify({ stage: devBook?.stage, prevLeft: devBook?.prevLeft, nextRight: devBook?.nextRight, slider: devBook?.sliderWidth }),
)
await shot('07b-book')

const devWord = await evaluate(`(() => {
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
ok(!!devWord, 'device: found a dictionary word inside the rendered book page', JSON.stringify(devWord))
if (devWord) {
  await clickAt(devWord.x, devWord.y)
  const devCard = await waitFor(`(() => {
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
  console.log('  device book word card:', JSON.stringify(devCard))
  ok(
    devCard && devCard.word.toLowerCase() === 'recent' && /离线词典/.test(devCard.source) &&
      devCard.left >= 0 && devCard.right <= devCard.vw + 0.5 && devCard.top >= 0 && devCard.bottom <= devCard.vh + 0.5 &&
      devCard.left <= devWord.x && devWord.x <= devCard.right,
    'device: tapping a word in the book opens the word card (offline dictionary) next to the word inside the viewport',
    JSON.stringify(devCard),
  )
  await evaluate(`document.getElementById('wp-close').click()`)
  await sleep(200)
}

await clickSelector('#book-toc-btn')
const devToc = await waitFor(`(() => {
  const d = document.getElementById('book-toc-dialog')
  if (!d.open) return null
  const items = [...d.querySelectorAll('#book-toc-list .nav-open')].map((b) => b.innerText)
  return items.length ? items : null
})()`, 5000)
ok(devToc && devToc.join('|') === 'Chapter One|Chapter Two', 'device: the contents dialog lists both chapters', JSON.stringify(devToc))
await clickSelector('#book-toc-list .nav-item:nth-child(2) .nav-open')
const devCh2 = await waitFor(`(() => {
  const v = document.querySelector('#book-stage foliate-view')
  const t = v.renderer.getContents()[0]?.doc?.body?.innerText || ''
  return !document.getElementById('book-toc-dialog').open && t.includes('Second chapter begins') ? t.slice(0, 50) : null
})()`, 10000)
ok(!!devCh2, 'device: picking a chapter in the contents jumps to it', String(devCh2))
const devBefore = await evaluate(`Number(document.getElementById('book-progress').value)`)
await clickSelector('#book-next')
const devNext = await waitFor(`(() => { const v = Number(document.getElementById('book-progress').value); return v > ${devBefore} ? v : null })()`, 5000)
ok(!!devNext, 'device: the next-page button turns the page and updates progress', `${devBefore} → ${devNext}`)
await clickSelector('#book-back')
const devShelfBack = await waitFor(`(() => {
  const d = document.getElementById('books-dialog')
  if (!d.open || !document.getElementById('view-book').hidden) return null
  const item = document.querySelector('#books-list .book-item[data-book="' + ${JSON.stringify(devBookId)} + '"]')
  if (!item) return null
  return { meta: item.querySelector('.history-item-meta').innerText, query: location.search, hero: !document.getElementById('view-hero').hidden }
})()`, 8000)
console.log('  device shelf after back:', JSON.stringify(devShelfBack))
ok(devShelfBack && devShelfBack.hero && devShelfBack.query === '' && /已读/.test(devShelfBack.meta), 'device: back saves progress, returns to the shelf and clears ?book=', JSON.stringify(devShelfBack))

await clickSelector('#books-list .book-item[data-book="' + devBookId + '"] .history-open')
const devReopened = await waitFor(`(() => {
  if (document.getElementById('view-book').hidden) return null
  const v = document.querySelector('#book-stage foliate-view')
  if (!v || !v.book || !document.getElementById('book-loading').hidden) return null
  const c = v.renderer?.getContents?.()[0]
  if (!c) return null
  return { pct: Number(document.getElementById('book-progress').value), percent: document.getElementById('book-percent').innerText }
})()`, 15000)
ok(devReopened && devReopened.pct > 0.3, 'device: reopening restores the saved position from IndexedDB', JSON.stringify(devReopened))
await clickSelector('#book-back')
await waitFor(`document.getElementById('books-dialog')?.open && document.querySelectorAll('#books-list .book-item[data-book="' + ${JSON.stringify(devBookId)} + '"]').length === 1`, 8000)
await clickSelector('#books-list .book-item[data-book="' + devBookId + '"] .history-remove')
const devGone = await waitFor(`(() => {
  const left = [...document.querySelectorAll('#books-list .book-item .history-item-title')].map((x) => x.innerText)
  return left.length === ${booksBefore.length} && !left.includes(${JSON.stringify(BOOK_TITLE)}) ? left : null
})()`, 8000)
ok(!!devGone, 'device: deleting removes only the test book from the shelf', JSON.stringify(devGone))
await clickSelector('#books-close')
await sleep(250)
ok(!(await evaluate(`document.getElementById('books-dialog').open`)) && !(await evaluate(`document.getElementById('view-hero').hidden`)), 'device: the shelf dialog closes back to the hero')

/* ---------- 7. persistence across a restart (SQLite) ---------- */

const before = await evaluate(`(async () => {
  await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ level: 'junior' }) })
  const j = await (await fetch('/api/settings')).json()
  const sf = ((await (await fetch('/api/subscriptions')).json()).feeds || []).find((f) => f.url === ${JSON.stringify(FEED_URL)})
  return { vocab: (await (await fetch('/api/vocab')).json()).count, favs: (await (await fetch('/api/favorites')).json()).count, history: (await (await fetch('/api/history')).json()).items.length, settings: j.ollamaUrl, level: j.level, subs: sf ? { unread: sf.unread, read: sf.items.map((x) => x.read) } : null }
})()`)
if (RESTART) {
  ws.close()
  adb('shell', 'am', 'force-stop', PKG)
  await sleep(1500)
  adb('shell', 'am', 'start', '-n', PKG + '/.MainActivity')
  await sleep(3000)
  forwardDevtools()
  const page2 = await connect()
  const ws2 = new WebSocket(page2.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws2.onopen = res
    ws2.onerror = () => rej(new Error('ws error'))
  })
  const pending2 = new Map()
  let id2 = 0
  ws2.onmessage = (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending2.has(m.id)) {
      const p = pending2.get(m.id)
      pending2.delete(m.id)
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result)
    } else if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text))
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error ' + m.params.args.map((a) => a.value ?? a.description).join(' '))
  }
  const send2 = (method, params = {}) => new Promise((res, rej) => { const i = ++id2; pending2.set(i, { res, rej }); ws2.send(JSON.stringify({ id: i, method, params })) })
  const ev2 = async (expression) => { const r = await send2('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value }
  await send2('Runtime.enable')
  await send2('Page.enable')
  const again = await (async () => { for (let i = 0; i < 80; i++) { const v = await ev2(`window.fetch.name === 'patchedFetch' && document.querySelectorAll('#voice-menu [role="option"]').length === 15 && !document.getElementById('view-hero').hidden`); if (v) return true; await sleep(250) } return false })()
  ok(again, 'app relaunched after force-stop')
  const after = await ev2(`(async () => { const j = await (await fetch('/api/settings')).json(); const h = (await (await fetch('/api/history')).json()).items; const sf = ((await (await fetch('/api/subscriptions')).json()).feeds || []).find((f) => f.url === ${JSON.stringify(FEED_URL)}); return { vocab: (await (await fetch('/api/vocab')).json()).count, favs: (await (await fetch('/api/favorites')).json()).count, history: h.length, historyTop: h[0]?.url || '', settings: j.ollamaUrl, level: j.level, cache: [...(await (await fetch('/api/vocab')).json()).words].map((w) => w.word), subs: sf ? { unread: sf.unread, read: sf.items.map((x) => x.read) } : null } })()`)
  console.log('  before restart:', JSON.stringify(before), '· after:', JSON.stringify(after))
  ok(after.vocab === before.vocab && after.vocab >= 1, 'vocabulary book survives a restart (SQLite)', `${after.vocab} word(s): ${after.cache.join(', ')}`)
  ok(after.favs === before.favs && after.favs >= 1, 'favourites survive a restart (SQLite)', String(after.favs))
  ok(before.history >= 1 && after.history === before.history && after.historyTop === FIXTURE_URL, 'reading history survives a restart (SQLite)', `${after.history} item(s) · ${after.historyTop}`)
  ok(after.settings === before.settings, 'model settings survive a restart (SQLite)', after.settings)
  ok(before.level === 'junior' && after.level === 'junior', 'learning level survives a restart (SQLite)', after.level)
  ok(
    before.subs && after.subs && before.subs.unread === 1 && after.subs.unread === before.subs.unread && after.subs.read.join(',') === 'true,false',
    'subscriptions and their read flags survive a restart (SQLite settings table)',
    JSON.stringify(after.subs),
  )
  // back to "off" so the article is served from the cache written earlier
  await ev2(`fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ level: 'off' }) }).then((r) => r.json())`)
  // the translated article is still cached: reopening the same URL streams from SQLite without Ollama
  await ev2(`(() => { const i = document.getElementById('url'); i.value = ${JSON.stringify(FIXTURE_URL)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('submit-btn').click() })()`)
  let s2 = ''
  for (let i = 0; i < 80; i++) { s2 = await ev2(`document.getElementById('reader-status').innerText`); if (/已缓存|翻译完成|失败|中断/.test(s2)) break; await sleep(250) }
  ok(s2.includes('已缓存'), 'translated article is cached in SQLite and streams from the cache after restart', s2)
  await shot('08-after-restart')
  // put the phone back the way it was before the test (the fixture's history entry is removed as well)
  const restored = await ev2(RESTORE)
  console.log('  restored:', JSON.stringify(restored))
  ok(
    restored.vocab === snapshot.vocab.length && restored.favs === snapshot.favs.length && restored.level === snapshot.level && restored.history === snapshot.history && restored.subs === snapshot.subs,
    'phone data restored after the test (vocabulary book, favourites, level, subscriptions, no fixture in history)',
    JSON.stringify(restored),
  )
  ws2.close()
} else {
  // --no-restart: put the level back so the stored settings stay as they were
  await evaluate(`fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ level: 'off' }) }).then((r) => r.json())`)
  const restored = await evaluate(RESTORE)
  console.log('  restored:', JSON.stringify(restored))
  ok(restored.vocab === snapshot.vocab.length && restored.favs === snapshot.favs.length && restored.level === snapshot.level && restored.history === snapshot.history && restored.subs === snapshot.subs, 'phone data restored after the test', JSON.stringify(restored))
}

/* ---------- 8. console ---------- */

const ignored = errors.filter((e) => !/favicon/.test(e))
ok(ignored.length === 0, 'no console errors or exceptions', ignored.slice(0, 3).join(' | '))

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} passed, ${fail} failed`)
fixture.close()
process.exit(fail ? 1 : 0)
