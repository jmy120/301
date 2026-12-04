@echo off
REM ============================================================================
REM Win7 installer builder (ASCII only on purpose, see build-desktop.cmd note).
REM
REM Prerequisite: packaging\dist\Win7 is already assembled (jar, Node 12 parser
REM bundle, JRE 17, WebView2 109, net48 shell). The assembly was done on
REM 2026-11-25 from the 2026-11-24 workspace code.
REM
REM Output: packaging\dist\SysMLModelChecker-Setup-1.0-win7.exe
REM ============================================================================
setlocal
chcp 65001 >nul

set "ROOT=D:\huawang-daima\301"
set "PKG=%ROOT%\packaging"
set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%PKG%\tools\ISCC.exe"
if not exist "%ISCC%" (
  echo [ERR] Inno Setup 6 not found. Install packaging\tools\innosetup.exe first.
  exit /b 1
)

echo [1/3] Checking assembled tree ...
for %%F in (
  "%PKG%\dist\Win7\app\sysml-server.jar"
  "%PKG%\dist\Win7\runtime\node\node.exe"
  "%PKG%\dist\Win7\runtime\node\parser-server.mjs"
  "%PKG%\dist\Win7\runtime\jre\bin\javaw.exe"
  "%PKG%\dist\Win7\webview2\msedgewebview2.exe"
  "%PKG%\prereq\ndp48-x86-x64-allos-enu.exe"
  "%PKG%\prereq\windows6.1-kb4474419-v3-x64.msu"
  "%PKG%\prereq\windows6.1-kb4490628-x64.msu"
) do (
  if not exist %%F (
    echo [ERR] Missing %%F
    exit /b 1
  )
)
powershell -NoProfile -Command "$a=(Get-FileHash '%PKG%\dist\Win7\app\sysml-server.jar').Hash; $b=(Get-FileHash '%ROOT%\validator\target\sysml-model-checker-0.0.1-SNAPSHOT.jar').Hash; if($a -ne $b){Write-Host '[WARN] Win7 jar differs from validator\target jar'}else{Write-Host 'jar hash matches validator build'}"

echo [2/3] Compiling installer-win7.iss (several minutes, LZMA max) ...
cd /d "%PKG%"
"%ISCC%" "%PKG%\installer-win7.iss" > "%PKG%\_iscc-win7.log" 2>&1
set "RC=%ERRORLEVEL%"
findstr /c:"Successful compile" "%PKG%\_iscc-win7.log" >nul
if errorlevel 1 (
  echo [ERR] ISCC failed, see %PKG%\_iscc-win7.log  (log may be UTF-16, open with Notepad^)
  exit /b 1
)

echo [3/3] Result:
powershell -NoProfile -Command "Get-Item '%PKG%\dist\SysMLModelChecker-Setup-1.0-win7.exe' | Select-Object FullName,Length,LastWriteTime | Format-List; (Get-FileHash '%PKG%\dist\SysMLModelChecker-Setup-1.0-win7.exe' -Algorithm MD5).Hash"
echo Done.
exit /b 0
