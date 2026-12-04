@echo off
REM ============================================================================
REM SysML desktop distribution builder
REM
REM Output : packaging\dist\SysMLModelChecker\   (green, no-install folder)
REM
REM Prerequisites verified on this machine:
REM   - JDK 17 with jlink/jpackage : C:\Users\MECHREVO\.jdks\ms-17.0.18
REM   - .NET 8 SDK                  : C:\Program Files\dotnet\dotnet.exe
REM   - node.exe only               : C:\Users\MECHREVO\.workbuddy\binaries\node\versions\22.22.2-6
REM   - esbuild already in repo     : node_modules\.bin\esbuild
REM
REM NOTE: keep this file ASCII-only. cmd.exe reads .cmd in the OEM codepage, so
REM a Chinese comment makes it try to execute the trailing bytes as commands.
REM The Chinese product name lives in the .NET assembly name instead.
REM ============================================================================
setlocal enabledelayedexpansion

chcp 65001 >nul

set "ROOT=D:\huawang-daima\301"
set "JAVA_HOME=C:\Users\MECHREVO\.jdks\ms-17.0.18"
set "DOTNET=C:\Program Files\dotnet\dotnet.exe"
set "NODE_EXE=C:\Users\MECHREVO\.workbuddy\binaries\node\versions\22.22.2-6\node.exe"
set "NODE_SRC=C:\Users\MECHREVO\.workbuddy\binaries\node\versions\22.22.2-6\node.exe"

set "DIST=%ROOT%\packaging\dist"
set "STAGE=%ROOT%\packaging\stage"
REM Override with a different name when the old tree is locked by a
REM leftover process: build-desktop.cmd SysMLModelChecker2
set "APPDIR=SysMLModelChecker"
if not "%~1"=="" set "APPDIR=%~1"
set "OUT=%DIST%\%APPDIR%"

echo [1/6] Bundling parser into a single JS file...
cd /d "%ROOT%"
if not exist build mkdir build
"%NODE_EXE%" "%ROOT%\packaging\bundle-parser.mjs"
if errorlevel 1 goto :fail

echo [2/6] Building validator fat jar (H2 bundled)...
cd /d "%ROOT%\validator"
REM A leftover java process holding target\*.jar makes repackage fail with
REM "Unable to rename ... .jar.original". Kill it before building.
for /f "tokens=2" %%p in ('tasklist /fi "imagename eq java.exe" /fo csv /nh ^| findstr /c:"java.exe"') do taskkill /F /PID %%p >nul 2>&1
call mvnw.cmd -q -o clean package -DskipTests
if errorlevel 1 goto :fail

echo [3/6] Publishing desktop shell (WinForms + WebView2, single file)...
cd /d "%ROOT%\desktop"
"%DOTNET%" publish -c Release -r win-x64 --self-contained true -o "%STAGE%\shell"
if errorlevel 1 goto :fail

echo [4/6] Linking a trimmed JRE (no JDK needed on the target machine)...
if exist "%STAGE%\jre" rmdir /s /q "%STAGE%\jre"
"%JAVA_HOME%\bin\jlink" --add-modules java.base,java.desktop,java.logging,java.management,java.naming,java.net.http,java.instrument,java.security.jgss,java.sql,java.transaction.xa,java.xml,java.compiler,jdk.unsupported,jdk.crypto.ec,jdk.zipfs,jdk.management,jdk.naming.rmi,jdk.localedata,java.rmi,java.scripting --strip-debug --no-header-files --no-man-pages --compress=2 --output "%STAGE%\jre"
if errorlevel 1 goto :fail

echo [5/6] Assembling distribution folder...
REM Assembly lives in Node, not cmd. xcopy goes interactive when the target
REM already exists (hangs a non-interactive build) and robocopy proved
REM unreliable here. assemble.mjs has explicit overwrite semantics and
REM verifies the result instead of assuming success.
"%NODE_EXE%" "%ROOT%\packaging\assemble.mjs" %APPDIR%
if errorlevel 1 goto :fail

echo [6/6] Done.
echo.
echo Distribution folder: %OUT%
echo Run   : double-click the .exe inside that folder
echo Data  : %%APPDATA%%\SysMLModelChecker  (created on first run)
goto :eof

:fail
echo.
echo BUILD FAILED.
exit /b 1
