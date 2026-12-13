@echo off
chcp 65001 >nul
rem Rebis: zapusk saita na Windows. Dvoinoi klik.
cd /d "%~dp0"
set PORT=8790
where py >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:%PORT%
  echo Сайт работает: http://localhost:%PORT%  ^(чтобы остановить, закройте это окно^)
  py -m http.server %PORT%
  goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:%PORT%
  npx --yes serve -l %PORT% .
  goto :eof
)
echo Нужен Python 3 или Node.js. Установите Node.js с nodejs.org и запустите снова.
pause
