@echo off
rem The daily run: scan, offer check, ratings, notification (see install.ps1). The last result is in the log.
cd /d "%~dp0..\.."
set LOG=%LOCALAPPDATA%\Tropiciel
if not exist "%LOG%" mkdir "%LOG%"
echo %DATE% %TIME% > "%LOG%\skan.log"
call bun scripts/morning.ts >> "%LOG%\skan.log" 2>&1
exit /b %ERRORLEVEL%
