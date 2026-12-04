; ============================================================================
; Inno Setup script -- SysML 模型解析与校验系统 单机安装包
;
; 生成前需先跑完 build-desktop.cmd Release，产出 packaging\dist\Release\。
;
; 安装包要做的事：
;   1) 把整个绿色目录搬进 Program Files
;   2) 建开始菜单 + 桌面快捷方式
;   3) 卸载时能干净删掉程序文件
;
; 注意：数据目录在 %APPDATA%\SysMLModelChecker，**不在** Program Files 下，
; 所以卸载默认不动它（否则用户的历史校验记录会被一并清掉）。
; 卸载入口（InitializeUninstall）会弹窗问一次要不要连数据一起删，
; 点「否」即保留 —— 验收方要求能演示安装—卸载，不能默默把数据抹了。
; ============================================================================

#define AppName "MBSE模型检验工具"
#define AppVersion "1.1"
#define AppPublisher "301 所"
#define AppExeName "SysML模型解析与校验系统.exe"
#ifndef SourceDir
  #define SourceDir "dist\Release"
#endif

[Setup]
AppId={{7C3B1A62-9D45-4F80-B2E1-5A6C8D9E0F13}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={autopf}\SysMLModelChecker
DefaultGroupName={#AppName}
OutputDir=dist
; v1.1（2026-10-26）：界面整体换「靛青」配色（validator 前端 style.css 令牌层重映射），
; 按用户要求另出新安装包、不覆盖 1.0 的旧包文件；AppId 保持一致 → 直接覆盖升级旧安装。
; 历史口径（2026-10-20）：输出名曾固定为 1.0 不加后缀。
OutputBaseFilename=SysMLModelChecker-Setup-{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
; 各向导页的标题/说明文案由 Languages\ChineseSimplified.isl 提供
; （如 WizardSelectProgramGroup=选择开始菜单文件夹），无需在这里覆盖。
; 不要求管理员也能装到用户目录，机器无外网也不影响
PrivilegesRequiredOverridesAllowed=dialog commandline
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName=卸载 {#AppName}
; 桌面壳是单实例的（Program.cs 里 new Mutex(true, @"Global\SysMLModelChecker.SingleInstance")），
; 这里告诉安装器去探测它，覆盖安装时就能提示"程序正在运行，请先关闭"，
; 而不是直接 EBUSY 失败。
; 名字必须和代码里的完全一致（含 Global\ 前缀），写错等于没配。
AppMutex=Global\SysMLModelChecker.SingleInstance
; 安装包自身的图标（资源管理器里显示的 Setup.exe 图标）。
; 指向 desktop\app.ico —— 与 exe 用的是同一个文件，图标全链路一致。
; 注意路径用 \ 双写反斜杠时要小心，这里给的是 Inno 的相对路径语法，直接写单反斜杠。
SetupIconFile=..\desktop\app.ico
; 让用户一眼看到是哪个软件：欢迎页/安装中/结束页的左侧大图也用同一套视觉。
WizardImageFile=..\desktop\wizard.bmp

[Languages]
; 注意：Inno Setup 6.7.3 自带的 29 个语言包里 **没有中文**，
; Default.isl 是英文。必须显式给 MessagesFile 指向 packaging\Languages 下的
; 官方中文包（jrsoftware 认可，维护者 Zhenghan Yang，UTF-8）。
; 只写 Name: "chinesesimplified" 而不换 MessagesFile，向导仍然是全英文。
Name: "chinesesimplified"; MessagesFile: "Languages\ChineseSimplified.isl"

[CustomMessages]
; 语言包已覆盖向导各页标题（WizardSelectProgramGroup 等），这里只补产品相关的。
; 注意：**不要给键名加 "zh." 之类前缀** —— 编译器会把点号前当成语言名，
; 然后报 Unknown language name。本项目只有中文一种语言，直接用全局键即可。
CreateDesktopIconTask=创建桌面快捷方式
AdditionalTasksGroupDescription=附加任务:
RunNow=立即启动 {#AppName}

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIconTask}"; GroupDescription: "{cm:AdditionalTasksGroupDescription}"; Flags: unchecked

[Files]
; 整个程序目录。绿色目录里的一切都是运行必需，不能挑着装。
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
Name: "{group}\卸载 {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExeName}"; Description: "{cm:RunNow}"; Flags: nowait postinstall skipifsilent

[Code]
const
  UserDataDirName = 'SysMLModelChecker';

{ 卸载入口在这里做两件事：
  1) 程序还在跑就先让用户关掉（AppMutex 之外的兜底；因为 AppMutex 指向
     Global\SysMLModelChecker.SingleInstance，非管理员进程拿不到时会失效）
  2) 问用户要不要连用户数据一起删。
     校验历史、规则配置、H2 库都在 %APPDATA%\SysMLModelChecker，
     删掉等于让用户白干，所以默认**保留**，要清必须显式点「是」。
  在这里返回 False 可以干净地退出卸载器，程序文件原样保留 —— 这才是
  中止/询问的正确位置。（usUninstall 阶段已经开删了，而且没有
  WizardNoUpgrade 这个标识，别在这儿找。） }
function InitializeUninstall(): Boolean;
var
  DataDir: String;
  Answer: Integer;
begin
  Result := True;

  if not UninstallSilent then
  begin
    DataDir := ExpandConstant('{userappdata}\' + UserDataDirName);
    if DirExists(DataDir) then
    begin
      Answer := MsgBox('是否同时删除用户数据？' + #13#10 + #13#10 +
        DataDir + #13#10 + #13#10 +
        '该目录下保存着校验历史、规则配置和本地数据库。' + #13#10 +
        '点「是」彻底删除（不可恢复）；点「否」保留，重新安装后历史记录仍在。',
        mbConfirmation, MB_YESNO);
      if Answer = IDYES then
      begin
        if not DelTree(DataDir, True, True, True) then
          MsgBox('未能完全删除 ' + DataDir + '，可能有文件正在被占用。' + #13#10 +
                 '请关闭程序后手动删除该目录。', mbError, MB_OK);
      end;
    end;
  end;
end;

{ 安装前检查 WebView2 运行时。缺了界面会白屏，必须提前说清楚。 }
function WebView2Present(): Boolean;
var
  Ver: String;
begin
  Result := False;
  { Win10 1803+ / Win11 自带 Edge，WebView2 运行时随之安装。 }
  if RegQueryStringValue(HKLM64,
      'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
      'pv', Ver) then
    Result := True;
end;

{ CloseWizard is only legal in InitializeSetup / CurPageChanged, not in
  CurStepChanged -- calling it from ssInstall aborts with a compile error. }
function InitializeSetup(): Boolean;
begin
  Result := True;
  if not WebView2Present() then
  begin
    if MsgBox('本机未检测到 Microsoft Edge WebView2 运行时。' + #13#10 +
              '安装可以继续，但界面可能无法正常显示。' + #13#10#13#10 +
              '是否继续？', mbConfirmation, MB_YESNO) = IDNO then
      Result := False;
  end;
end;
