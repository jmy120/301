@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0scripts\verify-runtime.cjs"
set "PARSER_VERIFY_EXIT=%errorlevel%"
echo.
echo Verification exit code: %PARSER_VERIFY_EXIT%
echo Report: "%~dp0verification\runtime-report.json"
pause
exit /b %PARSER_VERIFY_EXIT%
