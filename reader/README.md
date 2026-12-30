# 拾页 Shiyé

把任意中英文网页变成**逐行中英对照**的阅读页，然后**一键用英文朗读**；读到不认识的英文单词，点一下或长按，就能**查词、加入生词本、生成例句**，例句还能**单独播放、收藏**。查词和例句会**优先显示内置离线词典**（音标、词性释义、短语、例句），词典没收录或例句用完时才交给 Hunyuan-MT / 对话模型。译文还可以按**词根词缀分类学习**：把译文里的单词拆成前缀 / 词根 / 后缀，再用词根词缀库、闪卡复习和随堂小测巩固。

一条链路：抓正文（webxtract）→ 分句成行 → 逐行翻成英文 → 网页边翻边显示 → 服务端合成英文语音（mesm-tts 引擎）→ 浏览器顺序播放并高亮当前行。翻译默认走本机 Ollama 的 Hunyuan-MT；查词先查**离线词典**（14,617 个单词，含音标、释义、短语、例句，纯内存、不联网），未收录的词再交给 Hunyuan-MT；例句同样先用词典例句（每批 3 条，可「换一批」），用完后由本机通用对话模型（默认 `qwen3.5`）续写。也可以在页面右上角「模型设置」里切换到任意 **OpenAI 兼容**接口（自定义 Base URL、API Key、翻译模型与例句模型），翻译、查词回退、例句回退会一起切过去。词根词缀分类完全离线，不调用任何模型。还可以**订阅 RSS / Atom 订阅源**（输入网站地址会自动发现它的订阅源，顶栏「订阅」带未读数徽标），点开条目照常走阅读流程；读 **docsify 文档站**（如 GitHub Pages 上的 `Info-System-PMP`）时，页面顶部会多一个「目录」按钮，列出站点 `_sidebar.md` 里的全部章节，点一下就能切换。顶栏中间还有**电子书**图标按钮：导入本机 EPUB / MOBI / AZW3 / FB2 / CBZ 等电子书，在拾页里直接翻页阅读（foliate-js 引擎），书页里点词同样能查离线词典、加生词本，进度自动记住。

```
浏览器 ──POST /api/read─────▶ 抓取 + 抽取 ──▶ Hunyuan-MT (Ollama) 或 OpenAI 兼容接口 ──NDJSON 流──▶ 逐行渲染
        ──GET|POST|DELETE /api/subscriptions ──▶ reader/data/subscriptions.json（订阅源 + 条目 + 已读标记，最多 50 条/源）
        ──POST /api/subscriptions/refresh /read ─▶ 刷新（合并保留已读标记）/ 标记已读
        ──GET  /api/tts──────▶ pdn / pv 语音引擎 ──WAV──▶ <audio> 连播 + 行高亮 / 单词 / 例句
        ──POST /api/word─────▶ 离线词典优先（音标 + 词性释义 + 短语 + 例句，约 1 ms）；未收录再走 Hunyuan-MT（约 0.1 s，带缓存）
        ──POST /api/examples─▶ 离线词典例句优先（每批 3 条，可换一批）；用尽后由对话模型写 2 个新例句（热 2 s / 冷 10 s）
        ──GET  /api/dict/info ────────────▶ 离线词典来源 / 许可 / 统计（english-vocabulary，BSD-3-Clause）
        ──GET|POST /api/settings ─────────▶ reader/data/settings.json（模型来源；API Key 只留在服务端）
        ──POST /api/settings/test ────────▶ 测试本地 Ollama 或 OpenAI 兼容接口（GET /models）
        ──GET|DELETE /api/history ────────▶ reader/data/history.json（阅读历史，最多 100 条，与译文缓存分开）
        ──GET|POST|DELETE /api/vocab ──────▶ reader/data/vocab.json（生词 + 语境句）
        ──GET|POST|DELETE /api/favorites ──▶ reader/data/favorites.json（只存例句，不存原文）
        ──GET  /api/roots/library ────────▶ 词根词缀库（cigen 数据清洗后的 375 个词素 + 666 个单词索引）
        ──GET  /api/roots/lookup?word= ───▶ 单词卡里的词根词缀拆解（屈折还原）
        ──POST /api/roots/classify ───────▶ 把译文按词根词缀分组（纯内存索引，约几毫秒）
```

## 启动

前置：

- Node 22+（实测 v24.22.2）
- 本机 Ollama（实测 0.40.22，`127.0.0.1:11434`），并已拉取至少一个 Hunyuan-MT 模型
- 同级目录 `../mesm-tts`（语音引擎与音色包），缺失时 `/api/tts` 不可用，翻译照常
- 例句功能需要一个通用对话模型（推荐 `qwen3.5:latest`）；没有时查词、生词本照常，只有「生成例句」禁用并提示

```powershell
# 翻译模型（默认 1.8B，够快；想要更好质量用 7.5B）
ollama pull maternion/hy-mt2:1.8b
# ollama pull huihui_ai/hy-mt1.5-abliterated:latest
# 例句模型（可选；也可以用环境变量 SHIYE_CHAT_MODEL 指定别的模型）
ollama pull qwen3.5

# 启动阅读服务
node reader/server.mjs --port 8081
```

打开 <http://localhost:8081/>，粘一个链接，回车。示例链接在输入框下方，点一下就开。

可选参数：`--port`（默认 8081）、`--host`（默认 0.0.0.0）。`mesm-tts` 的 8080 demo 与本服务无依赖关系，可不开。

不想用本机 Ollama 也可以：启动后在页面右上角点「模型设置」→ 选「OpenAI 兼容」，填入 Base URL、API Key、翻译模型（例句模型可留空沿用翻译模型），点「测试连接」确认后保存即可。设置只影响翻译、查词和例句，语音合成（mesm-tts）不变。

环境变量（可选）：

- `SHIYE_CHAT_MODEL`：指定 Ollama 模式下生成例句的对话模型（默认自动挑 `qwen3.5`）。
- `OLLAMA_URL`：Ollama 地址（默认 `http://127.0.0.1:11434`）；`OLLAMA_MODEL`：覆盖默认翻译模型。
- `SHIYE_DATA_DIR`：把运行时数据目录（`words.json`、`vocab.json`、`favorites.json`、`settings.json`、`history.json`、`subscriptions.json`）换到别处，测试用隔离目录就靠它。

设置保存在 `reader/data/settings.json`（首次保存时生成）。API Key 只存在这个文件里，不会回传给浏览器，也不会写进日志。

## 用法

1. 输入框粘链接 →「开始」。
2. 首屏立刻出现中文与译文骨架，译文**边翻边填**：每次只翻 10 行（标题跟着第一批），顶部进度条显示 `已翻译 / 总行数`。读到已翻译部分的末尾时自动接着翻下一批（也可以点那一行的「继续翻译 · 剩 N 行」），状态依次显示 `正在翻译第 11–20 行…` → `已翻译 10 / 49 行 · 下滑继续翻译` → `49 行 · 翻译完成`，不会一口气把全文翻完。
3. 翻译途中可以点「停止翻译」：同时取消正在进行的模型请求（不再在后台继续生成，也不会再有译文落进页面），已翻好的行保留并写进缓存，状态显示 `已停止翻译 · 10 / 49 行`；未翻的行保留骨架和「继续翻译」按钮，点一下从断点接着翻。重新打开同一篇时已翻部分直接回放，再从断点续翻。「一键阅读」读到还没翻译的行时会自动等下一批，不必手动下滑。
4. 点「一键阅读」从头连播英文；鼠标悬停任意一行点 ▶ 可从那一行开始。没有英文文本的行（只有符号、数字、省略号，或仍是中文的作者名等）会直接跳过，不弹提示也不暂停，接着读下一行。
5. 朗读时当前行高亮并自动滚入视野；再点一次按钮（此时显示「停止阅读」）即停。
6. **查词**：在英文译文（或英文原文页、英文标题）里点一下单词，触屏上长按约半秒，弹出单词卡：音标、中文释义、所在句子。查词**先查离线词典**：收录的词（含规则式屈折还原，如 `divided` → 原形 `divide`、`starkly` → 原形 `stark`）会直接显示词典音标、按词性分行的释义、「离线词典 · 原形 x · 托福 / SAT」这样的来源行、短语（最多 4 条）和词典例句（每批 3 条，标注「离线词典 · 可朗读 · 点 ☆ 收藏」）；未收录的词才显示 Hunyuan-MT 的翻译，并标注「离线词典未收录 · 机器翻译」。如果这个词在词根词缀库里，卡片还会多出一段「词根词缀」（如 `divided` → `di- 前缀 分开；二` + `vide 词根 分开`，并标出原形 `divide`）。卡片里可以「朗读」单词（用当前音色），也可以「加入生词本」「生成例句」；「换一批例句」先在词典里翻下一批，词典例句全部显示后再由对话模型续写。按 `Esc`、点卡片外或关闭按钮收起。生词本里的词再打开时只取词典数据，不会为它调用模型。
7. **例句**：每条例句右侧有两个小按钮：▶ 朗读这句（再点一次或播完自动停；用当前音色，会先停掉全文朗读）和 ☆ 收藏。**例句永远是新写的句子或词典例句，不会照搬或改写你正在读的原文**；**收藏时只保存例句本身（英文 + 中文），不附带原文句子**。已收藏的例句在「换一批例句」时会被保留，不会丢（词典批次和模型续写都一样）。
8. **生词本**：顶栏只有生词本图标按钮（不显示文字，右上角数量徽标 = 生词 + 收藏例句），打开后是两个标签页：
   - 「生词」：查词后收藏的单词，保留音标、释义、当时读到的原句、例句，例句同样可朗读、收藏，可换一批例句、删除。
   - 「收藏例句」：收藏的例句列表（词 + 英文例句 + 中文翻译），可朗读、点 ★ 取消收藏，不显示原文。
   生词与收藏都存在服务端 `reader/data/`，换浏览器也还在。
9. **词汇分类学习**：翻译完成（或中途停止）后，朗读栏里的「词汇分类」按钮会亮起并带上命中词数徽标（如 `21`）。点开是一个带四个标签页的面板（移动端为底部抽屉）：
   - 「本文分类」：按词根词缀把译文里的单词分组（如 `de-`、`cuss`、`-ion`），显示命中单词数 / 词根词缀数 / 出现次数；可按前缀、词根、后缀筛选；每组是一个可展开的分组（默认展开前两组），组内列出单词、拆解成分、中文释义、文中形式（如 `depicted`）、助记说明，可以朗读单词、**加入 / 移出生词本**、**定位到译文**（关闭面板并滚动高亮那一行）、**标记这组已掌握**。
   - 「词根词缀库」：完整浏览清洗后的 375 个词素（前缀 115 · 词根 205 · 后缀 55；全部 701 个词素里前缀 115 · 词根 531 · 后缀 55），可按词根词缀、中文释义、例词或词库里的单词搜索（搜 `discuss` 会找出 `dis-` 和 `cuss`），可按角色筛选，可逐个标记已掌握。
   - 「闪卡复习」：先只看词素和角色回忆含义，点「显示答案」看释义与例词，再选「再想想」（跳过）或「认识了」（标记已掌握并从卡组移出）；全部掌握后显示完成页，可清空掌握记录重新复习。
   - 「随堂小测」：从词库随机出四选一题（含义 → 词素 / 词素 → 含义 交替），作答后标出对错并用 `role="status"` 播报解析，「下一题」后焦点回到第一个选项，累计正确率记在本机，可随时重置统计。
   掌握状态和小测统计只存在本机浏览器（`localStorage`：`shiye-classify-mastered`、`shiye-classify-quiz`），不会上传；`Esc`、关闭按钮或点面板外都能关闭，关闭时正在播放的单词音频会停。
10. **设置**：顶栏「设置」打开面板，顶部两个标签页「模型设置」「学习难度」：
   - 「模型设置」可在两种模型来源之间切换：
   - 「本地 Ollama」（默认）：翻译/查词用本机 Hunyuan-MT，例句自动挑本机对话模型，与之前完全一致。
   - 「OpenAI 兼容」：填 Base URL（填到 `/v1` 即可，如 `https://api.openai.com/v1`；粘贴完整 `/chat/completions` 也会自动裁掉）、API Key（密码框，可点「显示」查看；保存后只显示掩码，留空表示保持不变，也可「清除已保存的 Key」）、翻译模型、例句模型（可选，留空沿用翻译模型）。下面还有两个针对思考模型 / 网关的选项：
     - **关闭思考**：`自动`（默认，先正常请求，回复为空时依次尝试 `reasoning_effort:"none"` → `enable_thinking:false` → `thinking:{"type":"disabled"}` → `chat_template_kwargs:{"enable_thinking":false}`，成功后按接口 + 模型记住）、`不发送（模型默认）`，或直接指定上面四种参数之一（每次请求都带上）。
     - **流式输出**：勾选后请求带 `stream: true`，按 SSE 逐块接收并拼回完整文本；翻译、查词、例句都生效。默认关闭。
     「测试连接」会请求 `GET {baseUrl}/models`，成功后把模型名加入两个模型输入框的候选列表；失败时在面板底部给出可读原因。「恢复默认」把表单恢复为本地 Ollama + 空字段 + 自动关闭思考 + 非流式 + 学习难度「不限」（点「保存设置」才生效，同时会清除已保存的 Key）。保存后首页的翻译模型下拉、引擎状态和后续翻译/查词/例句立即切到新来源。
   - 「学习难度」：选择内置的单词学习水平——不限 / 初中（约 1,985 词）/ 高中（约 3,909 词）/ 四级（约 5,663 词）/ 六级（约 7,550 词）/ 考研（约 7,787 词）/ 托福（约 12,588 词）/ SAT（约 14,617 词）。词表取自离线词典各词库的书目标签，逐级累加。翻译时尽量只用所选水平以内的词，详见下文「学习难度（尽量不超纲）」；两个标签页共用底部的「恢复默认」「保存设置」，「测试连接」只在模型设置页显示。默认「不限」，与之前的翻译完全一致。
11. 右上角切换深浅色；「换一个链接」回到首页（会清空本次分类结果并复位按钮）。`?url=...` 可直接深链到某篇文章。
12. **阅读历史**：点左上角的书页图标 / 「拾页 Shiyé」打开「阅读历史」弹窗，按时间倒序列出读过的文章（最多 100 条，同一链接只留一条并移到最前）：标题、站点 · 时间 · 行数，当前正在读的那篇标「正在阅读」。点条目直接打开那篇文章（就是当前这篇时只关闭弹窗）；条目右侧的垃圾桶删掉一条；底部「清空历史」需要再点一次确认（4 秒内不点自动复位）。历史与译文缓存分开存放：清空历史不会删掉缓存，重读同一篇仍然秒开。空列表显示「还没有阅读记录。读过的文章会出现在这里。」，读取失败显示「无法读取阅读历史」。
13. **订阅**：顶栏只有订阅图标按钮（不显示文字，右上角未读总数徽标，超过 99 显示 `99+`，0 时不显示）打开「订阅」弹窗。输入框可以粘 RSS / Atom 地址，也可以直接填网站地址——会自动从页面的 `<link rel="alternate">` 找订阅源，再试常见路径（站点根目录和页面所在目录下的 `/feed`、`/rss.xml`、`/atom.xml`、`/feed.xml`、`/index.xml`）。查找期间按钮显示「查找中…」，新订阅显示「已订阅「名称」· N 篇」，重复订阅同一源显示「已更新「名称」· N 篇」（保留已读标记，不会多出一条），失败时在状态行显示原因。列表按订阅源分组：标题、`域名 · N 条未读（或「已读完」）· 更新时间`，下面列出全部条目（标题、作者 · 时间 · 已读标记，已读条目淡化显示；每条最多 50 条，按时间倒序），刷新失败时在该源下方显示「刷新失败：原因」。点条目会先标记已读、再打开文章（正常阅读流程，进历史）；每个源右侧有刷新（只刷这一个）和垃圾桶（直接删掉，不弹确认）；底部显示 `N 个订阅 · M 条未读` 和「刷新全部」（逐个拉取并合并新条目，保留已读标记，完成后显示「已是最新」或「K 个订阅刷新失败」），结果通过 `aria-live` 播报。空列表显示「还没有订阅。输入一个 RSS 链接，或一个带订阅源的网站地址。」。
14. **目录（docsify 文档站）**：读 docsify 站点时，标题栏「换一个链接」旁边多出「目录 N」按钮（普通文章没有这个按钮）。点开是「目录」抽屉，按 `_sidebar.md` 的层级列出全部章节（`?id=` 指向同页的锚点条目、纯文本分组不显示，外链保留），当前所在章节高亮；点章节直接打开那一章（走正常阅读流程，进历史）。取不到侧栏时只是不显示目录按钮，不影响阅读。
15. **电子书**：顶栏订阅与生词本之间的书本图标按钮（不显示文字，`aria-label` / `title` 为「打开电子书 / 电子书」）打开「电子书」弹窗——桌面是居中的模态，窄屏是贴底抽屉。点「导入电子书」选择本机文件（`.epub` / `.mobi` / `.azw` / `.azw3` / `.fb2` / `.fbz` / `.cbz`），也可以把文件直接拖进弹窗；导入后书架上列出标题、作者 · 格式 · 大小 · 已读进度（有进度时显示 `已读 74% · 章节名`）。点条目进入全屏阅读视图：顶部是「返回书架」、标题与元信息（作者 · 格式 · 大小）、「目录 N」按钮；中间是 foliate-js 的分页渲染舞台（可左右滑动或点「上一页 / 下一页」，桌面也支持 `←` / `→` 方向键）；底部是进度滑块与百分比。点「目录」列出全书章节，点一章直接跳过去。阅读视图打开时地址栏带 `?book=<id>`，刷新页面会回到这本书和上次的位置。书页里点一下英文单词（触屏长按约半秒也可以，拖选文字不触发）会弹出和网页阅读同一张单词卡：离线词典释义 / 音标 / 短语 / 例句、词根词缀、加入生词本、生成例句，全部照常可用；卡片会按单词在书页里的实际位置定位在词下方（自动避开屏幕边缘）。书页跟随深浅色主题实时切换，正文不可选中复制（避免触屏弹出系统选词菜单），书里的 `<script>`、`on*` 事件属性与 `javascript:` 链接在渲染前就被清掉。书库和文件存在浏览器 IndexedDB（`shiye-books`），不上传；删除条目需要点条目右侧的垃圾桶。

小提示：在桌面上拖选一段文字不会触发查词（方便复制）；中文正文不参与查词，只查英文单词。

## 界面做了什么

- 暖色纸张风、衬线英文 + 无衬线中文；`light-dark()` 跟随系统并可手动切换，选择记在 `localStorage`。
- 粘性朗读栏：进度、状态、音色选择、播放/停止按钮始终在手边。窄屏（≤720px）下收成单行 `[▶ 一键阅读] [词汇分类] [音色]`，整栏约 55px 高，滚动页面后只占屏幕顶部很少的空间；进度与状态改为栏底 3px 的进度条（状态文字仍保留给屏幕阅读器），翻译进行中出现「停止翻译」时临时隐藏「词汇分类」按钮，翻译结束后再出现。
- **音色菜单**（自定义，不再用原生 `<select>`）：朗读栏里是一个纸感胶囊按钮（波形图标 + 衬线体音色名 + 箭头），点开是与主题一致的 `popover="auto"` 列表（宽屏两列、窄屏单列），按「内置音色 / NeuTTS Mini 1」分组，每项有字母徽标、音色名、`女声 / 男声 · US / UK / CN · 中文风格词`，当前音色带勾；在按钮下方弹出（下方空间不足时向上），按按钮位置实时定位、滚动/缩放时跟随，宽高都夹在视口内。选中即停朗读、切换音色并提示「音色已切换为 X」，`Esc` 或点外面关闭。
- 逐行骨架屏 + `progress` 元素（真进度，非旋转图标）；行号、当前行高亮、自动滚动。
- 键盘可达：所有控件都是原生 `button` 或带 `role="listbox"` / `role="option"` 的自定义列表（音色菜单支持 ↑ / ↓ / `Home` / `End` / `Esc`），焦点环可见，屏幕阅读器通过 `aria-live` 收到状态播报。
- 英文原文页面不翻译，直接按英文排版朗读；超过 400 行的页面只取前 400 行并标注。
- 单词高亮用 CSS Custom Highlight API（`CSS.highlights` + `::highlight(word-lookup)`），不给正文套 `<span>`，关闭卡片即清除；不支持的浏览器自动降级为不高亮。
- 单词卡是原生 `<dialog popover="auto">`（`dialog` 元素自带对话框语义，`aria-labelledby` 指向单词，自带 `Esc` 与点外关闭），位置按锚点单词实时计算并在视口内翻转/夹紧，滚动时跟随、滚出视口自动收起；卡片头部（单词、音标、×）固定在顶部不随内容滚动，只有正文（`.wp-body`）滚动，所以内容再长 × 也一直在右上角；点页面任意空白处（包括正文里非英文的文字）都会关闭卡片，点另一个英文单词则切换到那个词。生词本是原生模态 `<dialog>`（`showModal()`，移动端贴底为抽屉，`closedby="any"` + 兜底点外关闭），内部用带 `role="tablist"` 的两个标签页切换「生词 / 收藏例句」，支持左右方向键、`Home`、`End`。不支持 Popover API 的浏览器（iOS 16 / Safari < 17）走 `.is-open` class 回退（`.word-pop.is-open` 单独成条规则，不能与 `:popover-open` 同列，否则 WebKit 16 丢弃整条规则、单词卡不显示）；触屏上长按英文正文不会弹出系统选词菜单（`-webkit-touch-callout: none; user-select: none`），桌面仍可拖选复制。
- 顶栏的订阅、电子书与生词本都只是图标按钮（方形 2.5rem，和设置 / 深浅色按钮一致），文字放在 `aria-label` / `title` 里；320–360 px 的窄屏上五个按钮仍保持一行、不横向溢出。
- 窄屏（≤620 px）下所有模态弹窗（设置 / 生词本 / 分类 / 历史 / 订阅 / 电子书 / 目录）都是贴底的底部抽屉，统一固定高度 `86vh`（分类 88vh 上限内同为 86vh），内容区（`.vocab-panel` / `.settings-form`）用 `flex: 1 1 auto` 把剩余高度都分给可滚动列表。iOS 16 的 WebKit 会把「`fit-content` 弹窗里装着 `flex-basis: 0` 滚动面板」的高度算成 0，导致设置 / 历史弹窗只剩头尾两条、点不动；定高 + `flex-basis: auto` 后任何引擎下都能正常使用。
- 「阅读历史」是原生 `<dialog>`（`showModal()`，`closedby="any"` + 兜底点外关闭，`aria-labelledby` 指向 `h1` 标题「阅读历史」），移动端同样贴底为抽屉；列表项标题两行截断，元信息一行（`站点 · MM-DD HH:mm · N 行 · 正在阅读`），删除按钮带 `aria-label`（`删除历史记录：标题`）；清空按钮第一次点击后文字变为「再点一次确认清空」，4 秒后自动复位，删除与清空的结果通过 `aria-live` 播报。
- 例句的朗读 / 收藏按钮是原生 `button`，收藏按钮带 `aria-pressed`，状态变化通过 `aria-live` 播报；收藏的星标在单词卡、生词条目、收藏例句页三处保持同步。
- 单词卡自上而下是「释义 → 来源行 → 词根词缀 → 所在句子 → 短语 → 例句」：来源行写明数据出处（`离线词典 · 原形 x · 托福 / SAT`、`离线词典` 或 `离线词典未收录 · 机器翻译`），释义按词性逐行显示，短语与例句各用一个列表，例句标题右侧提示当前例句来源（`离线词典 · 可朗读 · 点 ☆ 收藏` / `可朗读 · 点 ☆ 收藏`）；没有例句且装了对话模型时提示可以生成例句，按钮文字随状态变为「生成例句 / 换一批例句 / 已显示全部例句」。
- 「设置」是复用同一模态外壳的原生 `<dialog>`（`showModal()`、`closedby="any"` + 兜底点外关闭、`aria-labelledby` 指向 `h1` 标题「设置」），顶部是标准 `tablist`（「模型设置 / 学习难度」，方向键左右切换并随焦点），两个面板用 `hidden` 切换，底部按钮共用；模型页用原生单选卡片切换来源；未选 OpenAI 时字段组 `hidden` 且 `disabled`，不参与校验与 Tab 顺序；表单有可见标签、`required`、`aria-describedby` 提示、`:user-invalid` 样式和 `role="status"` 状态区；「关闭思考」用原生 `<select>`（6 个互斥选项）、「流式输出」用带卡片外壳的原生复选框；学习难度页是 8 张单选卡片（窄屏单列）；`<fieldset>` 是普通 block 而不是 grid（WebKit 16 会把 grid fieldset 里的 `<legend>` 压成一字一行，`模型来源` / `单词学习水平` 会竖排），子项间距用 margin；保存/测试中禁用按钮防重复提交，结果同时通过 `aria-live` 播报。API Key 输入框默认 `type="password"`，带 `aria-pressed` 的显示/隐藏按钮，关闭对话框时清空输入并恢复掩码。
- 「词汇分类学习」也是同一模态外壳的原生 `<dialog>`（`closedby="any"` + 兜底点外关闭、`aria-labelledby` 指向 `h1` 标题、可见关闭按钮）。四个标签页是标准 `tablist`：初始状态直接写在 HTML 里（选中 `aria-selected="true"`，其余面板 `hidden`），选中态同时用文字颜色和下划线表示，方向键 / `Home` / `End` 切换并随焦点滚动到可见，标签栏保持单行、窄屏横向滚动。分组用一组相邻的原生 `<details>`（不加 `name`，非互斥），`summary` 里没有标题或交互元素，箭头用 CSS `mask` 图标旋转；「全部 / 前缀 / 词根 / 后缀」筛选是带 `aria-pressed` 的按钮组；搜索控件包在 `<search>` 里并有 `<label for>`；词卡里的拆解列表复用同一套角色徽章。

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/config` | 当前生效的模型来源 `provider`（`ollama` \| `openai`）、可用翻译模型、`ollama` 是否在线、10 个音色、采样率、`chatModel`（例句模型）、`features.{wordLookup,examples,favorites,roots,dictionary}`、`levels`（8 个学习难度 `[{id, name, words}]`，首项为 `off` 不限）、`settings`（同 `/api/settings`，不含明文 Key） |
| GET | `/api/dict/info` | 离线词典信息：`{name:"english-vocabulary", repo, license:"BSD-3-Clause", books:[初中,高中,四级,六级,考研,托福,SAT], rawLines:54356, rawWords:14617, rawSentences:92107, rawPhrases:363601, words:14617, sentences:31284, phrases:37162, withSentences:13546, withPhrases:7866}` |
| GET | `/api/health` | `{ok:true, tts, port}` |
| GET | `/api/settings` | `{provider, active, ollamaUrl, level, openai:{baseUrl, translateModel, chatModel, thinkingOff, stream, apiKeySet, apiKeyHint}}`；`level` ∈ `off`（默认）\| `junior` \| `senior` \| `cet4` \| `cet6` \| `kaoyan` \| `toefl` \| `sat`；`thinkingOff` ∈ `auto`（默认）\| `none` \| `reasoning_effort` \| `enable_thinking` \| `thinking` \| `chat_template_kwargs`；**永远不返回明文 API Key** |
| POST | `/api/settings` | 保存设置：`{provider?, ollamaUrl?, level?, openai?:{baseUrl?, translateModel?, chatModel?, thinkingOff?, stream?, apiKey?}, clearKey?}`；可只传要改的字段（如只传 `level`），`apiKey` 留空/省略表示保留已存 Key，`clearKey:true` 清除；`level` 未知取值、`thinkingOff` 未知取值、OpenAI 模式下 Base URL 无效或缺少翻译模型均 `400` |
| POST | `/api/settings/test` | 测试连接：`{provider:"ollama"}` 检查 `/api/tags`；`{provider:"openai", baseUrl, apiKey?}` 请求 `GET {baseUrl}/models`（`apiKey` 省略用已存 Key，传空串表示不带 Key）；返回 `{ok, ms, models, chatModel?, message}`，失败 `502`（鉴权失败等带可读中文） |
| GET | `/api/history` | `{items:[{url, title, site, lang, lines, ts}]}`，按 `ts` 倒序，最多 100 条；`/api/read` 每次成功发出 `meta` 之前记录（新读与缓存命中都记，抓取失败或中断不记；同一 URL 去重并移到最前）。独立于译文缓存，清空历史不删缓存 |
| DELETE | `/api/history?url=…` | 删掉一条：`{ok:true, existed, count}`；缺 `url` 返回 `400`「缺少 url」 |
| DELETE | `/api/history` | 清空：`{ok:true, count:0}` |
| GET | `/api/subscriptions` | `{feeds:[{id, url, title, site, addedAt, fetchedAt, error, items:[{id, title, url, summary, publishedAt, author, read}], unread}]}`，按订阅时间倒序；`error` 是上次刷新失败的原因（`''` 表示正常） |
| POST | `/api/subscriptions` | `{url}`（RSS / Atom / JSON Feed 地址，或带订阅源的网页地址）→ `{feed, existed, unread}`；新订阅 `existed:false`，同一源再订一次是更新并保留已读标记；空地址 `400`「请输入网站或 RSS 链接」，非 http(s) `400`「只支持 http / https 链接」，目标返回非 2xx `502`「目标网站返回 HTTP 404」（403 / 429 / 503 附带「可能被反爬拦截」），页面没有订阅源 `422`「没有在这个页面找到 RSS / Atom 订阅源（可以试试它的 RSS 地址）」，有链接但都解析不了 `422`「这个页面的订阅源无法解析」，总耗时上限约 20 s |
| DELETE | `/api/subscriptions?id=…` | 删掉一个订阅源：`{ok:true, count}`；缺 `id` `400`「缺少 id」 |
| POST | `/api/subscriptions/refresh` | `{id?}`：带 `id` 只刷新一个（不存在 `404`「没有这个订阅」），不带则刷新全部 → `{feeds}`；失败不删旧条目，把原因写进该源的 `error` |
| POST | `/api/subscriptions/read` | `{id, itemId?}`：带 `itemId` 标记一条已读，不带则整个源全部已读 → `{feed}`（含最新 `unread`）；缺 `id` `400`「缺少 id」，源不存在 `404`「没有这个订阅」 |
| POST | `/api/read` | `{url, model?, refresh?, from?, count?}` → NDJSON 流；`from` 为起始行索引（默认 0 = 首次打开，会翻标题并记阅读历史；`>0` 的续翻不重翻标题、不重复记历史），`count` 为本次最多翻几行（默认 10，上限 50）；OpenAI 模式下固定使用设置的翻译模型，`model` 入参忽略 |
| GET/POST | `/api/tts` | `{text, voice?, model?, speed?}` → `audio/wav`（24 kHz 单声道 16 bit） |
| POST | `/api/word` | `{word, model?, dictOnly?}`。**离线词典优先**：命中返回 `{word, base（屈折还原后的原形，精确命中为空串）, meaning（多行 "词性. 释义"）, phonetic（美式，缺则英式）, phoneticUk, meanings:[{type,text}], phrases:[{phrase,translation}], examples:[{en,zh}]（最多 3 条）, exRemaining, books:[书名…], source:"dict", fromCache:false, ms}`；未收录时回退到 Hunyuan-MT（OpenAI 模式用设置的翻译模型，忽略 `model`）返回 `{word, meaning, phonetic:"", examples:[], source:"mt", fromCache, ms}`，结果按小写词形缓存在 `words.json`；`dictOnly:true`（生词本里的词）在词典未收录时只返回 `{word, source:"none"}`，不调用任何模型；非英文或过长 `400` |
| POST | `/api/examples` | `{word, context?, refresh?, exclude?, skipDict?}`。**离线词典例句优先**：`exclude` 是已显示的例句（最多取前 16 条），词典按每批 3 条依次给出，返回 `{…词典字段, examples, exRemaining, source:"dict", ms}`；词典没有例句或已全部显示时由对话模型写 2 条新的（`refresh:true` 时把已收藏的例句固定在最前，合计最多 4 条；词典命中时音标 / 释义仍用词典的），返回 `{word, phonetic, meaning, examples:[{en,zh}], model, provider, source:"llm", fromCache:false, ms}`；词典未收录的词缓存命中只返回 `{word, phonetic, meaning, examples, fromCache:true}`。例句不会复用 `context`（原文句子）；词典例句全部显示且没有可用对话模型时 `503`（提示离线词典已用完），词典未收录且无对话模型时 `503`，鉴权失败等带原因，生成失败 `502` |
| GET | `/api/vocab` | `{words:[{word, phonetic, meaning, examples, context:{sentence,title,url}, addedAt, updatedAt}], count}` |
| POST | `/api/vocab` | `{word, meaning?, phonetic?, examples?, context?}` → `{entry, count}`；同一个词重复提交是更新（并保留原语境句） |
| DELETE | `/api/vocab?word=…` | `{ok:true, count}` |
| GET | `/api/favorites` | `{items:[{id, word, en, zh, addedAt}], count}`，按收藏时间倒序；**没有** 原文字段 |
| POST | `/api/favorites` | `{word, en, zh}` → `{item, count, existed}`；`id = 小写单词 \| 去标点小写例句`，同一句重复提交只返回已有条目；缺例句 `400` |
| DELETE | `/api/favorites?id=…` | `{ok:true, count}`；缺 `id` `400` |
| GET | `/api/roots/library` | `{source:{name:"cigen", repo, license:"MIT", rawEntries:953, rawRoots:275, entries:666, morphemes:701, libraryMorphemes:375, roles:{prefix,root,suffix}, upstreamGeneratedAt}, morphemes:[{key, morpheme, role, gloss, curated, count, examples}], words:{word:{word, meaning, note, components:[{morpheme, role, key, gloss}]}}}`；`key` 形如 `prefix:un`、`root:cuss`、`suffix:ion` |
| GET | `/api/roots/lookup?word=…` | `{word, base, entry}`：先做屈折还原（`discussed → discuss`、`supporting → support`、`collapsed → collapse`、`mentions → mention`、`depicted → depict`），命中返回词条拆解，否则 `base:null, entry:null`；缺词或非英文 `400` |
| POST | `/api/roots/classify` | `{title?, lines:[英文行…]}` → `{source, stats:{lines,tokens,unique,matched,occurrences,groups}, words:{word:{word, meaning, note, components, forms, count, lines, titleHit}}, groups:[{key, morpheme, role, gloss, curated, count, libraryCount, words}]}`；空文本或 `lines` 非数组 `400`，请求体上限 1 MB（超出 `413`） |

`/api/read` 在**写响应头之前**完成 URL 校验与抓取：链接不合法返回 `400 JSON`，抓不到返回 `502 JSON`；
之后才切到 NDJSON 流，逐条发送：

```jsonc
{"type":"meta","batch":10,"doc":{"title":"…","lang":"zh","lines":["…"],"truncated":false,"model":"…","nav":[{"title":"章节","url":"…","depth":0}]},"cached":false}
// nav 只在 docsify 文档站里有内容（普通文章是空数组），随缓存一起保存
{"type":"title","en":"English title"}
{"type":"progress","done":10,"total":49,"range":[0,10]}
{"type":"line","index":3,"en":"English of line 4"}
{"type":"done","cached":false,"provider":"ollama","titleEn":"…","next":10,"translated":10,"total":49,"range":[0,10],"ms":{"extract":380,"translate":3600,"total":4000}}
// 或 {"type":"error","message":"…"}
```

**分批懒翻译**：首次请求（`from: 0`）只翻「标题 + 前 `count`（默认 10）行」，`done.next` 是第一个还没翻的行（`-1` 表示整篇翻完），`progress.range` / `done.range` 是本次处理的行区间 `[start, to)`。客户端滚到已翻部分的末尾时带 `from: done.next` 再请求，服务端从缓存里取出文章、只翻 `[from, from+count)` 这几行，把结果合并回缓存后返回新的 `next`。每批结束（含中途停止或失败）都会把已翻好的行写进缓存，未翻的行为空串；只翻出 0 行的请求（第一行还没翻完就被停止）不会留下空缓存。`refresh: true` 跳过磁盘缓存重抓，若一行都没翻出来则保留旧缓存。缓存已经完整时，`from: 0` 会一次性回放全部行（`cached:true, next:-1`），不再调用模型；部分缓存则只回放已翻的行并告知 `next`。`from` 超出总行数时不做任何事（`range:[total,total], next:-1`）。

缓存按 `model + url` 存在 `reader/cache/*.json`，OpenAI 兼容模式按 `openai|{baseUrl}|{model} + url` 另存，互不覆盖；学习难度不是「不限」时再追加 `|level:{level}`，所以切换难度会重新翻译，不会误用其他难度（或未限制）的译文。

## 抓取与正文抽取

`lib/extract.js` 的 `fetchArticle()` 依次尝试：原链接（桌面 UA）→ 站点备选链接（知乎专栏 / 回答 → `www.zhihu.com/appview/…`，B 站专栏 → `read/mobile?id=…`）→ 原链接（移动 UA）。总超时 25 s，单次最多 15 s，页面上限 10 MB。

- 先看页面是不是「拦截页」：人机验证（36氪 WAF、今日头条、Cloudflare 等）、登录墙、已删除 / 不存在提示。判断只在页面几乎没有正文文字时进行（真实文章里也可能嵌着第三方脚本或提到验证码），命中后直接返回可读的中文错误（`422`），不再把「火山引擎 正在进行安全检测」当成正文。
- webxtract 的 text 模式是快速路径：模型判定是文章且正文 ≥80 字就直接用。
- 否则再跑 document 模式（markdown，丢掉纯链接行与图片行），并与微信 `window.cgiDataNew.content_noencode`、JSON-LD `articleBody`、文章容器（`#js_content`、`.post-content`、`[itemprop=articleBody]` 等，按文字量减去链接占比排序）以及 Readability 风格密度回退的候选按 `textSize`（汉字数 + 英文单词数）比较：站点正文 / JSON-LD / 容器只要不是 document 模式的一小段就优先，密度回退要明显更大才采用（短页上它容易只找到署名块）。
- 标题回退到 `og:title` / `<title>`；短文章也接受（≥12），不再因为模型没判成文章就丢掉。
- **docsify 文档站**（`window.$docsify` + `docsify.min.js`，如 GitHub Pages 上的 `Info-System-PMP`）：页面本身只有 `<div id="app"></div>`，正文由脚本按 `#/路由` 加载 markdown 文件（`#/docs/1.信息化发展` → `docs/1.信息化发展.md`，`#/` → `README.md`，兼容 `basePath` / `homepage`）。抽取不到正文时按路由去取 markdown，转成纯文本（标题取首个 `#` 标题），`extractor: 'docsify'`；路由对应的文件 404（站点本身显示 Not found）返回 `422`「该页面在站点上不存在（HTTP 404）」。响应 URL 不带 `#` 路由，所以路由取自请求链接。
- **docsify 目录**：读 docsify 页面时顺带取站点根目录的侧栏（`loadSidebar` 不是 `false` 时取 `_sidebar.md`，也可以自定义文件名如 `summary.md`），解析成 `nav: [{title, url, depth}]` 随 `meta.doc` 和缓存返回（普通文章是 `nav: []`）。链接转成站点根上的 hash 路由（`#/docs/x`，经 `URL` 编码）；`?id=` 这类指向同页锚点的链接（转成同一路由）和纯文本分组标题不显示；重复路由只留一条；侧栏取不到或超时返回空数组，不影响阅读。
- 错误：拦截页 / 登录墙 / 已删除 `422`，页面正常返回但抽不到正文（纯脚本渲染的空壳页，如 NewsNow）`422`「没有从这个页面里抽到正文」，docsify 路由不存在 `422`，页面过大 `413`，非网页 `415`，HTTP 非 2xx `502`（403 / 429 / 503 附带「可能被反爬拦截」），网络错误 `502`，超时 `502`（只在整个页面一次都没拿到时才报超时）。

纯函数都在 `lib/extract-core.js`（无网络、无 DOM），App 的 `app/src/core/extract.js` 直接复用同一份，两边行为一致。

## 订阅（RSS / Atom）怎么做的

- **解析**：用 [feedsmith](https://github.com/macieklamberski/feedsmith) 3.1.0（MIT License，Copyright (c) Maciej Lamberski；依赖 entities 7.0.1 BSD-2-Clause、fast-xml-parser 5.12.2 MIT、strnum MIT）解析 RSS 2.0 / Atom / RDF / JSON Feed（`lib/feed-core.js`，纯函数，App 直接复用同一份）；统一整理成 `{title, site, items:[{id, title, url, summary, publishedAt, author}]}`，摘要去 HTML 取纯文本、最多 280 字，按发布时间倒序，每个源最多 50 条。条目标题、摘要里的 HTML 实体会被解码。
- **发现订阅源**（`loadFeed()`）：先请求输入的地址——返回的内容本身是订阅源就直接用；是网页就找 `<link rel="alternate" type="application/rss+xml | atom+xml | feed+json">`，然后（无论有没有 `<link>`）再试常见路径：站点根目录的 `/feed`、`/rss.xml`、`/atom.xml`、`/feed.xml`、`/index.xml`，以及页面所在目录下的同样 5 个（博客的订阅源常在 `/blog/atom.xml` 这种位置）。单个请求最多 10 s，整个发现过程约 20 s 上限。实测：少数派 `https://sspai.com/`、Solidot `https://www.solidot.org/`、GitHub Blog `https://github.blog/` 直接识别；`https://www.ruanyifeng.com/blog/` 页面上的 `<link>` 指向已失效的 FeedBurner 地址，靠页面目录下的 `/blog/atom.xml` 找到。
- **存储**：`reader/data/subscriptions.json`（App 里是 SQLite `settings` 表的 `subscriptions` 键），原子写（先写 `.tmp` 再 `rename`）。每个源记 `{id, url, title, site, addedAt, fetchedAt, error, items}`，条目记 `{id, title, url, summary, publishedAt, author, read}`。`id` 是订阅源 URL 的稳定哈希，所以重复订阅同一地址是更新（保留已读标记），不会多出一条。
- **刷新**：`POST /api/subscriptions/refresh` 逐个重新抓取，新条目按 `id` 合并——已有的保留已读标记，源里已经删掉的旧条目继续留着（最多 50 条）；单个源失败只把原因写进它的 `error`，不影响其它源，也不删旧条目。
- **已读**：点条目时前端先 `POST /api/subscriptions/read {id, itemId}` 再打开文章；接口不带 `itemId` 时把整个源标为已读（界面目前只按条标记）。顶栏徽标是所有源未读条目数之和，0 时隐藏。

## 翻译怎么做的

- 走腾讯 Hunyuan-MT 官方 prompt：`Translate the following segment into English, without additional explanation.`
  —— 不套这个格式，`hy-mt1.5` 会当成聊天继续往下写。
- 每次只翻一批 10 行（`BATCH_LINES`，标题并入第一批；`count` 可覆盖，上限 50）；批内仍带行号请求（再按 1600 字符预算打包）；解析编号，缺失/串号先拆半重试，仍不行逐行兜底；纯数字、符号、短标记行原样复制并跳过模型。
- 默认 `maternion/hy-mt2:1.8b`（快、编号稳定）；`huihui_ai/hy-mt1.5-abliterated:latest`（7.5B）质量更好但慢约 4 倍。
- 长段落按句切分，每行 ≤150 字，最多 400 行；`1 / 2`、`1、` 这类页码/列表标记会被过滤。

### OpenAI 兼容模式

- 调用 `POST {baseUrl}/chat/completions`，带 `Authorization: Bearer {apiKey}`（Key 为空则不带该头）、`messages:[{role:"user",content:prompt}]`、`temperature`、`max_tokens`；Base URL 保存时会自动补 `/v1`，粘贴的 `/chat/completions` 会被裁掉。
- 翻译沿用同一套批量/编号/重试/逐行兜底逻辑，只是把 Ollama 的 `generate` 换成兼容接口；Ollama 自带的 `http://127.0.0.1:11434/v1` 也可以直接填。
- 例句、音标、释义走 JSON：请求带 `response_format:{type:"json_object"}`，上游返回 `400/422` 不支持时自动去掉该字段重试。
- **关闭思考**（有些思考模型会把 `max_tokens` 全花在推理上，最终 `content` 为空）：`thinkingOff` 默认 `auto`——先正常请求；回复为空时按顺序逐个尝试下面四种参数，服务端返回 `400/422`（不认识该参数）就跳过，谁先返回非空正文就记住它（内存缓存，键为 `baseUrl|model`），后续请求直接带上，不再重复空请求：

  | 取值 | 请求里追加的字段 | 常见适用服务 |
  | --- | --- | --- |
  | `reasoning_effort` | `reasoning_effort: "none"` | OpenAI 推理模型、Ollama `/v1`（`qwen3.5` 实测需要）、vLLM |
  | `enable_thinking` | `enable_thinking: false` | 阿里云百炼 / DashScope、SiliconFlow 的 Qwen3 |
  | `thinking` | `thinking: {"type":"disabled"}` | 智谱 GLM、Kimi、豆包、部分 DeepSeek 网关 |
  | `chat_template_kwargs` | `chat_template_kwargs: {"enable_thinking": false}` | llama.cpp server、vLLM |

  `none` 表示从不发送也不探测这些字段；选四个具体取值之一则每次请求都直接带上（不再先试空请求），若服务商拒绝会返回带原文的 HTTP 错误。如果自动试完四种仍为空（或显式指定的参数没生效），返回 `OPENAI_EMPTY`：查词 / 例句映射为 `502` 并提示「模型可能把 token 额度都花在了思考上…请在「模型设置」里改用…」，翻译直接报错而不会悄悄退回中文。
- **流式输出**（`stream: true`，默认关闭）：请求体带 `stream: true`、`Accept: text/event-stream, application/json`；响应为 `text/event-stream` 时逐块解析 SSE `data:` 行，只累加 `choices[0].delta.content`（忽略 `reasoning_content` / `reasoning` 思考增量），忽略 `[DONE]`，遇到流内 `error` 事件按错误处理，最后拼成完整文本交给原有解析逻辑。服务端即使忽略 `stream` 直接回普通 JSON 也能正常处理；超时覆盖整个响应体读取。
- 错误分类：`401/403` → 鉴权失败（`OPENAI_AUTH`），`404` 或「model not found」类 `400` → 模型不存在（`MODEL_MISSING`），`429` → 限流或额度不足（`OPENAI_HTTP`），空回复 → `OPENAI_EMPTY`，其余非 2xx / 连不上 / 超时各有对应文案；查词与例句把鉴权失败、模型不存在、连不上、超时统一映射为 `503` 并带可读原因，`OPENAI_EMPTY` 映射 `502`；翻译把上述错误都当作致命错误直接报错、不会悄悄退回原文。
- 翻译缓存 key 在 OpenAI 模式下是 `openai|{baseUrl}|{model}`，与原有 Ollama 缓存（按 `model`）互不覆盖；`/api/config` 在 OpenAI 模式下不再探测 Ollama。切换 `thinkingOff` / `stream` 不会使已有缓存失效。
- 探测脚本：`cache/probe-openai.mjs` 实测了 Ollama 的 `/v1/models` 与 `/v1/chat/completions`，结果在 `cache/probe-openai.txt`。

### 学习难度（尽量不超纲）

- 设置里的 `level`（默认 `off` 不限）在 `reader/lib/vocab-level.js` 定义（App 侧同源副本 `app/src/core/vocab-level.js`）：`junior / senior / cet4 / cet6 / kaoyan / toefl / sat` 各是离线词典里带对应书目标签的单词集合逐级累加（1,985 / 3,909 / 5,663 / 7,550 / 7,787 / 12,588 / 14,617 词），`off` 表示不限制。
- 翻译提示词：批量与逐行 prompt 在原有句子后追加一句 `Use only vocabulary within the {level} level (…); avoid rare, technical or advanced words beyond that level.`（`levelRule()`），原有 `Translate the following lines into English` / `Translate the following segment into English` 前缀不变，解析与重试逻辑不变。
- 超纲检查（`outOfLevelWords()`）：只认离线词典里能查到的词（精确词形，再按规则还原屈折，如 `replaced → replace`），且该词的书目标签全都不在所选难度的累计集合里才算超纲；词典未收录的词（专有名词、缩写、新词）不判超纲。`off` 时跳过。
- 改写回退（`simplifyLines()`）：一批译文里若有超纲词，就把这些句子连同超纲词列表（`Replace these out-of-level words with simpler words: …`）交回模型改写一次；改写结果通过行数解析与基本合理性检查（非空、长度合理）且超纲词确实变少才替换，否则保留原译；改写失败不报错。每批最多多一次模型请求。
- 实测（`maternion/hy-mt2:1.8b`，4 句）：不限制时平均每句约 4–5 个初中以上词；「初中」时提示词本身已把译文明显简化（如 `repetitive tasks` → `same tasks`、`implement policies` → `make rules`），改写后每句超纲词降到 0–3 个。四级 / 六级这类接近模型默认水平的档位，译文与不限制时基本一致——提示词只是「尽量」，不能保证每个词都不超纲。
- 只影响翻译；查词、例句、分类等不受影响，OpenAI 兼容模式下同样生效。

## 词根词缀分类怎么做的

- **数据来源与许可**：词根词缀数据来自 [CT-mao/cigen](https://github.com/CT-mao/cigen)（MIT License，Copyright (c) 2026），原样放在 `reader/data/cigen/`（`roots_affixes.json`、`LICENSE`），来源、下载日期与清洗说明记在同目录 `SOURCE.md`；页面页脚也有署名链接。
- **清洗**（`reader/lib/roots.js` 启动时在内存完成，不改原始文件）：上游是从 PDF 抽取的 953 条词条 / 275 个词根词缀，噪声很多（OCR 错误、释义错位、重复词、成分拼不回原词）。只保留纯字母、3–28 个字符、2–4 个成分且按顺序拼接后与单词完全一致的词条并按单词去重，释义须含中文，去掉成分链只保留箭头后的助记；最后得到 **666 条词条 / 666 个唯一单词 / 701 个词素**（前缀 115、词根 531、后缀 55）。
- **精选释义**（`reader/lib/root-glossary.js`）：701 个词素的中文释义以人工校订的前缀 / 后缀 / 词根三张词典为准（如 `un-` 不；否定；相反动作、`re-` 再；重新；向后、`cuss` 敲；打），长尾词素才回退到清洗后的上游提示；词根词缀库收录出现 ≥2 次或已校订的 **375 个词素**，全部 `curated:true`、0 个空释义。
- **屈折还原**：`lookupRoot()` / `classifyLines()` 对每个英文词做规则式还原（`-s/-es/-ies/-ed/-ing/-ly/-er/-est` 及双写辅音），命中词库后归到原形，并记录文中形式（`forms`）、出现的译文行号（`lines`，从 0 开始）以及是否出现在标题（`titleHit`）。
- **分类结果**：`classifyLines()` 扫标题与译文，按词素汇总成分组（`groups` 按命中词数、库中词数、前缀 → 词根 → 后缀排序）；`words` 里每个词带释义、助记、成分拆解、文中形式与行号。前端把整篇译文（空行保留为 `''`，保证行号与译文一致）和英文标题提交给 `/api/roots/classify`，拿回后渲染；「加入生词本」用该词首次出现的译文行作为语境句，并带上标题与链接；「定位到译文」直接按行号滚动到 `.line` 并高亮聚焦。
- **进度存储**：已掌握的词素集合存 `localStorage['shiye-classify-mastered']`（键如 `prefix:un`），小测累计统计存 `localStorage['shiye-classify-quiz']`（`{answered, correct}`）；两者都只在本机浏览器，清空掌握记录或重置统计即恢复。
- **实测**：机核那篇 49 行译文 → 1774 词 / 645 个不同单词，命中 21 个词 / 35 次出现 / 41 个词根词缀分组，分类约 6 ms；`/api/roots/library` 约 200 KB、约 8 ms。

## 离线词典（english-vocabulary）怎么做的

- **数据来源与许可**：离线词典来自 [KyleBing/english-vocabulary](https://github.com/KyleBing/english-vocabulary)（BSD 3-Clause License，Copyright (c) 2022-2026, KyleBing；默认分支 `master`，提交 `731240a848dca14e2cf17510f384312b788863c1`，2026-11-08），下载日期 2026-12-28。7 个词库（初中 / 高中 / 四级 / 六级 / 考研 / 托福 / SAT）的 `full_line_jsonl/sentence/正序/<词库>.jsonl` 原样放在 `reader/data/ev/raw/`（共 54,356 行、约 45.6 MB，一词一行 JSON，含音标、词性释义、短语、例句），许可、上游说明与构建记录在同目录（`LICENSE`、`UPSTREAM-README.md`、`SOURCE.md`）；页面页脚也有署名链接。运行时不联网、不调用模型：`reader/lib/dict.js` 启动时把 `dict.json`（约 7.7 MB）读入内存。
- **清洗与合并**（`node reader/scripts/build-ev-dict.mjs`，读 `raw/` 写 `dict.json`，原始文件不动）：上游每个词库同一单词有 A/B 两套副本、多个词库之间也重复，音标写法、释义繁简、例句各不相同，个别条目还有错位。脚本按小写词形合并全部副本：释义去空白、统一中文标点、去掉 `[run-run, running]` 这类词形提示和 `n.` 前缀，只保留含中文的义项，剔除 `(Allot)人名…` 这类专名噪声；词性归一（`vt/vi→v`、`ad→adv`、`a→adj`、`int→interj`，复合词性取规范序第一个）；每个「词性 + 释义」统计在多少副本里出现，只保留主要副本带有的词性或至少两份副本一致的词性（最多 4 条），同一词性取支持最多的释义，按 `n → v → art → adj → adv → num → pron → prep → conj → aux → interj → abbr` 排序；音标取出现最多的美式 / 英式写法，`'`、`,`、`:` 换成 IPA 的 `ˈ`、`ˌ`、`ː`，去掉 `;` / `, ` 之后的异读；例句按英文去重，优先完整句子、包含该词（含常见屈折）的句子，每词最多 8 条；短语按出现次数、长度取前 8 条。结果：**54,356 行 → 14,617 个唯一单词**（可跨书：初中 1,985 · 高中 3,743 · 四级 4,544 · 六级 3,991 · 考研 5,044 · 托福 10,366 · SAT 4,462），其中 13,546 个带例句（**31,284 条**）、7,866 个带短语（**37,162 条**），849 个上游没有音标。
- **查词**：`lookupDict()` 先精确匹配小写词形，再做规则式屈折还原（复用词根词缀的 `baseCandidates()`：`discussed → discuss`、`divided → divide`、`starkly → stark`、`supporting → support`、`collapsed → collapse`）；命中后返回原形 `base`、美式 / 英式音标、多行释义、短语、前 3 条例句与 `exRemaining`。
- **例句**：`generateExamples()` 先把词典例句去掉「复用原文句子」的（`reusesOriginal()`），再去掉 `exclude` 里已经显示的，按每批 3 条返回；「换一批」时已收藏的词典例句固定在最前。词典例句用尽（或这个词没有词典例句）才交给对话模型续写 2 条，此时音标 / 释义仍沿用词典的，避免覆盖生词本里的词典释义。词典批次和模型续写都会写回 `words.json`，并同步生词本里的该词（释义、音标、例句）。
- **生词本里的词**：打开时前端带 `dictOnly:true`，词典收录就直接用词典释义 / 音标 / 短语 / 例句显示并同步生词本，未收录就保留生词本里的内容，不调用模型。
- **实测**：词典加载（7.7 MB JSON）约 100 ms（启动时一次），查词 1 – 2 ms。

## 查词、例句、生词本怎么做的

- **查词（`/api/word`）**：**先查离线词典**（约 1 – 2 ms，不调用模型）。词典未收录的词回退到 Hunyuan-MT，prompt 为 `Translate the following English word into Chinese. Give the common meanings with part of speech, separated by semicolons, without additional explanation.`；模型热时 40 – 400 ms。OpenAI 兼容模式下改用设置的翻译模型，prompt 相同。回退结果按小写词形缓存在 `reader/data/words.json`，第二次查询约 1 – 3 ms。输入会规范化：`Stark`、`“stark,”`、`stark’` 都归到 `stark`；单个字母 `I` 保留大写。
- **例句（`/api/examples`）**：**先用离线词典例句**（每批 3 条，见上文）。词典没有例句或已全部显示时，Ollama 模式下由本机通用对话模型生成，OpenAI 兼容模式下用设置的例句模型（留空则沿用翻译模型），生成一个严格 JSON：`{phonetic, meaning, examples:[{en, zh}×2]}`，prompt 带上了你正在读的那句英文作语境（所以释义会把最贴合句子的义项排在前面）。Ollama 请求带 `think:false` —— `qwen3.5` 这类思考模型不关思考会把 token 预算全花在推理上、返回空响应；同时带 `format:"json"`，服务端再容错剥 ```` ```json ```` 围栏并取第一个 `{` 到最后一个 `}`。`temperature 0.3`、`num_predict 480`。模型结果回写到 `words.json`；如果这个词已经在生词本里，会同步更新音标、释义和例句（词典收录的词保留词典音标 / 释义）。`refresh:true` 跳过缓存换一批。
- **例句不复用原文**：prompt 明确要求两句都是新写的句子、不得照抄或轻微改写原文；返回后再过一遍服务端过滤 `reusesOriginal()` —— 例句与原文句子相同、互相包含，或与原文的词重合度 ≥ 0.7（短句 ≥ 0.9，避免短原文误杀）就丢弃，并把被丢弃的句子写进下一次请求的「不要写成这样」，最多试 3 次凑够 2 句。所以无论模型是否偷懒，展示和收藏的例句都不会是原文。
- **收藏例句（`/api/favorites`）**：只保存 `{id, word, en, zh, addedAt}`，**不保存原文语境句**（即使请求里带了 `context` 也会忽略）；`id` 由小写单词和去标点小写例句拼成，同一句重复收藏自动去重。换一批例句时，已收藏的旧例句会被固定在前面，新例句补在后面（最多显示 4 条），同时写回生词本里该词的例句列表。
- **对话模型选择**：`SHIYE_CHAT_MODEL` 环境变量优先；否则读 `/api/tags`，排除 `hy-mt / hunyuan / embed / ocr / cloud / coder / minicpm / vision / audio / tts / whisper`，再按 `qwen3.5 → qwen3 → qwen2.5 → llama3 → gemma → mistral → deepseek → ornith → glm` 的顺序取第一个。实测本机 `minicpm5:q8_0` 会返回空响应、`glm-ocr` 是 OCR 模型、`*:cloud` 走云端，均已排除。
- **生词本**：`reader/data/vocab.json`，服务端持有、串行原子写入（先写 `.tmp` 再 `rename`）。词条包含单词、音标、释义、例句、来源语境句 / 文章标题 / 链接。前端加入时把弹窗里已有的释义、例句、语境句一并提交，所以不加例句也能先收藏。

## 语音怎么做的

直接复用 `../mesm-tts` 的浏览器端引擎（不经过 8080）：

- `heart` → paradee v3（pdn，自带 OOV 发音，默认音色）
- 其余 9 个（wren / everly / hadley / bryony / maeve / miles / trevor / edwin / hugh）→ Phonon pv 引擎
- 服务端把文本直接交给引擎音素化（pv 音色走直通，不加载 eSpeak NG），生僻词发音可能不准
- 音频按行缓存在前端内存，重复播放不再请求；引擎按 `voice+model` LRU 3 常驻

## 电子书（foliate-js）怎么做的

- **引擎**：采用 MIT 许可的 [foliate-js](https://github.com/johnfactotum/foliate-js)（纯 JS ES modules，无构建步骤），原样放在 `public/vendor/foliate-js/`（`view.js`、`epub.js`、`epubcfi.js`、`progress.js`、`overlayer.js`、`text-walker.js`、`paginator.js`、`fixed-layout.js`、`comic-book.js`、`fb2.js`、`mobi.js`、`search.js`、`tts.js` 及自带 `vendor/zip.js`、`vendor/fflate.js`、`LICENSE`），由 `public/books.js` 按需动态 `import('/vendor/foliate-js/view.js')` 加载。桌面 `server.mjs` 按扩展名输出 `text/javascript`，App 构建时把整个目录复制到 `dist/vendor/foliate-js/`（`FOLIATE_VIEW` 保持为外部动态导入，不打进 bundle）。
- **书库**：`public/books.js` 打开 IndexedDB 数据库 `shiye-books`，`meta` 表存每本书的 `{id, title, author, format, size, addedAt, progress:{cfi, fraction, label, at}}`，`files` 表存原始文件 `ArrayBuffer`。桌面浏览器与 Capacitor WebView 通用，不经过服务端，也没有新增 API。导入时用 foliate 的 `makeBook()` 读元数据（标题、作者、格式），失败的文件不落库。
- **阅读视图**：`#view-book` 是独立于文章阅读的全屏视图，`#book-stage` 有明确高度（桌面 `clamp(26rem, calc(100dvh - 18rem), 54rem)`，窄屏 `calc(100dvh - 20rem)` 最小 20rem），里面动态创建 `<foliate-view id="book-view">`。打开流程：`view.open(file)` → `attachBookSanitizer(view.book)` → `renderer.setStyles(bookCss())` → `view.init({ lastLocation: 保存的 CFI（或 {fraction}） })`（首次打开用 `{ showTextStart: true }`）。`relocate` 事件更新标题 / 进度滑块 / 百分比，并 500 ms 防抖把进度写回 IndexedDB；返回书架或关闭阅读视图时立即保存。`?book=<id>` 用 `history.replaceState` 写入，启动时 `maybeOpenBookFromQuery()` 恢复，回到书架时清掉。
- **主题**：`bookCss()` 读取当前页面 `body` 的计算背景色与文字色，生成注入 iframe 的样式（背景 / 文字 / 链接 / 选中色，以及 `@media (hover: none)` 下禁止系统选词菜单）；切换深浅色时 `setupTheme.update()` 调 `renderer.setStyles(bookCss())` 实时刷新书页。
- **查词**：`view` 的 `load` 事件拿到每章 iframe 的 `doc`，`attachBookWordLookup(doc)` 在 iframe 文档上监听 `click` 与 420 ms 长按，用 `caretRangeFromPoint` / `caretPositionFromPoint` 取词（跳过链接 `a[href]` 与非折叠选区，触屏长按后抑制紧随的 click），再取所在块级元素的上下文（≤360 字）调 `openWordCard(hit, { textContent })`。`openWordCard` 用 `hit.node.ownerDocument.createRange()` 建 Range（兼容主文档与 iframe 文档），`positionWordCard` 用 `wordAnchorRect()` 给 iframe 内 Range 的矩形加上 `frameElement.getBoundingClientRect()` 偏移，所以卡片定位和主页面一样准。高亮按 Range 所属文档的 `CSS.highlights` 设置（iOS 16.6 等不支持 Custom Highlight API 的浏览器自动跳过）。翻页 `relocate` 时关闭单词卡。
- **安全**：`stripBookScripts` 去掉 `<script>`、所有 `on*` 属性、`javascript:` 协议的 `href`/`src` 与 `<iframe>/<object>/<embed>`；`attachBookSanitizer` 在 `load` 事件里把 `detail.allow` 设为 `false` 拒绝 `isScript`，并在 `data` 事件里对 HTML / XML 内容再清洗一遍。测试夹具里章节内的 `<script>` 与 `<p onclick>` 都不会执行或保留。
- **与网页阅读切换**：开始读文章（`startRead`）前先关闭阅读视图；进入阅读视图（`leaveDocForBook`）会停掉朗读 / 翻译、关闭单词卡 / 分类 / 目录弹窗并隐藏文章与首页；删除正在读的书会先关闭视图。`←` / `→` 方向键在没有弹窗打开、焦点不在输入框时翻页。
- **iOS 16.6 兼容**：`epub.js` 解析 OPF 元数据时调用 `Object.groupBy` / `Map.groupBy`（Safari 17.4+ 才有），iOS 16.6 WebKit 上导入会报 `undefined is not a function (near '...Object.groupBy...')`。`books.js` 在顶部（动态加载 foliate 之前）安装符合规范的降级实现（`Object.groupBy` 返回 null 原型对象、可枚举可写可配置，`Map.groupBy` 用 SameValueZero 键，支持任意可迭代对象与索引参数），原生方法存在时不覆盖。App 浏览器测试在 `Page.addScriptToEvaluateOnNewDocument` 里删掉这两个原生方法后跑完整套件（含 EPUB 导入 / 渲染 / 查词），桌面浏览器测试也有独立的降级断言。

## 实测（本机，i7 级 CPU，无 GPU）

| 场景 | 结果 |
| --- | --- |
| 机核 49 行中文 → 英文（1.8B） | 18.3 – 22.7 s，约 0.4 s/行 |
| 同上（7.5B） | 80.7 s |
| 同上，缓存命中 | 约 100 ms |
| 阮一峰周刊 169 行，翻到第 7 行后停止 | 约 4 s，已翻行保留 |
| Paul Graham 长文（英文原文，400 行上限） | 抽取 1.3 – 4.4 s，不调用模型 |
| 一行英文 TTS（heart） | 9 – 110 ms（数百倍实时） |
| 一行英文 TTS（edwin / hadley） | 30 – 550 ms（10 – 90 倍实时） |
| 单词查词（Hunyuan-MT 2 1.8B，热，词典未收录的词） | 40 – 400 ms；缓存命中 1 – 3 ms |
| 离线词典查词（命中，含屈折还原、短语、例句） | 约 1 – 2 ms（纯内存） |
| 离线词典加载（7.7 MB JSON，服务启动时一次） | 约 100 ms |
| 例句（`qwen3.5:latest`，热，词典例句用完后） | 1.7 – 2.1 s；换一批同量级 |
| 例句生成（模型冷启动，首次） | 约 10 s（加载 6.14 GB 模型） |
| 词汇分类（49 行译文 → 21 个词 / 41 个词根词缀分组） | 约 6 ms（纯内存索引） |
| 词根词缀库首次加载（375 个词素 + 666 个单词，约 200 KB） | 约 8 ms |

## 测试

```powershell
node reader/test-extract.mjs         # 抓取 / 正文抽取管线：辅助函数、挑战页 / 登录页 / 已删除页识别、微信 cgiDataNew 解码、JSON-LD、容器与密度回退、备选 URL 与移动 UA 重试、docsify 路由与 `_sidebar.md` 解析（本地夹具 + 桩 fetch，不访问外网）（77 项）
node reader/test-server.mjs          # 服务端：配置、静态资源、NDJSON 流、分批懒翻译、缓存、TTS、离线词典、查词/例句/生词本/收藏例句、阅读历史、订阅（RSS / Atom 发现、解析、刷新、已读）、docsify 目录、词根词缀库/查词/分类、模型设置、学习难度、OpenAI 兼容 mock（含关闭思考探测/流式 SSE、中途停止会中止上游请求）、错误码（215 项）
node reader/tests/browser-test.mjs   # 无头 Chrome：完整用户流程（含分批懒翻译与滚动续翻、停止/继续、朗读自动续翻、朗读跳过没有英文文本的行（不提示不暂停）、音色自定义菜单、离线词典词卡、设置弹窗的两个标签页与学习难度、词汇分类学习四个标签页、阅读历史弹窗、移动端单行朗读栏与音色菜单、顶栏订阅/生词本仅图标且 360 px 不溢出、各底部抽屉高度不被压扁、无 Popover API 的单词卡回退（点按 / 长按 / × 关闭）、设置 legend 单行、iOS 16 样式静态守卫、单词卡固定 × / 点空白关闭、控件无系统点按高亮、电子书（导入 EPUB、foliate-js 渲染、脚本与 `onclick` 清洗、主题实时切换、书页点词查离线词典与定位、目录、翻页 / 滑块 / 方向键、进度保存与恢复、删除，以及 390 px 手机布局））+ 截图到 reader/out/screens/（210 项）
```

`test-extract.mjs` 在 9468 端口起一个只读夹具服务，用 `fetchArticle()` 走完每种页面类型（正常文章、短文章、短笔记、公众号、JSON-LD、密度回退、容器、各类拦截页、404、非网页），再通过替换 `globalThis.fetch` 验证知乎 / B 站备选链接、移动 UA 重试、全部失败时的错误码与调用方中止。

`test-server.mjs` 不带参数时会自己在 9460 端口起一个主测试服务（`SHIYE_DATA_DIR` 指向临时目录，默认本地 Ollama + 学习难度「不限」，不碰 `reader/data/` 与正在运行的 8081；传 `baseUrl` 参数则改为只读地打那个服务）；文章缓存目录 `reader/cache/` 是共用的。`browser-test.mjs` 同样会在 9444 端口起自己的服务实例（临时数据目录），不会读写你在 8081 上保存的设置。

学习难度段（在 OpenAI 兼容隔离子进程里，mock 上游按「junior」提示返回含超纲词的英文，改写请求返回 `It is simple.`）验证：`/api/config` 的 `levels` 8 项与词数（1985 / 14617）、未知难度 `400`、保存后 `/api/config` 的 `settings.level` 回显、`level` 只在「非不限」时进入翻译 prompt（默认 `off` 不带词汇规则）、翻译 prompt 含 `Use only vocabulary within the junior high school level`、超纲句触发改写请求且改写 prompt 列出超纲词（`artificial, intelligence, ubiquitous`）、改写结果被采用、按难度分键缓存（`off` 与 `junior` 互不复用）、切回 `off` 复用旧缓存。

阅读历史段（同在 OpenAI 兼容隔离子进程里，fixture 另提供 `/two` 第二篇文章）验证：每次成功读取只记一条（重读缓存移到最前、不重复）、最新一篇在前、`DELETE /api/history?url=…` 删一条、缺 `url` 返回 `400`「缺少 url」、`POST /api/history` 返回 `405`、`DELETE /api/history` 清空。`browser-test.mjs` 的对应断言：左上角品牌按钮打开历史弹窗且当前文章排第一并标「正在阅读」、计数与「清空历史」可用、关闭按钮、点当前条目只关闭弹窗不重载、移动端弹窗适配 390px、清空需要两次点击且清空后显示空状态与禁用按钮（只在自起服务实例上做破坏性清空）。

订阅与 docsify 目录段（夹具提供 RSS `/feed.xml`、Atom `/atom.xml`、带 `<link>` 的 `/blog/`、无 `<link>` 的 `/nofeed/`、docsify 文档站 `/docs/`；另起一个只提供坏 `<link>` + 页面目录下 `/broken/feed.xml` 的小夹具）：`GET /api/subscriptions` 初始为空、从网站地址发现 `<link rel="alternate">` 订阅源（标题、条目、摘要去 HTML、作者、时间、相对链接补全）、同一订阅源再订一次是更新（`existed:true`）、标记单条已读 / 整个源已读、刷新保留已读标记、`refresh` 单个与全部、无 `<link>` 时按常见路径找到 `/atom.xml`、坏 `<link>` 时按页面所在目录找到 `/broken/feed.xml`、主服务上找不到订阅源 `422`、空地址 / 非 http(s) `400`、订阅源 404 → `502` 且带状态码、刷新不存在的源 `404`、`DELETE ?id=` 与缺 `id` `400`、`GET /api/subscriptions/refresh` 返回 `405`；docsify 页面的 `meta.doc.nav`（标题、hash 路由、层级、首页链接）与缓存命中时保留 `nav`。`test-extract.mjs` 覆盖 `docsifySidebarUrls` / `parseDocsifySidebar` 纯函数（`?id=` 去重、外链保留、锚点与纯文本分组丢弃、自定义侧栏名、`loadSidebar: false`）。

分批懒翻译段（主测试服务的样例文章 49 行 + OpenAI 兼容隔离子进程的 4 行 fixture）：`meta.batch = 10`、首次请求只发前 10 行、标题随首批翻译、`done.next = 10 / translated = 10 / total = 49 / range = [0,10]`、`progress` 带 `range` 且按整篇计数；循环带 `from: next` 续翻，每批命中缓存、不重翻标题、只翻 `[from, from+10)`、`done` 累计 `translated`、区间依次为 `0-10 10-20 20-30 30-40 40-49`，最后 `next = -1`；完整缓存 `from: 0` 一次性回放全部行且不调用模型；`count: 2` 覆盖批大小、单请求含标题 + 2 行、`from: 2` 命中部分缓存只翻第 3–4 行且不重翻标题、历史只在首批记一条、完整缓存 0 请求、`from: 99` 为 no-op；第一批还没翻出任何一行就被中止（mock 延迟 + `AbortController`）不会留下空缓存，下次打开正常翻译。

`browser-test.mjs` 的懒翻译断言（本地 fixture 20 行，按 URL 区分缓存）：首批进行中 `正在翻译第 1–10 行…` 且全部行为骨架；点「停止翻译」→ `已停止翻译 · 0 / 20 行`、哨兵行显示 `继续翻译 · 剩 20 行` 并位于第一个未翻行前；点哨兵行 → 只翻 10 行（`已翻译 10 / 20 行 · 下滑继续翻译`、哨兵 `继续翻译 · 剩 10 行` 在视口外、结束标记隐藏、播放可用）；滚到哨兵行 → 自动续翻到 `20 行 · 翻译完成`、哨兵消失、结束标记出现；新文章首批 10 行后点「一键阅读」→ 朗读越过第 10 行（`waitForLine` 自动续翻下一批）→ 停止朗读。词卡段的「词典词」改为从译文里挑第一个带 3 条词典例句的词并从 `/api/word` 推导断言，不再依赖模型某次译文里的具体单词。

`test-server.mjs` 的 OpenAI 兼容部分会另起一个隔离子进程（优先端口 9462，`SHIYE_DATA_DIR` 指向临时目录，不碰 `reader/data/`），配一个本地 mock 上游（9464）与本地文章 fixture（9463）；这些测试端口（含 9460 / 9461）被别的程序占用时会自动换下一个空闲端口：验证设置读写、API Key 不回传、`/api/settings/test`、401 映射 503、查词/例句/`/api/read` 走兼容接口与缓存命名空间、切回 Ollama、`clearKey` 等；mock 里另有 4 个模拟思考模型（分别只认 `reasoning_effort:"none"`、`enable_thinking:false`、`thinking.type=disabled`、`chat_template_kwargs`，其中一个会对不认识的参数回 `400`）和 SSE 流式响应，用来验证「自动」逐个探测并记住、400/422 跳过、显式参数直发、空回复 `502 OPENAI_EMPTY`、`none` 不发参数，以及流式下的查词 / 例句 / 整篇翻译。这些用例里的查词 / 例句词都换成了词典未收录的现代词（`podcast`、`selfie`、`emoji`、`webinar`、`chatbot`、`remake`、`sequel`、`indie`、`gameplay`、`plainword` 等），所以仍会走到模型；另有一条断言验证词典例句完全在本地给出、不向兼容接口发任何请求。主服务只做只读的 `GET /api/settings` 检查。离线词典段验证：`features.dictionary`、`/api/dict/info` 的来源 / BSD-3-Clause 署名与 54,356 → 14,617 / 31,284 / 37,162 的统计、词典命中（`resilient` 的释义 / 音标 / 例句 / 书目标签、大小写与标点规范化、`discussed → discuss` 含短语、`divided → divide` 8 条短语 3 条例句）、词典未收录词回退 Hunyuan-MT 与缓存、`dictOnly` 不调模型；例句段验证词典例句优先（`stark` 的 6 条例句分两批、`exclude` 翻到下一批、用尽后由对话模型续写且保留词典释义 / 音标）、收藏的词典例句在换一批时固定在最前、词典批次写回生词本并覆盖机器翻译的释义；另起一个无对话模型的隔离子进程（9461，临时数据目录）验证：没有对话模型时词典查词与词典例句照常可用、词典例句用尽后返回 503 并提示「离线词典里的例句已经全部显示」、未收录词仍能走 Hunyuan-MT 且结果被缓存。词根词缀段验证：`features.roots`、词库来源与 MIT 署名、953 → 666 / 701 的清洗数字、375 个词素全部有精选释义、`un-` / `re-` / `pre-` 释义修正、`discuss = dis- + cuss`、屈折查词（`discussed` / `supporting` / `collapsed`、大小写、未收录词、缺词 / 非英文 / 方法不允许）、小文本与样例文章的分类统计、文中形式 / 行号 / 标题命中、分组字段完整性，以及空文本、`lines` 非数组、超大请求体 `413` 等错误码。

`browser-test.mjs` 会自己拉起独立 profile 的 headless Chrome（9445 端口）和一个 mock OpenAI `/v1/models`（9456 端口），不碰你正在用的浏览器；
覆盖：首页 → 设置（默认打开「模型设置」标签页、Ollama 默认、切 OpenAI 兼容、空 Base URL 校验、关闭思考与流式选项、Key 显示/隐藏、测试连接与模型建议、「学习难度」标签页 8 档默认「不限」且隐藏「测试连接」、方向键切换标签页、选「初中」并保存、保存后引擎状态切换、重开回显且不回显 Key、回显已保存难度、恢复默认含难度回到「不限」、快照恢复）→ 分批懒翻译（停止 / 哨兵继续 / 滚动续翻 / 朗读自动续翻，见上段）→ 样例文章（缓存命中）骨架屏 → 翻译完成 → 阅读历史弹窗（品牌按钮打开、当前文章第一、关闭、点当前条目保持页面）→ 点击查词（词典释义、音标、来源行「离线词典 · 高中 / 托福」、3 条词典例句与「离线词典 · 可朗读 · 点 ☆ 收藏」）→ 单词高亮 → 换一批（词典例句用尽后由对话模型续写 2 条，词典释义 / 音标 / 来源行保留，校验不复用原文）→ 例句播放/播完复位 → 收藏例句 → 加入生词本 → 生词本抽屉（生词 / 收藏例句两个标签页、方向键切换）→ 收藏页不含原文 → 取消收藏与再从生词条目收藏 → **词汇分类学习**（按钮徽标 21、模态与 `closedby`、四个标签页初始状态、统计 21 / 41 / 35、41 组默认展开前 2 组、`summary` 内无标题、展开第三组、角色筛选、标记已掌握与 `localStorage`、从分类面板加入 / 移出生词本并校验语境句、定位译文行并关闭面板、方向键 / `Home` / `End` 切换标签页、词库 375 项、按单词与中文释义搜索、后缀筛选、词库内掌握切换、闪卡显示答案 / 认识了 / 再想想、小测作答 / 反馈 / 下一题 / 累计统计 / 重置、关闭按钮回焦、`Esc` 与点外关闭）→ 长按查词 → `Esc` 关闭并清高亮 → 点页面空白处与点正文里非英文的文字都能关闭单词卡（点另一个英文词则切换）→ 单词卡的词根词缀拆解（`divided → divide`）→ 屈折词卡（`starkly → 原形 stark · 托福`、短语 `stark effect`、词典批次，换一批翻到下一批 3 条）→ 一键阅读 → 行高亮 → 停止 → 换音色（打开自定义音色菜单、确认在视口内且当前音色带勾、点 Edwin 后菜单关闭且按钮显示 Edwin）→ 停止翻译 → 返回首页后分类状态复位 → 深色 → 移动端点词（词典数据）与生词本 / 收藏例句抽屉、移动端词汇分类抽屉与词库、移动端模型设置抽屉、移动端阅读历史抽屉（两次点击清空 → 空状态）、移动端朗读栏单行且滚动后仍保持约 55px、移动端音色菜单在屏内打开且 `Esc` 关闭、移动端单词卡头部 × 在正文滚动后位置不变、点空白关闭单词卡 → 英文原文页，并断言控制台无报错。
测试开始时会清掉浏览器里的分类掌握记录与小测统计（`shiye-classify-mastered`、`shiye-classify-quiz`）和 IndexedDB 书库（`shiye-books`），快照 `GET /api/settings` 并在结束时原样恢复（不会发送 `clearKey`、不会覆盖已保存的 API Key）；同时会清空生词本与收藏例句，结束时会留下一个查过的词（`disappointment`）和它的一条收藏例句作为演示；不需要可直接在生词本里删掉。

电子书段（桌面 17 项 + 移动 15 项，共用 `tests/epub-fixture.mjs` 生成的《The Little Garden》两章 EPUB）：空书架与计数、导入后的标题 / 作者 / 格式 / 大小 / 状态行、`foliate-view` 渲染正文与 `?book=`、目录计数 2、`<script>` / `onclick` 被清掉、深色 → 浅色 → 深色实时主题、书页里点 `recent` 弹出离线词典词卡且卡片按 iframe 偏移定位在词下方、目录两章并跳转 Chapter Two、下一页 / 上一页、进度滑块跳到 0.5 后 `ArrowRight` 翻页、返回书架显示 `已读 N% · 章节名` 并清掉 `?book=`、重开恢复到保存位置、删除回空态、关闭回首页；移动段另断言 390 px 下顶栏五按钮仅图标一行、书架底部抽屉高度（≥75vh）与面板高度、阅读舞台 / 上下页 / 滑块在视口内、书页点词词卡在视口内且横向覆盖单词、删除与关闭。

## 已知限制

- 只做**中 → 英**；英文页面直接朗读原文，不做反向翻译。
- 完全由脚本渲染的页面（如微博头条文章、部分 SPA）抓不到，需要先渲染成静态 HTML；带人机验证的站点（36氪 WAF、今日头条）或 403 站点（豆瓣）只能给出提示，知乎等限流站点偶尔会 403。
- 图片、表格结构不保留，正文按句切成纯文本行。
- 首行翻译前要等模型加载（1.8B 约 2 s），期间只有骨架屏。
- 400 行上限、每行 150 字，是朗读体验与延迟的折中。
- 查词只支持**英文单词**（`A–Z`、撇号、连字符，最长 48 字符）：中文、数字、多词短语会被前端忽略或由服务端返回 `400`。缩写（`don't`、`well-known`）整词查询。
- 离线词典收录的是 7 个考试词库的 14,617 个词：现代词（`podcast`、`selfie`、`emoji`、`webinar`、`chatbot`、`rpg`…）和人名 / 生造词不在其中，这些词仍走 Hunyuan-MT 直译（没有音标）或对话模型；屈折还原是规则式的，不规则变形、复合词可能认不出（认不出就按未收录处理）。849 个词上游没有音标；1,071 个词没有例句、6,751 个词没有短语；每词最多 8 条例句、8 条短语（卡片上显示前 4 条短语、每批 3 条例句）。音标取出现最多的写法、释义取支持数最高的一条，个别条目仍可能残留上游的小瑕疵。词典是静态数据，不随模型设置变化；OpenAI 兼容模式下只有词典未收录的词和用尽的例句才取决于你配置的模型质量。
- 例句模型冷启动首次约 10 s（6.14 GB 模型载入内存，之后 `keep_alive:'20m'` 保持 20 分钟）；卡片会提示「首次使用需要加载模型」。
- 例句质量取决于本机装的对话模型；如果对话模型不支持 `think` 参数或返回空，会自动去掉 `think` 再试一次。极少数情况下模型 3 次都只肯复述原文，接口会返回 `502 例句生成失败，请再试一次`。OpenAI 兼容模式不发送 `think`，而是按「关闭思考」设置处理（默认自动探测并记住，见上文）；若模型始终返回空内容会得到 `502` 与可读提示，而不是悄悄回退。
- 模型设置只保存在本机 `reader/data/settings.json`（明文 API Key 仅存于此文件，请勿把该文件提交或分享）；设置是全局的，没有多用户隔离。OpenAI 兼容模式的翻译模型下拉只有当前设置的一个模型，想换模型请到「模型设置」里改；语音合成始终走本机 mesm-tts，与模型来源无关。
- 生词本与收藏例句都存在本机 `reader/data/`（`vocab.json`、`favorites.json`），没有账号与多端同步；单词卡、生词条目、收藏例句里的 ▶ 都用当前选中的音色单独合成，不随全文朗读进度走，播完自动停、再点一次也能停；关闭单词卡或生词本时正在播的例句会停。
- 收藏例句按「单词 + 例句」去重，不检查同一个词的两条例句之间的语义重复。
- 词根词缀分类是**规则 + 精选词典**，不调用模型：只认词库里由词根词缀构成的 666 个单词（如 `study`、`symbol`、`disappointment` 不在词库，不会出现在分类结果里），屈折还原是规则式的，遇到不规则变形或复合词可能认不出来；词素释义来自人工精选词典，仍有长尾词素的释义偏简略。
- 词根词缀库收录出现 ≥2 次或已校订的 375 个词素，少数词素在词库全量 701 个里只出现 1 次、不在库中展示；上游数据来自 PDF 抽取，虽然经过清洗仍可能残留个别不准确的助记或释义。
- 分类结果、掌握状态与小测统计都只在本机浏览器（分类结果不落盘，掌握状态与小测统计存 `localStorage`），换浏览器或清站点数据后需重新标记。
- 阅读历史只保存在本机（`reader/data/history.json`，App 里是 SQLite 的 `history` 表），没有多端同步；最多保留 100 条，同一链接只留一条；清空历史不会删译文缓存，反之清缓存也不影响历史。
- 订阅只保存在本机（`reader/data/subscriptions.json`，App 里是 SQLite `settings` 表的 `subscriptions` 键），没有多端同步，也不自动定时刷新（打开 App / 服务不会在后台拉取，只在点「刷新」或「刷新全部」时联网）；每个源最多 50 条，只保存标题、链接、摘要（纯文本、≤280 字）、作者、时间，不预存正文——点开条目时才抓正文并翻译。只支持 RSS / Atom / RDF / JSON Feed；被反爬拦截的站点（403 / 429 / 503）或连不上的站点会给出原因，页面上的 `<link>` 失效时会多花约 10 s 超时后才去试常见路径。界面没有「全部已读」按钮（接口支持）。docsify 目录只读站点根目录的侧栏文件，不递归子目录的 `_sidebar.md`；目录只在读取时生成，侧栏取不到就不显示按钮。
- 电子书库存在浏览器 IndexedDB（`shiye-books`），没有服务端备份与多端同步，清除站点数据或卸载 App 会一起删掉；只支持 foliate-js 能解析的格式（EPUB / MOBI / AZW3 / FB2 / CBZ 等），不支持 PDF、加密 DRM 电子书与书内图片放大 / 批注；书页内只有查词（离线词典 / 词根词缀 / 生词本 / 例句），暂无逐行中英对照与朗读；进度按 foliate 的 CFI / 百分比记录，换字号或窗口尺寸后可能落在附近段落；iOS 16.6 不支持 CSS Custom Highlight API，书页里查词不高亮单词（单词卡照常弹出）。

## 目录

- `server.mjs` — HTTP 服务（静态资源 + 接口 + 磁盘缓存）
- `lib/extract.js` — 抓取、编码识别、多候选正文抽取（webxtract text / document、微信、JSON-LD、容器、密度回退）、备选 URL 与移动 UA 重试、URL 校验
- `lib/extract-core.js` — 抽取辅助纯函数（与 App 共用）：实体解码、`htmlToText`、`markdownText`、拦截页识别、`fallbackUrls`、`weixinContent`、`jsonLdArticleBody`、`containerTexts`、`readabilityText`、`htmlTitle`、docsify 路由 / 侧栏（`docsifyUrls`、`docsifySidebarUrls`、`parseDocsifySidebar`）
- `lib/feed-core.js` — 订阅纯函数（与 App 共用）：订阅源发现与常见路径回退、feedsmith 解析结果归一化、`parseFeedText`、条目合并、`loadFeed`（输入网页或订阅地址 → 订阅源）
- `lib/subscriptions.js` — 订阅读写（`reader/data/subscriptions.json`、原子写）：添加 / 删除、刷新合并、标记已读
- `lib/text.js` — 分句/分行/语言判断
- `lib/dict.js` — 离线词典：启动时读入 `data/ev/dict.json`，`lookupDict()`（精确 + 屈折还原）、`getDictInfo()`
- `lib/roots.js` — 词根词缀：cigen 数据清洗与索引、屈折还原（`baseCandidates()`，离线词典也用）、`lookupRoot()`、`classifyLines()`、`getRootLibrary()`
- `scripts/build-ev-dict.mjs` — 离线词典构建脚本：合并清洗 `data/ev/raw/*.jsonl` → `data/ev/dict.json`
- `lib/root-glossary.js` — 人工精选的前缀 / 后缀 / 词根中文释义词典
- `lib/settings.js` — 模型设置读写（`reader/data/settings.json`、原子写）、Base URL 规范化、公开字段脱敏、`thinkingOff` 取值校验、OpenAI 兼容 `/models` 探测
- `lib/history.js` — 阅读历史读写（`reader/data/history.json`、原子写）：去重移到最前、按时间倒序、上限 100 条、删除单条 / 清空
- `lib/translate.js` — Hunyuan-MT prompt、批量、重试、逐行兜底、模型选择、通用 `generate`（支持 `think`/`format`）、OpenAI 兼容 `generateOpenAi`（四种关闭思考参数自动探测并记忆、SSE 流式解析）、错误分类与可用性判断
- `lib/words.js` — 单词规范化、查词（离线词典优先，未收录按 provider 走 Hunyuan-MT 或 OpenAI 兼容翻译模型）、对话模型选择、例句（离线词典例句优先，用尽后由对话模型续写）prompt 与 JSON 解析、例句不复用原文的过滤与重试、生词本与收藏例句读写
- `lib/tts.js` — 复用 mesm-tts 引擎，WAV 编码，音色表
- `public/` — `index.html` / `style.css` / `app.js`（零依赖，原生 ES 模块）；`books.js`（电子书书库与阅读逻辑）；`vendor/foliate-js/`（foliate-js 及自带的 zip.js、fflate.js、LICENSE，MIT / BSD-3-Clause）
- `data/` — 运行时数据：`settings.json`（模型来源，API Key 仅存于此）、`words.json`（查词/例句缓存）、`vocab.json`（生词本）、`favorites.json`（收藏例句，不含原文）、`history.json`（阅读历史）、`subscriptions.json`（订阅源与条目）；`cigen/`（词根词缀原始数据 `roots_affixes.json`、`LICENSE`、`SOURCE.md`，只读）；`ev/`（离线词典：`raw/*.jsonl` 7 个词库原始文件、`dict.json` 合并清洗结果、`LICENSE`、`UPSTREAM-README.md`、`SOURCE.md`）
- `test-extract.mjs`、`test-server.mjs`、`tests/browser-test.mjs` — 抓取管线单元 / 夹具测试、冒烟与端到端测试；`tests/epub-fixture.mjs` 是桌面与 App 测试共用的 EPUB 夹具（store-only ZIP + CRC32 生成《The Little Garden》两章，含脚本 / `onclick` 清洗断言）
- `out/` — 测试产物（样例文档、TTS 样例、截图；`09-word-card`、`09b-word-card-roots`、`09c-word-card-dictionary`、`10-vocab`、`11-word-card-mobile`、`12-vocab-mobile`、`13-favorites`、`14-favorites-mobile` 为查词（`09` 词典释义 + 模型续写例句，`09b` 词根词缀拆解，`09c` 屈折词卡：原形 / 短语 / 词典例句）、生词本与收藏例句；`15-settings-ollama`、`16-settings-openai`、`16b-settings-openai-thinking`、`17-hero-openai`、`18-settings-mobile` 为模型设置，其中 `16b` 为滚动到底部的关闭思考 / 流式输出选项；`19-classify-article`、`20-classify-library`、`21-classify-flash`、`22-classify-quiz`、`23-classify-mobile`、`24-classify-library-mobile` 为词汇分类学习的四个标签页与移动端抽屉）
