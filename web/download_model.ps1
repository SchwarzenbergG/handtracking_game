# Downloads the same hand_landmarker.task the MediaPipe Python notebook uses.
$dest = Join-Path $PSScriptRoot "models\hand_landmarker.task"
New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
Invoke-WebRequest `
  -Uri "https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task" `
  -OutFile $dest `
  -UseBasicParsing
Write-Output "Saved $dest ($((Get-Item $dest).Length) bytes)"
