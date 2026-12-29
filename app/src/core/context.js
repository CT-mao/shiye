// Shared context for the core modules: the storage adapter is injected once by the app (SQLite) or by tests (memory).
let storage = null

export function setStorage(s) {
  storage = s
}

export function getStorage() {
  if (!storage) throw Object.assign(new Error('storage 尚未初始化'), { status: 500 })
  return storage
}
