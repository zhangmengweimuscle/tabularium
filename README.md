# Tabularium · 提数归档台

![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-4b5563)
![Chrome](https://img.shields.io/badge/Chrome-90%2B-4285f4)
![License](https://img.shields.io/badge/license-MIT-2f6f4e)

> 把每一次取数，都留在该留的地方。

Tabularium 是一个面向 Windows 的离线数据提取脚本编辑器：用 Markdown 记录需求、嵌 SQL、按年份 / 项目归档，同时提供全文搜索、表引用、字段联想、双屏编辑、本地历史和每周留痕。

它不连接数据库，不上传文件，不需要账号。默认以单文件便携 exe 运行，所有数据都在本机。

<p align="center">
  <img src="docs/shots/welcome-075.png" alt="Tabularium 欢迎页" width="900">
</p>

## 适合谁

- 经常写长 SQL、需要把需求 / 口径 / 结论和脚本放在同一篇 Markdown 里的人
- 按「年份 / 项目」保存取数记录，需要快速翻旧案例的人
- 在内网 / 离线环境工作，不希望把业务内容上传到在线笔记或 AI 工具的人
- 想要一个比记事本更懂 SQL、又比 IDE 更轻的 Windows 工具的人

## 功能

### 编辑与阅读

- Markdown / SQL 高亮，GBase 9.5、Oracle、MySQL、GaussDB 四方言
- 即时渲染 Markdown：标题、加粗、链接、任务框、表格、Mermaid 图表
- 4 个空格缩进，Tab / Shift+Tab、代码片段、SQL 格式化统一
- SQL 片段可编辑：新增 / 修改 / 删除，支持自定义 LOAD 等命令
- 完整预览、结构大纲、双文件分屏、顶部标签横向滚动
- `Alt+/` 智能联想：SQL 语法 → 本地标识符 → 表名 → 字段
- 双击 / 选中一个词，全文同词高亮；`Ctrl+Shift+L` 选中全部
- 缩略图、专注模式、打字机模式、括号配色、行书签

### 归档与查找

- 自选工作区，按「年 → 项目 → 文件」浏览
- 全工作区搜索，支持标签 / 状态 / 方言 / 年份 / 项目 / 路径过滤
- 跨文件表引用索引，支持 `TABLE.COLUMN` 字段级反查
- 本地历史快照、差异对比、回收站恢复
- 文件归档、项目文件夹、front-matter 向导
- 本周留痕 / 周报：保存、文件、行数、Top 表名 / 标签 / 搜索

### 工具与集成

- 本地任务面板：导入 `.vscode/tasks.json`，运行 VSS 拉取
- 任务快照、变更清单、单文件恢复、整目录回滚
- VSS 凭据用 Windows DPAPI 保存，只存密文
- 收藏夹：搜索、标签、方向键选择；用系统默认 Chrome 配置打开，复用现有登录态
- DBLINK 速查：`data/dblink.md` 手工维护，F1 按 Markdown 渲染；`Alt+D` 快速插入 `@dblink`
- SQL 模板本地编辑：`data/sql-snippets.json`
- 可选资料阅读（Repertorium）：按文件名归集、同时搜索正文和文件名的缩进搜索，固定资料库/目录、规范 Markdown 阅读、资料内跳转与本地阅读现场；默认关闭，不主动启动外部程序
- Markdown / Mermaid 语法速查 `F1`

## 截图

<table>
  <tr>
    <td width="50%">
      <img src="docs/shots/preview-074.png" alt="Markdown 完整预览">
      <br><sub>近全屏 Markdown 预览，正文最大 1040px</sub>
    </td>
    <td width="50%">
      <img src="docs/shots/outline-074.png" alt="结构大纲">
      <br><sub>标题 / SQL 块共用结构大纲</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/shots/hint-palette-079.png" alt="Alt+/ 智能联想">
      <br><sub>Alt+/ 智能联想，输入 FH 19 锁定项目号</sub>
    </td>
    <td width="50%">
      <img src="docs/shots/minimap-dark-079.png" alt="暗色缩略图">
      <br><sub>暗色缩略图跟随正文配色</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="docs/shots/m4-weekly.png" alt="本周留痕">
      <br><sub>本周留痕：保存、文件、行数、Top 表名 / 标签 / 常用搜索</sub>
    </td>
  </tr>
</table>

## 快速开始

### 直接使用

1. 在 [Releases](../../releases/latest) 下载 `Tabularium_*.zip` 或 `Tabularium.exe`
2. 解压到任意本地目录
3. 双击 `Tabularium.exe`
4. 首次启动选择工作区；之后会恢复上次打开的标签和位置

`data/` 会生成在 exe 旁边，保存配置、历史、索引和日志。升级时保留 `data/` 即可。

> 目标环境：Windows 10/11 x64，Chrome 90+。应用会以 Chrome 独立窗口运行，只监听 `127.0.0.1`。

### 可选接入 Repertorium 资料阅读

Repertorium 是与 Tabularium 配套的可选本机分析台，不是启动依赖。没有启用时，Tabularium 的原编辑、搜索、任务和周报完全照常，也不会向它发请求。

1. 先启动 Repertorium（它会写出 `repertorium-data/runtime.json`）。
2. 在 Tabularium 按 `Ctrl+Shift+P` → **资料阅读：接入设置（Repertorium）**。
3. 选择或填入 `runtime.json` 的路径；如果要自动联动，再手工选择 `Repertorium.exe` 程序路径。点「测试连接」，看到 Repertorium 版本、API 版本和资料数。
4. 点「保存并启用」。之后按 `Alt+R` 进入资料阅读；`Alt+Q` 搜索正文和文件名，`Alt+O` 展开/收起阅读目录。

启用后默认勾选「自动联动启动 Repertorium」：在接入设置中手工选择 `Repertorium.exe` 程序路径；进入资料库时若服务未运行，Tabularium 只会启动这个路径，并用 `--data-dir "<runtime.json 所在目录>" --no-browser` 保持同一资料库，等健康检查通过后自动重连。可在接入设置取消勾选，取消后需手动启动 Repertorium，再点资料库工具条的「重连」。Tabularium 不会自动搜索未知 exe、不会安装 Repertorium，也不会修改它的数据。

只保存发现文件路径，不保存 Repertorium 令牌；令牌每次连接从 `runtime.json` 重读。所有接口和图片都由 Tabularium 的 Python 后端通过 `/api/repertorium/...` 代理。阅读状态和接入配置保存在 `data/repertorium.json`，升级时保留 `data/` 即可。阅读时 `Ctrl+F` 只查找当前资料，`↑↓` 前后跳转，`Esc` 关闭并清除高亮。

长资料（超过 5 万字）会自动启用块级屏外跳过布局、锚点索引和可取消的搜索请求；600 页级 DOC 若仍感到卡顿，请把对应资料交给开发会话做进一步分页/虚拟滚动验收。

多字段表格（8 列及以上，例如 20 个字段的 ET）会自动启用「宽表」模式：阅读区取消 880px 上限并缩小左右留白，首列固定，列间距和最小列宽收紧，长单元格强制换行；表格可按住拖动横向查看，工具栏「宽表」按钮也可手动开启或关闭展宽。`Alt+O` 收起目录、专注或全屏可进一步增加可用宽度。

`Alt+Q` 由 Repertorium 返回正文命中，再由 Tabularium 补充文件名/标题命中：即使正文没有出现关键词，也能按文件名找到资料；命中组排在前面，组内标「文件名/标题」并高亮关键词，点击直接打开。

资料搜索格式筛选包含 `MHTML`（`format=mhtml`，适配 Repertorium 0.2.3 的 `.mht/.mhtml` 归档网页）。

欢迎页、编辑器、资料阅读同一时刻只显示一个：资料阅读中打开欢迎页会暂存阅读现场，关闭欢迎页（返回按钮或 Esc）回到阅读；欢迎页中打开资料阅读，关闭阅读后回到欢迎页。关闭任意一个不会连带关闭另一个。右上角资料阅读使用独立的带书签图标，与欢迎页书本图标区分。

资料阅读正文左侧带块级行号；每张表格首列显示源行号（读取表格元数据 `origin_row` 校正）；右侧缩略图和编辑器使用同一套画法：按真实 Markdown 文字行绘制、2 设备像素行高、120 设备像素宽、相同深/浅底色和视口框，可点击、按住拖动或在缩略图上滚轮跳转。缩略图在搜索/空态隐藏，窄屏（≤900px）与编辑器一样隐藏；宽表模式下行号列和原第一列都固定。

缩略图视口用 `requestAnimationFrame` 逐帧跟随正文滚动/滚轮，不再等待 160ms 的阅读状态防抖；拖动缩略图滑块、正文滚轮和缩略图上的滚轮都会立即同步视口框。

资料缩略图和编辑器缩略图现在真正共用同一套实现：`minimapPrepareSurface`（120 设备像素宽/2 设备像素行高/深色浅色底色）、`minimapDrawTokenLine`（真实文字按宽度缩放着色）、`minimapPlaceViewport`（可见行视口框）。资料侧内容来自渲染后正文的真实文字行（标题、自动换行的段落、列表项、表格行、代码行），不再是稀疏的原始 Markdown 行；主题切换后两处缩略图同步重绘。

### 从源码运行

```powershell
python --version   # Python 3.11+
python tabularium.py --port 7788
```

### 构建便携 exe

```powershell
pip install pyinstaller==6.11.1
powershell -ExecutionPolicy Bypass -File tools\build_exe.ps1
```

产物为 `dist\Tabularium.exe`，单文件、无控制台。

## 快捷键

| 操作 | 快捷键 |
|---|---|
| 保存 | `Ctrl+S` |
| 快速打开 | `Ctrl+P` |
| 命令面板 | `Ctrl+Shift+P` |
| 查找 / 替换 | `Ctrl+F` / `Ctrl+H` |
| 工作区搜索 | `Ctrl+Shift+F` |
| 智能联想 | `Alt+/` |
| 切换文档 | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| 选中同词全部 | `Ctrl+Shift+L` |
| 下方 / 上方插入行 | `Ctrl+Enter` / `Ctrl+Shift+Enter` |
| 双文件分屏 | `Ctrl+\` |
| 收藏夹 | `Alt+B` |
| 插入 DBLINK | `Alt+D` |
| 资料阅读 / 返回脚本（需启用） | `Alt+R` |
| 资料搜索：正文 + 文件名（仅阅读模式） | `Alt+Q` |
| 展开 / 收起阅读目录（仅阅读模式） | `Alt+O` |
| 查找当前资料（仅阅读模式） | `Ctrl+F` |
| 语法速查 | `F1` |

## 数据与隐私

- 只监听本机 `127.0.0.1`，使用随机 token 和 Host / Origin 校验
- 不上传文件，不请求在线模型，不依赖云服务
- 收藏夹和 DBLINK 也不写浏览器 profile；DBLINK 只存在 `data/dblink.md`
- 任务、历史、索引、配置都在 `data/`，可直接备份或迁移
- Repertorium 接入是可选的：默认关闭；只保存发现文件路径，不把 Repertorium 令牌写入配置、页面、URL 或日志

## 设计文档

- [原始需求 v0.1](docs/需求-v0.1.md) · [v0.2](docs/需求-v0.2.md) · [v0.3](docs/需求-v0.3.md)
- [第三方组件与许可](THIRD-PARTY.md)
- [图标与命名说明](docs/icons/)

## 许可

Tabularium 以 MIT License 发布。内置的 CodeMirror、marked、Mermaid、DOMPurify 等第三方组件遵循各自许可，详见 [THIRD-PARTY.md](THIRD-PARTY.md)。

## 说明

Tabularium 目前面向个人 / 小团队的本地归档工作流，优先保证离线、可迁移、文件格式不被强制改变。不是数据库客户端，也不会执行 SQL；它专注于把「需求 → 脚本 → 结论 → 留痕」放在一个可检索的地方。
