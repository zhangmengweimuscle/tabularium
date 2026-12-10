param(
    [string]$OutDir = "docs/icons"
)

Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = "Stop"
$outFull = Join-Path (Get-Location) $OutDir
New-Item -ItemType Directory -Force -Path $outFull | Out-Null

function New-RoundedPath {
    param([float]$X, [float]$Y, [float]$W, [float]$H, [float]$R)
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    if ($R -le 0) {
        $p.AddRectangle((New-Object System.Drawing.RectangleF($X, $Y, $W, $H)))
        return $p
    }
    $d = $R * 2
    $p.AddArc($X, $Y, $d, $d, 180, 90)
    $p.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
    $p.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
    $p.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

function Round-Half {
    param([double]$V)
    return [int][math]::Floor($V + 0.5)
}

# Tabularium icon: warm-dark rounded square + 2x2 cream "tabula" cells,
# the top-right cell in terracotta = the record being extracted.
function New-TabulariumIcon {
    param([int]$Size)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.Clear([System.Drawing.Color]::Transparent)

    # background
    $pad = Round-Half ($Size * 0.015)
    $bg = $Size - 2 * $pad
    $bgR = Round-Half ($bg * 0.22)
    $bgPath = New-RoundedPath $pad $pad $bg $bg $bgR
    $bgRect = New-Object System.Drawing.RectangleF($pad, $pad, $bg, $bg)
    $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $bgRect,
        [System.Drawing.Color]::FromArgb(255, 55, 49, 43),
        [System.Drawing.Color]::FromArgb(255, 32, 28, 24),
        90.0)
    $g.FillPath($grad, $bgPath)

    # 2x2 tiles, symmetric margins
    $gap = [math]::Max(1, (Round-Half ($Size * 0.045)))
    $inPad = [math]::Max(1, (Round-Half ($Size * 0.105)))
    $avail = $Size - 2 * $inPad - $gap
    if ($avail % 2 -ne 0) { $gap += 1; $avail -= 1 }
    $tile = [math]::Floor($avail / 2)
    if ($tile -lt 2) { $tile = 2 }
    $total = 2 * $tile + $gap
    $start = Round-Half (($Size - $total) / 2)
    $tr = [math]::Max(1, (Round-Half ($tile * 0.28)))

    $cream = [System.Drawing.Color]::FromArgb(255, 242, 234, 217)
    $orange = [System.Drawing.Color]::FromArgb(255, 217, 120, 58)

    $pos = @(
        @($start, $start, $false),
        @(($start + $tile + $gap), $start, $true),
        @($start, ($start + $tile + $gap), $false),
        @(($start + $tile + $gap), ($start + $tile + $gap), $false)
    )

    foreach ($cell in $pos) {
        $x = [float]$cell[0]
        $y = [float]$cell[1]
        $isAccent = [bool]$cell[2]
        $path = New-RoundedPath $x $y $tile $tile $tr
        if ($isAccent) {
            $brush = New-Object System.Drawing.SolidBrush($orange)
        } else {
            $brush = New-Object System.Drawing.SolidBrush($cream)
        }
        $g.FillPath($brush, $path)
        $brush.Dispose()
        $path.Dispose()
    }

    $file = Join-Path $outFull ("tabularium-{0}.png" -f $Size)
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)

    $grad.Dispose()
    $bgPath.Dispose()
    $g.Dispose()

    return $bmp
}

$sizes = 16, 20, 24, 32, 40, 48, 64, 128, 256, 512, 1024
$bitmaps = @{}
foreach ($s in $sizes) {
    $bitmaps[$s] = New-TabulariumIcon -Size $s
    Write-Host ("wrote tabularium-{0}.png" -f $s)
}

# --- contact sheet on light + dark backgrounds ---
function Add-Label {
    param($G, [string]$Text, [float]$X, [float]$Y, [System.Drawing.Color]$Color, [float]$Px)
    $font = New-Object System.Drawing.Font("Microsoft YaHei UI", $Px, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $brush = New-Object System.Drawing.SolidBrush($Color)
    $G.DrawString($Text, $font, $brush, $X, $Y)
    $font.Dispose(); $brush.Dispose()
}

$W = 900; $H = 660
$sheet = New-Object System.Drawing.Bitmap($W, $H, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$sg = [System.Drawing.Graphics]::FromImage($sheet)
$sg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$sg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$light = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 247, 245, 242))
$dark = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 30, 29, 27))
$sg.FillRectangle($light, 0, 0, $W, 310)
$sg.FillRectangle($dark, 0, 310, $W, 350)

$show = 16, 24, 32, 48, 64, 128, 256
$x = 30
foreach ($s in $show) {
    $bmp = $bitmaps[$s]
    $topY = 40
    $sg.DrawImage($bmp, $x, $topY, $s, $s)
    Add-Label $sg ("{0}px" -f $s) $x (300) ([System.Drawing.Color]::FromArgb(255, 120, 112, 102)) 11
    $botY = 350
    $sg.DrawImage($bmp, $x, $botY, $s, $s)
    Add-Label $sg ("{0}px" -f $s) $x (640) ([System.Drawing.Color]::FromArgb(255, 150, 142, 130)) 11
    $x += $s + 20
}

Add-Label $sg "Tabularium · 亮色背景" 30 12 ([System.Drawing.Color]::FromArgb(255, 60, 55, 48)) 13
Add-Label $sg "Tabularium · 暗色背景" 30 322 ([System.Drawing.Color]::FromArgb(255, 225, 218, 205)) 13
$sheet.Save((Join-Path $outFull "preview.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# --- 8x nearest zoom of 32px, to prove there is no jagged edge ---
$zoomW = 560; $zoomH = 560
$zoom = New-Object System.Drawing.Bitmap($zoomW, $zoomH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$zg = [System.Drawing.Graphics]::FromImage($zoom)
$zg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None
$zg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$zg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$zg.FillRectangle($light, 0, 0, $zoomW, 280)
$zg.FillRectangle($dark, 0, 280, $zoomW, 280)
$zg.DrawImage($bitmaps[32], 20, 12, 256, 256)
$zg.DrawImage($bitmaps[32], 20, 292, 256, 256)
Add-Label $zg "32px 放大 8× · 亮色" 300 130 ([System.Drawing.Color]::FromArgb(255, 80, 74, 66)) 13
Add-Label $zg "32px 放大 8× · 暗色" 300 410 ([System.Drawing.Color]::FromArgb(255, 215, 208, 196)) 13
$zoom.Save((Join-Path $outFull "zoom-32.png"), [System.Drawing.Imaging.ImageFormat]::Png)

foreach ($b in $bitmaps.Values) { $b.Dispose() }
$sg.Dispose(); $sheet.Dispose(); $zg.Dispose(); $zoom.Dispose()
Write-Host "done: $outFull"
