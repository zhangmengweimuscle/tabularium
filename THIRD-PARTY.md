# 第三方组件与许可

本项目以本地静态资源形式内置以下组件，未做二次分发以外的修改。

## CodeMirror 5.58.2

- 站点：https://codemirror.net/
- 版权：Copyright (C) by Marijn Haverbeke and others
- 许可：MIT
- 位置：`web/vendor/codemirror/`

## marked 4.3.0

- 站点：https://marked.js.org/
- 版权：Copyright (c) 2011-2023, Christopher Jeffrey
- 许可：MIT
- 位置：`web/vendor/marked/marked.min.js`

## DOMPurify 2.4.5

- 站点：https://github.com/cure53/DOMPurify
- 版权：Copyright 2015 Mario Heiderich, Cure53
- 许可：Apache License 2.0 或 Mozilla Public License 2.0（二选一）
- 位置：`web/vendor/dompurify/purify.min.js`

## Mermaid 9.4.3

- 站点：https://mermaid.js.org/
- 版权：Copyright (c) 2014-2022 Knut Sveidqvist and Mermaid contributors
- 许可：MIT
- 位置：`web/vendor/mermaid/mermaid.min.js`
- 说明：离线渲染 Markdown 里的 ` ```mermaid ` 图表，使用 `securityLevel: strict` 和 `htmlLabels: false`，生成的 SVG 再经 DOMPurify 消毒。

---

## MIT License（CodeMirror、marked、Mermaid）

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

DOMPurify 的完整 Apache-2.0 / MPL-2.0 文本已放在
`web/vendor/dompurify/LICENSE`，也可查看
https://github.com/cure53/DOMPurify/blob/2.4.5/LICENSE 。

各组件随包保留的完整许可文件：

- CodeMirror：`web/vendor/codemirror/LICENSE`
- marked：`web/vendor/marked/LICENSE.md`
- DOMPurify：`web/vendor/dompurify/LICENSE`
- Mermaid：`web/vendor/mermaid/LICENSE.txt`

## PyInstaller 6.11.1（仅打包工具，运行时不含）

- 站点：https://pyinstaller.org/
- 许可：GPL-2.0-or-later，带 bootloader 特殊例外；用于生成 `dist/Tabularium.exe`
- 打包命令：`tools/build_exe.ps1`
