@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0dist\server.cjs"
exit /b %errorlevel%
