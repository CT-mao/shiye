// 拾页 Shiyé — reader front end (vanilla ES module).
import { listBooks, addBook, getBookBuffer, updateBook, deleteBook, loadFoliate, attachBookSanitizer } from './books.js'

const $ = (id) => document.getElementById(id)
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

const el = {
  hero: $('view-hero'),
  doc: $('view-doc'),
  footer: $('footer'),
  form: $('url-form'),
  input: $('url'),
  submit: $('submit-btn'),
  error: $('url-error'),
  model: $('model'),
  modelNote: $('model-note'),
  enginePill: $('engine-pill'),
  engineText: $('engine-text'),
  themeToggle: $('theme-toggle'),
  back: $('back-btn'),
  docNavBtn: $('doc-nav-btn'),
  docNavCount: $('doc-nav-count'),
  navDialog: $('nav-dialog'),
  navClose: $('nav-close'),
  navList: $('nav-list'),
  navSub: $('nav-sub'),
  navEmpty: $('nav-empty'),
  subsBtn: $('subs-btn'),
  subsCount: $('subs-count'),
  subsView: $('view-subs'),
  subsBack: $('subs-back'),
  subsTitle: $('subs-title'),
  subsTabFeeds: $('subs-tab-feeds'),
  subsTabDiscover: $('subs-tab-discover'),
  subsTabCount: $('subs-tab-count'),
  subsPanelFeeds: $('subs-panel-feeds'),
  subsPanelDiscover: $('subs-panel-discover'),
  subsForm: $('subs-form'),
  subsUrl: $('subs-url'),
  subsAdd: $('subs-add'),
  subsStatus: $('subs-status'),
  discoverStatus: $('discover-status'),
  subsList: $('subs-list'),
  subsEmpty: $('subs-empty'),
  subsEmptyDiscover: $('subs-empty-discover'),
  subsCountText: $('subs-count-text'),
  subsRefresh: $('subs-refresh'),
  discoverCats: $('discover-cats'),
  discoverList: $('discover-list'),
  booksBtn: $('books-btn'),
  shelf: $('view-shelf'),
  shelfBack: $('shelf-back'),
  shelfTitle: $('shelf-title'),
  booksFile: $('books-file'),
  booksImport: $('books-import'),
  booksStatus: $('books-status'),
  booksList: $('books-list'),
  booksEmpty: $('books-empty'),
  booksCountText: $('books-count-text'),
  booksPanel: $('books-panel'),
  bookView: $('view-book'),
  bookBack: $('book-back'),
  bookTocBtn: $('book-toc-btn'),
  bookTocCount: $('book-toc-count'),
  bookSource: $('book-source'),
  bookTitle: $('book-title'),
  bookMeta: $('book-meta'),
  bookPrev: $('book-prev'),
  bookNext: $('book-next'),
  bookProgress: $('book-progress'),
  bookPercent: $('book-percent'),
  bookPlay: $('book-play'),
  bookPlayLabel: $('book-play-label'),
  bookStatus: $('book-status'),
  bookClassifyBtn: $('book-classify-btn'),
  bookClassifyBadge: $('book-classify-badge'),
  bookVoiceBtn: $('book-voice-btn'),
  bookVoiceName: $('book-voice-name'),
  bookStage: $('book-stage'),
  bookLoading: $('book-loading'),
  bookTocDialog: $('book-toc-dialog'),
  bookTocClose: $('book-toc-close'),
  bookTocList: $('book-toc-list'),
  bookTocSub: $('book-toc-sub'),
  bookTocEmpty: $('book-toc-empty'),
  docTitle: $('doc-title'),
  docTitleEn: $('doc-title-en'),
  docSource: $('doc-source'),
  docMeta: $('doc-meta'),
  play: $('play-btn'),
  playLabel: document.querySelector('#play-btn .play-label'),
  status: $('reader-status'),
  progress: $('translate-progress'),
  stopRead: $('stop-read'),
  voiceBtn: $('voice-btn'),
  voiceName: $('voice-name'),
  voiceMenu: $('voice-menu'),
  voiceGroups: $('voice-groups'),
  voiceCount: $('voice-count'),
  readingBtn: $('reading-btn'),
  bookReadingBtn: $('book-reading-btn'),
  aaPanel: $('aa-panel'),
  aaSmaller: $('aa-smaller'),
  aaLarger: $('aa-larger'),
  aaSizeValue: $('aa-size-value'),
  aaLeading: $('aa-leading'),
  aaWidth: $('aa-width'),
  aaWidthRow: $('aa-width-row'),
  aaBilingual: $('aa-bilingual'),
  aaBilingualRow: $('aa-bilingual-row'),
  aaTheme: $('aa-theme'),
  aaFocus: $('aa-focus'),
  aaKeys: $('aa-keys'),
  aaReset: $('aa-reset'),
  readProgress: $('read-progress'),
  readProgressBar: $('read-progress-bar'),
  toTop: $('to-top'),
  toTopPct: $('to-top-pct'),
  wpHead: document.querySelector('#word-pop .wp-head'),
  vocabSearch: $('vocab-search'),
  vocabSort: $('vocab-sort'),
  classifyBtn: $('classify-btn'),
  classifyBadge: $('classify-badge'),
  chatBtn: $('chat-btn'),
  bookChatBtn: $('book-chat-btn'),
  chatDialog: $('chat-dialog'),
  chatClose: $('chat-close'),
  chatClear: $('chat-clear'),
  chatSub: $('chat-sub'),
  chatBody: $('chat-body'),
  chatEmpty: $('chat-empty'),
  chatEmptyHint: $('chat-empty-hint'),
  chatPrompts: $('chat-prompts'),
  chatSetup: $('chat-setup'),
  chatTurns: $('chat-turns'),
  chatForm: $('chat-form'),
  chatInput: $('chat-input'),
  chatSend: $('chat-send'),
  chatNote: $('chat-note'),
  engineLlm: $('engine-llm'),
  engineOffline: $('engine-offline'),
  lines: $('lines'),
  docEnd: $('doc-end'),
  toast: $('toast'),
  live: $('live'),
  settingsBtn: $('settings-btn'),
  vocabBtn: $('vocab-btn'),
  vocabCount: $('vocab-count'),
  brandBtn: $('brand-btn'),
  historyDialog: $('history-dialog'),
  historyClose: $('history-close'),
  historyList: $('history-list'),
  historyEmpty: $('history-empty'),
  historyCount: $('history-count'),
  historyClear: $('history-clear'),
  settingsDialog: $('settings-dialog'),
  settingsClose: $('settings-close'),
  settingsForm: $('settings-form'),
  settingsStatus: $('settings-status'),
  settingsOllamaFields: $('settings-ollama-fields'),
  settingsOllamaUrl: $('settings-ollama-url'),
  settingsOpenaiFields: $('settings-openai-fields'),
  providerOllama: $('provider-ollama'),
  providerOpenai: $('provider-openai'),
  settingsBaseUrl: $('settings-base-url'),
  settingsApiKey: $('settings-api-key'),
  settingsKeyToggle: $('settings-key-toggle'),
  settingsClearKey: $('settings-clear-key'),
  settingsTranslateModel: $('settings-translate-model'),
  settingsChatModel: $('settings-chat-model'),
  settingsThinkingOff: $('settings-thinking-off'),
  settingsStream: $('settings-stream'),
  settingsModels: $('settings-models'),
  settingsReset: $('settings-reset'),
  settingsTest: $('settings-test'),
  settingsSave: $('settings-save'),
  settingsTabModel: $('settings-tab-model'),
  settingsTabLevel: $('settings-tab-level'),
  settingsPanelModel: $('settings-panel-model'),
  settingsPanelLevel: $('settings-panel-level'),
  wordPop: $('word-pop'),
  wpWord: $('wp-word'),
  wpPhonetic: $('wp-phonetic'),
  wpSpeak: $('wp-speak'),
  wpClose: $('wp-close'),
  wpMeaning: $('wp-meaning'),
  wpSource: $('wp-source'),
  wpRoots: $('wp-roots'),
  wpRootList: $('wp-root-list'),
  wpContext: $('wp-context'),
  wpPhrases: $('wp-phrases'),
  wpPhraseList: $('wp-phrase-list'),
  wpExamples: $('wp-examples'),
  wpExamplesHint: $('wp-examples-hint'),
  wpExampleList: $('wp-example-list'),
  wpNote: $('wp-note'),
  wpAdd: $('wp-add'),
  wpExamplesBtn: $('wp-examples-btn'),
  vocabDialog: $('vocab-dialog'),
  vocabClose: $('vocab-close'),
  vocabTotal: $('vocab-total'),
  vocabList: $('vocab-list'),
  vocabEmpty: $('vocab-empty'),
  tabWords: $('tab-words'),
  tabFavorites: $('tab-favorites'),
  vocabPanelWords: $('vocab-panel-words'),
  vocabPanelFavorites: $('vocab-panel-favorites'),
  favoritesTotal: $('favorites-total'),
  favoritesList: $('favorites-list'),
  favoritesEmpty: $('favorites-empty'),
  classifyDialog: $('classify-dialog'),
  classifyClose: $('classify-close'),
  clTabArticle: $('cl-tab-article'),
  clTabLibrary: $('cl-tab-library'),
  clTabFlash: $('cl-tab-flash'),
  clTabQuiz: $('cl-tab-quiz'),
  clPanelArticle: $('cl-panel-article'),
  clPanelLibrary: $('cl-panel-library'),
  clPanelFlash: $('cl-panel-flash'),
  clPanelQuiz: $('cl-panel-quiz'),
  clArticleBody: $('cl-article-body'),
  clArticleTotal: $('cl-article-total'),
  clLibraryTotal: $('cl-library-total'),
  clLibFilters: $('cl-lib-filters'),
  clLibCount: $('cl-lib-count'),
  clLibBody: $('cl-lib-body'),
  clSearch: $('cl-search'),
  clFlashBody: $('cl-flash-body'),
  clQuizBody: $('cl-quiz-body'),
}

const PLAY_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4L18.8 12 8.5 5.8Z" fill="currentColor"/></svg>'

const ROLE_LABEL = { prefix: '前缀', root: '词根', suffix: '后缀' }
const CLASSIFY_TABS = ['article', 'library', 'flash', 'quiz']
const CL_MASTERED_KEY = 'shiye-classify-mastered'
const CL_QUIZ_KEY = 'shiye-classify-quiz'

// Reader typography, persisted per device (Aa panel). The same values drive the article CSS variables
// and the e-book iframe stylesheet, so both readers stay in step.
const READING_KEY = 'shiye-reading'
const READING_SCALE_MIN = 0.85
const READING_SCALE_MAX = 1.3
const READING_SCALE_STEP = 0.05
const READING_LEADING = { tight: 0.88, normal: 1, loose: 1.18 }
const READING_WIDTH = { narrow: '680px', standard: '860px', wide: '1040px' }
const READING_DEFAULT = { scale: 1, leading: 'normal', width: 'standard', bilingual: 'both' }
const readingPrefs = { ...READING_DEFAULT }

// Curated feeds for the 发现 tab, grouped like a small directory (optional — nothing is added until
// the reader taps 订阅). Every URL was checked to return a real RSS / Atom feed.
const DISCOVER_CATEGORIES = [
  {
    id: 'zh-tech',
    title: '中文科技',
    feeds: [
      { title: '少数派', note: '数字生活与效率', url: 'https://sspai.com/feed' },
      { title: '小众软件', note: '软件推荐与技巧', url: 'https://www.appinn.com/feed/' },
      { title: '爱范儿', note: '科技与生活方式', url: 'https://www.ifanr.com/feed' },
      { title: '机核', note: '游戏文化与创作', url: 'https://www.gcores.com/rss' },
      { title: 'Solidot', note: '奇客科技资讯', url: 'https://www.solidot.org/index.rss' },
      { title: '虎嗅', note: '商业与科技观察', url: 'https://www.huxiu.com/rss/0.xml' },
      { title: '钛媒体', note: '商业科技新知', url: 'https://www.tmtpost.com/rss.xml' },
      { title: 'HelloGitHub 月刊', note: '开源项目精选', url: 'https://hellogithub.com/rss' },
    ],
  },
  {
    id: 'cn-blogs',
    title: '中文独立博客',
    feeds: [
      { title: "Randy's Blog", note: '独立开发者随笔', url: 'https://lutaonan.com/rss.xml' },
      { title: '卢昌海个人主页', note: '物理与科学随笔', url: 'https://www.changhai.org/feed.xml' },
      { title: "OneV's Den", note: 'iOS 与 Swift 开发', url: 'https://onevcat.com/feed.xml' },
      { title: '唐巧的博客', note: 'iOS 开发与思考', url: 'https://blog.devtang.com/atom.xml' },
      { title: '肘子的 Swift 记事本', note: 'Swift 与苹果生态', url: 'https://fatbobman.com/zh/rss.xml' },
      { title: "依云's Blog", note: 'Linux 与编程', url: 'https://blog.lilydjwg.me/feed' },
      { title: 'DIYGod', note: '写代码是热爱', url: 'https://diygod.cc/feed' },
      { title: '张洪Heo', note: '设计与数字生活', url: 'https://blog.zhheo.com/rss.xml' },
      { title: '二丫讲梵', note: '运维与技术笔记', url: 'https://wiki.eryajf.net/rss.xml' },
      { title: '又耳笔记', note: '后端与系统', url: 'https://youerning.top/index.xml' },
      { title: 'BMPI', note: '独立开发与效率', url: 'https://www.bmpi.dev/index.xml' },
      { title: '蚊子前端博客', note: '前端开发', url: 'https://www.xiabingbao.com/atom.xml' },
      { title: '云游君的小站', note: '前端与生活', url: 'https://www.yunyoujun.cn/atom.xml' },
      { title: '白宦成', note: '独立开发与折腾', url: 'https://www.ixiqin.com/feed/' },
      { title: '欧雷流', note: '前端与个人成长', url: 'https://ourai.ws/atom.xml' },
      { title: '小明明s à domicile', note: 'Python 与后端', url: 'https://www.dongwm.com/atom.xml' },
    ],
  },
  {
    id: 'blogs',
    title: '博客与效率',
    feeds: [
      { title: '月光博客', note: '独立科技博客', url: 'https://www.williamlong.info/rss.xml' },
      { title: '异次元软件世界', note: '软件与数码体验', url: 'https://www.iplaysoft.com/feed' },
      { title: 'Lifehacker', note: '效率与生活技巧', url: 'https://lifehacker.com/rss' },
      { title: 'Scott H Young', note: '学习方法与习惯', url: 'https://www.scotthyoung.com/blog/feed' },
      { title: 'Farnam Street', note: '思维模型与决策', url: 'https://fs.blog/feed' },
    ],
  },
  {
    id: 'en-tech',
    title: '英文科技',
    feeds: [
      { title: 'Hacker News', note: '海外技术热榜', url: 'https://hnrss.org/frontpage' },
      { title: 'Hacker News: Best', note: '高赞技术讨论', url: 'https://hnrss.org/best' },
      { title: 'Simon Willison', note: 'AI 与开发观察', url: 'https://simonwillison.net/atom/everything/' },
      { title: 'The Verge', note: '科技与文化媒体', url: 'https://www.theverge.com/rss/index.xml' },
      { title: 'Ars Technica', note: '深度技术报道', url: 'https://feeds.arstechnica.com/arstechnica/index' },
      { title: 'MIT Technology Review', note: '科技趋势与评论', url: 'https://www.technologyreview.com/feed/' },
      { title: 'Wired', note: '科技与未来生活', url: 'https://www.wired.com/feed/rss' },
      { title: 'Daring Fireball', note: '苹果与开发者观点', url: 'https://daringfireball.net/feeds/main' },
      { title: 'IEEE Spectrum', note: '工程与科技前沿', url: 'https://spectrum.ieee.org/feeds/feed.rss' },
      { title: 'Slashdot', note: '极客新闻与讨论', url: 'https://rss.slashdot.org/Slashdot/slashdotMain' },
      { title: '9to5Mac', note: '苹果生态新闻', url: 'https://9to5mac.com/feed' },
      { title: 'The Markup', note: '科技调查报道', url: 'https://themarkup.org/feeds/rss.xml' },
    ],
  },
  {
    id: 'dev',
    title: '编程与开发',
    feeds: [
      { title: 'GitHub Blog', note: 'GitHub 官方博客', url: 'https://github.blog/feed/' },
      { title: 'Stack Overflow Blog', note: '开发者社区博客', url: 'https://stackoverflow.blog/feed/' },
      { title: 'InfoQ', note: '软件架构与工程', url: 'https://feed.infoq.com' },
      { title: 'Martin Fowler', note: '软件设计与重构', url: 'https://martinfowler.com/feed.atom' },
      { title: 'CSS-Tricks', note: '前端与 CSS', url: 'https://css-tricks.com/feed/' },
      { title: 'Smashing Magazine', note: '前端与网页设计', url: 'https://www.smashingmagazine.com/feed' },
      { title: 'The JetBrains Blog', note: 'IDE 与开发工具', url: 'https://blog.jetbrains.com/feed' },
      { title: 'Engineering at Meta', note: 'Meta 工程博客', url: 'https://engineering.fb.com/feed/' },
      { title: 'ByteByteGo Newsletter', note: '系统设计周刊', url: 'https://blog.bytebytego.com/feed' },
      { title: 'This Week in Rust', note: 'Rust 每周动态', url: 'https://this-week-in-rust.org/atom.xml' },
      { title: 'Golang Weekly', note: 'Go 每周动态', url: 'https://golangweekly.com/rss' },
      { title: 'Android Weekly', note: 'Android 每周动态', url: 'https://androidweekly.net/rss.xml' },
      { title: '美团技术团队', note: '美团工程实践', url: 'https://tech.meituan.com/atom.xml' },
      { title: 'CSS森林', note: '中文前端博客', url: 'https://www.cssforest.org/feed/' },
    ],
  },
  {
    id: 'ideas',
    title: '思想与阅读',
    feeds: [
      { title: 'Aeon', note: '思想与哲学长文', url: 'https://aeon.co/feed.rss' },
      { title: 'Nautilus', note: '科学人文', url: 'https://nautil.us/feed/' },
      { title: 'Quanta Magazine', note: '数学与物理前沿', url: 'https://www.quantamagazine.org/feed/' },
      { title: 'Longreads', note: '长篇非虚构精选', url: 'https://longreads.com/feed/' },
      { title: 'Literary Hub', note: '文学与写作', url: 'https://lithub.com/feed/' },
      { title: 'Psyche', note: '心理与自我', url: 'https://psyche.co/feed.rss' },
      { title: 'JSTOR Daily', note: '学术视角看日常', url: 'https://daily.jstor.org/feed/' },
      { title: 'DYNOMIGHT', note: '数据与生活随笔', url: 'https://dynomight.net/feed.xml' },
      { title: 'Experimental History', note: '实验与思考', url: 'https://www.experimental-history.com/feed' },
      { title: 'Escaping Flatland', note: '写作与思想', url: 'https://www.henrikkarlsson.xyz/feed' },
      { title: 'Construction Physics', note: '工程与建筑随笔', url: 'https://www.construction-physics.com/feed' },
      { title: 'Anil Dash', note: '科技与文化随笔', url: 'https://www.anildash.com/feed.xml' },
      { title: 'Book Riot', note: '图书与阅读', url: 'https://bookriot.com/feed/' },
      { title: '读首诗再睡觉', note: '每晚一首诗', url: 'https://bedtimepoem.com/feed' },
    ],
  },
  {
    id: 'science',
    title: '科学与自然',
    feeds: [
      { title: 'Scientific American', note: '科学美国人', url: 'http://rss.sciam.com/ScientificAmerican-Global' },
      { title: 'Phys.org', note: '物理与科技新闻', url: 'https://phys.org/rss-feed/' },
      { title: 'ScienceDaily', note: '科学研究速递', url: 'https://www.sciencedaily.com/rss/all.xml' },
      { title: 'Nature', note: '自然科研动态', url: 'https://www.nature.com/nature.rss' },
      { title: 'Space.com', note: '天文与航天', url: 'https://www.space.com/feeds/all' },
      { title: 'Popular Science', note: '大众科学', url: 'https://www.popsci.com/arcio/rss/' },
      { title: 'MIT News', note: '麻省理工研究', url: 'https://news.mit.edu/rss/research' },
    ],
  },
  {
    id: 'business',
    title: '商业与产品',
    feeds: [
      { title: 'Product Hunt', note: '新产品发现', url: 'https://www.producthunt.com/feed' },
      { title: '独立开发周记', note: '独立开发者周刊', url: 'https://www.shudao.wang/feed.xml' },
      { title: 'ezindie', note: '独立产品变现', url: 'https://www.ezindie.com/feed/rss.xml' },
      { title: 'w2solo', note: '独立开发者社区', url: 'https://w2solo.com/topics/feed' },
      { title: 'DecoHack', note: '海外产品精选', url: 'https://decohack.com/category/producthunt/feed' },
      { title: '人人都是产品经理', note: '产品与运营', url: 'https://www.woshipm.com/feed' },
      { title: 'Steph Ango', note: '产品与写作', url: 'https://stephango.com/feed.xml' },
      { title: 'Inc.com', note: '创业与经营', url: 'https://www.inc.com/rss/' },
      { title: 'Financial Samurai', note: '个人理财', url: 'https://www.financialsamurai.com/feed/' },
      { title: 'Afford Anything', note: '理财与生活方式', url: 'https://affordanything.com/feed/' },
    ],
  },
  {
    id: 'culture',
    title: '文化与视觉',
    feeds: [
      { title: 'Colossal', note: '艺术与设计', url: 'https://www.thisiscolossal.com/feed/' },
      { title: 'PetaPixel', note: '摄影与影像', url: 'https://petapixel.com/feed/' },
      { title: 'Pitchfork', note: '音乐新闻与评论', url: 'https://pitchfork.com/rss/news/' },
      { title: 'Open Culture', note: '免费文化与学习资源', url: 'https://www.openculture.com/feed' },
      { title: 'Smithsonian Magazine', note: '历史、科学与艺术', url: 'https://www.smithsonianmag.com/rss/latest_articles/' },
      { title: 'Atlas Obscura', note: '世界奇趣与旅行', url: 'https://www.atlasobscura.com/feeds/latest' },
      { title: 'designboom', note: '建筑与设计', url: 'https://www.designboom.com/architecture/feed/' },
      { title: 'Architectural Digest', note: '室内与建筑设计', url: 'https://www.architecturaldigest.com/feed/rss' },
      { title: 'UX Collective', note: '用户体验设计', url: 'https://uxdesign.cc/feed' },
      { title: 'NN/g', note: '可用性研究', url: 'https://www.nngroup.com/feed/rss/' },
      { title: 'Variety', note: '影视与娱乐', url: 'https://variety.com/feed/' },
      { title: 'IndieWire', note: '独立电影', url: 'https://www.indiewire.com/feed' },
      { title: 'Light Stalking', note: '摄影技巧', url: 'https://www.lightstalking.com/feed/' },
      { title: '游研社', note: '游戏文化与历史', url: 'https://www.yystv.cn/rss/feed' },
    ],
  },
  {
    id: 'fun',
    title: '游戏与漫画',
    feeds: [
      { title: 'xkcd', note: '极客漫画', url: 'https://xkcd.com/rss.xml' },
      { title: 'Saturday Morning Breakfast Cereal', note: '科学幽默漫画', url: 'https://www.smbc-comics.com/comic/rss' },
      { title: 'Penny Arcade', note: '游戏漫画', url: 'https://www.penny-arcade.com/feed' },
      { title: 'GameSpot', note: '游戏新闻与评测', url: 'https://www.gamespot.com/feeds/mashup/' },
      { title: 'Indie Games Plus', note: '独立游戏', url: 'https://indiegamesplus.com/feed' },
      { title: 'The Escapist', note: '游戏文化与评论', url: 'https://www.escapistmagazine.com/v2/feed/' },
    ],
  },
  {
    id: 'life',
    title: '生活与美食',
    feeds: [
      { title: 'Kitchn', note: '家常烹饪与厨房', url: 'https://www.thekitchn.com/main.rss' },
      { title: 'Love and Lemons', note: '素食食谱', url: 'https://www.loveandlemons.com/feed/' },
      { title: 'Nomadic Matt', note: '旅行与省钱', url: 'https://www.nomadicmatt.com/travel-blog/feed/' },
      { title: 'Adventure.com', note: '户外与旅行故事', url: 'https://adventure.com/feed/' },
    ],
  },
]

const DISCOVER_FEEDS = DISCOVER_CATEGORIES.flatMap((cat) => cat.feeds.map((feed) => ({ ...feed, category: cat.title })))

const state = {
  cfg: null,
  settings: null,
  settingsKeySet: false,
  settingsClearKey: false,
  settingsSaving: false,
  settingsTesting: false,
  model: '',
  translateEngine: 'llm',
  voice: 'heart',
  voices: [],
  tt: { worker: null, seq: 0, pending: new Map(), onProgress: null },
  chat: {
    key: '',
    token: 0,
    turns: [],
    busy: false,
    abort: null,
    streamingIndex: -1,
    speaking: -1,
    speakToken: 0,
    speakAudio: null,
  },
  doc: null,
  en: [],
  titleEn: '',
  cached: false,
  batch: 10,
  reading: false,
  lineEls: [],
  enEls: [],
  playBtns: [],
  lineMore: null,
  lineMoreBtn: null,
  // lazy translation: which batch is in flight, where the next one starts, and playback waiting for it
  translate: { inFlight: false, paused: false, failed: false, next: -1, from: 0, range: null, batches: 0, waiters: [] },
  playing: false,
  playIndex: -1,
  playToken: 0,
  audioUrls: new Map(),
  readAbort: null,
  vocab: [],
  favorites: [],
  history: [],
  historyConfirm: false,
  nav: [],
  subs: [],
  subsTab: 'feeds',
  subsExpanded: new Set(),
  discoverCat: 'all',
  books: [],
  book: null,
  bookToc: [],
  bookChapter: { doc: null, lines: [], index: -1 },
  bookPlay: { token: 0, playing: false, index: 0, total: 0 },
  voiceMenuAnchor: null,
  aaAnchor: null,
  vocabQuery: '',
  vocabSort: 'recent',
  playingEx: '',
  word: null,
  wordToken: 0,
  classify: {
    tab: 'article',
    kind: '',
    data: null,
    loading: false,
    error: '',
    token: 0,
    roleFilter: 'all',
    openGroups: new Set(),
    library: null,
    libLoading: false,
    libError: '',
    libPromise: null,
    libToken: 0,
    libQuery: '',
    libRole: 'all',
    mastered: new Set(),
    flash: { order: [], idx: 0, revealed: false, built: false },
    quiz: { current: null, selected: -1, answered: false, stats: { answered: 0, correct: 0 }, lastKey: '' },
  },
}

const wordAudio = new Audio()
wordAudio.preload = 'auto'
wordAudio.addEventListener('ended', () => {
  state.playingEx = ''
  syncExPlayButtons()
})
wordAudio.addEventListener('error', () => {
  state.playingEx = ''
  syncExPlayButtons()
})

const audio = new Audio()
audio.preload = 'auto'
let endWaiter = null
audio.addEventListener('ended', () => {
  const r = endWaiter
  endWaiter = null
  r?.()
})
audio.addEventListener('error', () => {
  const r = endWaiter
  endWaiter = null
  r?.()
})

/* ---------- boot ---------- */

setupTheme()
setupReading()
bindEvents()
bindSettings()
bindClassify()
bindHistory()
bindNav()
bindSubs()
bindBooks()
bindChat()
loadSubsBadge()
loadConfig()
loadVocab()
loadFavorites()
maybeOpenBookFromQuery()

const preset = new URLSearchParams(location.search).get('url')
if (preset) {
  el.input.value = preset
  startRead(preset)
}

/* ---------- config ---------- */

async function loadConfig() {
  try {
    const res = await fetch('/api/config', { headers: { accept: 'application/json' } })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const cfg = await res.json()
    state.cfg = cfg
    state.settings = cfg.settings || state.settings
    state.translateEngine = cfg.translateEngine === 'offline' ? 'offline' : 'llm'
    state.model = cfg.defaultModel
    const openai = cfg.provider === 'openai'
    const offline = state.translateEngine === 'offline'
    const baseUrl = cfg.settings?.openai?.baseUrl || ''

    el.model.replaceChildren()
    for (const m of cfg.models) el.model.add(new Option(m.label, m.id))
    el.model.value = cfg.defaultModel
    el.model.title = openai ? baseUrl : ''
    el.model.disabled = offline

    if (offline) {
      el.modelNote.textContent = '离线 TinyTranslate · 中英 · 不联网'
      el.enginePill.classList.remove('is-off')
      el.enginePill.title = `离线翻译：TinyTranslate（中译英）${cfg.chatModel ? ' · 问文章/例句：' + cfg.chatModel : ''}`
      el.engineText.textContent = '离线翻译 · TinyTranslate'
    } else if (openai) {
      el.modelNote.textContent = `OpenAI 兼容 · ${hostOf(baseUrl)}`
      el.enginePill.classList.remove('is-off')
      el.enginePill.title = `${baseUrl} · 翻译 ${cfg.defaultModel}${cfg.chatModel && cfg.chatModel !== cfg.defaultModel ? ' · 例句 ' + cfg.chatModel : ''}`
      el.engineText.textContent = `OpenAI 兼容 · ${cfg.defaultModel}`
    } else {
      const oUrl = cfg.settings?.ollamaUrl || ''
      const remote = oUrl && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(oUrl)
      el.modelNote.textContent = cfg.ollama ? (remote ? `Ollama · ${hostOf(oUrl)}` : '本地 Ollama · 1.8B 更快，7.5B 更准') : '未检测到 Ollama，请先运行 ollama serve'
      el.enginePill.classList.toggle('is-off', !cfg.ollama)
      el.enginePill.title = cfg.defaultModel
      el.engineText.textContent = cfg.ollama ? `${labelOf(cfg.defaultModel)} 就绪` : 'Ollama 未连接'
    }
    el.enginePill.hidden = false

    if (!state.voices.length) {
      state.voices = cfg.voices || []
      state.voice = cfg.tts?.defaultVoice || 'heart'
      renderVoiceMenu()
    }

    if (matchMedia('(max-width: 620px)').matches) el.input.placeholder = '粘贴文章链接…'
  } catch {
    el.modelNote.textContent = '无法连接本地服务'
    el.enginePill.hidden = false
    el.enginePill.classList.add('is-off')
    el.engineText.textContent = '服务未连接'
  }
}

function labelOf(id) {
  return state.cfg?.models.find((m) => m.id === id)?.label || id
}

function hostOf(url) {
  try {
    return new URL(url).host
  } catch {
    return url || '自定义接口'
  }
}

/* ---------- model settings ---------- */

// Vocabulary learning levels (same ids as reader/lib/vocab-level.js).
const LEVEL_IDS = ['off', 'junior', 'senior', 'cet4', 'cet6', 'kaoyan', 'toefl', 'sat']
const LEVEL_NAMES = { off: '不限', junior: '初中', senior: '高中', cet4: '四级', cet6: '六级', kaoyan: '考研', toefl: '托福', sat: 'SAT' }

function bindSettings() {
  el.settingsBtn.addEventListener('click', openSettings)
  el.settingsClose.addEventListener('click', () => el.settingsDialog.close())
  el.settingsDialog.addEventListener('close', onSettingsClosed)
  el.settingsForm.addEventListener('submit', saveSettingsForm)
  el.settingsForm.addEventListener('change', (e) => {
    if (e.target.name === 'provider') applyProviderVisibility(e.target.value)
    if (e.target.name === 'provider' || e.target.name === 'translateEngine') resetSettingsStatus()
  })
  el.settingsForm.addEventListener('input', (e) => {
    if (e.target.name === 'provider') return
    resetSettingsStatus()
  })
  el.settingsApiKey.addEventListener('input', () => {
    if (el.settingsApiKey.value) state.settingsClearKey = false
    applyKeyState()
  })
  el.settingsKeyToggle.addEventListener('click', toggleApiKeyVisibility)
  el.settingsClearKey.addEventListener('click', toggleClearKey)
  el.settingsReset.addEventListener('click', resetSettingsForm)
  el.settingsTest.addEventListener('click', testSettingsConnection)
  el.settingsTabModel.addEventListener('click', () => selectSettingsTab('model'))
  el.settingsTabLevel.addEventListener('click', () => selectSettingsTab('level'))
  el.settingsDialog.querySelector('.settings-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const next = el.settingsTabLevel.getAttribute('aria-selected') === 'true' ? 'model' : 'level'
    selectSettingsTab(next)
    ;(next === 'model' ? el.settingsTabModel : el.settingsTabLevel).focus()
  })
  bindLightDismiss(el.settingsDialog)
}

// Two tabs inside the settings dialog: "model" (provider, Ollama address, OpenAI-compatible fields)
// and "level" (vocabulary learning level used while translating).
function selectSettingsTab(tab) {
  const level = tab === 'level'
  el.settingsTabModel.setAttribute('aria-selected', String(!level))
  el.settingsTabModel.tabIndex = level ? -1 : 0
  el.settingsTabLevel.setAttribute('aria-selected', String(level))
  el.settingsTabLevel.tabIndex = level ? 0 : -1
  el.settingsPanelModel.hidden = level
  el.settingsPanelLevel.hidden = !level
  el.settingsTest.hidden = level
}

async function openSettings() {
  closeWordCard()
  let s = null
  try {
    const res = await fetch('/api/settings', { headers: { accept: 'application/json' } })
    if (res.ok) s = await res.json()
  } catch {}
  const fallback = s || state.cfg?.settings
  const loaded = Boolean(fallback)
  fillSettingsForm(
    fallback || {
      provider: 'ollama',
      ollamaUrl: '',
      translateEngine: 'llm',
      level: 'off',
      openai: { baseUrl: '', translateModel: '', chatModel: '', thinkingOff: 'auto', stream: false, apiKeySet: false, apiKeyHint: '' },
    },
  )
  selectSettingsTab('model')
  if (!el.settingsDialog.open) el.settingsDialog.showModal()
  if (!loaded) setSettingsStatus('无法读取已保存的设置，显示的是默认值', 'error')
}

function fillSettingsForm(s) {
  state.settings = s
  const provider = s?.provider === 'openai' ? 'openai' : 'ollama'
  el.providerOllama.checked = provider === 'ollama'
  el.providerOpenai.checked = provider === 'openai'
  const eng = s?.translateEngine === 'offline' ? 'offline' : 'llm'
  if (el.engineLlm) el.engineLlm.checked = eng === 'llm'
  if (el.engineOffline) el.engineOffline.checked = eng === 'offline'
  const level = LEVEL_IDS.includes(s?.level) ? s.level : 'off'
  for (const r of el.settingsForm.querySelectorAll('input[name="level"]')) r.checked = r.value === level
  const o = s?.openai || {}
  el.settingsOllamaUrl.value = typeof s?.ollamaUrl === 'string' ? s.ollamaUrl : ''
  el.settingsBaseUrl.value = o.baseUrl || ''
  el.settingsTranslateModel.value = o.translateModel || ''
  el.settingsChatModel.value = o.chatModel || ''
  el.settingsThinkingOff.value = ['auto', 'none', 'reasoning_effort', 'enable_thinking', 'thinking', 'chat_template_kwargs'].includes(o.thinkingOff)
    ? o.thinkingOff
    : 'auto'
  el.settingsStream.checked = o.stream === true
  el.settingsApiKey.value = ''
  el.settingsApiKey.type = 'password'
  el.settingsKeyToggle.setAttribute('aria-pressed', 'false')
  el.settingsKeyToggle.setAttribute('aria-label', '显示 API Key')
  el.settingsKeyToggle.textContent = '显示'
  state.settingsKeySet = Boolean(o.apiKeySet)
  state.settingsClearKey = false
  el.settingsModels.replaceChildren()
  applyProviderVisibility(provider)
  applyKeyState()
  resetSettingsStatus()
  setSettingsButtons()
}

function applyProviderVisibility(provider) {
  const on = provider === 'openai'
  el.settingsOpenaiFields.hidden = !on
  el.settingsOpenaiFields.disabled = !on
  el.settingsOllamaFields.hidden = on
  el.settingsOllamaFields.disabled = on
  el.settingsBaseUrl.required = on
  el.settingsTranslateModel.required = on
}

function applyKeyState() {
  const hint = state.settings?.openai?.apiKeyHint || '••••'
  if (state.settingsKeySet) {
    el.settingsApiKey.placeholder = state.settingsClearKey
      ? '保存后将清除已保存的 Key'
      : `已保存（${hint}），留空保持不变`
  } else {
    el.settingsApiKey.placeholder = 'sk-…（可留空，本地接口通常不需要）'
  }
  el.settingsClearKey.hidden = !state.settingsKeySet
  el.settingsClearKey.textContent = state.settingsClearKey ? '撤销清除' : '清除已保存的 Key'
  el.settingsApiKey.disabled = state.settingsClearKey
  el.settingsKeyToggle.disabled = state.settingsClearKey
}

function toggleClearKey() {
  if (!state.settingsKeySet) return
  state.settingsClearKey = !state.settingsClearKey
  if (state.settingsClearKey) el.settingsApiKey.value = ''
  applyKeyState()
  setSettingsStatus(state.settingsClearKey ? '保存后将清除已保存的 API Key' : '')
}

function toggleApiKeyVisibility() {
  const show = el.settingsApiKey.type === 'password'
  el.settingsApiKey.type = show ? 'text' : 'password'
  el.settingsKeyToggle.setAttribute('aria-pressed', String(show))
  el.settingsKeyToggle.setAttribute('aria-label', show ? '隐藏 API Key' : '显示 API Key')
  el.settingsKeyToggle.textContent = show ? '隐藏' : '显示'
}

function setSettingsStatus(message, kind = '') {
  el.settingsStatus.textContent = message || ''
  el.settingsStatus.classList.toggle('is-ok', kind === 'ok')
  el.settingsStatus.classList.toggle('is-error', kind === 'error')
}

function resetSettingsStatus() {
  setSettingsStatus('')
}

function setSettingsButtons() {
  const busy = state.settingsSaving || state.settingsTesting
  el.settingsSave.disabled = busy
  el.settingsTest.disabled = busy
  el.settingsReset.disabled = busy
  el.settingsSave.textContent = state.settingsSaving ? '保存中…' : '保存设置'
  el.settingsTest.textContent = state.settingsTesting ? '测试中…' : '测试连接'
}

function collectSettings() {
  return {
    provider: el.providerOpenai.checked ? 'openai' : 'ollama',
    translateEngine: el.settingsForm.querySelector('input[name="translateEngine"]:checked')?.value || 'llm',
    ollamaUrl: el.settingsOllamaUrl.value.trim(),
    level: el.settingsForm.querySelector('input[name="level"]:checked')?.value || 'off',
    openai: {
      baseUrl: el.settingsBaseUrl.value.trim(),
      translateModel: el.settingsTranslateModel.value.trim(),
      chatModel: el.settingsChatModel.value.trim(),
      thinkingOff: el.settingsThinkingOff.value,
      stream: el.settingsStream.checked,
      apiKey: el.settingsApiKey.value.trim(),
    },
    clearKey: state.settingsClearKey,
  }
}

async function saveSettingsForm(e) {
  e.preventDefault()
  if (state.settingsSaving || state.settingsTesting) return
  const provider = el.providerOpenai.checked ? 'openai' : 'ollama'
  if (provider === 'openai' && !el.settingsForm.reportValidity()) return
  state.settingsSaving = true
  setSettingsButtons()
  setSettingsStatus('正在保存…')
  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(collectSettings()),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `保存失败（HTTP ${res.status}）`)
    state.settings = j
    await loadConfig()
    renderVocab()
    if (state.word) {
      renderWordCard()
      positionWordCard()
    }
    el.settingsDialog.close()
    const label = j.translateEngine === 'offline' ? '离线 TinyTranslate' : j.active === 'openai' ? `OpenAI 兼容 · ${j.openai.translateModel}` : '本地 Ollama'
    const lv = j.level && j.level !== 'off' ? ` · 学习难度 ${LEVEL_NAMES[j.level] || j.level}` : ''
    toast(`设置已保存：${label}${lv}`)
    announce(`设置已保存，当前使用${label}${lv}`)
  } catch (err) {
    const message = err.message || '保存失败'
    setSettingsStatus(message, 'error')
    if (provider === 'openai') {
      if (/接口地址|URL/.test(message)) el.settingsBaseUrl.focus()
      else if (/模型/.test(message)) el.settingsTranslateModel.focus()
    } else if (/Ollama/.test(message)) {
      el.settingsOllamaUrl.focus()
    }
  } finally {
    state.settingsSaving = false
    setSettingsButtons()
  }
}

async function testSettingsConnection() {
  if (state.settingsTesting || state.settingsSaving) return
  const provider = el.providerOpenai.checked ? 'openai' : 'ollama'
  let payload
  if (provider === 'openai') {
    const baseUrl = el.settingsBaseUrl.value.trim()
    if (!baseUrl) {
      setSettingsStatus('请先填写接口地址（Base URL）', 'error')
      el.settingsBaseUrl.focus()
      return
    }
    try {
      const u = new URL(baseUrl)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('scheme')
    } catch {
      setSettingsStatus('接口地址不是有效的 URL，例如 https://api.openai.com/v1', 'error')
      el.settingsBaseUrl.focus()
      return
    }
    const typedKey = el.settingsApiKey.value.trim()
    payload = { provider, baseUrl }
    if (state.settingsClearKey) payload.apiKey = ''
    else if (typedKey) payload.apiKey = typedKey
  } else {
    payload = { provider, ollamaUrl: el.settingsOllamaUrl.value.trim() }
  }
  state.settingsTesting = true
  setSettingsButtons()
  setSettingsStatus(provider === 'openai' ? '正在连接接口…' : '正在检查本地 Ollama…')
  try {
    const res = await fetch('/api/settings/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `连接失败（HTTP ${res.status}）`)
    if (provider === 'openai') {
      const models = Array.isArray(j.models) ? j.models.filter((x) => typeof x === 'string') : []
      el.settingsModels.replaceChildren(
        ...models.slice(0, 300).map((id) => {
          const o = document.createElement('option')
          o.value = id
          return o
        }),
      )
      const extra = models.length ? ` · 模型名已加入输入建议（${models.slice(0, 2).join('、')}${models.length > 2 ? ' 等' : ''}）` : ''
      setSettingsStatus(`${j.message || '连接成功'}（${j.ms ?? 0} ms）${extra}`, 'ok')
    } else {
      const parts = []
      if (j.chatModel) parts.push(`对话/例句模型 ${j.chatModel}`)
      if (j.models?.length) parts.push(`${j.models.length} 个 Hunyuan-MT 翻译模型`)
      setSettingsStatus(`${j.message || '本地 Ollama 连接正常'}${parts.length ? ' · ' + parts.join(' · ') : ''}（${j.ms ?? 0} ms）`, 'ok')
    }
  } catch (err) {
    setSettingsStatus(err.message || '连接失败', 'error')
  } finally {
    state.settingsTesting = false
    setSettingsButtons()
  }
}

function resetSettingsForm() {
  el.providerOllama.checked = true
  el.providerOpenai.checked = false
  if (el.engineLlm) el.engineLlm.checked = true
  if (el.engineOffline) el.engineOffline.checked = false
  const off = el.settingsForm.querySelector('input[name="level"][value="off"]')
  if (off) off.checked = true
  el.settingsOllamaUrl.value = ''
  el.settingsBaseUrl.value = ''
  el.settingsApiKey.value = ''
  el.settingsTranslateModel.value = ''
  el.settingsChatModel.value = ''
  el.settingsThinkingOff.value = 'auto'
  el.settingsStream.checked = false
  el.settingsModels.replaceChildren()
  el.settingsApiKey.type = 'password'
  el.settingsKeyToggle.setAttribute('aria-pressed', 'false')
  el.settingsKeyToggle.setAttribute('aria-label', '显示 API Key')
  el.settingsKeyToggle.textContent = '显示'
  state.settingsClearKey = state.settingsKeySet
  applyProviderVisibility('ollama')
  applyKeyState()
  setSettingsStatus(
    state.settingsKeySet
      ? '已恢复默认设置：点击「保存设置」后切回本地 Ollama，并清除已保存的 API Key。'
      : '已恢复默认设置：点击「保存设置」后切回本地 Ollama。',
  )
}

function onSettingsClosed() {
  el.settingsApiKey.value = ''
  el.settingsApiKey.type = 'password'
  el.settingsKeyToggle.setAttribute('aria-pressed', 'false')
  el.settingsKeyToggle.setAttribute('aria-label', '显示 API Key')
  el.settingsKeyToggle.textContent = '显示'
  state.settingsClearKey = false
  el.settingsModels.replaceChildren()
}

// Light-dismiss fallback for browsers without `closedby` support (Safari).
// Test pointer coordinates, not event.target: the <dialog> is also the target for its own padding.
function bindLightDismiss(dialog) {
  if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) return
  const outside = (e) => {
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  let pressedOutside = false
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = outside(e)
  })
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && outside(e)) dialog.close()
    pressedOutside = false
  })
}

/* ---------- voice picker ---------- */
// A custom menu instead of a native <select>: the OS popup ignores the paper theme and looks different on every
// platform. The trigger is a small pill in the reader bar; the menu is an anchored popover (light-dismiss, Esc).

// Short Chinese flavour for the voices.json tags (falls back to the tag itself).
const VOICE_FLAVOR = {
  'The original': '原版',
  'Built-in': '默认',
  Soft: '柔和',
  Calm: '沉稳',
  Warm: '温暖',
  Bright: '明快',
  Resonant: '浑厚',
  Lively: '活泼',
  Crisp: '干脆',
  Gentle: '轻柔',
  NeuTTS: '神经语音',
}

const isNeuVoice = (v) => String(v.engine || '').startsWith('neutts')

function voiceById(id) {
  return state.voices.find((v) => v.id === id) || null
}

function voiceNameOf(id) {
  return voiceById(id)?.name || id || ''
}

function voiceMeta(v) {
  return [v.gender === 'female' ? '女声' : '男声', String(v.accent || '').toUpperCase(), VOICE_FLAVOR[v.tag] || v.tag || '']
    .filter(Boolean)
    .join(' · ')
}

const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.3 4.3L19 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

function renderVoiceMenu() {
  const groups = [
    { key: 'builtin', title: '内置音色', sub: 'mesm-tts · 打包在应用里' },
    { key: 'neu', title: 'NeuTTS Mini 1', sub: '神经语音 · 仅在手机上' },
  ]
  el.voiceGroups.replaceChildren()
  let total = 0
  for (const g of groups) {
    const items = state.voices.filter((v) => isNeuVoice(v) === (g.key === 'neu'))
    if (!items.length) continue
    total += items.length
    const wrap = document.createElement('div')
    wrap.className = 'vm-group'
    wrap.setAttribute('role', 'group')
    wrap.setAttribute('aria-labelledby', `vm-${g.key}-title`)
    const head = document.createElement('p')
    head.className = 'vm-group-head'
    const title = document.createElement('span')
    title.className = 'vm-group-title'
    title.id = `vm-${g.key}-title`
    title.textContent = g.title
    const sub = document.createElement('span')
    sub.className = 'vm-group-sub'
    sub.textContent = g.sub
    head.append(title, sub)
    const list = document.createElement('div')
    list.className = 'vm-list'
    for (const v of items) list.append(voiceOption(v))
    wrap.append(head, list)
    el.voiceGroups.append(wrap)
  }
  el.voiceCount.textContent = `${total} 个`
  syncVoicePicker()
}

function voiceOption(v) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'vm-item'
  b.id = `voice-opt-${v.id}`
  b.dataset.voice = v.id
  b.setAttribute('role', 'option')
  b.setAttribute('aria-selected', 'false')
  b.tabIndex = -1
  b.title = [v.about, v.tag].filter(Boolean).join(' · ')
  const mark = document.createElement('span')
  mark.className = 'vm-mark'
  mark.setAttribute('aria-hidden', 'true')
  mark.textContent = (v.name || v.id || '?').charAt(0).toUpperCase()
  const text = document.createElement('span')
  text.className = 'vm-text'
  const name = document.createElement('span')
  name.className = 'vm-name'
  name.lang = 'en'
  name.textContent = v.name || v.id
  const meta = document.createElement('span')
  meta.className = 'vm-meta'
  meta.textContent = voiceMeta(v)
  text.append(name, meta)
  const check = document.createElement('span')
  check.className = 'vm-check'
  check.setAttribute('aria-hidden', 'true')
  check.innerHTML = CHECK_SVG
  b.append(mark, text, check)
  return b
}

function voiceButtons() {
  return [el.voiceBtn, el.bookVoiceBtn].filter(Boolean)
}

function syncVoicePicker() {
  const cur = voiceById(state.voice)
  const name = cur?.name || state.voice
  const label = cur ? `朗读音色：${name} · ${voiceMeta(cur)}` : `朗读音色：${name}`
  for (const btn of voiceButtons()) {
    btn.title = label
    btn.setAttribute('aria-label', label)
  }
  el.voiceName.textContent = name
  if (el.bookVoiceName) el.bookVoiceName.textContent = name
  for (const b of el.voiceGroups.querySelectorAll('.vm-item')) {
    const on = b.dataset.voice === state.voice
    b.setAttribute('aria-selected', String(on))
    b.tabIndex = on ? 0 : -1
  }
}

function isVoiceMenuOpen() {
  try {
    return el.voiceMenu.matches(':popover-open')
  } catch {
    return el.voiceMenu.classList.contains('is-open')
  }
}

function voiceMenuItems() {
  return [...el.voiceGroups.querySelectorAll('.vm-item')]
}

function openVoiceMenu(anchor = el.voiceBtn) {
  if (!state.voices.length || isVoiceMenuOpen()) return
  closeAaPanel()
  state.voiceMenuAnchor = anchor || el.voiceBtn
  syncVoicePicker()
  const pop = el.voiceMenu
  if (typeof pop.showPopover === 'function' && 'popover' in HTMLElement.prototype) {
    try {
      pop.showPopover()
    } catch {}
  } else {
    pop.classList.add('is-open')
  }
  for (const btn of voiceButtons()) btn.setAttribute('aria-expanded', String(btn === state.voiceMenuAnchor))
  positionVoiceMenu()
  const items = voiceMenuItems()
  const cur = items.find((b) => b.dataset.voice === state.voice) || items[0]
  cur?.focus({ preventScroll: true })
}

function closeVoiceMenu(focusBtn = false) {
  const pop = el.voiceMenu
  if (isVoiceMenuOpen()) {
    if (typeof pop.hidePopover === 'function' && 'popover' in HTMLElement.prototype) pop.hidePopover()
    else pop.classList.remove('is-open')
  }
  for (const btn of voiceButtons()) btn.setAttribute('aria-expanded', 'false')
  const anchor = state.voiceMenuAnchor || el.voiceBtn
  state.voiceMenuAnchor = null
  if (focusBtn) anchor?.focus({ preventScroll: true })
}

function positionVoiceMenu() {
  if (!isVoiceMenuOpen()) return
  const pop = el.voiceMenu
  const anchor = state.voiceMenuAnchor || el.voiceBtn
  const r = anchor.getBoundingClientRect()
  const vw = document.documentElement.clientWidth
  const vh = window.innerHeight
  const gap = 8
  if (r.bottom < 0 || r.top > vh) {
    closeVoiceMenu()
    return
  }
  // Prefer the space below the bar; cap the height to what is really free so the list never runs off screen.
  const below = vh - r.bottom - gap * 2
  const above = r.top - gap * 2
  const placeBelow = below >= 220 || below >= above
  pop.style.maxHeight = Math.max(120, Math.floor(placeBelow ? below : above)) + 'px'
  const pr = pop.getBoundingClientRect()
  const pw = pr.width || 300
  const ph = pr.height || 320
  let left = r.right - pw
  left = Math.max(gap, Math.min(left, vw - pw - gap))
  const top = placeBelow ? r.bottom + gap : r.top - gap - ph
  pop.style.left = Math.round(left) + 'px'
  pop.style.top = Math.round(Math.max(gap, Math.min(top, vh - ph - gap))) + 'px'
}

function chooseVoice(id, focusBtn = true) {
  if (!voiceById(id)) return
  const wasPlaying = state.playing || state.bookPlay.playing
  if (state.playing) stopPlayback(false)
  if (state.bookPlay.playing) stopBookPlayback(false)
  const changed = state.voice !== id
  state.voice = id
  if (changed) clearAudioUrls()
  syncVoicePicker()
  const name = voiceNameOf(id)
  if (changed) {
    announce(`音色已切换为 ${name}`)
    if (state.doc && !state.reading && !wasPlaying) setStatus(`${state.doc.lines.length} 行 · 音色 ${name}`)
    if (state.book && !wasPlaying) updateBookStatus()
  }
  closeVoiceMenu(focusBtn)
}

function bindVoicePicker() {
  // A press on the pill while the menu is open: the browser's light dismiss (auto popover) may already have closed it
  // before `click` arrives, so remember whether it was open at press time; otherwise the click would reopen it.
  let wasOpenAtPress = false
  for (const btn of voiceButtons()) {
    btn.addEventListener('pointerdown', () => {
      wasOpenAtPress = isVoiceMenuOpen() && state.voiceMenuAnchor === btn
    })
    btn.addEventListener('click', () => {
      const open = isVoiceMenuOpen()
      if (open && state.voiceMenuAnchor !== btn) {
        closeVoiceMenu()
        openVoiceMenu(btn)
      } else if (open || wasOpenAtPress) closeVoiceMenu()
      else openVoiceMenu(btn)
      wasOpenAtPress = false
    })
  }
  el.voiceGroups.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('.vm-item') : null
    if (b?.dataset.voice) chooseVoice(b.dataset.voice)
  })
  el.voiceMenu.addEventListener('toggle', (e) => {
    const open = e.newState === 'open'
    for (const btn of voiceButtons()) btn.setAttribute('aria-expanded', String(open && btn === state.voiceMenuAnchor))
  })
  el.voiceMenu.addEventListener('keydown', (e) => {
    const items = voiceMenuItems()
    const i = items.indexOf(document.activeElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!items.length) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      items[i < 0 ? (step > 0 ? 0 : items.length - 1) : (i + step + items.length) % items.length].focus()
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus()
    }
  })
  // Fallback for browsers without the Popover API: outside click / Esc close the menu.
  document.addEventListener('click', (e) => {
    if (!isVoiceMenuOpen()) return
    const path = e.composedPath()
    if (path.includes(el.voiceMenu) || path.some((n) => voiceButtons().includes(n))) return
    closeVoiceMenu()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isVoiceMenuOpen()) closeVoiceMenu(true)
  })
  window.addEventListener(
    'scroll',
    (e) => {
      if (!isVoiceMenuOpen()) return
      if (e.target instanceof Node && el.voiceMenu.contains(e.target)) return
      positionVoiceMenu()
    },
    true,
  )
  window.addEventListener('resize', () => {
    if (isVoiceMenuOpen()) positionVoiceMenu()
  })
}

/* ---------- events ---------- */

function bindEvents() {
  el.form.addEventListener('submit', (e) => {
    e.preventDefault()
    const url = el.input.value.trim()
    if (!url) {
      showError('请输入文章链接')
      el.input.focus()
      return
    }
    startRead(url)
  })

  el.input.addEventListener('input', () => {
    if (el.error.hidden) return
    hideError()
  })

  document.querySelectorAll('.chip[data-url]').forEach((chip) => {
    chip.addEventListener('click', () => {
      el.input.value = chip.dataset.url
      startRead(chip.dataset.url)
    })
  })

  el.back.addEventListener('click', goBack)

  el.stopRead.addEventListener('click', stopTranslation)

  el.play.addEventListener('click', () => {
    if (!state.doc) return
    if (state.playing) stopPlayback()
    else playFrom(0)
  })

  el.doc.addEventListener('click', onDocClick)
  bindWordLookup()
  bindVocab()

  bindVoicePicker()
  el.model.addEventListener('change', () => {
    state.model = el.model.value
  })

  window.addEventListener('pagehide', () => {
    state.readAbort?.abort()
    clearAudioUrls()
  })

  window.addEventListener('scroll', maybeLoadMore, { passive: true })
  window.addEventListener('resize', maybeLoadMore, { passive: true })
}

/* ---------- reading flow ---------- */

// Translation is lazy: each request translates the title + 10 lines, and the page asks for the next
// batch when the end of the translated text comes within reach of the viewport (or when playback
// reaches an untranslated line). Nothing is translated until the reader gets there.
const LAZY_MARGIN = 600

function resolveWaiters() {
  const waiting = state.translate.waiters.splice(0)
  waiting.forEach((resolve) => resolve())
}

function resetTranslate() {
  const t = state.translate
  t.inFlight = false
  t.paused = false
  t.failed = false
  t.stalled = false
  t.prevDone = 0
  t.next = -1
  t.from = 0
  t.range = null
  t.batches = 0
  resolveWaiters()
}

function translatedCount() {
  return state.en.filter(Boolean).length
}

// One /api/read request -> resolves with its `done` event. `lazy` requests (the next batch) do not
// re-render the page on `meta`; an `error` event or a stream that ends without `done` rejects.
async function streamRead(body, signal, lazy) {
  const res = await fetch('/api/read', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) {
    const j = await res.json().catch(() => ({}))
    throw new Error(j.error || `请求失败（HTTP ${res.status}）`)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  const aborted = () => new DOMException('Aborted', 'AbortError')
  let buf = ''
  let doneEv = null
  const consume = (line) => {
    // "Stop translating" aborts the request, but a WebView does not always reject a response body that
    // is already being read: drop anything still queued once the signal is aborted, so no line lands
    // in the page after the reader stopped.
    if (signal?.aborted) throw aborted()
    const ev = handleEvent(JSON.parse(line), lazy)
    if (!ev) return
    if (ev.type === 'done') doneEv = ev
    else if (ev.type === 'error') throw new Error(ev.message || '处理失败')
  }
  try {
    for (;;) {
      if (signal?.aborted) throw aborted()
      const { value, done } = await reader.read()
      if (done) break
      buf += value
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (line) consume(line)
      }
    }
    if (signal?.aborted) throw aborted()
    const tail = buf.trim()
    if (tail) consume(tail)
  } catch (e) {
    reader.cancel().catch(() => {})
    throw e
  }
  if (!doneEv) throw new Error('翻译连接中断')
  return doneEv
}

/* ---------- offline translation (TinyTranslate worker) ---------- */

const TT_CACHE_KEY = 'shiye-offline-cache-v1'

function ttProgressText(p) {
  const file = p?.file && p.file !== 'WASM' ? ' ' + p.file : ''
  if (p?.phase === '下载') {
    if (!p.total) return `正在下载离线模型${file}…`
    return `正在加载离线模型${file} ${Math.min(100, Math.round((p.loaded / p.total) * 100))}%`
  }
  if (p?.phase === '解压') return `正在解压离线模型${file}…`
  return `正在加载离线模型${file}…`
}

function ensureTtWorker() {
  if (state.tt.worker) return state.tt.worker
  const w = new Worker('/tt-worker.js')
  w.onmessage = (ev) => {
    const m = ev.data || {}
    if (m.type === 'progress') {
      state.tt.onProgress?.(m)
      return
    }
    const job = state.tt.pending.get(m.id)
    if (!job) return
    if (m.type === 'line') job.onLine?.(m.index, m.text)
    else if (m.type === 'done') {
      state.tt.pending.delete(m.id)
      job.resolve()
    } else if (m.type === 'error') {
      state.tt.pending.delete(m.id)
      job.reject(new Error(m.message || '离线翻译失败'))
    }
  }
  w.onerror = (e) => {
    const err = new Error('离线翻译线程出错：' + (e.message || '无法启动'))
    const jobs = [...state.tt.pending.values()]
    state.tt.pending.clear()
    state.tt.worker = null
    jobs.forEach((job) => job.reject(err))
  }
  state.tt.worker = w
  return w
}

function ttTranslate(texts, { signal, onLine, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    const worker = ensureTtWorker()
    const id = ++state.tt.seq
    state.tt.onProgress = onProgress || null
    const onAbort = () => {
      if (!state.tt.pending.has(id)) return
      state.tt.pending.delete(id)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    state.tt.pending.set(id, {
      onLine,
      resolve: () => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      },
      reject: (e) => {
        signal?.removeEventListener('abort', onAbort)
        reject(e)
      },
    })
    worker.postMessage({ type: 'translate', id, texts })
  })
}

function ttCacheMap() {
  try {
    const m = JSON.parse(localStorage.getItem(TT_CACHE_KEY) || '{}')
    return m && typeof m === 'object' ? m : {}
  } catch {
    return {}
  }
}

function ttCacheGet(url) {
  const e = ttCacheMap()[url]
  if (!e || !Array.isArray(e.lines) || !Array.isArray(e.en) || e.lines.length !== e.en.length) return null
  // A partial cache (stopped mid-way) must not be treated as complete.
  for (let i = 0; i < e.lines.length; i++) if (String(e.lines[i] || '').trim() && !String(e.en[i] || '').trim()) return null
  return e
}

function ttCachePut(url, data) {
  if (!url || !Array.isArray(data?.lines)) return
  try {
    const map = ttCacheMap()
    map[url] = { ...data, ts: Date.now() }
    const keys = Object.keys(map).sort((a, b) => (map[b].ts || 0) - (map[a].ts || 0))
    for (const k of keys.slice(12)) delete map[k]
    localStorage.setItem(TT_CACHE_KEY, JSON.stringify(map))
  } catch {}
}

// Translate a freshly extracted article locally with TinyTranslate, reusing the local cache when possible.
async function finishOfflineRead(ev, ac) {
  const doc = state.doc
  if (!doc) return
  const n = doc.lines.length
  const signal = ac.signal
  const doneView = (statusText) => {
    state.translate.inFlight = false
    state.reading = false
    el.progress.hidden = true
    el.stopRead.hidden = true
    el.docEnd.hidden = false
    el.play.disabled = translatedCount() === 0
    setStatus(statusText)
    updatePlayUI()
    refreshClassify()
  }
  if (doc.lang !== 'zh') {
    doneView(`${n} 行 · 原文为英文`)
    return
  }
  const cacheUrl = doc.finalUrl || doc.url
  const cached = ttCacheGet(cacheUrl)
  if (cached && cached.lines.length === n && cached.lines.every((v, i) => v === doc.lines[i])) {
    state.cached = true
    state.titleEn = cached.titleEn || ''
    if (state.titleEn) {
      el.docTitleEn.textContent = state.titleEn
      el.docTitleEn.hidden = false
    }
    state.en = cached.en.slice()
    state.en.forEach((en, i) => {
      if (en) fillLine(i, en)
    })
    doneView(`${n} 行 · 离线翻译完成（缓存）`)
    announce(`翻译完成，共 ${n} 行，可以开始朗读`)
    return
  }

  state.translate.inFlight = true
  state.reading = true
  el.stopRead.hidden = false
  el.progress.hidden = false
  el.progress.max = Math.max(1, n)
  el.progress.value = 0
  setStatus('正在加载离线翻译模型…')
  const onProgress = (p) => {
    if (state.reading && !signal.aborted) setStatus(ttProgressText(p))
  }
  const check = () => {
    if (signal.aborted || state.readAbort !== ac) throw new DOMException('Aborted', 'AbortError')
  }
  let done = 0
  try {
    if (doc.title && doc.title.trim()) {
      let titleEn = ''
      await ttTranslate([doc.title], { signal, onProgress, onLine: (_i, text) => (titleEn = text) })
      check()
      if (titleEn) {
        state.titleEn = titleEn
        el.docTitleEn.textContent = titleEn
        el.docTitleEn.hidden = false
      }
    }
    const BATCH = 2
    for (let start = 0; start < n; start += BATCH) {
      check()
      const batch = doc.lines.slice(start, start + BATCH)
      await ttTranslate(batch, {
        signal,
        onProgress,
        onLine: (i, text) => {
          const idx = start + i
          if (!text) return
          state.en[idx] = text
          fillLine(idx, text)
          done++
          el.progress.value = Math.min(done, n)
          setStatus(`正在离线翻译 ${done} / ${n} 行`)
        },
      })
      check()
      ttCachePut(cacheUrl, { lines: doc.lines, en: state.en.slice(), titleEn: state.titleEn })
    }
    check()
    doneView(`${n} 行 · 离线翻译完成`)
    announce(`翻译完成，共 ${n} 行，可以开始朗读`)
  } catch (e) {
    if (translatedCount() > 0) ttCachePut(cacheUrl, { lines: doc.lines, en: state.en.slice(), titleEn: state.titleEn })
    throw e
  }
}

async function startRead(rawUrl) {
  if (state.book) await closeBookView({ toShelf: false })
  if (el.chatDialog.open) closeChat()
  hideError()
  stopPlayback(false)
  clearAudioUrls()
  state.readAbort?.abort()
  const ac = new AbortController()
  state.readAbort = ac
  state.doc = null
  state.en = []
  state.titleEn = ''
  state.cached = false
  resetTranslate()
  state.translate.inFlight = true
  state.reading = true
  setBusy(true)
  setStatus('正在抓取正文…')
  el.progress.hidden = true
  el.stopRead.hidden = true

  const offline = state.translateEngine === 'offline'
  try {
    const ev = await streamRead(
      { url: rawUrl, model: el.model.value || state.model, ...(offline ? { offline: true } : {}) },
      ac.signal,
      false,
    )
    state.translate.batches = 1
    if (offline) {
      await finishOfflineRead(ev, ac)
      return
    }
    onBatchDone(ev)
  } catch (e) {
    if (e.name === 'AbortError' || state.readAbort !== ac) return
    const message = e.message || '处理失败'
    if (!state.doc) {
      showError(message)
    } else {
      state.translate.inFlight = false
      state.reading = false
      state.translate.failed = true
      el.progress.hidden = true
      el.stopRead.hidden = true
      setStatus('处理中断：' + message)
      toast(message)
      updateLineMore()
    }
  } finally {
    if (state.readAbort === ac) {
      state.readAbort = null
      state.translate.inFlight = false
      state.reading = false
      setBusy(false)
    }
  }
}

// Ask the server for the next batch (from = first untranslated line).
async function translateNext() {
  const t = state.translate
  if (!state.doc || state.doc.lang !== 'zh' || t.inFlight || t.paused || t.failed) return
  if (state.translateEngine === 'offline') return
  const from = state.en.findIndex((x) => !x)
  if (from < 0) {
    t.next = -1
    updateLineMore()
    return
  }
  const ac = new AbortController()
  state.readAbort = ac
  t.inFlight = true
  t.from = from
  t.range = null
  t.stalled = false
  t.prevDone = translatedCount()
  state.reading = true
  el.stopRead.hidden = false
  updateLineMore()
  setStatus('正在翻译…')
  try {
    const ev = await streamRead({ url: state.doc.url, model: el.model.value || state.model, from }, ac.signal, true)
    t.batches++
    onBatchDone(ev)
  } catch (e) {
    if (e.name === 'AbortError' || state.readAbort !== ac) return
    t.inFlight = false
    state.reading = false
    t.failed = true
    el.stopRead.hidden = true
    setStatus('处理中断：' + (e.message || '处理失败'))
    toast(e.message || '处理失败')
    updateLineMore()
    resolveWaiters()
  } finally {
    if (state.readAbort === ac) {
      state.readAbort = null
      t.inFlight = false
      state.reading = false
    }
  }
}

// Start translating the next batch when the end of the translated text is about to scroll into view.
function maybeLoadMore() {
  const t = state.translate
  if (!state.doc || el.doc.hidden || state.doc.lang !== 'zh' || t.inFlight || t.paused || t.failed || t.stalled || t.next < 0) return
  if (state.translateEngine === 'offline') return
  const li = state.lineMore
  if (!li || li.hidden) return
  if (li.getBoundingClientRect().top <= window.innerHeight + LAZY_MARGIN) translateNext()
}

function onLineMoreClick() {
  const t = state.translate
  if (!state.doc || t.inFlight) return
  t.paused = false
  t.failed = false
  t.stalled = false
  updateLineMore()
  translateNext()
}

// The "continue translating" row sits right before the first untranslated line.
function updateLineMore() {
  const t = state.translate
  const li = state.lineMore
  const btn = state.lineMoreBtn
  if (!li || !btn || !state.doc) return
  if (state.translateEngine === 'offline') {
    li.hidden = true
    t.next = -1
    return
  }
  const n = state.doc.lines.length
  // state.en is the source of truth: the row always sits before the first untranslated line.
  const next = state.doc.lang === 'zh' ? state.en.findIndex((x) => !x) : -1
  t.next = next
  if (next < 0) {
    li.hidden = true
    return
  }
  const before = state.lineEls[next] || null
  if (before ? li.nextSibling !== before : el.lines.lastElementChild !== li) {
    if (before) el.lines.insertBefore(li, before)
    else el.lines.append(li)
  }
  li.hidden = false
  let text
  if (t.inFlight) text = t.range ? `正在翻译第 ${t.range[0] + 1}–${t.range[1]} 行…` : '正在翻译…'
  else if (t.failed) text = `重试翻译 · 剩 ${n - t.next} 行`
  else text = `继续翻译 · 剩 ${n - t.next} 行`
  btn.textContent = text
  btn.disabled = t.inFlight
  li.classList.toggle('is-loading', t.inFlight)
}

// A batch (or the first read) finished: update the status, the "continue" row and playback.
function onBatchDone(ev) {
  const t = state.translate
  t.inFlight = false
  t.range = null
  state.reading = false
  el.progress.hidden = true
  el.stopRead.hidden = true
  const doc = state.doc
  const n = doc?.lines.length || 0
  t.next = Number.isInteger(ev.next) ? ev.next : state.en.findIndex((x) => !x)
  const done = translatedCount()
  // A batch that added no line (nothing to replay, or an empty answer) must not be re-requested
  // automatically in a loop; the "continue" row stays available for a manual retry.
  t.stalled = t.next >= 0 && done <= (t.prevDone ?? -1)
  const secs = ev.ms?.total ? (ev.ms.total / 1000).toFixed(1) + ' s' : ''
  el.play.disabled = done === 0
  if (t.next >= 0) {
    el.docEnd.hidden = true
    setStatus(`已翻译 ${done} / ${n} 行 · 下滑继续翻译`)
  } else {
    el.docEnd.hidden = false
    if (doc.lang === 'en') setStatus(`${n} 行 · 原文为英文${secs ? ' · ' + secs : ''}`)
    else if (ev.cached && t.batches <= 1) setStatus(`${n} 行 · 已缓存${secs ? ' · ' + secs : ''}`)
    else setStatus(`${n} 行 · 翻译完成${t.batches > 1 || !secs ? '' : ' · ' + secs}`)
    announce(`翻译完成，共 ${n} 行，可以开始朗读`)
  }
  updatePlayUI()
  updateLineMore()
  resolveWaiters()
  refreshClassify()
  maybeLoadMore()
}

function handleEvent(ev, lazy) {
  switch (ev.type) {
    case 'meta':
      if (lazy) break
      state.batch = Number.isInteger(ev.batch) && ev.batch > 0 ? ev.batch : state.batch
      renderDoc(ev.doc, ev.cached)
      break
    case 'title':
      if (ev.en) {
        state.titleEn = ev.en
        el.docTitleEn.textContent = ev.en
        el.docTitleEn.hidden = false
      }
      break
    case 'progress': {
      if (!state.doc) break
      el.progress.hidden = false
      el.progress.max = Math.max(1, ev.total)
      el.progress.value = Math.min(ev.done, ev.total)
      if (Array.isArray(ev.range)) {
        state.translate.range = ev.range
        setStatus(`正在翻译第 ${ev.range[0] + 1}–${ev.range[1]} 行…`)
      } else {
        setStatus(state.cached ? '正在读取缓存…' : '正在整理译文…')
      }
      break
    }
    case 'line':
      fillLine(ev.index, ev.en)
      break
    case 'done':
    case 'error':
      return ev
    default:
      break
  }
  return null
}

function renderDoc(doc, cached) {
  closeWordCard()
  resetClassify()
  state.doc = doc
  state.en = new Array(doc.lines.length).fill('')
  state.titleEn = ''
  state.cached = Boolean(cached)
  state.reading = true
  const t = state.translate
  t.next = -1
  t.paused = false
  t.failed = false
  t.stalled = false
  t.prevDone = 0
  t.range = null
  t.batches = 0
  state.playToken++

  el.docTitle.textContent = doc.title
  el.docTitleEn.textContent = ''
  el.docTitleEn.hidden = true
  el.docSource.textContent = [doc.site, doc.authors?.length ? doc.authors.join('、') : '', doc.publishedAt || '']
    .filter(Boolean)
    .join(' · ')

  // docsify sites come with their sidebar: every chapter of the site, opened through the reader
  state.nav = Array.isArray(doc.nav) ? doc.nav : []
  el.docNavBtn.hidden = state.nav.length === 0
  el.docNavCount.textContent = state.nav.length ? String(state.nav.length) : ''
  if (el.navDialog.open) el.navDialog.close()

  el.docMeta.replaceChildren()
  const chips = [
    `${doc.lines.length} 行`,
    doc.lang === 'zh' ? '中文 → English' : 'English 原文',
    doc.offline || doc.model === 'offline' ? '离线 TinyTranslate' : labelOf(doc.model),
  ]
  if (doc.truncated) chips.push('仅前 400 行')
  if (cached) chips.push('缓存')
  for (const text of chips) {
    const li = document.createElement('li')
    li.textContent = text
    el.docMeta.append(li)
  }

  buildLines(doc)
  el.progress.hidden = false
  el.progress.max = Math.max(1, doc.lines.length)
  el.progress.value = 0
  el.play.disabled = true
  updatePlayUI()
  el.docEnd.hidden = true
  el.stopRead.hidden = doc.lang !== 'zh' || cached || state.translateEngine === 'offline'
  el.chatBtn.disabled = false
  setStatus(
    doc.lang === 'zh'
      ? state.translateEngine === 'offline'
        ? '正在加载离线翻译模型…'
        : cached
          ? '正在读取缓存…'
          : '正在加载翻译模型…'
      : '正在读取原文…',
  )
  showDocView()
  applyReadingPrefs()
  scheduleReadingProgress()

  document.title = `${doc.title} · 拾页`
  try {
    history.replaceState(null, '', '?url=' + encodeURIComponent(doc.finalUrl || doc.url))
  } catch {}
}

function buildLines(doc) {
  el.lines.replaceChildren()
  state.lineEls = []
  state.enEls = []
  state.playBtns = []
  const frag = document.createDocumentFragment()

  doc.lines.forEach((zh, i) => {
    const li = document.createElement('li')
    li.className = 'line'
    li.dataset.index = String(i)

    const no = document.createElement('span')
    no.className = 'line-no'
    no.setAttribute('aria-hidden', 'true')
    no.textContent = String(i + 1).padStart(2, '0')

    const body = document.createElement('div')
    body.className = 'line-body'

    const pZh = document.createElement('p')
    pZh.className = 'line-zh'
    pZh.lang = doc.lang === 'en' ? 'en' : 'zh-CN'
    pZh.textContent = zh

    const pEn = document.createElement('p')
    pEn.className = 'line-en is-pending'
    pEn.lang = 'en'
    pEn.setAttribute('aria-hidden', 'true')
    pEn.innerHTML = '<span class="bar" style="width:92%"></span><span class="bar" style="width:64%"></span>'

    body.append(pZh, pEn)

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'line-play'
    btn.dataset.play = String(i)
    btn.setAttribute('aria-label', `从第 ${i + 1} 行开始朗读`)
    btn.innerHTML = PLAY_SVG
    btn.hidden = true

    li.append(no, body, btn)
    frag.append(li)

    state.lineEls.push(li)
    state.enEls.push(pEn)
    state.playBtns.push(btn)
  })

  // "Continue translating" row: moved before the first untranslated line as batches arrive.
  const more = document.createElement('li')
  more.className = 'line-more'
  more.id = 'line-more'
  more.hidden = true
  const moreBtn = document.createElement('button')
  moreBtn.type = 'button'
  moreBtn.className = 'line-more-btn'
  moreBtn.id = 'line-more-btn'
  moreBtn.addEventListener('click', onLineMoreClick)
  more.append(moreBtn)
  frag.append(more)
  state.lineMore = more
  state.lineMoreBtn = moreBtn

  el.lines.append(frag)
}

function fillLine(i, en) {
  if (!state.doc || i < 0 || i >= state.doc.lines.length) return
  state.en[i] = en
  const li = state.lineEls[i]
  const pEn = state.enEls[i]
  const btn = state.playBtns[i]
  if (!li || !pEn) return

  pEn.classList.remove('is-pending')
  pEn.removeAttribute('aria-hidden')
  pEn.textContent = en
  btn.hidden = false
  if (state.doc.lang === 'en' || en === state.doc.lines[i]) {
    li.classList.add('is-same-lang')
    if (state.doc.lang === 'en') li.classList.add('is-source-en')
  }
}

function showDocView() {
  if (el.doc.hidden) {
    el.hero.hidden = true
    el.shelf.hidden = true
    el.subsView.hidden = true
    el.bookView.hidden = true
    el.doc.hidden = false
    el.footer.hidden = true
  }
  // A new article always starts at the top — even when it was opened from the reading-history
  // dialog while the previous one was scrolled far down. Otherwise the "continue" row of the
  // first batch would already sit inside the viewport and the next batch would load at once.
  window.scrollTo({ top: 0, behavior: 'instant' })
  el.docTitle.focus({ preventScroll: true })
}

function stopTranslation() {
  const t = state.translate
  if (!state.reading) return
  state.reading = false
  t.inFlight = false
  t.paused = true
  state.readAbort?.abort()
  state.readAbort = null
  setBusy(false)
  el.progress.hidden = true
  el.stopRead.hidden = true
  const total = state.doc?.lines.length || 0
  const translated = translatedCount()
  el.play.disabled = translated === 0
  updatePlayUI()
  setStatus(`已停止翻译 · ${translated} / ${total} 行`)
  announce('已停止翻译')
  updateLineMore()
  resolveWaiters()
  refreshClassify()
}

function goBack() {
  closeWordCard()
  closeAaPanel()
  setFocus(false, false)
  if (el.classifyDialog.open) el.classifyDialog.close()
  if (el.navDialog.open) el.navDialog.close()
  resetClassify()
  state.readAbort?.abort()
  state.readAbort = null
  resetTranslate()
  state.cached = false
  state.reading = false
  stopPlayback(false)
  clearAudioUrls()
  setBusy(false)
  el.stopRead.hidden = true
  el.doc.hidden = true
  el.shelf.hidden = true
  el.subsView.hidden = true
  el.bookView.hidden = true
  el.hero.hidden = false
  el.footer.hidden = false
  el.input.readOnly = false
  el.input.value = ''
  hideError()
  document.title = '拾页 Shiyé · 把链接读成双语有声文档'
  try {
    history.replaceState(null, '', location.pathname)
  } catch {}
  window.scrollTo({ top: 0, behavior: 'instant' })
  scheduleReadingProgress()
  el.input.focus()
}

// Back from 书架 / 订阅 to the home page. Keeps the URL clean like goBack() does.
function closeLibraryView() {
  el.shelf.hidden = true
  el.subsView.hidden = true
  el.hero.hidden = false
  el.footer.hidden = false
  document.title = '拾页 Shiyé · 把链接读成双语有声文档'
  try {
    history.replaceState(null, '', location.pathname)
  } catch {}
  window.scrollTo({ top: 0, behavior: 'instant' })
}

function setBusy(busy) {
  el.submit.classList.toggle('is-busy', busy)
  el.submit.querySelector('.btn-label').textContent = busy ? '正在抓取…' : '开始阅读'
  el.input.readOnly = busy
}

function showError(message) {
  el.error.textContent = message
  el.error.hidden = false
  el.input.setAttribute('aria-invalid', 'true')
}

function hideError() {
  el.error.hidden = true
  el.error.textContent = ''
  el.input.removeAttribute('aria-invalid')
}

/* ---------- word lookup & vocabulary book ---------- */

const EN_SELECTOR = '.line-en, .doc-title-en, .line-zh[lang="en"]'
const SPEAKER_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
const TRASH_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 7.2h13M9.6 7.2V5.4h4.8v1.8M7.2 7.2l.8 11.2h8l.8-11.2M10.3 10.4v5.2M13.7 10.4v5.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

let pressTimer = null
let pressStart = null
let suppressClickUntil = 0

function onDocClick(e) {
  const btn = e.target.closest?.('[data-play]')
  if (btn) {
    const i = Number(btn.dataset.play)
    if (state.playing) stopPlayback(false)
    playFrom(i)
    return
  }
  if (Date.now() < suppressClickUntil) return
  const hit = wordRangeAt(e.clientX, e.clientY)
  if (!hit) return
  const host = englishHost(hit.node)
  if (!host) return
  // Let people drag-select text without popping up the dictionary.
  const sel = window.getSelection()
  if (sel && !sel.isCollapsed && sel.toString().trim().length > 1) return
  openWordCard(hit, host)
}

function englishHost(target) {
  const elem = target?.nodeType === Node.TEXT_NODE ? target.parentElement : target
  const host = elem?.closest?.(EN_SELECTOR)
  if (!host) return null
  if (host.classList.contains('is-pending') || host.classList.contains('is-untranslated')) return null
  if (!host.textContent.trim()) return null
  return host
}

// Resolve the English word under a point without wrapping text in spans.
// iOS WebKit can hand back an element container from caretRangeFromPoint (or have no caret API inside
// foliate's sandboxed iframe), so fall back to hit-testing the element and scanning its text nodes.
function wordHitInElement(el, x, y) {
  const doc = el?.ownerDocument
  if (!doc) return null
  let walker
  try {
    walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  } catch {
    return null
  }
  let node
  let guard = 0
  while ((node = walker.nextNode()) && guard++ < 4000) {
    const text = node.textContent || ''
    if (!text.trim()) continue
    const full = doc.createRange()
    full.setStart(node, 0)
    full.setEnd(node, text.length)
    let onLine = false
    try {
      for (const rect of full.getClientRects()) {
        if (x >= rect.left - 2 && x <= rect.right + 2 && y >= rect.top - 2 && y <= rect.bottom + 2) {
          onLine = true
          break
        }
      }
    } catch {}
    if (!onLine) continue
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue
      let rect
      try {
        const r = doc.createRange()
        r.setStart(node, i)
        r.setEnd(node, i + 1)
        rect = r.getBoundingClientRect()
      } catch {
        continue
      }
      if (rect.width === 0 && rect.height === 0) continue
      if (x >= rect.left - 1.5 && x <= rect.right + 1.5 && y >= rect.top - 2 && y <= rect.bottom + 2) {
        const hit = wordFromNode(node, i)
        if (hit) return hit
      }
    }
  }
  return null
}

function rangeHitFromPoint(doc, x, y) {
  let node = null
  let offset = 0
  try {
    if (typeof doc.caretRangeFromPoint === 'function') {
      const r = doc.caretRangeFromPoint(x, y)
      if (r) {
        node = r.startContainer
        offset = r.startOffset
      }
    } else if (typeof doc.caretPositionFromPoint === 'function') {
      const p = doc.caretPositionFromPoint(x, y)
      if (p) {
        node = p.offsetNode
        offset = p.offset
      }
    }
  } catch {}
  const hit = wordFromNode(node, offset)
  if (hit) return hit
  try {
    const el = doc.elementFromPoint(x, y)
    if (el) return wordHitInElement(el, x, y)
  } catch {}
  return null
}

// Resolve the English word under a viewport point without wrapping text in spans.
function wordRangeAt(x, y) {
  return rangeHitFromPoint(document, x, y)
}

function wordFromNode(node, offset) {
  if (!node || node.nodeType !== Node.TEXT_NODE) return null
  const text = node.textContent || ''
  if (!text) return null
  const isWord = (c) => /[A-Za-z0-9'’-]/.test(c)
  if (offset >= text.length) offset = text.length - 1
  if (!isWord(text[offset]) && offset > 0 && isWord(text[offset - 1])) offset--
  if (!isWord(text[offset])) return null
  let start = offset
  let end = offset + 1
  while (start > 0 && isWord(text[start - 1])) start--
  while (end < text.length && isWord(text[end])) end++
  while (start < end && !/[A-Za-z]/.test(text[start])) start++
  while (end > start && !/[A-Za-z]/.test(text[end - 1])) end--
  while (end > start && /['’]/.test(text[end - 1])) end--
  if (end - start < 1) return null
  return { node, start, end, word: text.slice(start, end) }
}

function clientWord(raw) {
  const w = String(raw || '')
    .trim()
    .replace(/^[^A-Za-z]+/, '')
    .replace(/[^A-Za-z'’-]+$/, '')
    .replace(/['’]-?$/, '')
  if (!w || !/^[A-Za-z][A-Za-z'’-]*$/.test(w)) return null
  const display = w.length === 1 ? w.toUpperCase() : w.toLowerCase()
  return { display, key: display.toLowerCase() }
}

let wordHighlightWin = null

function setWordHighlight(range) {
  clearWordHighlight()
  try {
    const doc = range.startContainer?.ownerDocument || document
    const win = doc.defaultView || window
    if (!win.CSS?.highlights || typeof win.Highlight === 'undefined') return
    win.CSS.highlights.set('word-lookup', new win.Highlight(range))
    wordHighlightWin = win
  } catch {}
}

function clearWordHighlight() {
  try {
    if (wordHighlightWin?.CSS?.highlights) wordHighlightWin.CSS.highlights.delete('word-lookup')
  } catch {}
  wordHighlightWin = null
  try {
    if (typeof CSS !== 'undefined' && CSS.highlights) CSS.highlights.delete('word-lookup')
  } catch {}
}

function bindWordLookup() {
  el.doc.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return
    const host = englishHost(e.target)
    if (!host) return
    pressStart = { x: e.clientX, y: e.clientY }
    clearTimeout(pressTimer)
    pressTimer = setTimeout(() => {
      pressTimer = null
      suppressClickUntil = Date.now() + 800
      if (!pressStart) return
      const hit = wordRangeAt(pressStart.x, pressStart.y)
      if (hit) {
        const h = englishHost(hit.node)
        if (h) openWordCard(hit, h)
      }
    }, 420)
  })
  const cancelPress = () => {
    clearTimeout(pressTimer)
    pressTimer = null
    pressStart = null
  }
  el.doc.addEventListener('pointermove', (e) => {
    if (!pressTimer || !pressStart) return
    if (Math.abs(e.clientX - pressStart.x) > 10 || Math.abs(e.clientY - pressStart.y) > 10) cancelPress()
  })
  el.doc.addEventListener('pointerup', cancelPress)
  el.doc.addEventListener('pointercancel', cancelPress)
  el.doc.addEventListener('contextmenu', (e) => {
    // Touch long-press opens the word card instead of the OS text menu.
    if (matchMedia('(hover: none)').matches && englishHost(e.target)) e.preventDefault()
  })

  el.wpClose.addEventListener('click', closeWordCard)
  el.wpSpeak.addEventListener('click', () => state.word && speakWord(state.word.display))
  el.wpAdd.addEventListener('click', toggleWordInVocab)
  el.wpExamplesBtn.addEventListener('click', () => requestExamples(Boolean(state.word?.examples.length)))
  el.wpExampleList.addEventListener('click', onExampleClick)

  // Drag the word card by its header. Once moved it stays where the reader put it (manual) instead
  // of following the highlighted word on scroll; closing and reopening anchors it again.
  let cardDrag = null
  el.wpHead.addEventListener('pointerdown', (e) => {
    if (!state.word || (e.pointerType === 'mouse' && e.button !== 0)) return
    if (e.target instanceof Element && e.target.closest('button, a, input')) return
    const r = el.wordPop.getBoundingClientRect()
    cardDrag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, moved: false }
    try {
      el.wpHead.setPointerCapture(e.pointerId)
    } catch {}
  })
  el.wpHead.addEventListener('pointermove', (e) => {
    if (!cardDrag || e.pointerId !== cardDrag.id) return
    if (!cardDrag.moved && Math.abs(e.clientX - cardDrag.x) < 4 && Math.abs(e.clientY - cardDrag.y) < 4) return
    cardDrag.moved = true
    const pr = el.wordPop.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    const left = Math.max(6, Math.min(e.clientX - cardDrag.dx, vw - pr.width - 6))
    const top = Math.max(6, Math.min(e.clientY - cardDrag.dy, vh - Math.min(pr.height, vh - 12) - 6))
    el.wordPop.style.left = Math.round(left) + 'px'
    el.wordPop.style.top = Math.round(top) + 'px'
    if (state.word) state.word.manual = true
  })
  const endCardDrag = (e) => {
    if (!cardDrag || e.pointerId !== cardDrag.id) return
    if (cardDrag.moved) suppressClickUntil = Date.now() + 120
    cardDrag = null
  }
  el.wpHead.addEventListener('pointerup', endCardDrag)
  el.wpHead.addEventListener('pointercancel', endCardDrag)

  el.wordPop.addEventListener('toggle', (e) => {
    if (e.newState === 'closed') onWordCardClosed()
  })
  // Click / tap anywhere outside the card closes it (the Popover API also light-dismisses; this covers
  // older WebViews, the class-based fallback and synthetic clicks). Use composedPath(): a click target
  // may have been replaced by its own handler (e.g. the example play button swaps its icon), after
  // which contains(target) is false even though the click started inside the card.
  document.addEventListener('pointerdown', (e) => {
    if (!state.word || !isWordCardOpen()) return
    if (!e.composedPath().includes(el.wordPop)) closeWordCard()
  }, true)
  document.addEventListener('click', (e) => {
    if (!state.word || !isWordCardOpen()) return
    if (e.composedPath().includes(el.wordPop)) return
    if (englishHost(e.target)) return // tapping another word opens that word instead
    closeWordCard()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el.wordPop.classList.contains('is-open')) closeWordCard()
  })
  window.addEventListener('scroll', onViewportChange, true)
  window.addEventListener('resize', onViewportChange)
}

function onViewportChange(e) {
  if (!state.word || !isWordCardOpen()) return
  if (e.type === 'resize') {
    closeWordCard()
    return
  }
  if (e.target instanceof Node && el.wordPop.contains(e.target)) return
  positionWordCard()
}

function isWordCardOpen() {
  try {
    if (el.wordPop.matches(':popover-open')) return true
  } catch {}
  return el.wordPop.classList.contains('is-open')
}

async function openWordCard(hit, host) {
  const w = clientWord(hit.word)
  if (!w) return
  const range = (hit.node.ownerDocument || document).createRange()
  range.setStart(hit.node, hit.start)
  range.setEnd(hit.node, hit.end)
  setWordHighlight(range)

  const sentence = (host.textContent || '').trim()
  const saved = state.vocab.find((v) => v.word.toLowerCase() === w.key)
  const token = ++state.wordToken
  state.word = {
    display: w.display,
    key: w.key,
    context: sentence,
    anchor: range,
    meaning: saved?.meaning || '',
    phonetic: saved?.phonetic || '',
    examples: Array.isArray(saved?.examples) ? saved.examples.slice() : [],
    saved: Boolean(saved),
    loading: !saved?.meaning,
    error: '',
    note: '',
    roots: null,
    rootsBase: '',
    source: '',
    dictBase: '',
    books: [],
    phrases: [],
    exSource: '',
    exRemaining: 0,
    exShown: [],
    exLoading: false,
    addSaving: false,
    manual: false,
  }
  renderWordCard()
  showWordCard()
  if (state.cfg?.features?.roots !== false) loadWordRoots(w.key, token)

  // The offline dictionary is always asked first (instant, no model). Words already in the
  // vocabulary book only ask for dictionary data, so saved words never trigger a model call.
  try {
    const res = await fetch('/api/word', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ word: w.display, dictOnly: Boolean(saved) }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `查词失败（HTTP ${res.status}）`)
    if (token !== state.wordToken || !state.word) return
    const card = state.word
    if (j.source === 'dict') {
      card.source = 'dict'
      card.dictBase = j.base || ''
      card.books = j.books || []
      card.phrases = j.phrases || []
      card.meaning = j.meaning || card.meaning
      if (j.phonetic) card.phonetic = j.phonetic
      const dictExamples = Array.isArray(j.examples) ? j.examples : []
      if (dictExamples.length) {
        card.examples = dictExamples
        card.exSource = 'dict'
        card.exRemaining = Number(j.exRemaining) || 0
        card.exShown = dictExamples.map((ex) => ex.en)
      }
      // The server has already updated the saved entry: mirror it so the vocabulary drawer stays in step.
      if (saved) {
        saved.meaning = card.meaning
        saved.phonetic = card.phonetic
        if (card.examples.length) saved.examples = card.examples.slice()
        renderVocab()
      }
    } else if (!saved) {
      card.meaning = j.meaning || ''
      if (j.phonetic) card.phonetic = j.phonetic
      if (Array.isArray(j.examples) && j.examples.length) card.examples = j.examples
      card.source = j.source || ''
    }
    card.loading = false
    if (!card.examples.length && state.cfg?.features?.examples !== false) {
      card.note = '点「生成例句」看看这个词怎么用'
    }
    renderWordCard()
    positionWordCard()
  } catch (e) {
    if (token !== state.wordToken || !state.word) return
    if (state.word.meaning) return
    state.word.loading = false
    state.word.error = e.message || '查词失败'
    renderWordCard()
  }
}

function showWordCard() {
  const pop = el.wordPop
  if (typeof pop.showPopover === 'function' && 'popover' in HTMLElement.prototype) {
    try {
      if (!pop.matches(':popover-open')) pop.showPopover()
    } catch {}
  } else {
    pop.classList.add('is-open')
  }
  positionWordCard()
}

function closeWordCard() {
  const pop = el.wordPop
  let open = false
  try {
    open = pop.matches(':popover-open')
  } catch {}
  if (open && typeof pop.hidePopover === 'function') pop.hidePopover()
  else if (pop.classList.contains('is-open')) {
    pop.classList.remove('is-open')
    onWordCardClosed()
  }
}

function onWordCardClosed() {
  state.wordToken++
  state.word = null
  stopExampleAudio()
  clearWordHighlight()
}

function positionWordCard() {
  const w = state.word
  if (!w) return
  if (w.manual) return
  const pop = el.wordPop
  const rect = wordAnchorRect(w.anchor)
  const vw = document.documentElement.clientWidth
  const vh = window.innerHeight
  const gap = 8
  if (rect.bottom < 0 || rect.top > vh) {
    closeWordCard()
    return
  }
  const pr = pop.getBoundingClientRect()
  const pw = pr.width || 320
  const ph = pr.height || 160
  let left = rect.left + rect.width / 2 - pw / 2
  left = Math.max(gap, Math.min(left, vw - pw - gap))
  let top = rect.bottom + gap
  if (top + ph > vh - gap && rect.top - gap - ph >= gap) top = rect.top - gap - ph
  top = Math.max(gap, Math.min(top, vh - ph - gap))
  pop.style.left = Math.round(left) + 'px'
  pop.style.top = Math.round(top) + 'px'
}

// A Range inside an e-book lives in foliate's content iframe; its client rects are relative to that
// iframe, so add the iframe's offset to place the word card (position: fixed) in the top document.
function wordAnchorRect(anchor) {
  const r = anchor.getBoundingClientRect()
  const doc = anchor.startContainer?.ownerDocument
  const frame = doc?.defaultView?.frameElement
  if (!frame || frame === window.frameElement) return r
  const fr = frame.getBoundingClientRect()
  return {
    left: r.left + fr.left,
    right: r.right + fr.left,
    top: r.top + fr.top,
    bottom: r.bottom + fr.top,
    width: r.width,
    height: r.height,
  }
}

const EX_PLAY_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.4 5.6v12.8L18.8 12 8.4 5.6Z" fill="currentColor"/></svg>'
const EX_STOP_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.6" fill="currentColor"/></svg>'
const STAR_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.7l2.55 5.17 5.7.83-4.12 4.02.97 5.68L12 16.72 6.9 19.4l.97-5.68L3.75 9.7l5.7-.83L12 3.7Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>'

// Mirrors favoriteId() in lib/words.js so the client can recognise favourites without asking the server.
function favId(word, en) {
  return (
    String(word || '').trim().toLowerCase() +
    '|' +
    String(en || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  )
}

function isFavorite(id) {
  return state.favorites.some((f) => f.id === id)
}

function exampleItem(ex, word, showWord = false) {
  const li = document.createElement('li')
  li.className = 'ex-item'
  li.dataset.exWord = word || ''
  li.dataset.exEn = ex.en || ''
  li.dataset.exZh = ex.zh || ''

  const text = document.createElement('div')
  text.className = 'ex-text'
  if (showWord && word) {
    const w = document.createElement('p')
    w.className = 'ex-word'
    w.lang = 'en'
    w.textContent = word
    text.append(w)
  }
  const en = document.createElement('p')
  en.className = 'ex-en'
  en.lang = 'en'
  en.textContent = ex.en || ''
  text.append(en)
  if (ex.zh) {
    const zh = document.createElement('p')
    zh.className = 'ex-zh'
    zh.textContent = ex.zh
    text.append(zh)
  }

  const actions = document.createElement('div')
  actions.className = 'ex-actions'
  const play = document.createElement('button')
  play.type = 'button'
  play.className = 'ex-btn'
  play.dataset.exSpeak = ''
  const fav = document.createElement('button')
  fav.type = 'button'
  fav.className = 'ex-btn'
  fav.dataset.exFav = favId(word, ex.en)
  fav.innerHTML = STAR_SVG
  actions.append(play, fav)
  const row = document.createElement('div')
  row.className = 'ex-row'
  row.append(text, actions)
  li.append(row)

  applyPlayState(play, Boolean(state.playingEx) && state.playingEx === ex.en)
  applyFavState(fav, isFavorite(fav.dataset.exFav))
  return li
}

function applyPlayState(btn, on) {
  btn.classList.toggle('is-playing', on)
  btn.setAttribute('aria-label', on ? '停止朗读例句' : '朗读例句')
  btn.title = on ? '停止' : '朗读例句'
  btn.innerHTML = on ? EX_STOP_SVG : EX_PLAY_SVG
}

function applyFavState(btn, on) {
  btn.classList.toggle('is-fav', on)
  btn.setAttribute('aria-pressed', String(on))
  btn.setAttribute('aria-label', on ? '取消收藏例句' : '收藏例句')
  btn.title = on ? '取消收藏' : '收藏例句'
}

function syncExPlayButtons() {
  document.querySelectorAll('[data-ex-speak]').forEach((btn) => {
    const li = btn.closest('.ex-item')
    applyPlayState(btn, Boolean(state.playingEx) && li?.dataset.exEn === state.playingEx)
  })
}

function syncFavButtons() {
  document.querySelectorAll('[data-ex-fav]').forEach((btn) => {
    applyFavState(btn, isFavorite(btn.dataset.exFav))
    btn.disabled = false
  })
}

function stopExampleAudio() {
  if (state.playingEx) {
    state.playingEx = ''
    wordAudio.pause()
  }
  syncExPlayButtons()
}

async function speakExample(li) {
  const text = li?.dataset.exEn || ''
  if (!text) return
  if (state.playingEx === text) {
    stopExampleAudio()
    return
  }
  stopExampleAudio()
  if (state.playing) stopPlayback(false)
  if (state.bookPlay.playing) stopBookPlayback(false)
  state.playingEx = text
  syncExPlayButtons()
  try {
    const url = await getAudioUrl(text)
    if (state.playingEx !== text) return
    wordAudio.pause()
    wordAudio.src = url
    state.playingEx = text
    syncExPlayButtons()
    await wordAudio.play()
  } catch (e) {
    if (state.playingEx === text) {
      state.playingEx = ''
      syncExPlayButtons()
      toast(e.message || '朗读失败')
    }
  }
}

function onExampleClick(e) {
  const speakBtn = e.target.closest?.('[data-ex-speak]')
  if (speakBtn) {
    const li = speakBtn.closest('.ex-item')
    if (li) speakExample(li)
    return true
  }
  const favBtn = e.target.closest?.('[data-ex-fav]')
  if (favBtn) {
    const li = favBtn.closest('.ex-item')
    if (li) toggleFavoriteExample(li, favBtn)
    return true
  }
  return false
}

async function toggleFavoriteExample(li, btn) {
  if (btn.disabled) return
  const word = li.dataset.exWord || ''
  const en = li.dataset.exEn || ''
  const zh = li.dataset.exZh || ''
  const id = favId(word, en)
  btn.disabled = true
  try {
    if (isFavorite(id)) {
      const res = await fetch('/api/favorites?id=' + encodeURIComponent(id), { method: 'DELETE' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '取消收藏失败')
      state.favorites = state.favorites.filter((f) => f.id !== id)
      toast('已取消收藏例句')
      announce('已取消收藏例句')
    } else {
      // Only the example itself is sent — the article sentence is never attached to a favourite.
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ word, en, zh }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '收藏失败')
      state.favorites = [j.item, ...state.favorites.filter((f) => f.id !== j.item.id)]
      toast(`已收藏 ${word} 的例句（不附原文）`)
      announce(`已收藏例句：${en}`)
    }
    renderVocab()
  } catch (err) {
    toast(err.message || '操作失败')
    btn.disabled = false
  }
}

async function loadFavorites() {
  try {
    const res = await fetch('/api/favorites', { headers: { accept: 'application/json' } })
    if (!res.ok) return
    const j = await res.json()
    state.favorites = Array.isArray(j.items) ? j.items : []
    renderVocab()
  } catch {}
}

function phraseItem(p) {
  const li = document.createElement('li')
  li.className = 'wp-phrase'
  const en = document.createElement('strong')
  en.lang = 'en'
  en.textContent = p.phrase || ''
  const zh = document.createElement('span')
  zh.textContent = p.translation || ''
  li.append(en, zh)
  return li
}

function renderWordCard() {
  const w = state.word
  if (!w) return
  el.wpWord.textContent = w.display
  el.wpPhonetic.textContent = w.phonetic || ''
  el.wpPhonetic.hidden = !w.phonetic
  el.wpContext.textContent = w.context || ''
  el.wpContext.hidden = !w.context
  el.wpMeaning.textContent = w.meaning || (w.loading ? '查询中…' : w.error || '')
  el.wpMeaning.classList.toggle('is-loading', !w.meaning && !!w.loading)
  el.wpMeaning.classList.toggle('is-error', !w.meaning && !!w.error)

  // Where the meaning came from: the offline dictionary first, machine translation otherwise.
  let source = ''
  if (w.source === 'dict') {
    const parts = []
    if (w.dictBase) parts.push(`原形 ${w.dictBase}`)
    if (w.books?.length) parts.push(w.books.join(' / '))
    source = '离线词典' + (parts.length ? ' · ' + parts.join(' · ') : '')
  } else if (w.meaning && !w.loading) {
    source = w.source === 'mt' ? '离线词典未收录 · 机器翻译' : w.source === 'llm' ? '离线词典未收录 · AI 释义' : ''
  }
  el.wpSource.textContent = source
  el.wpSource.hidden = !source

  renderWordRoots(w)

  const phrases = w.phrases || []
  el.wpPhrases.hidden = !phrases.length
  el.wpPhraseList.replaceChildren(...phrases.slice(0, 4).map((p) => phraseItem(p)))

  el.wpExamples.hidden = !w.examples.length
  el.wpExamplesHint.textContent = w.exSource === 'dict' ? '离线词典 · 可朗读 · 点 ☆ 收藏' : '可朗读 · 点 ☆ 收藏'
  el.wpExampleList.replaceChildren(...w.examples.map((ex) => exampleItem(ex, w.display)))

  el.wpNote.hidden = !w.note
  el.wpNote.textContent = w.note || ''

  el.wpAdd.textContent = w.saved ? '已在生词本 · 移出' : '加入生词本'
  el.wpAdd.classList.toggle('is-saved', w.saved)
  el.wpAdd.disabled = w.addSaving || (!w.meaning && !w.saved)

  const llmAvailable = state.cfg?.features?.examples !== false
  const moreDict = w.exSource === 'dict' && w.exRemaining > 0
  const canMore = llmAvailable || moreDict
  let label = '生成例句'
  if (w.exLoading) label = moreDict ? '加载中…' : '生成中…'
  else if (w.examples.length) label = canMore ? '换一批例句' : '已显示全部例句'
  el.wpExamplesBtn.textContent = label
  el.wpExamplesBtn.disabled = w.exLoading || !canMore
  el.wpExamplesBtn.title = canMore
    ? ''
    : w.examples.length
      ? '离线词典里的例句已经全部显示；安装对话模型后可生成更多例句'
      : '没有可用的例句模型：请安装 Ollama 对话模型，或在「模型设置」里配置 OpenAI 兼容接口'
}

async function loadWordRoots(key, token) {
  try {
    const res = await fetch('/api/roots/lookup?word=' + encodeURIComponent(key), { headers: { accept: 'application/json' } })
    if (!res.ok) return
    const j = await res.json()
    if (token !== state.wordToken || !state.word) return
    state.word.roots = j.entry || null
    state.word.rootsBase = j.base || ''
    renderWordCard()
    positionWordCard()
  } catch {}
}

function renderWordRoots(w) {
  const entry = w.roots
  el.wpRoots.hidden = !entry
  el.wpRootList.replaceChildren()
  if (!entry) return
  const title = el.wpRoots.querySelector('.wp-section-title')
  if (title) title.textContent = w.rootsBase && w.rootsBase !== w.key ? `词根词缀 · 原形 ${w.rootsBase}` : '词根词缀'
  for (const c of entry.components) {
    const li = document.createElement('li')
    li.className = 'wp-root'
    const form = document.createElement('strong')
    form.lang = 'en'
    form.textContent = morphemeForm(c)
    const role = document.createElement('span')
    role.className = `cl-role cl-role-${c.role}`
    role.textContent = ROLE_LABEL[c.role] || '词素'
    const gloss = document.createElement('span')
    gloss.className = 'wp-root-gloss'
    gloss.textContent = c.gloss || '结合例词记忆'
    li.append(form, role, gloss)
    el.wpRootList.append(li)
  }
}

async function requestExamples(refresh) {
  const w = state.word
  if (!w || w.exLoading) return
  const llmAvailable = state.cfg?.features?.examples !== false
  const moreDict = w.exSource === 'dict' && w.exRemaining > 0
  if (!llmAvailable && !moreDict) {
    toast(
      w.examples.length
        ? '离线词典里的例句已经全部显示；安装对话模型后可生成更多例句'
        : '没有可用的例句模型：请在 Ollama 里安装一个通用对话模型（如 qwen3.5），或在「模型设置」里配置 OpenAI 兼容接口',
    )
    return
  }
  const token = state.wordToken
  w.exLoading = true
  w.note = moreDict ? '正在从离线词典取下一批例句…' : '正在生成例句…首次使用需要加载模型，可能要 10 秒左右'
  renderWordCard()
  try {
    const res = await fetch('/api/examples', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        word: w.display,
        context: w.context,
        refresh,
        // 换一批: every dictionary sentence already shown on this card is skipped, so the dictionary
        // walks through its own examples first; once they run out (or the model wrote the current
        // ones) the chat model takes over.
        exclude: w.exSource === 'dict' ? [...new Set([...w.exShown, ...w.examples.map((ex) => ex.en)])] : w.examples.map((ex) => ex.en),
        skipDict: w.exSource === 'llm',
      }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `例句生成失败（HTTP ${res.status}）`)
    const savedEntry = state.vocab.find((v) => v.word.toLowerCase() === w.key)
    if (savedEntry) {
      savedEntry.meaning = j.meaning || savedEntry.meaning
      savedEntry.phonetic = j.phonetic || savedEntry.phonetic
      savedEntry.examples = j.examples || savedEntry.examples
      renderVocab()
    }
    if (token !== state.wordToken || state.word !== w) return
    w.meaning = j.meaning || w.meaning
    w.phonetic = j.phonetic || w.phonetic
    if (Array.isArray(j.examples)) w.examples = j.examples
    w.exSource = j.source === 'dict' ? 'dict' : 'llm'
    w.exRemaining = j.source === 'dict' ? Number(j.exRemaining) || 0 : 0
    if (j.source === 'dict') w.exShown = [...new Set([...w.exShown, ...w.examples.map((ex) => ex.en)])]
    w.error = ''
    w.note = ''
  } catch (e) {
    if (token === state.wordToken && state.word === w) w.note = e.message || '例句生成失败'
  } finally {
    w.exLoading = false
    if (state.word === w) {
      renderWordCard()
      positionWordCard()
    }
  }
}

function currentClassifySource() {
  if (state.book) {
    const lines = state.bookChapter.lines.length ? state.bookChapter.lines.slice() : bookChapterLines(currentBookDoc())
    return lines.length ? { kind: 'book', title: state.book.meta?.title || '电子书', lines } : null
  }
  if (!state.doc) return null
  return { kind: 'article', title: state.titleEn || state.doc.title || '', lines: state.en.map((x) => x || '') }
}

function vocabContextFor(sentence) {
  if (state.book) {
    return { sentence: sentence || '', title: state.book.meta?.title || '', url: 'book:' + (state.book.id || '') }
  }
  const doc = state.doc
  return { sentence: sentence || '', title: state.titleEn || doc?.title || '', url: doc?.finalUrl || doc?.url || '' }
}

async function toggleWordInVocab() {
  const w = state.word
  if (!w || w.addSaving) return
  w.addSaving = true
  renderWordCard()
  try {
    if (w.saved) {
      const res = await fetch('/api/vocab?word=' + encodeURIComponent(w.key), { method: 'DELETE' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '移出失败')
      state.vocab = state.vocab.filter((v) => v.word.toLowerCase() !== w.key)
      if (state.word === w) w.saved = false
      renderVocab()
      toast(`已把 ${w.display} 移出生词本`)
      announce(`${w.display} 已移出生词本`)
    } else {
      const payload = {
        word: w.display,
        meaning: w.meaning,
        phonetic: w.phonetic,
        examples: w.examples,
        context: vocabContextFor(w.context),
      }
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '加入失败')
      state.vocab = [j.entry, ...state.vocab.filter((v) => v.word.toLowerCase() !== w.key)]
      if (state.word === w) w.saved = true
      renderVocab()
      toast(`已把 ${w.display} 加入生词本`)
      announce(`${w.display} 已加入生词本`)
    }
  } catch (e) {
    toast(e.message || '操作失败')
  } finally {
    w.addSaving = false
    if (state.word === w) renderWordCard()
  }
}

async function speakWord(word) {
  if (!word) return
  stopExampleAudio()
  if (state.playing) stopPlayback(false)
  if (state.bookPlay.playing) stopBookPlayback(false)
  try {
    const url = await getAudioUrl(word)
    wordAudio.src = url
    await wordAudio.play()
  } catch (e) {
    toast(e.message || '朗读失败')
  }
}

/* ---------- reading history (top-left brand button) ---------- */

let historyConfirmTimer = null
const HISTORY_EMPTY_TEXT = '还没有阅读记录。读过的文章会出现在这里。'

/* ---------- article chat (问文章) ---------- */

const CHAT_KEY = 'shiye-chat-v1'
const CHAT_MAX_STORED = 30
const CHAT_NOTE = '回答由大模型生成，可能有误；重要信息请对照原文。'
const chatAudio = new Audio()
chatAudio.preload = 'auto'

function chatModelName() {
  return state.cfg?.chatModel || ''
}

function chatKeyForCurrent() {
  if (!el.bookView.hidden && state.book) {
    const idx = Number.isInteger(state.bookChapter.index) && state.bookChapter.index >= 0 ? state.bookChapter.index : 0
    return 'book:' + state.book.id + ':' + idx
  }
  if (!el.doc.hidden && state.doc) return 'article:' + (state.doc.finalUrl || state.doc.url)
  return ''
}

function chatContextForCurrent() {
  const isBook = !el.bookView.hidden && Boolean(state.book)
  let title = ''
  let source = ''
  let lines = []
  let en = null
  if (isBook) {
    title = state.book.meta?.title || el.bookTitle.textContent || '电子书'
    source = state.book.meta?.author || ''
    lines = state.bookChapter.lines || []
  } else if (state.doc) {
    title = state.doc.title || ''
    source = state.doc.site || ''
    lines = state.doc.lines || []
    en = state.en
  }
  const head = []
  if (title) head.push('标题：' + title)
  if (source) head.push('来源：' + source)
  let out = head.join('\n')
  let chars = out.length
  let included = 0
  for (let i = 0; i < lines.length; i++) {
    const orig = String(lines[i] || '').trim()
    if (!orig) continue
    const tr = en ? String(en[i] || '').trim() : ''
    let block = `${i + 1}. ${orig}`
    if (tr && tr !== orig) block += `\n   译文：${tr}`
    if (chars + block.length > 9000 && included > 0) {
      out += `\n…（后文省略，共 ${lines.length} 行）`
      break
    }
    out += '\n' + block
    chars += block.length
    included++
  }
  return { title, source, context: out, lines: included }
}

function chatStorageMap() {
  try {
    const m = JSON.parse(localStorage.getItem(CHAT_KEY) || '{}')
    return m && typeof m === 'object' ? m : {}
  } catch {
    return {}
  }
}

function loadChatTurns(key) {
  const item = chatStorageMap()[key]
  if (!item || !Array.isArray(item.turns)) return []
  return item.turns
    .filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string')
    .map((t) => ({ role: t.role, content: t.content }))
}

function saveChatTurns(key, turns) {
  if (!key) return
  try {
    const map = chatStorageMap()
    const clean = turns
      .filter((t) => (t.role === 'user' || t.role === 'assistant') && !t.failed && String(t.content || '').trim())
      .slice(-60)
      .map((t) => ({ role: t.role, content: t.content }))
    if (clean.length) map[key] = { turns: clean, ts: Date.now() }
    else delete map[key]
    const keys = Object.keys(map).sort((a, b) => (map[b].ts || 0) - (map[a].ts || 0))
    for (const k of keys.slice(CHAT_MAX_STORED)) delete map[k]
    localStorage.setItem(CHAT_KEY, JSON.stringify(map))
  } catch {}
}

function escapeChatHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

function inlineChatFormat(s) {
  return s
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?，。！？；：]|$)/g, '$1<em>$2</em>')
}

// Minimal, XSS-safe Markdown: paragraphs, bold/italic, inline code, fenced code, lists, quotes, headings.
function formatChatText(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  const out = []
  let para = []
  let list = null
  let code = null
  const flushPara = () => {
    if (!para.length) return
    out.push('<p>' + para.map(inlineChatFormat).join('<br>') + '</p>')
    para = []
  }
  const closeList = () => {
    if (!list) return
    out.push('</' + list + '>')
    list = null
  }
  for (const raw of lines) {
    if (code) {
      if (/^\s*```/.test(raw)) {
        out.push('<pre><code>' + escapeChatHtml(code.join('\n')) + '</code></pre>')
        code = null
      } else code.push(raw)
      continue
    }
    if (/^\s*```/.test(raw)) {
      flushPara()
      closeList()
      code = []
      continue
    }
    const line = raw.trimEnd()
    if (!line.trim()) {
      flushPara()
      closeList()
      continue
    }
    const h = line.match(/^\s*#{1,6}\s+(.*)$/)
    if (h) {
      flushPara()
      closeList()
      out.push('<p><strong>' + inlineChatFormat(escapeChatHtml(h[1])) + '</strong></p>')
      continue
    }
    const bq = line.match(/^\s*>\s?(.*)$/)
    if (bq) {
      flushPara()
      closeList()
      out.push('<blockquote>' + inlineChatFormat(escapeChatHtml(bq[1])) + '</blockquote>')
      continue
    }
    const ul = line.match(/^\s*[-*•]\s+(.*)$/)
    if (ul) {
      flushPara()
      if (list !== 'ul') {
        closeList()
        out.push('<ul>')
        list = 'ul'
      }
      out.push('<li>' + inlineChatFormat(escapeChatHtml(ul[1])) + '</li>')
      continue
    }
    const ol = line.match(/^\s*(\d+)[.)、]\s+(.*)$/)
    if (ol) {
      flushPara()
      if (list !== 'ol') {
        closeList()
        out.push('<ol>')
        list = 'ol'
      }
      out.push('<li>' + inlineChatFormat(escapeChatHtml(ol[2])) + '</li>')
      continue
    }
    closeList()
    para.push(escapeChatHtml(line))
  }
  if (code) out.push('<pre><code>' + escapeChatHtml(code.join('\n')) + '</code></pre>')
  flushPara()
  closeList()
  return out.join('')
}

function isSpeakableAnswer(text) {
  const s = String(text || '')
  const latin = (s.match(/[A-Za-z]/g) || []).length
  const cjk = (s.match(/[\u3400-\u9fff]/g) || []).length
  return latin >= 12 && latin > cjk
}

function setChatNote(text, isError = false) {
  el.chatNote.textContent = text || CHAT_NOTE
  el.chatNote.classList.toggle('is-error', Boolean(isError))
}

function setChatBusy(busy) {
  const avail = Boolean(chatModelName())
  el.chatSend.classList.toggle('is-stop', busy)
  el.chatSend.setAttribute('aria-label', busy ? '停止回答' : '发送问题')
  el.chatSend.title = busy ? '停止回答' : '发送'
  el.chatSend.disabled = busy ? false : !avail
  el.chatInput.disabled = busy || !avail
  el.chatClear.disabled = busy
}

function autoGrowChatInput() {
  const ta = el.chatInput
  ta.style.height = 'auto'
  ta.style.height = Math.min(ta.scrollHeight || 42, 144) + 'px'
}

function scrollChatToBottom() {
  el.chatBody.scrollTop = el.chatBody.scrollHeight
}

function chatTurnEl(t, i) {
  const li = document.createElement('li')
  li.className = `chat-turn is-${t.role}`
  li.dataset.index = String(i)
  const streaming = state.chat.busy && state.chat.streamingIndex === i
  if (streaming) li.classList.add('is-streaming')
  const role = document.createElement('span')
  role.className = 'chat-role'
  role.textContent = t.role === 'user' ? '你' : '拾页'
  const bubble = document.createElement('div')
  bubble.className = 'chat-bubble'
  const content = document.createElement('div')
  content.className = 'chat-content'
  if (t.role === 'user') {
    content.textContent = t.content
  } else if (t.content) {
    content.innerHTML = formatChatText(t.content)
  } else if (streaming) {
    content.innerHTML = '<span class="chat-thinking">正在思考…</span>'
  } else if (!t.error) {
    content.textContent = '…'
  }
  bubble.append(content)
  if (t.error) {
    const err = document.createElement('p')
    err.className = 'chat-error'
    err.textContent = t.error
    bubble.append(err)
  }
  li.append(role, bubble)
  if (t.role === 'assistant' && !streaming) {
    const actions = document.createElement('div')
    actions.className = 'chat-actions'
    if (t.content && !t.failed) {
      if (isSpeakableAnswer(t.content)) {
        const speak = document.createElement('button')
        speak.type = 'button'
        speak.className = 'chat-act'
        speak.dataset.chatAction = 'speak'
        speak.dataset.index = String(i)
        speak.textContent = state.chat.speaking === i ? '停止朗读' : '朗读'
        actions.append(speak)
      }
      const copy = document.createElement('button')
      copy.type = 'button'
      copy.className = 'chat-act'
      copy.dataset.chatAction = 'copy'
      copy.dataset.index = String(i)
      copy.textContent = '复制'
      actions.append(copy)
    }
    if (t.failed) {
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.className = 'chat-act'
      retry.dataset.chatAction = 'retry'
      retry.textContent = '重试'
      actions.append(retry)
    }
    if (actions.childElementCount) li.append(actions)
  }
  return li
}

function renderChat() {
  const turns = state.chat.turns
  el.chatEmpty.hidden = turns.length > 0
  el.chatClear.hidden = turns.length === 0 && !state.chat.busy
  el.chatTurns.replaceChildren(...turns.map((t, i) => chatTurnEl(t, i)))
}

function openChat() {
  const key = chatKeyForCurrent()
  if (!key) return
  closeWordCard()
  stopChatAudio()
  if (state.chat.busy) state.chat.abort?.abort()
  state.chat.token++
  state.chat.key = key
  state.chat.turns = loadChatTurns(key)
  state.chat.busy = false
  state.chat.abort = null
  state.chat.streamingIndex = -1
  const isBook = !el.bookView.hidden && Boolean(state.book)
  const model = chatModelName()
  const avail = Boolean(model)
  el.chatSub.textContent = model
    ? `基于当前${isBook ? '章节' : '文章'} · ${model}`
    : `基于当前${isBook ? '章节' : '文章'} · 未配置对话模型`
  el.chatEmptyHint.textContent = avail
    ? '我会读当前文章的中英对照内容来回答；回答由大模型生成。'
    : '还没有可用的对话模型：请先到设置里连接本地 Ollama 或 OpenAI 兼容接口。'
  el.chatSetup.hidden = avail
  el.chatInput.value = ''
  autoGrowChatInput()
  setChatBusy(false)
  setChatNote('')
  renderChat()
  if (!el.chatDialog.open) el.chatDialog.showModal()
  scrollChatToBottom()
  if (avail) {
    setTimeout(() => {
      if (el.chatDialog.open && state.chat.key === key && !state.chat.busy) el.chatInput.focus()
    }, 60)
  }
}

function closeChat() {
  stopChatAudio()
  if (el.chatDialog.open) {
    el.chatDialog.close()
  } else {
    state.chat.token++
    state.chat.abort?.abort()
    state.chat.abort = null
    state.chat.busy = false
    state.chat.streamingIndex = -1
  }
}

function stopChat() {
  if (!state.chat.busy) return
  state.chat.abort?.abort()
}

function stopChatAudio() {
  state.chat.speakToken++
  state.chat.speaking = -1
  state.chat.speakCancel?.()
  state.chat.speakCancel = null
  if (state.chat.speakAudio) {
    try {
      state.chat.speakAudio.pause()
      state.chat.speakAudio.src = ''
    } catch {}
    state.chat.speakAudio = null
  }
}

function splitChatSpeech(text) {
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*`_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return []
  const parts = []
  const raw = clean.match(/[^.!?…。！？]+[.!?…。！？]+["'”’)\]]*|[^.!?…。！？]+$/g) || [clean]
  for (const p of raw) {
    let rest = p.trim()
    if (!rest) continue
    while (rest.length > 360) {
      let cut = rest.lastIndexOf(' ', 360)
      if (cut < 80) cut = 360
      parts.push(rest.slice(0, cut).trim())
      rest = rest.slice(cut).trim()
    }
    if (rest) parts.push(rest)
  }
  return parts
}

async function speakChatTurn(index) {
  const turn = state.chat.turns[index]
  if (!turn || turn.role !== 'assistant' || !turn.content) return
  if (state.chat.speaking === index) {
    stopChatAudio()
    if (el.chatDialog.open) renderChat()
    return
  }
  stopChatAudio()
  stopPlayback(false)
  const token = ++state.chat.speakToken
  state.chat.speaking = index
  state.chat.speakAudio = new Audio()
  state.chat.speakAudio.preload = 'auto'
  const parts = splitChatSpeech(turn.content)
  renderChat()
  try {
    for (const part of parts) {
      if (token !== state.chat.speakToken) return
      const url = await getAudioUrl(part)
      if (token !== state.chat.speakToken) return
      const a = state.chat.speakAudio
      if (!a) return
      a.src = url
      await new Promise((resolve) => {
        let done = false
        const finish = () => {
          if (done) return
          done = true
          a.removeEventListener('ended', finish)
          a.removeEventListener('error', finish)
          a.removeEventListener('pause', finish)
          resolve()
        }
        state.chat.speakCancel = finish
        a.addEventListener('ended', finish, { once: true })
        a.addEventListener('error', finish, { once: true })
        a.addEventListener('pause', finish, { once: true })
        a.play().catch(finish)
      })
    }
  } catch (e) {
    if (token === state.chat.speakToken) toast(e?.message || '朗读失败')
  } finally {
    if (token === state.chat.speakToken) {
      state.chat.speaking = -1
      state.chat.speakAudio = null
      state.chat.speakCancel = null
      if (el.chatDialog.open) renderChat()
    }
  }
}

async function copyChatText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      toast('已复制')
      return
    }
  } catch {}
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.append(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
    toast('已复制')
  } catch {
    toast('复制失败')
  }
}

async function streamChatRequest(payload, signal, onEvent) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  if (!res.ok) {
    const j = await res.json().catch(() => ({}))
    throw new Error(j.error || `请求失败（HTTP ${res.status}）`)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  const aborted = () => new DOMException('Aborted', 'AbortError')
  let buf = ''
  let doneEv = null
  const consume = (line) => {
    if (signal?.aborted) throw aborted()
    const ev = JSON.parse(line)
    if (!ev) return
    if (ev.type === 'done') doneEv = ev
    else if (ev.type === 'error') throw new Error(ev.message || '回答失败')
    onEvent(ev)
  }
  try {
    for (;;) {
      if (signal?.aborted) throw aborted()
      const { value, done } = await reader.read()
      if (done) break
      buf += value
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (line) consume(line)
      }
    }
    if (signal?.aborted) throw aborted()
    const tail = buf.trim()
    if (tail) consume(tail)
  } catch (e) {
    reader.cancel().catch(() => {})
    throw e
  }
  if (!doneEv) throw new Error('回答连接中断')
  return doneEv
}

async function sendChat(text) {
  const content = String(text || '').trim()
  if (!content || state.chat.busy || !chatModelName() || !state.chat.key) return
  const key = state.chat.key
  const token = state.chat.token
  const turns = state.chat.turns
  if (turns.length && turns[turns.length - 1].failed) turns.pop()
  turns.push({ role: 'user', content })
  const assistant = { role: 'assistant', content: '' }
  turns.push(assistant)
  state.chat.streamingIndex = turns.length - 1
  state.chat.busy = true
  const ac = new AbortController()
  state.chat.abort = ac
  setChatBusy(true)
  setChatNote('')
  el.chatInput.value = ''
  autoGrowChatInput()
  renderChat()
  scrollChatToBottom()
  const ctx = chatContextForCurrent()
  const payload = {
    title: ctx.title,
    url: key,
    context: ctx.context,
    messages: turns
      .slice(0, -1)
      .filter((t) => !t.failed && String(t.content || '').trim())
      .map((t) => ({ role: t.role, content: t.content })),
  }
  let frame = 0
  const paint = () => {
    if (frame || state.chat.token !== token) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (state.chat.token !== token) return
      const li = el.chatTurns.lastElementChild
      if (li) li.replaceWith(chatTurnEl(assistant, turns.length - 1))
      scrollChatToBottom()
    })
  }
  try {
    const ev = await streamChatRequest(payload, ac.signal, (ev) => {
      if (state.chat.token !== token) return
      if (ev.type === 'delta' && ev.text) {
        assistant.content += ev.text
        paint()
      }
    })
    if (state.chat.token !== token) return
    if (!assistant.content.trim() && ev?.text) assistant.content = ev.text
    if (!assistant.content.trim()) throw new Error('模型没有返回内容')
    assistant.content = assistant.content.trim()
    state.chat.streamingIndex = -1
    state.chat.busy = false
    state.chat.abort = null
    setChatBusy(false)
    saveChatTurns(key, turns)
    renderChat()
    scrollChatToBottom()
  } catch (e) {
    if (state.chat.token !== token) return
    const aborted = e?.name === 'AbortError' || ac.signal.aborted
    state.chat.streamingIndex = -1
    state.chat.busy = false
    state.chat.abort = null
    setChatBusy(false)
    if (aborted) {
      if (assistant.content.trim()) {
        assistant.content = assistant.content.trim()
        saveChatTurns(key, turns)
        renderChat()
      } else {
        turns.pop()
        renderChat()
      }
      setChatNote('已停止回答。')
    } else {
      assistant.content = assistant.content.trim()
      assistant.failed = true
      assistant.error = e?.message || '回答失败'
      renderChat()
      saveChatTurns(key, turns)
      setChatNote('回答失败：' + (e?.message || '请稍后重试'), true)
    }
    scrollChatToBottom()
  }
}

function retryChat() {
  if (state.chat.busy) return
  const turns = state.chat.turns
  if (!turns.length) return
  if (turns[turns.length - 1].failed) turns.pop()
  let lastUser = null
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].role === 'user') {
      lastUser = turns[i]
      if (i === turns.length - 1) turns.pop()
      break
    }
  }
  if (lastUser) sendChat(lastUser.content)
}

function bindChat() {
  el.chatBtn?.addEventListener('click', openChat)
  el.bookChatBtn?.addEventListener('click', openChat)
  el.chatClose.addEventListener('click', () => el.chatDialog.close())
  el.chatDialog.addEventListener('close', () => {
    state.chat.token++
    state.chat.abort?.abort()
    state.chat.abort = null
    state.chat.busy = false
    state.chat.streamingIndex = -1
    stopChatAudio()
    setChatNote('')
  })
  bindLightDismiss(el.chatDialog)
  el.chatClear.addEventListener('click', () => {
    if (state.chat.busy) return
    state.chat.turns = []
    saveChatTurns(state.chat.key, [])
    renderChat()
    setChatNote('')
  })
  el.chatSetup.addEventListener('click', () => {
    closeChat()
    openSettings()
  })
  el.chatPrompts.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-prompt]')
    if (!btn || state.chat.busy || !chatModelName()) return
    sendChat(btn.dataset.prompt)
  })
  el.chatTurns.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-chat-action]')
    if (!btn) return
    const i = Number(btn.dataset.index)
    const turn = state.chat.turns[i]
    if (!turn) return
    const action = btn.dataset.chatAction
    if (action === 'copy') copyChatText(turn.content)
    else if (action === 'speak') speakChatTurn(i)
    else if (action === 'retry') retryChat()
  })
  el.chatInput.addEventListener('input', autoGrowChatInput)
  el.chatInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
    if (matchMedia('(pointer: coarse)').matches) return
    e.preventDefault()
    if (state.chat.busy) return
    const text = el.chatInput.value.trim()
    if (text) sendChat(text)
    else el.chatInput.focus()
  })
  el.chatForm.addEventListener('submit', (e) => {
    e.preventDefault()
    if (state.chat.busy) return
    const text = el.chatInput.value.trim()
    if (!text) {
      el.chatInput.focus()
      return
    }
    sendChat(text)
  })
  el.chatSend.addEventListener('click', (e) => {
    if (state.chat.busy) {
      e.preventDefault()
      stopChat()
    }
  })
}

function bindHistory() {
  el.brandBtn.addEventListener('click', openHistory)
  el.historyClose.addEventListener('click', () => el.historyDialog.close())
  el.historyDialog.addEventListener('close', resetHistoryConfirm)
  el.historyList.addEventListener('click', onHistoryListClick)
  el.historyClear.addEventListener('click', onHistoryClear)
  bindLightDismiss(el.historyDialog)
}

async function openHistory() {
  closeWordCard()
  resetHistoryConfirm()
  if (!el.historyDialog.open) el.historyDialog.showModal()
  el.historyList.replaceChildren()
  el.historyCount.textContent = ''
  el.historyClear.disabled = true
  el.historyEmpty.hidden = false
  el.historyEmpty.textContent = '正在读取…'
  try {
    const res = await fetch('/api/history', { headers: { accept: 'application/json' } })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const j = await res.json()
    state.history = Array.isArray(j.items) ? j.items : []
    el.historyEmpty.textContent = HISTORY_EMPTY_TEXT
  } catch {
    state.history = []
    el.historyEmpty.textContent = '无法读取阅读历史'
  }
  if (el.historyDialog.open) renderHistory()
}

function renderHistory() {
  const items = state.history
  el.historyList.replaceChildren(...items.map(historyItem))
  el.historyEmpty.hidden = items.length > 0
  el.historyCount.textContent = items.length ? `${items.length} 篇` : ''
  el.historyClear.disabled = items.length === 0
}

function historyItem(item) {
  const li = document.createElement('li')
  li.className = 'history-item'
  // Only the article that is actually on screen counts as "正在阅读"; after 换一个链接 the old doc
  // stays in state for history/cache purposes, so check the view too.
  const current = Boolean(!el.doc.hidden && state.doc && (item.url === state.doc.url || item.url === state.doc.finalUrl))
  if (current) li.classList.add('is-current')

  const open = document.createElement('button')
  open.type = 'button'
  open.className = 'history-open'
  open.dataset.historyOpen = item.url
  if (current) open.setAttribute('aria-current', 'true')

  const title = document.createElement('strong')
  title.className = 'history-item-title'
  title.textContent = item.title || item.url
  const meta = document.createElement('span')
  meta.className = 'history-item-meta'
  meta.textContent = [item.site || hostOf(item.url), formatHistoryTime(item.ts), item.lines ? `${item.lines} 行` : '', current ? '正在阅读' : '']
    .filter(Boolean)
    .join(' · ')
  open.append(title, meta)

  const remove = document.createElement('button')
  remove.type = 'button'
  remove.className = 'wp-icon history-remove'
  remove.dataset.historyRemove = item.url
  remove.setAttribute('aria-label', `删除历史记录：${item.title || item.url}`)
  remove.title = '删除这条记录'
  remove.innerHTML = TRASH_SVG

  const row = document.createElement('div')
  row.className = 'history-row'
  row.append(open, remove)
  li.append(row)
  return li
}

function formatHistoryTime(ts) {
  const t = Number(ts) || 0
  if (!t) return ''
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.getFullYear() === new Date().getFullYear()) return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function onHistoryListClick(e) {
  const removeBtn = e.target.closest?.('[data-history-remove]')
  if (removeBtn) {
    removeHistoryItem(removeBtn.dataset.historyRemove)
    return
  }
  const openBtn = e.target.closest?.('[data-history-open]')
  if (!openBtn) return
  const url = openBtn.dataset.historyOpen
  el.historyDialog.close()
  // Already reading this article on screen: just close the list. After 换一个链接 the doc view is
  // hidden, so picking the same entry must open it again instead of doing nothing.
  if (!el.doc.hidden && state.doc && (url === state.doc.url || url === state.doc.finalUrl)) return
  el.input.value = url
  startRead(url)
}

async function removeHistoryItem(url) {
  try {
    const res = await fetch('/api/history?url=' + encodeURIComponent(url), { method: 'DELETE' })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || '删除失败')
    state.history = state.history.filter((x) => x.url !== url)
    renderHistory()
    announce('已删除这条阅读记录')
  } catch (e) {
    toast(e.message || '删除失败')
  }
}

function resetHistoryConfirm() {
  clearTimeout(historyConfirmTimer)
  historyConfirmTimer = null
  state.historyConfirm = false
  el.historyClear.textContent = '清空历史'
}

async function onHistoryClear() {
  if (!state.history.length) return
  if (!state.historyConfirm) {
    state.historyConfirm = true
    el.historyClear.textContent = '再点一次确认清空'
    clearTimeout(historyConfirmTimer)
    historyConfirmTimer = setTimeout(resetHistoryConfirm, 4000)
    return
  }
  resetHistoryConfirm()
  try {
    const res = await fetch('/api/history', { method: 'DELETE' })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || '清空失败')
    state.history = []
    renderHistory()
    toast('已清空阅读历史')
    announce('已清空阅读历史')
  } catch (e) {
    toast(e.message || '清空失败')
  }
}

/* ---------- table of contents (docsify sites) ---------- */

const REFRESH_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const CHEVRON_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

// Same page? URLs are compared as parsed URLs so that encoded and raw forms of a route match.
function sameDocUrl(a, b) {
  if (!a || !b) return false
  if (a === b) return true
  try {
    const x = new URL(a)
    const y = new URL(b)
    return x.origin === y.origin && x.pathname === y.pathname && x.search === y.search && x.hash === y.hash
  } catch {
    return false
  }
}

function bindNav() {
  el.docNavBtn.addEventListener('click', openNav)
  el.navClose.addEventListener('click', () => el.navDialog.close())
  el.navList.addEventListener('click', onNavClick)
  bindLightDismiss(el.navDialog)
}

function openNav() {
  if (!state.nav.length) return
  closeWordCard()
  el.navSub.textContent = `${state.doc?.site || ''} · ${state.nav.length} 章`
  el.navList.replaceChildren(
    ...state.nav.map((item) => {
      const li = document.createElement('li')
      li.className = 'nav-item'
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'nav-open'
      btn.dataset.navUrl = item.url
      btn.style.setProperty('--nav-depth', String(Math.min(3, Number(item.depth) || 0)))
      btn.textContent = item.title
      if (sameDocUrl(item.url, state.doc?.url) || sameDocUrl(item.url, state.doc?.finalUrl)) {
        btn.classList.add('is-current')
        btn.setAttribute('aria-current', 'page')
      }
      li.append(btn)
      return li
    }),
  )
  el.navEmpty.hidden = state.nav.length > 0
  if (!el.navDialog.open) el.navDialog.showModal()
  el.navList.querySelector('.is-current')?.scrollIntoView({ block: 'center' })
}

function onNavClick(e) {
  const btn = e.target.closest?.('[data-nav-url]')
  if (!btn) return
  const url = btn.dataset.navUrl
  el.navDialog.close()
  if (sameDocUrl(url, state.doc?.url) || sameDocUrl(url, state.doc?.finalUrl)) return
  el.input.value = url
  startRead(url)
}

/* ---------- subscriptions (RSS / Atom) ---------- */

function bindSubs() {
  el.subsBtn.addEventListener('click', openSubs)
  el.subsBack.addEventListener('click', closeLibraryView)
  el.subsForm.addEventListener('submit', onSubsAdd)
  el.subsRefresh.addEventListener('click', () => refreshSubs(''))
  el.subsList.addEventListener('click', onSubsListClick)
  el.subsTabFeeds.addEventListener('click', () => setSubsTab('feeds'))
  el.subsTabDiscover.addEventListener('click', () => setSubsTab('discover'))
  el.subsEmptyDiscover.addEventListener('click', () => setSubsTab('discover'))
  el.discoverCats.addEventListener('click', onDiscoverCatClick)
  el.discoverList.addEventListener('click', onDiscoverListClick)
}

function subsStatus(text) {
  for (const node of [el.subsStatus, el.discoverStatus]) {
    if (!node) continue
    node.textContent = text || ''
    node.hidden = !text
  }
}

function updateSubsBadge(feeds) {
  const unread = feeds.reduce((n, f) => n + (Number(f.unread) || 0), 0)
  el.subsCount.textContent = unread > 99 ? '99+' : String(unread)
  el.subsCount.hidden = unread === 0
  el.subsBtn.title = unread ? `订阅 · ${unread} 条未读` : '订阅'
}

async function loadSubsBadge() {
  try {
    const res = await fetch('/api/subscriptions', { headers: { accept: 'application/json' } })
    if (!res.ok) return
    const j = await res.json()
    updateSubsBadge(Array.isArray(j.feeds) ? j.feeds : [])
  } catch {}
}

async function openSubs() {
  closeWordCard()
  if (state.book) await closeBookView({ toShelf: false })
  if (!el.doc.hidden) goBack()
  el.hero.hidden = true
  el.shelf.hidden = true
  el.doc.hidden = true
  el.bookView.hidden = true
  el.subsView.hidden = false
  el.footer.hidden = true
  document.title = '订阅 · 拾页'
  window.scrollTo({ top: 0, behavior: 'instant' })
  el.subsTitle?.focus({ preventScroll: true })
  subsStatus('')
  el.subsList.replaceChildren()
  el.subsEmpty.hidden = false
  el.subsEmpty.textContent = '正在读取…'
  el.subsEmptyDiscover.hidden = true
  el.subsCountText.textContent = ''
  el.subsRefresh.disabled = true
  try {
    const res = await fetch('/api/subscriptions', { headers: { accept: 'application/json' } })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const j = await res.json()
    state.subs = Array.isArray(j.feeds) ? j.feeds : []
    updateSubsBadge(state.subs)
  } catch {
    state.subs = []
    el.subsEmpty.textContent = '无法读取订阅'
  }
  if (!el.subsView.hidden) {
    setSubsTab(state.subsTab)
    renderSubs()
  }
}

function setSubsTab(tab) {
  state.subsTab = tab === 'discover' ? 'discover' : 'feeds'
  const discover = state.subsTab === 'discover'
  for (const [btn, on] of [[el.subsTabFeeds, !discover], [el.subsTabDiscover, discover]]) {
    btn.setAttribute('aria-selected', String(on))
    btn.classList.toggle('is-active', on)
  }
  el.subsPanelFeeds.hidden = discover
  el.subsPanelDiscover.hidden = !discover
  if (discover) renderDiscover()
}

function renderSubs() {
  const feeds = state.subs
  el.subsList.replaceChildren(...feeds.map(subsFeed))
  el.subsEmpty.hidden = feeds.length > 0
  el.subsEmptyDiscover.hidden = feeds.length > 0
  if (!feeds.length) el.subsEmpty.textContent = '还没有订阅。输入一个 RSS 链接，或到「发现」里挑一个推荐源。'
  const unread = feeds.reduce((n, f) => n + (Number(f.unread) || 0), 0)
  el.subsCountText.textContent = feeds.length ? `${feeds.length} 个订阅 · ${unread} 条未读` : ''
  el.subsTabCount.textContent = feeds.length ? String(feeds.length) : ''
  el.subsRefresh.disabled = feeds.length === 0 || el.subsView.classList.contains('is-busy')
  renderDiscover()
}

function feedUrlKey(url) {
  return String(url || '')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '')
}

function isSubscribedUrl(url) {
  const key = feedUrlKey(url)
  return state.subs.some((f) => feedUrlKey(f.url) === key || feedUrlKey(f.site) === key)
}

function discoverFeedByUrl(url) {
  return DISCOVER_FEEDS.find((f) => f.url === url)
}

function onDiscoverCatClick(e) {
  const btn = e.target.closest?.('[data-discover-cat]')
  if (!btn) return
  state.discoverCat = btn.dataset.discoverCat || 'all'
  renderDiscover()
}

function onDiscoverListClick(e) {
  const btn = e.target.closest?.('[data-discover-add]')
  if (!btn || btn.disabled) return
  const feed = discoverFeedByUrl(btn.dataset.discoverAdd)
  if (!feed) return
  addSubUrl(feed.url, feed.title)
}

function renderDiscover() {
  if (!el.discoverCats || !el.discoverList) return
  const active = state.discoverCat || 'all'
  const busy = el.subsView.classList.contains('is-busy')
  const chips = [{ id: 'all', title: '全部' }, ...DISCOVER_CATEGORIES]
  el.discoverCats.replaceChildren(
    ...chips.map((c) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'discover-cat'
      btn.dataset.discoverCat = c.id
      btn.setAttribute('aria-pressed', String(active === c.id))
      btn.textContent = c.title
      return btn
    }),
  )
  const cats = DISCOVER_CATEGORIES.filter((c) => active === 'all' || c.id === active)
  el.discoverList.replaceChildren(
    ...cats.map((cat) => {
      const section = document.createElement('section')
      section.className = 'discover-section'
      const head = document.createElement('div')
      head.className = 'discover-head'
      const h = document.createElement('h2')
      h.textContent = cat.title
      const count = document.createElement('span')
      const doneCount = cat.feeds.filter((f) => isSubscribedUrl(f.url)).length
      count.textContent = doneCount ? `${cat.feeds.length} 个源 · 已订阅 ${doneCount}` : `${cat.feeds.length} 个源`
      head.append(h, count)
      const ul = document.createElement('ul')
      ul.className = 'discover-grid'
      for (const feed of cat.feeds) {
        const li = document.createElement('li')
        li.className = 'discover-card'
        const mark = document.createElement('span')
        mark.className = 'discover-mark'
        mark.setAttribute('aria-hidden', 'true')
        mark.textContent = (feed.title || '?').trim().charAt(0).toUpperCase()
        const info = document.createElement('div')
        info.className = 'discover-info'
        const title = document.createElement('strong')
        title.textContent = feed.title
        const note = document.createElement('span')
        note.className = 'discover-note'
        note.textContent = feed.note
        const host = document.createElement('span')
        host.className = 'discover-host'
        host.textContent = hostOf(feed.url)
        info.append(title, note, host)
        const add = document.createElement('button')
        add.type = 'button'
        add.className = 'discover-add'
        add.dataset.discoverAdd = feed.url
        const subscribed = isSubscribedUrl(feed.url)
        add.classList.toggle('is-subscribed', subscribed)
        add.disabled = busy || subscribed
        add.textContent = subscribed ? '已订阅' : '订阅'
        add.setAttribute('aria-label', subscribed ? `已订阅：${feed.title}` : `订阅：${feed.title}`)
        li.append(mark, info, add)
        ul.append(li)
      }
      section.append(head, ul)
      return section
    }),
  )
}

function subsFeed(feed) {
  const li = document.createElement('li')
  li.className = 'subs-feed'
  li.dataset.feed = feed.id

  const items = Array.isArray(feed.items) ? feed.items : []
  const expanded = state.subsExpanded.has(feed.id)
  li.classList.toggle('is-open', expanded)

  const head = document.createElement('div')
  head.className = 'subs-feed-head'
  const info = document.createElement('div')
  info.className = 'subs-feed-info'
  const title = document.createElement('strong')
  title.className = 'subs-feed-title'
  title.textContent = feed.title || hostOf(feed.url)
  const meta = document.createElement('span')
  meta.className = 'subs-feed-meta'
  const metaBase = [hostOf(feed.url), feed.unread ? `${feed.unread} 条未读` : '已读完', feed.fetchedAt ? formatHistoryTime(feed.fetchedAt) + ' 更新' : '']
    .filter(Boolean)
    .join(' · ')
  meta.dataset.base = metaBase
  meta.dataset.itemCount = String(items.length)
  meta.textContent = [metaBase, items.length ? (expanded ? '点击收起' : `点击展开 ${items.length} 篇`) : '']
    .filter(Boolean)
    .join(' · ')
  info.append(title, meta)
  if (items.length) {
    // Feeds start collapsed; tapping the title row expands the article list.
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'subs-feed-toggle'
    toggle.dataset.subsToggle = feed.id
    toggle.setAttribute('aria-expanded', String(expanded))
    toggle.setAttribute('aria-controls', `subs-items-${feed.id}`)
    const chevron = document.createElement('span')
    chevron.className = 'subs-feed-chevron'
    chevron.setAttribute('aria-hidden', 'true')
    chevron.innerHTML = CHEVRON_SVG
    toggle.append(info, chevron)
    head.append(toggle)
  } else {
    head.append(info)
  }
  const refresh = document.createElement('button')
  refresh.type = 'button'
  refresh.className = 'wp-icon'
  refresh.dataset.subsRefresh = feed.id
  refresh.title = '刷新'
  refresh.setAttribute('aria-label', `刷新订阅：${feed.title || feed.url}`)
  refresh.innerHTML = REFRESH_SVG
  const remove = document.createElement('button')
  remove.type = 'button'
  remove.className = 'wp-icon subs-remove'
  remove.dataset.subsRemove = feed.id
  remove.title = '删除订阅'
  remove.setAttribute('aria-label', `删除订阅：${feed.title || feed.url}`)
  remove.innerHTML = TRASH_SVG
  head.append(refresh, remove)
  li.append(head)

  if (feed.error) {
    const err = document.createElement('p')
    err.className = 'subs-feed-error'
    err.textContent = `刷新失败：${feed.error}`
    li.append(err)
  }

  if (!items.length) {
    const none = document.createElement('p')
    none.className = 'subs-feed-none'
    none.textContent = '这个订阅源里还没有文章'
    li.append(none)
    return li
  }
  const list = document.createElement('ul')
  list.className = 'subs-items'
  list.id = `subs-items-${feed.id}`
  list.hidden = !expanded
  for (const it of items) {
    const row = document.createElement('li')
    row.className = 'subs-item' + (it.read ? ' is-read' : '')
    const open = document.createElement('button')
    open.type = 'button'
    open.className = 'subs-open'
    open.dataset.subsOpen = feed.id
    open.dataset.itemId = it.id
    open.dataset.itemUrl = it.url
    const t = document.createElement('span')
    t.className = 'subs-item-title'
    t.textContent = it.title || it.url
    const m = document.createElement('span')
    m.className = 'subs-item-meta'
    m.textContent = [it.author, formatHistoryTime(Date.parse(it.publishedAt) || 0), it.read ? '已读' : ''].filter(Boolean).join(' · ')
    open.append(t, m)
    row.append(open)
    list.append(row)
  }
  li.append(list)
  return li
}

async function addSubUrl(url, label = '') {
  if (el.subsView.classList.contains('is-busy')) return
  el.subsView.classList.add('is-busy')
  el.subsAdd.disabled = true
  el.subsAdd.textContent = '查找中…'
  renderDiscover()
  subsStatus(label ? `正在添加「${label}」…` : '正在查找订阅源…')
  try {
    const res = await fetch('/api/subscriptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `请求失败（HTTP ${res.status}）`)
    const feed = j.feed
    state.subs = [feed, ...state.subs.filter((f) => f.id !== feed.id)]
    if (el.subsUrl.value.trim() === url) el.subsUrl.value = ''
    subsStatus(`${feed.existed ? '已更新' : '已订阅'}「${feed.title}」· ${feed.items?.length || 0} 篇`)
    updateSubsBadge(state.subs)
  } catch (err) {
    subsStatus(err.message || '订阅失败')
  } finally {
    el.subsView.classList.remove('is-busy')
    el.subsAdd.disabled = false
    el.subsAdd.textContent = '订阅'
    if (!el.subsView.hidden) renderSubs()
  }
}

async function onSubsAdd(e) {
  e.preventDefault()
  const url = el.subsUrl.value.trim()
  if (!url) {
    subsStatus('请输入 RSS 链接或网站地址')
    el.subsUrl.focus()
    return
  }
  await addSubUrl(url)
}

async function refreshSubs(id) {
  if (el.subsView.classList.contains('is-busy')) return
  el.subsView.classList.add('is-busy')
  renderDiscover()
  subsStatus('正在刷新…')
  try {
    const res = await fetch('/api/subscriptions/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(id ? { id } : {}),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `请求失败（HTTP ${res.status}）`)
    state.subs = Array.isArray(j.feeds) ? j.feeds : []
    updateSubsBadge(state.subs)
    const failed = state.subs.filter((f) => f.error).length
    subsStatus(failed ? `${failed} 个订阅刷新失败` : '已是最新')
  } catch (err) {
    subsStatus(err.message || '刷新失败')
  } finally {
    el.subsView.classList.remove('is-busy')
    if (!el.subsView.hidden) renderSubs()
  }
}

function toggleSubs(id) {
  if (state.subsExpanded.has(id)) state.subsExpanded.delete(id)
  else state.subsExpanded.add(id)
  const expanded = state.subsExpanded.has(id)
  const li = Array.from(el.subsList.children).find((x) => x.dataset.feed === id)
  if (!li) return
  li.classList.toggle('is-open', expanded)
  const btn = li.querySelector('[data-subs-toggle]')
  const list = li.querySelector('.subs-items')
  if (btn) btn.setAttribute('aria-expanded', String(expanded))
  if (list) list.hidden = !expanded
  const meta = li.querySelector('.subs-feed-meta')
  if (meta) {
    const count = Number(meta.dataset.itemCount) || 0
    const parts = (meta.dataset.base || '').split(' · ').filter(Boolean)
    if (count) parts.push(expanded ? '点击收起' : `点击展开 ${count} 篇`)
    meta.textContent = parts.join(' · ')
  }
}

async function removeSubs(id) {
  const feed = state.subs.find((f) => f.id === id)
  try {
    const res = await fetch('/api/subscriptions?id=' + encodeURIComponent(id), { method: 'DELETE' })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || '删除失败')
    state.subs = state.subs.filter((f) => f.id !== id)
    state.subsExpanded.delete(id)
    updateSubsBadge(state.subs)
    if (!el.subsView.hidden) renderSubs()
    toast(`已删除订阅「${feed?.title || ''}」`)
  } catch (err) {
    subsStatus(err.message || '删除失败')
  }
}

async function onSubsListClick(e) {
  const toggle = e.target.closest?.('[data-subs-toggle]')
  if (toggle) return toggleSubs(toggle.dataset.subsToggle)
  const remove = e.target.closest?.('[data-subs-remove]')
  if (remove) return removeSubs(remove.dataset.subsRemove)
  const refresh = e.target.closest?.('[data-subs-refresh]')
  if (refresh) return refreshSubs(refresh.dataset.subsRefresh)
  const open = e.target.closest?.('[data-subs-open]')
  if (!open) return
  const feedId = open.dataset.subsOpen
  const url = open.dataset.itemUrl
  closeLibraryView()
  el.input.value = url
  // mark the item read (the badge follows); the article itself opens through the normal read flow
  try {
    const res = await fetch('/api/subscriptions/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: feedId, itemId: open.dataset.itemId }),
    })
    const j = await res.json().catch(() => ({}))
    if (res.ok && j.feed) {
      state.subs = state.subs.map((f) => (f.id === feedId ? j.feed : f))
      updateSubsBadge(state.subs)
    }
  } catch {}
  startRead(url)
}

/* ---------- vocabulary book ---------- */

function bindVocab() {
  el.vocabBtn.addEventListener('click', openVocab)
  el.vocabClose.addEventListener('click', () => el.vocabDialog.close())
  el.vocabList.addEventListener('click', onVocabListClick)
  el.favoritesList.addEventListener('click', onVocabListClick)
  el.vocabDialog.addEventListener('close', stopExampleAudio)
  el.vocabSearch.addEventListener('input', () => {
    state.vocabQuery = el.vocabSearch.value
    renderVocab()
  })
  el.vocabSort.addEventListener('change', () => {
    state.vocabSort = el.vocabSort.value === 'alpha' ? 'alpha' : 'recent'
    renderVocab()
  })
  bindVocabTabs()
  bindLightDismiss(el.vocabDialog)
}

async function loadVocab() {
  try {
    const res = await fetch('/api/vocab', { headers: { accept: 'application/json' } })
    if (!res.ok) return
    const j = await res.json()
    state.vocab = Array.isArray(j.words) ? j.words : []
    renderVocab()
  } catch {}
}

function openVocab() {
  loadVocab()
  loadFavorites()
  renderVocab()
  if (!el.vocabDialog.open) el.vocabDialog.showModal()
}

function bindVocabTabs() {
  const tabs = { words: el.tabWords, favorites: el.tabFavorites }
  const panels = { words: el.vocabPanelWords, favorites: el.vocabPanelFavorites }
  const select = (name, focus = false) => {
    for (const [key, tab] of Object.entries(tabs)) {
      const on = key === name
      tab.setAttribute('aria-selected', String(on))
      tab.tabIndex = on ? 0 : -1
      panels[key].hidden = !on
      if (on && focus) tab.focus()
    }
  }
  el.tabWords.addEventListener('click', () => select('words'))
  el.tabFavorites.addEventListener('click', () => select('favorites'))
  el.vocabDialog.addEventListener('keydown', (e) => {
    const tab = e.target.closest?.('.vocab-tab')
    if (!tab) return
    const cur = tab === el.tabFavorites ? 'favorites' : 'words'
    let next = ''
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') next = cur === 'words' ? 'favorites' : 'words'
    else if (e.key === 'Home') next = 'words'
    else if (e.key === 'End') next = 'favorites'
    if (!next) return
    e.preventDefault()
    select(next, true)
  })
}

function vocabMatches(entry, query) {
  const hay = [
    entry.word,
    entry.meaning,
    entry.phonetic,
    entry.context?.sentence,
    ...(entry.examples || []).flatMap((ex) => [ex.en, ex.zh]),
  ]
  return hay.some((t) => t && String(t).toLowerCase().includes(query))
}

function renderVocab() {
  const words = state.vocab
  const favs = state.favorites
  el.vocabTotal.textContent = String(words.length)
  el.favoritesTotal.textContent = String(favs.length)
  const total = words.length + favs.length
  el.vocabCount.hidden = total === 0
  el.vocabCount.textContent = total > 99 ? '99+' : String(total)
  const query = state.vocabQuery.trim().toLowerCase()
  const shown = words
    .filter((v) => !query || vocabMatches(v, query))
    .slice()
    .sort(
      state.vocabSort === 'alpha'
        ? (a, b) => a.word.localeCompare(b.word, 'en', { sensitivity: 'base' })
        : (a, b) => (Number(b.addedAt || b.updatedAt) || 0) - (Number(a.addedAt || a.updatedAt) || 0),
    )
  el.vocabEmpty.hidden = shown.length > 0
  el.vocabEmpty.textContent = words.length ? '没有匹配的生词。换个关键词试试。' : '还没有生词。去译文或书里点一个不认识的单词吧。'
  el.vocabList.replaceChildren(...shown.map(vocabItem))
  el.favoritesEmpty.hidden = favs.length > 0
  el.favoritesList.replaceChildren(...favs.map((f) => exampleItem(f, f.word, true)))
  syncFavButtons()
  syncExPlayButtons()
}

function vocabItem(entry) {
  const li = document.createElement('li')
  li.className = 'vocab-item'

  const head = document.createElement('div')
  head.className = 'vi-head'

  const word = document.createElement('strong')
  word.className = 'vi-word'
  word.lang = 'en'
  word.textContent = entry.word

  const ph = document.createElement('span')
  ph.className = 'vi-phonetic'
  ph.lang = 'en'
  ph.textContent = entry.phonetic || ''

  const speak = document.createElement('button')
  speak.type = 'button'
  speak.className = 'wp-icon'
  speak.dataset.viSpeak = entry.word
  speak.setAttribute('aria-label', `朗读 ${entry.word}`)
  speak.title = '朗读'
  speak.innerHTML = SPEAKER_SVG

  const remove = document.createElement('button')
  remove.type = 'button'
  remove.className = 'wp-icon'
  remove.dataset.viRemove = entry.word
  remove.setAttribute('aria-label', `把 ${entry.word} 移出生词本`)
  remove.title = '移出生词本'
  remove.innerHTML = TRASH_SVG

  head.append(word, ph, speak, remove)
  li.append(head)

  if (entry.meaning) {
    const meaning = document.createElement('p')
    meaning.className = 'vi-meaning'
    meaning.textContent = entry.meaning
    li.append(meaning)
  }

  if (entry.context?.sentence) {
    const ctx = document.createElement('p')
    ctx.className = 'vi-context'
    ctx.lang = 'en'
    ctx.textContent = entry.context.sentence
    li.append(ctx)
  }

  if (entry.examples?.length) {
    const ol = document.createElement('ol')
    ol.className = 'vi-examples'
    for (const ex of entry.examples) ol.append(exampleItem(ex, entry.word))
    li.append(ol)
  }

  const actions = document.createElement('div')
  actions.className = 'vi-actions'
  const exBtn = document.createElement('button')
  exBtn.type = 'button'
  exBtn.className = 'wp-btn'
  exBtn.dataset.viExamples = entry.word
  exBtn.textContent = entry.examples?.length ? '换一批例句' : '生成例句'
  // Without a chat model, 换一批 still works while the offline dictionary has sentences left.
  if (state.cfg?.features?.examples === false && !entry.examples?.length) {
    exBtn.disabled = true
    exBtn.title = '没有可用的例句模型：请安装 Ollama 对话模型，或在「模型设置」里配置 OpenAI 兼容接口'
  }
  actions.append(exBtn)
  li.append(actions)

  return li
}

async function onVocabListClick(e) {
  if (onExampleClick(e)) return

  const speakBtn = e.target.closest('[data-vi-speak]')
  if (speakBtn) {
    speakWord(speakBtn.dataset.viSpeak)
    return
  }

  const rmBtn = e.target.closest('[data-vi-remove]')
  if (rmBtn) {
    const word = rmBtn.dataset.viRemove
    rmBtn.disabled = true
    try {
      const res = await fetch('/api/vocab?word=' + encodeURIComponent(word), { method: 'DELETE' })
      if (!res.ok) throw new Error('移出失败')
      state.vocab = state.vocab.filter((v) => v.word.toLowerCase() !== word.toLowerCase())
      renderVocab()
      if (state.word && state.word.key === word.toLowerCase()) {
        state.word.saved = false
        renderWordCard()
      }
      toast(`已把 ${word} 移出生词本`)
      announce(`${word} 已移出生词本`)
    } catch (err) {
      toast(err.message || '移出失败')
      rmBtn.disabled = false
    }
    return
  }

  const exBtn = e.target.closest('[data-vi-examples]')
  if (exBtn) {
    const word = exBtn.dataset.viExamples
    const entry = state.vocab.find((v) => v.word === word)
    if (!entry) return
    exBtn.disabled = true
    exBtn.textContent = '生成中…'
    // Every dictionary sentence already shown for this entry is skipped (kept in memory only).
    const shown = [...new Set([...(entry._shown || []), ...(entry.examples || []).map((ex) => ex.en)])]
    try {
      const res = await fetch('/api/examples', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          word: entry.word,
          context: entry.context?.sentence || '',
          refresh: Boolean(entry.examples?.length),
          exclude: shown,
        }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '例句生成失败')
      entry.meaning = j.meaning || entry.meaning
      entry.phonetic = j.phonetic || entry.phonetic
      entry.examples = Array.isArray(j.examples) ? j.examples : entry.examples
      if (j.source === 'dict') entry._shown = [...new Set([...shown, ...(j.examples || []).map((ex) => ex.en)])]
      renderVocab()
      if (state.word && state.word.key === entry.word.toLowerCase()) {
        state.word.meaning = entry.meaning
        state.word.phonetic = entry.phonetic
        state.word.examples = entry.examples || []
        state.word.exSource = j.source === 'dict' ? 'dict' : 'llm'
        state.word.exRemaining = j.source === 'dict' ? Number(j.exRemaining) || 0 : 0
        if (j.source === 'dict') state.word.exShown = [...new Set([...(state.word.exShown || []), ...(j.examples || []).map((ex) => ex.en)])]
        state.word.error = ''
        renderWordCard()
      }
    } catch (err) {
      toast(err.message || '例句生成失败')
      exBtn.disabled = false
      exBtn.textContent = entry.examples?.length ? '换一批例句' : '生成例句'
    }
    return
  }
}

/* ---------- root & affix vocabulary classification ---------- */

function morphemeForm(m) {
  const s = String(m?.morpheme || '')
  return m?.role === 'prefix' ? s + '-' : m?.role === 'suffix' ? '-' + s : s
}

function clEl(tag, className, text) {
  const n = document.createElement(tag)
  if (className) n.className = className
  if (text !== undefined) n.textContent = text
  return n
}

function clBtn(className, text, opts = {}) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = className
  if (text) b.textContent = text
  if (opts.pressed !== undefined) b.setAttribute('aria-pressed', String(Boolean(opts.pressed)))
  if (opts.label) b.setAttribute('aria-label', opts.label)
  if (opts.title) b.title = opts.title
  if (opts.disabled) b.disabled = true
  if (opts.data) for (const [k, v] of Object.entries(opts.data)) b.dataset[k] = String(v)
  return b
}

function classifyTabEls() {
  return {
    article: [el.clTabArticle, el.clPanelArticle],
    library: [el.clTabLibrary, el.clPanelLibrary],
    flash: [el.clTabFlash, el.clPanelFlash],
    quiz: [el.clTabQuiz, el.clPanelQuiz],
  }
}

function loadClassifyProgress() {
  const c = state.classify
  try {
    const arr = JSON.parse(localStorage.getItem(CL_MASTERED_KEY) || '[]')
    if (Array.isArray(arr)) c.mastered = new Set(arr.filter((x) => typeof x === 'string' && x.includes(':')))
  } catch {}
  try {
    const q = JSON.parse(localStorage.getItem(CL_QUIZ_KEY) || '{}')
    const answered = Math.max(0, Math.floor(Number(q.answered) || 0))
    const correct = Math.min(answered, Math.max(0, Math.floor(Number(q.correct) || 0)))
    c.quiz.stats = { answered, correct }
  } catch {}
}

function saveMastered() {
  try {
    localStorage.setItem(CL_MASTERED_KEY, JSON.stringify([...state.classify.mastered]))
  } catch {}
}

function saveQuizStats() {
  try {
    localStorage.setItem(CL_QUIZ_KEY, JSON.stringify(state.classify.quiz.stats))
  } catch {}
}

function bindClassify() {
  loadClassifyProgress()
  el.classifyBtn.addEventListener('click', openClassify)
  el.classifyClose.addEventListener('click', () => el.classifyDialog.close())
  el.classifyDialog.addEventListener('close', onClassifyClosed)
  el.classifyDialog.addEventListener('click', onClassifyClick)
  el.classifyDialog.addEventListener('toggle', onClassifyToggle, true)
  el.clSearch.addEventListener('input', () => {
    state.classify.libQuery = el.clSearch.value
    renderLibraryList()
  })
  bindClassifyTabs()
  bindLightDismiss(el.classifyDialog)
}

function bindClassifyTabs() {
  const map = classifyTabEls()
  for (const key of CLASSIFY_TABS) map[key][0].addEventListener('click', () => selectClassifyTab(key))
  el.classifyDialog.addEventListener('keydown', (e) => {
    const tab = e.target.closest?.('.classify-tabs [role="tab"]')
    if (!tab) return
    const cur = CLASSIFY_TABS.find((k) => map[k][0] === tab)
    if (!cur) return
    const i = CLASSIFY_TABS.indexOf(cur)
    let next = ''
    if (e.key === 'ArrowRight') next = CLASSIFY_TABS[(i + 1) % CLASSIFY_TABS.length]
    else if (e.key === 'ArrowLeft') next = CLASSIFY_TABS[(i - 1 + CLASSIFY_TABS.length) % CLASSIFY_TABS.length]
    else if (e.key === 'Home') next = CLASSIFY_TABS[0]
    else if (e.key === 'End') next = CLASSIFY_TABS[CLASSIFY_TABS.length - 1]
    if (!next) return
    e.preventDefault()
    selectClassifyTab(next, { focus: true, scroll: true })
  })
}

function selectClassifyTab(name, { focus = false, scroll = false } = {}) {
  if (!CLASSIFY_TABS.includes(name)) name = 'article'
  state.classify.tab = name
  const map = classifyTabEls()
  for (const key of CLASSIFY_TABS) {
    const [tab, panel] = map[key]
    const on = key === name
    tab.setAttribute('aria-selected', String(on))
    tab.tabIndex = on ? 0 : -1
    panel.hidden = !on
  }
  const [tab] = map[name]
  if (focus) tab.focus()
  if (scroll) {
    try {
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' })
    } catch {}
  }
  onClassifyTabShown(name)
}

function onClassifyTabShown(name) {
  if (!el.classifyDialog.open) return
  const c = state.classify
  if (name === 'article') {
    if (!c.data && !c.loading && !c.error) loadClassify()
    renderArticlePanel()
    return
  }
  if (!c.library && !c.libPromise) ensureLibrary()
  if (name === 'library') renderLibraryPanel()
  else if (name === 'flash') renderFlashPanel()
  else renderQuizPanel()
}

function syncClassifySourceUI() {
  const book = Boolean(state.book)
  const first = el.clTabArticle?.firstChild
  if (first && first.nodeType === Node.TEXT_NODE) first.textContent = book ? '本章分类 ' : '本文分类 '
  el.clTabArticle?.setAttribute('aria-label', book ? '本章分类' : '本文分类')
  const sub = document.getElementById('classify-sub')
  if (sub) {
    sub.textContent = book
      ? '按词根词缀拆解本章的单词，再用词库、闪卡和小测巩固。'
      : '按词根词缀拆解译文里的单词，再用词库、闪卡和小测巩固。'
  }
}

function openClassify() {
  closeWordCard()
  if (state.book && !state.bookChapter.lines.length) {
    const lines = bookChapterLines(currentBookDoc())
    if (lines.length) state.bookChapter.lines = lines
  }
  syncClassifySourceUI()
  if (!el.classifyDialog.open) el.classifyDialog.showModal()
  selectClassifyTab(state.classify.tab)
}

function onClassifyClosed() {
  stopExampleAudio()
}

function onClassifyToggle(e) {
  const d = e.target
  if (!d?.matches?.('details.cl-group')) return
  const key = d.dataset.group
  if (!key) return
  if (d.open) state.classify.openGroups.add(key)
  else state.classify.openGroups.delete(key)
}

function resetClassify() {
  const c = state.classify
  c.token++
  c.data = null
  c.loading = false
  c.error = ''
  c.kind = ''
  c.roleFilter = 'all'
  c.openGroups = new Set()
  resetFlashDeck()
  c.quiz.current = null
  c.quiz.selected = -1
  c.quiz.answered = false
  el.classifyBtn.disabled = true
  el.classifyBtn.title = '翻译完成后可按词根词缀分类学习'
  el.classifyBadge.hidden = true
  el.classifyBadge.textContent = '0'
  if (el.bookClassifyBtn) el.bookClassifyBtn.disabled = true
  if (el.bookChatBtn) el.bookChatBtn.disabled = true
  if (el.bookClassifyBadge) {
    el.bookClassifyBadge.hidden = true
    el.bookClassifyBadge.textContent = '0'
  }
  el.clArticleTotal.textContent = '0'
  el.clArticleBody.replaceChildren()
  state.lineEls.forEach((x) => x.classList.remove('is-located'))
}

function refreshClassify() {
  const ready = Boolean(state.doc) && state.en.some((x) => x)
  el.classifyBtn.disabled = !ready
  el.classifyBtn.title = ready ? '按词根词缀分类学习这篇译文' : '翻译完成后可按词根词缀分类学习'
  if (ready) loadClassify()
}

async function loadClassify() {
  const src = currentClassifySource()
  if (!src) return null
  const c = state.classify
  const token = ++c.token
  c.kind = src.kind
  syncClassifySourceUI()
  const payload = { title: src.title, lines: src.lines }
  c.loading = true
  c.error = ''
  if (el.classifyDialog.open && c.tab === 'article') renderArticlePanel()
  try {
    const res = await fetch('/api/roots/classify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.error || `分类失败（HTTP ${res.status}）`)
    if (token !== c.token) return null
    c.data = j
    c.loading = false
    c.error = ''
    c.openGroups = new Set((j.groups || []).slice(0, 2).map((g) => g.key))
    updateClassifyBadge()
    if (el.classifyDialog.open && c.tab === 'article') renderArticlePanel()
    return j
  } catch (e) {
    if (token !== c.token) return null
    c.loading = false
    c.error = e.message || '分类失败'
    if (el.classifyDialog.open && c.tab === 'article') renderArticlePanel()
    return null
  }
}

function updateClassifyBadge() {
  const n = state.classify.data?.stats?.matched || 0
  const text = n > 99 ? '99+' : String(n)
  el.classifyBadge.hidden = n === 0
  el.classifyBadge.textContent = text
  if (el.bookClassifyBadge) {
    el.bookClassifyBadge.hidden = n === 0
    el.bookClassifyBadge.textContent = text
  }
  el.clArticleTotal.textContent = String(n)
}

function ensureLibrary(force = false) {
  const c = state.classify
  if (c.library && !force) return Promise.resolve(c.library)
  if (c.libPromise && !force) return c.libPromise
  const token = ++c.libToken
  c.libLoading = true
  c.libError = ''
  if (force) c.library = null
  renderClassifyPanel()
  c.libPromise = (async () => {
    try {
      const res = await fetch('/api/roots/library', { headers: { accept: 'application/json' } })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || `加载失败（HTTP ${res.status}）`)
      if (token !== c.libToken) return null
      c.library = j
      c.libError = ''
      resetFlashDeck()
      el.clLibraryTotal.textContent = String(j.morphemes?.length || 0)
      return j
    } catch (e) {
      if (token !== c.libToken) return null
      c.libError = e.message || '加载词根词缀库失败'
      return null
    } finally {
      if (token === c.libToken) {
        c.libLoading = false
        c.libPromise = null
        if (el.classifyDialog.open) renderClassifyPanel()
      }
    }
  })()
  return c.libPromise
}

function renderClassifyPanel() {
  if (!el.classifyDialog.open) return
  const tab = state.classify.tab
  if (tab === 'article') renderArticlePanel()
  else if (tab === 'library') renderLibraryPanel()
  else if (tab === 'flash') renderFlashPanel()
  else renderQuizPanel()
}

function clLoading(text) {
  const p = clEl('p', 'cl-state', text)
  p.setAttribute('role', 'status')
  return p
}

function clError(message, retryLabel) {
  const box = clEl('div', 'cl-empty')
  box.append(clEl('p', 'cl-empty-title', message))
  box.append(clBtn('wp-btn', retryLabel, { data: { clRetry: '' } }))
  return box
}

function renderArticlePanel() {
  const c = state.classify
  const body = el.clArticleBody
  const loadingText = c.kind === 'book' ? '正在按词根词缀拆解本章…' : '正在按词根词缀拆解译文…'
  if (c.loading) {
    body.replaceChildren(clLoading(loadingText))
    return
  }
  if (c.error) {
    body.replaceChildren(clError(c.error, '重新分类'))
    return
  }
  const data = c.data
  if (!data) {
    body.replaceChildren(clLoading(loadingText))
    return
  }
  const frag = document.createDocumentFragment()
  const stats = data.stats
  const statGrid = clEl('dl', 'cl-stats')
  for (const [num, label] of [[stats.matched, '命中单词'], [stats.groups, '词根词缀'], [stats.occurrences, '出现次数']]) {
    const item = clEl('div', 'cl-stat')
    item.append(clEl('dt', '', label), clEl('dd', '', String(num)))
    statGrid.append(item)
  }
  frag.append(statGrid)
  const totalGroups = data.groups.length
  const masteredGroups = data.groups.filter((g) => c.mastered.has(g.key)).length
  const scope = c.kind === 'book' ? '本章' : '全文'
  frag.append(
    clEl(
      'p',
      'cl-meta',
      `${scope} ${stats.tokens} 词（${stats.unique} 个不同单词）· 已掌握 ${masteredGroups} / ${totalGroups} 组 · 词库 ${data.source.entries} 词 / ${data.source.libraryMorphemes} 个词根词缀（cigen · MIT）`,
    ),
  )
  if (!totalGroups) {
    const empty = clEl('div', 'cl-empty')
    empty.append(clEl('p', 'cl-empty-title', c.kind === 'book' ? '这一章里暂时没有命中词库的单词' : '这篇译文里暂时没有命中词库的单词'))
    empty.append(clEl('p', '', '词库收录的是由常见词根词缀构成的单词；可以去词根词缀库浏览，或直接做闪卡与小测。'))
    empty.append(clBtn('wp-btn wp-btn-primary', '去词根词缀库看看', { data: { clGotoTab: 'library' } }))
    frag.append(empty)
    body.replaceChildren(frag)
    return
  }
  const filters = clEl('div', 'cl-filters')
  filters.setAttribute('role', 'group')
  filters.setAttribute('aria-label', '按角色筛选本文词汇')
  for (const [role, label] of [['all', '全部'], ['prefix', '前缀'], ['root', '词根'], ['suffix', '后缀']]) {
    filters.append(clBtn('cl-filter', label, { pressed: c.roleFilter === role, data: { clRole: role } }))
  }
  frag.append(filters)
  const wrap = clEl('div', '')
  wrap.id = 'cl-groups-wrap'
  frag.append(wrap)
  body.replaceChildren(frag)
  renderArticleGroups()
}

function renderArticleGroups() {
  const wrap = document.getElementById('cl-groups-wrap')
  const c = state.classify
  const data = c.data
  if (!wrap || !data) return
  const groups = data.groups.filter((g) => c.roleFilter === 'all' || g.role === c.roleFilter)
  if (!groups.length) {
    wrap.replaceChildren(clEl('p', 'cl-empty-note', '这个角色下没有命中词，换一个筛选看看。'))
    return
  }
  const list = clEl('div', 'cl-groups')
  for (const g of groups) list.append(groupCard(g, data))
  wrap.replaceChildren(list)
}

function groupCard(g, data) {
  const c = state.classify
  const mastered = c.mastered.has(g.key)
  const details = document.createElement('details')
  details.className = 'cl-group' + (mastered ? ' is-mastered' : '')
  details.dataset.group = g.key
  details.open = c.openGroups.has(g.key)

  const summary = document.createElement('summary')
  summary.className = 'cl-group-summary'
  const head = clEl('span', 'cl-group-head')
  const form = clEl('strong', 'cl-form', morphemeForm(g))
  form.lang = 'en'
  head.append(form)
  head.append(clEl('span', `cl-role cl-role-${g.role}`, ROLE_LABEL[g.role] || '词素'))
  head.append(clEl('span', 'cl-gloss', g.gloss || '结合例词记忆'))
  if (mastered) head.append(clEl('span', 'cl-done-tag', '已掌握'))
  summary.append(head)
  summary.append(clEl('span', 'cl-group-count', `${g.count} 词 · 库中 ${g.libraryCount} 词`))
  details.append(summary)

  const inner = clEl('div', 'cl-group-body')
  const bar = clEl('div', 'cl-group-bar')
  const masterText = mastered ? '已掌握 · 点击取消' : '标记这组已掌握'
  bar.append(
    clBtn('wp-btn cl-master-btn' + (mastered ? ' is-saved' : ''), masterText, {
      pressed: mastered,
      label: `${masterText}：${morphemeForm(g)}`,
      data: { clMaster: g.key },
    }),
  )
  inner.append(bar)
  const ul = clEl('ul', 'cl-words')
  for (const word of g.words) {
    const w = data.words[word]
    if (w) ul.append(classifyWordItem(w))
  }
  inner.append(ul)
  details.append(inner)
  return details
}

function classifyWordItem(w) {
  const li = clEl('li', 'cl-word')
  const head = clEl('div', 'cl-word-head')
  const word = clEl('strong', 'cl-word-text', w.word)
  word.lang = 'en'
  head.append(word)
  const speak = clBtn('cl-icon-btn', '', { label: `朗读 ${w.word}`, title: '朗读', data: { clSpeak: w.word } })
  speak.innerHTML = SPEAKER_SVG
  head.append(speak)
  head.append(clEl('span', 'cl-word-meaning', w.meaning))
  li.append(head)

  const comps = clEl('p', 'cl-comps')
  w.components.forEach((comp, i) => {
    if (i) comps.append(clEl('span', 'cl-plus', '+'))
    const chip = clEl('span', `cl-comp cl-comp-${comp.role}`)
    const f = clEl('strong', '', morphemeForm(comp))
    f.lang = 'en'
    chip.append(f, clEl('span', 'cl-comp-gloss', comp.gloss || '结合例词记忆'))
    comps.append(chip)
  })
  li.append(comps)

  const metaParts = []
  if (w.forms.length) metaParts.push(`文中形式：${w.forms.join('、')}`)
  if (w.count > 1) metaParts.push(`共出现 ${w.count} 次`)
  if (w.titleHit) metaParts.push('出现在标题')
  if (metaParts.length) li.append(clEl('p', 'cl-forms', metaParts.join(' · ')))
  if (w.note) li.append(clEl('p', 'cl-note', `助记：${w.note}`))

  const actions = clEl('div', 'cl-word-actions')
  const saved = state.vocab.some((v) => v.word.toLowerCase() === w.word)
  const addText = saved ? '已在生词本 · 移出' : '加入生词本'
  actions.append(clBtn('wp-btn' + (saved ? ' is-saved' : ''), addText, { label: `${addText}：${w.word}`, data: { clAdd: w.word } }))
  if (w.lines.length) {
    const first = w.lines[0] + 1
    const more = w.lines.length > 1 ? ` 等 ${w.lines.length} 行` : ''
    const all = w.lines.map((i) => i + 1)
    const book = Boolean(state.book)
    actions.append(
      clBtn('wp-btn', book ? '定位到正文' : '定位到译文', {
        label: `${book ? '定位到正文' : '定位到译文'}：${w.word}（第 ${first} 行${more}）`,
        title: book ? `在当前章节定位 ${w.word}` : `第 ${all.slice(0, 6).join('、')}${all.length > 6 ? '…' : ''} 行`,
        data: { clLocate: w.lines[0], clLocateWord: w.word },
      }),
    )
  }
  li.append(actions)
  return li
}

function updateLibFilterButtons() {
  el.clLibFilters.querySelectorAll('[data-cl-lib-role]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.clLibRole === state.classify.libRole))
  })
}

function renderLibraryPanel() {
  updateLibFilterButtons()
  renderLibraryList()
}

function renderLibraryList() {
  const c = state.classify
  const body = el.clLibBody
  if (c.libError && !c.library) {
    el.clLibCount.textContent = '词根词缀库加载失败'
    body.replaceChildren(clError(c.libError, '重新加载'))
    return
  }
  if (!c.library) {
    el.clLibCount.textContent = '正在加载词根词缀库…'
    body.replaceChildren(clLoading('正在加载词根词缀库…'))
    return
  }
  const lib = c.library
  const q = c.libQuery.trim().toLowerCase()
  const role = c.libRole
  let wordKeys = null
  if (q) {
    wordKeys = new Set()
    for (const e of Object.values(lib.words || {})) {
      if (e.word.includes(q) || (e.meaning || '').toLowerCase().includes(q)) {
        for (const comp of e.components) wordKeys.add(comp.key)
      }
    }
  }
  const matches = lib.morphemes.filter((m) => {
    if (role !== 'all' && m.role !== role) return false
    if (!q) return true
    if (m.morpheme.includes(q) || (m.gloss || '').toLowerCase().includes(q)) return true
    if (m.examples.some((w) => w.includes(q))) return true
    return wordKeys.has(m.key)
  })
  const filtered = Boolean(q) || role !== 'all'
  el.clLibCount.textContent = filtered
    ? `显示 ${matches.length} / ${lib.morphemes.length} 个词根词缀 · 已掌握 ${c.mastered.size} 个`
    : `共 ${lib.morphemes.length} 个词根词缀（前缀 ${lib.source.roles.prefix} · 词根 ${lib.source.roles.root} · 后缀 ${lib.source.roles.suffix}）· 已掌握 ${c.mastered.size} 个`
  if (!matches.length) {
    body.replaceChildren(clEl('p', 'cl-empty-note', '没有找到匹配的词根词缀，换个关键词或角色试试。'))
    return
  }
  const ul = clEl('ul', 'cl-lib-list')
  for (const m of matches) ul.append(libraryItem(m))
  body.replaceChildren(ul)
}

function libraryItem(m) {
  const c = state.classify
  const mastered = c.mastered.has(m.key)
  const li = clEl('li', 'cl-lib-item' + (mastered ? ' is-mastered' : ''))
  const head = clEl('div', 'cl-lib-head')
  const form = clEl('strong', 'cl-form', morphemeForm(m))
  form.lang = 'en'
  head.append(form)
  head.append(clEl('span', `cl-role cl-role-${m.role}`, ROLE_LABEL[m.role] || '词素'))
  head.append(clEl('span', 'cl-gloss', m.gloss || '结合例词记忆'))
  head.append(clEl('span', 'cl-lib-count', `库中 ${m.count} 词`))
  li.append(head)
  const ex = clEl('p', 'cl-lib-examples')
  ex.append(clEl('span', '', '例词：'))
  const words = clEl('span', '', m.examples.slice(0, 6).join('、') + (m.examples.length > 6 ? ' 等' : ''))
  words.lang = 'en'
  ex.append(words)
  li.append(ex)
  const masterText = mastered ? '已掌握 · 点击取消' : '标记已掌握'
  const actions = clEl('div', 'cl-word-actions')
  actions.append(
    clBtn('wp-btn cl-master-btn' + (mastered ? ' is-saved' : ''), masterText, {
      pressed: mastered,
      label: `${masterText}：${morphemeForm(m)}`,
      data: { clMaster: m.key },
    }),
  )
  li.append(actions)
  return li
}

/* ---------- flash cards ---------- */

function resetFlashDeck() {
  state.classify.flash = { order: [], idx: 0, revealed: false, built: false }
}

function renderFlashPanel() {
  const c = state.classify
  const body = el.clFlashBody
  if (c.libError && !c.library) {
    body.replaceChildren(clError(c.libError, '重新加载'))
    return
  }
  const lib = c.library
  if (!lib) {
    body.replaceChildren(clLoading('正在加载词根词缀库…'))
    return
  }
  const f = c.flash
  if (!f.built) {
    f.order = lib.morphemes.filter((m) => !c.mastered.has(m.key)).map((m) => m.key)
    f.idx = 0
    f.revealed = false
    f.built = true
  }
  if (!f.order.length) {
    renderFlashDone(body, lib)
    return
  }
  const byKey = new Map(lib.morphemes.map((m) => [m.key, m]))
  f.order = f.order.filter((k) => byKey.has(k))
  if (!f.order.length) {
    f.built = false
    renderFlashPanel()
    return
  }
  if (f.idx >= f.order.length) f.idx = 0
  const m = byKey.get(f.order[f.idx])

  const top = clEl('div', 'cl-flash-top')
  top.append(clEl('p', 'cl-count', `第 ${f.idx + 1} / ${f.order.length} 张 · 已掌握 ${c.mastered.size} / ${lib.morphemes.length}`))
  const prog = document.createElement('progress')
  prog.className = 'cl-progress'
  prog.max = lib.morphemes.length
  prog.value = c.mastered.size
  prog.setAttribute('aria-label', '词根词缀掌握进度')
  top.append(prog)
  body.replaceChildren(top)

  const card = clEl('div', 'cl-flash-card')
  const tags = clEl('div', 'cl-flash-tags')
  tags.append(clEl('span', `cl-role cl-role-${m.role}`, ROLE_LABEL[m.role] || '词素'))
  tags.append(clEl('span', 'cl-flash-hint', f.revealed ? '释义' : '先回忆它的含义'))
  card.append(tags)
  const form = clEl('p', 'cl-flash-form', morphemeForm(m))
  form.lang = 'en'
  card.append(form)
  if (f.revealed) {
    card.append(clEl('p', 'cl-flash-gloss', m.gloss || '结合例词记忆'))
    const ex = clEl('p', 'cl-flash-examples')
    ex.append(clEl('span', '', '例词：'))
    const exWords = clEl('span', '', m.examples.slice(0, 6).join('、') + (m.examples.length > 6 ? ' 等' : ''))
    exWords.lang = 'en'
    ex.append(exWords)
    card.append(ex)
  } else {
    card.append(clEl('p', 'cl-flash-prompt', '它表示什么意思？'))
  }
  body.append(card)

  const actions = clEl('div', 'cl-flash-actions')
  if (f.revealed) {
    actions.append(clBtn('wp-btn cl-flash-btn', '再想想', { data: { clFlashSkip: '' } }))
    actions.append(clBtn('wp-btn wp-btn-primary cl-flash-btn', '认识了', { title: '标记为已掌握并看下一张', data: { clFlashKnow: '' } }))
  } else {
    actions.append(clBtn('wp-btn wp-btn-primary cl-flash-btn', '显示答案', { data: { clFlashReveal: '' } }))
  }
  body.append(actions)
  body.append(clEl('p', 'cl-flash-note', '点「认识了」会把这张标记为已掌握，不再出现在闪卡里；掌握状态保存在本机浏览器。'))
}

function renderFlashDone(body, lib) {
  const box = clEl('div', 'cl-empty')
  box.append(clEl('p', 'cl-empty-title', '全部词根词缀都掌握了！'))
  box.append(clEl('p', '', `你已经掌握了词库里的 ${lib.morphemes.length} 个词根词缀。可以清空掌握记录重新复习，或去随堂小测检验一下。`))
  const actions = clEl('div', 'cl-flash-actions')
  actions.append(clBtn('wp-btn', '清空掌握记录，重新复习', { data: { clFlashReset: '' } }))
  actions.append(clBtn('wp-btn wp-btn-primary', '去随堂小测', { data: { clGotoTab: 'quiz' } }))
  box.append(actions)
  body.replaceChildren(box)
}

function focusFlash(which) {
  const sel = which === 'know' ? '[data-cl-flash-know]' : which === 'reset' ? '[data-cl-flash-reset]' : '[data-cl-flash-reveal]'
  el.clFlashBody.querySelector(sel)?.focus({ preventScroll: true })
}

function flashAdvance(know) {
  const c = state.classify
  const f = c.flash
  if (!f.order.length) return
  const key = f.order[f.idx]
  const label = morphemeLabelOf(key)
  if (know) {
    c.mastered.add(key)
    saveMastered()
    f.order.splice(f.idx, 1)
    if (f.idx >= f.order.length) f.idx = 0
  } else {
    f.idx = (f.idx + 1) % f.order.length
  }
  f.revealed = false
  renderFlashPanel()
  if (f.order.length) focusFlash('reveal')
  else focusFlash('reset')
  announce(know ? `${label} 已标记为掌握` : '已跳过，看下一张')
}

function clearMastered() {
  const c = state.classify
  c.mastered = new Set()
  saveMastered()
  resetFlashDeck()
  renderFlashPanel()
  focusFlash('reveal')
  toast('已清空掌握记录')
  announce('已清空掌握记录，可以重新复习闪卡')
}

/* ---------- quiz ---------- */

function shuffle(arr) {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function makeQuizQuestion(lib, lastKey) {
  const pool = lib.morphemes.filter((m) => m.gloss && m.curated)
  if (!pool.length) return null
  const mode = Math.random() < 0.5 ? 'gloss' : 'form'
  let answer = pool[Math.floor(Math.random() * pool.length)]
  for (let i = 0; i < 20 && answer.key === lastKey; i++) answer = pool[Math.floor(Math.random() * pool.length)]
  const sameRole = pool.filter((m) => m.key !== answer.key && m.role === answer.role)
  const others = pool.filter((m) => m.key !== answer.key && m.role !== answer.role)
  const dist = []
  if (mode === 'gloss') {
    const seen = new Set([answer.gloss])
    for (const m of [...shuffle(sameRole), ...shuffle(others)]) {
      if (seen.has(m.gloss)) continue
      seen.add(m.gloss)
      dist.push(m)
      if (dist.length === 3) break
    }
    const options = shuffle([answer, ...dist]).map((m) => ({ key: m.key, text: m.gloss, role: m.role }))
    return {
      mode,
      answerKey: answer.key,
      prompt: `“${morphemeForm(answer)}”（${ROLE_LABEL[answer.role] || '词素'}）最接近下面哪个含义？`,
      options,
      answer,
    }
  }
  const seen = new Set([answer.morpheme])
  for (const m of [...shuffle(sameRole), ...shuffle(others)]) {
    if (seen.has(m.morpheme)) continue
    seen.add(m.morpheme)
    dist.push(m)
    if (dist.length === 3) break
  }
  const options = shuffle([answer, ...dist]).map((m) => ({ key: m.key, text: morphemeForm(m), role: m.role }))
  return {
    mode,
    answerKey: answer.key,
    prompt: `哪个词根/词缀表示「${answer.gloss}」？`,
    options,
    answer,
  }
}

function renderQuizPanel() {
  const c = state.classify
  const body = el.clQuizBody
  if (c.libError && !c.library) {
    body.replaceChildren(clError(c.libError, '重新加载'))
    return
  }
  const lib = c.library
  if (!lib) {
    body.replaceChildren(clLoading('正在加载词根词缀库…'))
    return
  }
  const q = c.quiz
  if (!q.current) q.current = makeQuizQuestion(lib, q.lastKey)
  if (!q.current) {
    body.replaceChildren(clEl('p', 'cl-empty-note', '词库里还没有可用于小测的词根词缀。'))
    return
  }
  const cur = q.current
  const frag = document.createDocumentFragment()
  const top = clEl('div', 'cl-quiz-top')
  const stats = q.stats
  const rate = stats.answered ? Math.round((stats.correct / stats.answered) * 100) : 0
  top.append(clEl('p', 'cl-count', `累计答对 ${stats.correct} / ${stats.answered} 题${stats.answered ? ` · 正确率 ${rate}%` : ''}`))
  if (stats.answered) top.append(clBtn('wp-btn cl-quiz-reset', '重置统计', { data: { clQuizReset: '' } }))
  frag.append(top)

  const card = clEl('div', 'cl-quiz-card')
  card.append(clEl('p', 'cl-quiz-prompt', cur.prompt))
  const opts = clEl('div', 'cl-quiz-options')
  const correctIndex = cur.options.findIndex((o) => o.key === cur.answerKey)
  cur.options.forEach((opt, i) => {
    let cls = 'cl-option'
    if (q.answered) {
      if (i === correctIndex) cls += ' is-correct'
      else if (i === q.selected) cls += ' is-wrong'
    }
    const b = document.createElement('button')
    b.type = 'button'
    b.className = cls
    b.dataset.clQuizAnswer = String(i)
    b.disabled = q.answered
    const mark = clEl('span', 'cl-option-mark', q.answered ? (i === correctIndex ? '✓' : i === q.selected ? '✗' : String.fromCharCode(65 + i)) : String.fromCharCode(65 + i))
    mark.setAttribute('aria-hidden', 'true')
    const text = clEl('span', 'cl-option-text', opt.text)
    if (cur.mode === 'form') text.lang = 'en'
    b.append(mark, text)
    if (cur.mode === 'form') b.append(clEl('span', 'cl-option-hint', ROLE_LABEL[opt.role] || ''))
    opts.append(b)
  })
  card.append(opts)

  const fb = clEl('p', 'cl-quiz-feedback', q.answered ? quizFeedback(cur, q.selected) : '')
  fb.setAttribute('role', 'status')
  fb.setAttribute('aria-live', 'polite')
  if (q.answered) {
    fb.classList.add(q.selected === correctIndex ? 'is-correct' : 'is-wrong')
    const actions = clEl('div', 'cl-quiz-actions')
    actions.append(clBtn('wp-btn wp-btn-primary', '下一题', { data: { clQuizNext: '' } }))
    card.append(fb, actions)
  } else {
    card.append(fb)
  }
  frag.append(card)
  frag.append(clEl('p', 'cl-flash-note', '题目从词根词缀库随机抽取，四个选项中只有一个正确答案；答对答错都会显示解析，累计正确率保存在本机浏览器。'))
  body.replaceChildren(frag)
}

function quizFeedback(cur, selected) {
  const a = cur.answer
  const ok = cur.options[selected]?.key === cur.answerKey
  const ex = a.examples?.length ? `，如 ${a.examples.slice(0, 3).join('、')}` : ''
  const meaning = `${morphemeForm(a)} 表示「${a.gloss}」${ex}`
  return ok ? `答对了！${meaning}。` : `答错了。正确答案是 ${meaning}。`
}

function answerQuiz(index) {
  const q = state.classify.quiz
  const cur = q.current
  if (!cur || q.answered) return
  const opt = cur.options[index]
  if (!opt) return
  const correct = opt.key === cur.answerKey
  q.selected = index
  q.answered = true
  q.lastKey = cur.answerKey
  q.stats.answered += 1
  if (correct) q.stats.correct += 1
  saveQuizStats()
  renderQuizPanel()
  el.clQuizBody.querySelector('[data-cl-quiz-next]')?.focus({ preventScroll: true })
}

function nextQuiz() {
  const c = state.classify
  const q = c.quiz
  if (!q.current || !q.answered || !c.library) return
  q.current = makeQuizQuestion(c.library, q.lastKey)
  q.selected = -1
  q.answered = false
  renderQuizPanel()
  el.clQuizBody.querySelector('[data-cl-quiz-answer="0"]')?.focus({ preventScroll: true })
}

function resetQuizStats() {
  const q = state.classify.quiz
  q.stats = { answered: 0, correct: 0 }
  saveQuizStats()
  renderQuizPanel()
  el.clQuizBody.querySelector('[data-cl-quiz-answer="0"]')?.focus({ preventScroll: true })
  toast('小测统计已重置')
}

/* ---------- classification actions ---------- */

function morphemeLabelOf(key) {
  const c = state.classify
  const m = c.library?.morphemes?.find((x) => x.key === key) || c.data?.groups?.find((g) => g.key === key)
  return m ? morphemeForm(m) : key
}

function refocusMaster(key) {
  const scope = state.classify.tab === 'article' ? el.clArticleBody : el.clLibBody
  const b = [...scope.querySelectorAll('[data-cl-master]')].find((x) => x.dataset.clMaster === key)
  b?.focus({ preventScroll: true })
}

function toggleMastered(key) {
  const c = state.classify
  const on = !c.mastered.has(key)
  if (on) c.mastered.add(key)
  else c.mastered.delete(key)
  saveMastered()
  resetFlashDeck()
  const label = morphemeLabelOf(key)
  if (c.tab === 'article') {
    renderArticlePanel()
    refocusMaster(key)
  } else if (c.tab === 'library') {
    renderLibraryList()
    refocusMaster(key)
  } else if (c.tab === 'flash') {
    renderFlashPanel()
  }
  toast(on ? `已掌握 ${label}` : `已取消掌握 ${label}`)
  announce(on ? `${label} 已标记为掌握` : `${label} 已取消掌握`)
}

async function toggleClassifyVocab(word) {
  const c = state.classify
  const key = word.toLowerCase()
  const saved = state.vocab.find((v) => v.word.toLowerCase() === key)
  try {
    if (saved) {
      const res = await fetch('/api/vocab?word=' + encodeURIComponent(key), { method: 'DELETE' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '移出失败')
      state.vocab = state.vocab.filter((v) => v.word.toLowerCase() !== key)
      toast(`已把 ${word} 移出生词本`)
      announce(`${word} 已移出生词本`)
    } else {
      const rec = c.data?.words?.[word]
      const lineIdx = rec?.lines?.[0]
      let sentence = ''
      if (Number.isInteger(lineIdx)) {
        if (state.book) sentence = state.bookChapter.lines[lineIdx] || ''
        else if (state.en[lineIdx]) sentence = state.en[lineIdx]
      }
      const payload = {
        word,
        meaning: rec?.meaning || '',
        context: vocabContextFor(sentence),
      }
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '加入失败')
      state.vocab = [j.entry, ...state.vocab.filter((v) => v.word.toLowerCase() !== key)]
      toast(`已把 ${word} 加入生词本`)
      announce(`${word} 已加入生词本`)
    }
    renderVocab()
    if (state.word && state.word.key === key) {
      state.word.saved = state.vocab.some((v) => v.word.toLowerCase() === key)
      renderWordCard()
    }
    renderClassifyPanel()
    if (c.tab === 'article') {
      const b = [...el.clArticleBody.querySelectorAll('[data-cl-add]')].find((x) => x.dataset.clAdd === word)
      b?.focus({ preventScroll: true })
    }
  } catch (err) {
    toast(err.message || '操作失败')
  }
}

function locateLine(index, word = '') {
  if (state.book) {
    const line = state.bookChapter.lines[index] || ''
    locateBookWord(word || line.slice(0, 60), line)
    return
  }
  const li = state.lineEls[index]
  if (!li) return
  if (el.classifyDialog.open) el.classifyDialog.close()
  state.lineEls.forEach((x) => x.classList.remove('is-located'))
  li.classList.add('is-located')
  li.tabIndex = -1
  const n = index + 1
  requestAnimationFrame(() => {
    li.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' })
    li.focus({ preventScroll: true })
  })
  announce(`已定位到译文第 ${n} 行`)
}

async function onClassifyClick(e) {
  const t = e.target
  if (!(t instanceof Element)) return
  if (t.closest('[data-cl-retry]')) {
    if (state.classify.tab === 'article') loadClassify()
    else ensureLibrary(true)
    return
  }
  const goto = t.closest('[data-cl-goto-tab]')
  if (goto) {
    selectClassifyTab(goto.dataset.clGotoTab, { focus: true, scroll: true })
    return
  }
  const roleBtn = t.closest('[data-cl-role]')
  if (roleBtn) {
    state.classify.roleFilter = roleBtn.dataset.clRole
    el.clArticleBody.querySelectorAll('[data-cl-role]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.clRole === state.classify.roleFilter))
    })
    renderArticleGroups()
    return
  }
  const libRoleBtn = t.closest('[data-cl-lib-role]')
  if (libRoleBtn) {
    state.classify.libRole = libRoleBtn.dataset.clLibRole
    updateLibFilterButtons()
    renderLibraryList()
    return
  }
  const speak = t.closest('[data-cl-speak]')
  if (speak) {
    speakWord(speak.dataset.clSpeak)
    return
  }
  const add = t.closest('[data-cl-add]')
  if (add) {
    await toggleClassifyVocab(add.dataset.clAdd)
    return
  }
  const locate = t.closest('[data-cl-locate]')
  if (locate) {
    locateLine(Number(locate.dataset.clLocate), locate.dataset.clLocateWord || '')
    return
  }
  const master = t.closest('[data-cl-master]')
  if (master) {
    toggleMastered(master.dataset.clMaster)
    return
  }
  if (t.closest('[data-cl-flash-reveal]')) {
    state.classify.flash.revealed = true
    renderFlashPanel()
    focusFlash('know')
    return
  }
  if (t.closest('[data-cl-flash-skip]')) {
    flashAdvance(false)
    return
  }
  if (t.closest('[data-cl-flash-know]')) {
    flashAdvance(true)
    return
  }
  if (t.closest('[data-cl-flash-reset]')) {
    clearMastered()
    return
  }
  const ans = t.closest('[data-cl-quiz-answer]')
  if (ans) {
    answerQuiz(Number(ans.dataset.clQuizAnswer))
    return
  }
  if (t.closest('[data-cl-quiz-next]')) {
    nextQuiz()
    return
  }
  if (t.closest('[data-cl-quiz-reset]')) {
    resetQuizStats()
  }
}

/* ---------- playback ---------- */

// A line can be read aloud only when its English has Latin letters. Lines with nothing to say in English
// (symbols or numbers only, or a name the translator left in Chinese) are skipped while reading in order:
// no message, no pause, straight on to the next line. (The speech engines answer such text with silence or
// an error, and stopping there would make the reader hear a pause or a toast for every dash and number.)
const hasEnglish = (text) => /[A-Za-z\u00C0-\u024F]/.test(text || '')

function canAutoTranslate() {
  const t = state.translate
  return state.doc.lang === 'zh' && t.next >= 0 && !t.paused && !t.failed && !t.stalled
}

async function playFrom(start) {
  if (!state.doc) return
  stopExampleAudio()
  const token = ++state.playToken
  state.playing = true
  updatePlayUI()
  announce('开始朗读')
  let played = false

  for (let i = start; i < state.doc.lines.length; i++) {
    if (token !== state.playToken) return
    let text = state.en[i]
    if (!text && canAutoTranslate()) {
      // Reading reached the end of what is translated: fetch the next batch and wait for this line.
      setStatus(`正在翻译第 ${i + 1} 行起的内容…`)
      await waitForLine(i, token)
      if (token !== state.playToken) return
      text = state.en[i]
    }
    if (!hasEnglish(text)) continue

    played = true
    setActive(i)
    setPlayStatus(i)

    let url
    try {
      url = await getAudioUrl(text)
    } catch (e) {
      if (token !== state.playToken) return
      toast(e.message)
      break
    }
    if (token !== state.playToken) return

    prefetch(i + 1)
    prefetch(i + 2)

    audio.src = url
    try {
      await audio.play()
    } catch {
      if (token !== state.playToken) return
      toast('浏览器阻止了自动播放，请再点一次「一键阅读」')
      break
    }
    await waitEnded()
  }

  if (token !== state.playToken) return
  state.playing = false
  setActive(-1)
  updatePlayUI()
  if (played) {
    setStatus(`已读完 ${state.doc.lines.length} 行`)
    announce('朗读完成')
  } else {
    setStatus('还没有可朗读的英文内容')
  }
}

// Playback caught up with the translation: start (or join) the next batch and wait until line i is
// ready. Resolves true when it is, false when no more translation is coming.
async function waitForLine(i, token) {
  const t = state.translate
  for (let round = 0; round < 50; round++) {
    if (token !== state.playToken) return false
    if (state.en[i]) return true
    if (t.paused || t.failed || t.next < 0) return false
    if (!t.inFlight) {
      translateNext()
      if (!t.inFlight) return false
    }
    await new Promise((resolve) => t.waiters.push(resolve))
    if (state.en[i]) return true
    if (!t.inFlight) return false
  }
  return false
}

function stopPlayback(announceStop = true) {
  if (state.bookPlay.playing) stopBookPlayback(false)
  if (!state.playing) return
  state.playing = false
  state.playToken++
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  const r = endWaiter
  endWaiter = null
  r?.()
  setActive(-1)
  updatePlayUI()
  if (state.doc) {
    setStatus(state.reading ? '正在翻译…' : `${state.doc.lines.length} 行 · 已停止朗读`)
  }
  if (announceStop) announce('已停止朗读')
}

function waitEnded() {
  return new Promise((resolve) => {
    endWaiter = resolve
  })
}

function setActive(i) {
  state.playIndex = i
  state.lineEls.forEach((li, k) => li.classList.toggle('is-active', k === i))
  if (i < 0) return
  const li = state.lineEls[i]
  if (!li) return
  const rect = li.getBoundingClientRect()
  if (rect.top < 140 || rect.bottom > window.innerHeight - 40) {
    li.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' })
  }
}

function setPlayStatus(i) {
  const voiceName = voiceNameOf(state.voice)
  setStatus(`正在朗读 ${String(i + 1).padStart(2, '0')} / ${state.doc.lines.length} · ${voiceName}`)
}

function updatePlayUI() {
  el.play.classList.toggle('is-playing', state.playing)
  el.playLabel.textContent = state.playing ? '停止阅读' : '一键阅读'
}

function prefetch(i) {
  if (!state.doc || i >= state.doc.lines.length) return
  const text = state.en[i]
  if (hasEnglish(text)) getAudioUrl(text).catch(() => {})
}

function getAudioUrl(text) {
  const key = state.voice + '\u0000' + text
  let promise = state.audioUrls.get(key)
  if (!promise) {
    promise = (async () => {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, voice: state.voice }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || `语音合成失败（HTTP ${res.status}）`)
      }
      const blob = await res.blob()
      return URL.createObjectURL(blob)
    })()
    promise.catch(() => state.audioUrls.delete(key))
    state.audioUrls.set(key, promise)
  }
  return promise
}

function clearAudioUrls() {
  for (const promise of state.audioUrls.values()) {
    promise.then((url) => URL.revokeObjectURL(url)).catch(() => {})
  }
  state.audioUrls.clear()
}

/* ---------- status, toast, theme ---------- */

function setStatus(text) {
  el.status.textContent = text
}

let toastTimer = null
function toast(message) {
  el.toast.textContent = message
  el.toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    el.toast.hidden = true
  }, 4500)
}

let liveTimer = null
function announce(text) {
  clearTimeout(liveTimer)
  liveTimer = setTimeout(() => {
    el.live.textContent = text
  }, 40)
}

function isDarkTheme() {
  const t = document.documentElement.dataset.theme
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
}

function updateThemeUI() {
  const dark = isDarkTheme()
  el.themeToggle.setAttribute('aria-label', dark ? '切换到浅色模式' : '切换到深色模式')
  el.themeToggle.setAttribute('aria-pressed', String(dark))
  if (el.aaTheme) {
    for (const b of el.aaTheme.querySelectorAll('[data-aa-theme]')) {
      b.setAttribute('aria-pressed', String((b.dataset.aaTheme === 'dark') === dark))
    }
  }
  if (state.book?.view?.renderer?.setStyles) {
    try {
      state.book.view.renderer.setStyles(bookCss())
    } catch {}
  }
}

function setTheme(next) {
  document.documentElement.dataset.theme = next
  try {
    localStorage.setItem('shiye-theme', next)
  } catch {}
  updateThemeUI()
}

function setupTheme() {
  const media = matchMedia('(prefers-color-scheme: dark)')
  el.themeToggle.addEventListener('click', () => setTheme(isDarkTheme() ? 'light' : 'dark'))
  media.addEventListener('change', updateThemeUI)
  updateThemeUI()
}

/* ---------- reading settings (Aa panel), focus mode, reading progress ---------- */

function loadReadingPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(READING_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return
    const scale = Number(raw.scale)
    if (Number.isFinite(scale)) {
      const snapped = Math.round(Math.round(scale / READING_SCALE_STEP) * READING_SCALE_STEP * 100) / 100
      readingPrefs.scale = Math.min(READING_SCALE_MAX, Math.max(READING_SCALE_MIN, snapped))
    }
    const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key)
    if (own(READING_LEADING, raw.leading)) readingPrefs.leading = raw.leading
    if (own(READING_WIDTH, raw.width)) readingPrefs.width = raw.width
    if (raw.bilingual === 'both' || raw.bilingual === 'orig' || raw.bilingual === 'trans') readingPrefs.bilingual = raw.bilingual
  } catch {}
}

function saveReadingPrefs() {
  try {
    localStorage.setItem(READING_KEY, JSON.stringify(readingPrefs))
  } catch {}
}

function effectiveBilingual() {
  return state.doc?.lang === 'en' ? 'orig' : readingPrefs.bilingual
}

function applyReadingPrefs() {
  const root = document.documentElement
  root.style.setProperty('--reading-scale', String(readingPrefs.scale))
  root.style.setProperty('--reading-leading', String(READING_LEADING[readingPrefs.leading] ?? 1))
  root.style.setProperty('--reading-width', READING_WIDTH[readingPrefs.width] || READING_WIDTH.standard)
  if (el.doc) el.doc.dataset.bilingual = effectiveBilingual()
  syncAaPanel()
  if (state.book?.view?.renderer?.setStyles) {
    try {
      state.book.view.renderer.setStyles(bookCss())
      state.book.view.renderer.render?.()
    } catch {}
  }
}

function isAaOpen() {
  return !el.aaPanel.hidden
}

function aaButtons() {
  return [el.readingBtn, el.bookReadingBtn].filter(Boolean)
}

function syncAaPanel() {
  el.aaSizeValue.textContent = Math.round(readingPrefs.scale * 100) + '%'
  el.aaSmaller.disabled = readingPrefs.scale <= READING_SCALE_MIN + 0.001
  el.aaLarger.disabled = readingPrefs.scale >= READING_SCALE_MAX - 0.001
  for (const b of el.aaLeading.querySelectorAll('[data-aa-leading]')) {
    b.setAttribute('aria-pressed', String(b.dataset.aaLeading === readingPrefs.leading))
  }
  for (const b of el.aaWidth.querySelectorAll('[data-aa-width]')) {
    b.setAttribute('aria-pressed', String(b.dataset.aaWidth === readingPrefs.width))
  }
  for (const b of el.aaBilingual.querySelectorAll('[data-aa-bilingual]')) {
    b.setAttribute('aria-pressed', String(b.dataset.aaBilingual === readingPrefs.bilingual))
  }
  const inBook = Boolean(state.book)
  el.aaWidthRow.hidden = inBook
  el.aaBilingualRow.hidden = inBook || state.doc?.lang === 'en'
  if (el.aaKeys) el.aaKeys.textContent = inBook ? '[ ] 翻页 · F 专注 · Esc 退出' : '空格 播放 · F 专注 · Esc 退出'
  const focus = document.documentElement.classList.contains('is-focus')
  el.aaFocus.setAttribute('aria-pressed', String(focus))
  el.aaFocus.textContent = focus ? '退出专注' : '隐藏顶栏与标题'
}

function openAaPanel(anchor) {
  closeVoiceMenu()
  state.aaAnchor = anchor || el.readingBtn
  el.aaPanel.hidden = false
  for (const b of aaButtons()) b.setAttribute('aria-expanded', String(b === state.aaAnchor))
  syncAaPanel()
  positionAaPanel()
}

function closeAaPanel(focusBtn = false) {
  if (el.aaPanel.hidden) return
  el.aaPanel.hidden = true
  for (const b of aaButtons()) b.setAttribute('aria-expanded', 'false')
  const anchor = state.aaAnchor
  state.aaAnchor = null
  if (focusBtn) anchor?.focus({ preventScroll: true })
}

function positionAaPanel() {
  if (!isAaOpen()) return
  const pop = el.aaPanel
  const anchor = state.aaAnchor || el.readingBtn
  if (!anchor) return
  const r = anchor.getBoundingClientRect()
  const vw = document.documentElement.clientWidth
  const vh = window.innerHeight
  const gap = 8
  if (r.bottom < 0 || r.top > vh) {
    closeAaPanel()
    return
  }
  const pr = pop.getBoundingClientRect()
  const pw = pr.width || 300
  const ph = pr.height || 300
  let left = r.right - pw
  left = Math.max(gap, Math.min(left, vw - pw - gap))
  let top = r.bottom + gap
  if (top + ph > vh - gap && r.top - gap - ph >= gap) top = r.top - gap - ph
  top = Math.max(gap, Math.min(top, vh - ph - gap))
  pop.style.left = Math.round(left) + 'px'
  pop.style.top = Math.round(top) + 'px'
}

function setFocus(on, announceChange = true) {
  const root = document.documentElement
  const next = Boolean(on)
  if (root.classList.contains('is-focus') === next) return
  root.classList.toggle('is-focus', next)
  syncAaPanel()
  scheduleReadingProgress()
  if (announceChange) announce(next ? '已进入专注模式' : '已退出专注模式')
}

function toggleFocus() {
  setFocus(!document.documentElement.classList.contains('is-focus'))
}

function bindReading() {
  for (const btn of aaButtons()) {
    btn.addEventListener('click', () => {
      if (isAaOpen() && state.aaAnchor === btn) closeAaPanel(true)
      else if (isAaOpen()) {
        state.aaAnchor = btn
        for (const b of aaButtons()) b.setAttribute('aria-expanded', String(b === btn))
        positionAaPanel()
      } else openAaPanel(btn)
    })
  }
  el.aaSmaller.addEventListener('click', () => {
    readingPrefs.scale = Math.max(READING_SCALE_MIN, Math.round((readingPrefs.scale - READING_SCALE_STEP) * 100) / 100)
    applyReadingPrefs()
    saveReadingPrefs()
  })
  el.aaLarger.addEventListener('click', () => {
    readingPrefs.scale = Math.min(READING_SCALE_MAX, Math.round((readingPrefs.scale + READING_SCALE_STEP) * 100) / 100)
    applyReadingPrefs()
    saveReadingPrefs()
  })
  el.aaLeading.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-aa-leading]') : null
    if (!b || !(b.dataset.aaLeading in READING_LEADING)) return
    readingPrefs.leading = b.dataset.aaLeading
    applyReadingPrefs()
    saveReadingPrefs()
  })
  el.aaWidth.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-aa-width]') : null
    if (!b || !(b.dataset.aaWidth in READING_WIDTH)) return
    readingPrefs.width = b.dataset.aaWidth
    applyReadingPrefs()
    saveReadingPrefs()
  })
  el.aaBilingual.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-aa-bilingual]') : null
    if (!b) return
    readingPrefs.bilingual = b.dataset.aaBilingual
    applyReadingPrefs()
    saveReadingPrefs()
  })
  if (el.aaTheme) {
    el.aaTheme.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('[data-aa-theme]') : null
      if (!b) return
      setTheme(b.dataset.aaTheme === 'dark' ? 'dark' : 'light')
    })
  }
  el.aaFocus.addEventListener('click', () => {
    toggleFocus()
    closeAaPanel()
  })
  el.aaReset.addEventListener('click', () => {
    Object.assign(readingPrefs, READING_DEFAULT)
    applyReadingPrefs()
    saveReadingPrefs()
    toast('已恢复默认阅读设置')
  })

  // Outside press / Esc close the panel (it is a plain div, so this works with or without the Popover API).
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!isAaOpen()) return
      const path = e.composedPath()
      if (path.includes(el.aaPanel) || path.some((n) => aaButtons().includes(n))) return
      closeAaPanel()
    },
    true,
  )

  // Keyboard: Esc closes the word card / Aa panel / focus mode, Space toggles article playback,
  // F toggles focus mode, [ / ] turn e-book pages (arrows are handled with the book view).
  document.addEventListener('keydown', (e) => {
    const tgt = e.target
    const typing = tgt instanceof Element && Boolean(tgt.closest('input, textarea, select, [contenteditable="true"]'))
    const dialogOpen = Boolean(document.querySelector('dialog[open]'))
    if (e.key === 'Escape') {
      if (isWordCardOpen()) {
        closeWordCard()
        return
      }
      if (isAaOpen()) {
        e.preventDefault()
        closeAaPanel(true)
        return
      }
      if (document.documentElement.classList.contains('is-focus') && !dialogOpen) setFocus(false)
      return
    }
    if (typing || dialogOpen || e.ctrlKey || e.metaKey || e.altKey) return
    const inDoc = !el.doc.hidden && Boolean(state.doc)
    const inBook = !el.bookView.hidden && Boolean(state.book) && !state.book.opening
    if ((e.key === ' ' || e.code === 'Space') && inDoc) {
      if (isWordCardOpen() || isAaOpen() || isVoiceMenuOpen()) return
      if (tgt instanceof Element && tgt.closest('button, a, summary, [role="button"], input, select, textarea')) return
      e.preventDefault()
      if (state.playing) stopPlayback()
      else playFrom(0)
    } else if ((e.key === 'f' || e.key === 'F') && (inDoc || inBook) && !isWordCardOpen() && !isAaOpen() && !isVoiceMenuOpen()) {
      e.preventDefault()
      toggleFocus()
    } else if (inBook && (e.key === '[' || e.key === ']') && !isWordCardOpen() && !isAaOpen() && !isVoiceMenuOpen()) {
      e.preventDefault()
      if (e.key === '[') state.book.view?.goLeft?.()
      else state.book.view?.goRight?.()
    }
  })

  window.addEventListener(
    'scroll',
    (e) => {
      scheduleReadingProgress()
      if (!isAaOpen()) return
      if (e.target instanceof Node && el.aaPanel.contains(e.target)) return
      positionAaPanel()
    },
    true,
  )
  window.addEventListener('resize', () => {
    scheduleReadingProgress()
    if (isAaOpen()) positionAaPanel()
  })
  el.toTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' })
  })
}

function setupReading() {
  loadReadingPrefs()
  applyReadingPrefs()
  bindReading()
}

let progressRaf = 0
function scheduleReadingProgress() {
  if (progressRaf) return
  progressRaf = requestAnimationFrame(() => {
    progressRaf = 0
    updateReadingProgress()
  })
}

function updateReadingProgress() {
  if (!el.readProgress || !el.readProgressBar) return
  let pct = 0
  let show = false
  let toTop = false
  if (!el.doc.hidden && state.doc) {
    const max = document.documentElement.scrollHeight - window.innerHeight
    pct = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1
    show = true
    toTop = window.scrollY > 560
  } else if (!el.bookView.hidden && state.book) {
    pct = state.book.lastFraction || 0
    show = true
  }
  el.readProgress.hidden = !show
  el.readProgressBar.style.transform = `scaleX(${pct.toFixed(4)})`
  el.toTop.hidden = !toTop
  el.toTopPct.textContent = Math.round(pct * 100) + '%'
}

/* ---------- e-books (foliate-js + IndexedDB) ---------- */

const BOOK_FORMATS = ['epub', 'mobi', 'azw', 'azw3', 'fb2', 'fbz', 'cbz']
const BOOK_DOCS = new WeakSet()
let bookToken = 0
let bookSaveTimer = null

function bookExt(name) {
  const raw = String(name || '')
  if (/\.fb2\.zip$/i.test(raw)) return 'fbz'
  const m = /\.([a-z0-9]+)$/i.exec(raw)
  return m ? m[1].toLowerCase() : ''
}

function bookMime(ext) {
  switch (ext) {
    case 'epub':
      return 'application/epub+zip'
    case 'mobi':
      return 'application/x-mobipocket-ebook'
    case 'azw':
    case 'azw3':
      return 'application/vnd.amazon.ebook'
    case 'fb2':
      return 'application/x-fictionbook+xml'
    case 'fbz':
      return 'application/x-zip-compressed-fb2'
    case 'cbz':
      return 'application/vnd.comicbook+zip'
    default:
      return 'application/octet-stream'
  }
}

function formatBookSize(bytes) {
  const n = Number(bytes) || 0
  if (!n) return ''
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function formatBookTitle(value, fallback) {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
    if (keys.length && String(value[keys[0]] || '').trim()) return String(value[keys[0]]).trim()
  }
  return fallback
}

function formatBookAuthor(author) {
  const one = (a) => {
    if (!a) return ''
    if (typeof a === 'string') return a.trim()
    if (typeof a === 'object') return String(a.name || a.text || Object.values(a)[0] || '').trim()
    return ''
  }
  if (Array.isArray(author)) return author.map(one).filter(Boolean).join('、')
  return one(author)
}

function bookLabel(meta) {
  return meta?.title || meta?.name || '未命名电子书'
}

function bookMetaLine(meta) {
  const parts = []
  if (meta.author) parts.push(meta.author)
  if (meta.format) parts.push(String(meta.format).toUpperCase())
  if (meta.size) parts.push(formatBookSize(meta.size))
  return parts.join(' · ')
}

function bindBooks() {
  el.booksBtn.addEventListener('click', openBooks)
  el.shelfBack.addEventListener('click', closeLibraryView)
  el.booksImport.addEventListener('click', () => el.booksFile.click())
  el.booksFile.addEventListener('change', onBooksFileChange)
  el.booksList.addEventListener('click', onBooksListClick)

  el.bookBack.addEventListener('click', () => closeBookView({ toShelf: true }))
  el.bookTocBtn.addEventListener('click', openBookToc)
  el.bookTocClose.addEventListener('click', () => el.bookTocDialog.close())
  el.bookTocList.addEventListener('click', onBookTocClick)
  bindLightDismiss(el.bookTocDialog)
  el.bookPlay.addEventListener('click', toggleBookPlay)
  el.bookClassifyBtn.addEventListener('click', openClassify)
  el.bookPrev.addEventListener('click', () => state.book?.view?.goLeft?.())
  el.bookNext.addEventListener('click', () => state.book?.view?.goRight?.())
  el.bookProgress.addEventListener('input', () => {
    el.bookPercent.textContent = Math.round(Number(el.bookProgress.value) * 100) + '%'
  })
  el.bookProgress.addEventListener('change', () => {
    const v = Math.max(0, Math.min(1, Number(el.bookProgress.value) || 0))
    state.book?.view?.goToFraction?.(v).catch(() => {})
  })
  document.addEventListener('keydown', (e) => {
    if (el.bookView.hidden || state.book?.opening) return
    if (e.target?.closest?.('input, textarea, select')) return
    if (document.querySelector('dialog[open]')) return
    if (isAaOpen() || isWordCardOpen()) return
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      state.book?.view?.goLeft?.()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      state.book?.view?.goRight?.()
    }
  })

  // drag & drop a book file onto the shelf panel
  el.booksPanel.addEventListener('dragover', (e) => {
    e.preventDefault()
    el.booksPanel.classList.add('is-drop')
  })
  el.booksPanel.addEventListener('dragleave', () => el.booksPanel.classList.remove('is-drop'))
  el.booksPanel.addEventListener('drop', (e) => {
    e.preventDefault()
    el.booksPanel.classList.remove('is-drop')
    const files = [...(e.dataTransfer?.files || [])]
    if (files.length) importBookFiles(files)
  })
}

function booksStatus(text, isError = false) {
  el.booksStatus.textContent = text || ''
  el.booksStatus.hidden = !text
  el.booksStatus.classList.toggle('is-error', Boolean(isError))
}

async function openBooks() {
  closeWordCard()
  if (state.book) await closeBookView({ toShelf: false })
  if (!el.doc.hidden) goBack()
  el.hero.hidden = true
  el.doc.hidden = true
  el.bookView.hidden = true
  el.subsView.hidden = true
  el.shelf.hidden = false
  el.footer.hidden = true
  document.title = '书架 · 拾页'
  window.scrollTo({ top: 0, behavior: 'instant' })
  el.shelfTitle?.focus({ preventScroll: true })
  booksStatus('')
  el.booksList.replaceChildren()
  el.booksEmpty.hidden = false
  el.booksEmpty.textContent = '正在读取书架…'
  el.booksCountText.textContent = ''
  try {
    state.books = await listBooks()
  } catch {
    state.books = []
    el.booksEmpty.textContent = '无法读取本地书架'
  }
  if (!el.shelf.hidden) renderBooks()
}

function renderBooks() {
  const books = state.books
  const recentId = books.find((b) => Number(b.lastOpenedAt) > 0)?.id || ''
  el.booksList.replaceChildren(...books.map((b) => bookItem(b, b.id === recentId)))
  el.booksEmpty.hidden = books.length > 0
  if (!books.length) el.booksEmpty.textContent = '还没有电子书。点「导入电子书」选择本机文件，或把 EPUB / MOBI / AZW3 / FB2 / CBZ 拖到这里。'
  el.booksCountText.textContent = books.length ? `${books.length} 本` : ''
}

const BOOK_COVER_PALETTES = [
  ['#c96a45', '#8f3f2a'],
  ['#6f7f5a', '#3f4d34'],
  ['#4f6b8a', '#2f4059'],
  ['#b98a3e', '#7d5a24'],
  ['#8a5a7a', '#563650'],
  ['#4f7d78', '#2d4f4b'],
  ['#a8583f', '#6b3223'],
  ['#5d6470', '#343a44'],
]

function stringHash(text) {
  let h = 2166136261
  const s = String(text || '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function loadCoverImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('cover decode failed'))
    img.src = url
  })
}

// Pull the cover out of a freshly opened book and shrink it to a small JPEG data URL, so the shelf
// shows real jackets without keeping a second copy of the file around. Falls back to a generated
// cover when a book has none.
async function extractBookCover(book) {
  try {
    const blob = await book?.getCover?.()
    if (!blob || !blob.size) return ''
    const url = URL.createObjectURL(blob)
    try {
      const img = await loadCoverImage(url)
      const nw = img.naturalWidth || 0
      const nh = img.naturalHeight || 0
      if (!nw || !nh) return ''
      const w = Math.min(360, nw)
      const h = Math.max(1, Math.round((nh / nw) * w))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return ''
      ctx.drawImage(img, 0, 0, w, h)
      const data = canvas.toDataURL('image/jpeg', 0.78)
      return data.length > 600000 ? '' : data
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return ''
  }
}

function bookItem(meta, recent = false) {
  const li = document.createElement('li')
  li.className = 'shelf-item'
  li.dataset.book = meta.id

  const card = document.createElement('div')
  card.className = 'shelf-card'

  const open = document.createElement('button')
  open.type = 'button'
  open.className = 'shelf-open'
  open.dataset.bookOpen = meta.id
  open.setAttribute('aria-label', `打开电子书：${bookLabel(meta)}`)

  const cover = document.createElement('span')
  cover.className = 'shelf-cover'
  if (meta.cover) {
    const img = document.createElement('img')
    img.className = 'shelf-cover-img'
    img.src = meta.cover
    img.alt = ''
    img.loading = 'lazy'
    img.decoding = 'async'
    cover.append(img)
  } else {
    const palette = BOOK_COVER_PALETTES[stringHash(bookLabel(meta)) % BOOK_COVER_PALETTES.length]
    cover.classList.add('is-fallback')
    cover.style.setProperty('--cover-a', palette[0])
    cover.style.setProperty('--cover-b', palette[1])
    const fallback = document.createElement('span')
    fallback.className = 'shelf-cover-fallback'
    const spine = document.createElement('span')
    spine.className = 'shelf-cover-spine'
    spine.setAttribute('aria-hidden', 'true')
    const ct = document.createElement('strong')
    ct.className = 'shelf-cover-title'
    ct.textContent = bookLabel(meta)
    const ca = document.createElement('span')
    ca.className = 'shelf-cover-author'
    ca.textContent = meta.author || ''
    fallback.append(spine, ct, ca)
    cover.append(fallback)
  }
  const pct = Math.round((Number(meta.progress?.fraction) || 0) * 100)
  const format = document.createElement('span')
  format.className = 'shelf-format'
  format.textContent = String(meta.format || 'book').toUpperCase()
  cover.append(format)
  if (pct > 0) {
    const bar = document.createElement('span')
    bar.className = 'shelf-progress'
    bar.setAttribute('aria-hidden', 'true')
    const fill = document.createElement('span')
    fill.style.width = `${Math.max(2, Math.min(100, pct))}%`
    bar.append(fill)
    cover.append(bar)
  }

  const title = document.createElement('strong')
  title.className = 'shelf-title'
  title.textContent = bookLabel(meta)
  const info = document.createElement('span')
  info.className = 'shelf-meta'
  info.textContent = [meta.author, pct > 0 ? `已读 ${pct}%` : '未读', recent ? '最近在读' : '']
    .filter(Boolean)
    .join(' · ')
  open.append(cover, title, info)

  const remove = document.createElement('button')
  remove.type = 'button'
  remove.className = 'shelf-remove'
  remove.dataset.bookRemove = meta.id
  remove.setAttribute('aria-label', `删除电子书：${bookLabel(meta)}`)
  remove.title = '删除这本电子书'
  remove.innerHTML = TRASH_SVG

  card.append(open, remove)
  li.append(card)
  return li
}

function onBooksListClick(e) {
  const removeBtn = e.target.closest?.('[data-book-remove]')
  if (removeBtn) {
    removeBook(removeBtn.dataset.bookRemove)
    return
  }
  const openBtn = e.target.closest?.('[data-book-open]')
  if (!openBtn) return
  openBook(openBtn.dataset.bookOpen)
}

async function onBooksFileChange() {
  const files = [...(el.booksFile.files || [])]
  el.booksFile.value = ''
  if (files.length) await importBookFiles(files)
}

async function importBookFiles(files) {
  let added = 0
  let failed = ''
  for (const file of files) {
    const ext = bookExt(file.name)
    if (!BOOK_FORMATS.includes(ext)) {
      failed = `不支持的文件类型：${file.name}（支持 EPUB / MOBI / AZW3 / FB2 / CBZ）`
      continue
    }
    booksStatus(`正在导入 ${file.name}…`)
    try {
      const buffer = await file.arrayBuffer()
      const { makeBook } = await loadFoliate()
      const probe = new File([buffer], file.name, { type: file.type || bookMime(ext) })
      const book = await makeBook(probe)
      const fallback = file.name.replace(/\.[^.]+$/, '') || '未命名电子书'
      const cover = await extractBookCover(book)
      const meta = {
        id: 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
        name: file.name,
        title: formatBookTitle(book.metadata?.title, fallback),
        author: formatBookAuthor(book.metadata?.author),
        format: ext,
        size: buffer.byteLength,
        addedAt: Date.now(),
        lastOpenedAt: 0,
        progress: null,
        cover,
        sections: book.sections?.length || 0,
      }
      await addBook(meta, buffer)
      added++
    } catch (e) {
      failed = `无法导入 ${file.name}：${e?.message || '文件格式不受支持'}`
    }
  }
  if (added) {
    try {
      state.books = await listBooks()
    } catch {
      state.books = []
    }
    if (!el.shelf.hidden) renderBooks()
    announce(`已导入 ${added} 本电子书`)
  }
  if (failed) booksStatus(failed, true)
  else if (added) booksStatus(`已导入 ${added} 本电子书`)
}

async function removeBook(id) {
  try {
    if (state.book?.id === id) await closeBookView({ toShelf: false })
    await deleteBook(id)
    state.books = state.books.filter((b) => b.id !== id)
    if (!el.shelf.hidden) renderBooks()
    announce('已删除电子书')
  } catch (e) {
    booksStatus(e.message || '删除失败', true)
  }
}

function bookCss() {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches
  const root = getComputedStyle(document.documentElement)
  const v = (name, fallback) => root.getPropertyValue(name).trim() || fallback
  const cs = getComputedStyle(document.body)
  const bg = v('--bg', cs.backgroundColor || (dark ? 'rgb(18 17 16)' : 'rgb(244 238 227)'))
  const ink = v('--ink', cs.color || (dark ? 'rgb(236 228 215)' : 'rgb(36 31 25)'))
  const muted = v('--muted', dark ? '#a89c8c' : '#6f6456')
  const line = v('--line', dark ? '#322c25' : '#e2d7c6')
  const accent = v('--accent', dark ? '#f08a63' : '#b0472b')
  const serif = v('--font-serif', 'Georgia, "Iowan Old Style", serif')
  const sans = v('--font-sans', 'system-ui, sans-serif')
  const scale = readingPrefs.scale || 1
  const lead = READING_LEADING[readingPrefs.leading] || 1
  const size = (16 * scale).toFixed(1)
  const lh = (1.75 * lead).toFixed(2)
  return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html { color-scheme: ${dark ? 'dark' : 'light'}; background: ${bg} !important; color: ${ink} !important; }
    body {
      background: ${bg} !important;
      color: ${ink} !important;
      font-family: ${serif} !important;
      font-size: ${size}px !important;
      line-height: ${lh};
      -webkit-font-smoothing: antialiased;
    }
    p, li, blockquote, dd { line-height: ${lh}; }
    p { margin: 0 0 0.9em; }
    h1, h2, h3, h4, h5, h6 { font-family: ${serif} !important; line-height: 1.3; color: ${ink} !important; }
    a:link, a:visited { color: ${accent}; }
    hr { border: 0; border-top: 1px solid ${line}; }
    blockquote { color: ${muted}; }
    code, pre, kbd, samp { font-family: ${sans} !important; }
    img, svg, video { max-width: 100%; height: auto; }
    pre { white-space: pre-wrap !important; }
    ::selection { background: color-mix(in oklab, ${accent} 26%, transparent); }
    ::highlight(word-lookup) {
      background-color: color-mix(in oklab, ${accent} 24%, transparent);
      color: ${ink};
      text-decoration: underline;
      text-decoration-thickness: 0.12em;
      text-underline-offset: 0.18em;
    }
    ::highlight(book-read) {
      background-color: color-mix(in oklab, ${accent} 15%, transparent);
    }
    @media (hover: none) {
      body { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
    }
  `
}

function bookBlockElements(doc) {
  if (!doc?.body) return []
  const sel = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, dt, figcaption, pre, td, th'
  const pick = (nodes, skipNested) => {
    const out = []
    for (const node of nodes) {
      if (skipNested && node.parentElement?.closest(sel)) continue
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim()
      if (!text || !hasEnglish(text)) continue
      out.push({ node, text })
    }
    return out
  }
  let out = []
  try {
    out = pick(doc.body.querySelectorAll(sel), true)
  } catch {
    return out
  }
  if (out.length) return out
  // Some EPUBs wrap every paragraph in a plain <div> instead of <p>; fall back to leaf divs with text.
  try {
    const divs = [...doc.body.querySelectorAll('div')].filter((d) => !d.querySelector(sel + ', div'))
    return pick(divs, false)
  } catch {
    return out
  }
}

function bookChapterLines(doc) {
  const lines = []
  let chars = 0
  for (const { text } of bookBlockElements(doc)) {
    lines.push(text)
    chars += text.length
    if (lines.length >= 400 || chars > 60000) break
  }
  return lines
}

function splitBookSpeech(text) {
  const parts = []
  const raw = text.match(/[^.!?…]+[.!?…]+["'”’)\]]*|[^.!?…]+$/g) || [text]
  for (const part of raw) {
    let rest = part.replace(/\s+/g, ' ').trim()
    if (!rest) continue
    while (rest.length > 240) {
      let cut = rest.lastIndexOf(' ', 240)
      if (cut < 80) cut = 240
      parts.push(rest.slice(0, cut).trim())
      rest = rest.slice(cut).trim()
    }
    if (rest) parts.push(rest)
  }
  return parts
}

function bookSpeechSegments(doc) {
  const out = []
  let chars = 0
  for (const { text } of bookBlockElements(doc)) {
    for (const part of splitBookSpeech(text)) {
      if (!hasEnglish(part)) continue
      out.push(part)
      chars += part.length
      if (out.length >= 300 || chars > 24000) return out
    }
  }
  return out
}

function currentBookDoc() {
  const b = state.book
  if (!b) return null
  const contents = b.view?.renderer?.getContents?.() || []
  const doc = contents.find((x) => x?.doc)?.doc
  return doc || state.bookChapter.doc || null
}

function updateBookChapter(doc, index = -1) {
  state.bookChapter = { doc, lines: bookChapterLines(doc), index }
  if (state.bookPlay.playing) stopBookPlayback(false)
  resetClassify()
  const ready = Boolean(state.book && state.bookChapter.lines.length)
  if (el.bookPlay) el.bookPlay.disabled = !ready
  if (el.bookClassifyBtn) {
    el.bookClassifyBtn.disabled = !ready
    el.bookClassifyBtn.title = ready ? '按词根词缀分类学习本章词汇' : '章节加载完成后可分类学习'
  }
  if (el.bookChatBtn) {
    el.bookChatBtn.disabled = !ready
    el.bookChatBtn.title = ready ? '就当前章节向大模型提问' : '章节加载完成后可提问'
  }
  updateBookStatus()
}

function updateBookStatus(text) {
  if (!el.bookStatus) return
  if (typeof text === 'string' && text) {
    el.bookStatus.textContent = text
    return
  }
  const b = state.book
  if (!b || state.bookPlay.playing) return
  const parts = []
  if (b.tocItem?.label) parts.push(b.tocItem.label)
  if (state.bookChapter.lines.length) parts.push(`本章 ${state.bookChapter.lines.length} 段`)
  el.bookStatus.textContent = parts.join(' · ') || '点词查词 · 点「朗读本章」听英文'
}

function updateBookPlayUI() {
  if (!el.bookPlay) return
  const playing = state.bookPlay.playing
  el.bookPlay.classList.toggle('is-playing', playing)
  if (el.bookPlayLabel) el.bookPlayLabel.textContent = playing ? '停止朗读' : '朗读本章'
}

async function toggleBookPlay() {
  if (state.bookPlay.playing) {
    stopBookPlayback()
    return
  }
  const doc = currentBookDoc()
  if (!doc) return
  const texts = bookSpeechSegments(doc)
  if (!texts.length) {
    toast('这一章没有可朗读的英文内容')
    return
  }
  stopPlayback(false)
  stopExampleAudio()
  const token = ++state.bookPlay.token
  state.bookPlay.playing = true
  state.bookPlay.index = 0
  state.bookPlay.total = texts.length
  updateBookPlayUI()
  announce('开始朗读本章')
  let played = false
  try {
    for (let i = 0; i < texts.length; i++) {
      if (token !== state.bookPlay.token) return
      state.bookPlay.index = i
      updateBookStatus(`正在朗读 ${String(i + 1).padStart(2, '0')} / ${texts.length} · ${voiceNameOf(state.voice)}`)
      const url = await getAudioUrl(texts[i])
      if (token !== state.bookPlay.token) return
      audio.src = url
      await audio.play()
      played = true
      await waitEnded()
    }
  } catch (e) {
    if (token !== state.bookPlay.token) return
    toast(e.message || '朗读失败')
  } finally {
    if (token === state.bookPlay.token) {
      state.bookPlay.playing = false
      updateBookPlayUI()
      updateBookStatus()
      if (played) announce('本章朗读完成')
    }
  }
}

function stopBookPlayback(announceStop = true) {
  if (!state.bookPlay.playing) return
  state.bookPlay.playing = false
  state.bookPlay.token++
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  const r = endWaiter
  endWaiter = null
  r?.()
  updateBookPlayUI()
  updateBookStatus()
  if (announceStop) announce('已停止朗读')
}

function findWordRangeInDoc(doc, word) {
  if (!doc || !word) return null
  const lower = word.toLowerCase()
  let walker
  try {
    walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  } catch {
    return null
  }
  let node
  let guard = 0
  while ((node = walker.nextNode()) && guard++ < 20000) {
    const text = node.textContent || ''
    if (!text) continue
    const idx = text.toLowerCase().indexOf(lower)
    if (idx < 0) continue
    const before = idx > 0 ? text[idx - 1] : ''
    const after = text[idx + word.length] || ''
    if (/[A-Za-z]/.test(before) || /[A-Za-z]/.test(after)) continue
    const range = doc.createRange()
    range.setStart(node, idx)
    range.setEnd(node, idx + word.length)
    return range
  }
  return null
}

async function locateBookWord(word, fallbackText = '') {
  const b = state.book
  if (!b?.view) return
  const docs = (b.view.renderer?.getContents?.() || []).map((x) => x.doc).filter(Boolean)
  if (!docs.length && state.bookChapter.doc) docs.push(state.bookChapter.doc)
  for (const doc of docs) {
    const range = findWordRangeInDoc(doc, word) || (fallbackText ? findWordRangeInDoc(doc, fallbackText.slice(0, 60)) : null)
    if (!range) continue
    if (el.classifyDialog.open) el.classifyDialog.close()
    try {
      b.view.renderer?.scrollToAnchor?.(range, false)
    } catch {}
    return
  }
  const sections = b.view.book?.sections || []
  for (let i = 0; i < sections.length; i++) {
    try {
      const doc = await sections[i].createDocument()
      const range = findWordRangeInDoc(doc, word)
      if (!range) continue
      if (el.classifyDialog.open) el.classifyDialog.close()
      const cfi = b.view.getCFI(i, range)
      await b.view.goTo(cfi)
      return
    } catch {}
  }
  toast('书中没有找到这个词')
}

function flattenToc(items, depth = 0, out = []) {
  for (const item of items || []) {
    if (item && (item.href || item.label)) out.push({ item, depth })
    if (item?.subitems?.length) flattenToc(item.subitems, depth + 1, out)
  }
  return out
}

function countTocItems(toc) {
  return flattenToc(toc).length
}

function leaveDocForBook() {
  closeWordCard()
  closeAaPanel()
  setFocus(false, false)
  if (el.classifyDialog.open) el.classifyDialog.close()
  if (el.navDialog.open) el.navDialog.close()
  resetClassify()
  state.readAbort?.abort()
  state.readAbort = null
  resetTranslate()
  state.cached = false
  state.reading = false
  stopPlayback(false)
  clearAudioUrls()
  setBusy(false)
  el.stopRead.hidden = true
  el.doc.hidden = true
  el.hero.hidden = true
  el.input.readOnly = false
  el.input.value = ''
  hideError()
}

function showBookView() {
  el.hero.hidden = true
  el.doc.hidden = true
  el.shelf.hidden = true
  el.subsView.hidden = true
  el.footer.hidden = true
  el.bookView.hidden = false
  window.scrollTo({ top: 0, behavior: 'instant' })
  scheduleReadingProgress()
}

async function openBook(id) {
  closeWordCard()
  let meta = state.books.find((b) => b.id === id)
  if (!meta) {
    try {
      meta = (await listBooks()).find((b) => b.id === id)
    } catch {}
  }
  if (!meta) {
    toast('找不到这本电子书')
    return
  }
  if (state.book) await closeBookView({ toShelf: false })
  leaveDocForBook()
  el.bookStage.classList.remove('is-scrolled')

  const token = ++bookToken
  const view = document.createElement('foliate-view')
  view.id = 'book-view'
  view.setAttribute('aria-label', '电子书正文')
  view.addEventListener('load', (e) => {
    const doc = e.detail?.doc
    if (!doc) return
    attachBookWordLookup(doc)
    if (state.book?.view === view) updateBookChapter(doc, e.detail?.index ?? -1)
  })
  view.addEventListener('relocate', onBookRelocate)
  el.bookStage.append(view)

  stopBookPlayback(false)
  state.bookChapter = { doc: null, lines: [], index: -1 }
  state.book = {
    id,
    meta,
    view,
    opening: true,
    tocItem: null,
    cfi: meta.progress?.cfi || '',
    lastFraction: Number(meta.progress?.fraction) || 0,
    section: null,
    advancing: false,
  }
  applyReadingPrefs()
  el.bookTitle.textContent = bookLabel(meta)
  el.bookMeta.textContent = bookMetaLine(meta)
  el.bookSource.textContent = meta.name || ''
  el.bookTocBtn.hidden = true
  el.bookTocCount.textContent = ''
  el.bookPrev.disabled = true
  el.bookNext.disabled = true
  el.bookPlay.disabled = true
  el.bookClassifyBtn.disabled = true
  if (el.bookChatBtn) el.bookChatBtn.disabled = true
  el.bookClassifyBadge.hidden = true
  el.bookClassifyBadge.textContent = '0'
  el.bookStatus.textContent = '正在打开…'
  updateBookPlayUI()
  el.bookProgress.value = String(state.book.lastFraction)
  el.bookPercent.textContent = Math.round(state.book.lastFraction * 100) + '%'
  el.bookLoading.hidden = false
  el.bookLoading.textContent = '正在打开…'
  showBookView()
  document.title = `${bookLabel(meta)} · 拾页`
  try {
    history.replaceState(null, '', '?book=' + encodeURIComponent(id))
  } catch {}

  try {
    const buffer = await getBookBuffer(id)
    if (!buffer) throw new Error('找不到电子书文件')
    const { makeBook } = await loadFoliate()
    if (token !== bookToken || !state.book) return
    el.bookLoading.textContent = '正在排版…'
    const file = new File([buffer], meta.name || 'book.epub', { type: bookMime(meta.format) })
    await view.open(file)
    if (token !== bookToken || !state.book) return
    attachBookSanitizer(view.book)
    if (!meta.cover) {
      extractBookCover(view.book)
        .then((cover) => {
          if (!cover) return
          updateBook(id, { cover }).catch(() => {})
          const item = state.books.find((b) => b.id === id)
          if (item) item.cover = cover
          if (state.book?.id === id) state.book.meta = { ...state.book.meta, cover }
        })
        .catch(() => {})
    }
    // Reflowable books read top-to-bottom like the article view (foliate's scrolled flow), so the
    // text scrolls vertically instead of flipping columns. Fixed-layout books (comics) keep pages.
    const renderer = view.renderer
    if (renderer && !view.isFixedLayout && 'scrolled' in renderer) {
      renderer.setAttribute('flow', 'scrolled')
      renderer.setAttribute('animated', '')
      el.bookStage.classList.add('is-scrolled')
      renderer.addEventListener('scroll', onBookScroll)
    } else {
      el.bookStage.classList.remove('is-scrolled')
    }
    try {
      view.renderer?.setStyles?.(bookCss())
    } catch {}
    const book = view.book
    const title = formatBookTitle(book?.metadata?.title, bookLabel(meta))
    const author = formatBookAuthor(book?.metadata?.author) || meta.author || ''
    state.book.meta = { ...meta, title, author }
    el.bookTitle.textContent = title
    el.bookMeta.textContent = bookMetaLine({ ...meta, author })
    const toc = Array.isArray(book?.toc) ? book.toc : []
    state.bookToc = toc
    el.bookTocBtn.hidden = toc.length === 0
    el.bookTocCount.textContent = toc.length ? String(countTocItems(toc)) : ''

    const saved = meta.progress?.cfi || (Number(meta.progress?.fraction) > 0 ? { fraction: Number(meta.progress.fraction) } : null)
    let inited = false
    if (saved) {
      try {
        await view.init({ lastLocation: saved })
        inited = true
      } catch {}
    }
    if (!inited) {
      try {
        await view.init({ showTextStart: true })
      } catch {}
    }
    if (token !== bookToken || !state.book) return
    state.book.opening = false
    el.bookLoading.hidden = true
    el.bookPrev.disabled = false
    el.bookNext.disabled = false
    el.bookTitle.focus({ preventScroll: true })
    if (title !== meta.title || author !== meta.author) {
      updateBook(id, { title, author }).catch(() => {})
      const item = state.books.find((b) => b.id === id)
      if (item) {
        item.title = title
        item.author = author
      }
    }
    updateBook(id, { lastOpenedAt: Date.now() }).catch(() => {})
  } catch (e) {
    if (token !== bookToken) return
    try {
      view.close?.()
    } catch {}
    view.remove()
    state.book = null
    state.bookChapter = { doc: null, lines: [], index: -1 }
    el.bookStage.classList.remove('is-scrolled')
    el.bookPlay.disabled = true
    el.bookClassifyBtn.disabled = true
    if (el.bookChatBtn) el.bookChatBtn.disabled = true
    el.bookStatus.textContent = ''
    updateBookPlayUI()
    el.bookLoading.hidden = false
    el.bookLoading.textContent = `无法打开这本电子书：${e?.message || '文件格式不受支持'}`
    toast('无法打开这本电子书')
  }
}

function onBookScroll() {
  if (bookScrollRaf) return
  bookScrollRaf = requestAnimationFrame(() => {
    bookScrollRaf = 0
    const b = state.book
    if (!b || b.opening) return
    if (state.word && isWordCardOpen() && !state.word.manual) positionWordCard()
    const view = b.view
    const r = view?.renderer
    if (!r?.scrolled) return
    // foliate only emits `relocate` 250ms after scrolling stops (and swallows the first batch after
    // navigation), so the bar would lag behind the text. Compute the fraction from the live scroll
    // position instead; `relocate` still handles CFI and saving.
    const index = r.getContents?.()[0]?.index
    const fracs = view.getSectionFractions?.() || []
    if (index != null && fracs.length > index + 1 && r.viewSize > 0) {
      const inSection = Math.max(0, Math.min(1, r.start / r.viewSize))
      const pct = Math.max(0, Math.min(1, fracs[index] + (fracs[index + 1] - fracs[index]) * inSection))
      b.lastFraction = pct
      el.bookProgress.value = String(pct)
      el.bookPercent.textContent = Math.round(pct * 100) + '%'
      scheduleReadingProgress()
    }
    maybeAdvanceBook()
  })
}

let bookScrollRaf = 0

// Scrolled e-books keep loading the next chapter as the reader nears the bottom, so a book reads
// like a long article. Chapters shorter than one screen are left to the next button / TOC.
function maybeAdvanceBook() {
  const b = state.book
  if (!b || b.opening || b.advancing) return
  const view = b.view
  const r = view?.renderer
  if (!r || !r.scrolled) return
  const contents = r.getContents?.() || []
  const index = contents[0]?.index
  const last = (view.book?.sections?.length || 1) - 1
  if (index == null || index >= last) return
  const viewH = r.size
  const contentH = r.viewSize
  if (!viewH || !contentH || contentH <= viewH + 80) return
  if (contentH - r.end > 160) return
  b.advancing = true
  Promise.resolve(view.next?.())
    .catch(() => {})
    .finally(() => {
      setTimeout(() => {
        if (state.book === b) b.advancing = false
      }, 400)
    })
}

function onBookRelocate(e) {
  const b = state.book
  if (!b || !e.detail) return
  const pct = Math.max(0, Math.min(1, Number(e.detail.fraction) || 0))
  b.lastFraction = pct
  b.cfi = e.detail.cfi || ''
  b.tocItem = e.detail.tocItem || null
  const section = e.detail.section?.current
  const sectionChanged = section != null && b.section != null && section !== b.section
  if (section != null) b.section = section
  if (state.word) {
    if (sectionChanged) closeWordCard()
    else if (!state.word.manual) positionWordCard()
  }
  el.bookProgress.value = String(pct)
  el.bookPercent.textContent = Math.round(pct * 100) + '%'
  if (!state.bookPlay.playing) updateBookStatus()
  scheduleBookSave()
  scheduleReadingProgress()
  const reason = e.detail.reason
  if (!sectionChanged && (reason === 'scroll' || reason == null)) maybeAdvanceBook()
}

function scheduleBookSave() {
  clearTimeout(bookSaveTimer)
  bookSaveTimer = setTimeout(() => {
    saveBookProgress().catch(() => {})
  }, 500)
}

async function saveBookProgress() {
  const b = state.book
  if (!b || b.opening || !b.view?.book) return
  const progress = {
    cfi: b.cfi || '',
    fraction: b.lastFraction || 0,
    label: b.tocItem?.label || '',
    at: Date.now(),
  }
  b.meta = { ...b.meta, progress, lastOpenedAt: Date.now() }
  const item = state.books.find((x) => x.id === b.id)
  if (item) {
    item.progress = progress
    item.lastOpenedAt = Date.now()
  }
  await updateBook(b.id, { progress, lastOpenedAt: Date.now() })
}

async function closeBookView({ toShelf = false } = {}) {
  const b = state.book
  bookToken++
  clearTimeout(bookSaveTimer)
  if (b && !b.opening) {
    try {
      await saveBookProgress()
    } catch {}
  }
  closeWordCard()
  closeAaPanel()
  setFocus(false, false)
  stopBookPlayback(false)
  closeVoiceMenu()
  if (el.classifyDialog.open) el.classifyDialog.close()
  if (el.bookTocDialog.open) el.bookTocDialog.close()
  if (b?.view) {
    try {
      b.view.close?.()
    } catch {}
    b.view.remove?.()
  }
  state.book = null
  state.bookToc = []
  state.bookChapter = { doc: null, lines: [], index: -1 }
  resetClassify()
  syncClassifySourceUI()
  el.bookPlay.disabled = true
  el.bookClassifyBtn.disabled = true
  if (el.bookChatBtn) el.bookChatBtn.disabled = true
  el.bookStatus.textContent = ''
  updateBookPlayUI()
  el.bookView.hidden = true
  el.bookStage.classList.remove('is-scrolled')
  el.doc.hidden = true
  el.hero.hidden = true
  el.footer.hidden = true
  document.title = '拾页 Shiyé · 把链接读成双语有声文档'
  try {
    history.replaceState(null, '', location.pathname)
  } catch {}
  window.scrollTo({ top: 0, behavior: 'instant' })
  syncAaPanel()
  scheduleReadingProgress()
  if (toShelf) {
    await openBooks()
    return
  }
  el.shelf.hidden = true
  el.subsView.hidden = true
  el.hero.hidden = false
  el.footer.hidden = false
}

function openBookToc() {
  const b = state.book
  if (!b || !state.bookToc.length) return
  closeWordCard()
  el.bookTocSub.textContent = `${bookLabel(b.meta)} · ${countTocItems(state.bookToc)} 章`
  el.bookTocList.replaceChildren(
    ...flattenToc(state.bookToc).map(({ item, depth }) => {
      const li = document.createElement('li')
      li.className = 'nav-item'
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'nav-open'
      btn.dataset.bookToc = item.href || item.label || ''
      btn.style.setProperty('--nav-depth', String(Math.min(3, depth)))
      btn.textContent = item.label || item.href || ''
      if (b.tocItem && (item.id === b.tocItem.id || (item.href && item.href === b.tocItem.href))) {
        btn.classList.add('is-current')
        btn.setAttribute('aria-current', 'page')
      }
      li.append(btn)
      return li
    }),
  )
  el.bookTocEmpty.hidden = state.bookToc.length > 0
  if (!el.bookTocDialog.open) el.bookTocDialog.showModal()
  el.bookTocList.querySelector('.is-current')?.scrollIntoView({ block: 'center' })
}

function onBookTocClick(e) {
  const btn = e.target.closest?.('[data-book-toc]')
  if (!btn || !state.book?.view) return
  const target = btn.dataset.bookToc
  el.bookTocDialog.close()
  state.book.view.goTo(target).catch(() => {})
}

function wordRangeAtInDoc(doc, x, y) {
  return rangeHitFromPoint(doc, x, y)
}

function attachBookWordLookup(doc) {
  if (!doc || BOOK_DOCS.has(doc)) return
  BOOK_DOCS.add(doc)
  const press = { timer: null, start: null, touchStart: null, touchTimer: null, longPressedAt: 0 }
  const cancelPress = () => {
    clearTimeout(press.timer)
    press.timer = null
    press.start = null
  }
  const cancelTouch = () => {
    clearTimeout(press.touchTimer)
    press.touchTimer = null
    press.touchStart = null
  }
  const startPress = (x, y) => {
    if (!wordRangeAtInDoc(doc, x, y)) return
    press.start = { x, y }
    clearTimeout(press.timer)
    press.timer = setTimeout(() => {
      press.timer = null
      press.longPressedAt = Date.now()
      suppressClickUntil = Date.now() + 800
      if (!press.start) return
      const hit = wordRangeAtInDoc(doc, press.start.x, press.start.y)
      if (hit) openBookWord(hit)
    }, 420)
  }
  const handleTap = (x, y, target, fromTouch = false) => {
    if (target?.closest?.('a[href]')) return
    const sel = doc.getSelection?.()
    if (sel && !sel.isCollapsed && String(sel).trim().length > 1) return
    if (fromTouch) suppressClickUntil = Date.now() + 500
    const hit = wordRangeAtInDoc(doc, x, y)
    if (!hit) {
      const hadCard = Boolean(state.word)
      if (state.word) closeWordCard()
      if (hadCard) return
      // Edge taps turn the page, like tapping the margin of a paper book. This makes the reading
      // stage itself a page turner on phones, where the prev/next bar is far from the thumb.
      const width = doc.documentElement?.clientWidth || doc.body?.clientWidth || 0
      const view = state.book?.view
      if (!width || !view || state.book?.opening) return
      // Scrolled books have no pages to turn; taps only dismiss the word card.
      if (view.renderer?.scrolled) return
      const rel = x / width
      if (rel < 0.2) view.goLeft?.()
      else if (rel > 0.8) view.goRight?.()
      return
    }
    openBookWord(hit)
  }
  doc.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return
    startPress(e.clientX, e.clientY)
  })
  doc.addEventListener('pointermove', (e) => {
    if (!press.timer || !press.start) return
    if (Math.abs(e.clientX - press.start.x) > 10 || Math.abs(e.clientY - press.start.y) > 10) cancelPress()
  })
  doc.addEventListener('pointerup', cancelPress)
  doc.addEventListener('pointercancel', cancelPress)
  // iOS Safari inside a sandboxed iframe: keep a plain touch path for both long-press and tap so a word
  // still opens its card when pointer/click events are missing or swallowed by the paginator.
  doc.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return
    const t = e.changedTouches[0]
    if (!t) return
    cancelTouch()
    press.touchStart = { x: t.clientX, y: t.clientY, at: Date.now() }
    if (!press.timer) {
      press.touchTimer = setTimeout(() => {
        press.touchTimer = null
        press.longPressedAt = Date.now()
        if (!press.touchStart) return
        if (!wordRangeAtInDoc(doc, press.touchStart.x, press.touchStart.y)) return
        suppressClickUntil = Date.now() + 800
        const hit = wordRangeAtInDoc(doc, press.touchStart.x, press.touchStart.y)
        if (hit) openBookWord(hit)
      }, 420)
    }
  }, { passive: true })
  doc.addEventListener('touchmove', (e) => {
    const t = e.changedTouches[0]
    if (!t || !press.touchStart) return
    if (Math.abs(t.clientX - press.touchStart.x) > 10 || Math.abs(t.clientY - press.touchStart.y) > 10) {
      cancelTouch()
      cancelPress()
    }
  }, { passive: true })
  doc.addEventListener('touchend', (e) => {
    const start = press.touchStart
    const wasLong = Date.now() - press.longPressedAt < 1200
    cancelTouch()
    cancelPress()
    if (wasLong || !start) return
    const t = e.changedTouches[0]
    if (!t) return
    if (Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10) return
    if (Date.now() - start.at > 600) return
    handleTap(t.clientX, t.clientY, e.target, true)
  })
  doc.addEventListener('contextmenu', (e) => {
    if (matchMedia('(hover: none)').matches && wordRangeAtInDoc(doc, e.clientX, e.clientY)) e.preventDefault()
  })
  doc.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) return
    handleTap(e.clientX, e.clientY, e.target)
  })
}

function openBookWord(hit) {
  const block =
    hit.node.parentElement?.closest?.('p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, dd, dt, figcaption, pre, div') ||
    hit.node.parentElement
  const full = (block?.textContent || hit.node.textContent || '').replace(/\s+/g, ' ').trim()
  let context = full
  if (context.length > 360) {
    const idx = context.toLowerCase().indexOf(hit.word.toLowerCase())
    const start = Math.max(0, idx - 140)
    context = (start > 0 ? '…' : '') + context.slice(start, start + 320) + (start + 320 < context.length ? '…' : '')
  }
  openWordCard(hit, { textContent: context })
}

async function maybeOpenBookFromQuery() {
  const id = new URLSearchParams(location.search).get('book')
  if (!id) return
  try {
    const books = await listBooks()
    if (books.some((b) => b.id === id)) await openBook(id)
  } catch {}
}
