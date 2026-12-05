@echo off
REM Windows görevini yeniden kurar (tarama saatleri)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0gorev-kur.ps1"
