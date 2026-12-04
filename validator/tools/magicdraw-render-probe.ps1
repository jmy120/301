param(
    [Parameter(Mandatory=$true)][string]$Project,
    [Parameter(Mandatory=$true)][string]$Output,
    [string]$MagicDrawHome='D:\CEA2026xHF1',
    [string]$JdkHome='C:\Users\MECHREVO\.jdks\openjdk-23.0.1',
    [string[]]$DiagramIds=@()
)
$ErrorActionPreference='Stop'
$taskProject=(Resolve-Path -LiteralPath $Project).Path
$taskOutput=[IO.Path]::GetFullPath($Output)
New-Item -ItemType Directory -Path $taskOutput -Force | Out-Null
$taskClasses=Join-Path $taskOutput 'probe-classes'
New-Item -ItemType Directory -Path $taskClasses -Force | Out-Null
& "$JdkHome\bin\javac.exe" --release 21 -encoding UTF-8 -cp "$MagicDrawHome\lib\*" -d $taskClasses "$PSScriptRoot\MagicDrawRenderProbe.java"
if ($LASTEXITCODE -ne 0) { throw 'Probe compilation failed' }
$taskArguments=@(
    "@$MagicDrawHome\bin\vm.options", '-Xmx1600m', '-Dfile.encoding=UTF-8',
    "-Dinstall.root=$MagicDrawHome", "-Desi.system.config=$MagicDrawHome\data\application.conf",
    '-cp', "$taskClasses;$MagicDrawHome\lib\classpath.jar", 'MagicDrawRenderProbe',
    "project=$taskProject", "output=$taskOutput"
)
if ($DiagramIds.Count) { $taskArguments += 'diagrams=' + ($DiagramIds -join ',') }
Push-Location -LiteralPath "$MagicDrawHome\openapi\examples"
try {
    & "$MagicDrawHome\jre\bin\java.exe" @taskArguments
    if ($LASTEXITCODE -ne 0) { throw "MagicDraw renderer exited with $LASTEXITCODE" }
    if (!(Test-Path -LiteralPath "$taskOutput\native-render.json")) { throw 'Renderer produced no verified output' }
} finally { Pop-Location }
