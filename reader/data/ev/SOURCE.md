# 离线词典数据（english-vocabulary）

- 来源：<https://github.com/KyleBing/english-vocabulary>（默认分支 `master`，提交 `731240a848dca14e2cf17510f384312b788863c1`，2026-11-08）
- 许可：BSD 3-Clause License，Copyright (c) 2022-2026, KyleBing，原文见同目录 `LICENSE`
- 下载日期：2026-12-28
- 上游说明：同目录 `UPSTREAM-README.md`（原样复制）

## 原始文件（`raw/`）

`raw/<词库>.jsonl` 是上游 `full_line_jsonl/sentence/正序/` 下 7 个词库的原样拷贝（一词一行 JSON，含音标、词性释义、短语、例句）：

| 文件 | 行数 | 大小 |
| --- | ---: | ---: |
| `初中.jsonl` | 3,223 | 4.1 MB |
| `高中.jsonl` | 6,008 | 6.4 MB |
| `四级.jsonl` | 7,508 | 7.4 MB |
| `六级.jsonl` | 5,651 | 4.3 MB |
| `考研.jsonl` | 9,602 | 8.6 MB |
| `托福.jsonl` | 13,477 | 9.8 MB |
| `SAT.jsonl` | 8,887 | 5.0 MB |
| 合计 | 54,356 | 45.6 MB |

上游同一词条在每个词库里出现两次（两套来源变体），多个词库收录的单词也会重复；音标写法、释义繁简、例句各不相同，个别条目还有错位。

## 拾页的清洗（`reader/scripts/build-ev-dict.mjs` → `dict.json`，原始文件不动）

1. 合并 7 个词库中同一个单词的所有副本（小写归并）。
2. 释义去空白、统一中文标点、去掉 `[run-run, running]` 这类词形提示与 `n.` 前缀，只保留含中文的义项，剔除 `(Allot)人名；…` 这类专名噪声；复合词性（`n&v`、`vt`…）归到单个词性。
3. 统计每个「词性 + 释义」在多少副本里出现：只保留主要副本带有的词性或至少两份副本一致的词性（最多 4 条），同一词性取支持最多的释义。
4. 音标取出现最多的美式 / 英式写法，`'`、`,`、`:` 换成 IPA 的 `ˈ`、`ˌ`、`ː`，去掉 `;` / `, ` 之后的异读。
5. 例句按英文去重，优先完整句子、包含该词（含常见屈折）的句子，每词最多 8 条；短语按出现次数、长度取前 8 条。
6. 结果：**14,617 个单词**（54,356 行 → 14,617 个唯一单词），其中 13,546 个带例句（31,284 条）、7,866 个带短语（37,162 条），`dict.json` 约 7.7 MB。

重新生成：`node reader/scripts/build-ev-dict.mjs`（读取 `raw/`，覆盖写入 `dict.json`）。

## 运行时

`reader/lib/dict.js` 启动时把 `dict.json` 读入内存；`/api/word` 与 `/api/examples` 先查离线词典（含规则式屈折还原，如 `discussed → discuss`、`divided → divide`），查不到或词典例句用完才回落到 Hunyuan-MT / 对话模型。
