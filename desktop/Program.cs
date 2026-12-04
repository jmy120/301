using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SysMLShell;

/// <summary>
/// 程序入口。承担三件交付硬要求：
/// 1) 单实例 —— 重复双击只把已有窗口顶到前面，不起第二套数据库与端口；
/// 2) 无黑控制台 —— OutputType=WinExe，且所有子进程都不继承到控制台；
/// 3) 不弹外部浏览器 —— 界面直接嵌在 WebView2 控件里。
/// </summary>
internal static class Program
{
    private const string MutexName = @"Global\SysMLModelChecker.SingleInstance";

    [STAThread]
    private static void Main()
    {
        // ★ net48 没有 ApplicationConfiguration.Initialize()（那是 .NET 6+ 的源生成器产物），
        //   等价物就是这两句。DPI 感知由 app.manifest 声明（Win7 读 dpiAware=true，
        //   Win10+ 读 dpiAwareness=permonitorv2），不能在代码里调 SetProcessDpiAwarenessContext
        //   —— 那个入口点是 Win10 1703 才有的，Win7 上调用会抛 EntryPointNotFoundException。
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        // Global\ 前缀需要权限；拿不到就退回本机互斥量，避免因权限不足直接起不来。
        Mutex? mutex;
        bool createdNew;
        try
        {
            mutex = new Mutex(true, MutexName, out createdNew);
        }
        catch (UnauthorizedAccessException)
        {
            mutex = new Mutex(true, @"Local\SysMLModelChecker.SingleInstance", out createdNew);
        }

        if (!createdNew)
        {
            mutex.Dispose();
            NativeMethods.FocusExistingWindow();
            return;
        }

        AppDomain.CurrentDomain.UnhandledException += (_, e) => ReportFatal(e.ExceptionObject);
        Application.ThreadException += (_, e) => ReportFatal(e.Exception);

        try
        {
            // 程序目录 = exe 所在目录（单文件发布下 AppContext.BaseDirectory 就是它）；
            // 数据目录 = %APPDATA%，两者不能混。
            string programDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
            string home = AppPaths.ResolveHome();
            using var shell = new ShellContext(programDir, home);
            Application.Run(shell.CreateMainForm());
        }
        catch (Exception ex)
        {
            ReportFatal(ex);
        }
        finally
        {
            mutex.Dispose();
        }
    }

    internal static void ReportFatal(object? error)
    {
        string message = error switch
        {
            null => "未知错误",
            AggregateException agg => agg.InnerException?.Message ?? agg.Message,
            _ => ((Exception)error).Message
        };

        MessageBox.Show(
            "程序启动失败：\n\n" + message +
            "\n\n若问题持续，请将以下目录一并反馈：\n" + AppPaths.ResolveHome(),
            "MBSE模型检验工具",
            MessageBoxButtons.OK,
            MessageBoxIcon.Error);
    }
}

/// <summary>后端与解析端进程的持有者，负责它们的启停与端口分配。</summary>
internal sealed class ShellContext : IDisposable
{
    private const int BackendPort = 18432;
    private const int ParserPort = 13000;

    /// <summary>程序安装目录（只读）：exe 旁边的 app/ 与 runtime/。</summary>
    private readonly string programDir;

    /// <summary>用户数据目录（可写）：%APPDATA%\SysMLModelChecker，装到 Program Files 时那里没有写权限。</summary>
    private readonly string home;
    private Process? backend;

    public ShellContext(string programDir, string home)
    {
        this.programDir = programDir;
        this.home = home;
    }

    public string BaseUrl { get; private set; } = "";

    /// <summary>程序安装目录（exe 所在目录）。MainForm 用它找随包分发的 WebView2 内核。</summary>
    public string ProgramDir => programDir;

    public MainForm CreateMainForm()
    {
        var form = new MainForm();
        form.Shell = this;
        return form;
    }

    /// <summary>启动后端 + 解析端，并等待 HTTP 就绪。</summary>
    public async Task<bool> StartAsync(IProgress<string> log)
    {
        // ★ 重试/二次进入时不许再起一套后端（2026-10-23）。
        //   RetryBoot 会再走进来，早前无条件 StartBackend，每点一次「重试」
        //   就多一个 javaw 进程（FindFreePort 还会顺延出第二个端口），
        //   表现是任务管理器里 java 越积越多。已有健康的就直接复用。
        if (backend != null && !backend.HasExited && !string.IsNullOrEmpty(BaseUrl))
        {
            bool stillUp = await WaitForAsync(BaseUrl + "/api/models/test",
                                              TimeSpan.FromSeconds(3), log).ConfigureAwait(false);
            if (stillUp)
            {
                log.Report("服务已就绪。");
                return true;
            }
            log.Report("上一个服务实例未响应，正在重新启动…");
            try { backend.Kill(); } catch { /* 已经退了就算了 */ }
            backend = null;
        }

        int backendPort = FindFreePort(BackendPort);
        int parserPort = FindFreePort(ParserPort);
        Trace($"enter ports backend={backendPort} parser={parserPort}");

        log.Report($"正在启动服务（端口 {backendPort}）…");

        // 解析端交给后端的 ParserLifecycle 托管（它有 @PreDestroy，能干净收掉子进程）。
        // 桌面壳不重复拉一份 —— 两处都拉会撞端口，且关窗时容易留孤儿。
        backend = StartBackend(backendPort, parserPort);
        Trace($"StartBackend -> {(backend is null ? "null（没找到 jar）" : "pid " + SafePid(backend))}");

        if (backend is null)
        {
            log.Report($"后端启动失败：在 {Path.Combine(programDir, "app")} 下找不到 sysml-server.jar。\n"
                        + $"程序目录：{programDir}");
            return false;
        }

        BaseUrl = $"http://127.0.0.1:{backendPort}";
        bool ready = await WaitForAsync(BaseUrl + "/api/models/test", TimeSpan.FromSeconds(120), log)
                     .ConfigureAwait(false);
        Trace($"WaitForAsync -> {ready}");

        if (ready)
        {
            log.Report("服务已就绪。");
        }

        return ready;
    }

    private int SafePid(Process p)
    {
        try { return p.Id; } catch { return -1; }
    }

    /// <summary>
    /// 启动链路的落盘追踪（SYSML_SHELL_TRACE=1 时经 DebugDiag 生效，交付版不写文件）。
    ///
    /// 为什么需要它 —— 2026-10-07 踩过一个很隐蔽的坑：
    /// `BootAsync()` 的调用方式是 fire-and-forget（`_ = BootAsync()`），
    /// 于是**进入方法后、第一个 await 之前**抛出的异常没有任何人观察，被静默吞掉。
    /// 当时的现象是：加载页一直转、进度条走到 100% 也不跳转、状态文字停在
    /// "正在准备运行环境…" 永不更新、控制台无输出、没有崩溃转储、端口不起来。
    /// 单看界面完全猜不到问题在哪。
    ///
    /// 有了这几行落盘记录，一眼就能看出"执行到哪一句就断了"，
    /// 再配合 BootAsync 里的分步日志即可定位到具体成员。
    /// </summary>
    private static void Trace(string msg) => DebugDiag.Log("boot: " + msg);

    private Process? StartBackend(int backendPort, int parserPort)
    {
        // 程序文件一律从安装目录取；只有数据目录落在 %APPDATA%。
        // 早前把两者都写成 home，结果 jar 在 %APPDATA%\app\ 下永远找不到，
        // 表现是「数据目录建好了但服务起不来」。
        string launcher = Path.Combine(programDir, "app", "SysMLServer.exe");
        string jar = Path.Combine(programDir, "app", "sysml-server.jar");
        string storage = Path.Combine(home, "data");
        // 末尾分隔符不能省：Spring Boot 4 的 ConfigDataLocationResolver
        // 靠这个区分「目录」和「文件」，少了会抛 IllegalStateException。
        string extraConfig = Path.Combine(programDir, "app", "config") + Path.DirectorySeparatorChar;

        // H2 库路径是相对工作目录的 ./data，所以工作目录必须落在 %APPDATA%，
        // 不能是安装目录 —— 装到 Program Files 时那里不可写。
        Directory.CreateDirectory(storage);

        if (File.Exists(launcher))
        {
            return StartHidden(storage, launcher,
                $"--server.port={backendPort}",
                // ★ 只绑回环（2026-10-19 加）。绑 0.0.0.0 时 Windows 防火墙会弹
                //   "Windows 安全警报：是否允许 OpenJDK Platform binary 访问网络"，
                //   那个对话框键盘注入点不动（实测 Esc / Enter / Alt+A / Tab+Space 全无效），
                //   用户还得手动确认一次才能看到界面 —— 明显不该出现在交付软件里。
                //   绑 127.0.0.1 后不触发防火墙，顺带也更安全（外部访问不到）。
                "--server.address=127.0.0.1",
                $"--parser.base-url=http://127.0.0.1:{parserPort}",
                "--parser.autostart=if-absent",
                $"--parser.node-exe={Path.Combine(programDir, "runtime", "node", "node.exe")}",
                $"--parser.script={Path.Combine(programDir, "runtime", "node", "parser-server.mjs")}",
                $"--app.storage-dir={storage}",
                $"--spring.config.additional-location={extraConfig}");
        }

        if (File.Exists(jar))
        {
            string java = Path.Combine(programDir, "runtime", "jre", "bin", "javaw.exe");
            if (!File.Exists(java))
            {
                java = "javaw.exe";
            }

            return StartHidden(storage, java,
                "-Dfile.encoding=UTF-8",
                $"-Dsysml.app.home={home}",
                "-jar", jar,
                $"--server.port={backendPort}",
                "--server.address=127.0.0.1",
                $"--parser.base-url=http://127.0.0.1:{parserPort}",
                "--parser.autostart=if-absent",
                $"--parser.node-exe={Path.Combine(programDir, "runtime", "node", "node.exe")}",
                $"--parser.script={Path.Combine(programDir, "runtime", "node", "parser-server.mjs")}",
                $"--app.storage-dir={storage}",
                $"--spring.config.additional-location={extraConfig}");
        }

        return null;
    }

    private static Process StartHidden(string workingDir, string file, params string[] args)
    {
        var psi = new ProcessStartInfo(file)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden,
            WorkingDirectory = workingDir,
            // net48 没有 ProcessStartInfo.ArgumentList（.NET Core 2.1+ 才有），
            // 只能自己拼命令行。必须按 Windows 的引号规则转义 ——
            // --spring.config.additional-location=C:\...\config\ 这种
            // "含空格 + 结尾反斜杠" 的参数，直接拼成 "…\config\" 会把收尾引号转义掉，
            // 后面的参数全部串位。
            Arguments = JoinArgs(args),
        };

        return Process.Start(psi)
               ?? throw new InvalidOperationException("无法启动 " + file);
    }

    /// <summary>按 Windows 命令行解析规则拼接参数（等价于 .NET Core 的 ArgumentList）。</summary>
    private static string JoinArgs(string[] args)
    {
        var sb = new StringBuilder();
        foreach (string a in args)
        {
            if (sb.Length > 0)
            {
                sb.Append(' ');
            }
            sb.Append(QuoteArg(a));
        }
        return sb.ToString();
    }

    private static string QuoteArg(string a)
    {
        if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0)
        {
            return a;
        }

        var sb = new StringBuilder();
        sb.Append('"');
        int backslashes = 0;
        foreach (char c in a)
        {
            if (c == '\\')
            {
                backslashes++;
                continue;
            }

            if (c == '"')
            {
                sb.Append('\\', backslashes * 2 + 1);
                sb.Append('"');
                backslashes = 0;
                continue;
            }

            sb.Append('\\', backslashes);
            backslashes = 0;
            sb.Append(c);
        }

        // 结尾的反斜杠必须双写，否则 "…\" 会把收尾引号转义掉
        sb.Append('\\', backslashes * 2);
        sb.Append('"');
        return sb.ToString();
    }

    private static async Task<bool> WaitForAsync(string url, TimeSpan timeout, IProgress<string> log)
    {
        using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(3) };
        DateTime deadline = DateTime.UtcNow + timeout;

        while (DateTime.UtcNow < deadline)
        {
            try
            {
                using var resp = await client.GetAsync(url).ConfigureAwait(false);
                if (resp.IsSuccessStatusCode)
                {
                    return true;
                }
            }
            catch
            {
                // 服务还没起来，继续等。
            }

            await Task.Delay(400).ConfigureAwait(false);
        }

        log.Report("等待服务就绪超时。");
        return false;
    }

    /// <summary>找空闲端口。首选 preferred，被占用就顺延，最多试 50 个。</summary>
    internal static int FindFreePort(int preferred)
    {
        for (int port = preferred; port < preferred + 50; port++)
        {
            if (IsFree(port))
            {
                return port;
            }
        }

        throw new InvalidOperationException("找不到可用端口。");
    }

    private static bool IsFree(int port)
    {
        try
        {
            var l = new TcpListener(IPAddress.Loopback, port);
            l.Start();
            l.Stop();
            return true;
        }
        catch (SocketException)
        {
            return false;
        }
    }

    public void Dispose()
    {
        Kill(backend);
        backend = null;
    }

    private static void Kill(Process? p)
    {
        if (p is null)
        {
            return;
        }

        try
        {
            if (!p.HasExited)
            {
                // net48 没有 Kill(entireProcessTree: true)（.NET Core 3.0+ 才有）。
                // 这里必须连子孙一起收 —— 后端是 javaw.exe，解析端 node.exe 是它拉起的子进程，
                // 只杀父进程会留下孤儿 node 占着 13000 端口，下次启动撞端口。
                // taskkill /T 就是做这件事的系统命令。
                try
                {
                    var psi = new ProcessStartInfo("taskkill", "/PID " + p.Id + " /T /F")
                    {
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        WindowStyle = ProcessWindowStyle.Hidden,
                    };
                    using Process? tk = Process.Start(psi);
                    tk?.WaitForExit(5000);
                }
                catch
                {
                    // taskkill 不可用时退回单进程杀
                }

                p.WaitForExit(5000);
                if (!p.HasExited)
                {
                    p.Kill();
                    p.WaitForExit(3000);
                }
            }
        }
        catch
        {
            // 进程可能已自行退出，忽略。
        }
        finally
        {
            p.Dispose();
        }
    }
}

internal static class AppPaths
{
    /// <summary>
    /// 程序数据根目录。装到 Program Files 时 exe 所在目录不可写，
    /// 所以一切会落盘的东西（数据库、上传、导出）都放 %APPDATA%。
    /// </summary>
    public static string ResolveHome()
    {
        string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        string home = Path.Combine(appData, "SysMLModelChecker");
        Directory.CreateDirectory(home);
        return home;
    }
}

internal static class NativeMethods
{
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    /// <summary>把已运行实例的窗口顶到前台，避免用户以为"双击没反应"。</summary>
    public static void FocusExistingWindow()
    {
        try
        {
            Process current = Process.GetCurrentProcess();
            foreach (Process p in Process.GetProcessesByName(current.ProcessName))
            {
                if (p.Id == current.Id || p.MainWindowHandle == IntPtr.Zero)
                {
                    continue;
                }

                ShowWindow(p.MainWindowHandle, 9);   // SW_RESTORE
                SetForegroundWindow(p.MainWindowHandle);
                break;
            }
        }
        catch
        {
            // 拿不到窗口句柄就静默退出，用户手动点任务栏即可。
        }
    }
}