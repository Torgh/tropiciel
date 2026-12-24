@echo off
rem Starts the board without a window of its own (see install.ps1). Builds first, so it always runs the current code.
cd /d "%~dp0..\.."
set LOG=%LOCALAPPDATA%\Tropiciel
if not exist "%LOG%" mkdir "%LOG%"
call bun run build > "%LOG%\tablica.log" 2>&1
call bun run start >> "%LOG%\tablica.log" 2>&1
