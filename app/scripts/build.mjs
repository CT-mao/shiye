// Build the web assets of the 拾页 app into app/dist (Capacitor's webDir):
//   dist/index.html, style.css, favicon.svg   copied from reader/public (index.html points at app.bundle.js)
//   dist/app.bundle.js                         esbuild bundle of src/main.js (bridge + core + shared reader/public/app.js)
//   dist/data/dict.json                        offline dictionary (KyleBing/english-vocabulary, BSD-3-Clause)
//   dist/data/roots_affixes.json               cigen roots & affixes (MIT)
//   dist/tts/...                               mesm-tts engines + voices (worker.js, voices.json, v3/, pv/, v2/frontend/, voices/)
//   dist/tt-worker.js, dist/tt/...              TinyTranslate offline zh -> en (scalar WASM + 5 packs, ~47 MB)
//   dist/NOTICE.txt                            third-party notices
// Everything in dist is read-only app content; user data lives in SQLite on the device.
import { build } from 'esbuild'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = join(APP, '..')
const READER = join(ROOT, 'reader')
const MESM = join(ROOT, 'mesm-tts')
const DIST = join(APP, 'dist')
const SRC = join(APP, 'src')

const kb = (n) => `${(n / 1024).toFixed(0)} KB`
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`
const dirSize = (dir) => {
  let total = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    total += e.isDirectory() ? dirSize(p) : statSync(p).size
  }
  return total
}
const need = (p, hint) => {
  if (!existsSync(p)) throw new Error(`missing ${relative(ROOT, p)}${hint ? ' — ' + hint : ''}`)
  return p
}

const t0 = Date.now()
rmSync(DIST, { recursive: true, force: true })
mkdirSync(DIST, { recursive: true })

/* ---------- 1. bundle ---------- */

const result = await build({
  entryPoints: [join(SRC, 'main.js')],
  outfile: join(DIST, 'app.bundle.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  conditions: ['browser', 'import'],
  legalComments: 'none',
  logLevel: 'warning',
  metafile: true,
})
console.log(`bundle: dist/app.bundle.js  ${kb(statSync(join(DIST, 'app.bundle.js')).size)}  (${Object.keys(result.metafile.inputs).length} inputs)`)

/* ---------- 2. page ---------- */

for (const f of ['style.css', 'favicon.svg']) cpSync(need(join(READER, 'public', f)), join(DIST, f))
// vendored foliate-js (MIT) for e-books, plus its vendored zip.js (BSD-3-Clause) and fflate (MIT)
cpSync(need(join(READER, 'public', 'vendor', 'foliate-js')), join(DIST, 'vendor', 'foliate-js'), { recursive: true })
const html = readFileSync(need(join(READER, 'public', 'index.html')), 'utf8')
if (!html.includes('src="/app.js"')) throw new Error('reader/public/index.html: entry <script src="/app.js"> not found')
writeFileSync(join(DIST, 'index.html'), html.replace('src="/app.js"', 'src="/app.bundle.js"'))

/* ---------- 3. read-only data ---------- */

mkdirSync(join(DIST, 'data'), { recursive: true })
cpSync(need(join(READER, 'data', 'ev', 'dict.json'), 'run reader/scripts/build-ev-dict.mjs'), join(DIST, 'data', 'dict.json'))
cpSync(need(join(READER, 'data', 'cigen', 'roots_affixes.json')), join(DIST, 'data', 'roots_affixes.json'))

/* ---------- 4. TTS (mesm-tts web engines, bundled for offline use) ---------- */

const TTS = join(DIST, 'tts')
mkdirSync(join(TTS, 'voices'), { recursive: true })
cpSync(join(SRC, 'tts', 'worker.js'), join(TTS, 'worker.js'))
cpSync(join(SRC, 'tts', 'espeak.mjs'), join(TTS, 'espeak.mjs'))
cpSync(need(join(APP, 'vendor', 'phonemizer-1.2.1.js'), 'vendored phonemizer bundle (Apache-2.0, eSpeak NG GPL-3.0-or-later)'), join(TTS, 'phonemizer.js'))
cpSync(need(join(MESM, 'voices.json')), join(TTS, 'voices.json'))

// heart (paradee v3): engine + PLX2 front end + the three v3 models (skip the upstream demo/check pages)
const V3 = join(TTS, 'v3')
mkdirSync(V3, { recursive: true })
cpSync(need(join(MESM, 'web', 'v3', 'paradee.mjs')), join(V3, 'paradee.mjs'))
for (const d of ['engine', 'frontend', 'models']) cpSync(need(join(MESM, 'web', 'v3', d)), join(V3, d), { recursive: true })
if (existsSync(join(MESM, 'web', 'v3', 'LICENSES.md'))) cpSync(join(MESM, 'web', 'v3', 'LICENSES.md'), join(V3, 'LICENSES.md'))
// phonon voices: pv engine + flow.mjs + its code front end
mkdirSync(join(TTS, 'pv'), { recursive: true })
cpSync(need(join(MESM, 'web', 'pv', 'pv.mjs')), join(TTS, 'pv', 'pv.mjs'))
cpSync(need(join(MESM, 'web', 'pv', 'flow.mjs')), join(TTS, 'pv', 'flow.mjs'))
cpSync(need(join(MESM, 'web', 'pv', 'engine')), join(TTS, 'pv', 'engine'), { recursive: true })
for (const f of readdirSync(join(MESM, 'web', 'pv', 'frontend'), { withFileTypes: true })) {
  if (f.isFile()) cpSync(join(MESM, 'web', 'pv', 'frontend', f.name), join(TTS, 'pv', 'frontend', f.name))
}
// front-end data shared with v2 (lexicon shards, tokenizer, misaki-lite code)
cpSync(need(join(MESM, 'web', 'v2', 'frontend')), join(TTS, 'v2', 'frontend'), { recursive: true })
// phonon voice models: only the .pdn files web/voices.json points at
const voices = JSON.parse(readFileSync(join(MESM, 'voices.json'), 'utf8')).voices
for (const [id, v] of Object.entries(voices)) {
  if (v.engine !== 'pv') continue
  cpSync(need(join(MESM, 'web', 'voices', `${id}.pdn`)), join(TTS, 'voices', `${id}.pdn`))
}

/* ---------- 4b. offline translation (TinyTranslate, Apache-2.0) ---------- */

// tt-worker.js + the zh -> en packs downloaded by reader/scripts/fetch-tinytranslate.mjs (~47 MB, not in git).
const TT = join(DIST, 'tt')
const TT_SRC = join(READER, 'public', 'tt')
const TT_FILES = ['tinytranslate.wasm', 'tinytranslate-scalar.wasm', 'core.ttpack.gz', 'zh.ttpack.gz', 'zh_in.ttpack.gz', 'en.ttpack.gz', 'en_out.ttpack.gz']
mkdirSync(TT, { recursive: true })
cpSync(need(join(READER, 'public', 'tt-worker.js')), join(DIST, 'tt-worker.js'))
for (const f of TT_FILES) cpSync(need(join(TT_SRC, f), 'run node reader/scripts/fetch-tinytranslate.mjs'), join(TT, f))

/* ---------- 5. notices ---------- */

const NOTICE = `拾页 Shiyé app — bundled third-party content
================================================
Offline dictionary  data/dict.json
  KyleBing/english-vocabulary — BSD-3-Clause — https://github.com/KyleBing/english-vocabulary
Roots & affixes     data/roots_affixes.json (+ curated glosses)
  CT-mao/cigen — MIT — https://github.com/CT-mao/cigen
Article extraction  app.bundle.js (webxtract, browser build)
  webxtract — MIT — https://github.com/taehnkim/webxtract
Feed parsing        app.bundle.js (feedsmith)
  feedsmith 3.1.0 — MIT — https://github.com/macieklamberski/feedsmith
  bundled with it: entities 7.0.1 — BSD-2-Clause — https://github.com/fb55/entities; fast-xml-parser 5.12.2 — MIT — https://github.com/NaturalIntelligence/fast-xml-parser; strnum — MIT — https://github.com/NaturalIntelligence/strnum
E-book rendering    vendor/foliate-js (foliate-js)
  foliate-js — MIT — https://github.com/johnfactotum/foliate-js
  bundled with it: zip.js — BSD-3-Clause — https://github.com/gildas-lormeau/zip.js; fflate — MIT — https://github.com/101arrowz/fflate
Text to speech      tts/ (mesm-tts web engines: pdn v3, Phonon pv, misaki-lite front end)
  mesm-tts — see ../mesm-tts/README and licenses
NeuTTS Mini 1       native TTS voices Amelia, Oscar, Wei, Mei, Hao (Android: assets/neutts/ + libneutts.so + libneuttsjni.so; iOS: App neutts/ + NeuTTS.framework)
  NeuTTS Mini 1 — NeuTTS Open License 1.1 — https://huggingface.co/neuphonic/neutts-mini-1 (LICENSE, THIRD_PARTY_NOTICES.md and licenses/ ship in assets/neutts/ on Android and inside NeuTTS.framework on iOS)
  Voice recordings: Mozilla Common Voice (amelia, oscar), FLEURS (wei, mei, hao); runtime bundles ggml (MIT), ICU (Unicode License)
eSpeak NG fallback  tts/phonemizer.js (phonemizer 1.2.1, Apache-2.0, bundling eSpeak NG)
  eSpeak NG — GPL-3.0-or-later — https://github.com/espeak-ng/espeak-ng
  phonemizer — Apache-2.0 — https://github.com/westonruter/phonemizer
Offline translation tt-worker.js, tt/ (TinyTranslate SIMD/scalar WASM + zh -> en packs)
  TinyTranslate — Apache-2.0 — https://github.com/dkaraush/tinytranslate
Storage             @capacitor-community/sqlite — MIT (SQLCipher community edition: BSD-style)
Framework           Capacitor — MIT — https://capacitorjs.com
`
writeFileSync(join(DIST, 'NOTICE.txt'), NOTICE)

/* ---------- summary ---------- */

const parts = [
  ['app.bundle.js', statSync(join(DIST, 'app.bundle.js')).size],
  ['data/', dirSize(join(DIST, 'data'))],
  ['tts/', dirSize(TTS)],
  ['tt/', dirSize(TT)],
  ['dist total', dirSize(DIST)],
]
console.log(parts.map(([k, v]) => `${k} ${v > 1024 * 1024 ? mb(v) : kb(v)}`).join(' · '))
console.log(`build done in ${Date.now() - t0} ms`)
