# Donanım Ofisi · tek seferlik kurulum. BASLAT.bat çalıştırır.
# 1) Kodu GitHub'a gönderir (senin git oturumunla)  2) Node paketlerini kurar  3) Windows görevini ekler  4) İlk taramayı yapar
$ErrorActionPreference = "Continue"
$Dir = Split-Path -Parent $PSScriptRoot
Set-Location $Dir
Start-Transcript -Path (Join-Path $Dir "kurulum.log") -Force | Out-Null
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User") }
try {
  Write-Host "[1/4] Node.js ve Git kontrol ediliyor" -ForegroundColor Cyan
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) { winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements --silent; Refresh-Path }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent; Refresh-Path }
  Write-Host ("git: " + (git --version) + " | node: " + (node -v))

  Write-Host "[2/4] Kod GitHub'a gönderiliyor" -ForegroundColor Cyan
  # GitHub Actions iş akışı dosyasını yerine koy
  $wf = Join-Path $Dir ".github\workflows"
  New-Item -ItemType Directory -Force -Path $wf | Out-Null
  Copy-Item (Join-Path $Dir "pc\ofis.yml") (Join-Path $wf "ofis.yml") -Force
  if (-not (Test-Path (Join-Path $Dir ".git"))) {
    git init -q -b main
    git add -A
    git -c user.name=okanozgur16 -c user.email=okanozgur16@users.noreply.github.com commit -q -m "Donanım Ofisi: yapay zekâsız fiyat takibi"
  }
  git remote remove origin 2>$null
  git remote add origin https://github.com/okanozgur16/donanim-ofisi.git
  git push -u origin main
  if ($LASTEXITCODE -ne 0) { Write-Host "PUSH_HATA" -ForegroundColor Red } else { Write-Host "PUSH_OK" -ForegroundColor Green }

  Write-Host "[3/4] Paketler kuruluyor" -ForegroundColor Cyan
  npm ci --no-audit --no-fund
  (Get-FileHash package-lock.json).Hash | Set-Content (Join-Path $env:APPDATA "DonanimOfisi\lock.txt") -ErrorAction SilentlyContinue

  Write-Host "[4/4] Windows görevi ekleniyor" -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path (Join-Path $env:APPDATA "DonanimOfisi") | Out-Null
  $Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Dir\pc\calistir.ps1`""
  $Logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"; $Logon.Delay = "PT2M"
  $Triggers = @(
    $Logon,
    (New-ScheduledTaskTrigger -Daily -At "09:00"),
    (New-ScheduledTaskTrigger -Daily -At "19:00"),
    (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Friday -At "20:10"),
    (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Friday -At "21:10")
  )
  $Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName "DonanimOfisiTarama" -Action $Action -Trigger $Triggers -Settings $Settings -Description "Donanım Ofisi fiyat taraması -> GitHub" -Force | Out-Null
  if ($?) { Write-Host "GOREV_OK" -ForegroundColor Green }

  Write-Host "İlk bilgisayar taraması başlıyor (birkaç dakika)..." -ForegroundColor Cyan
  $env:ZORLA = "1"
  & (Join-Path $Dir "pc\calistir.ps1")
  Write-Host "KURULUM_BITTI" -ForegroundColor Green
} catch { Write-Host ("HATA: " + $_) -ForegroundColor Red }
finally { Stop-Transcript | Out-Null }
Start-Sleep 20
