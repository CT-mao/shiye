// 拾页 Shiyé app entry (Capacitor WebView):
//   1. bridge.js patches window.fetch so /api/* is served by the in-app local API (no server, no network hop)
//   2. boot() opens storage (SQLite on device) and loads the bundled dictionary, roots and TTS voices
//   3. the shared reader front end (reader/public/app.js) starts unchanged
import './bridge.js'
import { boot } from './boot.js'
import { platform } from './platform.js'

// style.css keys the iOS safe-area paddings off .plt-ios (the iOS WebView is full-screen; Android is inset natively).
document.documentElement.classList.add(`plt-${platform}`)

await boot()
await import('../../reader/public/app.js')
