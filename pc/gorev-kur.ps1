# Donanım Ofisi · Windows görevini (yeniden) kurar. pc\gorev-kur.bat çalıştırır.
# Oturum açılınca + 09:00-01:00 arası 30 dakikada bir kontrol; tarama her zaman diliminde bir kez (calistir.ps1 karar verir).
$Dir = Split-Path -Parent $PSScriptRoot
Start-Transcript -Path (Join-Path $Dir "gorev-kur.log") -Force | Out-Null
try {
  $Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Dir\pc\calistir.ps1`""
  $Logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"; $Logon.Delay = "PT2M"
  $Day = New-ScheduledTaskTrigger -Daily -At "09:00"
  $Day.Repetition = (New-ScheduledTaskTrigger -Once -At "09:00" -RepetitionInterval (New-TimeSpan -Minutes 30) -RepetitionDuration (New-TimeSpan -Hours 16)).Repetition
  $Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName "DonanimOfisiTarama" -Action $Action -Trigger @($Logon, $Day) -Settings $Settings -Description "Donanım Ofisi fiyat taraması -> GitHub (09:00-13:15, 13:15-19:00, 19:00-01:00 dilimlerinde birer kez)" -Force | Out-Null
  $t = Get-ScheduledTask -TaskName "DonanimOfisiTarama"
  $t.Triggers | ForEach-Object { Write-Host ("TETIK " + $_.CimClass.CimClassName + " " + $_.StartBoundary + " tekrar=" + $_.Repetition.Interval + " sure=" + $_.Repetition.Duration) }
  Write-Host ("GOREV_OK durum=" + $t.State)
  Write-Host ("Sonraki: " + (Get-ScheduledTaskInfo -TaskName "DonanimOfisiTarama").NextRunTime)
} catch { Write-Host ("HATA: " + $_) }
finally { Stop-Transcript | Out-Null }
