# Windows görevi çalıştırır: oturum açılınca ve 09:00-01:00 arası 30 dakikada bir kontrol eder;
# her zaman diliminde (09:00-13:15, 13:15-19:00, 19:00-01:00) bir kez tarar. Cuma gecesi saatte bir. Elle: pc\elle-tara.bat
$Dir   = Split-Path -Parent $PSScriptRoot
$Cfg   = Join-Path $env:APPDATA "DonanimOfisi"
$Stamp = Join-Path $Cfg "son-tarama.txt"
New-Item -ItemType Directory -Force -Path $Cfg | Out-Null
$own = $false
try { Start-Transcript -Path (Join-Path $Dir "son-calisma.log") -Force | Out-Null; $own = $true } catch {}
try {
  $now = Get-Date
  $tr  = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId($now, "Turkey Standard Time")
  $gece = ($tr.DayOfWeek -eq "Friday" -and $tr.Hour -ge 19) -or ($tr.DayOfWeek -eq "Saturday" -and $tr.Hour -lt 2)
  # Zaman dilimleri (bilgisayarın saatiyle): A 09:00-13:15, B 13:15-19:00, C 19:00-01:00. Her dilimde 1 tarama.
  $m = $now.Hour * 60 + $now.Minute
  $slot = $null
  if     ($m -ge 540 -and $m -lt 795)  { $slot = $now.ToString("yyyy-MM-dd") + "-A" }
  elseif ($m -ge 795 -and $m -lt 1140) { $slot = $now.ToString("yyyy-MM-dd") + "-B" }
  elseif ($m -ge 1140)                 { $slot = $now.ToString("yyyy-MM-dd") + "-C" }
  elseif ($m -lt 60)                   { $slot = $now.AddDays(-1).ToString("yyyy-MM-dd") + "-C" }
  $slotFile = Join-Path $Cfg "son-dilim.txt"
  $geceFile = Join-Path $Cfg "son-gece.txt"
  $lastSlot = if (Test-Path $slotFile) { (Get-Content $slotFile -Raw).Trim() } else { "" }
  $geceDue = $false
  if ($gece) {
    # Cuma gecesi indirimleri: saatte bir
    $geceDue = $true
    if (Test-Path $geceFile) { $lg = [datetime]::Parse((Get-Content $geceFile -Raw).Trim(), $null, "RoundtripKind"); if (($now - $lg).TotalMinutes -lt 55) { $geceDue = $false } }
  }
  if (-not $env:ZORLA -and -not $geceDue) {
    if (-not $slot) { Write-Host "Tarama saatleri dışında (01:00-09:00), atlandı."; return }
    if ($slot -eq $lastSlot) { Write-Host "Bu dilim ($slot) zaten tarandı, atlandı."; return }
  }
  # İnternet gelene kadar bekle (bilgisayar yeni açıldıysa)
  for ($i = 0; $i -lt 18; $i++) { try { Invoke-WebRequest "https://github.com" -Method Head -TimeoutSec 5 -UseBasicParsing | Out-Null; break } catch { Start-Sleep 10 } }
  Set-Location $Dir
  git config core.autocrlf false
  git rebase --quit 2>$null
  git fetch -q origin
  git reset -q --hard origin/main
  $lockHash = (Get-FileHash package-lock.json).Hash
  $lockFile = Join-Path $Cfg "lock.txt"
  if (-not (Test-Path node_modules) -or -not (Test-Path $lockFile) -or ((Get-Content $lockFile) -ne $lockHash)) { npm ci --no-audit --no-fund --silent; $lockHash | Set-Content $lockFile }
  $extra = @(); if ($gece) { $extra += "--gece" }
  $outLog = Join-Path $Dir "son-tarama-cikti.log"
  node collector/run.js pc @extra *>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $outLog
  if ($LASTEXITCODE -eq 0) {
    $now.ToString("o") | Set-Content $Stamp
    if ($slot) { $slot | Set-Content $slotFile }
    if ($gece) { $now.ToString("o") | Set-Content $geceFile }
    Write-Host "TARAMA_OK $slot"
  } else { Write-Host "TARAMA_HATA $LASTEXITCODE" }
} finally { if ($own) { Stop-Transcript | Out-Null } }
