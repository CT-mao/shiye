// Reading history for 拾页 (desktop server): the articles opened with /api/read, newest first.
// JSON file in reader/data/history.json (or SHIYE_DATA_DIR). Kept separate from the translation cache:
// clearing the history never removes cached translations, and a cache miss simply re-reads the article.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DATA_DIR = process.env.SHIYE_DATA_DIR
  ? resolve(process.env.SHIYE_DATA_DIR)
  : fileURLToPath(new URL('../data/', import.meta.url))
const HISTORY_FILE = join(DATA_DIR, 'history.json')
const MAX_ITEMS = 100

let items = null
let writeChain = Promise.resolve()

const clean = (x) =>
  x && typeof x.url === 'string' && x.url
    ? {
        url: x.url,
        title: typeof x.title === 'string' ? x.title : '',
        site: typeof x.site === 'string' ? x.site : '',
        lang: x.lang === 'en' ? 'en' : 'zh',
        lines: Number(x.lines) || 0,
        ts: Number(x.ts) || 0,
      }
    : null

async function load() {
  if (items) return items
  try {
    const j = JSON.parse(await readFile(HISTORY_FILE, 'utf8'))
    items = Array.isArray(j?.items) ? j.items.map(clean).filter(Boolean) : []
  } catch {
    items = []
  }
  return items
}

function persist() {
  writeChain = writeChain
    .then(async () => {
      await mkdir(DATA_DIR, { recursive: true })
      const tmp = HISTORY_FILE + '.tmp'
      await writeFile(tmp, JSON.stringify({ items }, null, 1), 'utf8')
      await rename(tmp, HISTORY_FILE)
    })
    .catch((e) => console.warn('[history] save failed:', e.message))
  return writeChain
}

// Record one read: the URL moves to the front (no duplicates) and the list is capped at MAX_ITEMS.
export async function addHistory(entry) {
  const item = clean({ ...entry, ts: Date.now() })
  if (!item) return
  const list = await load()
  items = [item, ...list.filter((x) => x.url !== item.url)].slice(0, MAX_ITEMS)
  await persist()
}

export async function listHistory() {
  return (await load()).map((x) => ({ ...x }))
}

export async function removeHistory(url) {
  const u = String(url ?? '').trim()
  if (!u) throw Object.assign(new Error('缺少 url'), { status: 400 })
  const list = await load()
  const next = list.filter((x) => x.url !== u)
  const existed = next.length !== list.length
  if (existed) {
    items = next
    await persist()
  }
  return { ok: true, existed, count: items.length }
}

export async function clearHistory() {
  await load()
  items = []
  await persist()
  return { ok: true, count: 0 }
}
