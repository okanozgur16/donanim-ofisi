@echo off
REM itopya / Sinerji / Vatan bot doğrulaması için: tarayıcı ekranda açılır,
REM doğrulama çıkarsa kutucuğu SEN işaretle. Profil saklanır, sonraki taramalar bu profili kullanır.
set ZORLA=1
set GORUNUR=1
cd /d "%~dp0.."
node collector/run.js pc --only=it,sn,vt
pause
