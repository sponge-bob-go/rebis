#!/bin/bash
# Rebis: запуск сайта на Mac. Двойной клик, потом откроется браузер.
cd "$(dirname "$0")"
PORT=8790
if command -v python3 >/dev/null 2>&1; then
  (sleep 1.5; open "http://localhost:$PORT") &
  echo "Сайт работает: http://localhost:$PORT  (чтобы остановить, закройте это окно)"
  python3 -m http.server $PORT
elif command -v npx >/dev/null 2>&1; then
  (sleep 3; open "http://localhost:$PORT") &
  npx --yes serve -l $PORT .
else
  echo "Нужен Python 3 или Node.js. Проще всего: установите Node.js с nodejs.org и запустите снова."
  read -n 1
fi
