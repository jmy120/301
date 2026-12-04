# -*- coding: utf-8 -*-
"""组装 Win7 交付绿色目录：壳产物 + app + runtime + webview2"""
import os, shutil, sys

SHELL = r"D:\huawang-daima\301\desktop\bin\Release\net48"
DIST  = r"D:\huawang-daima\301\packaging\dist\Release"
WV2   = r"C:\tmp\wv2\rt"
OUT   = r"D:\huawang-daima\301\packaging\dist\Win7"
ROOT  = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

APP_NAME = "SysML模型解析与校验系统.exe"

def copy_tree(src, dst, skip=()):
    n = 0
    for root, dirs, files in os.walk(src):
        rel = os.path.relpath(root, src)
        if rel != '.' and any(rel == s or rel.startswith(s + os.sep) for s in skip):
            dirs[:] = []
            continue
        for f in files:
            s = os.path.join(root, f)
            t = os.path.join(dst, '' if rel == '.' else rel, f)
            os.makedirs(os.path.dirname(t), exist_ok=True)
            shutil.copy2(s, t)
            n += 1
    return n

if os.path.isdir(OUT):
    print("清理旧目录 ...")
    shutil.rmtree(OUT)
os.makedirs(OUT)

# 1) 壳本体：exe + exe.config + 全部依赖 DLL
n1 = 0
for f in os.listdir(SHELL):
    if f.endswith(".dll") or f.endswith(".exe") or f.endswith(".exe.config"):
        shutil.copy2(os.path.join(SHELL, f), os.path.join(OUT, f))
        n1 += 1
# 去掉 WPF 版（WinForms 壳用不到，白占 83 KB）
wpf = os.path.join(OUT, "Microsoft.Web.WebView2.Wpf.dll")
if os.path.isfile(wpf):
    os.remove(wpf); n1 -= 1
print("壳文件 %d 个" % n1)

# 2) 后端 + 运行时 + 内核
n2 = copy_tree(os.path.join(DIST, "app"), os.path.join(OUT, "app"))
print("app %d 个文件" % n2)
n3 = copy_tree(os.path.join(DIST, "runtime"), os.path.join(OUT, "runtime"))
print("runtime %d 个文件" % n3)

# ★ Win7 必须用 Node 12.22.12：dist/Release 里打的是 Node 22，在 Win7 上直接
#   报「无法定位程序输入点 GetSystemTimePreciseAsFileTime 于 KERNEL32.dll」，
#   解析端起不来 → 导入模型报"无法连接解析服务 127.0.0.1:13000"。
#   2026-10-19 实测：换成 node12 + 对应 parser-server.mjs 后恢复正常。
WIN7_NODE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "runtime-win7", "node")
if not os.path.isdir(WIN7_NODE):
    raise SystemExit("缺少 Win7 运行时目录：%s（node.exe 必须是 12.22.12）" % WIN7_NODE)
n5 = 0
for f in ("node.exe", "parser-server.mjs"):
    shutil.copy2(os.path.join(WIN7_NODE, f), os.path.join(OUT, "runtime", "node", f))
    n5 += 1
print("覆盖 Win7 node 运行时 %d 个文件" % n5)

# 规则脚本的可选受限 Node 引擎只带 worker 与白名单包，不带开发依赖。
shutil.copy2(os.path.join(ROOT, "packaging", "rule-runtime", "worker.cjs"),
              os.path.join(OUT, "runtime", "node", "rule-worker.cjs"))
for package, entry in (("lodash", "lodash.js"), ("dayjs", "dayjs.min.js")):
    src = os.path.join(ROOT, "packaging", "rule-runtime", "node_modules", package)
    dst = os.path.join(OUT, "runtime", "node", "rule-modules", package)
    os.makedirs(dst, exist_ok=True)
    for filename in (entry, "LICENSE", "package.json"):
        shutil.copy2(os.path.join(src, filename), os.path.join(dst, filename))
n4 = copy_tree(WV2, os.path.join(OUT, "webview2"))
print("webview2 %d 个文件" % n4)

total = 0; count = 0
for root, dirs, files in os.walk(OUT):
    for f in files:
        total += os.path.getsize(os.path.join(root, f)); count += 1
print("=" * 50)
print("合计 %d 个文件 / %.1f MB" % (count, total / 1048576.0))
print("输出: %s" % OUT)
