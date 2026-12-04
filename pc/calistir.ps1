# Windows görevi çalıştırır: bilgisayar açılınca, 09:00, 19:00, Cuma gecesi. Elle: pc\elle-tara.bat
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
  # Siteleri yormamak için en fazla 3 saatte bir (Cuma gecesi ve elle çalıştırma hariç)
  if (-not $gece -and -not $env:ZORLA -and (Test-Path $Stamp)) {
    $last = [datetime]::Parse((Get-Content $Stamp -Raw).Trim(), $null, "RoundtripKind")
    if (($now - $last).TotalHours -lt 3) { Write-Host "Son tarama $([math]::Round(($now-$last).TotalMinutes)) dk önce, atlandı."; return }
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
  if ($LASTEXITCODE -eq 0) { $now.ToString("o") | Set-Content $Stamp; Write-Host "TARAMA_OK" } else { Write-Host "TARAMA_HATA $LASTEXITCODE" }
} finally { if ($own) { Stop-Transcript | Out-Null } }
