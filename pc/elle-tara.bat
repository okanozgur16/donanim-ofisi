@echo off
REM Hemen tarama yap (3 saat kuralını atlar)
set ZORLA=1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0calistir.ps1"
type "%APPDATA%\DonanimOfisi\son-calisma.log"
pause
