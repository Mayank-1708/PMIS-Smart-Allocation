@echo off
rem Starts PMIS with the demo database (data\demo.db). The logins are in DEMO.md.
set PMIS_DB=%~dp0data\demo.db
call "%~dp0start.bat"
