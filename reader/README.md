# 拾页 Shiyé · 桌面版

把网页变成**逐行中英对照**的阅读页，一键朗读英文；点词查离线词典 / 加生词本 / 生成例句；按词根词缀分类学习；另有 RSS / Atom 订阅、docsify 目录和电子书阅读。

- **翻译**：默认本机 Ollama `maternion/hy-mt2:1.8b`，可在「模型设置」切到任意 OpenAI 兼容接口。
- **查词 / 例句**：优先离线词典（14,617 词 / 31,284 例句 / 37,162 短语），未收录或用尽后再调用模型。
- **离线**：词根词缀（cigen 375 个词素）、语音（mesm-tts，Heart v3 + 9 个 Phonon 音色）、电子书（foliate-js）均不需要联网。
- **离线翻译**：设置 → 模型设置 → 文章翻译引擎可选「离线 TinyTranslate」（Apache-2.0，WASM，中译英），首次使用时加载约 47 MB 模型（`reader/public/tt/`，由 `node reader/scripts/fetch-tinytranslate.mjs` 下载），翻译结果按文章缓存在浏览器本地；查词例句与「问文章」仍走大模型。
- **问文章**：文章页与电子书页的「问文章」按钮打开对话面板，把当前文章（或章节）的中英对照内容作为上下文，经 `/api/chat` 流式回答；支持建议问题、停止、复制、朗读、失败重试、清空，对话按文章存在 `localStorage`。
- **电子书**：顶栏书本图标打开书架页面（封面网格、阅读进度、最近在读、导入 / 拖入 / 删除），支持 EPUB / MOBI / AZW3 / FB2 / CBZ；阅读页与主界面同一套纸感主题与工具栏，书页里点词可查离线词典、词根词缀、例句、收藏并加入生词本，支持朗读本章、词汇分类学习，进度自动保存。

## 启动

需要 Node 22+、本机 [Ollama](https://ollama.com/)（或 OpenAI 兼容接口）、同级目录 `../mesm-tts`（缺失时语音不可用，其余照常）。

```powershell
npm ci
node mesm-tts/fetch-web.mjs
node reader/scripts/fetch-tinytranslate.mjs   # 可选：离线翻译模型（约 47 MB）
ollama pull maternion/hy-mt2:1.8b     # 翻译模型
ollama pull qwen3.5                   # 例句模型（可选）
node reader/server.mjs --port 8081    # http://localhost:8081/
```

可选环境变量：`SHIYE_CHAT_MODEL`（例句模型）、`OLLAMA_URL` / `OLLAMA_MODEL`、`SHIYE_DATA_DIR`（运行时数据目录）。设置与 API Key 只存在 `reader/data/settings.json`，Key 不回传浏览器、不写日志。

## 用法

1. **输入链接**：正文边翻边显示，每次 10 行，滚到已翻末尾自动续翻；可随时「停止翻译」并从断点继续。`?url=...` 可深链。
2. **朗读**：一键阅读从头连播，当前行高亮；没有英文的行自动跳过；音色在朗读栏切换。
3. **查词**：点词或触屏长按弹出单词卡（音标、释义、短语、例句、词根词缀），可朗读、加入生词本、生成例句、收藏例句。查词只认英文单词。
4. **生词本**：顶栏图标按钮，含「生词」「收藏例句」两个标签页；生词可搜索、按最近添加或字母顺序排序。
5. **词汇分类**：按词根词缀分组译文中的单词，含词根词缀库、闪卡复习、随堂小测（掌握状态存 `localStorage`）。
6. **设置**：两个标签页——模型设置（Ollama / OpenAI 兼容、关闭思考、流式输出）与学习难度（不限 / 初中 / 高中 / 四级 / 六级 / 考研 / 托福 / SAT）。
7. **阅读历史**：点左上角书页图标打开，最多 100 条，与译文缓存分开。
8. **订阅**：顶栏订阅图标打开独立页面，分「已订阅」和「发现」两个标签；「已订阅」输入 RSS / Atom 地址或网站地址（自动发现），未读徽标显示在顶栏，条目点开即进入阅读流程；「发现」内置 11 类 110 个实测可访问的推荐源（中文科技、中文独立博客、博客与效率、英文科技、编程与开发、思想与阅读、科学与自然、商业与产品、文化与视觉、游戏与漫画、生活与美食，不含新闻时政类），可按分类筛选并一键订阅，已订阅的标为「已订阅」；「已订阅」列表默认折叠每个源的文章，点标题行展开 / 收起。
9. **目录**：读 docsify 站点时标题栏出现「目录 N」，按 `_sidebar.md` 列出章节。
10. **电子书**：顶栏书本图标打开书架页面，封面网格显示阅读进度与最近在读，可点选或拖入文件；阅读视图与网页阅读一致（点词查词 / 生词本 / 例句 / 收藏 / 词根词缀、朗读本章与音色切换、词汇分类），正文与文章一样上下滚动，读完一章自动接下一章（固定版式漫画仍翻页）；支持目录、进度滑块、`←` / `→` / `[` / `]` 键与 `?book=` 恢复。
11. **阅读体验**：朗读栏的 Aa 打开阅读设置——字号、行距、版心、双语 / 仅原文 / 仅译文、浅色 / 深色、专注模式（隐藏顶栏与标题）；顶部细进度条与右下角回到顶部百分比；快捷键 空格 播放、`F` 专注、`Esc` 退出。设置存 `localStorage`，文章与电子书共用。
12. **问文章**：朗读栏的「问文章」打开对话面板（电子书在书页工具栏），围绕当前文章 / 章节提问；回答流式显示，可复制、朗读、重试、清空；历史按文章保存在 `localStorage`。需要配置对话模型（Ollama 通用模型如 qwen3.5，或 OpenAI 兼容接口，可在设置里单独填对话模型）。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/read` | `{url, model?, refresh?, from?, count?, offline?}` → NDJSON 流（`meta` / `title` / `progress` / `line` / `done` / `error`）；`from` 续翻、`count` 批大小（默认 10）；`offline:true` 只抓正文，由页面用 TinyTranslate 本地翻译 |
| POST | `/api/chat` | `{title?, url?, context, messages:[{role, content}]}` → NDJSON 流（`meta` / `delta` / `done` / `error`）；用 `chatModel`（回退 `translateModel`）或 Ollama 通用对话模型流式回答 |
| GET/POST | `/api/tts` | `{text, voice?, model?, speed?}` → WAV |
| POST | `/api/word` | 查词：离线词典优先，未收录再走模型；`dictOnly` 只查词典 |
| POST | `/api/examples` | 例句：词典例句优先（每批 3 条），用尽后由对话模型续写 |
| GET/POST/DELETE | `/api/vocab` | 生词本 |
| GET/POST/DELETE | `/api/favorites` | 收藏例句（不含原文） |
| GET | `/api/roots/library`、`/api/roots/lookup?word=` | 词根词缀库 / 拆解 |
| POST | `/api/roots/classify` | `{title?, lines}` → 按词根词缀分组 |
| GET/DELETE | `/api/history` | 阅读历史（最多 100 条） |
| GET/POST/DELETE | `/api/subscriptions` | 订阅源；另有 `/refresh`、`/read` |
| GET/POST | `/api/settings`、`/api/settings/test` | 模型设置 / 测试连接（永不返回明文 Key） |
| GET | `/api/config`、`/api/health`、`/api/dict/info` | 配置、健康检查、词典信息 |

NDJSON 示例：

```jsonc
{"type":"meta","batch":10,"doc":{"title":"…","lang":"zh","lines":["…"],"truncated":false,"model":"…","nav":[]},"cached":false}
{"type":"line","index":3,"en":"English of line 4"}
{"type":"done","cached":false,"provider":"ollama","next":10,"translated":10,"total":49,"range":[0,10]}
```

译文缓存按 `model + url`（OpenAI 模式 `openai|baseUrl|model`，学习难度非「不限」再追加 `|level:…`）存在 `reader/cache/`。

## 实现要点

- **抓取**（`lib/extract.js`，纯函数在 `lib/extract-core.js`，与 App 共用）：拦截页 / 登录墙识别 → webxtract → document 模式、微信、JSON-LD、容器、密度回退 → 备选链接与移动 UA 重试；docsify 页面按路由取 markdown 并解析 `_sidebar.md`。
- **翻译**（`lib/translate.js`）：Hunyuan-MT 官方 prompt，批量编号 + 拆分重试 + 逐行兜底；OpenAI 兼容模式支持自动探测「关闭思考」参数与 SSE 流式输出；学习难度只影响翻译提示词并做一次超纲改写。
- **词典 / 词根**（`lib/dict.js`、`lib/roots.js`）：启动时读入 `data/ev/dict.json`（7.7 MB）与 cigen 数据（953 条清洗为 666 条 / 701 词素，精选 375 个）；查词与分类均为内存索引。
- **订阅**（`lib/feed-core.js` + feedsmith）：解析 RSS 2.0 / Atom / RDF / JSON Feed，每源最多 50 条，摘要 ≤280 字。
- **电子书**（`public/books.js` + `public/vendor/foliate-js/`）：书库与文件存在 IndexedDB `shiye-books`，不经过服务端；导入时抽取封面缩略图存入书目；渲染前清洗脚本 / 事件属性 / `javascript:` 链接；书页跟随主题与阅读设置（字号、行距）；可重排格式的电子书用 foliate 的 `flow="scrolled"` 上下滚动，接近章末自动加载下一章；`Object.groupBy` / `Map.groupBy` 在 iOS 16.6 上由降级实现补齐。

## 测试

```powershell
node reader/test-extract.mjs         # 抓取管线（77 项）
node reader/test-server.mjs          # 桌面服务（215 项）
node reader/tests/browser-test.mjs   # headless Chrome 全流程（210 项）
```

测试使用临时数据目录与独立端口，不碰 `reader/data/` 与 8081 上的设置；浏览器测试会清空生词本 / 收藏（结束保留一个演示词），并在结束时恢复设置。

## 已知限制

- 只做中 → 英；图片 / 表格不保留；400 行、每行 150 字上限。
- 纯脚本渲染的 SPA、人机验证页抓不到；限流站点偶尔 403。
- 离线词典不含现代词、人名与生造词；屈折还原是规则式的；个别词条缺音标 / 例句。
- 例句质量取决于本机对话模型；无对话模型时只能用词典例句。
- 设置全局共享，没有多用户；生词本 / 收藏 / 历史 / 订阅只存本机，无同步。
- 订阅不会自动刷新，界面没有「全部已读」按钮。
- 电子书不支持 PDF、DRM 与批注；书页内暂无逐行中英对照；iOS 16.6 不支持 CSS Custom Highlight API，书页查词不高亮单词。

## 目录

- `server.mjs` — HTTP 服务与静态资源
- `lib/` — `extract` / `extract-core` / `feed-core` / `subscriptions` / `text` / `dict` / `roots` / `root-glossary` / `settings` / `history` / `translate` / `chat` / `words` / `tts`
- `public/` — `index.html` / `style.css` / `app.js` / `books.js` / `tt-worker.js` / `vendor/foliate-js/`
- `public/tt/` — 离线翻译模型（不提交，`scripts/fetch-tinytranslate.mjs` 下载）
- `data/` — 运行时数据（`settings.json`、`words.json`、`vocab.json`、`favorites.json`、`history.json`、`subscriptions.json`）、`cigen/`、`ev/`
- `scripts/build-ev-dict.mjs` — 离线词典构建脚本；`scripts/fetch-tinytranslate.mjs` — 离线翻译模型下载
- `test-extract.mjs`、`test-server.mjs`、`tests/` — 测试（`tests/epub-fixture.mjs` 为桌面与 App 共用的 EPUB 夹具）
- `out/` — 测试截图等产物

## 许可与署名

- 离线词典：[KyleBing/english-vocabulary](https://github.com/KyleBing/english-vocabulary)（BSD-3-Clause，见 `data/ev/LICENSE`）
- 词根词缀：[CT-mao/cigen](https://github.com/CT-mao/cigen)（MIT，见 `data/cigen/LICENSE`）
- 正文抽取：webxtract（MIT）；订阅解析：feedsmith（MIT）
- 电子书引擎：[foliate-js](https://github.com/johnfactotum/foliate-js)（MIT，见 `public/vendor/foliate-js/LICENSE`，自带 zip.js BSD-3-Clause、fflate MIT）
- 语音：mesmertech/mesm-tts；eSpeak NG（GPL-3.0-or-later）/ phonemizer（Apache-2.0）
- 离线翻译：[dkaraush/tinytranslate](https://github.com/dkaraush/tinytranslate)（Apache-2.0，SIMD / scalar WASM + zh → en 模型）
