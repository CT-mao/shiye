# 拾页 Shiyé

把任意中英文网页变成**逐行中英对照**的阅读页，然后**一键用英文朗读**；点一下不认识的单词，就能**查词、加入生词本、生成例句**，还能按**词根词缀分类学习**。离线词典（14,617 词 / 31,284 例句 / 37,162 短语）、词根词缀库（cigen 375 个词素）、TTS 引擎（mesm-tts：Heart v3 + 9 个 Phonon 音色）随包提供。另支持 **RSS / Atom 订阅**、**docsify 目录**和**电子书阅读**（foliate-js，EPUB / MOBI / AZW3 / FB2 / CBZ）。

仓库包含两个端，共用同一套前端（`reader/public/app.js`）：

| 目录 | 内容 |
| --- | --- |
| [`reader/`](reader/README.md) | 桌面版：Node 服务 + 浏览器页面。抓正文（webxtract）→ 逐行翻成英文（Ollama `maternion/hy-mt2:1.8b` 或任意 OpenAI 兼容接口）→ 朗读 → 查词 / 生词本 / 例句 / 收藏 / 词根词缀分类 / 订阅 / docsify 目录 / 电子书。 |
| [`app/`](app/README.md) | 手机 App（Capacitor 9，Android / iOS）。复用同一套页面，本地 API + SQLite，分批懒翻译，带 NeuTTS Mini 1 原生语音与电子书书架。仅自用，不追求上架。 |
| [`mesm-tts/`](mesm-tts/README-DEPLOY.md) | 本地 TTS 引擎与音色包（约 71 MB，不进仓库，用 `node mesm-tts/fetch-web.mjs` 下载）。 |
| `.github/workflows/` | `ios-ipa.yml`：在 macOS runner 上构建未签名 IPA（Artifact `shiye-unsigned-ipa`，支持 iOS 16+）。 |

## 快速开始（桌面版）

需要 Node 22+（构建 App 需 24+）、本机 [Ollama](https://ollama.com/)（或任意 OpenAI 兼容接口）。

```bash
npm ci
node mesm-tts/fetch-web.mjs             # 下载 TTS 引擎与音色包
ollama pull maternion/hy-mt2:1.8b       # 翻译模型（默认）
ollama pull qwen3.5                     # 例句模型（可选）
node reader/server.mjs --port 8081      # 打开 http://localhost:8081/
```

`reader/data/` 下的 `settings.json`（含 API Key）、生词本、收藏、历史、订阅与 `reader/cache/` 都是本机数据，已在 `.gitignore` 中排除。

## 手机 App

```bash
cd app
npm ci
npm run build            # 产出 dist/（约 72 MB）
npm run test:api         # 110 项
npm run test:browser     # 90 项（需 Ollama 在线）
npm run apk              # Android：debug 签名 APK（约 150 MB）
npm run test:device      # 真机冒烟（需 adb 与已安装的 App；开测前快照、结束后还原手机数据）
```

- **iOS** 不能在 Windows 上编译：推送或手动触发 Actions 的 **iOS unsigned IPA**，下载 Artifact 后用巨魔（TrollStore）/ Sideloadly 安装。
- **NeuTTS 原生语音**的原生库与模型不进公开仓库，由 [CT-mao/shiye-neutts-android](https://github.com/CT-mao/shiye-neutts-android) 构建并发布，公开仓库的 iOS 构建用 secret `NEUTTS_TOKEN` 取回；详见 [`app/native/README.md`](app/native/README.md)。
- 手机翻译走电脑上的 Ollama（USB：`adb reverse tcp:11434 tcp:11434`）或 OpenAI 兼容接口。

## 测试

| 命令 | 范围 | 项数 |
| --- | --- | --- |
| `node reader/test-extract.mjs` | 抓取 / 正文抽取管线（本地夹具） | 77 |
| `node reader/test-server.mjs` | 桌面服务全部路由 | 215 |
| `node reader/tests/browser-test.mjs` | 桌面版 headless Chrome 全流程 | 210 |
| `npm --prefix app run test:api` | App 进程内本地 API | 110 |
| `npm --prefix app run test:browser` | App `dist/` headless Chrome 全流程 | 90 |
| `npm --prefix app run test:device` | 真机（Pixel 8 上 83 项；非 arm64 设备 80 项） | 83 |

各套件会自己起所需端口（被占用时自动顺延）；设备测试会重启 App，测试期间不要操作手机。

## 许可与署名

第三方内容保留各自许可，详见各目录 README 与 `dist/NOTICE.txt`：

- 离线词典：[KyleBing/english-vocabulary](https://github.com/KyleBing/english-vocabulary)（BSD-3-Clause）
- 词根词缀：[CT-mao/cigen](https://github.com/CT-mao/cigen)（MIT）
- 正文抽取：[webxtract](https://github.com/taehnkim/webxtract)（MIT）
- RSS / Atom 解析：[feedsmith](https://github.com/macieklamberski/feedsmith)（MIT，依赖 entities BSD-2-Clause、fast-xml-parser MIT、strnum MIT）
- 电子书引擎：[foliate-js](https://github.com/johnfactotum/foliate-js)（MIT，自带 zip.js BSD-3-Clause、fflate MIT）
- TTS：[mesmertech/mesm-tts](https://huggingface.co/mesmertech/mesm-tts)、eSpeak NG（GPL-3.0-or-later）/ phonemizer（Apache-2.0）
- NeuTTS Mini 1：[neuphonic/neutts-mini-1](https://huggingface.co/neuphonic/neutts-mini-1)（NeuTTS Open License 1.1，遥测关闭）
- 框架：Capacitor、@capacitor-community/sqlite（MIT）
