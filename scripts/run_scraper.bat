@echo off
REM one scrape run, used by the scheduled task (can also be double-clicked)
cd /d "%~dp0.."
if not exist data\logs mkdir data\logs
echo [%date% %time%] Scheduled scrape starting >> data\logs\scheduler.log
python scraper\scrape.py >> data\logs\scheduler.log 2>&1
echo [%date% %time%] Scrape finished with exit code %errorlevel% >> data\logs\scheduler.log
