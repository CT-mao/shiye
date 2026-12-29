// Prepare the generated iOS project (run on macOS, after `npx cap add ios --packagemanager SPM && npx cap sync ios`):
//   1. Info.plist: allow HTTP article fetching / local Ollama (NSAppTransportSecurity) and describe local-network use
//   2. AppIcon: the 1024 px icon from the page's brand mark (scripts/make-icons.mjs)
//   3. Xcode project: weakly link SwiftUICore (see below) — the project.pbxproj in git already has it; this keeps a
//      regenerated project (cap add ios) working too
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

// Xcode 16 (iOS 18 SDK) hard-links SwiftUICore into SwiftUI apps. SwiftUICore only exists on iOS 18+, so the app
// dies in dyld at launch on iOS 16 / 17 ("Library not loaded: /System/Library/Frameworks/SwiftUICore.framework/
// SwiftUICore"; known Apple bug, ionic-team/capacitor#7667). Weak-linking it lets dyld fall back to SwiftUI.framework,
// which exports the same symbols on older systems. The App target's OTHER_LDFLAGS gets "-weak_framework SwiftUICore".
const PBX = join(APP, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj')
if (!existsSync(PBX)) {
  console.error('ios/App/App.xcodeproj/project.pbxproj not found')
  process.exit(1)
}
let pbx = readFileSync(PBX, 'utf8')
const flag = '\t\t\t\tOTHER_LDFLAGS = (\n\t\t\t\t\t"$(inherited)",\n\t\t\t\t\t"-weak_framework",\n\t\t\t\t\t"SwiftUICore",\n\t\t\t\t);\n'
const target = /(PRODUCT_BUNDLE_IDENTIFIER = com\.shiye\.reader;\n)/g
const blocks = pbx.match(target) || []
if (!/-weak_framework/.test(pbx)) {
  if (!blocks.length) {
    console.error('project.pbxproj: App target build settings not found — SwiftUICore not weak-linked')
    process.exit(1)
  }
  // insert right before PRODUCT_BUNDLE_IDENTIFIER in every App target configuration (Debug and Release)
  pbx = pbx.replace(target, (m) => flag + m)
  writeFileSync(PBX, pbx)
  console.log('project.pbxproj: weak-linked SwiftUICore (-weak_framework SwiftUICore) in the App target')
} else {
  console.log('project.pbxproj: SwiftUICore already weak-linked')
}

const icons = spawnSync(process.execPath, [join(APP, 'scripts', 'make-icons.mjs')], { stdio: 'inherit' })
process.exit(icons.status ?? 1)
