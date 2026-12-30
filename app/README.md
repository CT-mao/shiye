# 拾页 Shiyé · 手机 App（Android / iOS）

把网页版「拾页」（`../reader`）装进手机：输入链接 → 抓取正文 → 翻成英文（**每次只翻 10 行，滚动到已翻部分末尾时自动续翻下一批**，可随时停止并从断点继续）→ 逐行中英对照 → 朗读英文 → 查词 / 例句 / 生词本 / 收藏 → 词根词缀分类学习。**仅自用**，不追求上架、签名与公证。左上角书页图标 / 「拾页 Shiyé」打开阅读历史；设置里分「模型设置」「学习难度」两个标签页。顶栏「订阅」打开 RSS / Atom 订阅（与桌面版同一套前端和逻辑，数据存 SQLite `settings` 表的 `subscriptions` 键）；订阅与生词本之间的书本图标打开**电子书**书架（IndexedDB `shiye-books`，内置 foliate-js 引擎，EPUB / MOBI / AZW3 / FB2 / CBZ，书页里点词可查离线词典、加生词本，进度自动记住）；读 docsify 文档站时标题栏多一个「目录」按钮，按站点 `_sidebar.md` 列出章节。

规划、架构、数据模型与里程碑见 [PLAN.md](PLAN.md)。

```
app/
├─ src/                  App 运行时（桥接 + 进程内本地 API + 核心逻辑）
│  ├─ main.js            entry → bridge.js → boot() → reader/public/app.js（原样复用）
│  ├─ bridge.js          window.fetch('/api/*') → local-api.js
│  ├─ local-api.js       与 reader/server.mjs 同路由、同错误码、同 NDJSON 事件
│  ├─ boot.js            打开 SQLite（真机）/ 内存（网页、测试），加载词典、词根、音色
│  ├─ platform.js        CapacitorHttp（原生）或 fetch（网页）
│  ├─ storage.js         MemoryStorage（测试用）
│  ├─ storage-sqlite.js  SqliteStorage（@capacitor-community/sqlite）
│  ├─ assets.js          打包资源定位 / 加载
│  ├─ core/              从 reader/lib 移植的浏览器版：settings translate words text extract dict roots read config tts subscriptions（extract.js 的抽取辅助直接导入 ../../../reader/lib/extract-core.js，subscriptions.js 的订阅逻辑直接导入 ../../../reader/lib/feed-core.js）
│  └─ tts/               worker.js（静态 module worker，不打包）+ espeak.mjs（离线 eSpeak）
├─ vendor/               phonemizer-1.2.1.js（离线 eSpeak NG，见 vendor/README.md）
├─ scripts/
│  ├─ build.mjs          产出 dist/（esbuild 打包、页面、数据、TTS、NOTICE）
│  ├─ android-build.mjs  gradlew 封装（自动补 JAVA_HOME / ANDROID_HOME、加镜像 init 脚本）
│  ├─ make-icons.mjs     用页面里的品牌图标（index.html 的 .brand-mark）生成 Android 启动图标 / iOS AppIcon
│  └─ ios-prepare.mjs    写 Info.plist（ATS 例外 + 局域网用途）+ 调 make-icons（macOS 上用）
├─ native/               NeuTTS Mini 1 的 JNI 封装与说明（Android / iOS 原生语音，见 native/README.md）
├─ test-local-api.mjs    Node 测试：本地 API（110 项；桌面服务在线时逐字段比对）
├─ test-browser.mjs      headless Chrome 测试：真实 dist/ 全流程（90 项）
├─ test-device.mjs       真机 / 模拟器测试：经 CDP 驱动已安装的 App（83 项；开测前快照、结束后还原手机数据）
├─ dist/                 构建产物 = Capacitor 的 webDir（约 72 MB）
├─ android/              cap add android 生成的工程（已做构建所需改动，见下）
└─ ios/                  cap add ios 生成的工程（App/App/NeuTtsPlugin.swift、Info.plist 与 AppIcon 已备好；SPM 链接由 macOS / CI 上 cap sync 完成）
```

## 前置环境

| 用途 | 需要 |
|---|---|
| 构建 / 测试 | Node 24+（实测 v24.22.2；Capacitor CLI 9 要求 ≥ 24）、Chrome（headless 测试与图标脚本，可用 `CHROME` 环境变量指定） |
| Android | JDK 21（`JAVA_HOME`；脚本会兜底 `C:\Program Files\Microsoft\jdk-21.0.9.10-hotspot`）、Android SDK `ANDROID_HOME`（platforms;android-37.0、build-tools;37.0.0） |
| 翻译 / 例句 | 电脑上的 Ollama（`maternion/hy-mt2:1.8b`，可选 `qwen3.5:latest`），或任意 OpenAI 兼容接口 |
| iOS | macOS + Xcode（或 GitHub Actions，见下） |

```powershell
cd app
npm install          # 已装好可跳过
npm run build        # 产出 dist/（约 0.3 s）
npm run test:api     # 110 项
npm run test:browser # 90 项（需 Ollama 在线；否则会跳过相关用例）
```

抓取与正文抽取管线和桌面版相同（`src/core/extract.js` ↔ `../reader/lib/extract.js`：多候选抽取 + 备选链接 + 移动 UA 重试 + 拦截页识别 + docsify 目录），纯函数直接导入 `../reader/lib/extract-core.js` 打进 bundle，两边行为一致；订阅的解析 / 发现 / 合并逻辑同样共用 `../reader/lib/feed-core.js`（feedsmith 打进 `dist/app.bundle.js`，不新增运行时依赖），只有存储换成 SQLite 的 `settings` 表。电子书复用 `../reader/public/books.js`，`build.mjs` 把 `../reader/public/vendor/foliate-js/` 原样复制到 `dist/vendor/foliate-js/`（`FOLIATE_VIEW = "/vendor/foliate-js/view.js"` 保持为外部动态导入，不打进 `app.bundle.js`），书库与书籍文件存在 WebView 的 IndexedDB `shiye-books`，不走本地 API 与 SQLite；测试夹具 `../reader/tests/epub-fixture.mjs` 两边共用。夹具测试在根目录 `node reader/test-extract.mjs`（77 项）。

## Android：构建 APK

```powershell
cd app
npm run apk          # build → cap sync android → gradlew assembleDebug
# 等价于：node scripts/build.mjs && npx cap sync android && node scripts/android-build.mjs assembleDebug
```

产物：`app/android/app/build/outputs/apk/debug/app-debug.apk`（调试签名，约 150 MB，其中 NeuTTS 模型与数据 89 MB；副本在 `app/out/shiye-0.1.0-debug.apk`）。

装到手机：`adb install -r app/android/app/build/outputs/apk/debug/app-debug.apk`，或把 APK 传到手机直接点开安装（需允许「安装未知来源应用」）。包名 `com.shiye.reader`，应用名「拾页 Shiyé」，minSdk 26（Android 8+），支持 arm64-v8a / armeabi-v7a / x86 / x86_64；NeuTTS 原生语音仅 `arm64-v8a`。

### NeuTTS 原生语音（Android / iOS）

两个手机平台都另有 5 个神经语音音色（`neu-amelia`、`neu-oscar` 英文；`neu-wei`、`neu-mei`、`neu-hao` 中文），与原有 10 个音色并存，`heart` 仍是默认。Android 用 `libneutts.so` + `libneuttsjni.so`（JNI），iOS 用 `NeuTTS.xcframework`（Swift 插件 `NeuTtsPlugin.swift` 直接调用 C API），两边插件名与返回字段完全相同（`prepare` / `synthesize` / `status` / `release`）。原生库、`neutts-data/` 与 2 个 GGUF 模型不进公开仓库，由私有仓库 `CT-mao/shiye-neutts-android` 的 GitHub Actions 构建（遥测关闭），放置位置、隐私与限制见 [`native/README.md`](native/README.md)。没有这些文件时 App 照常构建与运行：启动时向插件查询 `status()`，拿不到 `supported: true` 时列表里就不出现 Neu 音色（桌面版没有）。

### 真机（USB）

```powershell
adb devices                                   # 确认手机已授权 USB 调试
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
adb reverse tcp:11434 tcp:11434               # 手机里的 127.0.0.1:11434 → 电脑上的 Ollama（USB 线连接时有效）
adb shell am start -n com.shiye.reader/.MainActivity
```

`adb reverse` 在拔线 / 重连后失效，重新执行即可；不想用 USB 时按下面「真机连电脑上的 Ollama」填局域网地址。

### 真机 / 模拟器自动化冒烟（`npm run test:device`）

```powershell
adb reverse tcp:11434 tcp:11434               # 脚本也会自己再设一次
npm run test:device                           # 可选：-- --serial=<设备序列号> --no-restart
```

脚本（`test-device.mjs`）在电脑上起测试文章（9467，经 `adb reverse` 给手机；除短文章 `/` 外另有 17 行的 `/lazy` 与 `/stop` 两篇长文章），用 Chrome DevTools Protocol 驱动已安装的 App：启动与桥接、离线词典 / 词根、设置弹窗测试连接与保存、学习难度两个标签页（选「初中」保存、回显、重启后保留、切回「不限」）、原生网络栈抓取 + 翻译流、**分批懒翻译**（首批只翻 10 行并停在「继续翻译 · 剩 7 行」、滚到哨兵行后自动续翻直到 `17 行 · 翻译完成`、翻译途中停止后点哨兵行从断点继续）、阅读历史（品牌按钮打开、当前文章第一、点当前条目保持页面）、订阅（打开订阅抽屉、用原生网络栈订阅夹具的 `/feed.xml` 并解析出两条、点条目先标已读再打开文章（缓存命中）、顶栏未读徽标跟随、重启后订阅与已读标记仍在 SQLite）、手机单行朗读栏（播放与音色同一行、滚动后仍约 55px）、音色自定义菜单（分组、在屏内打开、选 Wren 后菜单关闭且按钮更新、再切回 Heart）、单词卡（词典释义、例句、词根、头部 × 在正文滚动后位置不变、点空白关闭）、生词本、收藏、分类、TTS（heart 与 wren 各合成一段 WAV）、NeuTTS 原生合成（`neu-amelia` 英文、`neu-wei` 中文各合成一段 24 kHz WAV，并检查插件状态：5 个音色、遥测关闭）、真实朗读（高亮、静默跳过没有英文文本的中文作者行：无提示不暂停、停止）、电子书（书架底部抽屉、注入 EPUB 导入并存入 IndexedDB、内置 foliate-js 渲染并清掉脚本 / `onclick`、`?book=`、舞台与翻页 / 进度控件在视口内、点书页里的词打开离线词典词卡并在视口内、目录跳 Chapter Two、下一页、返回书架保存进度、重开恢复进度、只删除测试书、关闭回首页）、强制停止后重启验证 SQLite 持久化（生词本、收藏、设置、学习难度、阅读历史、译文缓存）、控制台无错误。截图在 `out/device/`。多台设备时用 `--serial=` 或环境变量 `ANDROID_SERIAL` 指定；真机优先于模拟器。

脚本会先清空手机上的生词本与收藏来保证断言稳定，所以**开测前先快照**这些数据（生词本、收藏、学习难度、Ollama 地址、历史条数、订阅数），结束时原样写回并删掉所有测试文章（`http://127.0.0.1:9467/…`）的历史记录与测试订阅源；测试运行期间不要操作手机（按 HOME / 点屏幕会打断断言）。

已验证：Pixel 8（Android 14，WebView 158）83 项全部通过（含 NeuTTS：Amelia 首次加载 0.7 s + 合成 3.2 s 语音 0.26 s，Wei 合成 3.1 s 语音 0.31 s；电子书 14 项：书架底部抽屉 702/816 px、EPUB 导入 IndexedDB、bundled foliate-js 渲染、点词词卡、目录跳章、翻页、进度保存与重开恢复、只删测试书、数据已还原）；模拟器（android-36-ext19 x86_64）在早期版本上通过过，之后未再复测（模拟器没有 arm64 NeuTTS 库，NeuTTS 三项跳过，音色为 10 个）。

### 模拟器

```powershell
D:\devTools\AndroidSDK\emulator\emulator.exe -avd ShiyePhone   # 或 MyAndroid
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
adb reverse tcp:11434 tcp:11434
adb shell am start -n com.shiye.reader/.MainActivity
```

### 真机连电脑上的 Ollama

1. 电脑上让 Ollama 监听局域网：`setx OLLAMA_HOST 0.0.0.0`（或 `$env:OLLAMA_HOST='0.0.0.0'`）后重启 Ollama；防火墙放行 11434 端口。
2. App 右上角「模型设置」→ 本地 Ollama → 地址填 `http://<电脑局域网IP>:11434` →「测试连接」→「保存设置」。
3. 不想开电脑：在设置里切到「OpenAI 兼容」，填 Base URL / API Key / 模型名（Key 只存本机）。

### 对 android/ 工程做的改动（`cap add android` 重新生成后需恢复）

| 文件 | 改动 | 原因 |
|---|---|---|
| `gradle/wrapper/gradle-wrapper.properties` | `distributionUrl` 用 `-bin` 包；`networkTimeout=60000` | 体积小、网络慢时不易超时 |
| `gradle/mirrors.init.gradle`（新增） | aliyun 的 google / public 镜像，`android-build.mjs` 以 `-I` 传入 | `dl.google.com` 在部分网络下超时 |
| `gradle.properties` | `android.overridePathCheck=true` | 项目路径 `D:\html解析` 含非 ASCII 字符 |
| `app/src/main/AndroidManifest.xml` | `<application android:usesCleartextTraffic="true">` | 允许 HTTP 抓网页、连局域网 Ollama（`network_security_config.xml` 由 `server.cleartext: true` 生成，也允许明文） |
| `app/src/main/res/mipmap-*`、`values/ic_launcher_background.xml` | 启动图标（`node scripts/make-icons.mjs`）：暖陶土渐变底 `#e07a3a → #d66534 → #c44e2f` + 白书页；自适应图标含 `<monochrome>` 层 | 换成拾页的书页图标，且与页面 `.brand-mark`、`favicon.svg` 同色；取旧砖红与高亮橙之间的中间调，明暗主题下都不突兀；单色层避免启动器「主题图标」把它染黑 |

Gradle 9.8.2 发行包若下载失败，可手动下载 `https://services.gradle.org/distributions/gradle-9.8.2-bin.zip`（sha256 `21bd5da2de49b642904077f38c0efdc7778e92b3ed0889392dca61b97e389607`）解压到 `%USERPROFILE%\.gradle\wrapper\dists\gradle-9.8.2-bin\8wepis63pzuhrlfaiy04bagwu\`，并在同目录建一个空文件 `gradle-9.8.2-bin.zip.ok`。

## iOS：构建 IPA（不能在 Windows 上编译）

```bash
cd app
npm ci && npm run build
npx cap add ios --packagemanager SPM     # 只需一次（仓库里的 ios/ 已生成，若不存在会重建）
npx cap sync ios
# NeuTTS：从私有仓库的 release 取框架与模型（需要能读 CT-mao/shiye-neutts-android 的 GH_TOKEN）
gh release download ios-assets --repo CT-mao/shiye-neutts-android --pattern 'NeuTTS.xcframework.zip' --pattern 'neutts-ios-assets.zip'
unzip -q NeuTTS.xcframework.zip 'NeuTTS.xcframework/ios-arm64/*' -d /tmp/neutts
mkdir -p ios/App/NeuTTS && cp -R /tmp/neutts/NeuTTS.xcframework/ios-arm64/NeuTTS.framework ios/App/NeuTTS/
unzip -q neutts-ios-assets.zip -d ios/App/App/neutts
node scripts/ios-prepare.mjs             # Info.plist（ATS 例外 + 局域网用途说明）+ AppIcon + 链接 NeuTTS（也可单独 node scripts/make-icons.mjs）
cd ios/App
xcodebuild -project App.xcodeproj -scheme App -configuration Release -sdk iphoneos \
  -destination 'generic/platform=iOS' -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
APP=build/Build/Products/Release-iphoneos/App.app
mkdir -p "$APP/Frameworks" && cp -R NeuTTS/NeuTTS.framework "$APP/Frameworks/" && cp -R App/neutts "$APP/neutts"
for fw in "$APP"/Frameworks/*.framework; do codesign --force --sign - --timestamp=none "$fw"; done
codesign --force --sign - --timestamp=none "$APP"   # 临时签名（TrollStore 等可直接安装）
mkdir -p Payload && cp -R "$APP" Payload/
zip -qry shiye-unsigned.ipa Payload
```

`ios/` 工程用 Swift Package Manager（不需要 CocoaPods）。`Info.plist` 由 `ios-prepare.mjs` 写入两项：

- `NSAppTransportSecurity` → `NSAllowsArbitraryLoads = true`：抓 HTTP 网页、连局域网 Ollama。
- `NSLocalNetworkUsageDescription`：iOS 14+ 访问局域网设备时的授权提示（「用于连接同一 Wi‑Fi 下的 Ollama 翻译服务」）。

**NeuTTS Mini 1（iOS）**：与 Android 相同的 5 个 Neu 音色。`NeuTTS.xcframework`（仅 `ios-arm64` 切片，iOS 16+，CPU，文本前端数据与许可打在框架包里）由私有仓库 `CT-mao/shiye-neutts-android` 的 `build-apple-xcframework` workflow（macOS runner，`runtime/scripts/build_apple.sh --slices ios`，`NEUTTS_TELEMETRY_DEFAULT=-1`）构建并发布到该仓库的 release `ios-assets`；2 个 GGUF 模型与 5 个 `.mtv` 音色在同一个 release 的 `neutts-ios-assets.zip` 里。`App/App/NeuTtsPlugin.swift` 用 `#if canImport(NeuTTS)` 包住：没有框架时整个文件不编译，App 只有 10 个内置音色。`ios-prepare.mjs` 检测到 `ios/App/NeuTTS/NeuTTS.framework` 时给 App target 加 `-framework NeuTTS` 与 `FRAMEWORK_SEARCH_PATHS $(SRCROOT)/NeuTTS`；打包时把框架拷进 `App.app/Frameworks/`、模型拷进 `App.app/neutts/`（插件原地读取，不复制），再统一 ad-hoc 签名。

**iOS 16 / 17 兼容**：Xcode 16（iOS 18 SDK）构建的 SwiftUI App 会硬链接 `SwiftUICore.framework`，而它只在 iOS 18+ 存在，所以在 iOS 16 / 17 上启动即闪退（dyld `Library not loaded: /System/Library/Frameworks/SwiftUICore.framework/SwiftUICore`，Apple 的已知 bug，见 ionic-team/capacitor#7667）。App target 的 `OTHER_LDFLAGS` 已加 `-weak_framework SwiftUICore`（`project.pbxproj` 里 Debug / Release 都有；`ios-prepare.mjs` 在工程重新生成时也会补上），旧系统上 dyld 改从 `SwiftUI.framework` 解析同名符号。另外打包前用 `codesign --force --sign -` 给 `.app`、`SQLCipher.framework` 与 `NeuTTS.framework` 做 ad-hoc 签名，让二进制带 `LC_CODE_SIGNATURE`，巨魔（TrollStore）安装后可直接运行。

**iOS 16.6 WebView 兼容**（真机 iOS 16.6.1 反馈后修复）：

- **颜色**：主题用 `light-dark()` 取色（Safari 17.5+ 才有），iOS 16 上这些变量全部无效，页面看起来像没有任何样式。`style.css` 现在先给纯色回退值，再在 `@supports (color: light-dark(#000, #fff))` 里用 `light-dark()`；没有 `light-dark()` 的浏览器由 `@supports not` + `prefers-color-scheme: dark` 与 `[data-theme="dark"]` 切到暗色。
- **Popover API**（iOS 17+）：音色菜单 `#voice-menu` 在没有它的浏览器里只是一个普通 `div`，之前会一直显示在页面上。现在 `@supports not selector(:popover-open)` 下默认 `display: none`，由 `app.js` 已有的 `.is-open` 回退打开；`app.js` 里 `matches(':popover-open')` 都有 `try/catch`。
- **单词卡（查词）**：单词卡是 `<dialog popover="auto">`，没有 Popover API 的 iOS 16 走 `.is-open` class 回退。回退的 `display: flex` 原来和 `:popover-open` 写在同一个选择器列表里（`.word-pop:popover-open, .word-pop.is-open`）——WebKit 16 不认识 `:popover-open`，整条列表被丢弃，所以点击 / 长按单词卡片永远不显示（`showWordCard()` 的 `.is-open` 回退本身有，样式却没了）。现在 `.word-pop.is-open` 单独成条规则，`@supports not selector(:popover-open)` 里默认 `display: none`。触屏上（`@media (hover: none)`）英文正文加 `-webkit-touch-callout: none; -webkit-user-select: none; user-select: none`，长按不会先弹出系统选词菜单 / 触发 `pointercancel` 打断 420 ms 的长按计时；桌面仍可拖选复制。`browser-test.mjs` 删掉 `HTMLElement.prototype.showPopover` 后验证点按与长按都能打开、× 能关闭，并有静态检查保证 `style.css` 里没有把 `:popover-open` 和回退选择器混在一个列表里的规则。
- **设置里的 legend 竖排**：`.provider-fieldset` / `.openai-fields` 原来是 `display: grid`；WebKit 16 把 grid fieldset 里的 `<legend>` 当成收缩到内容最小宽度的网格项，中文「模型来源」「单词学习水平」被压成一字一行（竖排）。现在 fieldset 是普通 block，子项间距改由 `margin-top: 0.7rem` 提供；测试断言 legend 高 ≤ 32 px（单行）、fieldset `display: block`。
- **底部抽屉高度**：WebKit 16 给 `<dialog>` 的 `height: fit-content` 算高度时，会把里面 `flex: 1`（basis 0）的可滚动面板当成空内容，结果设置 / 历史弹窗只剩头尾两条、内容区高度为 0，点不动。`style.css` 在 `@media (max-width: 620px)` 给 `.vocab-dialog` 定高 `height: 86vh`（原来只有 `max-height`），并把 `.vocab-panel` / `.settings-form` 改成 `flex: 1 1 auto`，桌面与 iPad 的居中弹窗高度也跟着内容走；`test-browser.mjs` 与 `test-device.mjs` 都断言了设置 / 历史 / 生词本 / 分类抽屉的高度与面板高度。
- **安全区**：iOS App 的 WKWebView 是全屏的（内容顶到状态栏下面），之前顶栏的「设置」按钮与状态栏重叠、点不到。`ios-prepare.mjs` 给 App 的 `public/index.html` 的 viewport 加 `viewport-fit=cover`（`reader/public/index.html` 不动），`app/src/main.js` 在 `<html>` 上加 `plt-ios`，`style.css` 只在 `.plt-ios` 下用 `env(safe-area-inset-*)` 给顶栏、吸顶阅读栏、底部弹层（设置 / 生词本等）、页脚与 toast 留出状态栏 / 刘海 / Home 指示条的位置。Android 由 Capacitor 原生处理 insets，`env()` 在那边会重复计算（实测状态栏 51 px），所以桌面与 Android 的 `--safe-*` 保持 0，布局不变。

> Windows 上 `cap add ios` / `cap sync ios` 会在创建符号链接时失败（`EPERM: operation not permitted, symlink`，需要管理员或开发者模式）；本机生成的 `ios/` 已包含 Info.plist 与 AppIcon，但 SPM 依赖链接要在 macOS 上 `cap sync ios` 或直接由 CI 完成。

CI 方案：`.github/workflows/ios-ipa.yml`（`macos-15-intel`，`xcodebuild … CODE_SIGNING_ALLOWED=NO`）在 push / 手动触发时先 `npm ci`（根目录的 `webxtract` 与 `app/`）并运行 `node mesm-tts/fetch-web.mjs` 下载 TTS 引擎与音色包，再产出 ad-hoc 签名的 IPA 工件 `shiye-unsigned-ipa`。`macos-latest`（arm64）曾排队 15 分钟无 runner 而被取消，因此改用 Intel 镜像。`ios-prepare.mjs` 调用的 `make-icons.mjs` 会按系统默认安装位置找 Chrome / Chromium（macOS `/Applications/Google Chrome.app`、Windows `Program Files`、Linux PATH），都没有时用环境变量 `CHROME` 指定。自用安装可用巨魔（TrollStore），或用 Sideloadly / AltStore 等以 Apple ID 重签（免费账号 7 天需重签，付费开发者账号一年）。2026-12-29 的 CI 构建已验证整条链路通过（run 52457919450，含 `-weak_framework SwiftUICore` 与 ad-hoc 签名；含 NeuTTS 的 run 52465727811、含 iOS 16.6 样式修复的 run 52471249813，含顶栏安全区修复、网页抓取优化与 docsify 支持的 run 52498807178，含 RSS 订阅与 docsify 目录的 run 52513389489，以及含顶栏仅图标 / iOS 底部抽屉定高 / 停止翻译中止上游请求的 run 52655954357，含 foliate-js 电子书阅读的 run 52696743827），工件 `shiye-unsigned-ipa` 约 127 MB（run 52696743827：工件 133,277,939 字节，解压后 IPA 133,825,968 字节，含 NeuTTS 模型与 5 个音色；IPA 内 `public/vendor/foliate-js/`（含 zip.js、fflate.js、LICENSE）、`public/index.html` 的 `#books-btn` / `#view-book` / `#books-dialog` 与页脚 foliate-js 署名、`app.bundle.js` 的 `shiye-books` 与 `FOLIATE_VIEW = "/vendor/foliate-js/view.js"`、`style.css` 的 `.book-stage` / `.books-dialog`、`NOTICE.txt` 的 foliate-js 条目均已核对；`cache/verify-ios-neutts.py` ALL PASS；此前 run 52655954357：工件 133,188,682 字节，解压后 IPA 133,733,728 字节，含 NeuTTS 模型与 5 个音色，IPA 内 `public/index.html` 已无 `.vocab-btn-label`、`style.css` 含底部抽屉 `height: 86vh` 与 `flex: 1 1 auto`、bundle 的 Ollama / OpenAI 请求都带 `signal`）。

## 已知限制

- **iOS 仅 ad-hoc 签名**：没有开发者证书，不能直接装到未越狱且无巨魔的设备；巨魔（TrollStore，iOS 16+）可直接安装，其他设备用 Sideloadly / AltStore 重签。本机（Windows）无法编译，需 macOS 或 CI。
- **`heart` 的 v2 模型未打包**（`v2f_lite` / `v2f` / `v2g`）：请求返回 400；可用音色是 `heart`（v3）和 9 个 Phonon 音色，界面里不出现不可用音色。
- **NeuTTS**：仅 Android `arm64-v8a`；单次最多 30 秒（超长截断），没有语速参数（对 Neu 音色 `speed` 被忽略）；首次合成需把模型从 assets 复制到应用目录并加载（Pixel 8 约 0.7 s，之后同一进程内复用）。APK 因此增加约 80 MB。
- **分类进度与主题不在 SQLite**：`app.js` 直接读写 `localStorage`，清除应用数据会丢；生词本、收藏、设置、阅读历史、译文缓存都在 SQLite，不受影响。
- **阅读历史最多 100 条**：同一链接只留一条并移到最前；清空历史不会删译文缓存，反之亦然。
- **SQLite 初始化失败会回退内存存储**（控制台 `[boot] SQLite 初始化失败`），界面照常但重启不保留数据。
- **真机连 Ollama 需要手动填局域网地址**（不做局域网自动发现）。
- **订阅不会在后台定时刷新**（打开 App 只读本地已存的条目，联网只发生在点「订阅」「刷新」「刷新全部」时）；每个源最多 50 条，只存标题、链接、摘要、作者、时间，不预存正文；与桌面版一样没有「全部已读」按钮。订阅数据在 SQLite `settings` 表的 `subscriptions` 键（一段 JSON 字符串），清除应用数据会丢。
- **电子书库在 IndexedDB（`shiye-books`），不在 SQLite**：清除应用数据或卸载会一起删掉，没有服务端备份与多端同步；书页内只有查词（离线词典 / 词根词缀 / 生词本 / 例句），暂无逐行中英对照与朗读；iOS 16.6 不支持 CSS Custom Highlight API，书页里查词不高亮单词（单词卡照常弹出）；`test-device.mjs` 的电子书段会注入并删除自己的测试书，不碰书架上已有的书。
- **docsify 目录**只在读取 docsify 页面时取站点根目录的 `_sidebar.md`（或自定义名），取不到就不显示「目录」按钮，不影响阅读。
- 译文缓存不设上限。

## 许可与署名

打包内容与第三方许可见 `dist/NOTICE.txt`（构建时生成）、`vendor/README.md` 与 `native/README.md`：离线词典 KyleBing/english-vocabulary（BSD-3-Clause）、cigen（MIT）、webxtract（MIT）、feedsmith 3.1.0（MIT，打进了 `app.bundle.js`；依赖 entities 7.0.1 BSD-2-Clause、fast-xml-parser 5.12.2 MIT、strnum MIT）、foliate-js（MIT，随 `dist/vendor/foliate-js/` 原样分发，自带 zip.js BSD-3-Clause 与 fflate MIT，保留 `LICENSE`）、mesm-tts 引擎、phonemizer（Apache-2.0）/ eSpeak NG（GPL-3.0-or-later）、NeuTTS Mini 1（NeuTTS Open License 1.1，仅 Android；APK 内 `assets/neutts/` 附 `LICENSE`、`THIRD_PARTY_NOTICES.md`、`licenses/`）、Capacitor 与 @capacitor-community/sqlite（MIT）。
