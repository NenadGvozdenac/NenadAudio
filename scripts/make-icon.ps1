param([string]$Out = "build\icon.png")
# Draws the 256x256 app icon: rounded gradient tile with a stylised level meter.
Add-Type -AssemblyName System.Drawing
$size = 256
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

function New-RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

$tile = New-RoundRect 8 8 240 240 56
$bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point 256, 256), ([System.Drawing.Color]::FromArgb(255, 17, 24, 39)), ([System.Drawing.Color]::FromArgb(255, 30, 27, 75))
$g.FillPath($bg, $tile)
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(60, 255, 255, 255)), 2
$g.DrawPath($pen, $tile)

$heights = @(70, 120, 168, 104, 140, 84)
$barW = 22; $gap = 12
$total = $heights.Count * $barW + ($heights.Count - 1) * $gap
$x = (256 - $total) / 2
foreach ($h in $heights) {
  $y = 128 + 0 - $h / 2
  $rect = New-Object System.Drawing.RectangleF $x, $y, $barW, $h
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 56, 189, 248)), ([System.Drawing.Color]::FromArgb(255, 167, 139, 250)), 90
  $bar = New-RoundRect $x $y $barW $h 11
  $g.FillPath($brush, $bar)
  $x += $barW + $gap
}
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
