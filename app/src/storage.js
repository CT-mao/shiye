// Storage contract + an in-memory implementation (used by the Node tests and as the fallback on web).
// The native app uses SQLite (storage-sqlite.js); every method is async.
//
//   getSetting(key) / setSetting(key, value)        settings table (value is a JSON string)
//   loadWords() / saveWord(key, entry)               word cache (lookup + example cache)
//   loadVocab() / saveVocab(entries)                 vocabulary book (with examples + context)
//   loadFavorites() / saveFavorites(items)           favourite example sentences (never the article sentence)
//   articleGet(key) / articlePut(key, data)          translated article cache
//   historyList() / historyAdd(entry) / historyRemove(url) / historyClear()   reading history (newest first, max 100)
export class MemoryStorage {
  constructor() {
    this.settings = new Map()
    this.words = new Map()
    this.vocab = []
    this.favorites = []
    this.articles = new Map()
    this.history = []
  }
  async init() {}
  async getSetting(key) {
    return this.settings.has(key) ? this.settings.get(key) : null
  }
  async setSetting(key, value) {
    this.settings.set(key, String(value))
  }
  async loadWords() {
    return Object.fromEntries(this.words)
  }
  async saveWord(key, entry) {
    this.words.set(key, JSON.parse(JSON.stringify(entry)))
  }
  async deleteWord(key) {
    this.words.delete(key)
  }
  async loadVocab() {
    return JSON.parse(JSON.stringify(this.vocab))
  }
  async saveVocab(entries) {
    this.vocab = JSON.parse(JSON.stringify(entries))
  }
  async loadFavorites() {
    return JSON.parse(JSON.stringify(this.favorites))
  }
  async saveFavorites(items) {
    this.favorites = JSON.parse(JSON.stringify(items))
  }
  async articleGet(key) {
    const v = this.articles.get(key)
    return v ? JSON.parse(v) : null
  }
  async articlePut(key, data) {
    this.articles.set(key, JSON.stringify(data))
  }
  async historyList() {
    return this.history
      .slice()
      .sort((a, b) => (b.ts || 0) - (a.ts || 0))
      .slice(0, 100)
      .map((x) => ({ ...x }))
  }
  async historyAdd(entry) {
    const item = { ...entry }
    this.history = [item, ...this.history.filter((x) => x.url !== item.url)].slice(0, 100)
  }
  async historyRemove(url) {
    const n = this.history.length
    this.history = this.history.filter((x) => x.url !== url)
    return { existed: this.history.length !== n }
  }
  async historyClear() {
    this.history = []
  }
}
