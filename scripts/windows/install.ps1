# Daily scan (Task Scheduler) and the board at sign-in (Startup folder), for the current user, no admin rights.
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install.ps1 [-At 07:30,12:30,16:30]
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install.ps1 -Remove
param([string[]]$At = @("07:30", "12:30", "16:30"), [switch]$Remove)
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
# With -File, "07:30,12:30" arrives as one text.
$times = @($At | ForEach-Object { $_ -split "," } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$trigger = @($times | ForEach-Object { New-ScheduledTaskTrigger -Daily -At $_ })
# StartWhenAvailable: a computer that was off at that time scans when it is back on.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 45)
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Description "Tropiciel: skan ofert" -Force | Out-Null

$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = $conhost
$s.Arguments = "--headless cmd.exe /c `"`"$PSScriptRoot\tablica.cmd`"`""
$s.WorkingDirectory = $PSScriptRoot
$s.Save()

Write-Output "Skan codziennie o $($times -join ', '), tablica startuje po zalogowaniu: http://127.0.0.1:3100"
Write-Output "Logi: $env:LOCALAPPDATA\Tropiciel"
