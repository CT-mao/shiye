# 拾页 Shiyé · 手机 App（Android / iOS）

把网页版「拾页」（`../reader`）装进手机：抓取 → 逐行翻成英文（分批懒翻译，每次 10 行，可停止并续翻）→ 朗读 → 查词 / 例句 / 生词本 / 收藏 / 词根词缀分类 → 订阅 / docsify 目录 / 电子书阅读。**仅自用**，不追求上架与签名公证。

规划、架构与数据模型见 [PLAN.md](PLAN.md)。

```
app/
├─ src/                 App 运行时：main / bridge / local-api / boot / storage-sqlite / platform / assets
│  ├─ core/             与 reader/lib 对应的浏览器版：settings translate words extract dict roots read config tts subscriptions
│  └─ tts/              worker.js + espeak.mjs
├─ vendor/              phonemizer-1.2.1.js（见 vendor/README.md）
├─ scripts/             build.mjs / android-build.mjs / make-icons.mjs / ios-prepare.mjs
├─ native/              NeuTTS Mini 1 原生封装（见 native/README.md）
├─ test-local-api.mjs   本地 API 测试（110 项）
├─ test-browser.mjs     dist/ headless Chrome 全流程（90 项）
├─ test-device.mjs      真机测试（83 项）
├─ android/ · ios/      Capacitor 工程
└─ dist/                构建产物（约 72 MB）
```

## 前置与命令

| 用途 | 需要 |
| --- | --- |
| 构建 / 测试 | Node 24+、Chrome（可用 `CHROME` 指定） |
| Android | JDK 21、Android SDK 37 |
| 翻译 / 例句 | 电脑上的 Ollama（`maternion/hy-mt2:1.8b`、可选 `qwen3.5`）或 OpenAI 兼容接口 |
| iOS | macOS + Xcode，或 GitHub Actions |

```powershell
cd app
npm ci
npm run build          # 产出 dist/
npm run test:api       # 110 项
npm run test:browser   # 90 项（需 Ollama 在线）
```

抓取、订阅等纯函数直接复用 `../reader/lib/`；电子书复用 `../reader/public/books.js`，`build.mjs` 把 `foliate-js` 原样复制到 `dist/vendor/foliate-js/`（运行时动态加载），书库存在 WebView 的 IndexedDB `shiye-books`。抓取管线测试在根目录 `node reader/test-extract.mjs`（77 项）。

## Android

```powershell
npm run apk            # build → cap sync android → assembleDebug
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
adb reverse tcp:11434 tcp:11434    # 手机里的 127.0.0.1:11434 → 电脑上的 Ollama
adb shell am start -n com.shiye.reader/.MainActivity
```

产物约 150 MB（含 NeuTTS 模型与数据 89 MB），调试签名，包名 `com.shiye.reader`，minSdk 26；副本在 `app/out/shiye-0.1.0-debug.apk`。`adb reverse` 在拔线后失效，不想用 USB 时在 App 设置里填电脑的局域网 Ollama 地址（`OLLAMA_HOST=0.0.0.0`，防火墙放行 11434），或切到 OpenAI 兼容接口。

`android/` 工程由 `cap add android` 生成，已做以下改动（重新生成后需恢复）：wrapper 用 `-bin` 包并放宽超时、`mirrors.init.gradle` 走 aliyun 镜像、`android.overridePathCheck=true`、清单 `usesCleartextTraffic="true"`、启动图标为暖陶土渐变 `#e07a3a → #d66534 → #c44e2f` + 白书页。

## 真机测试

```powershell
adb reverse tcp:11434 tcp:11434
npm run test:device    # 可选：-- --serial=<序列号> --no-restart
```

脚本用 CDP 驱动已安装的 App，覆盖桥接、设置、懒翻译、订阅、阅读历史、朗读 / TTS / NeuTTS、单词卡、电子书与 SQLite 持久化。开测前会快照并清空生词本 / 收藏，结束后原样还原并删掉测试数据；**测试期间不要操作手机**。多设备用 `--serial=` 或 `ANDROID_SERIAL` 指定。Pixel 8（Android 14 / WebView 158）83 项全过。

## iOS

不能在 Windows 上编译：推送或手动触发 Actions 的 **iOS unsigned IPA**（`macos-15-intel`，`CODE_SIGNING_ALLOWED=NO`，ad-hoc 签名，Artifact `shiye-unsigned-ipa`，约 127 MB），下载后用巨魔（TrollStore）/ Sideloadly 安装。也可在 macOS 上 `npx cap sync ios && node scripts/ios-prepare.mjs` 后用 Xcode 构建。

- 支持 **iOS 16+**：`ios-prepare.mjs` 幂等补 `-weak_framework SwiftUICore`、`Info.plist`（ATS 例外与局域网用途）、AppIcon 与 NeuTTS 链接；`style.css` 对 `light-dark()`、Popover API、底部抽屉高度等做了 iOS 16.6 WebKit 的回退。
- **NeuTTS Mini 1**：5 个音色（`neu-amelia`、`neu-oscar`、`neu-wei`、`neu-mei`、`neu-hao`），`NeuTTS.xcframework` 与模型由私有仓库 `CT-mao/shiye-neutts-android` 的 release `ios-assets` 提供（遥测关闭）；缺框架时自动跳过，只剩 10 个内置音色。

## 已知限制

- iOS 只有 ad-hoc 签名，非巨魔设备需自行重签；本机无法编译。
- NeuTTS 仅 Android `arm64-v8a`，单次最多 30 秒，无语速参数。
- 生词本、收藏、设置、历史、订阅、译文缓存存 SQLite；分类进度、主题、阅读设置（字号 / 行距 / 版心 / 显示）存 `localStorage`；电子书库存 IndexedDB `shiye-books`——清除应用数据都会丢。
- 订阅不会后台定时刷新；电子书不支持 PDF / DRM / 批注，书页内暂无逐行中英对照；iOS 16.6 书页查词不高亮单词。
- 真机连 Ollama 需手动填地址；译文缓存不设上限。

## 许可与署名

打包内容与第三方许可见 `dist/NOTICE.txt`、`vendor/README.md` 与 `native/README.md`：KyleBing/english-vocabulary（BSD-3-Clause）、cigen（MIT）、webxtract（MIT）、feedsmith（MIT）、foliate-js（MIT，随 `dist/vendor/foliate-js/` 分发，自带 zip.js BSD-3-Clause、fflate MIT）、mesm-tts、phonemizer（Apache-2.0）/ eSpeak NG（GPL-3.0-or-later）、NeuTTS Mini 1（NeuTTS Open License 1.1）、Capacitor 与 @capacitor-community/sqlite（MIT）。
