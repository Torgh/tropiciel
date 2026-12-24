@echo off
rem The daily scan (see install.ps1). The last result is in the log.
cd /d "%~dp0..\.."
set LOG=%LOCALAPPDATA%\Tropiciel
if not exist "%LOG%" mkdir "%LOG%"
echo %DATE% %TIME% > "%LOG%\skan.log"
call bun scripts/scan.ts >> "%LOG%\skan.log" 2>&1
exit /b %ERRORLEVEL%
