# Lossless remux that writes full BT.709 colour tags (primaries, transfer, matrix) into the H.264 VUI and the MP4.
# encode.ps1 and cut.ps1 now do this at encode time; use this for files encoded before that change.
# powershell -File trailers/render/retag.ps1 <a.mp4> [<b.mp4> ...]   (each file is rewritten in place via a temp file)
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Files)
$Ffmpeg = "C:\Users\aksha\Desktop\Echelon-media\venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
$ErrorActionPreference = "Continue"
foreach ($f in ($Files | ForEach-Object { (Resolve-Path $_).Path })) {
  $tmp = [IO.Path]::ChangeExtension($f, ".retag.mp4")
  & $Ffmpeg -hide_banner -loglevel error -y -i $f -map 0 -c copy `
    -bsf:v "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1" `
    -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart $tmp
  if ($LASTEXITCODE -ne 0) { throw "retag failed for $f" }
  Move-Item -Force $tmp $f
  & $Ffmpeg -hide_banner -i $f 2>&1 | ForEach-Object { "$_" } | Select-String "Video:"
}
