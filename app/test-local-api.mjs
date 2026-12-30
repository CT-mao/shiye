// Node test of the app's local API — the routes the WebView calls through the bridge (src/bridge.js -> src/local-api.js).
//   node test-local-api.mjs            (run `npm run build` first: the bundled dist/ is what the app ships)
// Uses the bundled assets read from disk, the in-memory storage adapter, and the real network for Ollama (if running).
// When the desktop reader server (http://127.0.0.1:8081) is up, responses are compared with it field by field.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { boot } from './src/boot.js'
import { MemoryStorage } from './src/storage.js'
import { handleApi } from './src/local-api.js'
import { sha1Hex } from './src/core/read.js'
import { listTranslateModels, pickDefaultModel } from './src/core/translate.js'

const APP = dirname(fileURLToPath(import.meta.url))
const DIST = join(APP, 'dist')
const SERVER = (process.argv[2] || 'http://127.0.0.1:8081').replace(/\/$/, '')

const storage = new MemoryStorage()
const load = async (url, rel) => {
  const buf = await readFile(join(DIST, rel))
  return {
    ok: true,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    text: async () => buf.toString('utf8'),
  }
}
await boot({ storage, baseUrl: pathToFileURL(DIST + '/').href, load })

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`)
}
const call = async (method, path, body, opts) => {
  const r = await handleApi(method, path, body, opts)
  const ct = r.headers.get('content-type') || ''
  const data = ct.includes('ndjson') ? await r.text() : ct.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer())
  return { status: r.status, j: data, r }
}
const get = (p) => call('GET', p)
const post = (p, b) => call('POST', p, b)
const del = (p) => call('DELETE', p)
const strip = (o, keys) => {
  const c = JSON.parse(JSON.stringify(o))
  for (const k of keys) delete c[k]
  return c
}
const deep = (a, b) => JSON.stringify(a) === JSON.stringify(b)

let serverUp = false
const srv = async (path, init) => {
  try {
    const r = await fetch(SERVER + path, init)
    const ct = r.headers.get('content-type') || ''
    return { status: r.status, j: ct.includes('json') ? await r.json() : await r.text() }
  } catch {
    return null
  }
}
serverUp = (await srv('/api/health'))?.status === 200

/* ---------- health / config ---------- */

const health = await get('/api/health')
ok(health.status === 200 && health.j.ok === true && health.j.tts === 10, 'health: 10 TTS voices bundled', JSON.stringify(health.j))

const config = await get('/api/config')
const cfg = config.j
ok(config.status === 200 && cfg.voices.length === 10 && cfg.voices[0].id === 'heart' && cfg.tts.defaultVoice === 'heart', 'config: 10 voices, default heart')
ok(cfg.features.dictionary === true && cfg.features.roots === true && cfg.features.wordLookup === true && cfg.features.favorites === true, 'config: dictionary / roots / word lookup / favourites enabled', JSON.stringify(cfg.features))
ok(typeof cfg.settings.ollamaUrl === 'string' && cfg.settings.ollamaUrl.startsWith('http'), 'config: settings carry ollamaUrl', cfg.settings.ollamaUrl)
ok(
  cfg.levels?.length === 8 && cfg.levels[0].id === 'off' && cfg.levels.find((l) => l.id === 'junior')?.name === '初中' && cfg.levels.find((l) => l.id === 'junior')?.words === 1985 && cfg.levels.find((l) => l.id === 'sat')?.words === 14617,
  'config: 8 learning levels with word counts',
  (cfg.levels || []).map((l) => `${l.id}:${l.words}`).join(' '),
)
console.log(`      provider ${cfg.provider} · model ${cfg.defaultModel} · chat ${cfg.chatModel || '-'} · ollama ${cfg.ollama}`)

if (serverUp) {
  const sc = await srv('/api/config')
  // The desktop server may be switched to an OpenAI-compatible provider on this machine, so the
  // provider-dependent fields are compared only when both sides use the same provider.
  ok(
    sc.status === 200 && deep(sc.j.voices, cfg.voices) && deep(sc.j.tts, cfg.tts) && deep(sc.j.features, cfg.features) && deep(sc.j.levels, cfg.levels),
    'config: voices, tts, features and learning levels identical to reader server /api/config',
  )
  if (sc.j.provider === cfg.provider) ok(deep(sc.j, cfg), 'config: identical to reader server /api/config (same provider)')
  else console.log(`SKIP  config: full equality (reader server uses provider "${sc.j.provider}", app "${cfg.provider}")`)
}

/* ---------- dictionary (offline) ---------- */

const dinfo = await get('/api/dict/info')
ok(dinfo.status === 200 && dinfo.j.words === 14617 && dinfo.j.sentences === 31284 && dinfo.j.phrases === 37162, 'dict info: 14,617 words / 31,284 sentences / 37,162 phrases', `${dinfo.j.words} / ${dinfo.j.sentences} / ${dinfo.j.phrases}`)
ok(dinfo.j.license === 'BSD-3-Clause' && dinfo.j.repo.includes('KyleBing/english-vocabulary'), 'dict info: upstream attribution kept')
if (serverUp) {
  const sd = await srv('/api/dict/info')
  ok(deep(sd.j, dinfo.j), 'dict info: identical to reader server')
}

const wDivided = await post('/api/word', { word: 'divided' })
ok(wDivided.status === 200 && wDivided.j.source === 'dict' && wDivided.j.base === 'divide' && wDivided.j.meanings?.length === 2 && wDivided.j.phrases?.length === 8 && wDivided.j.examples?.length === 3 && wDivided.j.exRemaining === 0, 'dict: "divided" resolves to divide (8 phrases, 3 examples)', `${wDivided.j.phonetic} · ${wDivided.j.phrases?.length} phrases`)
const wDiscussed = await post('/api/word', { word: 'discussed' })
ok(wDiscussed.status === 200 && wDiscussed.j.base === 'discuss' && wDiscussed.j.examples?.length === 2 && wDiscussed.j.exRemaining === 0, 'dict: inflection "discussed" -> discuss')
const wStark = await post('/api/word', { word: 'Starkly' })
ok(wStark.status === 200 && wStark.j.source === 'dict' && wStark.j.base === 'stark' && wStark.j.examples?.length === 3 && wStark.j.exRemaining === 3, 'dict: "Starkly" -> stark with 3 shown + 3 remaining', `exRemaining ${wStark.j.exRemaining}`)
const wNone = await post('/api/word', { word: 'zzzqqq', dictOnly: true })
ok(wNone.status === 200 && wNone.j.source === 'none' && !wNone.j.meaning, 'dictOnly: a word outside the dictionary never calls the model')
ok((await post('/api/word', { word: '' })).status === 400, 'error: word lookup without word')
ok((await post('/api/word', { word: '中文' })).status === 400, 'error: word lookup with non-English input')
if (serverUp) {
  for (const w of ['divided', 'discussed', 'Starkly', 'resilient']) {
    const a = strip((await post('/api/word', { word: w })).j, ['ms'])
    const s = strip((await srv('/api/word', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ word: w }) })).j, ['ms'])
    ok(deep(a, s), `dict: "${w}" identical to reader server`)
  }
}

/* ---------- example sentences (dictionary first) ---------- */

const ex1 = await post('/api/examples', { word: 'starkly', context: 'The two sides are starkly divided.' })
const first = ex1.j.examples || []
ok(ex1.status === 200 && first.length === 3 && ex1.j.exRemaining === 3 && ex1.j.source === 'dict', 'examples: dictionary serves 3 at a time without a model', `remaining ${ex1.j.exRemaining}`)
const ex2 = await post('/api/examples', { word: 'starkly', context: 'The two sides are starkly divided.', exclude: first.map((x) => x.en) })
ok(ex2.status === 200 && ex2.j.examples?.length === 3 && ex2.j.exRemaining === 0 && !ex2.j.examples.some((x) => first.some((y) => y.en === x.en)), 'examples: exclude= returns the next 3, no repeats')
const ex3 = await post('/api/examples', { word: 'starkly', context: 'The two sides are starkly divided.', refresh: true, skipDict: true })
ok(ex3.status >= 200 && (ex3.j.source === 'llm' || ex3.j.error), 'examples: refresh + skipDict asks the chat model (or reports none)', ex3.j.error || `${ex3.j.source} · ${ex3.j.examples?.length} examples`)
if (serverUp) {
  const s = await srv('/api/examples', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ word: 'starkly', context: 'The two sides are starkly divided.' }) })
  ok(deep(strip(s.j, ['ms']), strip(ex1.j, ['ms'])), 'examples: first batch identical to reader server')
}

/* ---------- vocabulary book + favourites ---------- */

const now = Date.now()
const added = await post('/api/vocab', {
  word: 'Serendipity',
  meaning: 'n. 意外发现珍奇事物的本领',
  phonetic: '/ˌserənˈdɪpəti/',
  examples: [{ en: 'Finding that cafe was pure serendipity.', zh: '发现那家咖啡馆纯属意外之喜。' }],
  context: { sentence: 'It was serendipity.', title: 'A walk', url: 'https://example.com/a' },
})
ok(added.status === 200 && added.j.count === 1 && added.j.entry.word === 'serendipity', 'vocab: add word with examples and context')
const added2 = await post('/api/vocab', { word: 'serendipity', meaning: 'n. 机缘巧合' })
ok(added2.status === 200 && added2.j.count === 1 && added2.j.entry.meaning === 'n. 机缘巧合' && added2.j.entry.examples.length === 1 && added2.j.entry.context.title === 'A walk', 'vocab: re-adding updates meaning, keeps examples/context')
await post('/api/vocab', { word: 'resilient', meaning: 'adj. 有韧性的' })
const vocab = await get('/api/vocab')
ok(vocab.status === 200 && vocab.j.count === 2 && vocab.j.words[0].word === 'resilient', 'vocab: list newest first')
ok(strip((await del('/api/vocab?word=resilient')).j, []) && (await get('/api/vocab')).j.count === 1, 'vocab: delete word')
ok((await del('/api/vocab?word=')).status === 400, 'error: vocab delete without word')
ok((await post('/api/vocab', { word: '' })).status === 400, 'error: vocab add without word')

const fav = await post('/api/favorites', { word: 'serendipity', en: 'Finding that cafe was pure serendipity.', zh: '发现那家咖啡馆纯属机缘巧合。' })
ok(fav.status === 200 && fav.j.count === 1 && fav.j.item.id === 'serendipity|finding that cafe was pure serendipity' && fav.j.existed === false, 'favorites: add example sentence', fav.j.item?.id)
const fav2 = await post('/api/favorites', { word: 'Serendipity', en: 'Finding that cafe was pure serendipity.', zh: '发现那家咖啡馆纯属机缘巧合。' })
ok(fav2.status === 200 && fav2.j.count === 1 && fav2.j.existed === true, 'favorites: same sentence is not duplicated')
ok((await get('/api/favorites')).j.items[0].en === 'Finding that cafe was pure serendipity.', 'favorites: list')
ok((await del('/api/favorites?id=' + encodeURIComponent(fav.j.item.id))).j.count === 0, 'favorites: delete by id')
ok((await del('/api/favorites?id=')).status === 400, 'error: favourite delete without id')

// looking a word up refreshes the saved vocabulary entry from the dictionary (syncSavedWord)
await post('/api/vocab', { word: 'divided', meaning: '旧的释义', phonetic: '', examples: [] })
await post('/api/word', { word: 'divided' })
const v2 = (await get('/api/vocab')).j.words.find((w) => w.word === 'divided')
ok(v2 && v2.meaning === wDivided.j.meaning && v2.phonetic === wDivided.j.phonetic && v2.examples.length === 3, 'vocab: dictionary lookup syncs meaning/phonetic/examples into the saved word', v2?.meaning?.split('\n')[0])
ok((await storage.loadVocab()).length === 2 && (await storage.loadVocab()).find((w) => w.word === 'divided').examples.length === 3, 'storage: SQLite contract round-trip (loadVocab)')

/* ---------- roots (cigen) ---------- */

const lib = await get('/api/roots/library')
ok(lib.status === 200 && lib.j.morphemes.length === 375 && lib.j.source.license === 'MIT' && lib.j.source.entries > 600, 'roots library: 375 morphemes', `${lib.j.source.entries} words · ${lib.j.source.libraryMorphemes} morphemes`)
const look = await get('/api/roots/lookup?word=divided')
ok(look.status === 200 && look.j.base === 'divide' && look.j.entry.components.map((c) => c.morpheme).join('+') === 'di+vide', 'roots lookup: divided -> di+vide', JSON.stringify(look.j.entry?.components?.map((c) => c.morpheme)))
const look2 = await get('/api/roots/lookup?word=zzzqqq')
ok(look2.status === 200 && look2.j.base === null, 'roots lookup: unknown word -> base null')
ok((await get('/api/roots/lookup?word=')).status === 400, 'error: roots lookup without word')
const cls = await post('/api/roots/classify', { title: 'Divided we stand', lines: ['The two sides are starkly divided.', 'They discussed a resilient plan.'] })
ok(cls.status === 200 && cls.j.words.divide && cls.j.groups.length > 0 && cls.j.stats.lines === 2 && cls.j.words.divide.lines[0] === 0, 'roots classify: finds divide + groups', `${cls.j.stats.matched} words, ${cls.j.stats.groups} groups`)
ok((await post('/api/roots/classify', { lines: [] })).status === 400, 'error: classify without text')
if (serverUp) {
  const sl = await srv('/api/roots/library')
  ok(deep(sl.j, lib.j), 'roots library: identical to reader server')
  const sk = await srv('/api/roots/lookup?word=divided')
  ok(deep(sk.j, look.j), 'roots lookup: identical to reader server')
  const scl = await srv('/api/roots/classify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Divided we stand', lines: ['The two sides are starkly divided.', 'They discussed a resilient plan.'] }) })
  const acl = await post('/api/roots/classify', { title: 'Divided we stand', lines: ['The two sides are starkly divided.', 'They discussed a resilient plan.'] })
  ok(deep(scl.j, acl.j), 'roots classify: identical to reader server')
}

/* ---------- settings (Ollama address is editable) ---------- */

const s0 = await get('/api/settings')
ok(s0.status === 200 && s0.j.ollamaUrl === 'http://127.0.0.1:11434' && s0.j.provider === 'ollama' && s0.j.openai.apiKeySet === false && s0.j.level === 'off', 'settings: defaults (Ollama at 127.0.0.1:11434, no API key, level off)')
ok((await post('/api/settings', { level: 'bogus' })).status === 400, 'settings: unknown learning level rejected')
const lv1 = await post('/api/settings', { level: 'CET4' })
ok(lv1.status === 200 && lv1.j.level === 'cet4', 'settings: learning level is normalised and saved', lv1.j.level)
ok(JSON.parse(await storage.getSetting('model')).level === 'cet4', 'storage: learning level persisted in the settings table')
const lvKeep = await post('/api/settings', { provider: 'ollama', ollamaUrl: '127.0.0.1:11434' })
ok(lvKeep.j.level === 'cet4', 'settings: updating other fields keeps the learning level')
const cfgLv = (await get('/api/config')).j
ok(cfgLv.settings.level === 'cet4', 'config: settings carry the learning level')
const lvOff = await post('/api/settings', { level: 'off' })
ok(lvOff.status === 200 && lvOff.j.level === 'off', 'settings: learning level can be switched back to "off"')
const s1 = await post('/api/settings', { provider: 'ollama', ollamaUrl: '192.168.1.50:11434' })
ok(s1.status === 200 && s1.j.ollamaUrl === 'http://192.168.1.50:11434', 'settings: "192.168.1.50:11434" -> http://192.168.1.50:11434', s1.j.ollamaUrl)
ok((await post('/api/settings', { provider: 'ollama', ollamaUrl: 'ftp://nope' })).status === 400, 'error: Ollama address must be http / https')
ok((await post('/api/settings', { provider: 'ollama', ollamaUrl: 'http://[bad' })).status === 400, 'error: malformed Ollama address rejected')
const saved = JSON.parse(await storage.getSetting('model'))
ok(saved.ollamaUrl === 'http://192.168.1.50:11434' && saved.provider === 'ollama', 'storage: settings persisted in the settings table')
const s2 = await post('/api/settings', { provider: 'ollama', ollamaUrl: '' })
ok(s2.status === 200 && s2.j.ollamaUrl === 'http://127.0.0.1:11434', 'settings: empty address falls back to the default')
ok((await post('/api/settings/test', { provider: 'ollama', ollamaUrl: 'http://127.0.0.1:9' })).status === 502, 'settings/test: unreachable Ollama -> 502 with message')
const tBad = await post('/api/settings/test', { provider: 'ollama', ollamaUrl: 'http://127.0.0.1:9' })
ok(/无法连接 Ollama/.test(tBad.j.error || ''), 'settings/test: error names the address it tried', tBad.j.error)
if (cfg.ollama) {
  const tOk = await post('/api/settings/test', { provider: 'ollama', ollamaUrl: 'http://127.0.0.1:11434' })
  ok(tOk.status === 200 && tOk.j.ok === true && tOk.j.ollamaUrl === 'http://127.0.0.1:11434' && Array.isArray(tOk.j.models), 'settings/test: live Ollama answers', `${tOk.j.models?.join(', ')} · chat ${tOk.j.chatModel}`)
  const tSaved = await post('/api/settings/test', { provider: 'ollama' })
  ok(tSaved.status === 200 && tSaved.j.ok === true, 'settings/test: without a url it probes the saved address')
} else {
  console.log('SKIP  settings/test live Ollama (Ollama is not running)')
}
ok((await post('/api/settings/test', { provider: 'openai', baseUrl: '' })).status === 400, 'settings/test: OpenAI without Base URL -> 400')
const oBad = await post('/api/settings/test', { provider: 'openai', baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'sk-test' })
ok(oBad.status === 502 && /无法连接/.test(oBad.j.error || ''), 'settings/test: unreachable OpenAI endpoint -> 502', oBad.j.error)

/* ---------- read: errors, cache, stream ---------- */

ok((await post('/api/read', { url: '' })).status === 400, 'read: empty url -> 400')
ok((await post('/api/read', { url: 'ftp://example.com/a' })).status === 400, 'read: non-http url -> 400')
const dead = await post('/api/read', { url: 'http://127.0.0.1:9/article' })
ok(dead.status === 502 && /无法访问该链接/.test(dead.j.error || ''), 'read: unreachable site -> 502 before streaming', dead.j.error)

const url = 'http://127.0.0.1:9/app-read-cache-test' // never reachable: refresh must fail while the cache stays usable
const installed = await listTranslateModels()
const model = pickDefaultModel(installed)
const key = await sha1Hex(`${model}|${url}`)
await storage.articlePut(key, {
  v: 1, model, url, finalUrl: url, site: 'example.com', title: '缓存文章', authors: ['拾页'], publishedAt: '2026-12-28',
  lang: 'zh', lines: ['第一行中文。', '第二行中文。'], en: ['First line in English.', 'Second line in English.'], titleEn: 'Cached article', truncated: false, ts: Date.now(),
})
const rd = await post('/api/read', { url })
const events = String(rd.j).trim().split('\n').map((l) => JSON.parse(l))
// the level is part of the cache key: an article cached under "off" is not served under another level
await post('/api/settings', { level: 'cet4' })
const rdLv = await post('/api/read', { url })
ok(rdLv.status === 502, 'read: cache is namespaced by learning level', `HTTP ${rdLv.status}`)
await post('/api/settings', { level: 'off' })
const evTypes = events.map((e) => e.type).join(',')
ok(rd.status === 200 && evTypes === 'meta,title,progress,line,line,done', 'read: cached article streams meta,title,progress,line,line,done', evTypes)
ok(events[0].cached === true && events[0].doc.model === model && events[0].doc.lines.length === 2, 'read: meta carries cached doc + model', events[0].doc.model)
ok(events[1].en === 'Cached article' && events[4].index === 1 && events[4].en === 'Second line in English.' && events[5].cached === true, 'read: title + line events carry the cached English')
ok((await storage.articleGet(key)).titleEn === 'Cached article', 'storage: article cache round-trip (articles table)')
const rdRef = await post('/api/read', { url, refresh: true })
ok(rdRef.status === 502, 'read: refresh bypasses the cache (tries to fetch again)')
ok((await storage.articleGet(key)) !== null, 'read: a failed refresh keeps the cached article')

const aborted = new AbortController()
aborted.abort()
let abortErr = null
try {
  await handleApi('POST', '/api/read', { url }, { signal: aborted.signal })
} catch (e) {
  abortErr = e
}
ok(abortErr?.name === 'AbortError', 'read: an already-aborted signal rejects with AbortError')

/* ---------- reading history ---------- */

const hist0 = await get('/api/history')
const h0 = hist0.j.items?.[0]
ok(
  hist0.status === 200 && Array.isArray(hist0.j.items) && hist0.j.items.length === 1 && h0.url === url && h0.title === '缓存文章' && h0.lines === 2 && h0.ts > 0,
  'history: a read article is recorded (failed reads are not)',
  JSON.stringify(h0),
)
const url2 = 'http://127.0.0.1:9/app-read-cache-test-2'
const key2 = await sha1Hex(`${model}|${url2}`)
await storage.articlePut(key2, {
  v: 1, model, url: url2, finalUrl: url2, site: 'example.com', title: '第二篇', authors: [], publishedAt: '', lang: 'zh', lines: ['另一篇。'], en: ['Another article.'], titleEn: 'Second', truncated: false, ts: Date.now(),
})
const rd2 = await post('/api/read', { url: url2 })
const hist1 = await get('/api/history')
ok(
  rd2.status === 200 && hist1.j.items.length === 2 && hist1.j.items[0].url === url2 && hist1.j.items[0].title === '第二篇' && hist1.j.items[1].url === url,
  'history: newest first, one entry per article',
  hist1.j.items.map((x) => x.title).join(' , '),
)
const rdAgain = await post('/api/read', { url })
const hist2 = await get('/api/history')
ok(rdAgain.status === 200 && hist2.j.items.length === 2 && hist2.j.items[0].url === url, 'history: re-reading an article moves it to the front without duplicating')
const hDel = await del('/api/history?url=' + encodeURIComponent(url2))
const hist3 = await get('/api/history')
ok(hDel.status === 200 && hDel.j.existed === true && hDel.j.count === 1 && hist3.j.items.length === 1 && hist3.j.items[0].url === url, 'history: DELETE ?url= removes one entry')
ok((await del('/api/history?url=')).status === 400, 'error: history delete without url')
const hClear = await del('/api/history')
const hist4 = await get('/api/history')
ok(hClear.status === 200 && hClear.j.count === 0 && hist4.j.items.length === 0, 'history: DELETE /api/history clears the list')
ok((await storage.articleGet(key)) !== null && (await storage.articleGet(key2)) !== null, 'history: clearing history keeps the translated-article cache')
ok((await call('POST', '/api/history', {})).status === 405, 'error: POST /api/history -> 405')

/* ---------- subscriptions (RSS / Atom) and docsify nav ---------- */

{
  const fx = createServer((req, res) => {
    const path = (req.url || '').split('?')[0]
    const send = (type, body) => {
      res.writeHead(200, { 'content-type': type, 'access-control-allow-origin': '*' })
      res.end(body)
    }
    const FX_ = `http://127.0.0.1:${fx.address().port}`
    if (path === '/subs/feed.xml') {
      return send(
        'application/rss+xml; charset=utf-8',
        `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>本地测试订阅</title><link>${FX_}/</link><description>d</description>
        <item><title>第一篇 &amp; 标题</title><link>${FX_}/one</link><guid isPermaLink="false">tag:one</guid><pubDate>Mon, 29 Dec 2026 10:00:00 GMT</pubDate><dc:creator>张三</dc:creator><description><![CDATA[<p>摘要 <b>一</b></p>]]></description></item>
        <item><title>第二篇</title><link>/two</link><pubDate>Sun, 28 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`,
      )
    }
    if (path === '/blog/') {
      return send(
        'text/html; charset=utf-8',
        `<!doctype html><html><head><meta charset="utf-8"><title>博客</title><link rel="alternate" type="application/rss+xml" title="RSS" href="/subs/feed.xml"></head><body><p>博客首页</p></body></html>`,
      )
    }
    if (path === '/plain') return send('text/html; charset=utf-8', '<!doctype html><html><head><title>无订阅</title></head><body><p>没有订阅源</p></body></html>')
    if (path === '/stop-article') {
      return send(
        'text/html; charset=utf-8',
        '<!doctype html><html><head><meta charset="utf-8"><title>停止测试</title></head><body><article><h1>停止测试</h1>' +
          '<p>第一段中文，用来验证停止翻译会取消模型的请求。</p><p>第二段中文，同样的内容。</p></article></body></html>',
      )
    }
    if (path === '/docs/_sidebar.md') return send('text/markdown; charset=utf-8', '- [首页](/)\n- [Guide](guide)\n  - [Second](guide2.md)\n')
    if (path === '/docs/guide.md') {
      return send('text/markdown; charset=utf-8', '# Guide\n\nThis guide chapter explains how the local documentation site works.\n\n- First item\n- Second item\n')
    }
    if (path === '/docs/guide2.md') return send('text/markdown; charset=utf-8', '# Second\n\nAnother chapter of the local documentation site, with enough words to be a page.\n')
    if (path === '/docs/') {
      return send(
        'text/html; charset=utf-8',
        '<!doctype html><html><head><title>本地文档站</title></head><body><div id="app"></div><script>window.$docsify = { loadSidebar: true }</script><script src="./static/docsify.min.js"></script></body></html>',
      )
    }
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
  })
  await new Promise((r) => fx.listen(0, '127.0.0.1', r))
  const FX = `http://127.0.0.1:${fx.address().port}`
  try {
    const s0 = await get('/api/subscriptions')
    ok(s0.status === 200 && Array.isArray(s0.j.feeds) && s0.j.feeds.length === 0, 'subscriptions: empty at first')
    const s1 = await post('/api/subscriptions', { url: FX + '/blog/' })
    const f1 = s1.j.feed
    ok(
      s1.status === 200 && f1?.title === '本地测试订阅' && f1.items?.length === 2 && f1.unread === 2 && f1.existed === false &&
        f1.items[0].title === '第一篇 & 标题' && f1.items[0].url === FX + '/one' && f1.items[0].summary === '摘要 一' &&
        f1.items[0].author === '张三' && f1.items[0].publishedAt === '2026-12-29T10:00:00.000Z' && f1.items[1].url === FX + '/two',
      'subscriptions: a site URL finds its <link rel="alternate"> feed; items normalised, newest first',
      JSON.stringify({ status: s1.status, title: f1?.title, error: s1.j.error }),
    )
    const s2 = await post('/api/subscriptions', { url: FX + '/subs/feed.xml' })
    ok(s2.status === 200 && s2.j.feed.id === f1.id && s2.j.feed.existed === true, 'subscriptions: the same feed again updates instead of duplicating')
    const s3 = await post('/api/subscriptions/read', { id: f1.id, itemId: f1.items[0].id })
    ok(s3.status === 200 && s3.j.feed.unread === 1 && s3.j.feed.items[0].read === true && s3.j.feed.items[1].read === false, 'subscriptions: mark one item read')
    const s4 = await post('/api/subscriptions/refresh', { id: f1.id })
    ok(
      s4.status === 200 && s4.j.feeds?.length === 1 && s4.j.feeds[0].unread === 1 && s4.j.feeds[0].items[0].read === true && !s4.j.feeds[0].error,
      'subscriptions: refresh keeps the read flags',
    )
    const saved = JSON.parse((await storage.getSetting('subscriptions')) || '{}')
    ok(saved.feeds?.length === 1 && saved.feeds[0].items[0].read === true, 'subscriptions: stored in the settings table')
    const s5 = await post('/api/subscriptions', { url: FX + '/plain' })
    ok(s5.status === 422 && /没有在这个页面找到/.test(s5.j.error || ''), 'subscriptions: a page without a feed -> 422', s5.j.error)
    ok((await post('/api/subscriptions', { url: '' })).status === 400, 'error: subscription without url -> 400')
    ok((await post('/api/subscriptions/refresh', { id: 'nope' })).status === 404, 'error: refresh unknown subscription -> 404')
    const s6 = await post('/api/subscriptions/read', { id: f1.id })
    ok(s6.status === 200 && s6.j.feed.unread === 0 && s6.j.feed.items.every((x) => x.read), 'subscriptions: mark the whole feed read')
    const s7 = await del('/api/subscriptions?id=' + encodeURIComponent(f1.id))
    ok(s7.status === 200 && s7.j.count === 0 && (await get('/api/subscriptions')).j.feeds.length === 0, 'subscriptions: DELETE ?id= removes the feed')
    ok((await del('/api/subscriptions?id=')).status === 400, 'error: subscription delete without id -> 400')

    // docsify: the sidebar comes back as nav on the read meta (and survives in the article cache)
    const nd = (j) => String(j).trim().split('\n').map((l) => JSON.parse(l))
    const dx = await post('/api/read', { url: FX + '/docs/#/guide' })
    const dxEv = nd(dx.j)
    ok(
      dx.status === 200 && dxEv[0]?.type === 'meta' && dxEv[0].doc.nav?.length === 3 && dxEv[0].doc.nav[0].url === FX + '/docs/#/' &&
        dxEv[0].doc.nav[1].title === 'Guide' && dxEv[0].doc.nav[1].url === FX + '/docs/#/guide' && dxEv[0].doc.nav[2].title === 'Second' &&
        dxEv[0].doc.nav[2].url === FX + '/docs/#/guide2' && dxEv[0].doc.nav[2].depth === 1 && dxEv[0].doc.lines.length > 0,
      'read: docsify meta carries the site table of contents (nav)',
      JSON.stringify(dxEv[0]?.doc?.nav),
    )
    const dx2 = await post('/api/read', { url: FX + '/docs/#/guide' })
    const dx2Ev = nd(dx2.j)
    ok(dx2.status === 200 && dx2Ev[0]?.cached === true && dx2Ev[0].doc.nav?.length === 3, 'read: a cached docsify read keeps the nav', JSON.stringify(dx2Ev[0]?.doc?.nav))

    // stopping mid-batch: the signal passed to the read must reach the model request, so "stop
    // translating" cancels it instead of letting the model finish in the background
    const stopState = { requests: 0, aborted: 0 }
    const stopModel = createServer((req, res) => {
      req.resume()
      req.on('end', () => {
        stopState.requests++
        let gone = false
        res.on('close', () => {
          if (!res.writableEnded) {
            gone = true
            stopState.aborted++
          }
        })
        setTimeout(() => {
          if (gone) return
          const content = '1. [EN] first line\n2. [EN] second line'
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ id: 'stop-mock', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] }))
        }, 1500)
      })
    })
    await new Promise((r) => stopModel.listen(0, '127.0.0.1', r))
    const stopBase = `http://127.0.0.1:${stopModel.address().port}/v1`
    await post('/api/settings', { provider: 'openai', openai: { baseUrl: stopBase, apiKey: 'sk-stop-test', translateModel: 'mock-translate', chatModel: 'mock-chat' } })
    const acStop = new AbortController()
    let stopAs = 'finished'
    let stopEvents = ''
    try {
      const res = await handleApi('POST', '/api/read', { url: FX + '/stop-article' }, { signal: acStop.signal })
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let got = ''
      for (let i = 0; i < 100 && stopState.requests === 0; i++) await new Promise((r) => setTimeout(r, 20))
      acStop.abort()
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        got += value
      }
      stopEvents = got
    } catch (e) {
      stopAs = e?.name
    }
    await new Promise((r) => setTimeout(r, 300))
    const stopStored = await storage.articleGet(await sha1Hex(`openai|${stopBase}|mock-translate|${FX}/stop-article`))
    ok(
      stopAs === 'AbortError' && stopState.aborted === 1 && !stopEvents.includes('"type":"line"') && !stopStored,
      'read: stopping mid-batch aborts the model request and keeps no lines',
      `client ${stopAs} · upstream aborted ${stopState.aborted} · ${stopState.requests} request(s)`,
    )
    stopModel.close()
    await post('/api/settings', { provider: 'ollama' })
    await del('/api/history')
  } finally {
    fx.close()
  }
}

/* ---------- lazy translation: batches of 10 lines, from / done.next, partial cache ---------- */

const lazyUrl = 'http://127.0.0.1:9/app-lazy-test'
const lazyKey = await sha1Hex(`${model}|${lazyUrl}`)
const lazyLines = Array.from({ length: 12 }, (_, i) => `第 ${i + 1} 行中文，用来测试分批翻译。`)
const lazyEn = lazyLines.map((_, i) => (i === 0 ? 'Line 1 in English.' : ''))
await storage.articlePut(lazyKey, {
  v: 1, model, url: lazyUrl, finalUrl: lazyUrl, site: 'example.com', title: '分批翻译', authors: [], publishedAt: '', lang: 'zh',
  lines: lazyLines, en: lazyEn.slice(), titleEn: 'Lazy article', truncated: false, ts: Date.now(),
})
const parseNd = (j) => String(j).trim().split('\n').map((l) => JSON.parse(l))
const lzPartial = await post('/api/read', { url: lazyUrl })
const lzPartialEv = parseNd(lzPartial.j)
const lzPartialDone = lzPartialEv.find((e) => e.type === 'done')
ok(
  lzPartial.status === 200 &&
    lzPartialEv.map((e) => e.type).join(',') === 'meta,title,progress,line,done' &&
    lzPartialEv.filter((e) => e.type === 'line').map((e) => e.index).join(',') === '0' &&
    lzPartialDone?.cached === true && lzPartialDone.next === 1 && lzPartialDone.translated === 1 && lzPartialDone.total === 12,
  'lazy: a half-translated cached article streams only what is translated and reports done.next',
  `${lzPartialEv.map((e) => e.type).join(',')} · next ${lzPartialDone?.next} · ${lzPartialDone?.translated}/${lzPartialDone?.total}`,
)
const lzStored0 = await storage.articleGet(lazyKey)
ok(lzStored0.en[1] === '' && lzStored0.en[11] === '' && lzStored0.titleEn === 'Lazy article', 'lazy: reading a partial cache leaves it untouched')

if (cfg.ollama) {
  const lzMore = await post('/api/read', { url: lazyUrl, from: 1 })
  const lzMoreEv = parseNd(lzMore.j)
  const lzMoreDone = lzMoreEv.find((e) => e.type === 'done')
  ok(
    lzMoreEv[0].type === 'meta' && lzMoreEv[0].cached === true && lzMoreEv[0].batch === 10 &&
      lzMoreEv.filter((e) => e.type === 'line').map((e) => e.index).join(',') === '1,2,3,4,5,6,7,8,9,10' &&
      lzMoreDone?.next === 11 && lzMoreDone.translated === 11 && !lzMoreEv.some((e) => e.type === 'title') &&
      lzMoreEv.some((e) => e.type === 'progress' && e.range?.join('-') === '1-11'),
    'lazy: from translates the next 10 lines only (lines 2-11 of 12), no title again',
    `lines ${lzMoreEv.filter((e) => e.type === 'line').length} · next ${lzMoreDone?.next}`,
  )
  const lzStored1 = await storage.articleGet(lazyKey)
  ok(
    lzStored1.en.slice(0, 11).every(Boolean) && lzStored1.en[11] === '' && lzStored1.en[0] === 'Line 1 in English.',
    'lazy: the translated batch is merged into the cached article (first line kept, last line still pending)',
  )
  const lzEnd = await post('/api/read', { url: lazyUrl, from: 11 })
  const lzEndDone = parseNd(lzEnd.j).find((e) => e.type === 'done')
  ok(lzEndDone?.next === -1 && lzEndDone.translated === 12 && lzEndDone.range?.join('-') === '11-12', 'lazy: the last batch completes the article (done.next = -1)', `next ${lzEndDone?.next} · ${lzEndDone?.translated}/12`)
  const lzAll = await post('/api/read', { url: lazyUrl })
  const lzAllEv = parseNd(lzAll.j)
  const lzAllDone = lzAllEv.find((e) => e.type === 'done')
  ok(
    lzAllEv.filter((e) => e.type === 'line').length === 12 && lzAllEv.filter((e) => e.type === 'line').every((e, k) => e.index === k && Boolean(e.en)) && lzAllDone?.cached === true && lzAllDone.next === -1,
    'lazy: the completed article opens in one go from the cache',
    `${lzAllEv.filter((e) => e.type === 'line').length} lines`,
  )
  const lzHist = await get('/api/history')
  ok(
    lzHist.j.items.length === 1 && lzHist.j.items[0].url === lazyUrl && lzHist.j.items[0].lines === 12,
    'lazy: only the first request of a read records history (next batches do not add entries)',
    `${lzHist.j.items.length} item(s)`,
  )
} else {
  console.log('SKIP  lazy: from / next batch (Ollama is not running)')
}

/* ---------- model-backed lookup (needs Ollama) ---------- */

if (cfg.ollama) {
  await del('/api/word?word=podcast')
  const mt = await post('/api/word', { word: 'podcast' })
  ok(mt.status === 200 && mt.j.source === 'mt' && /[\u4e00-\u9fff]/.test(mt.j.meaning || ''), 'word: dictionary miss falls back to Hunyuan-MT', `${Math.round(mt.j.ms)} ms · ${mt.j.meaning}`)
  const mt2 = await post('/api/word', { word: 'podcast' })
  ok(mt2.j.fromCache === true && mt2.j.meaning === mt.j.meaning, 'word: MT result is cached (words table)')
  const gone = await del('/api/word?word=podcast')
  ok(gone.status === 200 && gone.j.existed === true && !(await storage.loadWords()).podcast, 'word: DELETE forgets one cached word')
  ok((await del('/api/word?word=')).status === 400, 'error: word delete without word')
} else {
  console.log('SKIP  model-backed word lookup (Ollama is not running)')
}

/* ---------- routing errors ---------- */

ok((await get('/api/read')).status === 405, 'error: GET /api/read -> 405')
ok((await get('/api/nope')).status === 404, 'error: unknown /api route -> 404')

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
