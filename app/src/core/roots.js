// Root & affix vocabulary classification for 拾页 (app port of reader/lib/roots.js).
// Data source: CT-mao/cigen (MIT License) — data/roots_affixes.json (bundled as data/roots_affixes.json).
// The raw extraction contains OCR noise and inconsistent glosses, so at startup we keep only entries whose
// components spell the headword exactly, de-duplicate, and pair morphemes with the curated glosses in
// root-glossary.js. Everything is computed in memory once; requests are pure lookups.
import { loadAssetJson } from '../assets.js'
import { PREFIX_GLOSS, SUFFIX_GLOSS, ROOT_GLOSS } from './root-glossary.js'

const SOURCE = { name: 'cigen', repo: 'https://github.com/CT-mao/cigen', license: 'MIT' }

const httpError = (status, message) => Object.assign(new Error(message), { status })
const normLetters = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '')
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/* ---------- cleaning helpers ---------- */

function cleanMeaning(s) {
  const t = squash(s).replace(/\*+/g, '').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/[，,；;、]+$/, '')
  if (!t || !/[\u4e00-\u9fff]/.test(t)) return ''
  return t.slice(0, 60)
}

function cleanHint(s) {
  return squash(s).replace(/\*+/g, '').slice(0, 80)
}

// "dis+cover 盖→把盖揭开→发现" -> "盖→把盖揭开→发现" (the component chain is already shown as chips).
function noteOf(decomposition, comps) {
  const s = squash(decomposition)
  if (!s) return ''
  const chain = new RegExp('^\\s*' + comps.map((c) => escapeRe(c.morpheme)).join('\\s*[+＋]\\s*') + '\\s*', 'i')
  let rest = s.replace(chain, '')
  if (rest === s) {
    // Variants such as "re 反＋act→反动；反应": drop everything before the first Chinese character.
    const m = /[\u4e00-\u9fff]/.exec(s)
    rest = m ? s.slice(m.index) : ''
  }
  rest = rest.replace(/^[\s+＋→\-—:：]+/, '').replace(/[，,；;、]+$/, '').trim()
  return rest === s ? '' : rest.slice(0, 80)
}

/* ---------- morpheme metadata ---------- */

// A morpheme can be listed in several tables (an-/-an, ment-/-ment); position inside the word picks the sense.
function resolveMeta(morpheme, index, total) {
  const first = index === 0
  const last = index === total - 1
  const p = Object.hasOwn(PREFIX_GLOSS, morpheme)
  const s = Object.hasOwn(SUFFIX_GLOSS, morpheme)
  const r = Object.hasOwn(ROOT_GLOSS, morpheme)
  const pick = (role) => {
    if (role === 'prefix') return { role, gloss: PREFIX_GLOSS[morpheme], curated: true }
    if (role === 'suffix') return { role, gloss: SUFFIX_GLOSS[morpheme], curated: true }
    return { role: 'root', gloss: ROOT_GLOSS[morpheme], curated: true }
  }
  if (p && !s && !r) return pick('prefix')
  if (s && !p && !r) return pick('suffix')
  if (r && !p && !s) return pick('root')
  if (first && p) return pick('prefix')
  if (last && s) return pick('suffix')
  if (r) return pick('root')
  if (p) return pick('prefix')
  if (s) return pick('suffix')
  return { role: 'root', gloss: '', curated: false }
}

// Upstream hints and glosses are inconsistent; only reuse short, Chinese-leading tokens and reject
// known-bad glosses from the PDF extraction (handled by the curated table already).
function glossToken(text) {
  const t = String(text ?? '')
    .replace(/\[[^\]]*\]|〔[^〕]*〕|\([^)]*\)|（[^）]*）|[{}｛｝]/g, ' ')
    .replace(/[=＝]/g, ' ')
    .replace(/→.*$/, '')
    .trim()
  if (!t) return ''
  const first = t.split(/[\s,，;；、/]+/).filter(Boolean)[0] || ''
  if (!first || !/^[\u4e00-\u9fff]/.test(first)) return ''
  if (first.length > 6) return ''
  if (/^(表|无回声|难为情)/.test(first)) return ''
  return first
}

/* ---------- build the index ---------- */

function buildIndex(raw) {
  const rawEntries = Array.isArray(raw.entries) ? raw.entries : []
  const rawRoots = Array.isArray(raw.roots) ? raw.roots : []
  const upstreamGloss = new Map()
  for (const r of rawRoots) {
    const k = normLetters(r?.root)
    if (k && r?.gloss) upstreamGloss.set(k, squash(r.gloss))
  }
  const fallbackGloss = (morpheme, hints) => {
    const counts = new Map()
    for (const h of hints) {
      const tok = glossToken(h)
      if (tok) counts.set(tok, (counts.get(tok) || 0) + 1)
    }
    if (counts.size) {
      return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
    }
    const up = upstreamGloss.get(morpheme)
    if (up && !/[=＝]/.test(up)) return glossToken(up)
    return ''
  }

  const cleanEntries = []
  const seenWords = new Set()
  const stats = new Map() // "role:morpheme" -> stat

  for (const e of rawEntries) {
    const rawWord = String(e?.word ?? '').trim()
    if (!/^[a-z]+$/i.test(rawWord)) continue
    const word = rawWord.toLowerCase()
    if (word.length < 3 || word.length > 28 || seenWords.has(word)) continue
    const rawComps = Array.isArray(e?.components) ? e.components : []
    if (rawComps.length < 2 || rawComps.length > 4) continue
    const comps = rawComps.map((c) => ({ morpheme: normLetters(c?.morpheme), hint: cleanHint(c?.hint) }))
    if (comps.some((c) => !c.morpheme)) continue
    if (comps.map((c) => c.morpheme).join('') !== word) continue
    const meaning = cleanMeaning(e?.meaning)
    if (!meaning) continue
    const note = noteOf(e?.decomposition, comps)

    const resolved = comps.map((c, i) => {
      const meta = resolveMeta(c.morpheme, i, comps.length)
      const key = meta.role + ':' + c.morpheme
      let st = stats.get(key)
      if (!st) {
        st = { key, morpheme: c.morpheme, role: meta.role, gloss: meta.gloss, curated: meta.curated, words: [], hints: [] }
        stats.set(key, st)
      }
      st.words.push(word)
      if (c.hint) st.hints.push(c.hint)
      return { morpheme: c.morpheme, role: meta.role, key }
    })
    seenWords.add(word)
    cleanEntries.push({ word, meaning, note, components: resolved })
  }

  for (const st of stats.values()) {
    if (!st.gloss) st.gloss = fallbackGloss(st.morpheme, st.hints)
    st.count = st.words.length
  }

  // Public entry objects (no raw hints, components carry role + curated gloss).
  const entries = new Map()
  for (const e of cleanEntries) {
    entries.set(e.word, {
      word: e.word,
      meaning: e.meaning,
      note: e.note,
      components: e.components.map((c) => {
        const st = stats.get(c.key)
        return { morpheme: c.morpheme, role: c.role, key: c.key, gloss: st.gloss }
      }),
    })
  }

  const libraryList = [...stats.values()]
    .filter((st) => st.count >= 2 || st.curated)
    .sort((a, b) => b.count - a.count || a.morpheme.localeCompare(b.morpheme) || a.role.localeCompare(b.role))
    .map((st) => ({
      key: st.key,
      morpheme: st.morpheme,
      role: st.role,
      gloss: st.gloss,
      curated: st.curated,
      count: st.count,
      examples: st.words.slice(0, 12),
    }))

  const roleCounts = { prefix: 0, root: 0, suffix: 0 }
  for (const st of stats.values()) roleCounts[st.role] = (roleCounts[st.role] || 0) + 1

  const source = {
    ...SOURCE,
    rawEntries: rawEntries.length,
    rawRoots: rawRoots.length,
    entries: entries.size,
    morphemes: stats.size,
    libraryMorphemes: libraryList.length,
    roles: roleCounts,
    upstreamGeneratedAt: raw.meta?.generatedAt || '',
  }
  return { entries, stats, libraryList, source }
}

let state = null
let initPromise = null

export function initRoots() {
  if (!initPromise) {
    initPromise = (async () => {
      let raw = { entries: [], roots: [], meta: {} }
      try {
        raw = await loadAssetJson('data/roots_affixes.json')
      } catch (e) {
        console.warn('[roots] cigen data not loaded:', e?.message || e)
      }
      state = buildIndex(raw)
      return state
    })()
  }
  return initPromise
}

function needState() {
  if (!state) throw httpError(500, '词根数据尚未加载')
  return state
}

/* ---------- inflection-tolerant word resolution ---------- */

export function baseCandidates(token) {
  const t = normLetters(token)
  const out = []
  const add = (s) => {
    if (s && s.length >= 3 && s !== t && !out.includes(s)) out.push(s)
  }
  out.push(t)
  if (t.endsWith('ies') && t.length > 4) add(t.slice(0, -3) + 'y')
  if (t.endsWith('ied') && t.length > 4) add(t.slice(0, -3) + 'y')
  if (t.endsWith('es') && t.length > 3) add(t.slice(0, -2))
  if (t.endsWith('s') && t.length > 3) add(t.slice(0, -1))
  if (t.endsWith('ed') && t.length > 4) {
    add(t.slice(0, -2))
    add(t.slice(0, -1))
    if (/([b-df-hj-np-tv-z])\1ed$/.test(t)) add(t.slice(0, -3))
  }
  if (t.endsWith('ing') && t.length > 5) {
    add(t.slice(0, -3))
    add(t.slice(0, -3) + 'e')
    if (/([b-df-hj-np-tv-z])\1ing$/.test(t)) add(t.slice(0, -4))
  }
  if (t.endsWith('ly') && t.length > 4) add(t.slice(0, -2))
  if (t.endsWith('er') && t.length > 4) {
    add(t.slice(0, -2))
    add(t.slice(0, -1))
    if (/([b-df-hj-np-tv-z])\1er$/.test(t)) add(t.slice(0, -3))
  }
  if (t.endsWith('est') && t.length > 5) {
    add(t.slice(0, -3))
    add(t.slice(0, -2))
    if (/([b-df-hj-np-tv-z])\1est$/.test(t)) add(t.slice(0, -4))
  }
  return out
}

function resolveEntry(token) {
  const { entries } = needState()
  for (const cand of baseCandidates(token)) {
    const e = entries.get(cand)
    if (e) return e
  }
  return null
}

/* ---------- public API ---------- */

const TOKEN_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g
const cleanToken = (rawTok) => String(rawTok).toLowerCase().replace(/’/g, "'").replace(/'s$/, '').replace(/'+$/, '')

export function getRootLibrary() {
  const { source, libraryList, entries } = needState()
  return {
    source,
    morphemes: libraryList,
    words: Object.fromEntries(entries),
  }
}

export function lookupRoot(input) {
  const raw = String(input ?? '').trim()
  if (!raw) throw httpError(400, '缺少英文单词')
  const cleaned = normLetters(raw.replace(/['’]s$/i, ''))
  if (!cleaned || cleaned.length > 48) throw httpError(400, '只能查询英文单词')
  const entry = resolveEntry(cleaned)
  return {
    word: raw,
    base: entry?.word || null,
    entry: entry || null,
  }
}

export function classifyLines(input = {}) {
  const { source, stats: statMap } = needState()
  const title = typeof input.title === 'string' ? input.title.slice(0, 500) : ''
  if (input.lines !== undefined && !Array.isArray(input.lines)) throw httpError(400, 'lines 必须是字符串数组')
  const lines = (Array.isArray(input.lines) ? input.lines : [])
    .slice(0, 800)
    .map((x) => (typeof x === 'string' ? x.slice(0, 4000) : ''))
  if (!title.trim() && !lines.some((l) => l.trim())) throw httpError(400, '缺少要分类的英文文本')

  const tokens = new Set()
  const matched = new Map() // base word -> record
  let totalTokens = 0
  let occurrences = 0

  const scan = (text, lineIndex) => {
    const rawTokens = String(text || '').match(TOKEN_RE) || []
    for (const rawTok of rawTokens) {
      const tok = cleanToken(rawTok)
      if (!tok) continue
      totalTokens++
      tokens.add(tok)
      const entry = resolveEntry(tok)
      if (!entry) continue
      occurrences++
      let rec = matched.get(entry.word)
      if (!rec) {
        rec = {
          word: entry.word,
          meaning: entry.meaning,
          note: entry.note,
          components: entry.components,
          forms: [],
          lines: new Set(),
          count: 0,
          titleHit: false,
        }
        matched.set(entry.word, rec)
      }
      rec.count++
      if (tok !== entry.word && !rec.forms.includes(tok)) rec.forms.push(tok)
      if (lineIndex < 0) rec.titleHit = true
      else rec.lines.add(lineIndex)
    }
  }

  if (title) scan(title, -1)
  lines.forEach((line, i) => scan(line, i))

  const words = {}
  const groupMap = new Map() // "role:morpheme" -> { key, morpheme, role, gloss, curated, count, libraryCount, words: [] }
  for (const rec of matched.values()) {
    const linesHit = [...rec.lines].sort((a, b) => a - b)
    words[rec.word] = {
      word: rec.word,
      meaning: rec.meaning,
      note: rec.note,
      components: rec.components,
      forms: rec.forms,
      count: rec.count,
      lines: linesHit,
      titleHit: rec.titleHit,
    }
    for (const c of rec.components) {
      let g = groupMap.get(c.key)
      if (!g) {
        const st = statMap.get(c.key)
        g = {
          key: c.key,
          morpheme: c.morpheme,
          role: c.role,
          gloss: st.gloss,
          curated: st.curated,
          count: 0,
          libraryCount: st.count,
          words: [],
        }
        groupMap.set(c.key, g)
      }
      g.words.push({ word: rec.word, count: rec.count })
    }
  }

  const roleOrder = { prefix: 0, root: 1, suffix: 2 }
  const groups = [...groupMap.values()]
    .map((g) => {
      g.words.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
      return { ...g, count: g.words.length, words: g.words.map((w) => w.word) }
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.libraryCount - a.libraryCount ||
        (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9) ||
        a.morpheme.localeCompare(b.morpheme),
    )

  return {
    source,
    stats: {
      lines: lines.filter((l) => l.trim()).length,
      tokens: totalTokens,
      unique: tokens.size,
      matched: Object.keys(words).length,
      occurrences,
      groups: groups.length,
    },
    words,
    groups,
  }
}
