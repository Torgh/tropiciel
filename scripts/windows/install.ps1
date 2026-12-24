# Daily scan (Task Scheduler) and the board at sign-in (Startup folder), for the current user, no admin rights.
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install.ps1 [-At 07:30]
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install.ps1 -Remove
param([string]$At = "07:30", [switch]$Remove)
$ErrorActionPreference = "Stop"

$task = "Tropiciel - skan"
$link = Join-Path ([Environment]::GetFolderPath("Startup")) "Tropiciel.lnk"
# conhost --headless runs a console program without showing a window.
$conhost = Join-Path $env:SystemRoot "System32\conhost.exe"

if ($Remove) {
  if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $task -Confirm:$false }
  if (Test-Path $link) { Remove-Item $link }
  Write-Output "Usunieto harmonogram i autostart."
  exit 0
}

if (-not (Get-Command bun -ErrorAction SilentlyContinue)) { throw "Nie znaleziono programu bun w PATH." }

$action = New-ScheduledTaskAction -Execute $conhost -Argument "--headless cmd.exe /c `"`"$PSScriptRoot\skan.cmd`"`""
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# StartWhenAvailable: a computer that was off at that time scans when it is back on.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 45)
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Description "Tropiciel: codzienny skan ofert" -Force | Out-Null

$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = $conhost
$s.Arguments = "--headless cmd.exe /c `"`"$PSScriptRoot\tablica.cmd`"`""
$s.WorkingDirectory = $PSScriptRoot
$s.Save()

Write-Output "Skan codziennie o $At, tablica startuje po zalogowaniu: http://127.0.0.1:3100"
Write-Output "Logi: $env:LOCALAPPDATA\Tropiciel"
