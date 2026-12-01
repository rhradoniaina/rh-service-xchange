@echo off
rem RH SERVICE X-CHANGE - demarre le serveur local (base partagee entre navigateurs)
chcp 65001 >nul
cd /d "%~dp0"
title RH SERVICE X-CHANGE - serveur local (ne pas fermer)
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 serveur\rhx_server.py --port 8001 --open
) else (
  python serveur\rhx_server.py --port 8001 --open
)
echo.
echo Le serveur s'est arrete. Si Python n'est pas installe : https://www.python.org/downloads/
pause
