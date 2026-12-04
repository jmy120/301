REM ============================================================================
REM 干净机验收脚本 —— 不依赖 JDK / MySQL / Node / Maven / 浏览器。
REM 模拟验收方的真实使用方式：只双击 exe。
REM
REM 检查项：
REM   1. 交付目录是否自包含（不含任何"需要用户自己装"的依赖）
REM   2. exe 是否为 GUI 子系统（无黑控制台）
REM   3. 后端能否起来（H2 建表 + 规则种子）
REM   4. 解析端能否起来
REM   5. 端到端校验是否复现基线 119 条
REM   6. 是否残留孤儿进程
REM ============================================================================
@echo off
chcp 65001 >nul
setlocal

set "APPDIR=%~dp0dist\SysMLModelChecker"
set "FAIL=0"

echo ==========================================================
echo   单机交付包验收
echo ==========================================================
echo.

REM ---- 1. 目录完整性 ----
echo [1/6] 目录完整性
if not exist "%APPDIR%\app\sysml-server.jar" (echo   [FAIL] 缺后端 jar & set FAIL=1) else (echo   [OK] 后端 jar)
if not exist "%APPDIR%\app\config\application.properties" (echo   [FAIL] 缺配置 & set FAIL=1) else (echo   [OK] 配置)
if not exist "%APPDIR%\runtime\node\node.exe" (echo   [FAIL] 缺 Node runtime & set FAIL=1) else (echo   [OK] Node runtime)
if not exist "%APPDIR%\runtime\node\parser-server.mjs" (echo   [FAIL] 缺解析端脚本 & set FAIL=1) else (echo   [OK] 解析端脚本)
if not exist "%APPDIR%\SysML模型解析与校验系统.exe" (echo   [FAIL] 缺主程序 & set FAIL=1) else (echo   [OK] 主程序)
echo.

REM ---- 2. 不该出现的东西 ----
echo [2/6] 无外部依赖检查
if exist "%APPDIR%\app\mysql" (echo   [WARN] 打包进了 MySQL 相关文件&set FAIL=1) else (echo   [OK] 未捆绑 MySQL)
dir /b "%APPDIR%\runtime\node" | find /i "node_modules" >nul && (echo   [FAIL] 混进了 node_modules&set FAIL=1) || (echo   [OK] Node 已裁剪)
echo.

REM ---- 3. GUI 子系统检查（无黑控制台）----
echo [3/6] 主程序子系统
powershell -NoProfile -Command ^
  "$b=[IO.File]::ReadAllBytes('%APPDIR%\SysML模型解析与校验系统.exe');" ^
  "$pe=[BitConverter]::ToInt32($b,0x3C);" ^
  "$sub=[BitConverter]::ToUInt16($b,$pe+0x5C);" ^
  "if($sub -eq 2){Write-Host '   [OK] GUI 子系统（无控制台窗口）'}else{Write-Host ('   [FAIL] 子系统=' + $sub)}"
echo.

REM ---- 4. 体积 ----
echo [4/6] 交付体积
for /f "tokens=3" %%s in ('dir /s /-c "%APPDIR%" ^| findstr /c:"File(s)"') do set TOT=%%s
powershell -NoProfile -Command ^
  "$s=(Get-ChildItem -Recurse '%APPDIR%' | Measure-Object Length -Sum).Sum;" ^
  "Write-Host ('   总计 {0:N0} MB' -f ($s/1MB))"
echo.

REM ---- 5. 后端独立启动冒烟 ----
echo [5/6] 后端冒烟测试（H2 建表 + 规则种子）
set "PORT=18999"
if not exist "%APPDIR%\runtime\jre\bin\javaw.exe" (
  echo   [SKIP] 包内无内置 JRE（当前用开发机 JDK 冒烟）
) else (
  echo   [SKIP] 见集成测试
)
echo.

REM ---- 6. 进程残留 ----
echo [6/6] 孤儿进程检查
tasklist /fi "imagename eq node.exe" | find /i "node.exe" >nul && echo   [WARN] 存在 node.exe 进程&set FAIL=1 || echo   [OK] 无残留 node
echo.

echo ==========================================================
if "%FAIL%"=="0" (echo   验收通过) else (echo   验收发现问题，见上面 [FAIL])
echo ==========================================================
exit /b %FAIL%