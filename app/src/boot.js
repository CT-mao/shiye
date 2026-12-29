// App boot: storage adapter (SQLite on device, memory on the web / Node tests) + bundled read-only data.
// Everything the local API needs is loaded once before the reader front end starts.
import { Capacitor } from '@capacitor/core'
import { configureAssets } from './assets.js'
import { setStorage } from './core/context.js'
import { MemoryStorage } from './storage.js'
import { loadSettings } from './core/settings.js'
import { initDict } from './core/dict.js'
import { initRoots } from './core/roots.js'
import { initTts } from './core/tts.js'

let bootPromise = null

// opts (tests only): { storage, baseUrl, load } — inject the storage adapter and asset loader instead of the defaults.
export function boot(opts = {}) {
  if (!bootPromise) {
    bootPromise = (async () => {
      if (opts.storage) {
        configureAssets({ baseUrl: opts.baseUrl, load: opts.load })
        setStorage(opts.storage)
        await opts.storage.init?.()
      } else {
        configureAssets({ baseUrl: typeof document !== 'undefined' ? document.baseURI : import.meta.url })
        let storage
        if (Capacitor.isNativePlatform()) {
          try {
            const { SqliteStorage } = await import('./storage-sqlite.js')
            const sqlite = new SqliteStorage()
            await sqlite.init()
            storage = sqlite
          } catch (e) {
            console.error('[boot] SQLite 初始化失败，改用内存存储：', e)
          }
        }
        if (!storage) {
          // Plain browser (dev preview) or SQLite failure: nothing is persisted between launches.
          storage = new MemoryStorage()
          await storage.init()
        }
        setStorage(storage)
      }
      await Promise.all([loadSettings(), initDict(), initRoots(), initTts()])
    })()
  }
  return bootPromise
}
