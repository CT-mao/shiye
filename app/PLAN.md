# 拾页 Shiyé App · 规划与设计

> 项目经理：开发与设计全权负责 · 更新时间 2026-12-28
> 目标：把网页版「拾页」（`reader/`，http://localhost:8081）装进手机，交付 **Android APK** 与 **iOS IPA**，**仅自用**（学习与练习），不追求商店上架、签名公证与合规。

## 1. 目标与范围

**要做的**

- 手机上完成整条学习链路：输入链接 → 抓取正文 → 翻成英文 → 逐行中英对照 → 朗读英文 → 查词 / 例句 / 生词本 / 收藏例句 → 词根词缀分类学习。
- 离线优先：离线词典、词根词缀库、语音合成全部随包，飞行模式也能查词、分类、朗读。
- 一份界面两处运行：App 与桌面版共用 `reader/public/app.js`、`style.css`、`index.html`，编辑纸感主题与既有交互不变。
- 模型可配置：翻译 / 例句默认走 Ollama，也可切到任意 OpenAI 兼容接口；Ollama 地址在设置里可改（模拟器、局域网真机、电脑上都用同一套设置）。

**不做的**

- 应用商店上架、正式签名与公证（APK 用调试签名，IPA 产未签名包）。
- 账号、云同步、推送、文章历史列表。
- 手机上直接跑翻译大模型（见 §4.3，留作可选探索）。

**硬约束**

- 不让既有功能回退：桌面版 149 项服务端测试、132 项浏览器测试作为回归基线。
- 保留全部上游署名与许可：KyleBing/english-vocabulary（BSD-3-Clause）、cigen（MIT）、webxtract（MIT）、feedsmith（MIT）、foliate-js（MIT，自带 zip.js BSD-3-Clause、fflate MIT）、phonemizer（Apache-2.0）/ eSpeak NG（GPL-3.0-or-later），以及 mesm-tts 引擎许可。原始文件与构建脚本可追溯（`app/vendor/README.md`、`dist/NOTICE.txt`、`reader/data/*/SOURCE.md`）。

## 2. 总体架构

```
┌──────────────────────────── Capacitor WebView (Android / iOS) ────────────────────────────┐
│  index.html → app.bundle.js（esbuild 打包 src/main.js）                                     │
│                                                                                            │
│  ① src/bridge.js      拦截 window.fetch('/api/*') → 进程内调用，不发网络请求                 │
│  ② src/boot.js        打开存储（真机 SQLite / 网页与测试用内存）+ 加载词典、词根、音色列表     │
│  ③ reader/public/app.js   原样加载，一行不改（界面、状态机、朗读播放器都在这里）              │
│                                                                                            │
│  fetch('/api/*') ─▶ src/local-api.js（与 reader/server.mjs 同路由、同错误码、同 NDJSON 事件）│
│        │                 │                     │                        │                  │
│        ▼                 ▼                     ▼                        ▼                  │
│   src/core/*.js      src/storage*.js      dist/data/*.json        dist/tts/worker.js       │
│   settings / words   SQLite(真机)          dict.json 7.9 MB       TTS Worker（离线）        │
│   translate / text   内存(网页/测试)        roots_affixes.json     heart→v3 / 9 个 pv 音色    │
│   extract / read                                                                           │
│   dict / roots / tts                                                                       │
│        │                                                                                   │
│        ▼  src/platform.js                                                                  │
│   抓网页、调 Ollama / OpenAI：CapacitorHttp（原生网络栈，无 CORS）或浏览器 fetch             │
└────────────────────────────────────────────────────────────────────────────────────────────┘
                     │                                    │
                     ▼                                    ▼
        任意网页（HTTPS / HTTP）              Ollama（电脑 / 局域网）或 OpenAI 兼容云端
```

**为什么复用前端**：`app.js` 只认 `/api/*`，桥接层把 `fetch` 指向进程内的 `local-api.js`，于是桌面版（Node HTTP 服务）与 App（WebView 内）跑的是同一份界面代码，功能天然对齐。两边路由与响应逐字段比对（`app/test-local-api.mjs` 在桌面服务在线时自动比对），不一致会直接报 FAIL。

**模块职责**

| 文件 | 职责 |
|---|---|
| `src/main.js` | 入口：装桥接 → `boot()` → 动态 `import('../../reader/public/app.js')` |
| `src/bridge.js` | `patchedFetch`：`/api/*` 走本地 API，其余透传给真实 `fetch`；非法 JSON 返回 400，abort 原样抛出 |
| `src/boot.js` | 真机动态 import SQLite 存储（失败回退内存并 `console.error`）；并行加载设置、词典、词根、音色 |
| `src/local-api.js` | 路由表：`/api/health` `/api/config` `/api/dict/info` `/api/roots/{library,lookup,classify}` `/api/settings` `/api/settings/test` `/api/word`（GET/POST/DELETE） `/api/examples` `/api/vocab` `/api/favorites` `/api/read` `/api/chat` `/api/tts` |
| `src/platform.js` | `httpRequest()`：原生用 `CapacitorHttp.request`（支持 `signal`、超时、bytes），网页用 `fetch` |
| `src/assets.js` | 只读资源定位与加载（测试可注入 `load` 读磁盘） |
| `src/storage.js` / `src/storage-sqlite.js` | 存储接口：`settings`、`words`、`vocab`、`favorites`、`articles`；内存实现与 SQLite 实现 |
| `src/core/settings.js` | 模型设置：`ollamaUrl` 归一化、`provider`、API Key 只留在本机、测试连接 |
| `src/core/translate.js` | Hunyuan-MT / OpenAI 兼容翻译，分批 + 行号回填 + 失败拆分重试；`read.js` 的 `offline:true` 只抓正文，由页面用 TinyTranslate 本地翻译 |
| `src/core/chat.js` | 问文章：OpenAI 兼容 `/chat/completions` 或 Ollama `/api/chat`，`chatModel` 回退 `translateModel`，自动探测关闭思考；App 原生 HTTP 缓冲后一次性发出 delta |
| `src/core/words.js` | 离线词典优先查词、Hunyuan-MT 回退、例句（词典优先 → 对话模型续写）、生词本、收藏、`removeWord` |
| `src/core/dict.js` / `roots.js` | `initDict()` / `initRoots()` 异步加载打包 JSON；查词、拆解、分类（纯内存） |
| `src/core/extract.js` / `read.js` / `text.js` | webxtract 浏览器版 + 多候选抽取（与桌面共用 `reader/lib/extract-core.js`）、分句成行、`startRead()` 流式翻译与文章缓存 |
| `src/core/tts.js` + `src/tts/worker.js` | 音色列表与 TTS Worker 客户端；worker 内按音色选引擎 |
| `scripts/build.mjs` | 产出 `dist/`（bundle、页面、数据、TTS、NOTICE） |
| `scripts/android-build.mjs` | 调用 `gradlew`（自动补 `ANDROID_HOME`、`JAVA_HOME`、镜像 init 脚本） |

## 3. 数据与存储

**SQLite**（`@capacitor-community/sqlite@9.0.0`，库文件 `shiye`，真机使用；非加密模式）

| 表 | 列 | 内容 |
|---|---|---|
| `settings` | `key`, `value` | 模型设置（`model` 键存整个 JSON，与桌面版 `settings.json` 同形）；RSS / Atom 订阅（`subscriptions` 键存整个 JSON，与桌面版 `subscriptions.json` 同形，未新增表） |
| `words` | `key`, `data`, `updated_at` | 查词 / 例句缓存（每个词一行 JSON，与 `words.json` 同形） |
| `vocab` | `word`, `meaning`, `phonetic`, `context_sentence/title/url`, `added_at`, `updated_at` | 生词本（单词一行） |
| `vocab_examples` | `vocab_word`, `ord`, `en`, `zh` | 生词例句（有序） |
| `favorites` | `id`, `word`, `en`, `zh`, `added_at` | 收藏例句（只存例句，不存原文） |
| `articles` | `key`, `url`, `title`, `data`, `updated_at` | 译文缓存，键 `sha1(model|url)` |
| `history` | `url`（主键）, `title`, `site`, `lang`, `lines`, `ts`（索引 `history_ts`） | 阅读历史：按 `ts` 倒序，同一 URL 去重并移到最前，写入后裁剪到 100 条；与 `articles` 分开，清空历史不删缓存 |

**IndexedDB**（WebView 内，`shiye-books`，桌面版浏览器同库名）：电子书书库不在 SQLite 也不走本地 API——`meta` 表存 `{id, title, author, format, size, addedAt, progress:{cfi, fraction, label, at}}`，`files` 表存原始文件 `ArrayBuffer`。`books.js` 在桌面与 App 共用，清除应用数据会一起删掉。

**与桌面版的差异（如实说明）**

- 桌面版用 `reader/data/*.json` 文件；App 用 SQLite 表。语义一致（`MemoryStorage` 与 `SqliteStorage` 共用同一接口，Node 测试走内存实现）。
- 词根分类的「已掌握」进度与深浅主题**不在 SQLite**：`app.js` 直接读写 `localStorage`，为了保持前端零改动而保留。卸载 App 或清除应用数据会丢这两项，生词本、收藏、设置、阅读历史、缓存不受影响；数据不离开设备。
- 译文缓存不设上限（与桌面版一致），自用场景可接受；后续如需可加容量回收。

## 4. 网络与模型

**抓取网页**：`CapacitorHttp`（Android 原生栈，无 CORS 限制）。`capacitor.config.json` 设 `server.cleartext: true`（生成 `network_security_config.xml`），`AndroidManifest.xml` 另加 `android:usesCleartextTraffic="true"`；iOS 需在 `Info.plist` 加 ATS 例外（见 §7）。

**翻译 / 例句 / 查词回退**（按优先级）：

1. **电脑上的 Ollama（默认）**：`ollamaUrl = http://127.0.0.1:11434`
   - 模拟器：`adb reverse tcp:11434 tcp:11434`，WebView 里的 `127.0.0.1` 即电脑。
   - 真机：电脑设 `OLLAMA_HOST=0.0.0.0` 启动 Ollama，App 设置里填 `http://<电脑局域网IP>:11434`。
2. **OpenAI 兼容云端**：设置里选「OpenAI 兼容」，填 Base URL / API Key / 模型；Key 只存本机 SQLite，不回传界面。
3. **手机本地模型（可选探索，不在首版）**：Android 上通过 Termux 跑 `llama.cpp` / Ollama 并把地址填成 `http://127.0.0.1:11434`；1.8B 模型在旗舰机上可跑但速度有限，iOS 受沙盒限制基本不可行。首版不做。

**语音合成（完全离线）**：桌面版与 App 网页构建有 10 个音色；Android 与 iOS App 另有 5 个 NeuTTS 原生音色（共 15 个，见下）。

- `heart` → v3 引擎（paradee + PLX2 前端 + 三个 v3 模型），24 kHz WAV。
- 其余 9 个（wren、everly、hadley、bryony、maeve、miles、trevor、edwin、hugh）→ pv 引擎 + 词典前端；词典未收录的词（多为人名）走 **离线 eSpeak**：把 jsDelivr 的 `phonemizer@1.2.1`（自包含 ESM，wasm 内联）vendor 到 `app/vendor/`，不联网。
- 没有可朗读内容的行（例如未翻译的中文作者名）：返回 10 ms 静音，与桌面引擎一致，朗读会跳过该行继续，不会停在错误上。
- **已知限制**：`heart` 的 v2 模型（`v2f_lite` / `v2f` / `v2g`）未打包，请求这些模型返回 400；界面音色列表只有 10 个可用音色，不受影响。
- **NeuTTS Mini 1 原生语音（Android `arm64-v8a` + iOS `arm64`，2026-12-29 接入并统一）**：`neuphonic/neutts` 的 C API（`neutts.h`）在两端各包一层 Capacitor 插件 `NeuTts`（`prepare` / `synthesize` / `status` / `release`，单线程执行），返回 base64 PCM16 LE 24 kHz，`app/src/core/tts.js` 的 `synthesizeNeu()` 套上 WAV 头；音色 `neu-amelia`、`neu-oscar`（英文）、`neu-wei`、`neu-mei`、`neu-hao`（中文），`heart` 仍是默认。Android：`app/native/neuttsjni.c` 包成 JNI（`NeuTtsPlugin.java`），`libneutts.so`（10.4 MB）与 `libneuttsjni.so` 由私有仓库 `CT-mao/shiye-neutts-android` 的 `android.yml`（NDK 29，`NEUTTS_TELEMETRY_DEFAULT=-1`，遥测关闭）构建，`assets/neutts/` 随 APK；首次合成把 `assets/neutts` 复制到 `filesDir/neutts`（89 MB，`.ready` 标记）并加载模型。iOS：`NeuTtsPlugin.swift` 直接调用 C API，`NeuTTS.xcframework`（仅 `ios-arm64`，iOS 16+，CPU，内含 `neutts-data/` 与许可）由同一私有仓库的 `apple.yml`（macOS runner，`build_apple.sh --slices ios`）构建并发布到 release `ios-assets`，与 `neutts-ios-assets.zip`（GGUF 模型 78.5 MB + 5 个 `.mtv`）一起由公开仓库的 `ios-ipa.yml` 用 secret `NEUTTS_TOKEN` 取回，打进 `App.app/Frameworks/` 与 `App.app/neutts/`（原地读取）；`NeuTtsPlugin.swift` 用 `#if canImport(NeuTTS)` 包住，没有框架时 App 只有 10 个内置音色。不打包 voice-encoder 与 Neural Engine 模型。Pixel 8 实测：Amelia 首次加载 717 ms、合成 3.16 s 语音 260 ms；Wei 合成 3.10 s 语音 314 ms。单次 ≤30 s（超长截断），无语速参数（`speed` 忽略）。APK 由约 67 MB 增至约 150 MB，IPA 由约 54 MB 增至约 127 MB。详见 `app/native/README.md`。

**离线词典 / 词根**：`dist/data/dict.json`（14,617 词 / 31,284 例句 / 37,162 短语）、`dist/data/roots_affixes.json`（375 个词素 / 666 个词索引）。首次启动一次性读入内存。

## 5. 里程碑

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M0 桌面版基线 | 抓取 / 翻译 / 朗读 / 查词 / 生词本 / 收藏 / 离线词典 / 词根分类 | ✅ 完成（后续需求已增至 215 + 210 测试） |
| M1 共享改造 | 可配置 `ollamaUrl`；`DELETE /api/word`；设置弹窗新增 Ollama 地址 | ✅ 完成 |
| M2 App 运行时 | `src/` 全套、esbuild 打包、TTS 离线化、`dist/` 构建 | ✅ 完成 |
| M3 自动化测试 | `test-local-api.mjs`（Node，与桌面服务逐字段比对）、`test-browser.mjs`（headless Chrome 跑真实 bundle） | ✅ 110 / 90 通过 |
| M4 Android 工程 + APK | `cap add android`、镜像、清单、`assembleDebug` | ✅ 完成（`app-debug.apk` 约 150 MB，含 NeuTTS；不含时为约 70 MB；图标为暖陶土渐变 + 白书页） |
| M5 真机端到端 | 安装、`adb reverse`、抓取/翻译/查词/TTS/生词本/设置、SQLite 落库、截图 | ✅ Pixel 8（Android 14）真机通过（58 项，含 NeuTTS 原生合成）；模拟器同样通过 |
| M6 iOS 工程 + IPA | `cap add ios`、`Info.plist`、AppIcon、GitHub Actions 产未签名 IPA | ✅ CI run 52448458570 成功：`shiye-unsigned-ipa`（54.1 MB）；iOS 16/17 闪退修复后 run 52457919450（54.2 MB）；含 NeuTTS 的 run 52465727811（127.0 MB）、含 iOS 16.6 样式修复的 run 52471249813（127.4 MB）含顶栏安全区修复 + 抓取优化 + docsify 支持的 run 52498807178（23242d9，133,632,044 字节）、含订阅与 docsify 目录的 run 52513389489（348847c，133,188,168 字节工件 / 解压后 IPA 133,733,080 字节，IPA 内 `public/index.html` 含订阅与目录弹窗、bundle 含 feedsmith 与 `parseDocsifySidebar`，`verify-ios-neutts.py` ALL PASS：`@rpath/NeuTTS.framework/NeuTTS`、arm64 dylib minos 16.0、ad-hoc 签名、`App.app/neutts/` 与 CodeResources 封存）、含顶栏仅图标 / iOS 底部抽屉定高 / 停止翻译中止上游请求的 run 52655954357（f33183b，133,188,682 字节工件 / 解压后 IPA 133,733,728 字节，ALL PASS；下载时 `artifact.zip` 续传损坏一次，删掉重下后校验通过）、含 foliate-js 电子书阅读的 run 52696743827（895e7a3，工件 133,277,939 字节 / 解压后 IPA 133,825,968 字节，ALL PASS，IPA 内 `public/vendor/foliate-js/`、`#books-btn`、`#view-book`、`shiye-books` 已核对） |
| M7 文档 | 本文件、`app/README.md`、`reader/README.md` 增补 App 章节 | ✅ 完成 |

## 6. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| Windows 上无法构建 iOS | 没有本地 IPA | `.github/workflows/ios-ipa.yml`：`macos-15-intel`（`macos-latest` arm64 曾排队 15 分钟无 runner）+ Node 24 + `xcodebuild CODE_SIGNING_ALLOWED=NO` 产未签名 IPA 工件；自用可用 AltStore / Sideloadly / 企业证书重签 |
| Gradle / Maven 依赖网络受限（`dl.google.com` 超时） | 构建失败 | `android/gradle/mirrors.init.gradle`（aliyun google + public 镜像，`android-build.mjs` 自动 `-I`）；Gradle 发行包预置到 wrapper 缓存（官方 sha256 校验） |
| WebView 加载 72 MB 资源偏慢 | 首屏等待 | 词典/词根只在 `boot()` 读一次；实测模拟器冷启动耗时并记录在 README |
| SQLite 插件初始化失败 | 数据不持久化 | `SqliteStorage.init()` 先用原生 `checkConnectionsConsistency` 判断连接是否仍在（WebView 重载 / 页面跳转后 JS 侧句柄已丢失），在则 `closeConnection` 后重连，数据照常落库；只有真正失败时才回退内存存储并打印错误 |
| 真机连不上 Ollama | 翻译不可用 | 设置里「测试连接」直接给出失败原因；README 写明 `OLLAMA_HOST=0.0.0.0` 与防火墙放行 |
| 模型输出每次不同，测试写死数字 | 回归误报 | 浏览器测试改为按 API 当前结果动态断言（本轮已修） |
| 前端改动导致 App 与桌面不一致 | 功能偏差 | 共用 `reader/public`；改完跑 `npm run build` + `test-local-api` + `test-browser` + 桌面 `test-server` / `browser-test` |
| `cap add` 会重写 `android/` 下部分文件 | 镜像/清单改动丢失 | 把改动记在 README「重新生成工程后要恢复什么」清单 |

## 7. iOS 方案

1. `npm run ios:add` → `npx cap sync ios`（在 macOS 上执行；Windows 上也能生成 `ios/` 工程文件，只是不能编译）。
2. `Info.plist`：`NSAppTransportSecurity` → `NSAllowsArbitraryLoads = true`（抓 HTTP 网页与局域网 Ollama）；`NSLocalNetworkUsageDescription`（iOS 14+ 访问局域网需授权提示）。
3. 构建：CI（GitHub Actions `macos-15-intel`）或任意 Mac：
   ```
   npm ci && npm run build && npx cap sync ios
   # NeuTTS（可选）：gh release download ios-assets --repo CT-mao/shiye-neutts-android --pattern '*.zip'
   #   → NeuTTS.framework 放 ios/App/NeuTTS/，GGUF 与 voices 放 ios/App/App/neutts/
   node scripts/ios-prepare.mjs
   xcodebuild -project App.xcodeproj -scheme App -configuration Release \
     -sdk iphoneos -derivedDataPath build CODE_SIGNING_ALLOWED=NO
   # 把 NeuTTS.framework 与 neutts/ 拷进 App.app 后 codesign --force --sign -，再打成 Payload/App.app 的 zip，改名 .ipa
   ```
4. 自用安装：免费 Apple ID 可用 Sideloadly / AltStore 重签安装（7 天有效期，需重签）；有付费开发者账号可自签一年。

## 8. 当前进度（2026-12-29）

- **自动化测试**：`app/test-local-api.mjs` 110 · `app/test-browser.mjs` 90 · `app/test-device.mjs` 83（Pixel 8 / Android 14 / WebView 158，含电子书 14 项，手机数据已还原）· `reader/test-extract.mjs` 77 · `reader/test-server.mjs` 215 · `reader/tests/browser-test.mjs` 209。
- **电子书阅读（foliate-js）**（已完成，用户需求「以 foliate-js 为引擎，在拾页里做电子书阅读，在订阅图标边上加上电子书入口」）：选型 MIT 许可的 [foliate-js](https://github.com/johnfactotum/foliate-js)（纯 JS ES modules、无构建步骤；不 fork/并入 Readest——后者 AGPL-3.0 且 Tauri/Next/React/Rust 与本项目不匹配），原样 vendored 到 `reader/public/vendor/foliate-js/`（`view.js`、`epub.js`、`epubcfi.js`、`progress.js`、`overlayer.js`、`text-walker.js`、`paginator.js`、`fixed-layout.js`、`comic-book.js`、`fb2.js`、`mobi.js`、`search.js`、`tts.js`、`vendor/zip.js`、`vendor/fflate.js`、`LICENSE`，约 261 KB；未引入 pdf.js/opds/ui），App `scripts/build.mjs` 复制到 `dist/vendor/foliate-js/` 并把 foliate-js / zip.js / fflate 加进 `NOTICE.txt` 与页面页脚署名。顶栏 `#books-btn` 插在 `#subs-btn` 与 `#vocab-btn` 之间（同 `.vocab-btn` 仅书本 SVG 图标，≤420px 五按钮仍一行，360px 不溢出）。`#books-dialog` 复用 `.vocab-dialog`（桌面 `min(32rem, 100vw - 2rem)`，窄屏 86vh 底部抽屉）：导入按钮 + 隐藏 `<input type=file id=books-file accept=".epub,.mobi,.azw,.azw3,.fb2,.fbz,.cbz,application/epub+zip">`、拖放到 `#books-panel`、状态行、书架列表（复用 `.history-*` + `.book-item`，显示标题、`作者 · 格式 · 大小`、`已读 N% · 章节名`，删除按钮 `[data-book-remove]`）、空状态。书库用 IndexedDB `shiye-books`（`meta` + `files`），`reader/public/books.js` 按需动态 `import('/vendor/foliate-js/view.js')` 并用 `makeBook()` 读元数据。全屏阅读视图 `#view-book`：`#book-back`、`#book-toc-btn` / `#book-toc-count`、`#book-title`、`#book-meta`、`#book-prev` / `#book-progress` / `#book-percent` / `#book-next`、`#book-stage`（桌面 `clamp(26rem, calc(100dvh - 18rem), 54rem)`，≤720px `calc(100dvh - 20rem)` 最小 20rem）内动态创建 `<foliate-view id="book-view">`；打开流程 `view.open(file)` → `attachBookSanitizer(view.book)` → `renderer.setStyles(bookCss())` → `view.init({ lastLocation: 保存的 CFI 或 {fraction} })`（首次 `{ showTextStart: true }`）；`relocate` 更新进度并 500ms 防抖写回 `meta.progress`，返回 / 关闭立即保存；`?book=<id>` 用 `history.replaceState` 并在启动时 `maybeOpenBookFromQuery()` 恢复，关闭时清掉；`#book-toc-dialog` 递归目录点击 `view.goTo(href)`；`←` / `→` 翻页（无弹窗、焦点不在输入框时）。主题：`bookCss()` 用 `getComputedStyle(document.body)` 的背景 / 文字色写进 iframe，`setupTheme.update()` 调 `renderer.setStyles(bookCss())` 实时切换，`@media (hover:none)` 下 iframe body 禁系统选词菜单。查词：`load` 事件拿 iframe `doc`，`attachBookWordLookup(doc)` 监听 click 与 420ms 长按（`caretRangeFromPoint` / `caretPositionFromPoint`，跳过 `a[href]`、非折叠选区、`suppressClickUntil`），取块级上下文（≤360 字）调 `openWordCard(hit, { textContent })`；`openWordCard` 用 `hit.node.ownerDocument.createRange()`，`positionWordCard` 通过 `wordAnchorRect()` 给 iframe 内 Range 矩形加 `frameElement.getBoundingClientRect()` 偏移；高亮按 Range 所属 `doc.defaultView.CSS.highlights`（iOS 16.6 自动降级为不高亮）；`relocate` 时关闭词卡。安全：`stripBookScripts` 去 `<script>`、`on*` 属性、`javascript:` href/src、`iframe/object/embed`，`attachBookSanitizer` 在 `load` 事件设 `detail.allow = false` 拒绝 `isScript` 并在 `data` 事件对 html/xml 内容再清洗。切换：`startRead` 先 `await closeBookView({ toShelf:false })`；`leaveDocForBook()` 停朗读 / 翻译、关词卡 / 分类 / 目录弹窗、隐藏 doc/hero；删除当前打开的书先关闭视图。测试：共享夹具 `reader/tests/epub-fixture.mjs`（store-only ZIP + CRC32 生成《The Little Garden》两章，含 `<script>` 与 `<p onclick>`），桌面 `browser-test.mjs` 新增 17 项桌面 + 15 项移动（共 210）、`app/test-browser.mjs` 新增 7f 电子书段（共 89）、`test-device.mjs` 新增 6b 电子书段 14 项（共 83，注入并只删除测试书，不碰已有书架）。
- **顶栏仅图标 / iOS 底部抽屉定高 / 停止翻译真正中止**（已完成，用户反馈三项）：① 顶栏的订阅 `#subs-btn` 与生词本 `#vocab-btn` 去掉文字标签（`.vocab-btn-label`），改成与设置 / 深浅色一致的 2.5rem 方形图标按钮，计数徽标绝对定位在右上角，`aria-label` / `title` 保留；≤420 px 收紧顶栏间距，320–360 px 仍一行不溢出。② iOS 16.6 WebKit 给 `height: fit-content` 的 `<dialog>` 算高度时把 `flex: 1`（basis 0）的滚动面板当成空内容，设置 / 历史弹窗只剩头尾两条；`@media (max-width: 620px)` 的 `.vocab-dialog` 改为定高 `height: 86vh`，`.vocab-panel` / `.settings-form` 改 `flex: 1 1 auto`。③ 点「停止翻译」不生效：App 的 `app/src/core/translate.js` 里 `generateOllama` / `callOpenAi` 调 `httpText` 时没传 `signal`，模型请求在后台继续跑；现在传 `signal` 并在返回后检查，`app/src/core/read.js` 与 `reader/server.mjs` 的 `onLine` / `send` 在 abort 后丢弃本批，`reader/public/app.js` 的 `streamRead` 在循环与 `consume` 里检查 `signal?.aborted`（iOS 上流已开始读取时 abort 不一定报错）。新增断言：桌面 `test-server.mjs` 用延迟的 mock 上游确认客户端断开后上游请求也提前关闭且不写缓存，App `test-local-api.mjs` 同样用本地 mock 上游 + `AbortController` 验证 `AbortError` 且上游只收到 1 个请求；`browser-test.mjs` / `test-browser.mjs` / `test-device.mjs` 增加 390×844 与真机的顶栏无文字、无溢出、各底部抽屉高度与面板高度断言。
- **iOS 16.6 查词不弹卡 / 设置 legend 竖排**（已完成，真机 iOS 16.6.1 反馈）：① 单词卡是 `<dialog popover="auto">`，回退样式写成 `.word-pop:popover-open, .word-pop.is-open { display: flex }`——WebKit 16 不认识 `:popover-open`，整条选择器列表被丢弃，`.is-open` 回退没有 `display: flex`，所以点击 / 长按单词卡片永不显示。现在 `.word-pop.is-open` 单独成条规则，`@supports not selector(:popover-open)` 里 `.word-pop { display: none }`，触屏（`@media (hover: none)`）英文正文加 `-webkit-touch-callout: none; -webkit-user-select: none` 避免长按时系统选词打断 420 ms 计时；桌面仍可拖选复制。② 设置里的 `<legend>`（「模型来源」「单词学习水平」）原来在 `display: grid` 的 `<fieldset>` 里，WebKit 16 把 legend 当成收缩到最小宽度的网格项，中文被压成一字一行；fieldset 改为普通 block，子项间距用 `margin-top: 0.7rem`。测试：`browser-test.mjs` 删掉 `HTMLElement.prototype.showPopover` 验证点按 / 长按 / × 关闭的回退并加 4 条 `style.css` 静态守卫（不允许 `:popover-open` 与回退选择器同列、单词卡独立 display 规则、默认隐藏、触屏禁 callout），移动端与 `test-browser.mjs` / `test-device.mjs` 断言各 legend 单行（高 ≤ 32 px）且 fieldset 为 block。
- **订阅（RSS / Atom）与 docsify 目录导航**（已完成，用户需求「添加订阅服务、github.io 按方案适配」）：选型 `feedsmith` 3.1.0（MIT，RSS 2.0 / Atom / RDF / JSON Feed，Node 与浏览器通用）——自托管的 Miniflux（AGPL）、FreshRSS 等只作调研未采用，RSSHub 未接入。共享纯模块 `reader/lib/feed-core.js`（订阅源发现：`<link rel="alternate">` → 站点根目录与页面目录下的 `/feed`、`/rss.xml`、`/atom.xml`、`/feed.xml`、`/index.xml`；feedsmith 解析归一化；条目合并保留已读标记；`loadFeed()`）同时被 `reader/lib/subscriptions.js`（存 `reader/data/subscriptions.json`）与 `app/src/core/subscriptions.js`（存 SQLite `settings` 表的 `subscriptions` 键）使用，feedsmith 打进 `dist/app.bundle.js`。每个源最多 50 条、摘要 ≤280 字纯文本、按时间倒序；路由 `GET/POST/DELETE /api/subscriptions`、`POST /api/subscriptions/refresh {id?}`、`POST /api/subscriptions/read {id, itemId?}`，桌面与 App 本地 API 同形同错误码。前端：顶栏「订阅」按钮 `#subs-btn`（`#subs-count` 未读徽标，0 时隐藏）+ `#subs-dialog`（输入框、添加、提示、状态行、按源分组的条目列表、每源刷新 / 删除、底部计数与「刷新全部」），点条目先标已读再走 `startRead`。docsify：`reader/lib/extract-core.js` 新增 `docsifySite` / `docsifyRoute` / `docsifySidebarUrls` / `parseDocsifySidebar`，读 docsify 页面时顺带取站点根 `_sidebar.md`（或自定义名），解析成 `nav: [{title, url, depth}]` 随 `/api/read` 的 `meta.doc` 与缓存返回（普通文章 `nav: []`）；前端 `#doc-nav-btn`（「目录 N」，仅 `nav` 非空时显示）→ `#nav-dialog` 抽屉，当前章节高亮，点章节走正常阅读流程。桌面 `test-extract.mjs` 77 项、`test-server.mjs` 215 项、App `test-local-api.mjs` 110 项、`test-browser.mjs` 76 项、`test-device.mjs` 69 项均含断言；真实站点复测：`beiding110.github.io/Info-System-PMP/#/docs/1.信息化发展` 的 `meta.doc.nav` 有 37 章，`sspai.com`、`solidot.org`、`github.blog`、`ruanyifeng.com/blog/`（页面 `<link>` 指向失效的 FeedBurner，靠页面目录下 `/blog/atom.xml` 找到）均可订阅。
- **NeuTTS Mini 1 接入 Android**（已完成）：`app/native/`（JNI + 说明）、`NeuTtsPlugin.java` / `NeuTtsNative.java`、`tts.js` 的 5 个 Neu 音色、`assets/neutts/` 资产与许可、`build.mjs` 的 NOTICE 段；Actions `CT-mao/shiye-neutts-android` run 52444003834 产出 `libneutts.so` / `libneuttsjni.so` / `neutts-data/`；APK 重新构建（约 150 MB）并安装到 Pixel 8，`test-device.mjs` 58 项全绿（见 §4）。
- **iOS 未签名 IPA（已完成，CI）**：`.github/workflows/ios-ipa.yml` 在 `macos-15-intel` + Node 24 上依次完成根 `npm ci`、`node mesm-tts/fetch-web.mjs`（592 个文件 / 71.0 MB）、`app` 的 `npm ci` + `npm run build`、`cap add ios` + `cap sync ios`、`ios-prepare.mjs`（Chrome 在 `/Applications/Google Chrome.app`）、`xcodebuild`（`CODE_SIGNING_ALLOWED=NO`）与打包，run 52448458570 成功，工件 `shiye-unsigned-ipa` 54.1 MB（`app/ios/App/shiye-unsigned.ipa`）。
- **仓库推送**（已完成）：`D:\html解析` 根初始化为 git 仓库，推送到 public 仓库 `CT-mao/shiye`（`app/`、`reader/`、`mesm-tts/` 脚本与 `web-files.json`、`.github/`、根 `README.md` / `package.json` / `.gitignore`）；`mesm-tts/web/` 约 71 MB 不进仓库，由 `mesm-tts/fetch-web.mjs` 下载（Hugging Face 优先，回退 `hf-mirror.com`，校验大小），iOS workflow 在构建前运行根 `npm ci` + 该脚本（CI 实测 592 个文件、71.0 MB 下载成功）。`reader/data/settings.example.json` 为不含 Key 的模板；个人数据、`cache/`（含 token）、构建产物、模型二进制与 `.so` 均在 `.gitignore` 中。
- **分批懒翻译**（已完成）：`/api/read` 新增 `from`（起始行索引，默认 0 = 首次打开，翻标题并记阅读历史；`>0` 的续翻不重翻标题、不重复记历史）与 `count`（每次最多翻几行，默认 `BATCH_LINES = 10`，上限 50）；`done` 新增 `next`（第一个未翻行，`-1` = 全部完成）/ `translated` / `total` / `range:[start,to]`，`progress` 带 `range`，`meta.batch` 告知首批行数。首次请求只翻「标题 + 前 10 行」，读到已翻部分末尾时前端带 `from: next` 续翻下一批。每批结束（含停止 / 失败）都把已翻行写进缓存（未翻行为空串；一行都没翻出的请求不写缓存，`refresh` 失败不覆盖旧缓存）；部分缓存再打开只回放已翻行并告知 `next`，完整缓存 `from: 0` 一次性回放（`cached:true, next:-1`），`from` 越界为 no-op。前端：`#line-more` 哨兵行（`继续翻译 · 剩 N 行` / `重试翻译 · 剩 N 行` / `正在翻译第 a–b 行…`）始终插在第一个未翻行前，滚动 / 缩放时距视口 600px 内自动触发；停止翻译后保留骨架行与哨兵，点一下继续；「一键阅读」读到未翻行时由 `waitForLine()` 自动请求下一批并等待；无进展的批次不会自动循环（`stalled`）；新文章总是立即滚到顶部（从历史记录切换文章时不会因为停在文末而立刻连翻几批）。文案：`正在翻译第 11–20 行…`、`已翻译 10 / 49 行 · 下滑继续翻译`、`49 行 · 翻译完成`、`49 行 · 已缓存 · 0.1 s`、`已停止翻译 · 10 / 49 行`、`处理中断：…`。桌面 `reader/server.mjs` 与 App `app/src/core/read.js` 同步实现；`test-server.mjs`、`test-local-api.mjs`、桌面与 App 的 `test-browser.mjs`、`test-device.mjs` 均有断言。
- **设置弹窗分「模型设置」「学习难度」两个标签页**（已完成）：学习难度 `off | junior | senior | cet4 | cet6 | kaoyan | toefl | sat`，词表取离线词典各词库的累计集合（1,985 → 14,617 词）；非「不限」时翻译提示词追加 `Use only vocabulary within the <EN level> level (...)`，每批译文再对超纲词做一次 best-effort 改写（失败保留原译）；缓存键追加 `|level:<lv>`，切换难度不会误用旧译文。`/api/config` 新增 `levels`（8 项），`/api/settings` 新增 `level`（未知取值 400）。桌面与 App（本地 API + 前端）同步实现，`test-local-api.mjs`、`test-browser.mjs`、`test-device.mjs` 各有断言（设置保存 / 回显 / 方向键切换 / 重启后保留）。
- **阅读历史**（已完成）：桌面 `reader/lib/history.js` 存 `reader/data/history.json`，App `app/src/core/history.js` 走存储适配器（SQLite 表 `history`，`MemoryStorage` 内存实现）；`/api/read` 在发出 `meta` 之前记录（缓存命中与新鲜翻译都记，失败 / 中断不记），同一 URL 去重移到最前，上限 100 条，独立于译文缓存。路由：`GET /api/history` → `{items}`；`DELETE /api/history?url=…` 删一条（缺 `url` 400「缺少 url」）；`DELETE /api/history` 清空；其他方法 405。前端左上角品牌按钮改为 `<button class="brand" id="brand-btn">`，点击打开「阅读历史」弹窗（当前文章标「正在阅读」、条目删除、底部计数与两次点击确认的清空、空状态 / 加载中 / 失败文案），点条目即打开对应文章（当前这篇只关闭弹窗）。
- **iOS 16 / 17 闪退修复 + 巨魔安装**（已完成，CI）：Xcode 16（iOS 18 SDK）构建的 SwiftUI App 硬链接 `SwiftUICore.framework`（仅 iOS 18+ 有），iOS 16 / 17 启动即 dyld 报 `Library not loaded: SwiftUICore` 闪退（Apple 已知 bug，ionic-team/capacitor#7667）。修复：App target 的 `OTHER_LDFLAGS` 加 `-weak_framework SwiftUICore`（`project.pbxproj` 已写入，`ios-prepare.mjs` 在工程重新生成时也会补），打包前对 `SQLCipher.framework` 与 `.app` 做 `codesign --force --sign -` ad-hoc 签名（二进制带 `LC_CODE_SIGNATURE`，巨魔 TrollStore 可安装）；工件仍是 `shiye-unsigned-ipa`（ad-hoc 签名，无开发者证书）。用脚本核对 IPA：主程序有 `LC_CODE_SIGNATURE`、`SwiftUICore` 为弱链接（`LC_LOAD_WEAK_DYLIB`）、`_CodeSignature` 存在。CI run 52457919450 成功，工件 `shiye-unsigned-ipa` 54.2 MB，已下载核对并更新 `app/out/shiye-unsigned.ipa`。
- **iOS 16.6 WebView 样式修复**（已完成，真机 iOS 16.6.1 反馈）：① 主题的 `light-dark()`（Safari 17.5+）在 iOS 16 上无效，所有颜色变量失效导致页面「没有任何样式」——`style.css` 现在先给纯浅色值，再在 `@supports (color: light-dark(#000, #fff))` 里用 `light-dark()`，没有它的浏览器由 `@supports not` + `prefers-color-scheme: dark` 与 `[data-theme="dark"]` 切暗色（4 处 `box-shadow` 同理）；② Popover API（iOS 17+）缺失时 `#voice-menu` 是常驻的普通 `div`——`@supports not selector(:popover-open)` 下默认 `display: none`，由 `app.js` 已有的 `.is-open` 回退打开（`#word-pop` 是 `<dialog popover>`，无需改）；③ iOS App 的 WKWebView 全屏导致顶栏「设置」与状态栏重叠——`ios-prepare.mjs` 给 App 的 `public/index.html` 的 viewport 加 `viewport-fit=cover`（共享的 `reader/public/index.html` 不动），`app/src/main.js` 在 `<html>` 上加 `plt-ios`，`style.css` 只在 `.plt-ios` 下用 `env(safe-area-inset-*)`（`--safe-*`）给顶栏、吸顶阅读栏、底部弹层、页脚与 toast 留出状态栏 / Home 指示条位置（Android 由 Capacitor 原生处理 insets，`env()` 在那边会重复计算状态栏 51 px，实测后改为仅 iOS）。用无 `light-dark()` 的模拟样式表截图验证了浅色 / 暗色回退。CI run 52471249813（127.4 MB）已核对并更新 `app/out/shiye-unsigned.ipa`；之后的小改（≤720px 顶栏安全区、朗读跳过无英文行）等下一次统一构建。
- **顺序朗读跳过没有英文文本的行**（已完成，用户反馈）：「一键阅读」读到没有英文的行（只有符号 / 数字 / 省略号等「trivial」行、仍是中文的作者名等）时，原来会在第一行 `state.en[i]` 为空处停下并显示「朗读暂停：第 N 行起还没翻译」，有文字的（如 NeuTTS 遇到「——」「拾页」）还会因合成失败弹出 toast 并中断。现在 `app.js` 的 `playFrom()` 用 `hasEnglish()`（含拉丁字母才算有英文）过滤：没有英文的行直接 `continue` 跳到下一行，不弹 toast、不暂停、不播报；自动续翻仍保留（`canAutoTranslate()`，无进展的 `stalled` 批次不再反复请求）；`prefetch()` 同样只预取有英文的行；结束时只显示「已读完 N 行 / 还没有可朗读的英文内容」。`reader/tests/browser-test.mjs` 新增 `/gap` 夹具文章（第 4 行是「……」）断言激活行序列 `[0,1,2,3,5,6]`（跳过 4）、无 toast、状态「已读完 7 行」（176 项）；`app/test-device.mjs` 用 MutationObserver 记录激活行与 toast，断言中文作者行被静默跳过（59 项）。
- **网页内容获取优化**（已完成，用户反馈「有些网页拿不到任何数据」）：实测 webxtract v0.0.7 的 `formats:['text']` 是「文章快速路径」——模型判为不是文章时 `bodyText` 常为 `null`（新浪文章 0 字），而传 `formats:['text','markdown']` 的 document 模式对非文章页也能给出正文；反过来模型又会把验证页当文章（36氪 3 行「正在进行安全检测」）。新管线（`reader/lib/extract.js` 与 `app/src/core/extract.js` 同步，纯函数抽到 `reader/lib/extract-core.js` 两边共用）：桌面 UA 抓取 → 拦截页识别（`pageObstacle()`：WAF / Cloudflare / 头条挑战脚本 / 知乎验证元素、登录墙、已删除提示，只在页面几乎没有正文文字时判断，返回可读中文 422）→ webxtract text 快速路径（文章且 ≥80 字）→ document 模式 markdown（丢纯链接行与图片行）与微信 `cgiDataNew.content_noencode`、JSON-LD `articleBody`、文章容器（`#js_content` / `.post-content` / `[itemprop=articleBody]` 等，按「文字量 ×(1−链接占比)」排序）、Readability 风格密度回退的候选按 `textSize` 比较（站点正文 / JSON-LD / 容器不是 document 模式的一小段就优先；密度回退要 ≥1.2 倍才采用）→ 标题回退 `og:title` / `<title>`；接受短文章（≥12），不再因为 `isArticle=false` 或行数少就拒绝；备选链接（知乎专栏 / 回答 → `appview`，B 站专栏 → `read/mobile?id=`）与移动 UA 二次尝试，总超时 25 s、单次 ≤15 s，页面上限 6 → 10 MB；错误区分拦截 / 需登录 / 已删除（422）、过大（413）、非网页（415）、HTTP 非 2xx（502，403/429/503 附「可能被反爬拦截」）。实测（`cache/diag-coverage.mjs`）：新浪、凤凰、虎嗅、IT之家、少数派、量子位、爱范儿、博客园、雷锋网、界面、163、新华、钛媒体、简书、搜狐、腾讯、联合早报、ruanyifeng.com、The Verge、B 站专栏等均可抽取；36氪 / 今日头条 / 豆瓣 / 知乎限流仍无法抓取，但给出明确原因。新增 `reader/test-extract.mjs`（69 项：纯函数 + 9468 端口夹具 + 桩 fetch，含无 `AbortSignal.any` 的 iOS 16 WebKit 路径）；`test-server.mjs` 的测试端口被占用时自动顺延（本次 9464 被其它程序占用）。**后续（用户反馈「1 秒就报抓取超时」）**：页面正常返回但抽不到正文时不再报超时，而是 `422`「没有从这个页面里抽到正文（页面可能由脚本渲染，或需要登录）」（如 NewsNow 这类纯 SPA 空壳）；**docsify 文档站**（`window.$docsify`，如 `beiding110.github.io/Info-System-PMP`）按 `#/路由` 取对应 markdown 转正文（`extractor: 'docsify'`，路由文件 404 时报「该页面在站点上不存在（HTTP 404）」）。APK 与 IPA 待下一次统一构建。
- **朗读栏紧凑**（已完成）：≤720px 下 `.reader-bar` 单行 `[▶ 一键阅读] [词汇分类(图标+徽标)] [音色]`，约 55px 高，滚动后仍贴顶只占很少空间；状态文字改为栏底 3px 进度条（`reader-status-text` 隐藏但仍供测试读取），翻译中出现「停止翻译」时临时隐藏分类按钮；`.line` 增加 `scroll-margin-top` 避免高亮行被栏遮住。
- **音色自定义菜单**（已完成）：去掉原生 `<select id="voice">`（系统弹层不跟纸感主题、各平台长相不一），改为朗读栏里的胶囊按钮 `#voice-btn`（波形图标 + 衬线音色名 `#voice-name` + 箭头）+ `popover="auto"` 菜单 `#voice-menu`（`role="listbox"`，宽屏两列 / 窄屏单列）：按「内置音色 / NeuTTS Mini 1」分组，每项 `role="option"`（id `voice-opt-<id>`、`data-voice`）含字母徽标、音色名、`女声/男声 · US/UK/CN · 中文风格词` 与选中勾；`app.js` 的 `positionVoiceMenu()` 按按钮 `getBoundingClientRect()` 定位（右对齐、下方不足则向上、高度夹在视口内，滚动 / 缩放跟随），`toggle` 同步 `aria-expanded`，键盘 ↑/↓/`Home`/`End`/`Esc`，选中后停朗读、切换 `state.voice`、清音频 URL、提示「音色已切换为 X」，状态栏用 `voiceNameOf()`。桌面、App 与真机测试均改为断言菜单（项数不变：10 / 15）。
- **单词弹窗**（已完成）：`#word-pop` 改为纵向 flex，头部（单词 / 音标 / ×）固定、正文包进 `.wp-body` 独立滚动，× 始终在右上角；点页面任意空白处或正文里非英文的文字都会关闭卡片（修复了原先检查 `.is-open` 类导致 Popover API 下不生效的问题，并用 `composedPath()` 判断点击是否落在卡片内），点另一个英文单词则切换到那个词。
- **启动图标**（已完成）：底色从深砖红改到高亮橙渐变都试过，最终取两者之间的暖陶土渐变 `#e07a3a → #d66534 → #c44e2f` + 白书页——够鲜明，又不和纸感明暗主题打架。页面 `.brand-mark`、`favicon.svg`、Android 启动图标（含 `<monochrome>` 层）与 iOS `AppIcon-1024.png` 全部出自 `app/scripts/make-icons.mjs` 的同一渐变；脚本会先校验 `index.html` 的渐变色与 `STOPS` 一致，不一致直接报错，`test-server.mjs` 另有「favicon 与页面品牌图标同渐变」断言。
- **触控反馈**（已完成）：`style.css` 全局 `-webkit-tap-highlight-color: transparent`，去掉 Android WebView 点按控件时的默认蓝灰色矩形；按钮自身的 `:active` 位移 / 缩放保留，键盘 `:focus-visible` 轮廓不变。
- **WebView 重载后的 SQLite 连接**（已完成，真机发现并修复）：页面跳转或重载后原生插件的连接仍在，而 JS 侧的句柄随旧上下文丢失，`createConnection` 报 `Connection shiye already exists`，`boot()` 回退内存存储，本次会话的写入不会落库。`SqliteStorage.init()` 现在先用原生 `checkConnectionsConsistency` 询问连接是否仍在，在则先 `closeConnection` 再重连（不再让 `createConnection` 失败——桥接会把失败调用打成 `console.error`）；真机验证：重载后控制台零错误，重载前后写入的数据都在 SQLite 里。
- **APK**：已按上述前端改动重新构建并安装到 Pixel 8（`app/out/shiye-0.1.0-debug.apk`，含 NeuTTS 后约 150 MB；不含 NeuTTS 资产时为 67 MB）；桌面 8081 服务已重启加载新代码。
- **三项反馈的交付**（顶栏仅图标 / iOS 底部抽屉定高 / 停止翻译中止上游请求，提交 `f33183b`）：iOS IPA 已重新构建（run 52655954357，`app/out/shiye-unsigned.ipa` 133,733,728 字节，校验 ALL PASS）；APK 已重建并安装到 Pixel 8，真机 67 项全过（设置 / 历史底部抽屉 702/816 px，顶栏 40×40 ×4 一行，数据已还原）；桌面 8081 服务已重启（新 PID 165304，设置仍为用户配置的 `openai` / `sensenova-6.8-flash-lite`）。
- **电子书阅读交付**（提交 `895e7a3`）：`reader/test-extract.mjs` 77 · `reader/test-server.mjs` 215 · `reader/tests/browser-test.mjs` 210 · `app/test-local-api.mjs` 110 · `app/test-browser.mjs` 90 全过；iOS IPA 已由 run 52696743827 重建并核对（`app/out/shiye-unsigned.ipa` 133,825,968 字节，`verify-ios-neutts.py` ALL PASS，包内含 `public/vendor/foliate-js/` 与电子书前端）；APK 已重建（`app/out/shiye-0.1.0-debug.apk` 157,099,244 字节，含 `assets/public/vendor/foliate-js/`）并安装到 Pixel 8，真机套件 83 项（含电子书 14 项）全过、手机数据已还原；桌面 8081 已直接提供新静态资源（`/books.js`、`/vendor/foliate-js/view.js` 均为 200 `text/javascript`）。
- **iOS 16.6 导入 EPUB 报 `Object.groupBy` 未定义**（已完成，用户真机反馈「无法导入 2-months-12000-arr.epub：undefined is not a function (near '...Object.groupBy...')」）：foliate-js 的 `epub.js` 解析 OPF 元数据时调用 `Object.groupBy` / `Map.groupBy`（Safari 17.4+ 才有），iOS 16.6 WebKit 没有。`reader/public/books.js` 顶部（动态加载 foliate 之前）加规范形状的降级实现（`Object.groupBy` 返回 null 原型对象、属性可枚举可写可配置，`Map.groupBy` 按 SameValueZero 分组，支持任意可迭代对象 / 数组式集合与 `(item, index)` 回调；原生存在时不覆盖）。测试：`app/test-browser.mjs` 用 `Page.addScriptToEvaluateOnNewDocument` 在页面脚本执行前删掉 `Object.groupBy` / `Map.groupBy`，整套 90 项（含 EPUB 导入 / 渲染 / 查词）都在无原生方法的 iOS 16.6 等价环境下通过，并新增 1 项降级断言；桌面 `browser-test.mjs` 删掉原生方法后重新 `import('/books.js?fallback-test=…')` 断言降级生效（210 项）。
- **电子书阅读与学习功能和网页阅读一致 + iOS 16.6 书页点词修复**（已完成，提交 `1f61ac7`、`b333fa9`；用户反馈「电子书不能只是嵌入阅读器，阅读与学习功能与网页阅读一致、页面显示一致」「iOS 16.6 上点击书页单词仍然没有翻译/查询」）：
  - 书页视图复用主阅读页的 `.reader-bar` 与 `.doc-head`：新增「朗读本章」（复用 `/api/tts` 与共享 `audio`/`waitEnded`，独立 `state.bookPlay`，翻章/关闭/切音色/查词发音时停止）、音色切换（`voiceButtons()` / `state.voiceMenuAnchor` 支持文章与书页两个按钮）、「词汇分类」（来源为当前章节 `currentClassifySource()` → `{kind:'book', title, lines}`，分类数据按章节重置，文案改为「本章 / 正文」，定位改为在书内查找 Range 后 `scrollToAnchor` 或 `getCFI` + `goTo`，书内保存生词 context 用书标题与 `book:<id>`）。
  - 书页排版与主题一致：`bookCss()` 读取 `--bg / --ink / --muted / --line / --accent / --font-serif`，iframe 内使用 serif 字体、1.75 行高、标题 / 链接 / 选区 / 高亮样式；`.book-stage` / `.book-loading` 背景改为 `var(--bg)`，`.book-toolbar` / `.book-head` 与主视图同款；`.reader-bar` / `.word-pop` / `.voice-menu` 的 `light-dark()` box-shadow 补前置回退。
  - iOS 16.6 书页查词：`rangeHitFromPoint(doc, x, y)` 在 `caretRangeFromPoint` / `caretPositionFromPoint` 返回元素容器或缺失时，用 `elementFromPoint` + TreeWalker 文本节点 / 字符 rect 命中扫描（`wordHitInElement`）；`attachBookWordLookup` 增加 `touchstart / touchmove / touchend` 长按（420 ms）与点按路径，`suppressClickUntil` 与 click 去重，保留 pointer 长按。`bookBlockElements` 对没有 `<p>` 的 EPUB 回退到叶子 `<div>`。
  - 交付：APK 已重建（`app/out/shiye-0.1.0-debug.apk` 157,099,244 字节，含最新 `app.bundle.js`）；iOS IPA 由 run 52730650105 重建（`app/out/shiye-unsigned.ipa` 133,830,973 字节，`verify-ios-neutts.py` ALL PASS，包内含新工具栏 / 朗读 / 分类 / 查词修复与 `Object.groupBy` 降级）。按用户要求未重复运行旧测试套件，仅做语法检查、构建与工件核对。
- **发现页扩充推荐源（参考 GitHub 订阅列表）**（已完成）：从 GitHub 上的 `plenaryapp/awesome-rss-feeds`、`timqian/chinese-independent-blogs`、`RSS-Renaissance/awesome-blogCN-feeds`、`xiangyugongzuoliu/awesome-rss-feeds-list` 汇总候选，逐一探测后保留近期有更新、可直连的源；「发现」从 6 类 34 源扩到 11 类 110 源（中文科技 8、中文独立博客 16、博客与效率 5、英文科技 12、编程与开发 14、思想与阅读 14、科学与自然 7、商业与产品 10、文化与视觉 14、游戏与漫画 6、生活与美食 4）。按用户要求不含新闻时政类订阅：移除原「新闻与调查」分类与 NPR News，The Markup 归入英文科技；另移除体验不好的 The Millions（偶发 403）、阮一峰（探测超时）、善用佳软（长期未更新）。「已订阅」列表改为默认折叠每个源的文章，点标题行展开 / 收起（记住本次会话的展开状态）。订阅与发现页面隐藏页脚，返回首页恢复。
- **书架与订阅页面（已订阅 / 发现）**（已完成）：电子书从弹窗改为独立「书架」页面（封面网格：导入时用 foliate `getCover()` 抽取封面并压成小 JPEG data URL 存入 IndexedDB meta，无封面时按书名生成渐变纸感封面；显示格式标签、阅读进度条、已读百分比与「最近在读」，支持拖入、删除、继续阅读）；订阅从弹窗改为独立「订阅」页面，分「已订阅」与「发现」两个标签；「发现」参考 Sip 的订阅列表整理为 6 类 34 个实测可访问源（中文科技 7、博客与效率 4、英文科技 7、思想与阅读 8、新闻与调查 2、文化与视觉 6），可按分类筛选、一键订阅，已订阅的按钮变为「已订阅」并计入分类计数；页脚只留首页。自建无头冒烟脚本 13 项全过。另修复：点「换一个链接」回首页后，阅读历史仍把旧文章标为「正在阅读」且点它无法重新进入（现在只有文章视图可见时才计为正在阅读，历史项可正常重新打开；自建回归检查 7 项全过）。
- **电子书上下滚动 / 首页致谢 / 推荐订阅源**（已完成）：电子书改为 foliate `flow="scrolled"` 上下滚动（去掉外框，与文章阅读一致；滚到章末自动加载下一章，`上一页/下一页`、方向键与 `[`/`]` 改为翻一屏；进度按实时滚动位置计算，不依赖 relocate 的 250ms 防抖；固定版式漫画仍翻页）；页脚致谢精简为两行并只在首页显示，文章与电子书页隐藏；订阅对话框新增 10 个可选推荐源（少数派、小众软件、机核、爱范儿、Solidot、虎嗅、Hacker News、Aeon、Nautilus、Simon Willison），点一下即订阅，已订阅的自动从推荐里移除。自建无头冒烟脚本 10 项全过。另修复 iOS 安全区下「跳到主要内容」skip-link 露出在左上角的问题（隐藏时同时计入 `--safe-top` 并加 `opacity: 0; pointer-events: none`）。iOS 真机反馈仍会露出一小块底色：改为标准的 1px 裁剪隐藏（`clip` + `clip-path: inset(50%)`、`overflow: hidden`、`opacity: 0`、放在 `-1px` 处），获得焦点时才恢复为顶部安全区内的按钮；裁剪盒即使 WebKit 忽略 transform/opacity 也不会绘制任何像素。
- **阅读界面交互优化（参考 Sip 设计思路，不复制代码）**（已完成）：文章与电子书共用「Aa 阅读设置」浮层（字号 85%–130%、行距 紧凑/适中/宽松、版心 窄/标准/宽、双语/仅原文/仅译文、浅色/深色、专注模式、重置；设置存 `localStorage` `shiye-reading`，书页 iframe 同步字号与行距）；新增顶部阅读进度细条与右下角回到顶部百分比按钮；专注模式（`F` / Aa 面板开关，隐藏顶栏、标题与页脚，`Esc` 退出）；快捷键 空格 播放/停止、`[` `]` 电子书翻页；电子书点击左右边缘翻页、手机端标题与工具栏紧凑化以放大正文区；单词卡可拖动标题栏（拖过后不再跟随锚点）；生词本支持搜索与最近/字母排序。交付：仅做 `node --check`、构建、自建无头冒烟脚本（Aa / 专注 / 进度 / 生词搜索 18 项全过）与工件核对，未重跑旧测试套件。
- **离线翻译（TinyTranslate）与「问文章」对话**（已完成，2026-12-31）：① 设置新增 `translateEngine: 'llm' | 'offline'`（不改 `provider`）；离线时 `/api/read {offline:true}` 只抓正文，前端 `reader/public/tt-worker.js`（经典 Worker）加载 `tt/` 下的 TinyTranslate WASM（优先 SIMD `tinytranslate.wasm`，旧 WebView 回退 scalar）与 zh→en 5 个 pack（`reader/scripts/fetch-tinytranslate.mjs` 下载约 47 MB，已 gitignore；`app/scripts/build.mjs` 复制进 `dist/tt` 并写入 NOTICE；iOS workflow 构建前下载），逐行翻译并显示进度，结果按 URL 缓存到 `localStorage` `shiye-offline-cache-v1`（最近 12 篇，只把完整译文当缓存命中）；实测 Node：SIMD 单句约 0.08–0.36 s，scalar 约 0.7–3.9 s。② 新增 `/api/chat`（`reader/lib/chat.js` + `app/src/core/chat.js` + 本地 API 路由）：页面把当前文章（`doc.lines` + 英文译文，约 9000 字）或电子书当前章节拼成 `context`，服务端拼系统提示与最近 24 轮对话，OpenAI 兼容走 SSE / Ollama 走 NDJSON 流式返回 `meta / delta / done / error`，无对话模型时提示去设置；前端文章阅读栏与书页工具栏新增「问文章」按钮和 `chat-dialog`（建议问题、流式回答、停止、复制、朗读、失败重试、清空、安全 Markdown-lite 渲染、XSS 转义），对话历史按文章 / 书章节存 `localStorage` `shiye-chat-v1`（最多 30 篇）；App 端因 CapacitorHttp 不支持流式，服务端本地 API 取回后一次发出 delta，界面逻辑一致。最小验证：mock OpenAI SSE 端到端 `/api/chat`（3 个 delta + done）、`/api/read offline` meta/doc、Node 直接运行 Worker 脚本验证 SIMD 加载与翻译、ID 引用与重复检查；未重跑旧测试套件。
- **桌面版回归修复**（早前）：`reader/tests/browser-test.mjs` 有 6 项写死了某次模型译文里的词与统计（模型每次输出不同），已改为从当前译文与 API 结果推导断言；设置里 Ollama 地址输入框由 `type=url` 改为 `type=text`（服务端归一化），输入 `192.168.1.10:11434` 不再被浏览器表单校验拦下。
- **真机发现并修复的问题**（早前）：未翻译成英文的行（如中文作者名「拾页」）在 App 里合成失败（502「没有可朗读的内容」），朗读会中断。改为返回 10 ms 静音（与桌面引擎一致），朗读跳过该行继续；`test-browser.mjs` 与 `test-device.mjs` 各加一条回归断言。
- **Android**：`cap add android` → 镜像 init 脚本、wrapper `-bin` + 60 s 超时、`gradle.properties` 路径检查放行、清单 `usesCleartextTraffic`、图标（`make-icons.mjs`）→ `assembleDebug` 成功。Gradle 9.8.2 发行包已下载并通过官方 sha256 校验（`services.gradle.org` 对 Java 下载器超时，用 curl 从腾讯镜像取同校验文件）。
- **iOS**：`cap add ios --packagemanager SPM` 在 Windows 上于创建符号链接处失败（需管理员/开发者模式），`ios/` 工程已生成，`Info.plist`（ATS 例外、局域网用途）与 AppIcon 已写好；SPM 链接与编译由 `.github/workflows/ios-ipa.yml` 在 macOS 上完成。
- **设备测试**：`test-device.mjs` 通过 `adb reverse` 把手机的 `127.0.0.1:11434` 与 `127.0.0.1:9467`（测试文章）指到电脑，用 CDP 驱动已安装的 App；截图在 `app/out/device/`。默认选 USB 连接的真机（Pixel 8），`--serial=` 或 `ANDROID_SERIAL` 可指定；模拟器仅作备选。真机实测中应用启动时的 Ollama 探测早于 `adb reverse` 建立，脚本现在先设转发再重启应用。

## 9. 测试策略与基线

| 套件 | 覆盖 | 运行 |
|---|---|---|
| `reader/test-extract.mjs` | 抓取 / 正文抽取管线（reader 与 App 共用 `reader/lib/extract-core.js`）：辅助函数、拦截页识别、微信 / JSON-LD / 容器 / 密度回退、备选 URL 与移动 UA 重试（本地夹具 + 桩 fetch，不访问外网） | `node reader/test-extract.mjs` |
| `reader/test-server.mjs` | 桌面服务端全部路由（mock 模型，不依赖 Ollama） | `node reader/test-server.mjs` |
| `reader/tests/browser-test.mjs` | 桌面版界面端到端（需 8081 服务 + Ollama） | `node reader/tests/browser-test.mjs` |
| `app/test-local-api.mjs` | App 本地 API；桌面服务在线时逐字段比对响应 | `cd app && npm run test:api` |
| `app/test-browser.mjs` | 真实 `dist/` 在 headless Chrome 里的全流程（桥接、词典、设置含学习难度、抓取 + 分批懒翻译与滚动续翻、阅读历史、订阅抽屉（发现 / 打开条目 / 刷新 / 删除）、docsify 目录抽屉、电子书书架与阅读（bundled foliate-js、EPUB 清洗、点词查离线词典、目录 / 翻页 / 进度恢复）、音色自定义菜单、词卡固定头部与点空白关闭、生词本、收藏、分类、TTS、朗读） | `cd app && npm run build && npm run test:browser` |
| `app/test-device.mjs` | 真机 / 模拟器上的已安装 App：原生网络栈、分批懒翻译（首批 10 行、滚动续翻、停止后点哨兵继续）、订阅（原生网络栈抓取订阅源、点条目标记已读并打开文章、未读徽标）、SQLite 持久化（生词本、收藏、设置、学习难度、阅读历史、订阅与已读标记、译文缓存）、电子书（书架底部抽屉、注入 EPUB 导入 IndexedDB、bundled foliate-js 渲染与脚本清洗、`?book=`、点词查离线词典并定位在视口内、目录跳章、翻页、返回保存与重开恢复进度、只删除测试书）、WebView 内的 TTS worker、NeuTTS 原生合成（`arm64-v8a` 设备：插件状态 + Amelia / Wei 各一段 WAV；其他 ABI 跳过）、朗读、单行朗读栏、音色自定义菜单、阅读历史弹窗、无控制台错误 | `cd app && npm run test:device` |

保留端口：抓取管线测试 9468、桌面服务端测试 9460（主）/ 9461–9464（子进程，被占用时自动顺延）、桌面浏览器 9444/9455/9456/9445、App 浏览器 9465/9466/9446、设备测试 9467/9222。Ollama 未运行时，`test-local-api.mjs` 会跳过 4 项依赖模型的用例。

## 10. 后续可选

- 生词本 / 收藏导出（CSV / Anki）。
- TTS 音频 LRU 缓存（目前只在内存）。
- 打包 `heart` 的 v2 模型（体积换音色多样性）。
- 手机本地小模型（llama.cpp Android，方案 B：不依赖电脑上的 Ollama）。
- **愿望清单**：
  - ✅ **离线翻译**（已实现，2026-12-31）：`dkaraush/tinytranslate`（Apache-2.0，WASM）作为可选离线翻译引擎（设置 → 文章翻译引擎 → 离线 TinyTranslate），zh→en 首方向约 45.5 MiB，SIMD 优先 + scalar 回退；默认仍是大模型，离线边界只覆盖文章翻译。
  - ⏳ **本地语音输入**（下一阶段）：参考 `dkaraush/tinyasr`（Apache-2.0，WASM 约 0.9 MB，中文 35.5 MiB / 英文 31.9 MiB 模型，75 语言，带 Silero VAD、标点、词级时间戳、语言识别，单线程 WASM 约 65× 实时）做「按住说话 → 离线转文字 → 填入提问框」；Android 需 `RECORD_AUDIO` 与 WebView 授权，iOS 需 `NSMicrophoneUsageDescription` 与 WKWebView 媒体捕获授权，需真机验证。
  - ✅ **文章对话聊天机器人**（已实现，2026-12-31）：文章页 / 书页「问文章」入口，`/api/chat` 流式回答，聊天记录本地保存，回答可用现有 TTS 朗读；语音输入待接 tinyasr。离线边界：翻译与 ASR 可完全离线，问答仍需 LLM（电脑 Ollama 或云端）。
