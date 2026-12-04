@echo off
REM Bu klasördeki değişiklikleri GitHub'a gönderir (Claude güncellemeleri için)
cd /d "%~dp0.."
git add -A
git -c user.name=okanozgur16 -c user.email=okanozgur16@users.noreply.github.com commit -q -m "Ofis güncellemesi" > guncelle.log 2>&1
git pull -q --rebase origin main >> guncelle.log 2>&1
git push -q origin HEAD:main >> guncelle.log 2>&1
echo SONUC %errorlevel% >> guncelle.log
