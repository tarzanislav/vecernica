@echo off
rem SPDX-License-Identifier: Apache-2.0
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Najprv nainstaluj Node.js 22.6 alebo novsi: https://nodejs.org & pause & exit /b 1)
if not exist "10-vydania\vecernica.html" (echo Program este nie je zostaveny. Spusti: npm install a potom npm run zostav & pause & exit /b 1)
node 07-server\most.mjs --otvor
pause
