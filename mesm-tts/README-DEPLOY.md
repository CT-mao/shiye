# mesm-tts 本地部署

> **仓库说明**：`web/` 整包与 `voices.json`（约 71 MB）不随本仓库提交，克隆或 CI 构建时先运行
> `node mesm-tts/fetch-web.mjs`（按 `web-files.json` 的清单从 Hugging Face 下载，失败自动回退 `hf-mirror.com`，并校验文件大小）。
> 下面关于“已放在本目录”“当前已在后台运行”的描述是作者本机的状态。

来源：https://huggingface.co/mesmertech/mesm-tts （本机直连 HF 超时，全部文件经 `hf-mirror.com` 拉取）
模型卡里的 `web/` 整包（592 个文件，约 71 MB，含 10 个音色、Heart v3 三代模型、pdn v3 WASM 引擎、PLX2 前端、v2 兼容引擎与词典分片）已放在本目录。

## 启动 / 停止

```powershell
cd D:\html解析\mesm-tts
node server.mjs --port 8080            # 默认 0.0.0.0，可加 --host 127.0.0.1
```

当前已在后台运行（端口 8080）。停止：结束对应 `node server.mjs` 进程即可。

> 端口说明：8787/8788 等在本机被 Windows 保留端口段占用（EACCES），所以用 8080。

## 访问地址

| 地址 | 说明 |
| --- | --- |
| http://localhost:8080/ | 302 跳到官方 10 音色演示页 |
| http://localhost:8080/web/demo.html | 官方演示：10 个音色，浏览器内 WASM 流式合成，可下载 WAV |
| http://localhost:8080/web/v3/example.html | 极简 Heart v3 示例（v3 / v4 / v2g+） |
| http://172.30.112.18:8080/web/demo.html | 局域网访问（Windows 防火墙需放行 node） |
| http://localhost:8080/api/voices | 音色列表 |
| http://localhost:8080/api/tts | 服务端合成 API，返回 24 kHz 单声道 16-bit WAV |

## TTS API

```powershell
# GET
curl.exe -o hello.wav "http://localhost:8080/api/tts?text=Hello%20from%20mesm-tts&voice=heart&model=v3&speed=1"

# POST JSON
curl.exe -o edwin.wav -X POST http://localhost:8080/api/tts -H "content-type: application/json" -d "{\"text\":\"Good evening. Shall we begin?\",\"voice\":\"edwin\"}"
```

参数：

- `text`（必填，≤ 20000 字符）
- `voice`：`heart` `wren` `everly` `hadley` `bryony` `maeve` `miles` `trevor` `edwin` `hugh`，默认 `heart`
- `model`（仅 heart）：`v3`（默认）/ `v4` / `v2g_v3`（v3 引擎），或旧的 `v2f_lite` / `v2f` / `v2g`
- `speed`：0.5–2，默认 1
- `download=1`：加 `Content-Disposition: attachment`

响应头带 `x-audio-seconds`、`x-synth-ms`、`x-realtime-factor`、`x-load-ms`、`x-engine-build`。
引擎按 voice/model 缓存（LRU 3 个）。错误返回 400 + `{"error": "..."}`。

## 实测（本机 Node 24 / Chrome headless 159）

| 场景 | 结果 |
| --- | --- |
| 无头 Chrome 打开 demo.html，Heart v3 | 98 ms 就绪，9.7 s 语音合成 21 ms = **472× 实时**，首音 15 ms，WAV 464 KB |
| 切到 Edwin（Phonon 音色，pv 引擎） | 321 ms 就绪，9.2 s 语音 342 ms = **27× 实时**，首音 75 ms |
| 切到 Heart v4 | 39 ms 就绪，9.5 s 语音 12 ms = **814× 实时**，首音 10 ms |
| API POST heart/v3 | 4.58 s 音频，合成 43 ms（106×），冷加载 58 ms |
| API POST edwin | 3.01 s 音频，合成 230 ms（13×），冷加载 148 ms |
| API POST heart/v2g（旧引擎） | 2.92 s 音频，合成 64 ms（46×） |

（这台机器比模型卡里的 i7-14700K 慢不少，但 v3 系列仍在几百倍实时。）

## 对上游文件做过的本地修改（仅 Windows 路径兼容）

上游在 Node 下用 `decodeURIComponent(new URL(...).pathname)` 读文件，Windows 上得到 `/D:/...` 会报 `ENOENT: D:\D:\...`。只改了这些行（浏览器路径不受影响）：

- `web/v3/paradee.mjs`、`web/pv/pv.mjs`、`web/v2/paradee.mjs`：`file:` URL → 去掉前导 `/`
- `web/v3/engine/pdn.mjs`、`web/pv/engine/pdn.mjs`、`web/v2/engine/pdn.mjs`：wasm 路径同样处理
- 其余文件与上游逐字节一致（592 个文件仅这 5 个被改）

## 目录

- `server.mjs` — 静态站点 + TTS API（零依赖）
- `test-server.mjs` — API/静态资源冒烟测试（`node test-server.mjs`）
- `tests/browser-demo-test.mjs` — 独立无头 Chrome（9444 端口、独立 profile）跑官方 demo 的端到端测试
- `fetch-mesm.mjs` / `fetch-rest.mjs` — 从 hf-mirror 拉取文件的脚本（限流时会 429，已降并发重试补齐）
- `patch-win.cjs` — 上述 Windows 路径补丁脚本
- `out/` — 本地合成的 WAV 样例（`hello-v3.wav`、`evening-edwin.wav`、`api-*.wav` 等）
- `web/`、`voices.json` — 上游前端包原样

## 已知限制

- 仅英文（美式音素，UK 音色也是）；单次调用 ≤ 512 音素（约 25 s），长文本自动按句切分。
- 稀有词（约 3.5%）需要 eSpeak NG 兜底：浏览器里 `web/espeak.mjs` 会从 jsDelivr 加载（国内可能失败）；服务端 API 用直通兜底，不加载 eSpeak，遇到生僻词可能读不准。
- 不保证逐位可复现（模型带随机噪声）。
