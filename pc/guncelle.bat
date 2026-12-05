@echo off
REM Bu klasördeki KOD ve ayar değişikliklerini GitHub'a gönderir (Claude güncellemeleri için). Otomatik veri dosyalarına dokunmaz.
cd /d "%~dp0.."
chcp 65001 >nul
git rebase --quit > guncelle.log 2>&1
git fetch -q origin >> guncelle.log 2>&1
git reset -q --soft origin/main >> guncelle.log 2>&1
git checkout origin/main -- data/db.json data/state.json data/raw >> guncelle.log 2>&1
if not exist .github\workflows mkdir .github\workflows
copy /y pc\ofis.yml .github\workflows\ofis.yml >> guncelle.log 2>&1
git add -A -- . ":(exclude)data/db.json" ":(exclude)data/state.json" ":(exclude)data/raw" >> guncelle.log 2>&1
git -c user.name=okanozgur16 -c user.email=okanozgur16@users.noreply.github.com commit -q -m "Ofis guncellemesi" >> guncelle.log 2>&1
git push -q origin HEAD:main >> guncelle.log 2>&1
echo SONUC %errorlevel% >> guncelle.log
