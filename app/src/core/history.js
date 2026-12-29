// Reading history for the app: the articles opened with /api/read, newest first.
// Stored by the storage adapter (SQLite table "history" on device, memory in tests), separate from the
// translated-article cache: clearing the history never removes cached translations.
import { getStorage } from './context.js'

const MAX_ITEMS = 100

export async function addHistory(entry) {
  if (!entry || typeof entry.url !== 'string' || !entry.url) return
  try {
    await getStorage().historyAdd({
      url: entry.url,
      title: typeof entry.title === 'string' ? entry.title : '',
      site: typeof entry.site === 'string' ? entry.site : '',
      lang: entry.lang === 'en' ? 'en' : 'zh',
      lines: Number(entry.lines) || 0,
      ts: Date.now(),
    })
  } catch (e) {
    console.warn('[history] save failed:', e?.message || e)
  }
}

export async function listHistory() {
  const items = await getStorage().historyList()
  return Array.isArray(items) ? items.slice(0, MAX_ITEMS) : []
}

export async function removeHistory(url) {
  const u = String(url ?? '').trim()
  if (!u) throw Object.assign(new Error('缺少 url'), { status: 400 })
  const r = await getStorage().historyRemove(u)
  const count = (await listHistory()).length
  return { ok: true, existed: Boolean(r?.existed), count }
}

export async function clearHistory() {
  await getStorage().historyClear()
  return { ok: true, count: 0 }
}
