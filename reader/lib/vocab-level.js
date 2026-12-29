// Built-in vocabulary learning levels for 拾页, taken from the book tags of the offline dictionary
// (KyleBing/english-vocabulary: junior, senior, cet4, cet6, kaoyan, toefl, sat).
// A level is the cumulative union of the books up to it; "off" means no constraint.
// Translation uses the level twice: an instruction in the prompt ("use words within this level"), and a
// best-effort rewrite pass for lines that still contain words outside the level.
import { dictWords } from './dict.js'
import { baseCandidates } from './roots.js'

// cumulative book list per level
export const LEVEL_BOOKS = {
  junior: ['junior'],
  senior: ['junior', 'senior'],
  cet4: ['junior', 'senior', 'cet4'],
  cet6: ['junior', 'senior', 'cet4', 'cet6'],
  kaoyan: ['junior', 'senior', 'cet4', 'cet6', 'kaoyan'],
  toefl: ['junior', 'senior', 'cet4', 'cet6', 'kaoyan', 'toefl'],
  sat: ['junior', 'senior', 'cet4', 'cet6', 'kaoyan', 'toefl', 'sat'],
}
export const LEVEL_IDS = ['off', ...Object.keys(LEVEL_BOOKS)]
const LEVEL_NAMES = { off: '不限', junior: '初中', senior: '高中', cet4: '四级', cet6: '六级', kaoyan: '考研', toefl: '托福', sat: 'SAT' }
// English names used in prompts (the model is addressed in English)
const LEVEL_EN = { junior: 'junior high school', senior: 'senior high school', cet4: 'CET-4', cet6: 'CET-6', kaoyan: 'postgraduate entrance exam', toefl: 'TOEFL', sat: 'SAT' }
// short English description of each level, used in prompts
const LEVEL_RULE = {
  junior: 'simple, everyday words a junior high school student knows',
  senior: 'common words a senior high school student knows',
  cet4: 'common CET-4 words',
  cet6: 'CET-6 words',
  kaoyan: 'words from the postgraduate entrance exam vocabulary',
  toefl: 'TOEFL words',
  sat: 'SAT words',
}

export function isLevel(id) {
  return LEVEL_IDS.includes(id)
}

export function levelName(id) {
  return LEVEL_NAMES[id] || LEVEL_NAMES.off
}

// The instruction appended to translation prompts; empty for "off".
export function levelRule(id) {
  if (!LEVEL_BOOKS[id]) return ''
  return `Use only vocabulary within the ${LEVEL_EN[id]} level (${LEVEL_RULE[id]}); avoid rare, technical or advanced words beyond that level.`
}

let cache = null

function index() {
  if (cache) return cache
  const words = dictWords() || {}
  const sets = {}
  for (const id of Object.keys(LEVEL_BOOKS)) sets[id] = new Set()
  for (const [w, e] of Object.entries(words)) {
    for (const b of e.books || []) {
      for (const [id, books] of Object.entries(LEVEL_BOOKS)) {
        if (books.includes(b)) sets[id].add(w)
      }
    }
  }
  if (Object.keys(words).length) cache = sets
  return sets
}

// [{ id, name, words }] for the settings UI; "off" lists the whole dictionary.
export function getLevels() {
  const all = Object.keys(dictWords() || {}).length
  const sets = index()
  return LEVEL_IDS.map((id) => ({ id, name: levelName(id), words: id === 'off' ? all : sets[id].size }))
}

const TOKEN_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g
const cleanToken = (raw) => String(raw).toLowerCase().replace(/’/g, "'").replace(/'s$/, '').replace(/'+$/, '')
const booksCache = new Map()

// Book ids of the dictionary entry for a token (exact headword, then regular inflections); null when unknown.
function booksOf(token) {
  if (booksCache.has(token)) return booksCache.get(token)
  const words = dictWords() || {}
  let books = null
  if (Object.hasOwn(words, token)) books = words[token].books || []
  else {
    for (const cand of baseCandidates(token)) {
      if (cand !== token && Object.hasOwn(words, cand)) {
        books = words[cand].books || []
        break
      }
    }
  }
  booksCache.set(token, books)
  return books
}

// Words in an English text that lie outside the level. Words the offline dictionary does not know
// (names, rare words, technical terms) are left alone: there is no book tag to judge them by.
export function outOfLevelWords(text, level = 'off') {
  const allowed = LEVEL_BOOKS[level]
  if (!allowed) return []
  const out = []
  const seen = new Set()
  for (const m of String(text ?? '').matchAll(TOKEN_RE)) {
    const t = cleanToken(m[0])
    if (t.length < 3 || seen.has(t)) continue
    seen.add(t)
    const books = booksOf(t)
    if (!books || !books.length) continue
    if (books.some((b) => allowed.includes(b))) continue
    out.push(t)
  }
  return out
}

// Prompt for the rewrite pass: simplify the given numbered lines, replacing the listed words.
export function rewritePrompt(lines, level, words = []) {
  const n = lines.length
  const replace = words.length ? ` Replace these out-of-level words with simpler words: ${words.join(', ')}.` : ''
  return (
    `Rewrite each of the ${n} numbered English lines below so that every word is within the ${LEVEL_EN[level] || 'simple'} level (${LEVEL_RULE[level] || 'simple words'}).${replace} ` +
    `Keep the meaning, keep the leading line numbers, and reply with exactly ${n} lines, one per input line, in the same order. No explanations, no extra text.\n\n` +
    lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
  )
}
