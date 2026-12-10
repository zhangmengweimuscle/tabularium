# Monaco / VS Code minimap 体积与效果探针

> 目的：回答「能不能直接复用 VS Code 的 minimap」以及「exe 具体多多少」。
> 结论先说：**体积不是主要问题，约 +1.3MB；问题是 Monaco 原生 Markdown minimap 不会自动给 fenced SQL 上色。**

## 1. 实测环境

- 稳定版：Tabularium v0.5.3，`Tabularium.exe` **11,147,350 字节**
- Monaco：`monaco-editor@0.58.0`
- 测试机：Windows 10，Chrome 153（Tabularium 目标环境还有 Chrome 90，见风险）

## 2. 包体

`npm pack monaco-editor@0.58.0`：

- npm tarball：**14.7 MB**
- 解压后完整包：**80.1 MB**（含全部语言、worker、类型、source map 等，不能整包塞）
- 最小可用启动集（编辑器、Dark+、SQL 语言、editor worker、启动依赖）：**5,065,448 字节（约 5.1MB）**
- 该最小集打成 zip：约 **1.0MB**

## 3. exe 增量

在同一个 Tabularium 工程里，仅把最小 Monaco 启动资产作为 `datas` 打进 PyInstaller onefile：

| 版本 | 字节 |
|---|---:|
| 当前稳定版 v0.5.3 | 11,147,350 |
| 含 Monaco 最小资产探针 | 12,475,314 |
| 增量 | **1,327,964 字节（约 1.30MB）** |

这是**静态资产打包增量**，不是「Monaco 编辑器接进应用」的完整增量；实际还要少量加载/同步代码，预计总增量仍在 **1.3～1.6MB** 量级。  
完整语言服务（TypeScript / JSON / CSS worker 等）不必全带；SQL 主要是编辑器 worker + basic language。

## 4. 实际效果（关键）

用最小集跑了一个独立 Monaco 页面，加载同一份「Markdown 里嵌 SQL」的样例：

- Monaco 本身正常启动，minimap 正常显示
- minimap 宽度 120px，字缩略和行距确实像 VS Code
- **但 Markdown 里的 ```sql 代码块在 minimap 里仍是灰白**，没有 SQL 语法色
- 原因是 Monaco 的 Markdown tokenizer 不会自动把 fenced code 当作 SQL；要让 SQL 上色还得给 Monaco 写嵌入语言 tokenizer / 文本模型

也就是说：**直接复用 Monaco，反而会回到“黑白小字”**；当前 CodeMirror 版之所以有颜色，是因为它按 CodeMirror 的 Markdown + SQL 混合 token 自己上色。

截图：`docs/shots/monaco-minimap-probe.png`

## 5. 其他风险

- Monaco 0.58 面向现代浏览器；目标机 Chrome 90 未验证，可能用到较新的 JS / Web Worker 行为
- 要把 Monaco 作为主编辑器，不只是加 minimap：查找、书签、列编辑、SQL 补全、Mermaid、自动保存、分屏等都要迁移，工作量大
- 若只把 Monaco 当隐藏 minimap、CodeMirror 继续编辑，会同时跑两套编辑器/worker，复杂度和内存都增加，不划算

## 6. 建议

- 若只为了 minimap 颜色：**继续用当前 CodeMirror 自绘方案**，不要换 Monaco
- 若一定要 VS Code 原生 minimap：只能接受 **约 +1.3MB 体积 + 编辑器迁移 + Chrome 90 复验**；建议单独做实验 exe，不直接替换稳定版
- 稳定版和回滚版都不动：`dist/Tabularium.exe`（v0.5.3）、`dist/Tabularium_prev.exe`（v0.5.2）
