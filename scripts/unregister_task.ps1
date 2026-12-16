# removes the task created by register_task.ps1
Unregister-ScheduledTask -TaskName "Kprice-Scraper" -Confirm:$false
Write-Host "Removed task 'Kprice-Scraper'."
