// Build the offline English → Chinese dictionary used by 拾页: reader/data/ev/dict.json
//
// Source: KyleBing/english-vocabulary (BSD-3-Clause) — data/ev/raw/*.jsonl are the untouched
// `full_line_jsonl/sentence/正序/<book>.jsonl` files (7 books, one JSON object per line).
// The upstream files are noisy: every word appears twice per book (two source variants), words
// shared by several books are repeated, meanings and phonetics differ between copies, and a few
// entries are misaligned. This script merges all copies of a word, cleans the text and keeps the
// best-supported senses, phonetics, phrases and example sentences.
//
// Run: node reader/scripts/build-ev-dict.mjs
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RAW_DIR = join(ROOT, 'data', 'ev', 'raw')
const OUT_FILE = join(ROOT, 'data', 'ev', 'dict.json')

export const BOOKS = [
  ['junior', '初中'],
  ['senior', '高中'],
  ['cet4', '四级'],
  ['cet6', '六级'],
  ['kaoyan', '考研'],
  ['toefl', '托福'],
  ['sat', 'SAT'],
]

const CJK = /[\u4e00-\u9fff]/
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

/* ---------- text cleaning ---------- */

const TYPE_ALIAS = { vt: 'v', vi: 'v', ad: 'adv', a: 'adj', int: 'interj' }
const TYPE_ORDER = ['n', 'v', 'art', 'adj', 'adv', 'num', 'pron', 'prep', 'conj', 'aux', 'interj', 'abbr']

function cleanType(raw) {
  const parts = String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z&]/g, '')
    .split('&')
    .filter(Boolean)
    .map((p) => TYPE_ALIAS[p] || p)
  const known = parts.filter((p) => TYPE_ORDER.includes(p))
  if (!known.length) return ''
  known.sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b))
  // "n&v" -> "n": each sense line gets a single part of speech so lines never repeat each other.
  return known[0]
}

// " [run-run, running] 跑， 奔跑； 行驶" -> "跑，奔跑；行驶"
function cleanTranslation(raw, max = 120) {
  let t = squash(raw)
  if (!t) return ''
  t = t.replace(/^\[[^\]]{1,60}\]\s*/, '')
  t = t.replace(/^(?:(?:n|v|vt|vi|adj|adv|prep|conj|pron|art|num|int|interj|aux|abbr|pl)\.\s*)+/i, '')
  t = t.replace(/[\u4e00-\u9fff]\s*,\s*/g, (m) => m[0] + '，')
  t = t.replace(/\s*,\s*([\u4e00-\u9fff])/g, '，$1')
  t = t.replace(/[\u4e00-\u9fff]\s*;\s*/g, (m) => m[0] + '；')
  t = t.replace(/\s*;\s*([\u4e00-\u9fff])/g, '；$1')
  t = t.replace(/\s+([\u4e00-\u9fff，。；、：！？（）])/g, '$1')
  t = t.replace(/([\u4e00-\u9fff，。；、：！？（）])\s+/g, '$1')
  t = t.replace(/\*+/g, '')
  t = t.replace(/([，；、])(?:\s*[，；、])+/g, '$1')
  t = t.replace(/^[\s，,；;、。.:：\-]+/, '').replace(/[\s，,；;、。.\-]+$/, '')
  if (!t || !CJK.test(t)) return ''
  if (/^\([A-Za-z][A-Za-z .'-]*\)\s*人名/.test(t)) return '' // "(Allot)人名；(英)阿洛特" style noise
  return t.slice(0, max)
}

// ",ædvɚ'taɪzmənt" -> "/ˌædvɚˈtaɪzmənt/"; "ˈeʒən, ˈeʃən" -> "/ˈeʒən/" (a comma + space starts a variant).
function cleanPhonetic(raw) {
  let s = squash(raw).split(';')[0].trim()
  const c = s.indexOf(', ')
  if (c > 0) s = s.slice(0, c).trim()
  if (!s) return ''
  s = s.replace(/'/g, 'ˈ').replace(/,/g, 'ˌ').replace(/:/g, 'ː').replace(/\s+/g, '')
  if (!/^[a-z\u00c0-\u024f\u0250-\u02af.ˈˌː()\-]+$/i.test(s)) return ''
  if (s.length > 48) return ''
  return '/' + s + '/'
}

function cleanSentence(raw) {
  const s = squash(raw)
    .replace(/^(?:\.\.\.|…)+\s*/, '')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
  if (!/[A-Za-z]{2,}/.test(s) || s.length > 220) return ''
  return s
}

const sentenceKey = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const cleanPhrase = (raw) => {
  const s = squash(raw).replace(/^(?:\.\.\.|…)+\s*/, '')
  if (!/[A-Za-z]/.test(s) || s.length > 60) return ''
  return s
}

/* ---------- read raw files ---------- */

const words = new Map() // key -> [{ book, variant, us, uk, translations, phrases, sentences }]
let rawLines = 0
let rawSentences = 0
let rawPhrases = 0

for (let b = 0; b < BOOKS.length; b++) {
  const name = BOOKS[b][1]
  const text = readFileSync(join(RAW_DIR, name + '.jsonl'), 'utf8')
  const perBook = new Map()
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let o
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    rawLines++
    const rawWord = String(o.word ?? '').trim()
    if (!/^[A-Za-z][A-Za-z' -]*$/.test(rawWord)) continue
    const key = rawWord.toLowerCase().replace(/\s+/g, ' ')
    if (!key || key.length > 40) continue

    const translations = []
    const seenT = new Set()
    for (const t of Array.isArray(o.translations) ? o.translations : []) {
      const m = cleanTranslation(t?.translation)
      if (!m) continue
      const type = cleanType(t?.type)
      const k = type + '|' + m
      if (seenT.has(k)) continue
      seenT.add(k)
      translations.push([type, m])
    }
    if (!translations.length) continue

    const phrases = []
    const seenP = new Set()
    for (const p of Array.isArray(o.phrases) ? o.phrases : []) {
      rawPhrases++
      const phrase = cleanPhrase(p?.phrase)
      const m = cleanTranslation(p?.translation, 80)
      if (!phrase || !m) continue
      const k = phrase.toLowerCase()
      if (k === key || seenP.has(k)) continue
      seenP.add(k)
      phrases.push([phrase, m])
    }

    const sentences = []
    const seenS = new Set()
    for (const x of Array.isArray(o.sentences) ? o.sentences : []) {
      rawSentences++
      const en = cleanSentence(x?.sentence)
      const zh = cleanTranslation(x?.translation, 200)
      if (!en || !zh) continue
      const k = sentenceKey(en)
      if (!k || seenS.has(k)) continue
      seenS.add(k)
      sentences.push([en, zh])
    }

    const variant = perBook.get(key) || 0
    perBook.set(key, variant + 1)
    let rec = words.get(key)
    if (!rec) {
      rec = { key, display: rawWord, entries: [] }
      words.set(key, rec)
    }
    if (rawWord !== key && /[A-Z]/.test(rawWord.slice(1)) && rawWord === rawWord.toUpperCase()) rec.display = rawWord
    rec.entries.push({
      book: b,
      variant,
      us: cleanPhonetic(o.us),
      uk: cleanPhonetic(o.uk),
      translations,
      phrases,
      sentences,
    })
  }
}

/* ---------- merge the copies of one word ---------- */

const MAX_SENTENCES = 8
const MAX_PHRASES = 8
const MAX_SENSES = 4

function mentionsWord(en, key) {
  const stem = key.length > 5 ? key.slice(0, -1) : key
  return sentenceKey(en)
    .split(' ')
    .some((tok) => tok === key || (tok.length > 3 && tok.startsWith(stem)))
}

function mergeWord(rec) {
  const { entries, key } = rec

  // 1. How often is each (part of speech, meaning) supported across all copies?
  const types = new Map() // type -> { entries: Set, strings: Map(text -> { count, entries: Set }) }
  entries.forEach((e, i) => {
    for (const [t, text] of e.translations) {
      let st = types.get(t)
      if (!st) {
        st = { entries: new Set(), strings: new Map() }
        types.set(t, st)
      }
      st.entries.add(i)
      let ss = st.strings.get(text)
      if (!ss) {
        ss = { count: 0, entries: new Set() }
        st.strings.set(text, ss)
      }
      ss.count++
      ss.entries.add(i)
    }
  })
  const support = (t, text) => types.get(t)?.strings.get(text)?.count || 0
  const score = entries.map((e) => e.translations.reduce((sum, [t, text]) => sum + support(t, text), 0))
  const richness = entries.map((e) => e.sentences.length + e.phrases.length)

  // 2. Primary copy: the most "typical" one (best supported meanings, then the richest copy).
  let primary = 0
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i]
    const b = entries[primary]
    if (score[i] !== score[primary]) {
      if (score[i] > score[primary]) primary = i
      continue
    }
    if (richness[i] !== richness[primary]) {
      if (richness[i] > richness[primary]) primary = i
      continue
    }
    if (a.variant !== b.variant) {
      if (a.variant < b.variant) primary = i
      continue
    }
    if (a.book < b.book) primary = i
  }
  const p = entries[primary]
  const pTypes = p.translations.map(([t]) => t)
  const pRank = (t) => {
    const i = pTypes.indexOf(t)
    return i < 0 ? 99 : i
  }

  // 3. Keep the parts of speech that the primary copy has or that at least two copies agree on.
  //    Most-supported sense first, then the usual dictionary order (n., v., adj., adv., …).
  const kept = [...types.entries()]
    .filter(([t, st]) => st.entries.size >= 2 || pTypes.includes(t))
    .sort(
      (a, b) =>
        b[1].entries.size - a[1].entries.size ||
        TYPE_ORDER.indexOf(a[0]) - TYPE_ORDER.indexOf(b[0]) ||
        pRank(a[0]) - pRank(b[0]),
    )
    .slice(0, MAX_SENSES)
  const translations = kept.map(([t, st]) => {
    const best = [...st.strings.entries()].sort(
      (a, b) =>
        b[1].count - a[1].count ||
        (b[1].entries.has(primary) ? 1 : 0) - (a[1].entries.has(primary) ? 1 : 0) ||
        b[0].length - a[0].length,
    )[0][0]
    return [t, best]
  })

  // 4. Phonetics: the most frequent non-empty variant (US first, UK as a fallback).
  const topPhonetic = (field) => {
    const count = new Map()
    for (const e of entries) {
      const v = e[field]
      if (v) count.set(v, (count.get(v) || 0) + 1)
    }
    if (!count.size) return ''
    return [...count.entries()].sort(
      (a, b) => b[1] - a[1] || (b[0] === p[field] ? 1 : 0) - (a[0] === p[field] ? 1 : 0),
    )[0][0]
  }

  // 5. Example sentences: complete sentences that actually contain the word come first.
  const sentMap = new Map() // key -> { en, zh, count, hits }
  for (const e of entries) {
    for (const [en, zh] of e.sentences) {
      const k = sentenceKey(en)
      let s = sentMap.get(k)
      if (!s) {
        s = { en, zh, count: 0, hits: 0 }
        sentMap.set(k, s)
      }
      s.count++
      if (mentionsWord(en, key)) s.hits++
      if (en.length < s.en.length) s.en = en // prefer the shorter, cleaner spelling
    }
  }
  const fullSentence = (s) => (/^[A-Z"“'‘]/.test(s) && /[.!?"”'’]$/.test(s) && s.split(/\s+/).length >= 4 ? 1 : 0)
  const sentences = [...sentMap.values()]
    .sort(
      (a, b) =>
        b.hits - a.hits ||
        fullSentence(b.en) - fullSentence(a.en) ||
        b.count - a.count ||
        a.en.length - b.en.length,
    )
    .slice(0, MAX_SENTENCES)
    .map((s) => [s.en, s.zh])

  // 6. Phrases: shared phrases first, then short ones.
  const phraseMap = new Map() // lower phrase -> { phrase, translation, count }
  for (const e of entries) {
    for (const [phrase, translation] of e.phrases) {
      const k = phrase.toLowerCase()
      let s = phraseMap.get(k)
      if (!s) {
        s = { phrase, translation, count: 0 }
        phraseMap.set(k, s)
      }
      s.count++
    }
  }
  const phrases = [...phraseMap.values()]
    .sort((a, b) => b.count - a.count || a.phrase.length - b.phrase.length || a.phrase.localeCompare(b.phrase))
    .slice(0, MAX_PHRASES)
    .map((s) => [s.phrase, s.translation])

  // Book ids, in the usual study order (初中 → 高中 → 四级 → 六级 → 考研 → 托福 → SAT).
  const books = [...new Set(entries.map((e) => BOOKS[e.book][0]))].sort(
    (a, b) => BOOKS.findIndex(([id]) => id === a) - BOOKS.findIndex(([id]) => id === b),
  )

  const out = { word: rec.display, us: topPhonetic('us'), uk: topPhonetic('uk'), translations, books }
  if (phrases.length) out.phrases = phrases
  if (sentences.length) out.sentences = sentences
  return out
}

const dict = {}
const stats = { words: 0, withSentences: 0, withPhrases: 0, sentences: 0, phrases: 0, noPhonetic: 0, noTranslation: 0 }
for (const rec of words.values()) {
  const merged = mergeWord(rec)
  if (!merged.translations.length) {
    stats.noTranslation++
    continue
  }
  dict[rec.key] = merged
  stats.words++
  if (merged.sentences?.length) {
    stats.withSentences++
    stats.sentences += merged.sentences.length
  }
  if (merged.phrases?.length) {
    stats.withPhrases++
    stats.phrases += merged.phrases.length
  }
  if (!merged.us && !merged.uk) stats.noPhonetic++
}

const payload = {
  source: {
    name: 'english-vocabulary',
    repo: 'https://github.com/KyleBing/english-vocabulary',
    license: 'BSD-3-Clause',
    books: BOOKS.map(([id, name]) => ({ id, name })),
    rawLines,
    rawWords: words.size,
    rawSentences,
    rawPhrases,
  },
  words: dict,
}
writeFileSync(OUT_FILE, JSON.stringify(payload), 'utf8')
const size = statSync(OUT_FILE).size
console.log(JSON.stringify({ rawLines, rawWords: words.size, rawSentences, rawPhrases, ...stats, bytes: size }, null, 1))
