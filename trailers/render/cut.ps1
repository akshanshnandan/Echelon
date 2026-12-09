# Build a short social cut (10-15 s) from a rendered frame sequence + the final mix (lossless sources, single encode).
# powershell -File trailers/render/cut.ps1 -Frames <dir> -Audio <wav> -Segments "0-5.8,17.4-26.6" -Out <mp4> [-Fade 0.3]
# Joins use a short dip through black (video xfade=fadeblack) and an equal-power audio crossfade of the same length,
# so picture and sound stay in sync. Same delivery spec as encode.ps1; then run encode.ps1 -VerifyOnly -Out <mp4>.
param([string]$Frames, [string]$Audio, [string]$Segments, [string]$Out, [int]$Fps = 30, [double]$Fade = 0.3, [double]$GainDb = -0.5,
      [string]$Ffmpeg = "C:\Users\aksha\Desktop\Echelon-media\venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe")
$ErrorActionPreference = "Continue"
$inv = [Globalization.CultureInfo]::InvariantCulture
$segs = $Segments -split "," | ForEach-Object { $a, $b = $_ -split "-"; ,@([double]::Parse($a, $inv), [double]::Parse($b, $inv)) }
$f = @(); $n = $segs.Count
for ($i = 0; $i -lt $n; $i++) {
  $s = $segs[$i][0].ToString($inv); $e = $segs[$i][1].ToString($inv)
  $f += "[0:v]trim=start=${s}:end=${e},setpts=PTS-STARTPTS,fps=$Fps,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p[v$i]"
  $f += "[1:a]atrim=start=${s}:end=${e},asetpts=PTS-STARTPTS[a$i]"
}
$vPrev = "v0"; $aPrev = "a0"; $acc = $segs[0][1] - $segs[0][0]
for ($i = 1; $i -lt $n; $i++) {
  $off = ($acc - $Fade).ToString($inv); $d = $Fade.ToString($inv)
  $f += "[$vPrev][v$i]xfade=transition=fadeblack:duration=${d}:offset=$off[vx$i]"
  $f += "[$aPrev][a$i]acrossfade=d=${d}:c1=qsin:c2=qsin[ax$i]"
  $vPrev = "vx$i"; $aPrev = "ax$i"; $acc += ($segs[$i][1] - $segs[$i][0]) - $Fade
}
$total = $acc.ToString($inv); $tail = ($acc - 0.35).ToString($inv)
# clean head/tail: 0.1 s fade in, 0.35 s fade to black/silence at the end
$f += "[$vPrev]fade=t=in:st=0:d=0.1,fade=t=out:st=${tail}:d=0.35,format=yuv420p[vout]"
$f += "[$aPrev]afade=t=in:st=0:d=0.05,afade=t=out:st=${tail}:d=0.35,volume=${GainDb}dB[aout]"
& $Ffmpeg -hide_banner -loglevel error -y -framerate $Fps -i (Join-Path $Frames "%05d.jpg") -i $Audio -filter_complex ($f -join ";") `
  -map "[vout]" -map "[aout]" -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 `
  -c:v libx264 -profile:v high -level 4.2 -crf 18 -maxrate 20M -bufsize 40M -preset medium -g $($Fps * 2) -r $Fps `
  -bsf:v "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1" `
  -c:a aac -b:a 256k -ar 48000 -ac 2 -movflags +faststart -t $total $Out
if ($LASTEXITCODE -ne 0) { throw "cut failed ($LASTEXITCODE)" }
"cut -> $Out ($total s)"
