# 拾页 Shiyé

把任意中英文网页变成**逐行中英对照**的阅读页，然后**一键用英文朗读**；点一下不认识的单词，就能**查词、加入生词本、生成例句**，还能按**词根词缀分类学习**。全部离线：离线词典（14,617 词 / 31,284 例句 / 37,162 短语）、词根词缀库（cigen 375 个词素）、打包在应用里的 TTS 引擎（mesm-tts：Heart v3 + 9 个 Phonon 音色）。另外可以**订阅 RSS / Atom**（输入网站地址自动发现订阅源，带未读徽标），读 **docsify 文档站**时页面顶部多一个「目录」按钮，按 `_sidebar.md` 列出全部章节；顶栏书本图标打开**电子书**书架，导入本机 EPUB / MOBI / AZW3 / FB2 / CBZ 等电子书在拾页里翻页阅读（foliate-js 引擎），书页里点词同样查离线词典、加生词本，进度自动记住。

仓库包含两个端，共用同一套前端（`reader/public/app.js`）：

| 目录 | 内容 |
| --- | --- |
| [`reader/`](reader/README.md) | 桌面版：Node 服务（`server.mjs`）+ 浏览器页面。输入链接 → 抓正文（webxtract）→ 逐行翻成英文（Ollama `maternion/hy-mt2:1.8b` 或任意 OpenAI 兼容接口）→ 边翻边显示 → 朗读 → 查词 / 生词本 / 例句 / 收藏 / 词根词缀分类 / RSS 订阅 / docsify 目录 / 电子书阅读。 |
| [`app/`](app/README.md) | 手机 App（Capacitor 9）：Android / iOS。复用同一套页面，`/api/*` 由进程内 `local-api.js` 处理，数据存 SQLite；**分批懒翻译**（每次 10 行，滚到底部自动续翻，可停止并从断点继续）；Android 与 iOS 都带 **NeuTTS Mini 1** 原生神经语音（`app/native/`，Amelia / Oscar / Wei / Mei / Hao 五个音色）；同样带电子书书架（书库在 WebView IndexedDB，foliate-js 随 `dist/vendor/` 分发）。仅自用，不追求上架。 |
| [`mesm-tts/`](mesm-tts/README-DEPLOY.md) | 本地 TTS 引擎与音色包（[mesmertech/mesm-tts](https://huggingface.co/mesmertech/mesm-tts) 的 `web/` 整包，约 71 MB，**不进仓库**，用 `node mesm-tts/fetch-web.mjs` 下载）。 |
| `.github/workflows/` | `ios-ipa.yml`：在 macOS runner（`macos-15-intel`）上下载 TTS 引擎、构建并产出未签名 IPA（Artifact `shiye-unsigned-ipa`，含 NeuTTS 语音约 127 MB，支持 iOS 16+，自行用 Sideloadly / AltStore 重签或巨魔 TrollStore 安装）。 |

## 快速开始（桌面版）

需要 Node 22+（构建手机 App 需 24+，Capacitor CLI 9 的要求）、本机 [Ollama](https://ollama.com/)（或任意 OpenAI 兼容接口）。

```bash
npm ci                                  # 安装根依赖（webxtract、feedsmith）
node mesm-tts/fetch-web.mjs             # 下载 TTS 引擎与音色包（约 71 MB，进 mesm-tts/web/ 与 voices.json）
ollama pull maternion/hy-mt2:1.8b       # 翻译模型（默认；可选更大模型）
ollama pull qwen3.5                     # 例句模型（可选）
cp reader/data/settings.example.json reader/data/settings.json   # 可选：改模型来源（Ollama / OpenAI 兼容）
node reader/server.mjs --port 8081      # 打开 http://localhost:8081/
```

`reader/data/settings.json`（含 API Key）、生词本、收藏、历史、订阅（`subscriptions.json`）与 `reader/cache/` 都是本机数据，已在 `.gitignore` 中排除。翻译、查词与例句回退也可以直接在页面右上角「模型设置」里切换。

## 手机 App

```bash
cd app
npm ci
npm run build            # 产出 dist/（esbuild 打包 + 词典 + 词根 + TTS 引擎，约 72 MB）
npm run test:api         # 110 项：进程内本地 API
npm run test:browser     # 89 项：headless Chrome 跑真实 dist/
```

- **Android**（Windows / macOS / Linux，需要 JDK 21 + Android SDK 37）：`npm run apk` → `app/android/app/build/outputs/apk/debug/app-debug.apk`（约 150 MB）；真机自动化冒烟 `npm run test:device`（需 `adb` 与一台连接线、已安装 App 的 Android 手机，测试前快照并还原手机数据）。
- **iOS**：不能在 Windows 上编译。推送或手动触发 Actions 的 **iOS unsigned IPA**，下载 Artifact 后自行签名安装；或在 macOS 上 `npm run ios:sync && npm run ios:prepare` 后用 Xcode 构建。
- **NeuTTS 原生语音（Android / iOS）**：`libneutts.so` / `libneuttsjni.so` / `NeuTTS.xcframework` 与 78 MB 的 GGUF 模型不进公开仓库，由 [CT-mao/shiye-neutts-android](https://github.com/CT-mao/shiye-neutts-android) 的 Actions 构建（遥测关闭）并发布在该仓库的 release `ios-assets`；公开仓库的 iOS 构建用 secret `NEUTTS_TOKEN` 取回框架与模型。放置位置与构建说明见 [`app/native/README.md`](app/native/README.md)。桌面版不需要它们。
- 手机翻译走电脑上的 Ollama（USB：`adb reverse tcp:11434 tcp:11434`）或 OpenAI 兼容接口；App 内不含翻译模型。

## 测试

| 命令 | 范围 | 项数 |
| --- | --- | --- |
| `node reader/test-extract.mjs` | 抓取 / 正文抽取管线：辅助函数、挑战页与登录页识别、微信 / JSON-LD / 容器 / 密度回退、备选 URL 与移动 UA 重试、docsify 路由与侧栏解析（本地夹具，不访问外网） | 77 |
| `node reader/test-server.mjs` | 桌面服务：抓取、翻译流、懒翻译、词典、词根、TTS、设置、历史、订阅、docsify 目录 | 215 |
| `node reader/tests/browser-test.mjs` | 桌面版 headless Chrome 全流程（含电子书书架、foliate-js 渲染、书页查词、目录与进度恢复） | 209 |
| `npm --prefix app run test:api` | App 进程内本地 API（Node，含订阅与 docsify 目录） | 110 |
| `npm --prefix app run test:browser` | App `dist/` headless Chrome 全流程（含订阅抽屉、目录抽屉、电子书书架与阅读） | 89 |
| `npm --prefix app run test:device` | 真机：SQLite、原生网络栈、订阅、WebView 内 TTS、NeuTTS 原生合成、电子书（Pixel 8 上 83 项；非 arm64 设备 80 项） | 83 |

各套件会自己起所需端口（9460–9468 等，被占用时自动顺延）；设备测试会重启 App，测试期间不要操作手机。

## 许可与署名

第三方内容保留各自许可，详见 [`app/README.md`](app/README.md)、[`reader/README.md`](reader/README.md) 与 [`app/native/README.md`](app/native/README.md)：

- 离线词典：[KyleBing/english-vocabulary](https://github.com/KyleBing/english-vocabulary)（BSD-3-Clause）
- 词根词缀：[CT-mao/cigen](https://github.com/CT-mao/cigen)（MIT）
- 正文抽取：[webxtract](https://github.com/taehnkim/webxtract)（MIT）
- RSS / Atom 解析：[feedsmith](https://github.com/macieklamberski/feedsmith) 3.1.0（MIT，Copyright (c) Maciej Lamberski；依赖 entities 7.0.1 BSD-2-Clause、fast-xml-parser 5.12.2 MIT、strnum MIT）
- 电子书阅读引擎：[foliate-js](https://github.com/johnfactotum/foliate-js)（MIT，Copyright (c) John Factotum；随 `reader/public/vendor/foliate-js/` 与 App `dist/vendor/foliate-js/` 原样分发，自带 zip.js BSD-3-Clause、fflate MIT，保留 `LICENSE`）
- TTS 引擎与音色：[mesmertech/mesm-tts](https://huggingface.co/mesmertech/mesm-tts)（见其模型卡与 `mesm-tts/web/` 内许可）；eSpeak NG（GPL-3.0-or-later）/ phonemizer（Apache-2.0）
- NeuTTS Mini 1（Android / iOS）：[neuphonic/neutts-mini-1](https://huggingface.co/neuphonic/neutts-mini-1)，NeuTTS Open License 1.1（Android 随 APK 的 `assets/neutts/`、iOS 随 `NeuTTS.framework` 附带 `LICENSE`、`THIRD_PARTY_NOTICES.md` 与 `licenses/`；遥测已关闭）
- 框架：Capacitor（MIT）、@capacitor-community/sqlite（MIT）
