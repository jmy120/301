; ============================================================================
; Inno Setup script -- SysML 模型解析与校验系统 · Win7 一键安装包
;
; 与 installer.iss（.NET 8 单文件版）的区别：
;   * 源目录是 dist\Win7（.NET FW 4.8 壳 + app + runtime + webview2 全量绿色目录）
;   * 内置三个 .NET FW 4.8 前置补丁（prereq\），目标机无需联网
;   * 装补丁的顺序固定：KB4490628 -> KB4474419 -> ndp48，错序会报"操作系统不受支持"
;   * 补丁装完**绝不自动重启**（ndp48 后立即重启会进启动修复，实测过）
;
; 生成前需先跑 assemble_win7.py，产出 packaging\dist\Win7\。
; ============================================================================

#define AppName "MBSE模型检验工具"
#define AppVersion "1.0"
#define BuildStamp "win7"
#define AppPublisher "301 所"
#define AppExeName "SysML模型解析与校验系统.exe"
#define SourceDir "dist\Win7"
#define PrereqDir "prereq"

[Setup]
; Win7 包用独立 AppId：与 .NET 8 单文件版是两种交付形态，
; 共用 AppId 会让"覆盖安装"跨形态误判，卸载时互相干扰。
AppId={{8A3F2C71-5B6D-4E19-9C2A-7D4E1F0B3A55}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
; 显式给四段式版本号：不写的话资源里的 FileVersion 会显示成 "1.0.X"。
VersionInfoVersion=1.0.0.0
VersionInfoCompany={#AppPublisher}
VersionInfoDescription={#AppName} Win7 一键安装包
; 固定默认到系统盘根目录：路径无空格，与现场验证用的 C:\SysMLWin7 一致。
DefaultDirName={sd}\SysMLWin7
DisableDirPage=no
DefaultGroupName={#AppName}
AllowNoIcons=yes
OutputDir=dist
OutputBaseFilename=SysMLModelChecker-Setup-{#AppVersion}-{#BuildStamp}
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
; 需要管理员：装 KB 补丁、写系统盘根目录都要提权。
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; 6.1sp1 = Windows 7 SP1。SP1 是硬门槛：.NET 4.8 与 WebView2 109 都要求 SP1。
; 写成 6.1.7601 会被 Inno 降级成 6.1（只比 build），无 SP1 的机器也能装进来。
MinVersion=6.1sp1
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName=卸载 {#AppName}
; 壳是单实例的（Program.cs 里 new Mutex(true, @"Global\SysMLModelChecker.SingleInstance")），
; 名字必须和代码完全一致，写错等于没配。
AppMutex=Global\SysMLModelChecker.SingleInstance
CloseApplications=yes
RestartApplications=no
; 补丁装完后由本脚本自己在完成页提示重启，不走 Inno 的自动重启路径。
RestartIfNeededByRun=no
SetupIconFile=..\desktop\app.ico
WizardImageFile=..\desktop\wizard.bmp
; 小图必须是 55x55 一类的小尺寸。直接复用 164x314 的大图会被硬压变形。
WizardSmallImageFile=..\desktop\wizard-small.bmp

[Languages]
; Inno 6.7.3 自带的 29 个语言包里没有中文，必须显式指向官方中文包。
Name: "chinesesimplified"; MessagesFile: "Languages\ChineseSimplified.isl"

[CustomMessages]
CreateDesktopIconTask=创建桌面快捷方式
AdditionalTasksGroupDescription=附加任务:
RunNow=立即启动 {#AppName}

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIconTask}"; GroupDescription: "{cm:AdditionalTasksGroupDescription}"

[Files]
; 固实压缩包先放依赖，供 PrepareToInstall 在普通文件复制前主动释放。
Source: "{#PrereqDir}\windows6.1-kb4490628-x64.msu"; Flags: dontcopy
Source: "{#PrereqDir}\windows6.1-kb4474419-v3-x64.msu"; Flags: dontcopy
Source: "{#PrereqDir}\ndp48-x86-x64-allos-enu.exe"; Flags: dontcopy

; --- 桌面壳本体：exe + 全部依赖 DLL ---
Source: "{#SourceDir}\*.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceDir}\*.exe.config"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#SourceDir}\*.dll"; DestDir: "{app}"; Flags: ignoreversion

; --- 后端与运行时 ---
Source: "{#SourceDir}\app\*"; DestDir: "{app}\app"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#SourceDir}\runtime\*"; DestDir: "{app}\runtime"; Flags: ignoreversion recursesubdirs createallsubdirs

; --- WebView2 109 固定版内核（绿色，免安装）---
Source: "{#SourceDir}\webview2\*"; DestDir: "{app}\webview2"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
Name: "{group}\卸载 {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Run]
; 装完 .NET 4.8 的那一轮不自动启动（完成页会取消这个勾选），
; 必须先重启让运行时完成注册，否则壳会在加载 CLR 时失败。
Filename: "{app}\{#AppExeName}"; Description: "{cm:RunNow}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; 用 /T 杀整个进程树：壳是父进程，javaw 和 node 都是它拉起的子进程。
; 比按镜像名杀 javaw.exe 安全 —— 后者会误伤用户其它 Java 程序。
Filename: "{sys}\taskkill.exe"; Parameters: "/F /T /IM ""{#AppExeName}"""; Flags: runhidden; RunOnceId: "KillShell"

[Code]
const
  UserDataDirName = 'SysMLModelChecker';
  { 528040 = .NET Framework 4.8 的 Release 值；Win7 上 4.7.2 是 461808 }
  DotNet48Release = 528040;
  { wusa.exe 的成功码：0 成功，3010 需重启，2359302 已安装 }
  WUSA_OK        = 0;
  WUSA_REBOOT    = 3010;
  WUSA_PRESENT   = 2359302;

var
  PatchesInstalled: Boolean;

{ ---------- 基础探测 ---------- }

function DotNetRelease(): Cardinal;
var
  Rel: Cardinal;
begin
  Result := 0;
  if RegQueryDWordValue(HKLM64,
      'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Rel) then
    Result := Rel
  else if RegQueryDWordValue(HKLM32,
      'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Rel) then
    Result := Rel;
end;

{ tasklist + findstr 的返回码比解析文本可靠，不受系统语言影响。 }
function ProcessExists(const Name: String): Boolean;
var
  Code: Integer;
begin
  Result := False;
  if Exec(ExpandConstant('{cmd}'),
          '/c tasklist /nh /fi "imagename eq ' + Name + '" | find /i "' + Name + '" >nul',
          '', SW_HIDE, ewWaitUntilTerminated, Code) then
    Result := (Code = 0);
end;

{ wusa 是异步的：命令返回时 CBS 还在提交。此时如果继续装下一个补丁或者重启，
  会撞上"启动修复"。必须等 TrustedInstaller 彻底退出再往下走。 }
procedure WaitCbsIdle();
var
  I: Integer;
begin
  Sleep(2500);
  for I := 1 to 150 do
  begin
    if not ProcessExists('TrustedInstaller.exe') then
      Break;
    Sleep(4000);
  end;
  { 进程退出后 CBS 还要落盘一点收尾，留 5 秒余量。}
  Sleep(5000);
end;

{ ---------- 补丁安装 ---------- }

procedure ExtractPrerequisites();
begin
  ExtractTemporaryFile('windows6.1-kb4490628-x64.msu');
  ExtractTemporaryFile('windows6.1-kb4474419-v3-x64.msu');
  ExtractTemporaryFile('ndp48-x86-x64-allos-enu.exe');
end;

function InstallMsu(const FileName: String): Boolean;
var
  Code: Integer;
  Full: String;
begin
  Full := ExpandConstant('{tmp}\') + FileName;
  if not FileExists(Full) then
  begin
    Result := False;
    Exit;
  end;

  WizardForm.StatusLabel.Caption := '正在安装 ' + FileName + '（请勿关闭）...';
  WizardForm.Refresh;

  Result := Exec(ExpandConstant('{sys}\wusa.exe'),
                 '"' + Full + '" /quiet /norestart',
                 '', SW_HIDE, ewWaitUntilTerminated, Code);

  if not Result then
    Exit;

  if (Code <> WUSA_OK) and (Code <> WUSA_REBOOT) and (Code <> WUSA_PRESENT) then
  begin
    Result := False;
    Exit;
  end;

  WaitCbsIdle();
  Result := True;
end;

function InstallDotNet48(): Boolean;
var
  Code: Integer;
  Full: String;
begin
  Full := ExpandConstant('{tmp}\ndp48-x86-x64-allos-enu.exe');
  if not FileExists(Full) then
  begin
    Result := False;
    Exit;
  end;

  WizardForm.StatusLabel.Caption := '正在安装 .NET Framework 4.8（约 3-5 分钟，请勿关闭）...';
  WizardForm.Refresh;

  { /norestart 绝不能省。ndp48 自己重启会直接进启动修复。}
  Result := Exec(Full, '/q /norestart', '', SW_HIDE, ewWaitUntilTerminated, Code);

  { 0 = 成功；3010 = 需重启（正常）；1641 = 安装器已自行发起重启（也算成功）。
    5100 = 系统不支持，其余一律按失败处理。}
  if Result then
    Result := (Code = 0) or (Code = WUSA_REBOOT) or (Code = 1641);
end;

{ ---------- 生命周期 ---------- }

function InitializeSetup(): Boolean;
begin
  Result := True;

  { MinVersion 已经拦了 SP1 和 32 位，这里只做一句人话提示。}
  if not IsWin64 then
  begin
    MsgBox('本软件为 64 位程序，只能安装在 64 位 Windows 7 SP1 上。',
           mbError, MB_OK);
    Result := False;
  end;
end;

{ 补丁在这里装：文件复制之前。好处是补丁失败时能干净中止，
  不会留下一个"文件都在但跑不起来"的半成品安装。 }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Rel: Cardinal;
  Code: Integer;
begin
  Result := '';
  PatchesInstalled := False;

  Rel := DotNetRelease();
  if Rel >= DotNet48Release then
  begin
    { 已经满足，整段跳过。重复装 4.8 会失败，用户会看到一串错误。}
    Exit;
  end;

  if MsgBox('本机尚未安装 .NET Framework 4.8（检测到 Release=' + IntToStr(Rel) + '）。' + #13#10 + #13#10 +
            '软件运行必须依赖它，安装程序将依次安装以下三个官方组件：' + #13#10 +
            '   1. KB4490628   服务堆栈更新' + #13#10 +
            '   2. KB4474419   SHA-2 代码签名补丁' + #13#10 +
            '   3. .NET Framework 4.8 运行时' + #13#10 + #13#10 +
            '全程约 5-10 分钟，中途请勿关闭窗口。' + #13#10 +
            '安装完成后需要重启电脑，软件才能正常启动。' + #13#10 + #13#10 +
            '是否继续？', mbConfirmation, MB_OKCANCEL) <> IDOK then
  begin
    Result := '用户取消了 .NET Framework 4.8 的安装。';
    Exit;
  end;

  try
    ExtractPrerequisites();
  except
    Result := '安装依赖文件释放失败：' + GetExceptionMessage();
    Exit;
  end;

  { 补丁走 Windows Update 引擎，服务没起来会静默失败。启动一下无害。}
  Exec(ExpandConstant('{sys}\net.exe'), 'start wuauserv',
       '', SW_HIDE, ewWaitUntilTerminated, Code);

  if not InstallMsu('windows6.1-kb4490628-x64.msu') then
  begin
    Result := 'KB4490628 安装失败。' + #13#10 +
              '请确认本机为 Windows 7 SP1 且 Windows Update 服务可用，然后重试。';
    Exit;
  end;

  if not InstallMsu('windows6.1-kb4474419-v3-x64.msu') then
  begin
    Result := 'KB4474419 安装失败。' + #13#10 +
              '请确认前一步 KB4490628 已成功安装，然后重试。';
    Exit;
  end;

  if not InstallDotNet48() then
  begin
    Result := '.NET Framework 4.8 安装失败。' + #13#10 +
              '请手动运行安装包内的 ndp48-x86-x64-allos-enu.exe 后再试。';
    Exit;
  end;

  PatchesInstalled := True;
  { 刻意不设 NeedsRestart：由完成页统一提示，避免 Inno 弹出"立即重启"
     把用户带进 ndp48 尚未落盘的重启窗口。}
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpFinished then
  begin
    if PatchesInstalled then
    begin
      { 只有刚装完 .NET 4.8 才要取消"立即启动"：此时运行时还没生效，启动必然失败。}
      if WizardForm.RunList.Items.Count > 0 then
        WizardForm.RunList.Checked[0] := False;

      WizardForm.FinishedLabel.Caption :=
        '安装完成。' + #13#10 + #13#10 +
        '⚠ 本机原来没有 .NET Framework 4.8，安装程序已一并装好，' + #13#10 +
        '但必须重启电脑后它才生效。' + #13#10 + #13#10 +
        '请先重启，再双击桌面上的「{#AppName}」启动。' + #13#10 + #13#10 +
        '（安装位置：' + ExpandConstant('{app}') + '）';
    end
    else
      WizardForm.FinishedLabel.Caption :=
        '安装完成。' + #13#10 + #13#10 +
        '双击桌面上的「{#AppName}」即可启动。' + #13#10 +
        '首次启动约 40-60 秒（要建本地数据库），之后约 15-20 秒。' + #13#10 + #13#10 +
        '（安装位置：' + ExpandConstant('{app}') + '）';
  end;
end;

{ 卸载：先确认关程序，再问要不要连用户数据一起删。
  数据在 %APPDATA%\SysMLModelChecker，删掉等于校验历史全丢，默认保留。 }
function InitializeUninstall(): Boolean;
var
  DataDir: String;
begin
  Result := True;

  DataDir := ExpandConstant('{userappdata}\' + UserDataDirName);
  if UninstallSilent or not DirExists(DataDir) then
    Exit;

  if MsgBox('是否同时删除用户数据？' + #13#10 + #13#10 +
            DataDir + #13#10 + #13#10 +
            '该目录下保存着校验历史、规则配置和本地数据库。' + #13#10 +
            '点「是」彻底删除（不可恢复）；点「否」保留，重新安装后历史记录仍在。',
            mbConfirmation, MB_YESNO) = IDYES then
  begin
    if not DelTree(DataDir, True, True, True) then
      MsgBox('未能完全删除 ' + DataDir + '，可能有文件正在被占用。' + #13#10 +
             '请关闭程序后手动删除该目录。', mbError, MB_OK);
  end;
end;
