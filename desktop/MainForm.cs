using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SysMLShell;

/// <summary>
/// 主窗口。自绘标题栏（无系统边框）+ WebView2 内嵌页面。
///
/// 三件事必须一起做，否则会出_visible bug：
///   1) 启动占位层必须在 WebView2 导航完成时**真正移除**（不是 Visible=false）。
///      早前只把占位层里的标题/状态设为不可见、外层 Panel 还在，
///      结果页面正中留着一块 420x190 的深色矩形，鼠标点不掉。
///   0) 加载页必须"整页自绘 + 双缓冲"（LoadingView），
///      不能再用"透明子控件浮在现画渐变的父面板上"那种写法 —— 那种写法
///      每次改文字都会把整屏背景连带重画，表现为每秒闪一次。
///   2) 标题栏颜色与前端 css 的 --title-a/--title-b 保持一致（见 style.css），
///      两条深色栏接缝才看不出来，整体才是"一体"的。
///   3) programDir/home 的区分在 Program.cs，本文件只管界面。
/// </summary>
internal sealed class MainForm : Form
{
    // ── 配色：与 validator/src/main/resources/static/css/style.css 的 :root 对齐 ──
    private static readonly Color TitleA = ColorTranslator.FromHtml("#F4F6F5"); // 与前端顶栏同色
    private static readonly Color TitleB = ColorTranslator.FromHtml("#F4F6F5");
    private static readonly Color TitleText = ColorTranslator.FromHtml("#14191A");
    private static readonly Color AccentBlue = ColorTranslator.FromHtml("#1B6C80");
    private static readonly Color BodyBg = ColorTranslator.FromHtml("#F2F5F3");
    private static readonly Color LoadA = ColorTranslator.FromHtml("#F7F9F8");
    private static readonly Color LoadB = ColorTranslator.FromHtml("#EEF2F0");
    private static readonly Color TextDim = ColorTranslator.FromHtml("#5D6669");
    private static readonly Color ErrRed = ColorTranslator.FromHtml("#B4232B");
    // 自绘标题栏高度 = 0。**这是刻意的**：
    // 前端 index.html 自带 header.titlebar（30px，深色，含产品名和"文件/校验/视图/帮助"），
    // 它才是真正的标题栏。壳如果再占一行，无论怎么调色都是"两层"，用户已经明确反馈不好看。
    //
    // 所以壳这一条降到 0 高（保留控件，只管拖动/双击/系统菜单），
    // 三个窗口按钮**直接浮在窗口右上角**、压在前端栏上方 —— 视觉上只有前端那一条。
    private const int TitleBarHeight = 0;

    // 窗口按钮的**基准**尺寸（DIP）。落到控件上的实际像素 = 基准 × 窗口 DPI 缩放，
    // 见 ApplyCaptionMetrics()。
    //
    // ★ 为什么必须乘缩放（2026-10-19 修）：
    //   前端 header.titlebar 是 30 CSS px，WebView2 按 DPI 换算成物理像素
    //   （150% 下 = 45 物理像素）；而 WinForms 的 Size/Bounds 本身就是物理像素
    //   （实测记录见 ApplyDefaultSize 的注释，WinForms 不会再帮我们乘）。
    //   早前这里直接写 44 × 30，2K（2560×1440 @150%）下浮层只有 30 物理像素高，
    //   压不住 45 像素高的前端标题栏 —— 标题栏底部那一截（右上角 admin、页签下缘）
    //   就从按钮条下面露出来了。100% 缩放下两者都是 30 像素，所以只有高分屏才看得见。
    private const int CaptionButtonWidthDip = 46;
    private const int CaptionButtonHeightDip = 48;
    private const int ResizeEdge = 5;   // 四周留给系统 resize 的命中带

    private readonly Panel root;        // 承载标题栏 + 内容
    private readonly Panel titleBar;    // 自绘标题栏
    private readonly Panel content;     // WebView2 / 占位层的容器
    private readonly LoadingView loadingLayer;
    private readonly CaptionButton btnMax;
    private readonly CaptionButton btnMin;
    private readonly CaptionButton btnClose;
    private int capW;                 // 单个窗口按钮的当前宽度（物理像素）
    private int capH;                 // 浮层与按钮的当前高度（物理像素）
    private float capScale = 1f;      // 当前 DPI 缩放比（1.0 = 100%）
    private bool loadingRemoved;   // 加载占位层只撤一次
    private bool mainUiShown;      // 启动阶段先显示小窗，加载完成后再展开主界面

    // 上次导出报告时选的目录，作为下次「另存为」的起始位置（省得每次从头找）
    private string? _lastExportDir;

    // 当前挂着的外壳提示条（同时只留一条，新的把旧的顶掉）
    private ShellToast? _toast;

    // 注意：加载页里的图标、标题、状态、秒表、进度条**都不再是独立控件**，
    // 全部由 LoadingView 一个控件自绘（原因见那个类的注释）。
    //
    // 拖动／右键菜单也不再由"浮层控件"承担 —— 页面加载完以后整个客户区都被
    // WebView2 的子窗口盖住，外壳根本收不到那一带的鼠标消息，所以改成
    // "页面侧注入 JS 上报 + 外壳执行"（见 BridgeScript / OnWebMessage）。
    // 加载页那几秒还没有 WebView2，由 LoadingView 自己承接拖动与边缘 resize。

    private readonly NotifyIcon tray;
    private WebView2? web;
    // 注：以前这里有一个 appMenu 字段，装外壳自己那份右键菜单（WinForms 弹出窗）。
    //     那份菜单的观感跟页面里的菜单对不上（系统字体、纯文字、还带浏览器才有的动作），
    //     已经整条撤掉 —— 右键现在完全由页面接管（common.js 的 ContextMenu）。
    private int lastSec = -1;           // 秒表上次刷新的整秒值（同一秒内不重复刷同一句）
    private bool sizeApplied;

    internal ShellContext Shell { get; set; } = null!;

    internal MainForm()
    {
        // Form.Text 会出现在任务栏 / Alt-Tab / 窗口列表，用**无空格**的正式名，
        // 与 Program.cs 的 MessageBox 标题保持一致。
        Text = "MBSE模型检验工具";
        StartPosition = FormStartPosition.Manual;   // 位置自己算，要先按屏幕定尺寸
        FormBorderStyle = FormBorderStyle.None;     // 去掉系统标题栏
        BackColor = BodyBg;
        Font = new Font("Microsoft YaHei UI", 9F);
        DoubleBuffered = true;
        KeyPreview = true;
        // ★ 不留任何内边距（2026-10-08 改）。
        //   早前是 `Padding = (5, 0, 5, 5)`：拿这 5px 当"系统 resize 的命中带"，
        //   因为 WebView2 是子窗口、会吃掉边缘的 WM_NCHITTEST，只有把内容内缩
        //   才能让外壳自己收到边缘消息。
        //   代价是窗口四周露出 5px 的 Form 底色（#0F172A，看着就是黑的）——
        //   用户反馈"软件界面边缘有一圈黑色的框"。
        //   现在内容铺满整个客户区，不再有可见边框；resize 改由页面侧上报
        //   （BridgeScript → BeginEdgeResize），加载页由 LoadingView 自己承接。
        Padding = Padding.Empty;
        MinimumSize = new Size(420, 260);   // 启动窗允许小尺寸；进入主界面后再恢复 1120×700

        // ★ 尺寸必须在**构造函数里**定，不能等 OnShown。
        //   早前放在 OnShown 里，发现首帧已经按默认 ClientSize 布局完了，
        //   再改 Size 会把窗口撑大但内容不重排（且 MinimumSize 会在
        //   随后某次布局里把过小的值"拉回"），实测窗口只有 1046x559。
        ApplyDefaultSize();

        Icon = AppIcon.Icon(32);
        TryRoundedCorners();

        root = new Panel { Dock = DockStyle.Fill, BackColor = BodyBg, Padding = Padding.Empty };
        Controls.Add(root);

        // ── 标题栏（浮层：只承载三个窗口按钮，不占布局高度）──
        // 用 Dock=Top 会真占掉 30px，前端那条就被推到下面 → 又变成两层。
        // 所以这里不 Dock，按客户区右上角绝对定位，浮在最上面（BringToFront）。
        titleBar = new Panel
        {
            Dock = DockStyle.None,
            BackColor = Color.Transparent,
        };
        titleBar.Paint += (_, e) => PaintTitleBar(e.Graphics);
        titleBar.MouseDown += (_, e) => BeginCaptionDrag(e);
        // 双击标题栏 = 最大化/还原。Control.DoubleClick 是 EventArgs，
        // 拿不到 MouseEventArgs 的 Button，所以直接当成左键处理。
        titleBar.DoubleClick += (_, _) => ToggleMaximize();
        titleBar.ContextMenuStrip = BuildSystemMenu();
        root.Controls.Add(titleBar);
        titleBar.BringToFront();

        // ── 这里**故意不放**品牌图标和产品名 ──
        // 前端 index.html 自带一条 header.titlebar（深色、含产品名和"文件/校验/视图/帮助"菜单），
        // 它才是用户看到的"标题栏"。自绘栏如果也画一遍图标+名字，就是两层标题栏叠着，
        // 用户反馈"顶栏都覆盖了，太难看"。
        //
        // 所以 titleBar 现在**只有三个窗口按钮那么大**，浮在窗口右上角：
        //   * 它不占布局高度（不 Dock），前端那条就能一直顶到窗口上沿；
        //   * 宽度只有 3 x 44 = 132px，不会盖住前端的菜单和页签（之前全宽 Panel 会盖住）。
        // 这一条自身也能拖动/双击最大化；页面加载完之后，拖动由页面侧的 JS 桥负责。

        // 右侧依次排：关闭 / 最大化 / 最小化（从右往左）。
        // 实际像素尺寸由末尾的 ApplyCaptionMetrics() 按 DPI 统一设置，
        // 这里先按 100% 建好，避免构造中途出现 0 尺寸控件。
        btnClose = MakeCaptionButton(CaptionKind.Close, CaptionButtonWidthDip);
        btnClose.Click += (_, _) => Close();
        titleBar.Controls.Add(btnClose);

        btnMax = MakeCaptionButton(CaptionKind.Max, CaptionButtonWidthDip);
        btnMax.Click += (_, _) => ToggleMaximize();
        titleBar.Controls.Add(btnMax);

        btnMin = MakeCaptionButton(CaptionKind.Min, CaptionButtonWidthDip);
        btnMin.Click += (_, _) => Minimize();
        titleBar.Controls.Add(btnMin);

        // ── 拖动热区：不再用浮层 Panel（2026-10-08 改）──
        // 早前这里是一条 4px 高、全宽的透明 Panel 当抓手。问题有两个：
        //   1) 只有窗口最顶上那 4px 能拖，而用户会去拖的是前端标题栏那一整条
        //      （30px）—— 反馈就是"只有拖上面这一条还能拖动窗口"；
        //   2) 它压在 WebView2 之上，太厚会挡住前端菜单的点击，所以只能做 4px。
        // 现在改成：页面侧注入的 JS 桥把"在标题栏空白处按下左键"报上来，
        // 由外壳执行系统级的标题栏拖动。命中范围是整个前端标题栏，
        // 且会自动避开菜单 / 页签 / 按钮等可点控件（见 BridgeScript）。
        // 加载页那几秒还没有 WebView2，由 LoadingView 自己承接，见 BuildLoadingLayer。

        // 跟随窗口尺寸重排：窗口按钮贴右上角。
        // 挂 Resize 而不是用 Anchor，因为 titleBar 是浮层、位置要按"客户区右边缘"算。
        void RelayoutChrome()
        {
            titleBar.Location = new Point(
                Math.Max(0, root.ClientSize.Width - titleBar.Width),
                Padding.Top);
        }
        root.Resize += (_, _) => RelayoutChrome();
        RelayoutChrome();

        // ★ 三个按钮与浮层按 DPI 缩放（2026-10-19）。
        //   必须在按钮都建好之后调 —— 里面会同时改尺寸、重排左标、刷新绘制。
        ApplyCaptionMetrics(DpiScale());
        titleBar.Visible = false;   // 启动阶段只显示 Word 风格的小启动窗

        // ── 内容区 ──
        content = new Panel { Dock = DockStyle.Fill, BackColor = BodyBg };
        root.Controls.Add(content);

        loadingLayer = BuildLoadingLayer();
        content.Controls.Add(loadingLayer);

        // ── 托盘 ──
        tray = new NotifyIcon
        {
            Icon = AppIcon.Icon(32),
            Text = "MBSE模型检验工具",
            Visible = true,
        };
        var menu = new ContextMenuStrip();
        menu.Items.Add("显示主窗口", null, (_, _) => RestoreFromTray());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出", null, (_, _) => Close());
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += (_, _) => RestoreFromTray();

        // 高光块动画 + 秒表
        var timer = new System.Windows.Forms.Timer { Interval = 16 };
        var sw = Stopwatch.StartNew();
        // ★ 这里每帧只做两件事，而且都只重画很小的一块。
        //   踩过的坑：早前这里一边移动高光块、一边改 `hint.Text`（秒表），
        //   而那一版加载页是"透明子控件 + 父容器现画渐变"——
        //   改一次文字就把整屏渐变连带重画一遍，用户看到的就是
        //   "启动时隔一秒整个界面闪一次"。现在加载页是整页自绘（见 LoadingView）：
        //   AdvanceBar 只 Invalidate 那条 320x3 的进度条；
        //   秒表文字也只在**整秒真的跳了**的时候才刷新。
        timer.Tick += (_, _) =>
        {
            loadingLayer.AdvanceBar();

            int sec = (int)sw.Elapsed.TotalSeconds;
            if (sec >= 4 && sec != lastSec)
            {
                lastSec = sec;
                loadingLayer.SetHint($"已用时 {sec} 秒　·　首次启动需要初始化本地数据库");
            }
        };
        timer.Start();
        animTimer = timer;
    }

    private readonly System.Windows.Forms.Timer animTimer;

    // ══════════════════════════════════════════════════════════════
    //  标题栏绘制与交互
    // ══════════════════════════════════════════════════════════════

    /// <summary>
    /// 画窗口按钮区的底衬。
    ///
    /// 现在 titleBar 只有 3x44 = 132px 宽、浮在前端栏之上，**不能再铺满整条横幅**：
    /// 前端那条深色标题栏才是用户看到的标题栏，壳这边多画一笔就是"两层"。
    /// 但完全不画也不行 —— 前端栏底色是 #33414F→#22303D 的渐变，
    /// 按钮悬停/按下的高亮色如果直接压在上面会显脏，所以铺一层同色系的
    /// **两端圆角**底衬，让按钮看起来是"嵌在标题栏里的一块"。
    /// </summary>
    private void PaintTitleBar(Graphics g)
    {
        if (titleBar.Width <= 0 || titleBar.Height <= 0) return;

        g.SmoothingMode = SmoothingMode.AntiAlias;
        // 只把左边两个角做圆，右边贴窗口右边缘（圆角会和窗口圆角叠在一起显得毛）。
        // 半径也按 DPI 缩放，否则 150% 下圆角会比按钮小一圈。
        int r = Math.Max(2, (int)Math.Round(8 * capScale));
        using var path = new System.Drawing.Drawing2D.GraphicsPath();
        path.AddArc(0, 0, r * 2, r * 2, 180, 90);
        path.AddLine(titleBar.Width, 0, titleBar.Width, titleBar.Height);
        path.AddLine(titleBar.Width, titleBar.Height, 0, titleBar.Height);
        path.CloseFigure();

        using var brush = new SolidBrush(TitleA);
        g.FillPath(brush, path);

        // 最大化时贴屏幕边缘，给一条极淡的描边让边界可见
        if (WindowState == FormWindowState.Maximized)
        {
            using var pen = new Pen(Color.FromArgb(60, 255, 255, 255));
            g.DrawLine(pen, 0, titleBar.Height - 1, titleBar.Width, titleBar.Height - 1);
        }
    }

    /// <summary>
    /// 拖动窗口（标题栏行为）。
    ///
    /// 交给系统处理：这样 Aero Snap（拖到屏幕边缘吸附、拖到顶部最大化）才生效，
    /// 自己 Move 的话全丢。
    ///
    /// 调用来源有两个：窗口按钮那一带的 MouseDown，以及页面侧 JS 桥报上来的
    /// "在前端标题栏空白处按下左键"（那条路径拿不到 MouseEventArgs，所以不带参数）。
    /// </summary>
    private void BeginCaptionDrag()
    {
        Native.ReleaseCapture();
        Native.SendMessage(Handle, Native.WM_NCLBUTTONDOWN, (IntPtr)Native.HTCAPTION, IntPtr.Zero);
    }

    private void BeginCaptionDrag(MouseEventArgs e)
    {
        if (e.Button == MouseButtons.Left) BeginCaptionDrag();
    }

    private void ToggleMaximize()
    {
        WindowState = WindowState == FormWindowState.Maximized
            ? FormWindowState.Normal
            : FormWindowState.Maximized;
        RefreshCaption();
    }

    private void Minimize()
    {
        WindowState = FormWindowState.Minimized;
    }

    private void RestoreFromMax()
    {
        WindowState = FormWindowState.Normal;
        RefreshCaption();
    }

    private ContextMenuStrip BuildSystemMenu()
    {
        var menu = new ContextMenuStrip();
        menu.Items.Add("还原(&R)", null, (_, _) => RestoreFromMax());
        menu.Items.Add("移动(&M)", null, (_, _) => Native.SendMessage(
            Handle, Native.WM_SYSCOMMAND, (IntPtr)0xF010, IntPtr.Zero)).Enabled = false;
        menu.Items.Add("大小(&S)", null, (_, _) => { }).Enabled = false;
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("最小化(&N)", null, (_, _) => Minimize());
        menu.Items.Add("最大化(&X)", null, (_, _) => ToggleMaximize());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("关闭(&C)", null, (_, _) => Close());
        return menu;
    }

    private enum CaptionKind { Min, Max, Close }

    /// <summary>
    /// 标题栏按钮。系统 FlatStyle.Flat 的 Button 只能显示文字，
    /// 最小化/最大化/关闭这三个符号得自己画 —— 顺带解决 FlatStyle.Flat 盖不住
    /// 渐变底色的问题（必须 UseVisualStyleBackColor=false 且 BackColor=Transparent）。
    /// </summary>
    private sealed class CaptionButton : Button
    {
        private readonly CaptionKind kind;
        private bool hot;

        /// <summary>最大化时"方框"要变成"双框"（还原），与 Windows 习惯一致。</summary>
        internal bool Restored { get; set; }

        /// <summary>
        /// DPI 缩放比。图标线段（长度、间距、线宽）都乘它 ——
        /// 150% 下按钮从 44×30 变成 66×45，图标不跟着放大就会显得又小又飘。
        /// 100% 时恒为 1，绘制结果与改动前逐像素一致。
        /// </summary>
        internal float IconScale { get; set; } = 1f;

        // Caption controls are mouse-operated system buttons; suppress the default
        // focus rectangle, which otherwise leaves a dark outline around Minimize.
        protected override bool ShowFocusCues => false;

        internal CaptionButton(CaptionKind kind, int width)
        {
            this.kind = kind;
            Width = width;
            FlatStyle = FlatStyle.Flat;
            Text = "";
            TabStop = false;
            Cursor = Cursors.Arrow;
            UseVisualStyleBackColor = false;   // 关键：否则画出浅灰方块，破坏渐变
            BackColor = TitleA;
            FlatAppearance.BorderSize = 0;
            FlatAppearance.MouseOverBackColor = Color.Transparent;
            FlatAppearance.MouseDownBackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            hot = true;
            base.OnMouseEnter(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            hot = false;
            base.OnMouseLeave(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.None;
            if (hot)
            {
                using var hover = new SolidBrush(kind == CaptionKind.Close
                    ? ColorTranslator.FromHtml("#C42B1C")
                    : ColorTranslator.FromHtml("#E4EBE9"));
                g.FillRectangle(hover, ClientRectangle);
            }
            Color fg = hot
                ? (kind == CaptionKind.Close ? Color.White : ColorTranslator.FromHtml("#1B6C80"))
                : ColorTranslator.FromHtml("#4A5254");

            int cx = Width / 2;
            int cy = Height / 2;

            // 图标各段尺寸（100% 下的像素值）统一乘 Scale。
            // u = 半边长（5）、t = 小偏移（3）、b = 大偏移（6）、d = 方框边长（10）。
            float s = IconScale > 0 ? IconScale : 1f;
            int u = (int)Math.Round(5 * s);
            int t = (int)Math.Round(3 * s);
            int b = (int)Math.Round(6 * s);
            int d = (int)Math.Round(10 * s);

            // 线宽同步放大（150% → 1.5px），保证视觉粗细与系统按钮一致。
            using var pen = new Pen(fg, Math.Max(1f, s));

            switch (kind)
            {
                case CaptionKind.Min:      // 一条横线
                    g.DrawLine(pen, cx - u, cy + t, cx + u, cy + t);
                    break;

                case CaptionKind.Max:      // 方框（最大化时改为双框，表示"还原"）
                    if (Restored)
                    {
                        // 后层方框（实线），前层方框（实线但上边线被遮），经典双框
                        g.DrawRectangle(pen, cx - b, cy - t, d, d);
                        g.DrawRectangle(pen, cx - t, cy - b, d, d);
                        // 补上被遮的两条线
                        g.DrawLine(pen, cx - t, cy - t, cx - t + d, cy - t);
                        g.DrawLine(pen, cx - t, cy - t, cx - t, cy - t + d);
                    }
                    else
                    {
                        g.DrawRectangle(pen, cx - u, cy - u, d, d);
                    }
                    break;

                case CaptionKind.Close:    // 叉
                    g.DrawLine(pen, cx - u, cy - u, cx + u, cy + u);
                    g.DrawLine(pen, cx + u, cy - u, cx - u, cy + u);
                    break;
            }
        }
    }

    private static CaptionButton MakeCaptionButton(CaptionKind kind, int width) =>
        new(kind, width);

    // ══════════════════════════════════════════════════════════════
    //  启动占位层
    // ══════════════════════════════════════════════════════════════

    /// <summary>
    /// 启动占位层：全屏深色渐变 + 正中一列内容（图标 / 产品名 / 状态 / 进度条 / 说明）。
    ///
    /// ── 为什么不用"卡片"形式（改过一版）──
    /// 早前是一个 520x272 的圆角卡片浮在深色背景正中。两个问题：
    ///   1) 用户反馈"中间有个矩形框"—— 深色卡片压在深色背景上，唯一的轮廓就是
    ///      那圈描边，看起来就像个多余的方框，而不是"内容容器"。
    ///   2) 文字被截断。根因是 **AutoSize 的 Label 在加入父容器、完成布局之前
    ///      Width 还是初始值 100**，拿它算 `(card.Width - title.Width) / 2` 去居中，
    ///      位置必然偏右，长标题就被卡片右边界切掉（"…校验系统"变成了"…校验"）。
    ///
    /// ── 现在的布局为什么不会再出这两个问题 ──
    ///   * 不要卡片 → 没有框。
    ///   * 用 TableLayoutPanel 做垂直流式布局，每个控件 `Dock=Fill` + `Anchor=None`，
    ///     **由布局引擎算位置，一行代码都不手写坐标** → 不存在"取值时机不对"的问题。
    ///   * 每行的行高用 `AutoSize` 撑开，Label 用 `AutoSize=false` + `TextAlign=MiddleCenter`，
    ///     文字再长也只是把行撑高，绝不会被裁掉。
    ///   * 整个表格宽度取父容器宽度，所以 DPI 缩放、窗口 resize 都自动跟随。
    /// </summary>
    /// <summary>创建加载页。整页自绘，原因见 <see cref="LoadingView"/> 的注释。</summary>
    private LoadingView BuildLoadingLayer()
    {
        var view = new LoadingView(this) { Dock = DockStyle.Fill };

        // 启动那几秒 WebView2 还没起来，页面侧的 JS 桥更谈不上，
        // 所以这一层自己承接"拖动窗口"和"边缘 resize"，否则冷启动期间
        // 窗口既拖不动也改不了大小（用户会以为软件卡死了）。
        // LoadingView 是铺满客户区的控件，鼠标消息都落在它身上，
        // 外壳的 WM_NCHITTEST 在这一阶段收不到（和 WebView2 顶在前面时同理）。
        view.MouseDown += (_, e) =>
        {
            int code = HitEdgeCode(e.Location);
            if (code != 0) BeginEdgeResize(code);
            else BeginCaptionDrag(e);
        };
        view.MouseMove += (_, e) => UpdateEdgeCursor(view, HitEdgeCode(e.Location));

        return view;
    }

    /// <summary>按客户区坐标判断落在哪条边上，返回 HT* 代码；不在边缘带内返回 0。</summary>
    private int HitEdgeCode(Point clientPt)
    {
        if (WindowState != FormWindowState.Normal) return 0;

        int w = ClientSize.Width;
        int h = ClientSize.Height;
        bool l = clientPt.X <= ResizeEdge;
        bool r = clientPt.X >= w - ResizeEdge;
        bool t = clientPt.Y <= ResizeEdge;
        bool b = clientPt.Y >= h - ResizeEdge;

        if (l && t) return Native.HTTOPLEFT;
        if (r && t) return Native.HTTOPRIGHT;
        if (l && b) return Native.HTBOTTOMLEFT;
        if (r && b) return Native.HTBOTTOMRIGHT;
        if (l) return Native.HTLEFT;
        if (r) return Native.HTRIGHT;
        if (t) return Native.HTTOP;
        if (b) return Native.HTBOTTOM;
        return 0;
    }

    /// <summary>把 HT* 代码换成对应的鼠标指针，让"这里能拉"这件事看得出来。</summary>
    private static void UpdateEdgeCursor(Control c, int code)
    {
        Cursor want = code switch
        {
            Native.HTLEFT or Native.HTRIGHT => Cursors.SizeWE,
            Native.HTTOP or Native.HTBOTTOM => Cursors.SizeNS,
            Native.HTTOPLEFT or Native.HTBOTTOMRIGHT => Cursors.SizeNWSE,
            Native.HTTOPRIGHT or Native.HTBOTTOMLEFT => Cursors.SizeNESW,
            _ => Cursors.Default,
        };
        if (c.Cursor != want) c.Cursor = want;
    }

    /// <summary>
    /// 交给系统做边缘缩放。和 <see cref="BeginCaptionDrag"/> 同一套路数：
    /// 自己改 Size 会丢掉 Aero Snap / 双屏吸附，走 WM_NCLBUTTONDOWN 才是原生手感。
    /// </summary>
    private void BeginEdgeResize(int code)
    {
        if (code == 0) return;
        Native.ReleaseCapture();
        Native.SendMessage(Handle, Native.WM_NCLBUTTONDOWN, (IntPtr)code, IntPtr.Zero);
    }

    /// <summary>把页面侧上报的边缘名换成 HT* 代码。</summary>
    private static int EdgeCode(string edge) => edge switch
    {
        "left" => Native.HTLEFT,
        "right" => Native.HTRIGHT,
        "top" => Native.HTTOP,
        "bottom" => Native.HTBOTTOM,
        "topLeft" => Native.HTTOPLEFT,
        "topRight" => Native.HTTOPRIGHT,
        "bottomLeft" => Native.HTBOTTOMLEFT,
        "bottomRight" => Native.HTBOTTOMRIGHT,
        _ => 0,
    };

    /// <summary>
    /// 加载页：**整页自绘 + 双缓冲**的一个控件。
    ///
    /// ── 为什么从"一堆子控件"改成"整页自绘"（2026-10-08）──
    /// 用户反馈："在启动界面正在启动时，隔一秒整个界面就会闪烁一次。"
    /// 这个"一秒"正好是秒表文字的刷新节奏。根因是上一版的构造方式：
    ///
    ///   1. 背景是一块 Panel 在 Paint 里**现画 LinearGradientBrush** ——
    ///      每次重画都要 new 一支画笔再把整屏铺一遍，既慢，又必然经过
    ///      "先擦成 BackColor、再画上渐变"两步，中间那一帧就是闪。
    ///   2. 标题 / 状态 / 说明三行 Label 全是 `BackColor = Color.Transparent`。
    ///      WinForms 的"透明"是**模拟**出来的：子控件重绘时会把父容器的背景
    ///      和前景"回灌"进自己的 DC。于是"改一次文字" = "父级整屏渐变重画一次"。
    ///      秒表每秒改一次文字 → 每秒闪一次，完全对得上用户看到的现象。
    ///   3. 进度条底槽用了带 alpha 的颜色（`FromArgb(38, …)`），同样被当成透明控件；
    ///      而高光块每 16ms 移动一次，等于每秒 60 次把父级渐变也带着一起重画。
    ///
    /// 现在这一版把所有元素**合成到一个自绘控件里**：
    ///   * 没有任何透明子控件 → 不存在"父级回灌"；
    ///   * `Opaque` 让系统不要擦背景（背景由我们自己铺满），
    ///     `OptimizedDoubleBuffer` + `AllPaintingInWmPaint` 让整帧先在后台缓冲里
    ///     画好再一次性贴上去 —— 中间帧根本不会出现在屏幕上；
    ///   * 渐变预渲染成 Bitmap 缓存，只在控件尺寸变化时重建；
    ///   * 秒表文字只在**秒数真的变了**时刷新，且只 `Invalidate` 那一行几十像素，
    ///     不再动全屏。
    ///
    /// 唯一的子控件是失败时才出现的"重试"按钮（实心不透明，不参与上面这套问题）。
    /// </summary>
    private sealed class LoadingView : Control
    {
        private readonly MainForm owner;

        // 自绘用的字体各自持有实例（不共用），避免 Dispose 顺序踩到"字体先被释放"。
        private readonly Font fTitle = new("Microsoft YaHei UI", 19F, FontStyle.Bold);
        private readonly Font fStatus = new("Microsoft YaHei UI", 10.5F);
        private readonly Font fStatusErr = new("Microsoft YaHei UI", 12F, FontStyle.Bold);
        private readonly Font fHint = new("Microsoft YaHei UI", 9F);
        private readonly Image icon = AppIcon.Bitmap(56);
        private readonly Button retry;

        private const string TitleText = "MBSE模型检验工具";
        private const string HintStartup = "启动过程不需要 JDK、数据库或任何外部服务";

        private string statusText = "正在准备运行环境…";
        private Color statusColor = AccentBlue;
        private bool statusError;

        private string hintText = HintStartup;
        private Color hintColor = TextDim;
        private bool hintVisible = true;
        private bool hintTopAlign;

        private bool barVisible = true;
        private int barX;

        private Bitmap? bg;                  // 渐变缓存，尺寸变化时重建
        private Rectangle iconRect, titleRect, statusRect, barRect, hintRect;

        // ★ barRect 是"视觉矩形"，barArea 是"重绘矩形"，两者**故意不一样**。
        //   高光块在 GDI+ 下会被 `PixelOffsetMode.Half`（默认值）整体平移半个像素，
        //   于是底槽/高光块的底边会溢出到 barRect 下面一行。而 Invalidate 只按 barRect 清的话，
        //   那溢出的一行永远擦不掉 —— 表现就是"高光块后面拖着一根很细的线"。
        //   所以 Invalidate 一律用 barArea（四周各多 2px），封住亚像素溢出。
        private Rectangle barArea;

        // 进度条：宽 320，高 3，高光块宽 90、左右各留 4px 内边距。
        private const int BarWidth = 320;
        private const int BarHeight = 3;
        private const int BarInset = 4;
        private const int BarKnob = 90;
        private const int BarBleed = 2;      // 重绘矩形向外扩张量，见上面 barArea 的说明

        internal LoadingView(MainForm owner)
        {
            this.owner = owner;

            // ★ 这四个样式就是"不闪"的全部秘密，缺一个都会退回到老毛病：
            //   UserPaint + AllPaintingInWmPaint → 背景和前景都在 WM_PAINT 里自己画；
            //   Opaque                           → 系统不要再擦一次背景（省掉"擦"那一帧）；
            //   OptimizedDoubleBuffer            → 后台缓冲，整帧原子贴上；
            //   ResizeRedraw                     → 尺寸变化时整体重画，不留残影。
            SetStyle(ControlStyles.UserPaint
                     | ControlStyles.AllPaintingInWmPaint
                     | ControlStyles.Opaque
                     | ControlStyles.OptimizedDoubleBuffer
                     | ControlStyles.ResizeRedraw, true);

            retry = new Button
            {
                Text = "重试",
                Size = new Size(88, 30),
                FlatStyle = FlatStyle.Flat,
                // 统一用不透明色（原先带 alpha，按钮虽然不参与"透明模拟"，
                // 但 alpha 色在 GDI 绘制路径上表现不一致，干脆自己先混好）。
                BackColor = Color.White,
                ForeColor = ColorTranslator.FromHtml("#1B6C80"),
                Font = new Font("Microsoft YaHei UI", 9F),
                Cursor = Cursors.Hand,
                Visible = false,
            };
            retry.FlatAppearance.BorderColor = ColorTranslator.FromHtml("#C8D8D8");
            retry.FlatAppearance.BorderSize = 1;
            retry.Click += (_, _) => owner.RetryBoot();
            Controls.Add(retry);
        }

        // ── 外部（MainForm）调用的状态接口 ──
        // 每个 setter 开头都判一次 IsDisposed：导航完成后加载页会被 Dispose，
        // 而 Progress 回调、秒表定时器可能还差最后一拍才停。

        internal void SetStatus(string text, bool error = false)
        {
            if (IsDisposed) return;
            string t = error ? "启动失败" : text;
            if (statusText == t && statusError == error) return;
            statusText = t;
            statusError = error;
            statusColor = error ? ErrRed : AccentBlue;
            Invalidate(statusRect);
            Update();          // 状态是启动过程中的关键反馈，立刻画出来，不等下一帧
        }

        internal void SetHint(string text, bool top = false, bool error = false)
        {
            if (IsDisposed) return;
            hintText = text;
            hintTopAlign = top;
            hintColor = error ? ColorTranslator.FromHtml("#8A1A20") : TextDim;
            hintVisible = true;
            LayoutCore();
            Invalidate();
        }

        internal void SetBarVisible(bool visible)
        {
            if (IsDisposed || barVisible == visible) return;
            barVisible = visible;
            Invalidate(barArea);
        }

        internal void ResetBar()
        {
            if (IsDisposed) return;
            barX = 0;
            Invalidate(barArea);
        }

        internal void SetRetryVisible(bool visible)
        {
            if (IsDisposed) return;
            retry.Enabled = true;          // 防御：确保不会被意外禁用
            retry.Visible = visible;
            if (visible) retry.BringToFront();  // 确保按钮在 z 序最顶层，不被兄弟控件盖住
            LayoutCore();
            Invalidate();
        }

        /// <summary>推进高光块。只重画进度条那一小条，不动全屏。</summary>
        internal void AdvanceBar()
        {
            if (IsDisposed || !barVisible) return;
            int travel = Math.Max(1, BarWidth - BarInset * 2 - BarKnob);
            barX += 2;
            if (barX > travel) barX = 0;
            Invalidate(barArea);
        }

        // ── 布局：所有坐标只在这里算一次，Paint 只读 ──

        private void LayoutCore()
        {
            int w = ClientSize.Width, h = ClientSize.Height;
            if (w <= 0 || h <= 0) return;

            const int iconSide = 72, gapIcon = 22, titleH = 38, gapTitle = 8,
                      statusH = 26, gapStatus = 26, gapBar = 26;
            int hintH = hintVisible ? HintHeight(w) : 0;
            int retryH = retry.Visible ? retry.Height + 22 : 0;

            int total = iconSide + gapIcon + titleH + gapTitle + statusH
                        + gapStatus + BarHeight + gapBar + hintH + retryH;
            int y = Math.Max(20, (h - total) / 2);
            int cx = w / 2;

            iconRect = new Rectangle(cx - iconSide / 2, y, iconSide, iconSide);
            y += iconSide + gapIcon;
            titleRect = new Rectangle(0, y, w, titleH);
            y += titleH + gapTitle;
            statusRect = new Rectangle(0, y, w, statusH);
            y += statusH + gapStatus;
            barRect = new Rectangle(Math.Max(0, cx - BarWidth / 2), y, BarWidth, BarHeight);
            barArea = Rectangle.FromLTRB(
                barRect.Left - BarBleed, barRect.Top - BarBleed,
                barRect.Right + BarBleed, barRect.Bottom + BarBleed);
            y += BarHeight + gapBar;
            hintRect = new Rectangle(24, y, Math.Max(40, w - 48), hintH);
            y += hintH;

            if (retry.Visible)
            {
                retry.Location = new Point(cx - retry.Width / 2, y + 22);
            }
        }

        private int HintHeight(int width)
        {
            Size size = TextRenderer.MeasureText(
                hintText, fHint,
                new Size(Math.Max(60, width - 48), int.MaxValue),
                TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
            return Math.Max(22, size.Height);
        }

        protected override void OnSizeChanged(EventArgs e)
        {
            base.OnSizeChanged(e);
            bg?.Dispose();
            bg = null;
            LayoutCore();
        }

        // ── 绘制 ──

        private void EnsureBackground()
        {
            if (bg is not null && bg.Width == Width && bg.Height == Height) return;
            bg?.Dispose();
            int w = Math.Max(1, Width), h = Math.Max(1, Height);
            bg = new Bitmap(w, h);
            using var g = Graphics.FromImage(bg);
            g.Clear(LoadA);
            using var dot = new SolidBrush(Color.FromArgb(20, 27, 108, 128));
            for (int y = 16; y < h; y += 24)
                for (int x = 16; x < w; x += 24)
                    g.FillEllipse(dot, x, y, 1, 1);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;

            EnsureBackground();
            if (bg is not null)
            {
                g.DrawImageUnscaled(bg, 0, 0);
            }
            else
            {
                using var solid = new SolidBrush(LoadB);
                g.FillRectangle(solid, ClientRectangle);
            }

            // 图标：圆角衬底把它从深色背景里"托"出来
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var path = RoundedRect(iconRect, 14))
            {
                using var fill = new SolidBrush(ColorTranslator.FromHtml("#E8F1F2"));
                using var pen = new Pen(ColorTranslator.FromHtml("#B7D4D9"), 1F);
                g.FillPath(fill, path);
                g.DrawPath(pen, path);
            }
            g.DrawImage(icon, new Rectangle(iconRect.X + 8, iconRect.Y + 8, 56, 56));

            TextRenderer.DrawText(g, TitleText, fTitle, titleRect,
                ColorTranslator.FromHtml("#14191A"),
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter
                | TextFormatFlags.NoPrefix);

            TextRenderer.DrawText(g, statusText, statusError ? fStatusErr : fStatus, statusRect,
                statusColor,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter
                | TextFormatFlags.NoPrefix);

            if (barVisible)
            {
                // 这里用带 alpha 的色是安全的：它和背景画在**同一张 Graphics** 上，
                // 走的是普通合成，不涉及"控件透明"那套父级回灌机制。
                //
                // ★ SmoothingMode 必须临时切回 None：上面的图标用了 AntiAlias，
                //   而 GDI+ 的 PixelOffsetMode 默认是 Half，抗锯齿路径会把整数矩形
                //   整体平移半个像素 —— 3px 高的进度条会被画成"上下两条半透明"的糊边，
                //   底边还会溢出到 barRect 之外。None 走的是非抗锯齿填充，边界落在整像素上。
                SmoothingMode saved = g.SmoothingMode;
                g.SmoothingMode = SmoothingMode.None;
                try
                {
                    using (var trackBrush = new SolidBrush(Color.FromArgb(38, 27, 108, 128)))
                    {
                        g.FillRectangle(trackBrush, barRect);
                    }
                    using var knob = new SolidBrush(AccentBlue);
                    g.FillRectangle(knob, new Rectangle(
                        barRect.X + BarInset + barX, barRect.Y, BarKnob, BarHeight));
                }
                finally
                {
                    g.SmoothingMode = saved;
                }
            }

            if (hintVisible)
            {
                TextRenderer.DrawText(g, hintText, fHint, hintRect, hintColor,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.WordBreak
                    | TextFormatFlags.NoPrefix
                    | (hintTopAlign ? TextFormatFlags.Top : TextFormatFlags.VerticalCenter));
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                bg?.Dispose();
                bg = null;
                icon.Dispose();
                fTitle.Dispose();
                fStatus.Dispose();
                fStatusErr.Dispose();
                fHint.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    // ══════════════════════════════════════════════════════════════
    //  尺寸 / 圆角
    // ══════════════════════════════════════════════════════════════

    /// <summary>
    /// 按工作区 92% 定窗口尺寸（已扣掉任务栏），并居中。
    ///
    /// ── 这里踩过的坑，值得写下来 ──
    /// 1) 早前写死 ClientSize=1360x880，在 1920 及以上的屏幕上显得很小。
    /// 2) 改成 Screen.WorkingArea * 0.92 后，在 150% 缩放的机器上
    ///    实际物理矩形只有工作区的 61% x 58%。根因：**两套坐标系混用**。
    ///    - Screen.WorkingArea 在 .NET Core WinForms 里是**逻辑单位（DIP）**
    ///      → 2560x1368 的屏返回 1707x912；
    ///    - 但 Form.Size / Bounds 也是逻辑单位，赋 1570x839 之后，
    ///      WinForms 自己的换算在某条路径上没乘 1.5，物理矩形就成了 1569x838。
    ///    实测日志：Size=1046x559 而 physRect=1046x559（差正好 1.5 倍）。
    /// 3) 试过用 SetWindowPos 直接给物理像素，尺寸立刻正确（2355x1258 = 92%），
    ///    **但代价是 WebView2 渲染进程反复崩溃**（Crashpad 里每次启动留一个 .dmp），
    ///    页面永远停在 ContentLoading，界面全白。
    ///    原因：在 OnHandleCreated 里对还没稳定的窗口硬改物理矩形，
    ///    WebView2 拿到的宿主尺寸与它预期的逻辑尺寸不一致，渲染进程直接崩。
    ///
    /// 所以现在的做法：**只认逻辑单位**，把目标值算成 DIP 交给 WinForms，
    /// 由它自己换算。定位尺寸问题时看日志的 physRect 那一列，别改这条路径。
    /// </summary>
    private void ApplyDefaultSize()
    {
        if (sizeApplied) return;
        sizeApplied = true;

        // ── 坐标系定案（2026-10-07 两次实测后确定，别再改）──
        // 实测证据（本机 2560x1440、缩放 150%、Windows 11 build 26200）：
        //   WorkingArea = 0,0 2560x1368      ← **物理**像素，不是 DIP
        //   Bounds      = 102,55 2355x1258
        //   physRect    = 102,55 2355x1258   ← 与 Bounds 完全相等
        //
        // 关键结论：在这条路径上 `Bounds` 与 `GetWindowRect` 拿到的是**同一套单位**，
        // 都是物理像素，WinForms 不会再乘缩放比。所以：
        //   * 拿 `WorkingArea`（物理）× 0.92 算出来的数，直接赋给 `Bounds` 就是对的；
        //   * **不要**再手动除以缩放比 —— 除以 1.5 会让窗口缩成 1570x839
        //     （占屏 61%x58%），正好退化成用户抱怨的"默认大小太小"。
        // 早前日志里那条 "Size=1046x559 而 physRect=1046x559" 是**另一种写法**
        // （走 SetWindowPos / 更早的尺寸路径）留下的记录，不要拿来当这条路径的依据。
        //
        // 一句话：这条路径全程物理像素，进来是物理、出去也是物理，中间不要换算。
        Rectangle wa = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1920, 1080);
        // 启动阶段使用 Word 风格的小尺寸启动窗，主界面在导航完成后展开。
        if (!mainUiShown)
        {
            float s = DpiScale();
            int sw = Math.Min(wa.Width, (int)Math.Round(620 * s));
            int sh = Math.Min(wa.Height, (int)Math.Round(380 * s));
            Bounds = new Rectangle(
                wa.Left + (wa.Width - sw) / 2,
                wa.Top + (wa.Height - sh) / 2,
                sw, sh);
            TargetSize = new Size(sw, sh);
            DebugDiag.Log($"ApplySplashSize scale={s:0.###} target={sw}x{sh}");
            return;
        }

        int w = Clamp((int)(wa.Width * 0.92f), 1280, 2560);
        int h = Clamp((int)(wa.Height * 0.92f), 820, 1600);

        // 屏幕比下限还小就按屏幕来，别让窗口跑出可见范围。
        w = Math.Min(w, wa.Width);
        h = Math.Min(h, wa.Height);

        // Bounds 一次性设位置+尺寸，比分开设 Size/Location 更不容易被后续布局覆盖。
        Bounds = new Rectangle(
            wa.Left + (wa.Width - w) / 2,
            wa.Top + (wa.Height - h) / 2,
            w, h);

        // 记录目标值，供诊断对账用。
        // 尺寸问题只靠代码读不出来（Bounds 与 physRect 的单位关系在不同路径上不一致），
        // 所以这里把缩放比、工作区、目标值一并落盘，出事时直接对账。
        TargetSize = new Size(w, h);
        DebugDiag.Log($"ApplyDefaultSize scale={DpiScale():0.###} wa={wa.Width}x{wa.Height} target={w}x{h}");
    }

    /// <summary>
    /// 从启动小窗切换到主界面尺寸：只在首次导航成功后执行一次。
    /// </summary>
    private void EnterMainLayout()
    {
        if (mainUiShown) return;
        mainUiShown = true;
        MinimumSize = new Size(1120, 700);
        sizeApplied = false;
        ApplyDefaultSize();
        ApplyCaptionMetrics(DpiScale());
        titleBar.Visible = true;
        titleBar.BringToFront();
        RefreshCaption();
    }
    /// <summary>
    /// 按当前 DPI 缩放设置"窗口按钮浮层"的实际像素尺寸。
    ///
    /// 为什么需要它（2026-10-19 修）：
    ///   前端 header.titlebar 的高度是 30 **CSS px**，WebView2 会按屏幕 DPI 把它
    ///   换成物理像素（150% → 45px）；而 WinForms 的 Size/Bounds 本来就是物理像素
    ///   （见 ApplyDefaultSize 里 2026-10-07 的实测记录）。两边直接写 30 时，
    ///   只有 100% 缩放恰好对齐；2K（2560×1440 @150%）下浮层矮 15px，
    ///   前端标题栏底部（右上角 admin、页签下缘）就从按钮条下面露出来了。
    ///
    /// 所以在 100% 下这一层的实际尺寸为 46×48，
    /// 高分屏下才按比例放大 —— 不会影响原本正常的显示。
    /// </summary>
    private void ApplyCaptionMetrics(float scale)
    {
        capScale = scale > 0 ? scale : 1f;
        capW = Math.Max(1, (int)Math.Round(CaptionButtonWidthDip * capScale));
        capH = Math.Max(1, (int)Math.Round(CaptionButtonHeightDip * capScale));

        titleBar.Size = new Size(capW * 3, capH);

        // 三个按钮等宽等高，从左到右：最小化 / 最大化 / 关闭。
        // 手写左标而不是 Anchor，是因为浮层宽度固定（= 3 个按钮）。
        btnMin.Size = new Size(capW, capH);
        btnMax.Size = new Size(capW, capH);
        btnClose.Size = new Size(capW, capH);
        btnMin.Left = 0;
        btnMax.Left = capW;
        btnClose.Left = capW * 2;

        // 图标线段按同一比例放大，否则 150% 下按钮变宽、图标还是 10px，看着发飘。
        btnMin.IconScale = capScale;
        btnMax.IconScale = capScale;
        btnClose.IconScale = capScale;
        btnMin.Invalidate();
        btnMax.Invalidate();
        btnClose.Invalidate();
        titleBar.Invalidate();

        titleBar.Location = new Point(
            Math.Max(0, root.ClientSize.Width - titleBar.Width), Padding.Top);
    }

    /// <summary>
    /// 拖动到缩放比不同的显示器时，重算浮层尺寸（否则又回到"露一条"的状态）。
    /// 用 capW 判断是否已经初始化 —— 构造阶段还没建按钮时时它还是 0。
    /// </summary>
    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        base.OnDpiChanged(e);
        if (capW <= 0)
        {
            return;
        }

        ApplyCaptionMetrics(e.DeviceDpiNew / 96f);
    }

    /// <summary>
    /// 取主屏缩放比（1.0 = 100%，1.5 = 150%）。
    ///
    /// 为什么不用 `Control.DeviceDpi`：构造函数阶段还没有句柄，它返回 96 恒定值。
    /// 这里走 `GetDpiForSystem`（系统 DPI，不需要窗口句柄），在任何阶段都能拿到；
    /// 取不到时退化为 1.0，宁可窗口略小也不要算出 0 或负数。
    /// </summary>
    private static float DpiScale()
    {
        try
        {
            uint dpi = Native.GetDpiForSystem();
            if (dpi >= 48 && dpi <= 480) return dpi / 96f;
        }
        catch
        {
            // 老系统没有这个 API，按 100% 处理。
        }
        return 1f;
    }

    /// <summary>ApplyDefaultSize 算出的目标尺寸（逻辑单位），供诊断对账用。</summary>
    private Size TargetSize { get; set; }

    private static int Clamp(int v, int lo, int hi) => v < lo ? lo : (v > hi ? hi : v);

    /// <summary>给无边框窗口加 DWM 圆角，并去掉系统补的那 1px 描边。老系统没这些属性，失败就算了。</summary>
    private void TryRoundedCorners()
    {
        try
        {
            // 33 = DWMWA_WINDOW_CORNER_PREFERENCE, 2 = DWMWCP_ROUND
            int pref = 2;
            Native.DwmSetWindowAttribute(Handle, 33, ref pref, sizeof(int));
            // 34 = DWMWA_BORDER_COLOR，设成 DWMWA_COLOR_NONE(0xFFFFFFFE) **去掉**那 1px 描边。
            //   早前这里故意设成 #22303D「让描边也是深色」—— 但用户看到的就是"边缘一圈黑框"，
            //   5px 的 Padding 去掉之后，剩下这一圈 1px 深线仍是同一个观感问题，所以改成彻底不要。
            //   窗口的边界感改由 DWM 自带的投影提供（和 VS Code / Discord 一个路子）。
            int border = unchecked((int)0xFFFFFFFE);
            Native.DwmSetWindowAttribute(Handle, 34, ref border, sizeof(int));
        }
        catch
        {
            // Windows 10 1809 以下没有这个属性，圆角可有可无，不能因此起不来。
        }
    }

    /// <summary>生成圆角矩形路径（用于图标衬底、卡片等自绘）。</summary>
    private static System.Drawing.Drawing2D.GraphicsPath RoundedRect(Rectangle r, int radius)
    {
        var path = new System.Drawing.Drawing2D.GraphicsPath();
        int d = radius * 2;
        if (d > r.Width) d = r.Width;
        if (d > r.Height) d = r.Height;
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    // ══════════════════════════════════════════════════════════════
    //  启动流程
    // ══════════════════════════════════════════════════════════════

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        TryRoundedCorners();
        WindowDiag.Log("OnHandleCreated", this);
    }

    protected override void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        // 只记录，不在这里改尺寸。
        // 早前试过在 OnLoad 里按物理矩形重摆窗口，尺寸是对了，
        // 但 WebView2 渲染进程会崩（详见 ApplyDefaultSize 的注释），
        // 所以尺寸只在构造函数里定一次，后面谁都不许再动。
        WindowDiag.Log($"OnLoad target={TargetSize.Width}x{TargetSize.Height}", this);
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        _ = BootAsync();
    }

    /// <summary>
    /// 窗口状态变化后刷新标题栏外观。
    /// 踩过的坑：Form **没有** StateChanged 事件，OnWindowStateChanged 也不是可重写方法
    /// （override 会报 CS0115）。想在状态变化时做事，只能自己在会改状态的地方调。
    /// </summary>
    private void RefreshCaption()
    {
        bool max = WindowState == FormWindowState.Maximized;
        if (btnMax is not null)
        {
            btnMax.Restored = max;
            btnMax.Invalidate();
        }
        titleBar?.Invalidate();
    }

    private async Task BootAsync()
    {
        // ★ 整段包在 try 里，这是刻意的一层"保险"，**不能删**。
        //
        // 2026-10-07 踩的坑：调用方是 `_ = BootAsync()`（fire-and-forget 写法），
        // 于是**进入方法后、第一个 await 之前**抛出的异常没有任何人观察，被静默吞掉。
        // 当时 `retryBtn` 因为重写加载页时漏了创建而成了 null，
        // 第三句 `retryBtn.Visible = false` 直接抛 NRE ——
        // 表现却是：加载页一直转、进度条走到头也不跳转、状态文字永不更新、
        // 端口不起来、无控制台输出、无崩溃转储。单看界面根本猜不到。
        //
        // 加了这层 try 之后，同类异常会立刻以弹窗 + 日志的形式暴露出来。
        try
        {
            animTimer.Start();
            loadingLayer.Visible = true;
            loadingLayer.BringToFront();
            lastSec = -1;
            loadingLayer.SetRetryVisible(false);
            loadingLayer.SetStatus("正在准备运行环境…");
            loadingLayer.SetHint("启动过程不需要 JDK、数据库或任何外部服务");
            loadingLayer.SetBarVisible(true);
            loadingLayer.ResetBar();

            var progress = new Progress<string>(text => loadingLayer.SetStatus(text));

            bool ok;
            try
            {
                ok = await Shell.StartAsync(progress).ConfigureAwait(true);
            }
            catch (Exception ex)
            {
                DebugDiag.Log("BootAsync StartAsync threw: " + ex);
                Program.ReportFatal(ex);
                ok = false;
            }

            if (!ok)
            {
                ShowFailure("服务未能启动。请确认安装完整，或将以下目录反馈给我们：\n" + AppPaths.ResolveHome());
                return;
            }

            await AttachWebViewAsync().ConfigureAwait(true);
        }
        catch (Exception ex)
        {
            DebugDiag.Log("BootAsync OUTER caught: " + ex);
            Program.ReportFatal(ex);
        }
    }

    /// <summary>
    /// 启动时清掉 WebView2 的磁盘缓存。
    ///
    /// 根因（2026-10-10 实测确认）：后端端口是写死的 18432（Program.BackendPort），
    /// origin 跨次启动完全不变；WebView2 的 user data 目录又持久化在 %APPDATA%，
    /// 磁盘缓存跟着一起留住。后端默认只发 Last-Modified、不发 Cache-Control，
    /// 浏览器于是按启发式规则自行判定新鲜度，可能整份不回源 ——
    /// 结果是「装了新版本、界面还是旧的」：实测重装之后页面仍在跑两天前的
    /// common.js / app.js，模型树里显示的还是修好前的长路径名。
    ///
    /// 服务端已经加了 spring.web.resources.cache.cachecontrol.no-store，
    /// 但那只管"以后别再存"，管不了这台机器上**已经存下的那份**，
    /// 所以这里必须先删一次；以后每次启动都删，升级路径就再也不会踩这个坑。
    ///
    /// 只删缓存类目录，**绝不碰 Local Storage / IndexedDB / Session Storage** ——
    /// 页面的会话恢复（当前模型、已打开文档、选中项、布局）就存在那里，
    /// 删掉用户上次的现场就没了。
    ///
    /// 顺带清掉 Chromium 的表单自动填充库（Web Data）：
    /// 用户以前在输入框里输过的内容会被它记下来，下次聚焦时弹一个
    /// "保存的信息 ACT-005"下拉 —— 一眼就是网页。Settings.IsGeneralAutofillEnabled
    /// 只管住"以后不再记"，已经记下的这份必须删掉才会消失。
    /// 删它不影响登录状态与会话恢复。
    ///
    /// 必须在 CoreWebView2Environment.CreateAsync 之前调用：
    /// 环境建起来之后 Chromium 会占住这些文件，删不动。
    /// </summary>
    private static void PurgeWebViewCache(string userData)
    {
        string profile = Path.Combine(userData, "EBWebView", "Default");
        string[] caches =
        {
            "Cache",                 // HTTP 磁盘缓存：本次问题的元凶
            "Code Cache",            // V8 编译产物，跟着源码走，一并清掉省得错配
            "GPUCache", "GPUPersistentCache",
            "DawnGraphiteCache", "DawnWebGPUCache",
            "GrShaderCache", "ShaderCache",
        };

        // 表单自动填充的历史（Chromium 存在这个 SQLite 库里）。
        string[] autofillFiles = { "Web Data", "Web Data-journal" };

        int removed = 0;
        foreach (string name in caches)
        {
            string dir = Path.Combine(profile, name);
            try
            {
                if (!Directory.Exists(dir)) continue;
                Directory.Delete(dir, true);
                removed++;
            }
            catch (Exception ex)
            {
                // 删不掉不能拦住启动：服务端已经发了 no-store，
                // 最坏情况只是这台机器这一次仍看到旧界面。
                DebugDiag.Log("webview cache purge skipped (" + name + "): " + ex.Message);
            }
        }

        foreach (string name in autofillFiles)
        {
            string file = Path.Combine(profile, name);
            try
            {
                if (!File.Exists(file)) continue;
                File.Delete(file);
                removed++;
            }
            catch (Exception ex)
            {
                DebugDiag.Log("webview autofill purge skipped (" + name + "): " + ex.Message);
            }
        }

        DebugDiag.Log($"webview cache purge: {removed}/{caches.Length + autofillFiles.Length} targets removed from {profile}");
    }

    /// <summary>
    /// 定位 WebView2 内核目录。优先返回随包分发的固定版（程序目录\webview2），
    /// 找不到返回 null —— 此时 WebView2 SDK 会去找系统安装的 Evergreen 运行时。
    ///
    /// 交付包（Win7）里一定带 webview2\，所以正常路径永远走第一支；
    /// 第二支是给开发机留的口子：那些机器通常已经装了系统版 Runtime。
    /// </summary>
    private string? ResolveRuntimeFolder()
    {
        try
        {
            string bundled = Path.Combine(Shell.ProgramDir, "webview2");
            string exe = Path.Combine(bundled, "msedgewebview2.exe");
            if (File.Exists(exe))
            {
                string ver = "";
                try
                {
                    ver = FileVersionInfo.GetVersionInfo(exe).FileVersion ?? "";
                }
                catch
                {
                    // 版本号读不到不影响使用
                }

                Trace2("webview2 runtime: bundled " + bundled + " (ver=" + ver + ")");
                return bundled;
            }

            Trace2("webview2 runtime: bundled missing at " + bundled + " -> fallback to system Evergreen");
            return null;
        }
        catch (Exception ex)
        {
            Trace2("webview2 runtime resolve failed: " + ex.Message);
            return null;
        }
    }

    /// <summary>
    /// 拆掉上一次失败残留的 WebView2 控件。
    ///
    /// 为什么必须拆（2026-10-23 踩的坑）：AttachWebViewAsync 失败后 `web` 控件
    /// 半初始化地留在 content.Controls 里；点「重试」又 new 一个叠上去 ——
    /// 旧的坏控件还在，新的也起不来，表现为"点重试也没用"。
    /// 重试前必须先移除 + Dispose，再从零建。
    /// </summary>
    private void DetachWebView()
    {
        if (web is null) return;
        try
        {
            if (content.Controls.Contains(web)) content.Controls.Remove(web);
            web.Dispose();
            Trace2("DetachWebView: old webview disposed");
        }
        catch (Exception ex)
        {
            Trace2("DetachWebView failed: " + ex.Message);
        }
        web = null;
    }

    /// <summary>
    /// 启动内嵌浏览器。瞬态故障（窗口句柄无效等）自动干净重建并重试一次，
    /// 仍失败才落到失败页 —— 用户点「重试」按钮同样走这条干净路径。
    /// </summary>
    private async Task AttachWebViewAsync()
    {
        try
        {
            await AttachWebViewOnceAsync().ConfigureAwait(true);
            DebugDiag.LogAlways("webview attach OK");
        }
        catch (Exception ex)
        {
            DebugDiag.LogAlways("webview attach FAILED (1st): " + ex);
            DetachWebView();
            try
            {
                // 稍等再建：0x80070578 这类瞬态故障（运行时/驱动正在更新、句柄竞争）
                // 往往几百毫秒后就恢复，立刻重建容易撞上同一堵墙。
                await Task.Delay(700).ConfigureAwait(true);
                if (IsDisposed || content.IsDisposed) return;
                loadingLayer.SetStatus("正在重试加载界面…");
                await AttachWebViewOnceAsync().ConfigureAwait(true);
                DebugDiag.LogAlways("webview attach OK (2nd try)");
            }
            catch (Exception ex2)
            {
                DebugDiag.LogAlways("webview attach FAILED (2nd): " + ex2);
                DetachWebView();
                if (!IsDisposed && !content.IsDisposed) ShowFailure(DescribeWebError(ex2));
            }
        }
    }

    /// <summary>把 WebView2 初始化异常翻译成用户能照做的提示，不再一律怪"缺运行时"。</summary>
    private static string DescribeWebError(Exception ex)
    {
        int hr = ex is COMException ce ? ce.ErrorCode : 0;
        for (Exception? inner = ex.InnerException; inner != null && hr == 0; inner = inner.InnerException)
        {
            if (inner is COMException ice) hr = ice.ErrorCode;
        }
        string msg = ex.Message ?? "";

        const int EInvalidWindowHandle = unchecked((int)0x80070578);
        if (hr == EInvalidWindowHandle || msg.Contains("0x80070578") || msg.Contains("无效的窗口句柄"))
        {
            return "内置浏览器初始化失败：宿主窗口句柄无效（0x80070578）。\n" +
                   "这通常是系统组件（WebView2 运行时 / 显卡驱动）正在更新、或被安全软件临时拦截导致的偶发故障，\n" +
                   "并不代表本机缺少运行环境。点「重试」一般即可恢复；若反复失败，请重启电脑后再试。";
        }

        if (hr == unchecked((int)0x80070002) || hr == unchecked((int)0x8007007E)
            || msg.Contains("找不到") || msg.Contains("not find") || msg.Contains("FileNotFound"))
        {
            return "内置浏览器初始化失败：未找到 Microsoft Edge WebView2 运行时。\n" +
                   "请到微软官网搜索并安装「WebView2 Runtime」后重新打开本软件。";
        }

        return "内置浏览器初始化失败：\n" + msg +
               "\n\n若本机确实缺少运行环境，请安装 Microsoft Edge WebView2 运行时后重试。";
    }

    private async Task AttachWebViewOnceAsync()
    {
        loadingLayer.SetStatus("正在加载界面…");

        // ── 渲染后端：必须关 GPU 加速 ──
            // 实测在这台机器（Windows 11 build 26200 + WebView2 154.0.4258.62）上，
            // 页面导航能返回 NavCompleted isSuccess=True，但**渲染进程随即崩溃**：
            // Crashpad 里每次启动留一个 ~8MB 的 .dmp，界面表现为纯黑/空白。
            // 崩溃栈落在 ANGLE 的 D3D11 / WebGPU(dawn) 路径上（copyImage@TextureD3D、
            // DiscoverPhysicalDevices@Backend@d3d、ExecuteRenderPass@CommandBuffer）。
            // 同样的页面在 Edge 里正常，是 WebView2 的 GPU 路径在这套驱动上不稳。
            //
            // 验证方式：用一个**不含本项目任何代码**的最小 WebView2 程序导航同一个 URL，
            // 照样崩 —— 排除了本项目代码的嫌疑，才敢下这个结论。
            //
            // 代价是软件渲染，滚动/缩放略慢一点；换来的是不白屏，比性能重要。
            //
            // 注意这里必须是**一个带空格的字符串**，不能写成多个参数：
            // AdditionalBrowserArguments 最终是拼到命令行里，Chromium 按空格切分。
            // 早前写成 "--disable-gpu" + "--disable-gpu-compositing" + ... 这种
            // C# 字符串相加（中间没空格），切出来全是畸形参数，禁用 GPU 根本没生效，
            // 渲染进程照旧崩 —— 看起来"参数写了但没用"。
            var envOptions = new CoreWebView2EnvironmentOptions(
                "--disable-gpu --disable-gpu-compositing " +
                "--disable-accelerated-2d-canvas " +
                // 这三个是 Playwright/Puppeteer 用来关掉"后台页节流"的同一批开关。
                // ⚠️ 它们**没有**解决本机那个坑（见下面 ShellToast 的说明）：
                //    第二次导航后页面定时器仍被节流到 ~8 秒一次。留着是因为意图正确、
                //    成本为零，窗口真的被别的窗口盖住时能少掉一层节流。
                "--disable-background-timer-throttling " +
                "--disable-backgrounding-occluded-windows " +
                "--disable-renderer-backgrounding " +
                // Autofill 的两条服务链路：关掉 Settings.IsGeneralAutofillEnabled 之后
                // 再加这一层，免得 Chromium 版本差异导致某条路仍然生效。
                // --no-first-run：新 profile 首次启动不弹"欢迎/导入数据"那一套。
                "--disable-features=UseSkiaRenderer,Vulkan,CanvasOopRasterization," +
                "AutofillServerCommunication,AutofillEnableAccountWalletStorage,AutofillEnablePayments " +
                "--no-first-run " +
                "--in-process-gpu");

            // 用户数据目录放 %APPDATA%，装在 Program Files 时也能写。
            string userData = Path.Combine(AppPaths.ResolveHome(), "webview");
            Directory.CreateDirectory(userData);

            // ★ 必须在 CreateAsync 之前清缓存，否则装完新版界面还是旧的（见方法注释）。
            PurgeWebViewCache(userData);

            // ★ 内核从哪来（2026-10-19 改）：
            //   优先用**随包分发的固定版内核**（程序目录\webview2\），找不到才退回系统 Evergreen。
            //
            //   为什么必须自带一份：Win7 上根本没有 Evergreen 更新通道 ——
            //   2026 年的官方安装包在 Win7 直接报「无法定位程序输入点 PackageIdFromFullName」
            //   （那是 Win8+ 的 Package Identity 接口），APP_DIR 压根不会生成。
            //   Fixed Version 109.0.1518.78 是最后一个支持 Win7 的内核，实测可用。
            //
            //   顺带的好处：固定版不会偷偷自升级，离线环境行为完全可预期。
            string? runtimeDir = ResolveRuntimeFolder();

            var env = await CoreWebView2Environment.CreateAsync(
                browserExecutableFolder: runtimeDir,
                userDataFolder: userData,
                options: envOptions).ConfigureAwait(true);

            web = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = BodyBg,
            };
            content.Controls.Add(web);
            web.BringToFront();       // 压在占位层下面

            // ★ 先把宿主 HWND 钉死再初始化（2026-10-23）。
            //   0x80070578 = ERROR_INVALID_WINDOW_HANDLE，微软文档写明成因是
            //   "Initialization failed due to an invalid host HWND parentWindow"。
            //   WinForms 的句柄是按需创建的，CreateControl() 强制建好再交给 WebView2，
            //   并把两个句柄写进日志 —— 再出问题一眼看出是不是句柄没起来。
            if (!content.IsHandleCreated) content.CreateControl();
            web.CreateControl();
            Trace2($"hwnd web={web.Handle} content={content.Handle} form={Handle}");
            if (web.Handle == IntPtr.Zero || content.Handle == IntPtr.Zero)
            {
                throw new InvalidOperationException(
                    $"宿主窗口句柄未创建（web={web.Handle}, content={content.Handle}）");
            }

            await web.EnsureCoreWebView2Async(env).ConfigureAwait(true);

            var s = web.CoreWebView2.Settings;

            // ── 去"网页味"：凡是"浏览器才有"的行为，一律关掉 ──
            // 目标是让这个窗口看起来是个桌面软件，而不是套了壳的网页。
            // （用户原话："我现在的软件都是浏览器网页的影子"。）

            // ① 右键菜单。WebView2 默认那份是英文的"重新加载 / 另存为 / 检查"，
            //    一定不能留。关掉之后右键完全交给页面自己的菜单（common.js 的
            //    ContextMenu），所以页面里必须有一份"任何位置都能弹"的兜底菜单
            //    —— 见该文件末尾的 defaultContextItems 与 document 上的 contextmenu 监听。
            s.AreDefaultContextMenusEnabled = false;

            // ② 表单自动填充：以前在规则编号之类输入框里输过的内容会被浏览器记住，
            //    下次聚焦时弹一个"保存的信息 ACT-005"下拉 —— 一眼就是网页。
            //    关掉之后新输入不再入库；已经存在的那份由 PurgeWebViewCache 清掉。
            s.IsGeneralAutofillEnabled = false;
            s.IsPasswordAutosaveEnabled = false;

            // ③ 浏览器快捷键：F5 刷新、Ctrl+R 重载、Ctrl+P 打印、Ctrl+F 查找……
            //    在桌面软件里按下去会"闪一下整页"或者弹出打印框。
            //    ⚠️ 软件自己的 Ctrl+O / Ctrl+S / Ctrl+Enter / Alt+1~4 不受影响 ——
            //       那几个是页面自己处理 keydown，不走浏览器加速键这条路。
            s.AreBrowserAcceleratorKeysEnabled = false;

            // ④ 整页缩放：Ctrl+滚轮 / 触控板捏合会把整个界面（连工具栏一起）缩掉，
            //    非常"浏览器"。软件自己的缩放走【视图】菜单 → ZoomFactor，不受影响。
            s.IsZoomControlEnabled = false;
            s.IsPinchZoomEnabled = false;

            // ⑤ 两指横扫前进/后退：单页应用里只会闪一下白屏，没有意义。
            s.IsSwipeNavigationEnabled = false;

            s.IsStatusBarEnabled = false;
            // 开发者工具只在诊断模式下开；交付版给用户看到的右键菜单里也不出现这一项。
            s.AreDevToolsEnabled = DebugDiag.Enabled;

            // ★ 页面侧桥：拖动窗口 / 边缘 resize / 右键菜单上报。
            //   用 AddScriptToExecuteOnDocumentCreatedAsync 注入，每个文档（含
            //   index/rule/result/tasks 各页以及后续导航）都会自动执行，
            //   前端代码一行都不用改。
            try
            {
                await web.CoreWebView2
                    .AddScriptToExecuteOnDocumentCreatedAsync(BridgeScript)
                    .ConfigureAwait(true);
                Trace2("bridge script injected");
            }
            catch (Exception ex)
            {
                Trace2("bridge script FAILED: " + ex.Message);
            }

            web.CoreWebView2.WebMessageReceived += OnWebMessage;

            // ★ 外壳 → 页面 走"页面自己来取"这条腿，见 OnWebResourceRequested 的说明。
            //   过滤器只认 /__shell/ 这个前缀，绝不碰后端真正提供的任何地址。
            try
            {
                // ★ 只能用两参数重载（2026-10-19 实测）。
                //   三参数版本（带 CoreWebView2WebResourceRequestSourceKinds）由 SDK 2903
                //   编译出 ICoreWebView2_22 的调用，而 Win7 上能用的内核只到 109.0.1518.78，
                //   运行时根本没有 ICoreWebView2_22 —— 直接抛
                //   "Unable to cast to Microsoft.Web.WebView2.Core.Raw.ICoreWebView2_22"，
                //   整条 __shell/poll 通道静默失效（页面侧表现为外壳命令收不到）。
                //   两参数版本是老接口，109 与最新内核都实现，是唯一跨版本安全的选择。
                web.CoreWebView2.AddWebResourceRequestedFilter(
                    "*",
                    CoreWebView2WebResourceContext.All);
                web.CoreWebView2.WebResourceRequested += OnWebResourceRequested;
                Trace2("shell poll channel ready");
            }
            catch (Exception ex)
            {
                Trace2("shell poll channel FAILED: " + ex.Message);
            }

            // 外链一律走系统浏览器，不在应用内开新窗 —— 避免用户被弹到外部浏览器里。
            web.CoreWebView2.NewWindowRequested += (_, args) =>
            {
                args.Handled = true;
                OpenInSystemBrowser(args.Uri);
            };

            // 渲染排查用：把导航过程和 WebView2 控件实际尺寸落到同一个日志里。
            // 只在 SYSML_SHELL_TRACE=1 时挂，平时不产生开销。
            bool trace = DebugDiag.Enabled;
            if (trace)
            {
                web.CoreWebView2.NavigationStarting += (_, a2) =>
                    Trace2("NavStarting " + a2.Uri);
                web.CoreWebView2.ContentLoading += (_, __) =>
                    Trace2("ContentLoading");
                web.CoreWebView2.DOMContentLoaded += (_, __) =>
                    Trace2("DOMContentLoaded");
                web.SizeChanged += (_, __) =>
                    Trace2($"web.SizeChanged bounds={BoundsOf(web)}");
            }

            // ★ 关键：等页面真的画出来了再撤占位层。
            //   只在导航完成时隐藏内部控件而留着外层 Panel，就是那块"去不掉的黑色矩形"。
            web.CoreWebView2.NavigationCompleted += (_, args) =>
            {
                if (trace)
                {
                    Trace2("NavCompleted isSuccess=" + args.IsSuccess +
                            " webErr=" + args.WebErrorStatus);
                }
                if (IsDisposed || content.IsDisposed) return;
                if (!args.IsSuccess) return;   // 失败的页面由下面的超时兜底处理

                // 占位层只撤一次：第二次导航时 loadingLayer 早已 Dispose，
                // 再 Remove/Dispose 一遍是没必要的重复动作。
                if (!loadingRemoved && loadingLayer != null && !loadingLayer.IsDisposed)
                {
                    loadingRemoved = true;
                    animTimer.Stop();
                    content.Controls.Remove(loadingLayer);
                    loadingLayer.Dispose();
                    EnterMainLayout();
                }
            };

            Trace2($"before Navigate web.bounds={BoundsOf(web)} content.bounds={BoundsOf(content)}");
            web.CoreWebView2.Navigate(Shell.BaseUrl + "/index.html");

        // 兜底：导航完成事件迟迟不来（页面卡住、网络异常）时，别让用户永远看着占位页。
        // 40 秒后再兜一次：把 WebView2 顶到最前并强制重绘 ——
        // 页面 HTTP 200 但整片空白，多半是控件被占位层压住没重绘。
        _ = Task.Delay(TimeSpan.FromSeconds(40)).ContinueWith(_ =>
        {
            if (IsDisposed || content.IsDisposed) return;
            if (loadingLayer.IsDisposed || !content.Controls.Contains(loadingLayer)) return;
            content.Controls.Remove(loadingLayer);
                    loadingLayer.Dispose();
                    EnterMainLayout();
            content.Invalidate(true);
        });
    }

    private static string BoundsOf(Control? c)
    {
        if (c is null || c.IsDisposed) return "disposed";
        try
        {
            return $"{c.Left},{c.Top} {c.Width}x{c.Height}";
        }
        catch
        {
            return "gone";
        }
    }

    private static void Trace2(string msg) => DebugDiag.Log("web: " + msg);

    private void ShowFailure(string message)
    {
        animTimer.Stop();
        EnterMainLayout();   // 失败时展开主窗口，保证标题栏/关闭按钮可用
        // ★ 防御性清理：WebView2 初始化失败后，半成品 web 控件可能仍留在 content.Controls
        //   里且浮在 loadingLayer 之上。它虽然透明不渲染，但仍然拦截鼠标事件 ——
        //   表现就是「重试」按钮看着在那儿却点不动。这里无条件摘掉并压底。
        DetachWebView();
        loadingLayer.BringToFront();
        loadingLayer.SetBarVisible(false);
        loadingLayer.SetStatus("启动失败", error: true);
        // 失败信息是多行文本，走顶部对齐 + 自动换行；行高由 LoadingView 自己量。
        loadingLayer.SetHint(message, top: true, error: true);
        loadingLayer.SetRetryVisible(true);
    }

    /// <summary>
    /// 重试启动：把加载页恢复成初始状态，再走一遍 BootAsync。
    ///
    /// 典型场景是端口被别的程序占了（后端起不来），用户关掉那个程序后点这里重试，
    /// 不用整个重启软件。所以必须先把上一次的失败痕迹（红字、长文本、按钮）
    /// 全部复位，否则第二次的界面会带着上一次的错误文案。
    /// </summary>
    private void RetryBoot()
    {
        DebugDiag.LogAlways("RetryBoot");
        // ★ 必须先拆掉上一次失败残留的 WebView2 半成品（2026-10-23）：
        //   否则重试只是在坏控件上再叠一个，永远好不了（用户原话「点重试也没用」）。
        DetachWebView();
        lastSec = -1;
        loadingLayer.SetRetryVisible(false);
        loadingLayer.SetStatus("正在准备运行环境…");
        loadingLayer.SetHint("启动过程不需要 JDK、数据库或任何外部服务");
        loadingLayer.SetBarVisible(true);
        loadingLayer.ResetBar();
        _ = BootAsync();
    }

    private static void OpenInSystemBrowser(string uri)
    {
        try
        {
            Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
        }
        catch
        {
            // 打不开就算了，不打扰用户。
        }
    }

    private void RestoreFromTray()
    {
        Show();
        if (WindowState == FormWindowState.Minimized)
        {
            WindowState = FormWindowState.Normal;
        }
        Activate();
    }

    // ══════════════════════════════════════════════════════════════
    //  页面侧桥：拖动窗口 / 边缘缩放 / 右键菜单
    // ══════════════════════════════════════════════════════════════

    /// <summary>
    /// 注入到页面里的桥接脚本（每个文档都跑，含后续导航）。
    ///
    /// ── 为什么必须走"页面判断 + 上报外壳执行"这条路 ──
    /// WebView2 的画布是**独立子窗口**，鼠标一旦落在它上面，窗口消息就归它处理，
    /// 外壳的 WM_NCHITTEST / MouseDown 一概收不到。而"拖不动窗口""边缘拉不了"
    /// 恰恰都发生在这块画布上。所以只能反过来做：
    ///   页面里判断用户意图 → postMessage 报上来 → 外壳执行原生行为。
    ///
    /// 三条上报：
    ///   * 在**前端顶栏**（顶部 49 CSS px）的空白处按下左键 → 拖动窗口。
    ///     要避开菜单/页签/按钮，否则那些地方会点不动（早前那条 4px 热区
    ///     就是因为怕挡点击才做得那么窄，结果又窄到用户找不到）。
    ///   * 在**窗口四边 7 物理 px** 内按下左键 → 交给系统做边缘缩放。
    ///   * 右键 → 报上下文（有没有选中文字 / 能不能粘贴），外壳弹中文菜单。
    ///
    /// 走**注入**而不是改前端：这些是"桌面壳"的职责，
    /// 用浏览器打开同一个页面时不需要它们，前端代码应该保持干净。
    ///
    /// 高度与带宽都是"设计常量"：标题栏 30px + 1px 下边框来自 style.css 的
    /// header.titlebar，改前端那条栏的高度时这里要跟着改。
    /// </summary>
    private const string BridgeScript = """
(() => {
    if (window.__sysmlShell) return;
    const host = window.chrome && window.chrome.webview;
    if (!host) return;
    window.__sysmlShell = true;

    const send = (o) => { try { host.postMessage(JSON.stringify(o)); } catch (_) { } };
    const dpr = () => window.devicePixelRatio || 1;

    // 前端顶栏高 48px + 1px 下边框（见 style.css 的 .topbar）。
    const TITLEBAR_BOTTOM = 49;
    // 边缘缩放的命中带宽，单位物理像素 —— 换算成 CSS 像素再比较，
    // 这样 DPI 缩放、页面缩放下手感一致。
    const EDGE_PHYS = 7;

    const TAGS = { A: 1, BUTTON: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, LABEL: 1, SUMMARY: 1 };
    const ROLES = { tab: 1, button: 1, link: 1, menuitem: 1, menuitemcheckbox: 1, menuitemradio: 1 };

    // 是否落在"可点的东西"上。是的话就不能当拖动区，否则菜单和页签会点不动。
    function interactive(el) {
        for (let n = el; n && n !== document.body; n = n.parentElement) {
            if (!n.tagName) continue;
            if (TAGS[n.tagName]) return true;
            if (n.isContentEditable) return true;
            const role = n.getAttribute && n.getAttribute('role');
            if (role && ROLES[role]) return true;
            if (n.hasAttribute && (n.hasAttribute('data-click') || n.hasAttribute('data-act') ||
                n.hasAttribute('data-href') || n.hasAttribute('data-el-id'))) return true;
            try { if (getComputedStyle(n).cursor === 'pointer') return true; } catch (_) { }
        }
        return false;
    }

    function edgeAt(x, y) {
        const e = EDGE_PHYS / dpr();
        const w = window.innerWidth, h = window.innerHeight;
        const l = x <= e, r = x >= w - e, t = y <= e, b = y >= h - e;
        if (l && t) return 'topLeft';
        if (r && t) return 'topRight';
        if (l && b) return 'bottomLeft';
        if (r && b) return 'bottomRight';
        if (l) return 'left';
        if (r) return 'right';
        if (t) return 'top';
        if (b) return 'bottom';
        return '';
    }

    const CURSOR = {
        left: 'w-resize', right: 'e-resize', top: 'n-resize', bottom: 's-resize',
        topLeft: 'nw-resize', topRight: 'ne-resize',
        bottomLeft: 'sw-resize', bottomRight: 'se-resize'
    };
    let shown = '';

    document.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;

        const edge = edgeAt(ev.clientX, ev.clientY);
        if (edge) {
            ev.preventDefault();
            send({ t: 'resize', edge: edge });
            return;
        }
        if (ev.clientY <= TITLEBAR_BOTTOM && !interactive(ev.target)) {
            ev.preventDefault();
            send({ t: 'drag' });
        }
    }, true);

    // 无边框窗口系统不会替我们换指针。不提示的话用户根本不知道边缘能拉
    // （用户原话："只有拖这里还能拖动窗口"）。
    document.addEventListener('mousemove', (ev) => {
        if (ev.buttons) return;
        const want = CURSOR[edgeAt(ev.clientX, ev.clientY)] || '';
        if (want === shown) return;
        shown = want;
        document.documentElement.style.cursor = want;
    }, true);

    const resetCursor = () => { shown = ''; document.documentElement.style.cursor = ''; };
    document.addEventListener('mouseleave', resetCursor, true);
    window.addEventListener('blur', resetCursor);

    // 右键：完全交给页面自己的菜单（common.js 的 ContextMenu）。
    //
    // 以前这里会把上下文报给外壳，由外壳弹一份 WinForms 菜单。结果是同一个软件里
    // 存在两种观感的右键菜单 —— 外壳那份是系统字体、纯文字、还带着
    // "刷新页面 / 在浏览器中打开 / 打印"这类只有浏览器才有的动作，用户一眼就出戏
    // （原话："第一个菜单栏和软件风格不太像，统一成后面那种"）。
    //
    // 现在外壳那份彻底撤掉；页面在 document 上做了兜底（任何位置右键都有菜单），
    // 观感与模型树 / 画布 / 问题表里那套完全一致。
    // 需要外壳能力的那几项（缩放、最小化…）仍在菜单里，以 { t:'cmd', c:… } 回来。
    //
    // 这里只负责把 WebView2 自己的默认菜单按死（Settings 里已经关了，双保险）。
    document.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
    }, true);
})();
""";

    /// <summary>页面侧上报的入口。消息体是 JSON，字段见 <see cref="BridgeScript"/>。</summary>
    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string raw;
        try { raw = e.TryGetWebMessageAsString(); }
        catch { return; }   // 非字符串消息（比如未来的对象消息）直接忽略
        if (string.IsNullOrEmpty(raw)) return;

        try
        {
            using var doc = JsonDocument.Parse(raw);
            JsonElement r = doc.RootElement;
            string kind = r.TryGetProperty("t", out JsonElement tEl) ? (tEl.GetString() ?? "") : "";

            switch (kind)
            {
                case "drag":
                    BeginCaptionDrag();
                    break;

                case "resize":
                    BeginEdgeResize(EdgeCode(
                        r.TryGetProperty("edge", out JsonElement eEl) ? (eEl.GetString() ?? "") : ""));
                    break;

                case "cmd":
                    // 页面右键菜单里的窗口动作（缩放 / 最小化 / 还原 / 关闭），见 RunAppCommand。
                    //
                    // ★ 必须推迟到本轮 WebMessageReceived 处理返回之后再执行。
                    //   在事件处理器里同步调 ExecuteScriptAsync / PostWebMessageAsJson，
                    //   返回的 Task 永远停在 WaitingForActivation（脚本一次都不跑），
                    //   表现为"页面点了菜单项却毫无反应"，而且不报错，极难查。
                    //   （实测：同一个 ExecuteScriptAsync 放在导航完成的定时器里就正常。）
                    string cmdName = r.TryGetProperty("c", out JsonElement cEl)
                        ? (cEl.GetString() ?? "") : "";
                    BeginInvoke(new Action(() => RunAppCommand(cmdName)));
                    break;

                case "saveFile":
                    // 页面点「导出报告」→ 弹「另存为」，让用户自己定目录和文件名。
                    // 页面只把后端地址报上来，字节由外壳自己去取（见 SaveFileToDiskAsync）。
                    // Copy fields before JsonDocument is disposed, and leave the
                    // WebView callback before starting a native modal dialog.
                    string saveUrl = Str(r, "url"), saveName = Str(r, "name"),
                        saveFilter = Str(r, "filter"), saveToken = Str(r, "token"), saveLabel = Str(r, "label");
                    BeginInvoke(new Action(() => { _ = SaveFileToDiskAsync(saveUrl, saveName, saveFilter, saveToken, saveLabel); }));
                    break;
            }
        }
        catch (Exception ex)
        {
            Trace2("webmessage ignored: " + ex.Message);
        }
    }

    /// <summary>
    /// 页面右键菜单里「窗口」区的执行入口。
    ///
    /// 页面自己最小化不了窗口、也改不了整页缩放，所以这些动作一律以
    /// { t:'cmd', c:… } 绕回外壳（缩放 / 窗口状态只有外壳知道）。
    ///
    /// ★ 这里的动作**故意只剩视图与窗口两类**。以前还有
    ///   "刷新页面 / 在浏览器中打开 / 打印…" 三项 —— 那是浏览器才有的动作，
    ///   桌面软件里出现它们，用户一眼就看出是网页套壳。
    ///   已随外壳那份右键菜单一起撤掉（见 BridgeScript 的 contextmenu 段）。
    /// </summary>
    private void RunAppCommand(string cmd)
    {
        Trace2($"RunAppCommand cmd={cmd} webNull={web is null} coreNull={web?.CoreWebView2 is null}");
        if (web?.CoreWebView2 is null) return;
        double zoom = web.ZoomFactor;
        switch (cmd)
        {
            // 页面自己也能做（common.js 的 shellCmd 有回退实现），
            // 但走外壳更稳：整页选区、整页缩放只有外壳说得准。
            case "selectAll": RunScript("document.execCommand('selectAll')"); break;
            case "zoomIn": SetZoom(zoom + 0.1); break;
            case "zoomOut": SetZoom(zoom - 0.1); break;
            case "zoomReset": SetZoom(1.0); break;

            // 输入框右键菜单里的剪贴板动作。
            // 粘贴必须在外面做：WebView2 里 document.execCommand('paste') 会被拒，
            // 只能由外壳读剪贴板再 insertText 插进当前焦点元素。
            case "paste": PasteFromClipboard(); break;

            case "minimize": Minimize(); break;
            case "maximize": ToggleMaximize(); break;
            case "close": Close(); break;
        }
    }

    /// <summary>从页面报上来的 JSON 里取一个字符串字段（取不到给空串）。</summary>
    private static string Str(JsonElement r, string key)
        => r.TryGetProperty(key, out JsonElement v) && v.ValueKind == JsonValueKind.String
            ? (v.GetString() ?? "")
            : "";

    /// <summary>
    /// 把一份由后端地址提供的报告存到用户指定的位置。
    ///
    /// 跟以前"点一下直接落进浏览器的下载目录"不一样，这里弹系统「另存为」，
    /// 目录和文件名都由用户定 —— 用户抱怨过"下完不知道存哪了"。
    /// 三步：先选保存位置 → 后台取报告 → 写盘并回执；取消不发起下载。
    ///
    /// 页面只报地址上来，字节由外壳自己取：这样页面拿不到文件内容，
    /// 也就不必把几十 KB 的报告在 WebView 消息里搬来搬去。
    /// </summary>
    private async Task SaveFileToDiskAsync(string url, string name, string filter, string token, string label)
    {
        if (string.IsNullOrEmpty(url) || string.IsNullOrEmpty(token))
        {
            ReplySave(token, false, false, null, "导出请求不完整");
            return;
        }

        // 先弹「另存为」，报告生成再慢也不会让用户等不到对话框。
        string? path = null;
        void Ask()
        {
            using var dlg = new SaveFileDialog
            {
                Title = string.IsNullOrEmpty(label) ? "保存报告" : $"保存 {label} 报告",
                FileName = string.IsNullOrEmpty(name) ? "report" : name,
                Filter = string.IsNullOrEmpty(filter) ? "所有文件 (*.*)|*.*" : filter,
                OverwritePrompt = true,
                AddExtension = true,
                RestoreDirectory = true,
            };
            // 上次存哪，这次就从哪开 —— 连存几份不用每次从头找目录。
            if (!string.IsNullOrEmpty(_lastExportDir) && Directory.Exists(_lastExportDir))
            {
                dlg.InitialDirectory = _lastExportDir;
            }
            if (dlg.ShowDialog(this) == DialogResult.OK) path = dlg.FileName;
        }
        try { if (InvokeRequired) Invoke((Action)Ask); else Ask(); }
        catch (Exception ex)
        {
            Toast("无法打开保存对话框：" + ex.Message, false);
            ReplySave(token, false, false, null, ex.Message);
            return;
        }

        if (string.IsNullOrEmpty(path))
        {
            ReplySave(token, false, true, null, null);   // 用户点了取消
            return;
        }

        byte[] data;
        try
        {
            var baseUri = new Uri(Shell.BaseUrl);
            var reportUri = new Uri(baseUri, url);
            if (reportUri.GetLeftPart(UriPartial.Authority) != baseUri.GetLeftPart(UriPartial.Authority)
                || !reportUri.AbsolutePath.StartsWith("/api/tasks/", StringComparison.Ordinal))
                throw new InvalidOperationException("不允许导出此报告地址");
            using var handler = new HttpClientHandler { UseProxy = false };
            using var http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(120) };
            data = await http.GetByteArrayAsync(reportUri);
        }
        catch (Exception ex)
        {
            Toast("获取报告失败：" + ex.Message, false);
            ReplySave(token, false, false, null, "获取报告失败：" + ex.Message);
            return;
        }

        // 写盘，并记住这次的目录。
        try
        {
            // net48 没有 File.WriteAllBytesAsync（.NET Core 2.0+ 才有），
            // 用 Task.Run 把同步写盘挪到线程池，语义等价。
            await Task.Run(() => File.WriteAllBytes(path, data));
            _lastExportDir = Path.GetDirectoryName(path);
            Toast("已导出报告：" + Path.GetFileName(path));
            ReplySave(token, true, false, path, null);
        }
        catch (Exception ex)
        {
            Toast("保存失败：" + ex.Message, false);
            ReplySave(token, false, false, path, "保存失败：" + ex.Message);
        }
    }

    /// <summary>
    /// 在外壳右上角弹一条提示（与页面里的 .toast 同款外观）。
    ///
    /// ★ 为什么这条提示必须由外壳画、而不是让页面弹 toast：
    ///   本机 WebView2 有个坑 —— **页面第二次导航之后**，渲染进程会被 Chromium
    ///   节流到几乎只剩背景配额：实测页面里 `setInterval(…,1000)` 的实际间隔变成
    ///   8228 ms，`fetch` 拿到 200 之后读响应体能卡十几秒（于是"文件明明写出来了，
    ///   界面什么提示都没有"，更早的一版还留下过 0 字节的导出文件）。
    ///   页面那一侧的定时器/异步已经不可信，导出结果只能由外壳自己报。
    ///
    ///   试过但**无效**的修法（别再试一遍）：
    ///     · `--disable-background-timer-throttling` 等一批反节流开关（已留在
    ///       启动参数里，意图正确但本机没用）；
    ///     · `--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling`；
    ///     · 清空 WebView2 用户数据目录（换干净 profile 症状一模一样）；
    ///     · 排查页面可见性 —— `document.visibilityState` 一直是 visible。
    /// </summary>
    private void Toast(string text, bool ok = true)
    {
        try
        {
            _toast?.Close();
            var t = new ShellToast(text, ok) { Owner = this };
            float s = DpiScale();
            t.Location = new Point(Right - t.Width - (int)(12 * s), Top + (int)(78 * s));
            t.FormClosed += (_, _) =>
            {
                if (ReferenceEquals(_toast, t)) _toast = null;
                t.Dispose();
            };
            _toast = t;
            t.Show();
        }
        catch (Exception ex)
        {
            Trace2("toast failed: " + ex.Message);
        }
    }

    /// <summary>
    /// 外壳自己画的提示条。
    ///
    /// 外观按页面 `style.css` 的 `.toast` 复刻（白底 / 1px 边框 / 左侧 3px 强调条 /
    /// success 偏绿底 / error 偏红底），位置也对齐页面的 `top:78px right:12px`，
    /// 这样外壳报的提示和页面自己弹的提示看起来是同一个东西。
    /// </summary>
    private sealed class ShellToast : Form
    {
        private static readonly Color LineCol = ColorTranslator.FromHtml("#AEB8C4");
        private static readonly Color TextCol = ColorTranslator.FromHtml("#2E3843");
        private static readonly Color OkCol = ColorTranslator.FromHtml("#1E7A4F");
        private static readonly Color OkFill = ColorTranslator.FromHtml("#F3FAF5");
        private static readonly Color ErrCol = ColorTranslator.FromHtml("#C62828");
        private static readonly Color ErrFill = ColorTranslator.FromHtml("#FDF4F3");

        private readonly string _text;
        private readonly Color _accent;
        private readonly Color _fill;
        private readonly System.Windows.Forms.Timer _life = new();

        /// <summary>不要抢焦点（提示条不该打断用户正在做的事）。</summary>
        protected override bool ShowWithoutActivation => true;

        internal ShellToast(string text, bool ok)
        {
            _text = text ?? "";
            _accent = ok ? OkCol : ErrCol;
            _fill = ok ? OkFill : ErrFill;

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.White;
            Font = new Font("Microsoft YaHei UI", 9F);
            // 自绘面板的老规矩：不这么设，重绘会闪。
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint
                     | ControlStyles.Opaque | ControlStyles.OptimizedDoubleBuffer, true);

            float s = DpiScale();
            int padH = (int)(11 * s), bar = (int)(3 * s), padV = (int)(8 * s);
            int maxW = (int)(420 * s);
            Size measured = TextRenderer.MeasureText(_text, Font, new Size(maxW - padH * 2 - bar, 0),
                                                     TextFormatFlags.WordBreak);
            int w = Math.Min(maxW, Math.Max((int)(210 * s), measured.Width + padH * 2 + bar));
            ClientSize = new Size(w, Math.Max((int)(30 * s), measured.Height + padV * 2 + (int)(2 * s)));

            _life.Interval = 3500;   // 与页面 toast 的 3500ms 对齐
            _life.Tick += (_, _) => { _life.Stop(); Close(); };
            _life.Start();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(_fill);
            using (var pen = new Pen(LineCol)) g.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
            using (var b = new SolidBrush(_accent)) g.FillRectangle(b, 1, 1, (int)(3 * DpiScale()), Height - 2);

            float s = DpiScale();
            var tr = new Rectangle((int)(3 * s) + (int)(11 * s), 0,
                                   Width - (int)(3 * s) - (int)(22 * s), Height);
            TextRenderer.DrawText(g, _text, Font, tr, TextCol,
                TextFormatFlags.Left | TextFormatFlags.VerticalCenter
                | TextFormatFlags.WordBreak | TextFormatFlags.EndEllipsis);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) _life.Dispose();
            base.Dispose(disposing);
        }
    }

    /// <summary>把导出结果回执给页面（页面按 token 兑现对应的 Promise）。</summary>
    private void ReplySave(string token, bool ok, bool canceled, string? path, string? error)
    {
        if (string.IsNullOrEmpty(token)) return;
        Trace2($"saveReply ok={ok} canceled={canceled} path={path} err={error} webNull={web is null} coreNull={web?.CoreWebView2 is null}");
        var payload = new
        {
            t = "saveFileResult",
            token = token,
            ok = ok,
            canceled = canceled,
            path = path ?? "",
            error = error ?? ""
        };
        try
        {
            string json = JsonSerializer.Serialize(payload);
            // ① 快路：web 消息通道。第一次导航后这路是通的，延迟最低。
            //    同 case "cmd"：投递必须等 WebMessageReceived 处理返回后再做。
            BeginInvoke(new Action(() =>
            {
                try { web?.CoreWebView2?.PostWebMessageAsJson(json); }
                catch (Exception ex2) { Trace2("post in BeginInvoke failed: " + ex2.Message); }
            }));
            // ② 稳路：排进取件队列，由页面自己拉走。
            //    第二次导航后**只有这路能到** —— 少了它就会出现
            //    "文件明明写出来了，界面上什么提示都没有"。
            //    两条路都到也无妨：页面按 token 兑现 Promise，兑现过就删 waiter。
            RunScript("window.__shellSaveResult&&window.__shellSaveResult("
                      + JsonSerializer.Serialize(token) + "," + json + ");");
        }
        catch (Exception ex)
        {
            Trace2("saveFileResult post failed: " + ex.Message);
        }
    }

    /// <summary>把剪贴板文本插进页面当前焦点元素。</summary>
    private void PasteFromClipboard()
    {
        if (web?.CoreWebView2 is null) return;

        string text;
        try { text = Clipboard.ContainsText() ? Clipboard.GetText() : ""; }
        catch { return; }
        if (text.Length == 0) return;

        // 用 execCommand('insertText') 而不是直接改 value：它会一并触发 input 事件，
        // 前端挂在上面的联动（比如"粘贴解析 JSON"的预览）才会跑起来。
        RunScript("(function(){try{var text=" + JsonSerializer.Serialize(text)
                  + ";if(window.__sysmlPasteText){window.__sysmlPasteText(text);}"
                  + "else{document.execCommand('insertText',false,text);}}catch(e){}})();");
    }

    private void SetZoom(double factor)
    {
        if (web is null) return;
        // net48 没有 Math.Clamp（.NET Core 2.0+ 才有）
        web.ZoomFactor = factor < 0.25 ? 0.25 : (factor > 3.0 ? 3.0 : factor);
    }

    // ══════════════════════════════════════════════════════════════
    //  外壳 → 页面：由页面自己来取件（唯一可靠的腿）
    // ══════════════════════════════════════════════════════════════

    /// <summary>待页面执行的脚本（页面每 ~350ms 来取一次）。</summary>
    private readonly ConcurrentQueue<string> _jsQueue = new();

    /// <summary>取件轮次，只是给页面一个"这轮拿到了东西"的标记。</summary>
    private long _jsSeq;

    /// <summary>
    /// ★★ 外壳 → 页面 的唯一可靠通道。
    ///
    /// WebView2 有个实测坑（本机 Win11 26200 + WebView2 154 必现）：
    /// **第二次导航之后**，"宿主 → 渲染"这一整条路会整体失效 ——
    ///   · ExecuteScriptAsync 返回的 Task 永久停在 WaitingForActivation，
    ///     脚本一次都不跑，不抛异常、不报错；
    ///   · PostWebMessageAsJson 同样到不了页面；
    ///   · ZoomFactor 也没反应。
    /// 而反向（页面 → 宿主 postMessage）**始终正常**。
    /// 症状极具迷惑性：页面点菜单什么也不会发生，日志里却什么都正常。
    ///
    /// 所以这里换一条腿：外壳要页面做的事（或要递给页面的回执）一律排进
    /// <see cref="_jsQueue"/>，让**页面自己发 HTTP 请求取走**。请求是页面
    /// 发起的、走网络栈，与上面那条失效的通道完全无关。
    /// 页面侧见 common.js 的 shellPollLoop()。
    /// </summary>
    private void OnWebResourceRequested(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        string uri;
        try { uri = e.Request.Uri ?? ""; }
        catch { return; }
        // 只接管 /__shell/ 前缀；其余地址（包括后端的真实 API）一概放行。
        if (uri.IndexOf("/__shell/", StringComparison.Ordinal) < 0) return;

        var sb = new StringBuilder(256);
        sb.Append("{\"seq\":").Append(++_jsSeq).Append(",\"js\":[");
        int n = 0;
        while (n < 20 && _jsQueue.TryDequeue(out string? js))
        {
            if (n > 0) sb.Append(',');
            sb.Append(JsonSerializer.Serialize(js));
            n++;
        }
        sb.Append("]}");

        try
        {
            // 流不能 dispose —— 交给 WebView2 去读；GC 会回收。
            var stream = new MemoryStream(Encoding.UTF8.GetBytes(sb.ToString()));
            e.Response = web!.CoreWebView2!.Environment.CreateWebResourceResponse(
                stream, 200, "OK", "Content-Type: application/json");
        }
        catch (Exception ex)
        {
            Trace2("shell poll failed: " + ex.Message);
        }
    }

    private void RunScript(string js)
    {
        if (string.IsNullOrEmpty(js)) return;
        if (web?.CoreWebView2 is null) return;
        // 排进队列，由页面自己拉走执行（原因见 OnWebResourceRequested）。
        // 这里**故意不用 ExecuteScriptAsync**：第二次导航后它会永久挂住，
        // 而且两路并行会让同一个动作被执行两次（比如缩放跳两格）。
        _jsQueue.Enqueue(js);
    }

    // ══════════════════════════════════════════════════════════════
    //  窗口消息：无边框的 resize / 最大化不遮任务栏
    // ══════════════════════════════════════════════════════════════

    protected override void WndProc(ref Message m)
    {
        // FormBorderStyle=None 的窗口最大化会盖住任务栏，
        // 正确做法是在 WM_GETMINMAXINFO 里把最大尺寸限定为工作区。
        if (m.Msg == Native.WM_GETMINMAXINFO)
        {
            base.WndProc(ref m);

            var mmi = Marshal.PtrToStructure<Native.MINMAXINFO>(m.LParam);
            IntPtr mon = Native.MonitorFromWindow(Handle, Native.MONITOR_DEFAULTTONEAREST);
            var mi = new Native.MONITORINFO { cbSize = Marshal.SizeOf<Native.MONITORINFO>() };
            if (Native.GetMonitorInfoW(mon, ref mi))
            {
                // ★ ptMaxPosition 与 ptMaxSize 都是"**相对监视器左上角**"的坐标，
                //   不是相对当前窗口位置。
                //   早前写成 (工作区.Left - 窗口.Left)，于是窗口停在 x=120 时
                //   最大化会把窗口放到 x=-120：左边 120px 跑到屏幕外、
                //   右边空出 120px 露出桌面。窗口初始位置本来就不是 0，所以一直错。
                //   这条只能靠实测 rect 才能发现 —— 探针里点一次最大化就露馅了。
                mmi.ptMaxPosition = new Native.POINT(mi.rcWork.Left - mi.rcMonitor.Left,
                                                    mi.rcWork.Top - mi.rcMonitor.Top);
                int mw = mi.rcWork.Right - mi.rcWork.Left;
                int mh = mi.rcWork.Bottom - mi.rcWork.Top;
                mmi.ptMaxSize = new Native.POINT(mw, mh);
                mmi.ptMaxTrackSize = new Native.POINT(mw, mh);
            }

            Marshal.StructureToPtr(mmi, m.LParam, false);
            m.Result = IntPtr.Zero;
            return;
        }

        // 边缘 resize。只有在客户区没被子窗口（WebView2 / LoadingView）盖住时才会
        // 走到这里 —— 也就是窗口刚创建、内容还没铺满的极短瞬间，属于兜底。
        // 正常路径是：页面侧 JS 桥报边缘（WebView2 起来了）或 LoadingView 的
        // MouseDown（还没起来），两者都从 HitEdgeCode 拿判定，规则只有一份。
        if (m.Msg == Native.WM_NCHITTEST)
        {
            base.WndProc(ref m);
            if ((int)m.Result == Native.HTCLIENT)
            {
                int code = HitEdgeCode(PointToClient(Cursor.Position));
                if (code != 0)
                {
                    m.Result = (IntPtr)code;
                    return;
                }
            }
            return;
        }

        base.WndProc(ref m);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        // 点关闭按钮 = 退出程序（连同后端与解析端），不留孤儿进程。
        tray.Visible = false;
        tray.Dispose();
        animTimer.Stop();
        animTimer.Dispose();

        if (web is not null)
        {
            web.Dispose();
        }

        base.OnFormClosing(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            animTimer?.Dispose();
            tray?.Dispose();
        }
        base.Dispose(disposing);
    }
}

/// <summary>从内嵌的 app.ico 取图标。多尺寸 ico 用 Icon(Stream,Size) 才会挑到对应那一档。</summary>
internal static class AppIcon
{
    private static readonly Lazy<string> ResourceName = new(() =>
        Assembly.GetExecutingAssembly().GetManifestResourceNames()
            .FirstOrDefault(n => n.EndsWith(".app.ico", StringComparison.OrdinalIgnoreCase))
        ?? throw new InvalidOperationException("找不到内嵌图标资源 app.ico（csproj 的 EmbeddedResource 是否配了？）"));

    public static Icon Icon(int size)
    {
        try
        {
            using Stream s = Assembly.GetExecutingAssembly()
                .GetManifestResourceStream(ResourceName.Value)
                ?? throw new InvalidOperationException("图标资源流为空");
            return new Icon(s, new Size(size, size));
        }
        catch
        {
            return SystemIcons.Application;
        }
    }

    public static Bitmap Bitmap(int size)
    {
        using Icon ico = Icon(size);
        return ico.ToBitmap();
    }
}

internal static class DebugDiag
{
    /// <summary>
    /// 渲染/启动链路的诊断开关。默认关 —— 交付版不该在用户机器上写日志。
    /// 需要排查时把环境变量 SYSML_SHELL_TRACE 设为 1 再启动即可，不用改代码重编。
    /// </summary>
    public static readonly bool Enabled =
        Environment.GetEnvironmentVariable("SYSML_SHELL_TRACE") == "1";

    public static void Log(string msg)
    {
        if (!Enabled) return;
        LogAlways(msg);
    }

    /// <summary>
    /// 无条件落盘（不受 SYSML_SHELL_TRACE 开关控制）。
    /// 只给"出事了必须留证据"的路径用：WebView2 初始化失败、启动失败、重试结果。
    /// 2026-10-23 踩的坑：用户机上 WebView2 偶发 0x80070578 启动失败，
    /// 但交付版没开 trace，window-diag.log 里只有 OnLoad、完全没有失败现场，
    /// 只能靠截图猜。失败路径必须自己留痕。
    /// </summary>
    public static void LogAlways(string msg)
    {
        try
        {
            Directory.CreateDirectory(AppPaths.ResolveHome());
            lock (WindowDiag.Gate)   // 与 WindowDiag 共用同一把锁
            {
                File.AppendAllText(WindowDiag.LogPath,
                    $"{DateTime.Now:HH:mm:ss.fff} | {msg}" + Environment.NewLine);
            }
        }
        catch
        {
            // 诊断绝不能把程序搞挂。
        }
    }
}

internal static class Native
{
    public const int WM_NCLBUTTONDOWN = 0x00A1;
    public const int WM_SYSCOMMAND = 0x0112;
    public const int WM_NCHITTEST = 0x0084;
    public const int WM_GETMINMAXINFO = 0x0024;
    public const int HTCAPTION = 2;
    public const int HTCLIENT = 1;
    public const int HTLEFT = 10;
    public const int HTRIGHT = 11;
    public const int HTTOP = 12;
    public const int HTBOTTOM = 15;
    public const int HTTOPLEFT = 13;
    public const int HTTOPRIGHT = 14;
    public const int HTBOTTOMLEFT = 16;
    public const int HTBOTTOMRIGHT = 17;

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT
    {
        // 必须是 public 字段（Sequential 布局要求），并且要能 new POINT(x, y)，
        // 所以显式补一个构造函数，否则 mmi.ptMaxPosition = new POINT(a, b) 编译不过。
        public int X;
        public int Y;

        public POINT(int x, int y)
        {
            X = x;
            Y = y;
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MINMAXINFO
    {
        public POINT ptReserved;
        public POINT ptMaxSize;
        public POINT ptMaxPosition;
        public POINT ptMinTrackSize;
        public POINT ptMaxTrackSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int Left, Top, Right, Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public int dwFlags;
    }

    public const uint SWP_NOZORDER = 0x0004;
    public const uint SWP_NOACTIVATE = 0x0010;

    /// <summary>MonitorFromWindow 的第二参数：取最近的那个显示器。</summary>
    public const uint MONITOR_DEFAULTTONEAREST = 2;

    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

    [DllImport("dwmapi.dll")]
    public static extern int DwmSetWindowAttribute(IntPtr hWnd, int attr, ref int value, int size);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern bool GetMonitorInfoW(IntPtr hMon, ref MONITORINFO lpmi);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter,
        int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    public static extern uint GetDpiForWindow(IntPtr hWnd);

    /// <summary>
    /// 系统 DPI（主屏缩放比 * 96），**不需要窗口句柄**。
    /// 构造函数里必须用它 —— 那时没有句柄，GetDpiForWindow 拿不到值，
    /// Control.DeviceDpi 也还是恒定的 96。
    /// </summary>
    [DllImport("user32.dll")]
    public static extern uint GetDpiForSystem();

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    /// <summary>
    /// 取窗口所在显示器的工作区，**物理像素**。
    /// MONITORINFO.cbSize 必须由调用方填，GetMonitorInfoW 不填，会返回零。
    /// </summary>
    public static bool GetMonitorWorkArea(IntPtr hwnd, out RECT work)
    {
        work = default;
        IntPtr mon = MonitorFromWindow(hwnd, 2 /* MONITOR_DEFAULTTONEAREST */);
        if (mon == IntPtr.Zero) return false;
        var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
        if (!GetMonitorInfoW(mon, ref mi)) return false;
        work = mi.rcWork;
        return true;
    }
}

/// <summary>
/// 窗口尺寸诊断日志。写到 %APPDATA%\SysMLModelChecker\window-diag.log。
///
/// 为什么需要它：WinForms 的 Size/Location 走 DPI 虚拟化，而 GetWindowRect 走物理像素，
/// 两者混用时"我设了 1570x839、实际却是 1046x559"这类偏差从代码上根本看不出来
/// （1046/1570 = 0.6666 = 1/1.5，正是缩放 150% 的倒数）。
/// 只能把两套值同时打出来对照，才能定位到底是哪一层少了换算。
/// </summary>
internal static class WindowDiag
{
    /// <summary>
    /// 尺寸诊断和渲染诊断（DebugDiag）共用这一个文件，所以锁也共用 ——
    /// 两把独立的锁写同一个文件会交错行，判读时非常痛苦。
    /// </summary>
    internal static readonly object Gate = new();

    public static readonly string LogPath = Path.Combine(
        AppPaths.ResolveHome(), "window-diag.log");

    public static void Log(string stage, MainForm f)
    {
        try
        {
            Native.RECT r;
            bool got = Native.GetWindowRect(f.Handle, out r);
            Rectangle wa = Screen.PrimaryScreen?.WorkingArea ?? Rectangle.Empty;
            Rectangle pwa = Screen.PrimaryScreen?.Bounds ?? Rectangle.Empty;
            uint dpi = Native.GetDpiForWindow(f.Handle);

            string line = string.Join(" | ", new[]
            {
                DateTime.Now.ToString("HH:mm:ss.fff"),
                stage,
                $"Dpi={f.DeviceDpi} winDpi={dpi}",
                $"Size={f.Size.Width}x{f.Size.Height}",
                $"Bounds={f.Bounds.X},{f.Bounds.Y} {f.Bounds.Width}x{f.Bounds.Height}",
                $"physRect={(got ? $"{r.Left},{r.Top} {r.Right - r.Left}x{r.Bottom - r.Top}" : "n/a")}",
                $"WorkingArea={wa.X},{wa.Y} {wa.Width}x{wa.Height}",
                $"PrimaryBounds={pwa.Width}x{pwa.Height}",
                $"State={f.WindowState}",
            });

            lock (Gate)
            {
                // 无条件追加。这里和 DebugDiag 共用同一个文件，WindowDiag 属于
                // 尺寸问题的长期诊断，DebugDiag 是 SYSML_SHELL_TRACE=1 才开的临时排查，
                // 两者都要能看到对方的行，所以谁都不许覆盖。
                Directory.CreateDirectory(Path.GetDirectoryName(LogPath)!);
                File.AppendAllText(LogPath, line + Environment.NewLine);
            }
        }
        catch
        {
            // 诊断代码绝不能把程序搞挂。
        }
    }
}







