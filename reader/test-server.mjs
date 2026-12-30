// End-to-end smoke test for the 拾页 reader server.
//   node reader/test-server.mjs [baseUrl]
// Without a base URL it starts its own server on :9460 with a fresh data directory (default settings:
// local Ollama, level "off"), so it never depends on — or changes — a server already running on :8081.
// Checks: config, static assets, NDJSON read stream (meta/title/progress/line/done), cache hit,
// TTS for heart + a Phonon voice, word lookup, example sentences, vocabulary book, favourite
// examples, error handling, OpenAI-compatible provider, learning level.
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

// Preferred test ports are 9460–9464; anything else on the machine may already hold one of them
// (another dev server, an editor, ...), so fall back to the next free port.
async function freePort(preferred) {
  const tryListen = (port) =>
    new Promise((resolve) => {
      const s = createServer()
      s.once('error', () => resolve(0))
      s.listen(port, '127.0.0.1', () => {
        const p = s.address().port
        s.close(() => resolve(p))
      })
    })
  for (let p = preferred; p < preferred + 20; p++) {
    const got = await tryListen(p)
    if (got) return got
  }
  return tryListen(0)
}

let BASE = (process.argv[2] || '').replace(/\/$/, '')
const OUT = fileURLToPath(new URL('./out/', import.meta.url))
await mkdir(OUT, { recursive: true })
let mainProc = null
let MAIN_DATA = ''
if (!BASE) {
  const PORT = await freePort(9460)
  BASE = `http://127.0.0.1:${PORT}`
  MAIN_DATA = await mkdtemp(join(tmpdir(), 'shiye-main-'))
  mainProc = spawn(process.execPath, ['server.mjs', '--port', String(PORT)], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    env: { ...process.env, SHIYE_DATA_DIR: MAIN_DATA, SHIYE_CHAT_MODEL: '' },
    stdio: 'ignore',
  })
}

const ok = (cond, label, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`)

// wait for server
let up = false
for (let i = 0; i < 40 && !up; i++) {
  try {
    const r = await fetch(BASE + '/api/health')
    up = r.ok
  } catch {
    await new Promise((r) => setTimeout(r, 300))
  }
}
if (!up) {
  console.log('server not reachable at', BASE)
  process.exit(1)
}

const config = await (await fetch(BASE + '/api/config')).json()
console.log(
  'config:',
  JSON.stringify({ defaultModel: config.defaultModel, models: config.models, ollama: config.ollama, voices: config.voices.length, chatModel: config.chatModel, features: config.features }),
)
ok(Array.isArray(config.voices) && config.voices.length === 10, '10 voices')
ok(config.models.length >= 1, 'translation models listed')
ok(config.features?.wordLookup === true, 'word lookup feature flag')
ok(Boolean(config.chatModel) && config.features?.examples === true, 'chat model picked for examples', config.chatModel)
ok(config.features?.favorites === true, 'favourite examples feature flag')
ok(config.features?.roots === true, 'root & affix classification feature flag')
ok(config.features?.dictionary === true, 'offline dictionary feature flag')

// ---- offline dictionary (data: KyleBing/english-vocabulary, BSD-3-Clause) ----
const dictInfo = await (await fetch(BASE + '/api/dict/info')).json()
ok(
  dictInfo.name === 'english-vocabulary' && dictInfo.license === 'BSD-3-Clause' && dictInfo.repo === 'https://github.com/KyleBing/english-vocabulary',
  'dict: /api/dict/info keeps upstream attribution and license',
  `${dictInfo.words} words`,
)
ok(
  dictInfo.books?.join(',') === '初中,高中,四级,六级,考研,托福,SAT' && dictInfo.rawLines === 54356 && dictInfo.rawWords === 14617 && dictInfo.words === 14617 && dictInfo.sentences === 31284 && dictInfo.phrases === 37162,
  'dict: 54,356 upstream lines merged into 14,617 words / 31,284 sentences / 37,162 phrases',
  JSON.stringify({ rawLines: dictInfo.rawLines, words: dictInfo.words, sentences: dictInfo.sentences, phrases: dictInfo.phrases, withSentences: dictInfo.withSentences, withPhrases: dictInfo.withPhrases }),
)
ok((await fetch(BASE + '/api/dict/info', { method: 'POST' })).status === 405, 'error: POST /api/dict/info not allowed')

const settings0 = await (await fetch(BASE + '/api/settings')).json()
ok(
  (settings0.provider === 'ollama' || settings0.provider === 'openai') && typeof settings0.openai?.baseUrl === 'string' && !('apiKey' in (settings0.openai || {})),
  'settings endpoint returns public provider settings without the API key',
  `${settings0.provider} · active ${settings0.active} · key set ${settings0.openai?.apiKeySet}`,
)

for (const p of ['/', '/style.css', '/app.js', '/favicon.svg']) {
  const r = await fetch(BASE + p)
  ok(r.ok, `static ${p}`, `${r.status} ${r.headers.get('content-type')}`)
}
{
  // the launcher icon is drawn from the same gradient as the page brand mark and the favicon (app/scripts/make-icons.mjs)
  const stops = (s) => [...s.matchAll(/stop-color="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()).join(',')
  const svgStops = stops(await (await fetch(BASE + '/favicon.svg')).text())
  const pageStops = stops(await (await fetch(BASE + '/')).text())
  const css = await (await fetch(BASE + '/style.css')).text()
  ok(svgStops.length > 0 && svgStops === pageStops, 'favicon and the page brand mark share the same gradient', svgStops)
  ok(/-webkit-tap-highlight-color:\s*transparent/.test(css), 'style.css disables the WebView tap highlight on controls')
}

async function readStream(url, model, extra = {}, base = BASE) {
  const t0 = performance.now()
  const res = await fetch(base + '/api/read', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, model, ...extra }),
  })
  if (!res.ok) {
    console.log('read failed', res.status, (await res.text()).slice(0, 200))
    return null
  }
  const events = []
  const decoder = new TextDecoderStream()
  const reader = res.body.pipeThrough(decoder).getReader()
  let buf = ''
  let meta = null
  let done = null
  for (;;) {
    const { value, done: end } = await reader.read()
    if (end) break
    buf += value
    let nl
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line) continue
      const ev = JSON.parse(line)
      events.push(ev)
      if (ev.type === 'meta') meta = ev.doc
      if (ev.type === 'done') done = ev
      if (ev.type === 'error') console.log('stream error:', ev.message)
    }
  }
  return { meta, done, events, wall: Math.round(performance.now() - t0) }
}

const url = 'https://www.gcores.com/articles/193123'
const first = await readStream(url, config.defaultModel, { refresh: true })
if (first?.meta) {
  const n = first.meta.lines.length
  const byIndex = new Array(n).fill('')
  for (const e of first.events) if (e.type === 'line') byIndex[e.index] = e.en
  const titleEn = first.events.find((e) => e.type === 'title')?.en
  const sent = first.events.filter((e) => e.type === 'line').map((e) => e.index)
  console.log(
    'read:', JSON.stringify({
      title: first.meta.title,
      lang: first.meta.lang,
      lines: n,
      titleEn,
      firstEn: byIndex[0],
      sent: sent.length,
      next: first.done?.next,
      cached: first.done?.cached,
      totalMs: first.done?.ms?.total,
      wallMs: first.wall,
    }),
  )
  ok(n > 10, 'meta lines', String(n))
  ok(first.events[0].batch === 10, 'lazy: meta announces the batch size of 10 lines')
  ok(
    sent.length === 10 && sent.every((ix, k) => ix === k) && byIndex.slice(0, 10).every(Boolean) && byIndex.slice(10).every((x) => !x),
    'lazy: the first request translates only the first 10 lines',
    `${sent.length}/${n} lines sent`,
  )
  ok(
    Boolean(titleEn) && first.events.findIndex((e) => e.type === 'title') < first.events.findIndex((e) => e.type === 'line'),
    'lazy: the title is translated with the first batch',
    titleEn,
  )
  ok(
    first.done && first.done.cached === false && first.done.next === 10 && first.done.translated === 10 && first.done.total === n && first.done.range?.join('-') === '0-10',
    'lazy: done reports the next line to translate',
    JSON.stringify({ next: first.done?.next, translated: first.done?.translated, total: first.done?.total, range: first.done?.range }),
  )
  const prog1 = first.events.filter((e) => e.type === 'progress')
  ok(
    prog1.length >= 2 && prog1.every((p) => p.total === n && p.range?.join('-') === '0-10') && prog1.at(-1).done === 10,
    'lazy: progress counts the lines of the whole article and is tagged with the batch range',
    `${prog1.length} progress events`,
  )

  // The page asks for the next batch with {from}; each one resumes from the cached article.
  let next = first.done.next
  const ranges = ['0-10']
  let rounds = 0
  while (next >= 0 && rounds < 10) {
    rounds++
    const batch = await readStream(url, config.defaultModel, { from: next })
    if (!batch?.meta || !batch.done) {
      ok(false, `lazy: batch ${rounds + 1} (from ${next}) answered`)
      break
    }
    ok(
      batch.events[0].type === 'meta' && batch.events[0].cached === true && !batch.events.some((e) => e.type === 'title'),
      `lazy: batch ${rounds + 1} reuses the cached article and does not translate the title again`,
      `from ${next} · wall ${batch.wall} ms`,
    )
    const got = batch.events.filter((e) => e.type === 'line').map((e) => e.index)
    ok(
      got.length > 0 && got.length <= 10 && got[0] === next && got.every((ix, k) => ix === next + k),
      `lazy: batch ${rounds + 1} translates lines ${next}–${next + got.length - 1} only`,
      `${got.length} line(s) · range ${batch.done.range?.join('-')}`,
    )
    for (const e of batch.events) if (e.type === 'line') byIndex[e.index] = e.en
    ranges.push(batch.done.range?.join('-'))
    next = batch.done.next
    ok(
      next < 0 || batch.done.translated === byIndex.filter(Boolean).length,
      `lazy: batch ${rounds + 1} done carries the running total`,
      `${batch.done.translated} / ${n} · next ${next}`,
    )
  }
  ok(rounds >= 1 && next === -1 && byIndex.every(Boolean), 'lazy: batches cover the whole article and done.next ends at -1', `${ranges.join(' ')} · ${byIndex.filter(Boolean).length}/${n}`)
  await writeFile(join(OUT, 'sample-doc.json'), JSON.stringify({ meta: first.meta, en: byIndex, titleEn }, null, 2))
}

const second = await readStream(url, config.defaultModel)
if (second?.meta) {
  const lines2 = second.events.filter((e) => e.type === 'line')
  ok(
    second.done?.cached === true && second.done?.next === -1 && lines2.length === first.meta.lines.length && lines2.every((e, k) => e.index === k && Boolean(e.en)),
    'fully cached read streams every line in one go',
    `wall ${second.wall} ms · ${lines2.length} lines`,
  )
}

const english = await readStream('https://paulgraham.com/greatwork.html', config.defaultModel)
if (english?.meta) {
  ok(english.meta.lang === 'en' && english.meta.lines.length > 50, 'english source, no translation', `${english.meta.lang} ${english.meta.lines.length} lines ${english.wall} ms`)
}

for (const c of [
  { text: 'Hello from Shiyé. This is Heart v3.', voice: 'heart' },
  { text: 'Good evening. Shall we begin?', voice: 'edwin' },
  { text: 'Your text never leaves this machine.', voice: 'hadley' },
]) {
  const t0 = performance.now()
  const r = await fetch(BASE + '/api/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(c),
  })
  const buf = Buffer.from(await r.arrayBuffer())
  const name = join(OUT, `tts-${c.voice}.wav`)
  if (r.ok) await writeFile(name, buf)
  ok(r.ok && buf.length > 1000, `tts ${c.voice}`, `${buf.length} bytes, ${Math.round(performance.now() - t0)} ms, ${r.headers.get('x-realtime-factor')}x, ${r.headers.get('x-voice')}`)
}

// ---- word lookup / example sentences / vocabulary book ----
// The offline dictionary is always asked first; Hunyuan-MT and the chat model are the fallback.
async function jpost(path, body, method = 'POST', base = BASE) {
  const t0 = performance.now()
  const r = await fetch(base + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const j = await r.json().catch(() => ({}))
  return { status: r.status, j, ms: Math.round(performance.now() - t0) }
}
const getVocab = async () => (await (await fetch(BASE + '/api/vocab')).json()).words
const getFavs = async () => (await (await fetch(BASE + '/api/favorites')).json())

const w1 = await jpost('/api/word', { word: 'resilient' })
ok(
  w1.status === 200 && w1.j.source === 'dict' && w1.ms < 500 && /[\u4e00-\u9fff]/.test(w1.j.meaning || '') && /^\/.+\/$/.test(w1.j.phonetic || '') && w1.j.examples?.length === 2 && w1.j.examples.every((x) => x.en && x.zh),
  'word served from the offline dictionary (no model)',
  `${w1.ms} ms · ${w1.j.meaning} · ${w1.j.phonetic} · ${w1.j.books?.join('/')}`,
)
ok(
  w1.j.meanings?.some((m) => m.type === 'adj' && m.text) && w1.j.base === '' && w1.j.exRemaining === 0 && Array.isArray(w1.j.phrases) && w1.j.books?.includes('SAT'),
  'dict word: meanings with part of speech, exact headword, no extra sentences left',
  JSON.stringify(w1.j.meanings),
)
const w2 = await jpost('/api/word', { word: 'Resilient’' })
ok(w2.status === 200 && w2.j.word === 'resilient' && w2.j.source === 'dict' && w2.j.meaning === w1.j.meaning && w2.j.phonetic === w1.j.phonetic, 'dict word normalisation (case + punctuation)', `${w2.ms} ms · ${w2.j.word}`)
const w3 = await jpost('/api/word', { word: 'discussed' })
ok(
  w3.status === 200 && w3.j.source === 'dict' && w3.j.base === 'discuss' && w3.j.meaning.includes('讨论') && w3.j.phrases?.some((p) => p.phrase === 'discuss with') && w3.j.examples?.length === 2,
  'dict: inflected "discussed" resolves to discuss (meanings + phrases)',
  `${w3.ms} ms · 原形 ${w3.j.base} · ${w3.j.phrases?.map((p) => p.phrase).join(', ')}`,
)
const w4 = await jpost('/api/word', { word: 'divided' })
ok(
  w4.status === 200 && w4.j.source === 'dict' && w4.j.base === 'divide' && w4.j.meanings?.length === 2 && w4.j.phrases?.length === 8 && w4.j.examples?.length === 3 && w4.j.exRemaining === 0,
  'dict: "divided" resolves to divide with 8 phrases and 3 example sentences',
  `${w4.j.phonetic} · ${w4.j.phrases?.length} phrases · ${w4.j.examples?.length} examples`,
)
// Start from a clean cache for the model-backed word tests (they may have run before and the cache now holds a richer entry).
const forgot = await jpost('/api/word?word=podcast', null, 'DELETE')
ok(forgot.status === 200 && forgot.j.ok === true, 'word cache: DELETE /api/word forgets one cached word', JSON.stringify(forgot.j))
ok((await jpost('/api/word?word=', null, 'DELETE')).status === 400, 'error: word delete without word')
const w5 = await jpost('/api/word', { word: 'podcast' })
ok(
  w5.status === 200 && w5.j.source === 'mt' && w5.j.fromCache === false && /[\u4e00-\u9fff]/.test(w5.j.meaning || '') && !w5.j.phonetic && !w5.j.examples?.length,
  'dict miss falls back to Hunyuan-MT',
  `${w5.ms} ms · ${w5.j.meaning}${w5.j.fromCache ? ' · cached' : ''}`,
)
const w6 = await jpost('/api/word', { word: 'podcast' })
ok(w6.status === 200 && w6.j.source === 'mt' && w6.j.fromCache === true && w6.j.meaning === w5.j.meaning, 'dict miss: MT result is cached', `${w6.ms} ms`)
const w7 = await jpost('/api/word', { word: 'podcast', dictOnly: true })
ok(w7.status === 200 && w7.j.source === 'none' && !w7.j.meaning && w7.ms < 500, 'dictOnly: a word outside the dictionary never calls the model', `${w7.ms} ms`)
const w8 = await jpost('/api/word', { word: 'resilient', dictOnly: true })
ok(w8.status === 200 && w8.j.source === 'dict' && w8.j.meaning === w1.j.meaning && w8.j.examples?.length === 2, 'dictOnly: a saved word in the dictionary still returns dictionary data', `${w8.ms} ms`)
for (const bad of ['', '123', '中文', 'a'.repeat(60)]) {
  const r = await jpost('/api/word', { word: bad })
  ok(r.status === 400 && Boolean(r.j.error), `error: word ${JSON.stringify(bad).slice(0, 16)}`, `${r.status} ${r.j.error}`)
}
ok((await jpost('/api/word', null, 'GET')).status === 405, 'error: GET /api/word not allowed')

// Two sentences "reuse" each other when they are equal or mostly made of the same words.
const reuses = (a, b) => {
  const tok = (s) => s.toLowerCase().match(/[a-z0-9']+/g) || []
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

const ctx = 'She stayed resilient through a year of setbacks.'
const e1 = await jpost('/api/examples', { word: 'resilient', context: ctx, refresh: true })
ok(
  e1.status === 200 && e1.j.source === 'dict' && e1.ms < 500 && e1.j.examples?.length === 2 && e1.j.examples.every((x) => x.en && x.zh) && e1.j.phonetic === w1.j.phonetic && e1.j.meaning === w1.j.meaning,
  'example sentences come from the offline dictionary first (no model call)',
  `${e1.ms} ms · ${e1.j.examples?.length} sentences · ${e1.j.phonetic}`,
)
ok(e1.j.examples?.every((x) => x.en.toLowerCase().includes('resilient')), 'dict examples use the word', e1.j.examples?.[0]?.en)
ok(e1.j.examples?.every((x) => !reuses(x.en, ctx)), 'dict examples never reuse the article sentence', e1.j.examples?.map((x) => x.en).join(' / '))

// "stark" has 6 dictionary sentences: two batches of 3, then the chat model takes over.
const ctx2 = 'The room was cold and empty.'
const sx1 = await jpost('/api/examples', { word: 'stark', context: ctx2, refresh: true })
ok(
  sx1.status === 200 && sx1.j.source === 'dict' && sx1.j.examples?.length === 3 && sx1.j.exRemaining === 3 && sx1.j.meaning.includes('严酷'),
  'dict examples are served in batches of 3',
  `${sx1.ms} ms · remaining ${sx1.j.exRemaining}`,
)
const sx2 = await jpost('/api/examples', { word: 'stark', context: ctx2, refresh: true, exclude: sx1.j.examples.map((x) => x.en) })
ok(
  sx2.status === 200 && sx2.j.source === 'dict' && sx2.j.examples?.length === 3 && sx2.j.exRemaining === 0 && sx2.j.examples.every((x) => !sx1.j.examples.some((y) => y.en === x.en)),
  'exclude walks to the next dictionary batch',
  `${sx2.ms} ms · ${sx2.j.examples?.map((x) => x.en).join(' / ').slice(0, 90)}`,
)
// Favourite one sentence of the second batch: it must stay pinned while the dictionary runs out.
const favStark0 = (await getFavs()).count
const fst = await jpost('/api/favorites', { word: 'stark', en: sx2.j.examples[0].en, zh: sx2.j.examples[0].zh, context: ctx2 })
ok(fst.status === 200 && fst.j.existed === false && fst.j.count === favStark0 + 1 && fst.j.item.id.startsWith('stark|'), 'favourite dictionary sentence saved', `${fst.j.item.id.slice(0, 64)}…`)

// 换一批 with a favourite: the pinned sentence comes first and the dictionary fills the rest.
const sx4 = await jpost('/api/examples', { word: 'stark', context: ctx2, refresh: true, exclude: sx1.j.examples.map((x) => x.en) })
ok(
  sx4.status === 200 && sx4.j.source === 'dict' && sx4.j.examples?.length === 3 && sx4.j.examples[0].en === fst.j.item.en && sx4.j.examples.every((x) => !sx1.j.examples.some((y) => y.en === x.en)) && sx4.j.exRemaining === 0,
  'favourite dictionary sentence is pinned across 换一批',
  `${sx4.ms} ms · ${sx4.j.examples?.map((x) => x.en).join(' / ').slice(0, 90)}`,
)
const sx3 = await jpost('/api/examples', { word: 'stark', context: ctx2, refresh: true, exclude: [...sx1.j.examples, ...sx2.j.examples].map((x) => x.en) })
ok(
  sx3.status === 200 && sx3.j.source === 'llm' && sx3.j.examples?.length === 3 && sx3.j.examples[0].en === fst.j.item.en && sx3.j.examples.slice(1).every((x) => x.en && x.zh && !reuses(x.en, ctx2)) && sx3.j.meaning === sx1.j.meaning && sx3.j.phonetic === sx1.j.phonetic,
  'dictionary exhausted -> chat model writes 2 more, dictionary meaning kept, favourite pinned',
  `${sx3.ms} ms · ${sx3.j.model} · ${sx3.j.examples?.map((x) => x.en).join(' / ').slice(0, 120)}`,
)
const fstDel = await jpost('/api/favorites?id=' + encodeURIComponent(fst.j.item.id), null, 'DELETE')
ok(fstDel.status === 200 && fstDel.j.count === favStark0, 'favourite dictionary sentence removed', `count ${fstDel.j.count}`)

// A word outside the dictionary still goes through the chat model, and its result is cached.
const pe = await jpost('/api/examples', { word: 'podcast', context: 'I listen to podcasts on my way to work.', refresh: true })
ok(
  pe.status === 200 && pe.j.source === 'llm' && pe.j.examples?.length === 2 && pe.j.examples.every((x) => x.en && x.zh) && /^\/.+\/$/.test(pe.j.phonetic || '') && /[\u4e00-\u9fff]/.test(pe.j.meaning || ''),
  'dict miss: chat model writes phonetic + meaning + examples',
  `${pe.ms} ms · ${pe.j.model} · ${pe.j.phonetic} · ${pe.j.meaning}`,
)
ok(pe.j.examples?.every((x) => !reuses(x.en, 'I listen to podcasts on my way to work.')), 'dict miss: examples avoid the article sentence', pe.j.examples?.map((x) => x.en).join(' / '))
const pe2 = await jpost('/api/examples', { word: 'podcast', context: 'I listen to podcasts on my way to work.' })
ok(pe2.status === 200 && pe2.j.fromCache === true && pe2.ms < 500 && pe2.j.examples?.length === 2, 'dict miss: model examples are cached', `${pe2.ms} ms`)

// ---- favourite example sentences ----
const fav0 = (await getFavs()).count
const f1 = e1.j.examples[0]
const fa = await jpost('/api/favorites', { word: 'resilient', en: f1.en, zh: f1.zh, context: ctx })
ok(fa.status === 200 && fa.j.existed === false && fa.j.count === fav0 + 1 && fa.j.item.id.startsWith('resilient|'), 'favourite example saved', `${fa.j.item.id.slice(0, 64)}…`)
ok(
  !('context' in fa.j.item) && !('sentence' in fa.j.item) && !JSON.stringify(fa.j.item).includes('setbacks'),
  'favourite keeps only the example, not the article sentence',
)
const fa2 = await jpost('/api/favorites', { word: 'Resilient', en: f1.en.toUpperCase(), zh: f1.zh })
ok(fa2.status === 200 && fa2.j.existed === true && fa2.j.count === fav0 + 1, 'favourite is de-duplicated', `count ${fa2.j.count}`)
ok((await getFavs()).items.some((x) => x.id === fa.j.item.id && x.en === f1.en && x.zh === f1.zh), 'favourite listed')

// ---- vocabulary book ----
const before = (await getVocab()).length
const add = await jpost('/api/vocab', { word: 'resilient', meaning: '有弹性的', context: { sentence: ctx, title: 'Test article', url: 'https://example.com/t' } })
ok(add.status === 200 && add.j.entry?.word === 'resilient' && add.j.count === before + 1, 'vocab add', `count ${before} → ${add.j.count}`)
const add2 = await jpost('/api/vocab', { word: 'Resilient', meaning: '能恢复的' })
ok(
  add2.status === 200 && add2.j.count === before + 1 && add2.j.entry.meaning === '能恢复的' && add2.j.entry.context?.sentence === ctx,
  'vocab upsert keeps one entry and its context',
  `count ${add2.j.count}`,
)
const e3 = await jpost('/api/examples', { word: 'resilient', context: ctx, refresh: true })
const saved = (await getVocab()).find((v) => v.word === 'resilient')
ok(
  e3.status === 200 && e3.j.source === 'dict' && e3.j.fromCache === false && saved?.examples?.length === 2 && saved.phonetic === e3.j.phonetic && saved.meaning === e3.j.meaning && saved.meaning !== '能恢复的',
  'dictionary entry + examples are written back to the saved vocab (over the MT meaning)',
  `${e3.ms} ms · ${e3.j.meaning}`,
)
ok(
  e3.j.examples?.some((x) => x.en === f1.en) && e3.j.examples?.filter((x) => x.en !== f1.en).length === 1,
  'favourite dictionary sentence is pinned in the first batch',
  e3.j.examples?.map((x) => x.en).join(' / '),
)
ok(e3.j.examples?.every((x) => !reuses(x.en, ctx)), 'dictionary examples never reuse the article sentence')
const e4 = await jpost('/api/examples', { word: 'resilient', context: ctx, refresh: true, exclude: e3.j.examples.map((x) => x.en) })
ok(
  e4.status === 200 && e4.j.source === 'llm' && e4.j.examples?.length === 3 && e4.j.examples[0].en === f1.en && e4.j.examples.slice(1).every((x) => !reuses(x.en, ctx)) && e4.j.meaning === e3.j.meaning,
  'dictionary exhausted for a saved word -> chat model, favourite pinned, dictionary meaning kept',
  `${e4.ms} ms · ${e4.j.model} · ${e4.j.examples?.map((x) => x.en).join(' / ').slice(0, 100)}`,
)
const del = await jpost('/api/vocab?word=resilient', null, 'DELETE')
ok(del.status === 200 && del.j.count === before && !(await getVocab()).some((v) => v.word === 'resilient'), 'vocab delete', `count ${del.j.count}`)
ok((await jpost('/api/vocab?word=', null, 'DELETE')).status === 400, 'error: vocab delete without word')
ok((await jpost('/api/vocab', { word: '123' })).status === 400, 'error: vocab add invalid word')

const fd = await jpost('/api/favorites?id=' + encodeURIComponent(fa.j.item.id), null, 'DELETE')
ok(fd.status === 200 && fd.j.count === fav0 && !(await getFavs()).items.some((x) => x.id === fa.j.item.id), 'favourite removed', `count ${fd.j.count}`)
ok((await jpost('/api/favorites', { word: 'resilient' })).status === 400, 'error: favourite without example')
ok((await jpost('/api/favorites?id=', null, 'DELETE')).status === 400, 'error: favourite delete without id')
ok((await jpost('/api/favorites', null, 'PUT')).status === 405, 'error: PUT /api/favorites not allowed')

// ---- root & affix vocabulary classification (data: CT-mao/cigen, MIT) ----
{
  const libRes = await fetch(BASE + '/api/roots/library')
  const lib = await libRes.json()
  const byKey = new Map((lib.morphemes || []).map((m) => [m.key, m]))
  ok(
    libRes.status === 200 && lib.source?.name === 'cigen' && lib.source?.license === 'MIT' && lib.source?.repo === 'https://github.com/CT-mao/cigen',
    'roots: library keeps cigen attribution and MIT license',
    `${libRes.headers.get('content-length') || '?'} bytes`,
  )
  ok(
    lib.source?.rawEntries === 953 && lib.source?.entries === 666 && lib.source?.morphemes === 701 && Object.keys(lib.words || {}).length === 666,
    'roots: 953 raw entries cleaned to 666 words / 701 morphemes',
    JSON.stringify({ raw: lib.source?.rawEntries, entries: lib.source?.entries, morphemes: lib.source?.morphemes }),
  )
  const roles = lib.morphemes.reduce((acc, m) => ({ ...acc, [m.role]: (acc[m.role] || 0) + 1 }), {})
  ok(
    lib.morphemes.length === 375 && lib.morphemes.every((m) => m.curated && m.gloss && m.examples.length > 0 && m.count >= 1) && roles.prefix + roles.root + roles.suffix === 375 && lib.source.roles.prefix === 115 && lib.source.roles.root === 531 && lib.source.roles.suffix === 55,
    'roots: library lists 375 curated morphemes with glosses and examples',
    JSON.stringify({ library: roles, all: lib.source.roles }),
  )
  ok(
    byKey.get('prefix:un')?.gloss.includes('否定') && byKey.has('prefix:re') && !byKey.has('root:re') && byKey.get('prefix:pre')?.gloss.includes('前') && !byKey.get('prefix:pre')?.gloss.includes('预称'),
    'roots: curated gloss fixes (un- negation, re- prefix only, pre- gloss)',
    `un- ${byKey.get('prefix:un')?.gloss} · re- ${byKey.get('prefix:re')?.gloss} · pre- ${byKey.get('prefix:pre')?.gloss}`,
  )
  ok(
    lib.words?.discuss?.components?.map((c) => c.key).join('+') === 'prefix:dis+root:cuss' && lib.words?.discuss?.meaning === '讨论',
    'roots: word entry decomposes discuss into dis- + cuss',
    JSON.stringify(lib.words?.discuss),
  )

  const lk = async (word) => jpost('/api/roots/lookup?word=' + encodeURIComponent(word), null, 'GET')
  const l1 = await lk('discussed')
  ok(l1.status === 200 && l1.j.base === 'discuss' && l1.j.entry?.components?.map((c) => c.key).join('+') === 'prefix:dis+root:cuss', 'roots: lookup resolves inflected "discussed" to discuss', `${l1.j.base} · ${l1.ms} ms`)
  const l2 = await lk('supporting')
  ok(l2.status === 200 && l2.j.base === 'support' && l2.j.entry?.components?.some((c) => c.key === 'root:port'), 'roots: lookup resolves "supporting" to support')
  const l3 = await lk('Collapsed')
  ok(l3.status === 200 && l3.j.base === 'collapse' && l3.j.entry?.components?.some((c) => c.key === 'root:lapse'), 'roots: lookup is case-insensitive and resolves "collapsed"')
  const l4 = await lk('xyzzy')
  ok(l4.status === 200 && l4.j.base === null && l4.j.entry === null, 'roots: unknown word returns null entry with 200')
  const l5 = await lk('')
  ok(l5.status === 400 && Boolean(l5.j.error), 'error: lookup without word', `${l5.status} ${l5.j.error}`)
  const l6 = await lk('123')
  ok(l6.status === 400 && Boolean(l6.j.error), 'error: lookup non-English word', `${l6.status} ${l6.j.error}`)
  ok((await jpost('/api/roots/lookup?word=discuss', { word: 'discuss' })).status === 405, 'error: POST /api/roots/lookup not allowed')

  const text = {
    title: 'Discussed design',
    lines: ['They discussed the design.', 'She mentions supporting collapse.', 'It was depicted.'],
  }
  const c1 = await jpost('/api/roots/classify', text)
  const cw = c1.j.words || {}
  ok(
    c1.status === 200 && c1.j.stats?.matched === 6 && c1.j.stats?.occurrences === 8 && c1.j.groups?.length === 11,
    'roots: classify small text into words and morpheme groups',
    `${c1.ms} ms · ${JSON.stringify(c1.j.stats)}`,
  )
  ok(
    cw.discuss?.forms?.join(',') === 'discussed' && cw.discuss?.lines?.join(',') === '0' && cw.discuss?.titleHit === true && cw.mention?.forms?.join(',') === 'mentions' && cw.support?.forms?.join(',') === 'supporting' && cw.depict?.forms?.join(',') === 'depicted',
    'roots: classify keeps inflected forms, line numbers and title hits',
    Object.entries(cw).map(([w, r]) => `${w}${r.forms.length ? '←' + r.forms.join('/') : ''}@${r.lines.join('/')}${r.titleHit ? '+title' : ''}`).join(' '),
  )
  ok(
    c1.j.groups.every((g) => g.key && g.morpheme && ['prefix', 'root', 'suffix'].includes(g.role) && g.gloss && Array.isArray(g.words) && g.count === g.words.length && g.libraryCount >= g.count) &&
      c1.j.groups.find((g) => g.key === 'prefix:dis')?.words.join(',') === 'discuss',
    'roots: every group has role, gloss, curated library count and matched words',
  )
  let sampleDoc = null
  try {
    sampleDoc = JSON.parse(await readFile(join(OUT, 'sample-doc.json'), 'utf8'))
  } catch {}
  if (sampleDoc?.en) {
    const c2 = await jpost('/api/roots/classify', { title: sampleDoc.titleEn || sampleDoc.meta?.title || '', lines: sampleDoc.en })
    ok(
      c2.status === 200 && c2.j.stats?.lines === sampleDoc.en.length && c2.j.stats?.matched >= 15 && c2.j.stats?.occurrences >= c2.j.stats?.matched && c2.j.groups?.length > 0 && Object.keys(c2.j.words || {}).length === c2.j.stats?.matched,
      'roots: classify the sample article',
      `${c2.ms} ms · ${JSON.stringify(c2.j.stats)}`,
    )
    ok(
      c2.j.groups.every((g) => g.words.every((w) => c2.j.words[w])) && c2.j.groups.find((g) => g.key === 'root:cuss')?.words.includes('discuss'),
      'roots: sample groups reference only matched words',
      c2.j.groups.slice(0, 5).map((g) => `${g.key}(${g.words.join(',')})`).join(' '),
    )
  } else {
    console.log('  (skipped sample-article classify: out/sample-doc.json not available)')
  }

  const bad = async (label, body) => {
    const r = await jpost('/api/roots/classify', body)
    ok(r.status === 400 && Boolean(r.j.error), `error: classify ${label}`, `${r.status} ${r.j.error}`)
  }
  await bad('empty body', {})
  await bad('non-array lines', { lines: 'not-an-array' })
  await bad('blank text', { title: '   ', lines: ['', '  '] })
  ok((await jpost('/api/roots/classify', null, 'GET')).status === 405, 'error: GET /api/roots/classify not allowed')
  let big = null
  try {
    big = await fetch(BASE + '/api/roots/classify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'big', lines: ['discuss '.repeat(160000)] }),
    })
  } catch (e) {
    console.log('  (oversized request failed:', e.cause?.code || e.message, ')')
  }
  ok(big && big.status === 413 && (await big.text()).includes('error'), 'error: classify oversized body -> 413', String(big?.status || 'no response'))
}

// no chat model available -> 503 with a readable message (second instance with an env override).
// An isolated data dir keeps the store empty, so the dictionary / MT fallback paths are fresh here.
{
  const port = await freePort(9461)
  const tmpData = await mkdtemp(join(tmpdir(), 'shiye-nochat-'))
  const child = spawn(process.execPath, ['server.mjs', '--port', String(port)], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    env: { ...process.env, SHIYE_CHAT_MODEL: 'no-such-model:latest', SHIYE_DATA_DIR: tmpData },
    stdio: 'ignore',
  })
  const C = `http://127.0.0.1:${port}`
  try {
    let ready = false
    for (let i = 0; i < 40 && !ready; i++) {
      try {
        ready = (await fetch(C + '/api/health')).ok
      } catch {
        await new Promise((r) => setTimeout(r, 200))
      }
    }
    const nw = await jpost('/api/word', { word: 'stark' }, 'POST', C)
    ok(nw.status === 200 && nw.j.source === 'dict' && nw.ms < 500 && nw.j.meaning.includes('严酷'), 'no chat model: word lookup still uses the dictionary', `${nw.ms} ms · ${nw.j.meaning.split('\n')[0]}`)
    const d1 = await jpost('/api/examples', { word: 'stark', refresh: true }, 'POST', C)
    ok(d1.status === 200 && d1.j.source === 'dict' && d1.j.examples?.length === 3 && d1.j.exRemaining === 3, 'no chat model: dictionary examples are served in batches', `${d1.ms} ms · remaining ${d1.j.exRemaining}`)
    const d2 = await jpost('/api/examples', { word: 'stark', refresh: true, exclude: d1.j.examples.map((x) => x.en) }, 'POST', C)
    ok(d2.status === 200 && d2.j.source === 'dict' && d2.j.examples?.length === 3 && d2.j.exRemaining === 0, 'no chat model: the last dictionary batch is served', `${d2.ms} ms`)
    const d3 = await jpost('/api/examples', { word: 'stark', refresh: true, exclude: [...d1.j.examples, ...d2.j.examples].map((x) => x.en) }, 'POST', C)
    ok(d3.status === 503 && /离线词典/.test(d3.j.error || '') && /模型/.test(d3.j.error || ''), 'no chat model: dictionary exhausted -> 503 that names the dictionary', `${d3.status} ${d3.j.error}`)
    const np = await jpost('/api/examples', { word: 'podcast', refresh: true }, 'POST', C)
    ok(np.status === 503 && /例句模型|模型/.test(np.j.error || ''), 'error: examples without chat model -> 503', `${np.status} ${np.j.error}`)
    const p1 = await jpost('/api/word', { word: 'podcast' }, 'POST', C)
    ok(p1.status === 200 && p1.j.source === 'mt' && p1.j.fromCache === false && /[\u4e00-\u9fff]/.test(p1.j.meaning || ''), 'dict miss: fresh Hunyuan-MT translation', `${p1.ms} ms · ${p1.j.meaning}`)
    const p2 = await jpost('/api/word', { word: 'podcast' }, 'POST', C)
    ok(p2.status === 200 && p2.j.source === 'mt' && p2.j.fromCache === true && p2.j.meaning === p1.j.meaning && p2.ms < 500, 'dict miss: MT result is cached', `${p2.ms} ms`)
    const p3 = await jpost('/api/word', { word: 'podcast', dictOnly: true }, 'POST', C)
    ok(p3.status === 200 && p3.j.source === 'none' && !p3.j.meaning && p3.ms < 500, 'dictOnly never calls Hunyuan-MT', `${p3.ms} ms`)
  } finally {
    child.kill()
    await rm(tmpData, { recursive: true, force: true }).catch(() => {})
  }
}

// ---- OpenAI-compatible provider (isolated child server + mock upstream) ----
{
  const MOCK_KEY = 'sk-test-secret-1234'
  const MOCK_PORT = await freePort(9464)
  const FIX_PORT = await freePort(9463)
  const CHILD_PORT = await freePort(9462)
  const mockState = { requests: [], delay: 0, aborted: 0 }
  const mock = createServer(async (req, res) => {
    const send = (status, obj) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(obj))
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      if ((req.headers.authorization || '') !== 'Bearer ' + MOCK_KEY) {
        return send(401, { error: { message: 'Incorrect API key provided' } })
      }
      const list = ['mock-translate', 'mock-chat', 'mock-think-a', 'mock-think-b', 'mock-think-c', 'mock-think-explicit']
      return send(200, { object: 'list', data: list.map((id) => ({ id })) })
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      let raw = ''
      for await (const chunk of req) raw += chunk
      let body = {}
      try {
        body = JSON.parse(raw)
      } catch {}
      mockState.requests.push({ path: req.url, auth: req.headers.authorization || '', body })
      // A client that stops translating closes its connection while the model is still "thinking".
      let aborted = false
      res.on('close', () => {
        if (!res.writableEnded) {
          aborted = true
          mockState.aborted++
        }
      })
      if ((req.headers.authorization || '') !== 'Bearer ' + MOCK_KEY) {
        return send(401, { error: { message: 'Incorrect API key provided' } })
      }
      if (mockState.delay) await new Promise((r) => setTimeout(r, mockState.delay))
      if (aborted) return
      const prompt = (body.messages || []).map((m) => m.content).join('\n')
      let content = ''
      if (/Reply with ONLY one compact JSON object/.test(prompt)) {
        content = JSON.stringify({
          phonetic: '/rɪˈzɪliənt/',
          meaning: '有弹性的；能恢复的',
          examples: [
            { en: 'The resilient team tried again after the setback.', zh: '遭遇挫折后，这支有韧性的团队再次尝试。' },
            { en: 'A resilient plan survives small mistakes.', zh: '有韧性的计划能经受小错误。' },
          ],
        })
      } else if (/Translate the following English word into Chinese/.test(prompt)) {
        content = '有弹性的；能迅速恢复的'
      } else if (/^Rewrite each of the \d+ numbered English lines/.test(prompt)) {
        // vocabulary-level rewrite pass: every flagged line gets a wording inside the level ("simple" is a junior word)
        const numbered = prompt.split('\n').filter((l) => /^\d+\.\s+/.test(l))
        content = numbered.map((l) => `${l.match(/^(\d+)\./)[1]}. [EN] It is simple.`).join('\n')
      } else {
        const numbered = prompt.split('\n').filter((l) => /^\d+\.\s+/.test(l))
        // with a learning level the mock answers with English that is above "junior", so the rewrite pass runs
        const aboveLevel = /Use only vocabulary within the junior high school level/.test(prompt)
        if (numbered.length) {
          content = numbered
            .map((l) => {
              const m = l.match(/^(\d+)\.\s+(.*)$/)
              return `${m[1]}. ${aboveLevel ? 'Artificial intelligence is ubiquitous.' : '[EN] ' + m[2]}`
            })
            .join('\n')
        } else {
          const seg = prompt.split('\n\n').slice(1).join('\n\n').trim()
          content = `[EN] ${seg}`
        }
      }

      // Models that imitate reasoning models: they return empty content unless the right
      // "thinking off" parameter is present.
      const THINK_RULES = {
        'mock-think-a': (b) => b.reasoning_effort === 'none',
        'mock-think-b': (b) => b.enable_thinking === false,
        'mock-think-c': (b) => b.thinking?.type === 'disabled',
        'mock-think-explicit': (b) => b.chat_template_kwargs?.enable_thinking === false,
      }
      if (body.model === 'mock-think-c' && ('reasoning_effort' in body || 'enable_thinking' in body)) {
        return send(400, { error: { message: 'Unknown parameter: reasoning_effort / enable_thinking' } })
      }
      const rule = THINK_RULES[body.model]
      if (rule) content = rule(body) ? content : ''

      // stream: true -> SSE with a reasoning delta (which the client must ignore), content deltas and [DONE].
      if (body.stream === true) {
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' })
        const chunk = (delta, finish = null) =>
          `data: ${JSON.stringify({ id: 'chatcmpl-mock', object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
        res.write(chunk({ role: 'assistant', reasoning_content: 'Let me think about this first…' }))
        res.write(chunk({ reasoning: 'still thinking' }))
        if (content) {
          const step = Math.max(1, Math.ceil(content.length / 3))
          for (let i = 0; i < content.length; i += step) res.write(chunk({ content: content.slice(i, i + step) }))
        }
        res.write(chunk({}, content ? 'stop' : 'length'))
        res.write('data: [DONE]\n\n')
        return res.end()
      }

      return send(200, {
        id: 'chatcmpl-mock',
        object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: content ? 'stop' : 'length' }],
      })
    }
    send(404, { error: { message: 'not found' } })
  })
  const FIX = `http://127.0.0.1:${FIX_PORT}`
  const RSS = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
    <title>本地测试订阅</title><link>${FIX}/</link><description>测试用的订阅源</description>
    <item><title>第一篇 &amp; 标题</title><link>${FIX}/one</link><guid isPermaLink="false">tag:one</guid><pubDate>Mon, 29 Dec 2026 10:00:00 GMT</pubDate><dc:creator>张三</dc:creator><description><![CDATA[<p>摘要 <b>一</b></p>]]></description></item>
    <item><title>第二篇</title><link>/two</link><pubDate>Sun, 28 Dec 2026 10:00:00 GMT</pubDate><description>第二篇的摘要</description></item>
  </channel></rss>`
  const ATOM = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>原子订阅</title>
    <link href="${FIX}/atom-home" rel="alternate"/><id>urn:atom</id><updated>2026-12-29T10:00:00Z</updated>
    <entry><title>原子条目</title><link rel="alternate" href="${FIX}/atom-1"/><id>urn:atom:1</id><updated>2026-12-29T09:00:00Z</updated><summary>原子摘要</summary><author><name>李四</name></author></entry>
  </feed>`
  const DOCSIFY_SHELL =
    '<!DOCTYPE html><html><head><title>本地文档站</title></head><body><div id="app"></div>' +
    '<script>window.$docsify = { loadSidebar: true }</script><script src="./static/docsify.min.js"></script></body></html>'
  const DOCSIFY_SIDEBAR = '- [首页](/)\n- [指南](guide)\n- [第二篇](guide2.md)\n'
  const DOCSIFY_MD = '# 指南\n\n这一章讲的是本地文档站的第一个章节，正文足够长，可以当作一篇文章来读。\n\n- 列表项一\n- 列表项二\n'
  const fixture = createServer((req, res) => {
    const path = (req.url || '').split('?')[0]
    const html = (status, body) => {
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' })
      res.end(body)
    }
    if (path === '/feed.xml') {
      res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
      return res.end(RSS)
    }
    if (path === '/atom.xml') {
      res.writeHead(200, { 'content-type': 'application/atom+xml; charset=utf-8' })
      return res.end(ATOM)
    }
    // a blog page that links its feed with <link rel="alternate">
    if (path === '/blog/') {
      return html(
        200,
        `<!doctype html><html><head><meta charset="utf-8"><title>博客</title><link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml"></head><body><p>博客首页，正文在这里。</p></body></html>`,
      )
    }
    if (path === '/nofeed/') return html(200, '<!doctype html><html><head><title>无订阅</title></head><body><p>这个页面没有订阅源。</p></body></html>')
    if (path === '/docs/_sidebar.md') {
      res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' })
      return res.end(DOCSIFY_SIDEBAR)
    }
    if (path === '/docs/guide.md' || path === '/docs/guide2.md') {
      res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' })
      return res.end(DOCSIFY_MD)
    }
    if (path === '/docs/') return html(200, DOCSIFY_SHELL)
    const two = path.startsWith('/two')
    const title = two ? '本地测试：第二篇' : '本地测试：OpenAI 兼容翻译'
    html(
      200,
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title></head><body><article>
      <h1>${title}</h1>
      <p>第一段用来验证自定义接口的逐行翻译，模型会返回带编号的英文。</p>
      <p>第二段确认每一行都通过同一个 OpenAI 兼容端点完成，并且结果会被缓存。</p>
      <p>第三段只是让正文足够长，方便抽取器把它识别成一篇文章。</p>
    </article></body></html>`,
    )
  })
  await new Promise((r) => mock.listen(MOCK_PORT, '127.0.0.1', r))
  await new Promise((r) => fixture.listen(FIX_PORT, '127.0.0.1', r))
  const tmpData = await mkdtemp(join(tmpdir(), 'shiye-settings-'))
  const child = spawn(process.execPath, ['server.mjs', '--port', String(CHILD_PORT)], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    env: { ...process.env, SHIYE_DATA_DIR: tmpData, SHIYE_CHAT_MODEL: '' },
    stdio: 'ignore',
  })
  const CHILD = `http://127.0.0.1:${CHILD_PORT}`
  const cpost = async (path, body, method = 'POST') => {
    const r = await fetch(CHILD + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const j = await r.json().catch(() => ({}))
    return { status: r.status, j }
  }
  try {
    let ready = false
    for (let i = 0; i < 50 && !ready; i++) {
      try {
        ready = (await fetch(CHILD + '/api/health')).ok
      } catch {
        await new Promise((r) => setTimeout(r, 150))
      }
    }
    ok(ready, 'openai test server ready')

    const s0 = await (await fetch(CHILD + '/api/settings')).json()
    ok(s0.provider === 'ollama' && s0.active === 'ollama' && s0.openai.apiKeySet === false, 'isolated server starts with default Ollama settings')

    const saved = await cpost('/api/settings', {
      provider: 'openai',
      openai: { baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, apiKey: MOCK_KEY, translateModel: 'mock-translate', chatModel: 'mock-chat' },
    })
    ok(
      saved.status === 200 &&
        saved.j.provider === 'openai' &&
        saved.j.active === 'openai' &&
        saved.j.openai.apiKeySet === true &&
        saved.j.openai.apiKeyHint !== MOCK_KEY,
      'settings: switch to OpenAI-compatible provider',
      `${saved.status} ${saved.j.openai?.apiKeyHint}`,
    )
    ok(!JSON.stringify(saved.j).includes(MOCK_KEY), 'settings: API key is never returned to the browser')
    ok(
      saved.j.openai.thinkingOff === 'auto' && saved.j.openai.stream === false,
      'settings: new fields default to auto thinking-off and non-streaming',
      `${saved.j.openai.thinkingOff} · stream ${saved.j.openai.stream}`,
    )
    const fetched = await (await fetch(CHILD + '/api/settings')).json()
    ok(!JSON.stringify(fetched).includes(MOCK_KEY) && fetched.openai.apiKeySet === true, 'settings: GET masks the stored key')

    const cfg = await (await fetch(CHILD + '/api/config')).json()
    ok(
      cfg.provider === 'openai' &&
        cfg.defaultModel === 'mock-translate' &&
        cfg.models.length === 1 &&
        cfg.models[0].id === 'mock-translate' &&
        cfg.chatModel === 'mock-chat' &&
        cfg.features.examples === true,
      'config: reflects OpenAI-compatible provider and models',
      `${cfg.provider} · ${cfg.defaultModel} · ${cfg.chatModel}`,
    )
    ok(!JSON.stringify(cfg).includes(MOCK_KEY), 'config: never exposes the API key')

    const blankChat = await cpost('/api/settings', { provider: 'openai', openai: { chatModel: '' } })
    const cfgBlank = await (await fetch(CHILD + '/api/config')).json()
    ok(
      blankChat.status === 200 && blankChat.j.openai.chatModel === '' && cfgBlank.chatModel === 'mock-translate',
      'settings: a blank example model falls back to the translate model',
      cfgBlank.chatModel,
    )
    await cpost('/api/settings', { openai: { chatModel: 'mock-chat' } })

    const tOk = await cpost('/api/settings/test', { provider: 'openai', baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, apiKey: MOCK_KEY })
    ok(
      tOk.status === 200 && tOk.j.ok === true && tOk.j.models?.includes('mock-translate') && tOk.j.models?.includes('mock-chat'),
      'settings test: OpenAI-compatible /models succeeds',
      `${tOk.j.ms} ms · ${tOk.j.message}`,
    )
    const tSavedKey = await cpost('/api/settings/test', { provider: 'openai', baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1` })
    ok(tSavedKey.status === 200 && tSavedKey.j.ok === true, 'settings test: blank key falls back to the saved key')
    const tBadKey = await cpost('/api/settings/test', { provider: 'openai', baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, apiKey: 'sk-wrong-key' })
    ok(tBadKey.status === 502 && /鉴权失败|API Key/.test(tBadKey.j.error || ''), 'settings test: bad key reports a readable 401 error', `${tBadKey.status} ${tBadKey.j.error}`)
    const tOllama = await cpost('/api/settings/test', { provider: 'ollama' })
    ok(tOllama.status === 200 && tOllama.j.ok === true && tOllama.j.models?.length > 0, 'settings test: local Ollama probe works', `${tOllama.j.ms} ms · ${tOllama.j.chatModel}`)
    ok((await cpost('/api/settings', { provider: 'openai', openai: { baseUrl: 'ftp://bad' } })).status === 400, 'settings: rejects non-http Base URL')
    ok((await cpost('/api/settings', { provider: 'openai', openai: { baseUrl: '', translateModel: '' } })).status === 400, 'settings: requires Base URL and translate model in OpenAI mode')
    ok((await cpost('/api/settings', null, 'PUT')).status === 405, 'error: PUT /api/settings not allowed')
    ok((await cpost('/api/settings/test', null, 'GET')).status === 405, 'error: GET /api/settings/test not allowed')

    // word lookup goes through the OpenAI-compatible translation model (for words outside the dictionary)
    mockState.requests.length = 0
    const ow = await cpost('/api/word', { word: 'podcast' })
    const wReq = mockState.requests.find((r) => /Translate the following English word into Chinese/.test(JSON.stringify(r.body)))
    ok(ow.status === 200 && ow.j.source === 'mt' && /弹性|恢复/.test(ow.j.meaning || '') && ow.j.fromCache === false, 'openai: word lookup uses the compatible endpoint', `${ow.j.source} · ${ow.j.meaning}`)
    ok(
      wReq && wReq.path === '/v1/chat/completions' && wReq.auth === 'Bearer ' + MOCK_KEY && wReq.body.model === 'mock-translate' && Array.isArray(wReq.body.messages),
      'openai: request carries Bearer key, model and messages',
      wReq ? `${wReq.body.model} · ${wReq.auth.slice(0, 12)}…` : 'no request',
    )

    // the offline dictionary answers first: no request may reach the compatible endpoint
    mockState.requests.length = 0
    const od = await cpost('/api/examples', { word: 'stark', refresh: true })
    ok(
      od.status === 200 && od.j.source === 'dict' && od.j.examples?.length === 3 && od.j.exRemaining === 3 && mockState.requests.length === 0,
      'openai: dictionary examples are served locally without calling the endpoint',
      `${od.j.examples?.length} examples · ${mockState.requests.length} requests`,
    )

    // example sentences go through the OpenAI-compatible chat model (word outside the dictionary)
    const ctxMock = 'I listen to podcasts on my way to work.'
    mockState.requests.length = 0
    const oe = await cpost('/api/examples', { word: 'podcast', context: ctxMock, refresh: true })
    const eReq = mockState.requests.find((r) => /Reply with ONLY one compact JSON object/.test(JSON.stringify(r.body)))
    ok(
      oe.status === 200 &&
        oe.j.source === 'llm' &&
        oe.j.examples?.length === 2 &&
        oe.j.provider === 'openai' &&
        oe.j.model === 'mock-chat' &&
        oe.j.examples.every((x) => x.en && x.zh) &&
        JSON.stringify(eReq?.body || '').includes('Word: podcast'),
      'openai: example sentences use the compatible chat model',
      `${oe.j.model} · ${oe.j.examples?.length} examples`,
    )
    ok(
      eReq && eReq.body.model === 'mock-chat' && eReq.body.response_format?.type === 'json_object' && eReq.body.max_tokens === 480 && eReq.body.temperature === 0.3,
      'openai: example request uses the JSON response format and chat model',
    )
    ok(oe.j.examples?.every((x) => !reuses(x.en, ctxMock)), 'openai: examples still avoid the article sentence')
    const oeCached = await cpost('/api/examples', { word: 'podcast', context: ctxMock })
    ok(oeCached.status === 200 && oeCached.j.fromCache === true && oeCached.j.examples?.length === 2, 'openai: model examples are cached')

    // document translation goes through the OpenAI-compatible endpoint (local fixture article)
    mockState.requests.length = 0
    const oa = await readStream(`http://127.0.0.1:${FIX_PORT}/`, undefined, { refresh: true }, CHILD)
    const oaByIndex = oa?.meta ? new Array(oa.meta.lines.length).fill('') : []
    for (const e of oa?.events || []) if (e.type === 'line') oaByIndex[e.index] = e.en
    const oaTitle = oa?.events.find((e) => e.type === 'title')?.en || ''
    ok(
      oa?.meta &&
        oa.meta.model === 'mock-translate' &&
        oa?.done?.provider === 'openai' &&
        oaByIndex.length > 1 &&
        oaByIndex.every((x) => x.startsWith('[EN] ')) &&
        oaTitle.startsWith('[EN] '),
      'openai: /api/read translates through the compatible endpoint',
      `${oa?.meta?.lines?.length} lines · title ${oaTitle}`,
    )
    ok(oa?.done?.provider === 'openai' && oa?.done?.cached === false, 'openai: read stream reports provider and completes')
    const trReq = mockState.requests.find((r) => /Translate the following lines into English/.test(JSON.stringify(r.body)))
    ok(trReq && trReq.body.model === 'mock-translate' && trReq.auth === 'Bearer ' + MOCK_KEY, 'openai: translation request uses the translate model')
    const oa2 = await readStream(`http://127.0.0.1:${FIX_PORT}/`, undefined, {}, CHILD)
    ok(oa2?.done?.cached === true && oa2?.done?.provider === 'openai', 'openai: read cache is namespaced by provider/base/model', `wall ${oa2?.wall} ms`)

    // stopping mid-batch (the page aborts /api/read) must cancel the upstream model request too
    mockState.requests.length = 0
    mockState.aborted = 0
    mockState.delay = 2500
    const stopUrl = `http://127.0.0.1:${FIX_PORT}/stop-${Date.now().toString(36)}`
    const acStop = new AbortController()
    const stopPending = fetch(CHILD + '/api/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: stopUrl, refresh: true }),
      signal: acStop.signal,
    })
      .then(async (r) => {
        await r.text()
        return 'finished'
      })
      .catch((e) => e.name)
    await new Promise((r) => setTimeout(r, 900))
    acStop.abort()
    const stopAs = await stopPending
    await new Promise((r) => setTimeout(r, 600))
    mockState.delay = 0
    ok(
      stopAs === 'AbortError' && mockState.aborted >= 1 && mockState.requests.length === 1,
      'openai: stopping a read aborts the upstream model request',
      `client ${stopAs} · upstream closed early ${mockState.aborted} · ${mockState.requests.length} request(s)`,
    )
    // the first request of a read records history before streaming: drop this test's entry
    await cpost('/api/history?url=' + encodeURIComponent(stopUrl), null, 'DELETE')
    ok(s0.level === 'off' && trReq && !/vocabulary within/.test(JSON.stringify(trReq.body)), 'level: default "off" adds no vocabulary rule to the prompt')

    // ---- vocabulary learning level: prompt rule + best-effort rewrite pass ----
    const cfg0 = await (await fetch(CHILD + '/api/config')).json()
    const lvJunior = cfg0.levels?.find((l) => l.id === 'junior')
    ok(
      Array.isArray(cfg0.levels) && cfg0.levels[0].id === 'off' && cfg0.levels.length === 8 && lvJunior?.name === '初中' && lvJunior?.words === 1985 && cfg0.levels.find((l) => l.id === 'sat')?.words === 14617,
      'level: /api/config lists 8 learning levels with word counts',
      (cfg0.levels || []).map((l) => `${l.id}:${l.words}`).join(' '),
    )
    ok((await cpost('/api/settings', { level: 'bogus' })).status === 400, 'settings: rejects an unknown learning level')
    const lvSaved = await cpost('/api/settings', { level: 'junior' })
    const cfgLv = await (await fetch(CHILD + '/api/config')).json()
    ok(lvSaved.status === 200 && lvSaved.j.level === 'junior' && cfgLv.settings.level === 'junior', 'settings: learning level persists and is exposed in config')
    mockState.requests.length = 0
    const lvRead = await readStream(`http://127.0.0.1:${FIX_PORT}/`, undefined, { refresh: true }, CHILD)
    const lvLines = (lvRead?.events || []).filter((e) => e.type === 'line').map((e) => e.en)
    const lvBody = (r) => JSON.stringify(r?.body || {})
    const lvTr = mockState.requests.find((r) => /Translate the following lines into English/.test(lvBody(r)))
    const lvRw = mockState.requests.find((r) => /^Rewrite each of the \d+ numbered English lines/.test(String(r.body?.messages?.[0]?.content || '')))
    ok(lvRead?.meta && lvLines.length > 1 && lvLines.every((x) => x === '[EN] It is simple.'), 'level: out-of-level translation goes back for a simpler rewrite', `${lvLines.length} lines · ${lvLines[0] || ''}`)
    ok(lvTr && /Use only vocabulary within the junior high school level/.test(lvBody(lvTr)), 'level: translation prompt asks for words within the level')
    ok(lvRw && /Replace these out-of-level words with simpler words: .*artificial/.test(String(lvRw.body?.messages?.[0]?.content || '')), 'level: rewrite prompt lists the out-of-level words')
    mockState.requests.length = 0
    const lvCached = await readStream(`http://127.0.0.1:${FIX_PORT}/`, undefined, {}, CHILD)
    ok(lvCached?.done?.cached === true && mockState.requests.length === 0 && lvCached.events.filter((e) => e.type === 'line').every((e) => e.en === '[EN] It is simple.'), 'level: level translations are cached under their own key')
    await cpost('/api/settings', { level: 'off' })
    mockState.requests.length = 0
    const offRead = await readStream(`http://127.0.0.1:${FIX_PORT}/`, undefined, {}, CHILD)
    ok(offRead?.done?.cached === true && offRead.events.filter((e) => e.type === 'line').every((e) => e.en.startsWith('[EN] ')) && mockState.requests.length === 0, 'level: switching back to "off" reuses the unconstrained cache')
    const lvReset = await cpost('/api/settings', { level: 'off' })
    ok(lvReset.status === 200 && lvReset.j.level === 'off', 'settings: learning level can be reset to "off"')

    // ---- reading history (GET /api/history, DELETE one / all) ----
    const FIX_URL = `http://127.0.0.1:${FIX_PORT}/`
    const h1 = await (await fetch(CHILD + '/api/history')).json()
    const hFix = h1.items?.[0]
    ok(
      Array.isArray(h1.items) && h1.items.length === 1 && hFix.url === FIX_URL && hFix.title === '本地测试：OpenAI 兼容翻译' && hFix.lines > 1 && hFix.ts > 0,
      'history: every read is recorded once (cached re-reads move it to the front, no duplicates)',
      `${h1.items?.length} item(s) · ${hFix?.title} · ${hFix?.lines} lines`,
    )
    const hTwo = await readStream(FIX_URL + 'two', undefined, { refresh: true }, CHILD)
    const h2 = await (await fetch(CHILD + '/api/history')).json()
    ok(
      hTwo?.meta && h2.items?.length === 2 && h2.items[0].url === FIX_URL + 'two' && h2.items[0].title === '本地测试：第二篇' && h2.items[1].url === FIX_URL,
      'history: newest article first',
      (h2.items || []).map((x) => x.url).join(' , '),
    )
    const hDel = await cpost('/api/history?url=' + encodeURIComponent(FIX_URL + 'two'), null, 'DELETE')
    const h3 = await (await fetch(CHILD + '/api/history')).json()
    ok(hDel.status === 200 && hDel.j.existed === true && hDel.j.count === 1 && h3.items?.length === 1 && h3.items[0].url === FIX_URL, 'history: DELETE ?url= removes one entry')
    ok((await cpost('/api/history?url=', null, 'DELETE')).status === 400, 'error: history delete without url')
    ok((await cpost('/api/history', null, 'POST')).status === 405, 'error: POST /api/history not allowed')
    const hClear = await cpost('/api/history', null, 'DELETE')
    const h4 = await (await fetch(CHILD + '/api/history')).json()
    ok(hClear.status === 200 && hClear.j.count === 0 && Array.isArray(h4.items) && h4.items.length === 0, 'history: DELETE /api/history clears the list')

    // ---- subscriptions (RSS / Atom feeds, discovery, refresh, read flags) ----
    const subs0 = await (await fetch(CHILD + '/api/subscriptions')).json()
    ok(Array.isArray(subs0.feeds) && subs0.feeds.length === 0, 'subscriptions: empty at first')
    const sub1 = await cpost('/api/subscriptions', { url: FIX + '/blog/' })
    const feed1 = sub1.j.feed
    ok(
      sub1.status === 200 && feed1?.title === '本地测试订阅' && feed1.items?.length === 2 && feed1.unread === 2 && feed1.existed === false &&
        feed1.items[0].title === '第一篇 & 标题' && feed1.items[0].url === FIX + '/one' && feed1.items[0].summary === '摘要 一' &&
        feed1.items[0].author === '张三' && feed1.items[0].publishedAt === '2026-12-29T10:00:00.000Z' &&
        feed1.items[1].title === '第二篇' && feed1.items[1].url === FIX + '/two',
      'subscriptions: a site URL finds its <link rel="alternate"> feed; items normalised and newest first',
      JSON.stringify({ status: sub1.status, title: feed1?.title, items: feed1?.items, error: sub1.j.error }),
    )
    ok(feed1?.site === FIX + '/' && typeof feed1.id === 'string' && feed1.id.startsWith('f'), 'subscriptions: site link and stable feed id', feed1?.id)
    const subDirect = await cpost('/api/subscriptions', { url: FIX + '/feed.xml' })
    ok(
      subDirect.status === 200 && subDirect.j.feed.id === feed1.id && subDirect.j.feed.existed === true && subDirect.j.feed.unread === 2,
      'subscriptions: subscribing to the same feed again updates it instead of duplicating',
    )
    const subs1 = await (await fetch(CHILD + '/api/subscriptions')).json()
    ok(subs1.feeds?.length === 1 && subs1.feeds[0].unread === 2, 'subscriptions: list carries the unread count', `${subs1.feeds?.length} feed(s)`)
    const atom1 = await cpost('/api/subscriptions', { url: FIX + '/atom.xml' })
    const atomFeed = atom1.j.feed
    ok(
      atom1.status === 200 && atomFeed?.title === '原子订阅' && atomFeed.items?.length === 1 && atomFeed.items[0].title === '原子条目' &&
        atomFeed.items[0].url === FIX + '/atom-1' && atomFeed.items[0].summary === '原子摘要' && atomFeed.items[0].author === '李四' &&
        atomFeed.site === FIX + '/atom-home' && atomFeed.unread === 1,
      'subscriptions: Atom feed (title, alternate link, entry link/summary/author)',
      JSON.stringify(atomFeed),
    )
    const mark1 = await cpost('/api/subscriptions/read', { id: feed1.id, itemId: feed1.items[0].id })
    ok(
      mark1.status === 200 && mark1.j.feed.unread === 1 && mark1.j.feed.items[0].read === true && mark1.j.feed.items[1].read === false,
      'subscriptions: mark one item read',
      JSON.stringify(mark1.j.feed?.unread),
    )
    const ref1 = await cpost('/api/subscriptions/refresh', { id: feed1.id })
    const refFeed = ref1.j.feeds?.find((f) => f.id === feed1.id)
    ok(
      ref1.status === 200 && refFeed?.unread === 1 && refFeed.items[0].read === true && refFeed.error === '' && refFeed.fetchedAt > 0,
      'subscriptions: refresh keeps the read flags',
    )
    const refAll = await cpost('/api/subscriptions/refresh', {})
    ok(refAll.status === 200 && refAll.j.feeds?.length === 2 && refAll.j.feeds.every((f) => !f.error), 'subscriptions: refresh all')
    const markAll = await cpost('/api/subscriptions/read', { id: feed1.id })
    ok(markAll.status === 200 && markAll.j.feed.unread === 0 && markAll.j.feed.items.every((x) => x.read), 'subscriptions: mark the whole feed read')
    // (the main reader server has no feed links and no feed at the usual paths; the fixture origin does)
    const noFeed = await cpost('/api/subscriptions', { url: BASE + '/' })
    ok(noFeed.status === 422 && /没有在这个页面找到/.test(noFeed.j.error || ''), 'subscriptions: a page without a feed -> 422', noFeed.j.error)
    const feedByPath = await cpost('/api/subscriptions', { url: FIX + '/nofeed/' })
    ok(
      feedByPath.status === 200 && feedByPath.j.feed?.title === '原子订阅',
      'subscriptions: a page without <link> falls back to the usual feed paths (/atom.xml)',
      JSON.stringify({ status: feedByPath.status, title: feedByPath.j.feed?.title, error: feedByPath.j.error }),
    )
    await cpost('/api/subscriptions?id=' + encodeURIComponent(feedByPath.j.feed.id), null, 'DELETE')
    // a page whose <link> points at a dead feed, with the real feed next to the page (/broken/feed.xml)
    const broken = createServer((req, res) => {
      const p = (req.url || '').split('?')[0]
      if (p === '/broken/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        return res.end(
          '<!doctype html><html><head><title>坏链接</title><link rel="alternate" type="application/atom+xml" href="/broken/dead.xml"></head><body><p>这个页面的订阅链接已经失效。</p></body></html>',
        )
      }
      if (p === '/broken/feed.xml') {
        res.writeHead(200, { 'content-type': 'application/atom+xml; charset=utf-8' })
        return res.end(
          `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>隔壁的订阅</title><id>urn:b</id><updated>2026-12-29T10:00:00Z</updated><entry><title>隔壁条目</title><link rel="alternate" href="http://127.0.0.1:${broken.address().port}/broken/1"/><id>urn:b:1</id><updated>2026-12-29T09:00:00Z</updated></entry></feed>`,
        )
      }
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('not found')
    })
    await new Promise((r) => broken.listen(0, '127.0.0.1', r))
    try {
      const brokenUrl = `http://127.0.0.1:${broken.address().port}/broken/`
      const byDir = await cpost('/api/subscriptions', { url: brokenUrl })
      ok(
        byDir.status === 200 && byDir.j.feed?.title === '隔壁的订阅' && byDir.j.feed.url === brokenUrl + 'feed.xml' && byDir.j.feed.items[0].url === brokenUrl + '1',
        'subscriptions: a dead <link> falls back to the usual paths next to the page (/broken/feed.xml)',
        JSON.stringify({ status: byDir.status, url: byDir.j.feed?.url, error: byDir.j.error }),
      )
      await cpost('/api/subscriptions?id=' + encodeURIComponent(byDir.j.feed?.id || ''), null, 'DELETE')
    } finally {
      broken.close()
    }
    await cpost('/api/subscriptions', { url: FIX + '/atom.xml' }) // same feed id as atomFeed: restores it for the checks below
    const emptyUrl = await cpost('/api/subscriptions', { url: '  ' })
    ok(emptyUrl.status === 400 && /请输入/.test(emptyUrl.j.error || ''), 'subscriptions: empty url -> 400', emptyUrl.j.error)
    const badScheme = await cpost('/api/subscriptions', { url: 'file:///etc/passwd' })
    ok(badScheme.status === 400 && /只支持/.test(badScheme.j.error || ''), 'subscriptions: non-http scheme -> 400', badScheme.j.error)
    const missFeed = await cpost('/api/subscriptions', { url: BASE + '/no-such-feed.xml' })
    ok(missFeed.status === 502 && /HTTP 404/.test(missFeed.j.error || ''), 'subscriptions: feed URL that 404s -> 502 with the status', missFeed.j.error)
    const refMiss = await cpost('/api/subscriptions/refresh', { id: 'nope' })
    ok(refMiss.status === 404 && /没有这个订阅/.test(refMiss.j.error || ''), 'subscriptions: refresh unknown id -> 404', refMiss.j.error)
    const delOne = await cpost('/api/subscriptions?id=' + encodeURIComponent(feed1.id), null, 'DELETE')
    const subs2 = await (await fetch(CHILD + '/api/subscriptions')).json()
    ok(
      delOne.status === 200 && delOne.j.existed === true && delOne.j.count === 1 && subs2.feeds?.length === 1 && subs2.feeds[0].id === atomFeed.id,
      'subscriptions: DELETE ?id= removes one feed',
    )
    const delNoId = await cpost('/api/subscriptions?id=', null, 'DELETE')
    ok(delNoId.status === 400, 'error: subscription delete without id -> 400')
    const postToRefresh = await cpost('/api/subscriptions/refresh', null, 'GET')
    ok(postToRefresh.status === 405, 'error: GET /api/subscriptions/refresh not allowed')
    const delAll = await cpost('/api/subscriptions?id=' + encodeURIComponent(atomFeed.id), null, 'DELETE')
    ok(delAll.status === 200 && delAll.j.count === 0, 'subscriptions: removing the last feed leaves an empty list')

    // ---- docsify sites: the sidebar comes back as nav on the read stream ----
    const dx = await readStream(FIX + '/docs/#/guide', undefined, { refresh: true }, CHILD)
    ok(
      dx?.meta && Array.isArray(dx.meta.nav) && dx.meta.nav.length === 3 && dx.meta.nav[1].title === '指南' &&
        dx.meta.nav[1].url === FIX + '/docs/#/guide' && dx.meta.nav[2].title === '第二篇' && dx.meta.nav[2].url === FIX + '/docs/#/guide2',
      'docsify: /api/read meta carries the site table of contents (nav)',
      JSON.stringify(dx?.meta?.nav),
    )
    const dxCached = await readStream(FIX + '/docs/#/guide', undefined, {}, CHILD)
    ok(dxCached?.meta?.nav?.length === 3 && dxCached.done?.cached === true, 'docsify: cached reads keep the nav', JSON.stringify(dxCached?.meta?.nav))
    // the docsify read went into the history above; the history checks below start from a clean list
    await cpost('/api/history', null, 'DELETE')

    // ---- lazy translation (mock OpenAI endpoint, fixture article of 4 lines) ----
    await cpost('/api/settings', { openai: { translateModel: 'mock-translate', chatModel: 'mock-chat' } })
    const trRequests = () => mockState.requests.filter((r) => /Translate the following lines into English/.test(JSON.stringify(r.body)))
    const promptOf = (r) => String(r?.body?.messages?.[0]?.content || '')
    mockState.requests.length = 0
    const lz1 = await readStream(FIX_URL, undefined, { refresh: true, count: 2 }, CHILD)
    const lz1Tr = trRequests()
    ok(
      lz1?.meta && lz1.events.filter((e) => e.type === 'line').map((e) => e.index).join(',') === '0,1' && lz1.done?.next === 2 && lz1.done?.translated === 2 && lz1.done?.total === 4 && lz1.done?.range?.join('-') === '0-2',
      'lazy: count overrides the batch size (2 of 4 lines, done.next = 2)',
      JSON.stringify({ lines: lz1?.events?.filter((e) => e.type === 'line').length, next: lz1?.done?.next, total: lz1?.done?.total, range: lz1?.done?.range }),
    )
    ok(
      lz1Tr.length === 1 && /^1\. 本地测试：OpenAI 兼容翻译\n2\. 本地测试：OpenAI 兼容翻译\n3\. 第一段/m.test(promptOf(lz1Tr[0])) && !/第三段/.test(promptOf(lz1Tr[0])),
      'lazy: the first batch is one request with the title and 2 lines',
      `${lz1Tr.length} request(s)`,
    )
    const lzHist1 = await (await fetch(CHILD + '/api/history')).json()
    await new Promise((r) => setTimeout(r, 20))
    mockState.requests.length = 0
    const lz2 = await readStream(FIX_URL, undefined, { from: 2 }, CHILD)
    const lz2Tr = trRequests()
    ok(
      lz2?.events[0].type === 'meta' && lz2.events[0].cached === true && lz2.events.filter((e) => e.type === 'line').map((e) => e.index).join(',') === '2,3' && lz2.done?.next === -1 && lz2.done?.translated === 4 && !lz2.events.some((e) => e.type === 'title'),
      'lazy: from resumes from the partial cache, translates only lines 3-4 and finishes the article',
      JSON.stringify({ next: lz2?.done?.next, translated: lz2?.done?.translated }),
    )
    ok(
      lz2Tr.length === 1 && /^1\. 第二段[^\n]*\n2\. 第三段/m.test(promptOf(lz2Tr[0])) && !/本地测试|第一段/.test(promptOf(lz2Tr[0])),
      'lazy: the next batch asks only for the remaining lines (no title again)',
      `${lz2Tr.length} request(s)`,
    )
    const lzHist2 = await (await fetch(CHILD + '/api/history')).json()
    ok(
      lzHist1.items?.length === 1 && lzHist2.items?.length === 1 && lzHist2.items[0].url === FIX_URL && lzHist2.items[0].ts === lzHist1.items[0].ts,
      'lazy: only the first request records reading history (next batches do not touch it)',
      `${lzHist2.items?.length} item(s)`,
    )
    mockState.requests.length = 0
    const lz3 = await readStream(FIX_URL, undefined, {}, CHILD)
    ok(
      lz3?.done?.cached === true && lz3.done.next === -1 && lz3.events.filter((e) => e.type === 'line').map((e) => e.index).join(',') === '0,1,2,3' && mockState.requests.length === 0,
      'lazy: once complete, the article opens from the cache in one go without model calls',
      `${mockState.requests.length} request(s)`,
    )
    mockState.requests.length = 0
    const lz4 = await readStream(FIX_URL, undefined, { from: 99 }, CHILD)
    ok(
      lz4?.done?.next === -1 && lz4.done.translated === 4 && !lz4.events.some((e) => e.type === 'line') && mockState.requests.length === 0,
      'lazy: from beyond the last line is a no-op',
      `range ${lz4?.done?.range?.join('-')} · ${mockState.requests.length} request(s)`,
    )
    // A first batch stopped before the first line must not leave an empty cache entry behind.
    mockState.requests.length = 0
    mockState.delay = 1500
    const abortUrl = FIX_URL + 'aborted-' + Date.now().toString(36) // fresh path: a leftover entry from an earlier run must not decide this check
    const acAbort = new AbortController()
    const pendingRead = fetch(CHILD + '/api/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: abortUrl, refresh: true }),
      signal: acAbort.signal,
    })
      .then((r) => r.text())
      .catch((e) => e.name)
    await new Promise((r) => setTimeout(r, 300))
    acAbort.abort()
    const abortedAs = await pendingRead
    await new Promise((r) => setTimeout(r, 400))
    mockState.delay = 0
    mockState.requests.length = 0
    const lzAbort = await readStream(abortUrl, undefined, {}, CHILD)
    ok(
      abortedAs === 'AbortError' && lzAbort?.events[0].cached === false && lzAbort.done?.next === -1 && lzAbort.done?.translated === lzAbort.done?.total && lzAbort.done?.translated === 4 && trRequests().length === 1,
      'lazy: a first batch stopped before the first line leaves no empty cache entry (the next open translates normally)',
      `aborted as ${abortedAs} · cached ${lzAbort?.events[0].cached} · ${lzAbort?.done?.translated}/${lzAbort?.done?.total}`,
    )

    // ---- thinking-off switches + streaming for OpenAI-compatible models ----
    ok((await cpost('/api/settings', { openai: { thinkingOff: 'bogus' } })).status === 400, 'settings: rejects an unknown thinking-off mode')

    // 自动 + model that only answers when reasoning_effort:"none" is sent (like qwen3.5 behind Ollama /v1)
    await cpost('/api/settings', { openai: { translateModel: 'mock-think-a', chatModel: '' } })
    mockState.requests.length = 0
    const tw1 = await cpost('/api/word', { word: 'selfie' })
    const aReqs = mockState.requests.map((r) => r.body)
    ok(
      tw1.status === 200 &&
        /弹性/.test(tw1.j.meaning || '') &&
        aReqs.length === 2 &&
        aReqs[0].reasoning_effort === undefined &&
        aReqs[1].reasoning_effort === 'none',
      'openai thinking auto: empty reply is retried with reasoning_effort:"none"',
      `${aReqs.length} requests`,
    )
    mockState.requests.length = 0
    const tw2 = await cpost('/api/word', { word: 'emoji' })
    const aReqs2 = mockState.requests.map((r) => r.body)
    ok(
      tw2.status === 200 && /弹性/.test(tw2.j.meaning || '') && aReqs2.length === 1 && aReqs2[0].reasoning_effort === 'none',
      'openai thinking auto: the working switch is remembered per endpoint + model',
      `${aReqs2.length} request`,
    )

    // 自动 + model that ignores unknown fields (empty 200) and needs enable_thinking:false
    await cpost('/api/settings', { openai: { translateModel: 'mock-think-b' } })
    mockState.requests.length = 0
    const tw3 = await cpost('/api/word', { word: 'webinar' })
    const bReqs = mockState.requests.map((r) => r.body)
    ok(
      tw3.status === 200 &&
        /弹性/.test(tw3.j.meaning || '') &&
        bReqs.length === 3 &&
        bReqs[1].reasoning_effort === 'none' &&
        bReqs[2].enable_thinking === false,
      'openai thinking auto: tries switches in order until enable_thinking:false works',
      `${bReqs.length} requests`,
    )

    // 自动 + model that rejects reasoning_effort / enable_thinking with 400 and needs thinking.type=disabled
    await cpost('/api/settings', { openai: { translateModel: 'mock-think-c' } })
    mockState.requests.length = 0
    const tw4 = await cpost('/api/word', { word: 'chatbot' })
    const cReqs = mockState.requests.map((r) => r.body)
    ok(
      tw4.status === 200 &&
        /弹性/.test(tw4.j.meaning || '') &&
        cReqs.some((b) => b.reasoning_effort === 'none') &&
        cReqs.some((b) => b.enable_thinking === false) &&
        cReqs.some((b) => b.thinking?.type === 'disabled'),
      'openai thinking auto: switches rejected with 400/422 are skipped',
      `${cReqs.length} requests`,
    )

    // explicit switch: sent on the very first request; a mismatch returns a readable 502 (OPENAI_EMPTY)
    await cpost('/api/settings', { openai: { translateModel: 'mock-think-explicit', thinkingOff: 'chat_template_kwargs' } })
    mockState.requests.length = 0
    const tw5 = await cpost('/api/word', { word: 'remake' })
    const eReqs = mockState.requests.map((r) => r.body)
    ok(
      tw5.status === 200 &&
        /弹性/.test(tw5.j.meaning || '') &&
        eReqs.length === 1 &&
        eReqs[0].chat_template_kwargs?.enable_thinking === false &&
        eReqs[0].reasoning_effort === undefined,
      'openai thinking explicit: chat_template_kwargs is sent directly without probing',
      `${eReqs.length} request`,
    )
    await cpost('/api/settings', { openai: { thinkingOff: 'enable_thinking' } })
    const tw6 = await cpost('/api/word', { word: 'sequel' })
    ok(
      tw6.status === 502 && /空内容/.test(tw6.j.error || '') && /关闭思考/.test(tw6.j.error || ''),
      'openai thinking explicit: an empty reply maps to a readable 502',
      `${tw6.status} ${String(tw6.j.error || '').slice(0, 36)}…`,
    )

    // 不发送 (none): no thinking field is ever added
    await cpost('/api/settings', { openai: { translateModel: 'mock-translate', chatModel: 'mock-chat', thinkingOff: 'none', stream: false } })
    mockState.requests.length = 0
    const tw7 = await cpost('/api/word', { word: 'plainword' })
    const nReq = mockState.requests[0]?.body || {}
    ok(
      tw7.status === 200 &&
        !('reasoning_effort' in nReq) &&
        !('enable_thinking' in nReq) &&
        !('thinking' in nReq) &&
        !('chat_template_kwargs' in nReq) &&
        nReq.stream === false,
      'openai thinking none: no thinking parameter is sent',
    )

    // stream: true -> SSE deltas are reassembled for word lookup, JSON examples and document translation
    const savedStream = await cpost('/api/settings', { openai: { stream: true } })
    ok(savedStream.status === 200 && savedStream.j.openai.stream === true, 'settings: stream flag persists')
    mockState.requests.length = 0
    const sw = await cpost('/api/word', { word: 'indie' })
    const swReq = mockState.requests[0]?.body || {}
    ok(
      sw.status === 200 && /弹性/.test(sw.j.meaning || '') && swReq.stream === true && mockState.requests.length === 1,
      'openai stream: word lookup sends stream:true and reassembles SSE deltas',
      sw.j.meaning,
    )
    const se = await cpost('/api/examples', { word: 'podcast', context: ctxMock, refresh: true })
    ok(
      se.status === 200 && se.j.examples?.length === 2 && mockState.requests.every((r) => r.body.stream === true),
      'openai stream: JSON example sentences are reassembled from SSE deltas',
      `${se.j.examples?.length} examples`,
    )
    mockState.requests.length = 0
    const sa = await readStream(`http://127.0.0.1:${FIX_PORT}/`, undefined, { refresh: true }, CHILD)
    const saLines = (sa?.events || []).filter((e) => e.type === 'line')
    ok(
      sa?.meta &&
        saLines.length > 1 &&
        saLines.every((e) => e.en.startsWith('[EN] ')) &&
        mockState.requests.length > 0 &&
        mockState.requests.every((r) => r.body.stream === true),
      'openai stream: /api/read translates through SSE responses',
      `${saLines.length} lines · ${mockState.requests.length} requests`,
    )
    await cpost('/api/settings', { openai: { stream: false, translateModel: 'mock-translate', chatModel: 'mock-chat', thinkingOff: 'auto' } })

    // bad key -> readable 503s for word lookup and examples
    const wrong = await cpost('/api/settings', { openai: { apiKey: 'sk-wrong-key' } })
    ok(wrong.status === 200 && wrong.j.openai.apiKeySet === true, 'settings: updating only the key keeps other fields')
    const badWord = await cpost('/api/word', { word: 'gameplay' })
    ok(badWord.status === 503 && /鉴权失败|API Key/.test(badWord.j.error || ''), 'openai: word lookup maps 401 to 503 with a readable message', `${badWord.status} ${badWord.j.error}`)
    const badEx = await cpost('/api/examples', { word: 'podcast', refresh: true })
    ok(badEx.status === 503 && /鉴权失败|API Key/.test(badEx.j.error || ''), 'openai: examples map 401 to 503 with a readable message', `${badEx.status} ${badEx.j.error}`)
    await cpost('/api/settings', { openai: { apiKey: MOCK_KEY } })

    // back to local Ollama; clearKey works
    const back = await cpost('/api/settings', { provider: 'ollama' })
    const cfgBack = await (await fetch(CHILD + '/api/config')).json()
    ok(
      back.status === 200 && back.j.active === 'ollama' && cfgBack.provider === 'ollama' && cfgBack.models.some((m) => /hy-mt|hunyuan/i.test(m.id)),
      'settings: switching back to Ollama restores local models',
      cfgBack.defaultModel,
    )
    const lenient = await cpost('/api/settings', { openai: { baseUrl: 'not a url yet' } })
    ok(
      lenient.status === 200 && lenient.j.active === 'ollama' && lenient.j.openai.baseUrl === 'not a url yet',
      'settings: Ollama mode still saves with a half-typed OpenAI Base URL',
    )
    const cleared = await cpost('/api/settings', { clearKey: true })
    ok(cleared.status === 200 && cleared.j.openai.apiKeySet === false && cleared.j.openai.apiKeyHint === '', 'settings: clearKey removes the stored API key')
  } finally {
    child.kill()
    mock.close()
    fixture.close()
    await rm(tmpData, { recursive: true, force: true }).catch(() => {})
  }
}

for (const [label, init] of [
  ['missing url', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }],
  ['bad scheme', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'file:///etc/passwd' }) }],
  ['unknown voice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hi', voice: 'nobody' }) }],
  ['empty text', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voice: 'heart' }) }],
]) {
  const path = label.includes('voice') || label.includes('text') ? '/api/tts' : '/api/read'
  const r = await fetch(BASE + path, init)
  const body = await r.text()
  ok(r.status >= 400 && body.includes('error'), `error: ${label}`, `${r.status} ${body.slice(0, 80)}`)
}

const broken = await readStream('https://example.invalid/nope', config.defaultModel)
ok(broken === null, 'unreachable url rejected before stream')

console.log('done')
mainProc?.kill()
if (MAIN_DATA) await rm(MAIN_DATA, { recursive: true, force: true }).catch(() => {})
process.exit(0)
