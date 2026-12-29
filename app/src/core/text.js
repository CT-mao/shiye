// Text helpers: split extracted article body into short lines (one sentence group per line) for
// line-by-line bilingual display and per-line TTS.

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/
const TERMINATORS = new Set(['。', '！', '？', '；', '!', '?', ';', '…'])
const CLOSERS = new Set(['”', '’', '」', '』', '）', ')', ']', '】', '》', '"', "'", '。', '！', '？', '…'])

export function isCjk(ch) {
  return CJK.test(ch || '')
}

// Split a paragraph into sentences, keeping terminators and closing quotes attached.
export function splitSentences(text) {
  const out = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    let end = -1
    if (TERMINATORS.has(ch)) {
      end = i + 1
      while (end < text.length && CLOSERS.has(text[end])) end++
    } else if (ch === '.') {
      const next = text[i + 1]
      const prev = text[i - 1] || ''
      // sentence end only when followed by whitespace/end, and not a decimal like 3.14
      if ((next === undefined || /\s/.test(next)) && !(/\d/.test(prev) && /\d/.test(next || ''))) {
        end = i + 1
        while (end < text.length && /["')\]]/.test(text[end])) end++
      }
    }
    if (end > start) {
      const piece = text.slice(start, end).trim()
      if (piece) out.push(piece)
      start = end
      i = end - 1
    }
  }
  const rest = text.slice(start).trim()
  if (rest) out.push(rest)
  return out
}

// Break an over-long sentence at commas / spaces into pieces of at most maxLen characters.
function hardSplit(sentence, maxLen) {
  const pieces = []
  const clauses = sentence.split(/(?<=[，,、：:])/).map((s) => s.trim()).filter(Boolean)
  let cur = ''
  const flush = () => {
    if (cur) pieces.push(cur)
    cur = ''
  }
  for (const clause of clauses) {
    if (clause.length > maxLen * 1.25) {
      flush()
      let rest = clause
      while (rest.length > maxLen) {
        let cut = rest.lastIndexOf(' ', maxLen)
        if (cut < maxLen * 0.5) cut = maxLen
        pieces.push(rest.slice(0, cut).trim())
        rest = rest.slice(cut).trim()
      }
      if (rest) cur = rest
      continue
    }
    const joiner = cur && isCjk(cur.slice(-1)) && isCjk(clause[0]) ? '' : ' '
    if (cur && cur.length + joiner.length + clause.length > maxLen) flush()
    cur = cur ? cur + joiner + clause : clause
  }
  flush()
  return pieces
}

// bodyText -> array of lines. Paragraphs shorter than maxLen stay as one line; long paragraphs are
// split at sentence boundaries and regrouped into lines of at most maxLen characters.
const JUNK_LINE =
  /^(?:\d+\s*[/／]\s*\d+|\d+\s*[、.．)）]?|[一二三四五六七八九十百]+\s*[、.．)）]|[-—–_*=~·•]{2,}|阅读原文|收藏|评论|分享|点赞|上一篇|下一篇|返回顶部|关注我们[:：]?)$/i

export function splitLines(bodyText, { maxLen = 150, maxLines = 400 } = {}) {
  const blocks = String(bodyText || '')
    .replace(/\r/g, '')
    .split(/\n+/)
    .map((s) => s.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((s) => s && !JUNK_LINE.test(s))

  const lines = []
  for (const block of blocks) {
    if (block.length <= maxLen) {
      lines.push(block)
    } else {
      const sentences = splitSentences(block)
      let cur = ''
      for (const s of sentences) {
        if (s.length > maxLen * 1.5) {
          if (cur) { lines.push(cur); cur = '' }
          lines.push(...hardSplit(s, maxLen))
          continue
        }
        const joiner = cur && isCjk(cur.slice(-1)) && isCjk(s[0]) ? '' : ' '
        if (cur && cur.length + joiner.length + s.length > maxLen) {
          lines.push(cur)
          cur = s
        } else {
          cur = cur ? cur + joiner + s : s
        }
      }
      if (cur) lines.push(cur)
    }
    if (lines.length >= maxLines) break
  }
  const truncated = lines.length > maxLines
  return { lines: lines.slice(0, maxLines), truncated }
}

// Rough language guess: 'zh' when CJK characters carry a meaningful share of the text, else 'en'.
export function detectLang(text) {
  const s = String(text || '')
  const cjk = (s.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length
  const latin = (s.match(/[A-Za-z]/g) || []).length
  return cjk >= 8 && cjk * 4 >= latin ? 'zh' : 'en'
}
