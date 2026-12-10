# Tabularium 图标

深咖底 + 米白 2×2 书写板：右上暖陶色 = 被抽走的那条记录。词根 `tabula` 兼指「表」与「书写板」，对应 SQL 表与归档。

## 文件

| 文件 | 用途 |
|---|---|
| `tabularium.ico` | exe 图标、桌面快捷方式、任务栏（内嵌 16/20/24/32/40/48/64/128/256） |
| `tabularium-16/20/24/32/40/48/64/128/256/512/1024.png` | 网页 favicon、关于页、文档 |
| `tabularium.svg` | 矢量源，改色/改圆角改这里 |
| `preview.png` | 亮/暗背景各尺寸目视验收 |
| `zoom-32.png` | 32px 放大 8 倍的像素检查（无锯齿） |

颜色：底 `#37312B → #201C18`，板面 `#F2EAD9`，强调 `#D9783A`。

## 为什么没有锯齿

1. 16–1024 **每个尺寸单独矢量绘制**，不做「大图缩小」；小尺寸坐标对齐整像素，间隙至少 1px（16px 用 2px）。
2. 只有 4 个实心圆角方块，没有 1px 描边、没有细文字、没有阴影；圆角随尺寸同比，16px 时半径 4px。
3. ICO 内嵌 9 个尺寸，Windows 按 DPI 选择最接近的一张，不靠系统缩放。

## 重新生成

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\make_icon.ps1
python tools\pack_ico.py docs\icons\tabularium.ico docs\icons --sizes 16 20 24 32 40 48 64 128 256 --prefix tabularium-
```

> `make_icon.ps1` 需保存为 **UTF-8 with BOM**（预览图里的中文标签依赖它）；不带 BOM 时 Windows PowerShell 5.1 会把中文读成乱码。

## 换图标后

Windows 可能缓存旧图标，执行一次：

```powershell
ie4uinit.exe -show
```

或重启资源管理器；快捷方式若仍显示旧图，删除重建即可。

## 接入位置

- 打包：`pyinstaller --icon docs\icons\tabularium.ico ...`
- 网页：`<link rel="icon" href="/favicon.ico">`（用同一 ico 或 32px PNG）
- 快捷方式：`创建桌面快捷方式.vbs` 指向 exe；自定义图标时用 `tabularium.ico`
- 关于页/设置页：`tabularium-512.png`
