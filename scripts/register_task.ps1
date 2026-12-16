<#
  Registers the daily scrape in Windows Task Scheduler (no admin needed).

      powershell -ExecutionPolicy Bypass -File scripts\register_task.ps1               daily at 10:00
      powershell -ExecutionPolicy Bypass -File scripts\register_task.ps1 -Time 08:30
      powershell -ExecutionPolicy Bypass -File scripts\register_task.ps1 -Weekly       Wednesdays only

  Check it:   Get-ScheduledTask -TaskName Kprice-Scraper | Get-ScheduledTaskInfo
  Run now:    Start-ScheduledTask -TaskName Kprice-Scraper
  Remove:     scripts\unregister_task.ps1
#>
param(
    [string]$Time = "10:00",
    [switch]$Weekly
)

$ErrorActionPreference = "Stop"
$TaskName = "Kprice-Scraper"
$Bat = Join-Path $PSScriptRoot "run_scraper.bat"
$ProjectRoot = Split-Path $PSScriptRoot -Parent

$Action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$Bat`"" -WorkingDirectory $ProjectRoot
if ($Weekly) {
    $Trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Wednesday -At $Time
} else {
    $Trigger = New-ScheduledTaskTrigger -Daily -At $Time
}
# run later if the PC was off at the scheduled time
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2) -RunOnlyIfNetworkAvailable

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings `
    -Description "Kprice: scrape Kaufland Timisoara prices from Glovo into data\kprice.db" -Force | Out-Null

$when = if ($Weekly) { "every Wednesday at $Time" } else { "every day at $Time" }
Write-Host "Registered task '$TaskName' - runs $when."
Write-Host "Logs: $ProjectRoot\data\logs\scheduler.log"
