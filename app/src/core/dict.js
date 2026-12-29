// Offline English → Chinese dictionary for 拾页 (app port of reader/lib/dict.js): word lookup, phrases, example sentences.
// Data source: KyleBing/english-vocabulary (BSD-3-Clause, https://github.com/KyleBing/english-vocabulary)
//   reader/data/ev/raw/*.jsonl  untouched upstream files (7 books, full_line_jsonl/sentence/正序)
//   reader/data/ev/dict.json    merged & cleaned index built by scripts/build-ev-dict.mjs; bundled as data/dict.json
// Loaded once at startup and kept in memory: no model, no network.
import { loadAssetJson } from '../assets.js'
import { baseCandidates } from './roots.js'

const SOURCE = { name: 'english-vocabulary', repo: 'https://github.com/KyleBing/english-vocabulary', license: 'BSD-3-Clause' }

let data = { source: { ...SOURCE, words: 0, rawLines: 0 }, words: {} }
let info = null
let initPromise = null

export function initDict() {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const raw = await loadAssetJson('data/dict.json')
        if (raw && raw.words && typeof raw.words === 'object') data = raw
      } catch (e) {
        console.warn('[dict] offline dictionary not loaded:', e?.message || e)
      }
      const words = data.words
      const stats = { words: 0, sentences: 0, phrases: 0, withSentences: 0, withPhrases: 0 }
      for (const key of Object.keys(words)) {
        const w = words[key]
        stats.words++
        if (w.sentences?.length) {
          stats.withSentences++
          stats.sentences += w.sentences.length
        }
        if (w.phrases?.length) {
          stats.withPhrases++
          stats.phrases += w.phrases.length
        }
      }
      const src = data.source || {}
      info = {
        ...SOURCE,
        books: (src.books || []).map((b) => b.name),
        rawLines: src.rawLines || 0,
        rawWords: src.rawWords || 0,
        rawSentences: src.rawSentences || 0,
        rawPhrases: src.rawPhrases || 0,
        ...stats,
      }
      return info
    })()
  }
  return initPromise
}

const bookName = (id) => (data.source.books || []).find((b) => b.id === id)?.name || id

function toEntry(key, raw) {
  const translations = Array.isArray(raw.translations) ? raw.translations : []
  return {
    key,
    word: raw.word || key,
    phonetic: raw.us || raw.uk || '',
    phoneticUk: raw.uk || '',
    meanings: translations.map(([type, text]) => ({ type, text })),
    meaning: translations.map(([type, text]) => (type ? `${type}. ${text}` : text)).join('\n'),
    phrases: (raw.phrases || []).map(([phrase, translation]) => ({ phrase, translation })),
    examples: (raw.sentences || []).map(([en, zh]) => ({ en, zh })),
    books: (raw.books || []).map(bookName),
  }
}

export function getDictInfo() {
  return info ? { ...info } : { ...SOURCE, words: 0, books: [] }
}

// Exact headword first, then regular inflections ("discussed" → "discuss", "divided" → "divide").
// Returns { base, entry } where base is the dictionary headword, or null when the word is not covered.
export function lookupDict(input) {
  const raw = String(input ?? '').trim().toLowerCase()
  if (!raw || !info?.words) return null
  if (Object.hasOwn(data.words, raw)) return { base: raw, entry: toEntry(raw, data.words[raw]) }
  for (const cand of baseCandidates(raw)) {
    if (cand !== raw && Object.hasOwn(data.words, cand)) return { base: cand, entry: toEntry(cand, data.words[cand]) }
  }
  return null
}

export function hasWord(key) {
  return Boolean(info?.words) && Object.hasOwn(data.words, key)
}

// Raw headword map (word -> entry with its book tags); used by vocab-level.js.
export function dictWords() {
  return data.words
}
