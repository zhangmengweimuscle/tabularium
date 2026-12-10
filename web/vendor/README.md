# vendored assets

| 目录 | 版本 | 来源 |
|---|---|---|
| `codemirror/` | 5.58.2 | 本机 Anaconda `nbclassic` 自带的 CodeMirror 发行包（MIT） |
| `marked/` | 4.3.0 | 本机 `Blog/blogdemo/node_modules/marked/marked.min.js`（MIT） |
| `dompurify/` | 2.4.5 | 本机 `Blog/blogdemo/node_modules/dompurify/dist/purify.min.js`（Apache-2.0 / MPL-2.0） |

只保留了编辑器需要的 lib、mode、addon 文件；没有外网 CDN 依赖，内网离线可用。
许可摘要见根目录 `THIRD-PARTY.md`。
