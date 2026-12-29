// Word lookup + example sentences + vocabulary book + favourite examples for 拾页.
//   - offline dictionary: English word -> meanings, phonetics, phrases and example sentences from the
//                        bundled KyleBing/english-vocabulary data (lib/dict.js); always asked first
//   - lookupWord:        dictionary first, otherwise English word -> Chinese meanings via the local
//                        Hunyuan-MT model (fast, ~60-150 ms)
//   - generateExamples:  dictionary sentences first (small batches), then the chat model (e.g. qwen3.5)
//                        -> phonetic + dictionary meaning + 2 fresh example sentences
//                        (examples never copy or reword the article sentence they were looked up from)
//   - vocab book:        JSON file in reader/data/vocab.json (words + meaning + examples + source sentence)
//   - favourites:        JSON file in reader/data/favorites.json (example sentences only, never the article sentence)
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateOllama, generateOpenAi, DEFAULT_MODEL } from './translate.js'
import { openaiConfig, ollamaUrl } from './settings.js'
import { lookupDict } from './dict.js'

const DATA_DIR = process.env.SHIYE_DATA_DIR
  ? resolve(process.env.SHIYE_DATA_DIR)
  : fileURLToPath(new URL('../data/', import.meta.url))
const WORDS_FILE = join(DATA_DIR, 'words.json')
const VOCAB_FILE = join(DATA_DIR, 'vocab.json')
const FAV_FILE = join(DATA_DIR, 'favorites.json')

const httpError = (status, message) => Object.assign(new Error(message), { status })

/* ---------- persistence ---------- */

const store = { words: {}, vocab: [], favorites: [] }
let loaded = false
let writeChain = Promise.resolve()

async function load() {
  if (loaded) return
  loaded = true
  try {
    const w = JSON.parse(await readFile(WORDS_FILE, 'utf8'))
    if (w && typeof w === 'object' && !Array.isArray(w)) store.words = w
  } catch {}
  try {
    const v = JSON.parse(await readFile(VOCAB_FILE, 'utf8'))
    if (Array.isArray(v?.words)) store.vocab = v.words
  } catch {}
  try {
    const f = JSON.parse(await readFile(FAV_FILE, 'utf8'))
    if (Array.isArray(f?.items)) store.favorites = f.items.filter((x) => x && typeof x.id === 'string')
  } catch {}
}

function persist(file, data) {
  writeChain = writeChain
    .then(async () => {
      await mkdir(DATA_DIR, { recursive: true })
      const tmp = file + '.tmp'
      await writeFile(tmp, JSON.stringify(data, null, 1), 'utf8')
      await rename(tmp, file)
    })
    .catch((e) => console.warn('[words] save failed:', e.message))
  return writeChain
}

const saveWords = () => persist(WORDS_FILE, store.words)
const saveVocab = () => persist(VOCAB_FILE, { words: store.vocab })
const saveFavorites = () => persist(FAV_FILE, { items: store.favorites })

/* ---------- word normalisation ---------- */

// Accepts "Stark", "“stark,”", "don’t" and returns the display form (lowercase, "I" kept) plus key.
export function normalizeWord(input) {
  const raw = String(input ?? '').trim()
  if (!raw) throw httpError(400, '缺少英文单词')
  if (!/[A-Za-z]/.test(raw)) throw httpError(400, '只能查询英文单词')
  let w = raw.replace(/^[^A-Za-z]+/, '').replace(/[^A-Za-z'’-]+$/, '')
  w = w.replace(/['’]-?$/, '') // trailing possessive apostrophe: "Atlus’" -> "Atlus"
  if (!w) throw httpError(400, '缺少英文单词')
  if (w.length > 48) throw httpError(400, '单词过长')
  if (!/^[A-Za-z][A-Za-z'’-]*$/.test(w)) throw httpError(400, '只能查询英文单词')
  const display = w.length === 1 ? w.toUpperCase() : w.toLowerCase()
  return { word: display, key: display.toLowerCase() }
}

function cleanLine(s, max = 160) {
  return String(s || '')
    .replace(/\s+/g, ' ')
    .replace(/\*+/g, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim()
    .slice(0, max)
}

// Sentences keep their own quotation marks; only whitespace is normalised.
function cleanText(s, max = 400) {
  return String(s || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

/* ---------- chat model selection (for example sentences) ---------- */

const CHAT_PREFER = [/qwen3\.5/i, /qwen3/i, /qwen2\.5/i, /llama3/i, /gemma/i, /mistral/i, /deepseek/i, /ornith/i, /glm/i]
const NOT_CHAT = /hy-mt|hunyuan|embed|ocr|cloud|coder|minicpm|vision|audio|tts|whisper/i

export async function pickChatModel(overrideUrl) {
  if (process.env.SHIYE_CHAT_MODEL) return process.env.SHIYE_CHAT_MODEL
  try {
    const r = await fetch((overrideUrl || ollamaUrl()) + '/api/tags', { signal: AbortSignal.timeout(3000) })
    if (!r.ok) return null
    const names = ((await r.json()).models || []).map((m) => m.name).filter((n) => !NOT_CHAT.test(n))
    for (const re of CHAT_PREFER) {
      const hit = names.find((n) => re.test(n))
      if (hit) return hit
    }
    return names[0] || null
  } catch {
    return null
  }
}

/* ---------- word lookup (Hunyuan-MT) ---------- */

const wordPrompt = (w) =>
  'Translate the following English word into Chinese. Give the common meanings with part of speech, separated by semicolons, without additional explanation.\n\n' + w

async function translateWord(word, model, signal) {
  const cfg = openaiConfig()
  const raw = cfg
    ? await generateOpenAi(cfg, cfg.translateModel, wordPrompt(word), { signal, numPredict: 96, timeoutMs: 30000 })
    : await generateOllama(model || DEFAULT_MODEL, wordPrompt(word), { signal, numPredict: 96, timeoutMs: 30000 })
  const meaning = cleanLine(raw.split(/\r?\n/)[0], 120)
  return meaning || ''
}

/* ---------- offline dictionary payload ---------- */

// How many dictionary sentences are shown at once (the same "换一批" then walks through the rest).
const DICT_BATCH = 3

// Public shape of a dictionary hit — shared by /api/word and /api/examples.
function dictPayload(word, hit, { examples = true } = {}) {
  const e = hit.entry
  return {
    word,
    base: hit.base !== word.toLowerCase() ? hit.base : '',
    meaning: e.meaning,
    phonetic: e.phonetic,
    phoneticUk: e.phoneticUk,
    meanings: e.meanings,
    phrases: e.phrases,
    examples: examples ? e.examples.slice(0, DICT_BATCH) : [],
    exRemaining: examples ? Math.max(0, e.examples.length - DICT_BATCH) : 0,
    books: e.books,
    source: 'dict',
    fromCache: false,
  }
}

export async function lookupWord(input, { model, signal, dictOnly = false } = {}) {
  await load()
  const { word, key } = normalizeWord(input)
  // 1. The offline dictionary is always asked first: instant, no model, no network.
  const hit = lookupDict(key)
  if (hit) {
    const t0 = performance.now()
    const result = { ...dictPayload(word, hit), ms: Math.round(performance.now() - t0) }
    // A saved word gets the same dictionary entry the card shows.
    await syncSavedWord(key, { meaning: result.meaning, phonetic: result.phonetic, examples: result.examples })
    return result
  }
  // Saved words only ask for dictionary data (no model call for words the dictionary does not cover).
  if (dictOnly) return { word, source: 'none', fromCache: false }
  const entry = store.words[key]
  if (entry?.meaning) {
    return { word, meaning: entry.meaning, phonetic: entry.phonetic || '', examples: entry.examples || [], source: 'llm', fromCache: true }
  }
  if (entry?.mt) {
    return { word, meaning: entry.mt, phonetic: '', examples: [], source: 'mt', fromCache: true }
  }
  const t0 = performance.now()
  const mt = await translateWord(word, model, signal)
  if (!mt) throw httpError(502, '没有查到释义，请换一个单词试试')
  store.words[key] = { ...(store.words[key] || {}), display: word, mt, ts: Date.now() }
  await saveWords()
  return { word, meaning: mt, phonetic: '', examples: [], source: 'mt', fromCache: false, ms: Math.round(performance.now() - t0) }
}

/* ---------- forget a cached word (after switching models, or for tests) ---------- */

export async function removeWord(input) {
  await load()
  const { key } = normalizeWord(input)
  const existed = Object.prototype.hasOwnProperty.call(store.words, key)
  if (existed) {
    delete store.words[key]
    await saveWords()
  }
  return { ok: true, word: key, existed }
}

/* ---------- example sentences (chat model) ---------- */

function examplesPrompt(word, context, avoid = []) {
  return (
    'You are an English-Chinese learner dictionary. The reader tapped an English word while reading an article.\n' +
    `Word: ${word}\n` +
    (context ? `Sentence: ${context}\n` : '') +
    'Reply with ONLY one compact JSON object, no markdown, no explanation, using exactly these keys:\n' +
    '{"phonetic":"IPA between slashes","meaning":"按词性给出简短中文释义，最多 3 个义项，最贴合句子的在前","examples":[{"en":"simple everyday sentence using the word","zh":"自然的中文翻译"},{"en":"...","zh":"..."}]}\n' +
    'Give exactly 2 examples. Keep each English example under 14 words. The examples must use the exact word.\n' +
    'Both examples must be brand-new sentences you write yourself. Do NOT copy, quote or lightly reword the Sentence above, and do not mention the article.' +
    (avoid.length ? `\nNever output sentences like these (they reuse the article): ${avoid.map((s) => JSON.stringify(s)).join(' | ')}` : '')
  )
}

function tokenize(s) {
  return String(s || '').toLowerCase().match(/[a-z0-9']+/g) || []
}

// True when an example sentence copies (or merely rewords) the article sentence it was looked up from.
// Short contexts only match on near-identity so common words do not filter everything.
export function reusesOriginal(exampleEn, context) {
  const a = tokenize(exampleEn)
  const b = tokenize(context)
  if (!a.length || !b.length) return false
  const sa = a.join(' ')
  const sb = b.join(' ')
  if (sa === sb) return true
  const setA = new Set(a)
  const setB = new Set(b)
  let shared = 0
  for (const w of setA) if (setB.has(w)) shared++
  const overlap = shared / Math.min(setA.size, setB.size)
  if (Math.min(setA.size, setB.size) >= 4) {
    if (sa.includes(sb) || sb.includes(sa)) return true
    return overlap >= 0.7
  }
  return overlap >= 0.9
}

function parseJsonObject(text) {
  const s = String(text || '').trim()
  if (!s) return null
  const tries = [s]
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a >= 0 && b > a) tries.push(s.slice(a, b + 1))
  for (const t of tries) {
    try {
      const o = JSON.parse(t)
      if (o && typeof o === 'object') return o
    } catch {}
  }
  return null
}

function cleanInfo(raw, word) {
  const o = parseJsonObject(raw)
  if (!o) return null
  const phonetic = cleanLine(o.phonetic, 48)
  let meaning = cleanLine(o.meaning, 160)
  const examples = (Array.isArray(o.examples) ? o.examples : [])
    .map((x) => ({ en: cleanLine(x?.en, 220), zh: cleanLine(x?.zh, 220) }))
    .filter((x) => x.en && x.zh)
    .slice(0, 3)
  if (!meaning && !examples.length) return null
  return { phonetic, meaning, examples }
}

const NO_CHAT_MODEL =
  '没有可用的例句模型：请在 Ollama 里安装一个通用对话模型（如 qwen3.5），或在「模型设置」里配置 OpenAI 兼容接口'
const NO_MORE_DICT_EXAMPLES =
  '离线词典里的例句已经全部显示；生成更多例句需要对话模型：请在 Ollama 里安装一个通用对话模型（如 qwen3.5），或在「模型设置」里配置 OpenAI 兼容接口'

async function resolveChatTarget(noModelMessage = NO_CHAT_MODEL) {
  const cfg = openaiConfig()
  if (cfg) return { provider: 'openai', model: cfg.chatModel || cfg.translateModel, cfg }
  const model = await pickChatModel()
  if (!model) throw httpError(503, noModelMessage)
  return { provider: 'ollama', model, cfg: null }
}

async function askChatModel(target, prompt) {
  const base = { numPredict: 480, temperature: 0.3, format: 'json', timeoutMs: 120000 }
  if (target.provider === 'openai') return generateOpenAi(target.cfg, target.model, prompt, base)
  // Thinking models (qwen3.x) spend the whole token budget on reasoning unless think is disabled.
  let raw = ''
  try {
    raw = await generateOllama(target.model, prompt, { ...base, think: false })
  } catch (e) {
    if (e.code === 'OLLAMA_DOWN' || e.code === 'MODEL_MISSING') throw e
  }
  if (!raw.trim()) {
    // Models that reject the `think` option or return nothing: retry once without it.
    raw = await generateOllama(target.model, prompt, base)
  }
  return raw
}

// Same normalisation as favoriteId(): case and punctuation are ignored.
const sentenceKey = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// Keep a saved vocabulary entry in step with the dictionary data shown on the card.
async function syncSavedWord(key, data) {
  const saved = store.vocab.find((e) => e.word.toLowerCase() === key)
  if (!saved) return
  let changed = false
  for (const field of ['meaning', 'phonetic', 'examples']) {
    const value = data[field]
    if (value === undefined || value === '') continue
    if (JSON.stringify(saved[field]) === JSON.stringify(value)) continue
    saved[field] = value
    changed = true
  }
  if (!changed) return
  saved.updatedAt = Date.now()
  await saveVocab()
}

export async function generateExamples(input, { context = '', refresh = false, exclude = [], skipDict = false, signal } = {}) {
  await load()
  const { word, key } = normalizeWord(input)
  const sentence = cleanText(context, 400)
  const entry = store.words[key]
  const t0 = performance.now()

  // 1. The offline dictionary comes first: its example sentences are served in small batches
  //    (exclude = sentences already on screen), without asking any model. Favourited dictionary
  //    sentences stay pinned across 换一批, exactly like on the model path.
  const hit = skipDict ? null : lookupDict(key)
  if (hit && hit.entry.examples.length) {
    const skip = new Set((Array.isArray(exclude) ? exclude : []).slice(0, 16).map(sentenceKey).filter(Boolean))
    const usable = hit.entry.examples.filter((ex) => !reusesOriginal(ex.en, sentence))
    const pinned = refresh ? usable.filter((ex) => isFavorite(key, ex.en)).slice(0, 2) : []
    const pinnedKeys = new Set(pinned.map((ex) => sentenceKey(ex.en)))
    const pool = usable.filter((ex) => !pinnedKeys.has(sentenceKey(ex.en)) && !skip.has(sentenceKey(ex.en)))
    const fresh = pool.slice(0, DICT_BATCH - pinned.length)
    // Only serve the dictionary while it has new sentences; once it is used up the model takes over
    // (and pins the favourited sentence itself), so 换一批 can never get stuck on one sentence.
    if (fresh.length) {
      const examples = [...pinned, ...fresh]
      const result = {
        ...dictPayload(word, hit, { examples: false }),
        examples,
        exRemaining: pool.length - fresh.length,
        ms: Math.round(performance.now() - t0),
      }
      // Remember the batch, so a saved word shows the same sentences after a reload.
      const prev = store.words[key] || {}
      store.words[key] = {
        ...prev,
        display: word,
        phonetic: result.phonetic || prev.phonetic || '',
        meaning: result.meaning || prev.meaning || prev.mt || '',
        examples,
        ts: Date.now(),
      }
      await saveWords()
      await syncSavedWord(key, { meaning: result.meaning, phonetic: result.phonetic, examples })
      return result
    }
  }

  if (!refresh && entry?.meaning && entry?.examples?.length) {
    return { word, phonetic: entry.phonetic || '', meaning: entry.meaning, examples: entry.examples, fromCache: true }
  }

  // 2. Nothing left in the dictionary: the chat model writes fresh sentences.
  const dictInfo = hit ? dictPayload(word, hit, { examples: false }) : null
  const noModelMessage = hit && hit.entry.examples.length ? NO_MORE_DICT_EXAMPLES : NO_CHAT_MODEL
  const target = await resolveChatTarget(noModelMessage)
  const model = target.model

  const prev = store.words[key] || {}
  const fresh = []
  const rejected = []
  const seen = new Set()
  let info = null
  try {
    // Ask for a fresh batch; drop any example that copies or rewords the article sentence and retry
    // with the rejected sentences named explicitly. Up to 3 tries to collect 2 clean examples.
    for (let attempt = 0; attempt < 3 && fresh.length < 2; attempt++) {
      const raw = await askChatModel(target, examplesPrompt(word, sentence, rejected))
      const parsed = cleanInfo(raw, word)
      if (!parsed) continue
      if (!info) info = parsed
      else if (!info.meaning && parsed.meaning) info.meaning = parsed.meaning
      for (const ex of parsed.examples) {
        if (reusesOriginal(ex.en, sentence)) {
          if (!rejected.includes(ex.en)) rejected.push(ex.en)
          continue
        }
        const fid = favoriteId(key, ex.en)
        if (seen.has(fid)) continue
        seen.add(fid)
        fresh.push(ex)
        if (fresh.length >= 2) break
      }
    }
  } catch (e) {
    if (target.provider === 'openai') {
      if (['OPENAI_DOWN', 'OPENAI_TIMEOUT', 'OPENAI_AUTH', 'MODEL_MISSING'].includes(e.code)) throw httpError(503, e.message)
    } else {
      if (e.code === 'MODEL_MISSING') throw httpError(503, noModelMessage)
      if (e.code === 'OLLAMA_DOWN' || e.code === 'OLLAMA_TIMEOUT') throw httpError(503, e.message)
    }
    throw httpError(502, e.message || '例句生成失败')
  }
  if (!info || !fresh.length) throw httpError(502, '例句生成失败，请再试一次')

  // "换一批" keeps favourited examples pinned and fills the rest with the new batch (max 4 shown).
  const pinned = refresh ? (prev.examples || []).filter((x) => isFavorite(key, x.en)) : []
  const pinnedIds = new Set(pinned.map((x) => favoriteId(key, x.en)))
  const examples = [...pinned, ...fresh.filter((x) => !pinnedIds.has(favoriteId(key, x.en)))].slice(0, 4)

  store.words[key] = {
    ...prev,
    display: word,
    phonetic: dictInfo?.phonetic || info.phonetic || prev.phonetic || '',
    meaning: dictInfo?.meaning || info.meaning || prev.meaning || prev.mt || '',
    examples,
    infoModel: model,
    ts: Date.now(),
  }
  await saveWords()

  // Keep the vocabulary entry in sync when this word is already saved.
  const saved = store.vocab.find((e) => e.word.toLowerCase() === key)
  if (saved) {
    saved.phonetic = store.words[key].phonetic
    saved.meaning = store.words[key].meaning
    saved.examples = store.words[key].examples
    saved.updatedAt = Date.now()
    await saveVocab()
  }

  return { word, phonetic: store.words[key].phonetic, meaning: store.words[key].meaning, examples, model, provider: target.provider, source: 'llm', fromCache: false, ms: Math.round(performance.now() - t0) }
}

/* ---------- vocabulary book ---------- */

export async function getVocab() {
  await load()
  return { words: store.vocab, count: store.vocab.length }
}

export async function addVocab(body = {}) {
  await load()
  const { word, key } = normalizeWord(body.word)
  const now = Date.now()
  const meaning = cleanLine(body.meaning, 160)
  const phonetic = cleanLine(body.phonetic, 48)
  const examples = (Array.isArray(body.examples) ? body.examples : [])
    .map((x) => ({ en: cleanLine(x?.en, 220), zh: cleanLine(x?.zh, 220) }))
    .filter((x) => x.en && x.zh)
    .slice(0, 4)
  const ctx = body.context && typeof body.context === 'object' ? body.context : {}
  const context = {
    sentence: cleanText(ctx.sentence, 400),
    title: cleanText(ctx.title, 160),
    url: cleanText(ctx.url, 400),
  }

  let entry = store.vocab.find((e) => e.word.toLowerCase() === key)
  if (entry) {
    if (meaning) entry.meaning = meaning
    if (phonetic) entry.phonetic = phonetic
    if (examples.length) entry.examples = examples
    if (context.sentence) entry.context = context
    entry.updatedAt = now
  } else {
    entry = { word, meaning, phonetic, examples, context, addedAt: now, updatedAt: now }
    store.vocab.unshift(entry)
  }
  await saveVocab()
  return { entry, count: store.vocab.length }
}

export async function removeVocab(input) {
  await load()
  const { key } = normalizeWord(input)
  const before = store.vocab.length
  store.vocab = store.vocab.filter((e) => e.word.toLowerCase() !== key)
  if (store.vocab.length !== before) await saveVocab()
  return { ok: true, count: store.vocab.length }
}

/* ---------- favourite example sentences ---------- */

// Stable id for one example sentence of a word: "stark|the contrast was stark".
// Punctuation and case are ignored so the same sentence always maps to the same favourite.
export function favoriteId(word, en) {
  const w = String(word || '').trim().toLowerCase()
  const e = String(en || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return w + '|' + e
}

const isFavorite = (key, en) => store.favorites.some((f) => f.id === favoriteId(key, en))

export async function getFavorites() {
  await load()
  return { items: store.favorites, count: store.favorites.length }
}

export async function addFavorite(body = {}) {
  await load()
  const { word, key } = normalizeWord(body.word)
  const en = cleanText(body.en, 220)
  const zh = cleanText(body.zh, 220)
  if (!en) throw httpError(400, '缺少例句')
  const id = favoriteId(key, en)
  const now = Date.now()
  let item = store.favorites.find((f) => f.id === id)
  if (item) {
    if (zh && item.zh !== zh) {
      item.zh = zh
      item.updatedAt = now
      await saveFavorites()
    }
    return { item, count: store.favorites.length, existed: true }
  }
  // Only the example sentence itself is kept — never the article sentence it was found in.
  item = { id, word, en, zh, addedAt: now }
  store.favorites.unshift(item)
  await saveFavorites()
  return { item, count: store.favorites.length, existed: false }
}

export async function removeFavorite(input) {
  await load()
  const id = String(input || '').trim()
  if (!id) throw httpError(400, '缺少例句 id')
  const before = store.favorites.length
  store.favorites = store.favorites.filter((f) => f.id !== id)
  if (store.favorites.length !== before) await saveFavorites()
  return { ok: true, count: store.favorites.length }
}
