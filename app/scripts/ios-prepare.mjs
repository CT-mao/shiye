// Prepare the generated iOS project (run on macOS, after `npx cap add ios --packagemanager SPM && npx cap sync ios`):
//   1. Info.plist: allow HTTP article fetching / local Ollama (NSAppTransportSecurity) and describe local-network use
//   2. AppIcon: the 1024 px icon from the page's brand mark (scripts/make-icons.mjs)
//   3. Xcode project (see below) — the project.pbxproj in git already has it; this keeps a regenerated project working too
//   node scripts/ios-prepare.mjs [--no-icons]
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

// The app's index.html (synced from dist/): viewport-fit=cover so the page can extend under the status bar and home
// indicator and env(safe-area-inset-*) has real values. style.css applies them only on iOS (.plt-ios, set by src/main.js);
// the shared reader/public/index.html stays as is, so Android (inset natively by Capacitor) is unchanged.
const PUB = join(APP, 'ios', 'App', 'App', 'public', 'index.html')
if (existsSync(PUB)) {
  const html = readFileSync(PUB, 'utf8')
  if (html.includes('viewport-fit=cover')) {
    console.log('public/index.html: viewport-fit=cover already set')
  } else if (html.includes('name="viewport" content="width=device-width, initial-scale=1"')) {
    writeFileSync(PUB, html.replace('content="width=device-width, initial-scale=1"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"'))
    console.log('public/index.html: viewport-fit=cover added')
  } else {
    console.log('public/index.html: viewport meta not found — viewport-fit=cover not added (iOS would have no safe-area insets)')
  }
}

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

// NeuTtsPlugin.swift (App/App/) — the Swift Capacitor plugin "NeuTts" for NeuTTS Mini 1. It compiles to nothing unless
// the NeuTTS framework is linked (#if canImport(NeuTTS)); add it to the App target's Sources if it is not there.
if (existsSync(join(APP, 'ios', 'App', 'App', 'NeuTtsPlugin.swift')) && !pbx.includes('5E7A0B010000000000000001')) {
  const src = '5E7A0B010000000000000001 /* NeuTtsPlugin.swift */'
  const built = '5E7A0B010000000000000002 /* NeuTtsPlugin.swift in Sources */'
  pbx = pbx.replace(
    '/* End PBXBuildFile section */',
    `\t\t${built} = {isa = PBXBuildFile; fileRef = ${src}; };\n/* End PBXBuildFile section */`,
  )
  pbx = pbx.replace(
    '/* End PBXFileReference section */',
    `\t\t${src} = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = NeuTtsPlugin.swift; sourceTree = "<group>"; };\n/* End PBXFileReference section */`,
  )
  pbx = pbx.replace(
    /\t\t\t\t9575E846302683BC004C1ED7 \/\* CapacitorView\.swift \*\/,\n/,
    (m) => `${m}\t\t\t\t${src},\n`,
  )
  pbx = pbx.replace(
    /\t\t\t\t9575E847302683C1004C1ED7 \/\* CapacitorView\.swift in Sources \*\/,\n/,
    (m) => `${m}\t\t\t\t${built},\n`,
  )
  writeFileSync(PBX, pbx)
  console.log('project.pbxproj: added NeuTtsPlugin.swift to the App target Sources')
}

// NeuTTS Mini 1 (iOS): CI puts the prebuilt framework at ios/App/NeuTTS/NeuTTS.framework (the "ios-assets" release of
// CT-mao/shiye-neutts-android) and the model files at App/App/neutts (copied into App.app by the packaging step, like
// the framework itself: the project only has to link it). Without the framework the plugin is not compiled and the app
// keeps its ten built-in voices. The framework is linked from the search path below and copied into App.app/Frameworks
// by CI; the rpath @executable_path/Frameworks is already set on the target.
const FRAMEWORK = join(APP, 'ios', 'App', 'NeuTTS', 'NeuTTS.framework', 'NeuTTS')
if (existsSync(FRAMEWORK)) {
  if (!pbx.includes('"-framework",\n\t\t\t\t\t"NeuTTS",')) {
    pbx = pbx.replace(/(\t\t\t\t\t"-weak_framework",\n\t\t\t\t\t"SwiftUICore",\n)/g, '$1\t\t\t\t\t"-framework",\n\t\t\t\t\t"NeuTTS",\n')
  }
  if (!pbx.includes('FRAMEWORK_SEARCH_PATHS')) {
    // right before PRODUCT_BUNDLE_IDENTIFIER in every App target configuration (Debug and Release)
    pbx = pbx.replace(
      /\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com\.shiye\.reader;\n/g,
      (m) => '\t\t\t\tFRAMEWORK_SEARCH_PATHS = (\n\t\t\t\t\t"$(inherited)",\n\t\t\t\t\t"$(SRCROOT)/NeuTTS",\n\t\t\t\t);\n' + m,
    )
  }
  writeFileSync(PBX, pbx)
  console.log('project.pbxproj: linked NeuTTS.framework (-framework NeuTTS, FRAMEWORK_SEARCH_PATHS $(SRCROOT)/NeuTTS)')
} else {
  console.log('project.pbxproj: NeuTTS.framework not present (ios/App/NeuTTS) — building without the NeuTTS voices')
}

if (process.argv.includes('--no-icons')) {
  console.log('AppIcon: skipped (--no-icons)')
  process.exit(0)
}
const icons = spawnSync(process.execPath, [join(APP, 'scripts', 'make-icons.mjs')], { stdio: 'inherit' })
process.exit(icons.status ?? 1)
