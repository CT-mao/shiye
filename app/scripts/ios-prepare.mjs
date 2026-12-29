// Prepare the generated iOS project (run on macOS, after `npx cap add ios --packagemanager SPM && npx cap sync ios`):
//   1. Info.plist: allow HTTP article fetching / local Ollama (NSAppTransportSecurity) and describe local-network use
//   2. AppIcon: the 1024 px icon from the page's brand mark (scripts/make-icons.mjs)
//   node scripts/ios-prepare.mjs
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const PLIST = join(APP, 'ios', 'App', 'App', 'Info.plist')
if (!existsSync(PLIST)) {
  console.error('ios/App/App/Info.plist not found — run `npx cap add ios --packagemanager SPM` first (macOS)')
  process.exit(1)
}

let xml = readFileSync(PLIST, 'utf8')
const changes = []
if (!xml.includes('<key>NSAppTransportSecurity</key>')) {
  xml = xml.replace(
    '</dict>\n</plist>',
    `\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsArbitraryLoads</key>\n\t\t<true/>\n\t</dict>\n</dict>\n</plist>`,
  )
  changes.push('NSAppTransportSecurity (NSAllowsArbitraryLoads = true)')
}
if (!xml.includes('<key>NSLocalNetworkUsageDescription</key>')) {
  xml = xml.replace(
    '</dict>\n</plist>',
    `\t<key>NSLocalNetworkUsageDescription</key>\n\t<string>用于连接同一 Wi-Fi 下的 Ollama 翻译服务</string>\n</dict>\n</plist>`,
  )
  changes.push('NSLocalNetworkUsageDescription')
}
if (!/<\/dict>\s*<\/plist>\s*$/.test(xml)) {
  console.error('Info.plist does not end with </dict></plist> — nothing changed')
  process.exit(1)
}
writeFileSync(PLIST, xml)
console.log(changes.length ? `Info.plist: added ${changes.join(', ')}` : 'Info.plist: already prepared')

const icons = spawnSync(process.execPath, [join(APP, 'scripts', 'make-icons.mjs')], { stdio: 'inherit' })
process.exit(icons.status ?? 1)
