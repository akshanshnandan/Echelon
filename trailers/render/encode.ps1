# Encode a rendered frame sequence + final mix into an X-ready MP4, then verify it.
# powershell -File trailers/render/encode.ps1 -Frames <dir> -Audio <wav> -Out <mp4> [-Fps 30] [-Stills <dir>] [-Times "1,5,9"]
# H.264 High, yuv420p TV range (BT.709), CRF 18 capped at 20 Mb/s, AAC-LC 256k 48 kHz stereo, +faststart.
# AAC encoding raises inter-sample peaks by ~0.2 dB, so the mix is trimmed by -GainDb (default -0.5 dB) to stay below -1 dBTP.
param([string]$Frames, [string]$Audio, [string]$Out, [int]$Fps = 30, [string]$Stills = "", [string]$Times = "", [switch]$VerifyOnly, [double]$GainDb = -0.5,
      [string]$Ffmpeg = "C:\Users\aksha\Desktop\Echelon-media\venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe")
$ErrorActionPreference = "Continue" # ffmpeg writes its reports to stderr; PowerShell 5.1 must not treat that as an error
if (-not $VerifyOnly) {
& $Ffmpeg -hide_banner -loglevel error -y -framerate $Fps -i (Join-Path $Frames "%05d.jpg") -i $Audio `
  -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 `
  -c:v libx264 -profile:v high -level 4.2 -crf 18 -maxrate 20M -bufsize 40M -preset medium -g $($Fps * 2) -r $Fps `
  -bsf:v "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1" `
  -c:a aac -b:a 256k -ar 48000 -ac 2 -af "volume=${GainDb}dB" -movflags +faststart -shortest $Out
if ($LASTEXITCODE -ne 0) { throw "encode failed ($LASTEXITCODE)" }
}
"== streams"; & $Ffmpeg -hide_banner -i $Out 2>&1 | ForEach-Object { "$_" } | Select-String "Duration|Stream"
"== loudness (ebur128 summary) + silence"
$log = & $Ffmpeg -hide_banner -nostats -i $Out -af "ebur128=peak=true,silencedetect=n=-50dB:d=0.5" -f null - 2>&1 | ForEach-Object { "$_" } | Out-String
$i = $log.LastIndexOf("Summary:"); if ($i -ge 0) { $log.Substring($i) -split "`n" | Where-Object { $_ -match "I:|LRA:|Peak:|Threshold" } }
$log -split "`n" | Where-Object { $_ -match "silence_" }
if ($Stills) {
  New-Item -ItemType Directory -Force $Stills | Out-Null
  foreach ($t in ($Times -split "," | Where-Object { $_ } | ForEach-Object { [double]$_ })) { & $Ffmpeg -hide_banner -loglevel error -y -ss $t -i $Out -frames:v 1 -q:v 3 (Join-Path $Stills ("f{0:00.00}.jpg" -f $t)) }
  "stills -> $Stills"
}
