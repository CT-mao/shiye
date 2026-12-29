// SQLite storage for the 拾页 app (@capacitor-community/sqlite). Replaces reader/data/*.json + localStorage.
// One database file ("shiye"), tables:
//   settings(key, value)            model provider settings
//   words(key, data, updated_at)    word lookup / example cache (JSON per word, same shape as words.json)
//   vocab + vocab_examples          vocabulary book (one row per word + its examples, ordered)
//   favorites(id, word, en, zh, added_at)   favourite example sentences only
//   articles(key, url, title, data, updated_at)   translated article cache
//   history(url, title, site, lang, lines, ts)     reading history (newest first, max 100)
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite'

const DB_NAME = 'shiye'
const q = (s) => "'" + String(s ?? '').replace(/'/g, "''") + "'"

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS words (key TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS vocab (
  word TEXT PRIMARY KEY NOT NULL, meaning TEXT, phonetic TEXT,
  context_sentence TEXT, context_title TEXT, context_url TEXT,
  added_at INTEGER, updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS vocab_examples (vocab_word TEXT NOT NULL, ord INTEGER NOT NULL, en TEXT NOT NULL, zh TEXT NOT NULL, PRIMARY KEY (vocab_word, ord));
CREATE TABLE IF NOT EXISTS favorites (id TEXT PRIMARY KEY NOT NULL, word TEXT NOT NULL, en TEXT NOT NULL, zh TEXT, added_at INTEGER);
CREATE TABLE IF NOT EXISTS articles (key TEXT PRIMARY KEY NOT NULL, url TEXT, title TEXT, data TEXT NOT NULL, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS history (url TEXT PRIMARY KEY NOT NULL, title TEXT, site TEXT, lang TEXT, lines INTEGER, ts INTEGER);
CREATE INDEX IF NOT EXISTS favorites_added ON favorites(added_at);
CREATE INDEX IF NOT EXISTS vocab_added ON vocab(added_at);
CREATE INDEX IF NOT EXISTS history_ts ON history(ts);
`

export class SqliteStorage {
  constructor() {
    this.sqlite = new SQLiteConnection(CapacitorSQLite)
    this.db = null
  }

  async init() {
    if (this.db) return this
    // A WebView reload (navigation, renderer restart) keeps the native plugin's connection alive while this JS
    // context's handle is gone. Ask the native side first: if the connection is still there, close the orphan and
    // open a fresh handle. (Calling createConnection straight away would fail with "already exists", the bridge
    // logs that failure as a console error, and boot() would fall back to memory storage and lose this session's
    // writes.) On a normal cold start nothing is open and checkConnectionsConsistency answers false.
    let orphan = false
    try {
      orphan = (await CapacitorSQLite.checkConnectionsConsistency({ dbNames: ['RW_' + DB_NAME], openModes: ['RW'] }))?.result === true
    } catch {}
    if (orphan) await this.sqlite.closeConnection(DB_NAME, false)
    this.db = await this.sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false)
    const open = await this.db.isDBOpen()
    if (!open?.result) await this.db.open()
    await this.db.execute(SCHEMA)
    return this
  }

  async getSetting(key) {
    const r = await this.db.query('SELECT value FROM settings WHERE key = ?', [key])
    return r.values?.[0]?.value ?? null
  }

  async setSetting(key, value) {
    await this.db.run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, String(value)])
  }

  async loadWords() {
    const r = await this.db.query('SELECT key, data FROM words')
    const out = {}
    for (const row of r.values || []) {
      try {
        out[row.key] = JSON.parse(row.data)
      } catch {}
    }
    return out
  }

  async saveWord(key, entry) {
    await this.db.run('INSERT INTO words(key, data, updated_at) VALUES(?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at', [
      key,
      JSON.stringify(entry),
      Date.now(),
    ])
  }

  async deleteWord(key) {
    await this.db.run('DELETE FROM words WHERE key = ?', [key])
  }

  async loadVocab() {
    const words = (await this.db.query('SELECT * FROM vocab ORDER BY added_at DESC')).values || []
    const examples = (await this.db.query('SELECT vocab_word, en, zh FROM vocab_examples ORDER BY vocab_word, ord')).values || []
    const byWord = new Map()
    for (const ex of examples) {
      if (!byWord.has(ex.vocab_word)) byWord.set(ex.vocab_word, [])
      byWord.get(ex.vocab_word).push({ en: ex.en, zh: ex.zh })
    }
    return words.map((w) => ({
      word: w.word,
      meaning: w.meaning || '',
      phonetic: w.phonetic || '',
      examples: byWord.get(w.word) || [],
      context: { sentence: w.context_sentence || '', title: w.context_title || '', url: w.context_url || '' },
      addedAt: Number(w.added_at) || 0,
      updatedAt: Number(w.updated_at) || 0,
    }))
  }

  // Full rewrite inside one transaction: the vocabulary book is small and this keeps the callers simple.
  async saveVocab(entries) {
    const stmts = ['DELETE FROM vocab_examples;', 'DELETE FROM vocab;']
    for (const e of entries) {
      stmts.push(
        `INSERT INTO vocab(word, meaning, phonetic, context_sentence, context_title, context_url, added_at, updated_at) VALUES (${q(e.word)}, ${q(e.meaning)}, ${q(e.phonetic)}, ${q(e.context?.sentence)}, ${q(e.context?.title)}, ${q(e.context?.url)}, ${Number(e.addedAt) || 0}, ${Number(e.updatedAt) || 0});`,
      )
      ;(e.examples || []).forEach((ex, i) => {
        stmts.push(`INSERT INTO vocab_examples(vocab_word, ord, en, zh) VALUES (${q(e.word)}, ${i}, ${q(ex.en)}, ${q(ex.zh)});`)
      })
    }
    await this.db.execute(stmts.join('\n'), true)
  }

  async loadFavorites() {
    const rows = (await this.db.query('SELECT id, word, en, zh, added_at FROM favorites ORDER BY added_at DESC')).values || []
    return rows.map((f) => ({ id: f.id, word: f.word, en: f.en, zh: f.zh || '', addedAt: Number(f.added_at) || 0 }))
  }

  async saveFavorites(items) {
    const stmts = ['DELETE FROM favorites;']
    for (const f of items) {
      stmts.push(`INSERT INTO favorites(id, word, en, zh, added_at) VALUES (${q(f.id)}, ${q(f.word)}, ${q(f.en)}, ${q(f.zh)}, ${Number(f.addedAt) || 0});`)
    }
    await this.db.execute(stmts.join('\n'), true)
  }

  async articleGet(key) {
    const r = await this.db.query('SELECT data FROM articles WHERE key = ?', [key])
    const raw = r.values?.[0]?.data
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  async articlePut(key, data) {
    await this.db.run('INSERT INTO articles(key, url, title, data, updated_at) VALUES(?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET url = excluded.url, title = excluded.title, data = excluded.data, updated_at = excluded.updated_at', [
      key,
      data.url || '',
      data.title || '',
      JSON.stringify(data),
      Date.now(),
    ])
  }

  async historyList() {
    const r = await this.db.query('SELECT url, title, site, lang, lines, ts FROM history ORDER BY ts DESC LIMIT 100')
    return (r.values || []).map((h) => ({
      url: h.url,
      title: h.title || '',
      site: h.site || '',
      lang: h.lang === 'en' ? 'en' : 'zh',
      lines: Number(h.lines) || 0,
      ts: Number(h.ts) || 0,
    }))
  }

  async historyAdd(entry) {
    await this.db.run(
      'INSERT INTO history(url, title, site, lang, lines, ts) VALUES(?, ?, ?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET title = excluded.title, site = excluded.site, lang = excluded.lang, lines = excluded.lines, ts = excluded.ts',
      [entry.url, entry.title || '', entry.site || '', entry.lang === 'en' ? 'en' : 'zh', Number(entry.lines) || 0, Number(entry.ts) || Date.now()],
    )
    await this.db.run('DELETE FROM history WHERE url NOT IN (SELECT url FROM history ORDER BY ts DESC LIMIT 100)')
  }

  async historyRemove(url) {
    const r = await this.db.query('SELECT url FROM history WHERE url = ?', [url])
    const existed = (r.values || []).length > 0
    if (existed) await this.db.run('DELETE FROM history WHERE url = ?', [url])
    return { existed }
  }

  async historyClear() {
    await this.db.run('DELETE FROM history')
  }
}
