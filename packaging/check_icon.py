# -*- coding: utf-8 -*-
"""从 exe 里挖出内嵌图标，与 desktop/app-256.png / app.ico 逐像素比对。
沙箱里 Add-Type 被拦，所以全部用 ctypes：
    PrivateExtractIconsW -> HICON -> GetIconInfo -> hbmColor
    -> GetObject(BITMAP) -> GetDIBits(32bpp top-down DIB) -> BGRA
用法：
    D:/anaconda3/python.exe check_icon.py "<exe 路径>" [更多 exe ...]
不带参数则默认核对 Release exe 与安装包。
"""
import ctypes
import sys
from ctypes import wintypes

from PIL import Image

ROOT = "D:/huawang-daima/301"
TARGET_PNG = ROOT + "/desktop/app-256.png"
TARGET_ICO = ROOT + "/desktop/app.ico"
SIZE = 256

gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
user32 = ctypes.WinDLL("user32", use_last_error=True)

# --- 必须显式声明，否则 64 位下句柄被截断成 int32 ---
user32.PrivateExtractIconsW.argtypes = [
    wintypes.LPCWSTR, ctypes.c_int, ctypes.c_int, ctypes.c_int,
    ctypes.POINTER(wintypes.HICON), ctypes.POINTER(wintypes.UINT),
    wintypes.UINT, wintypes.UINT,
]
user32.PrivateExtractIconsW.restype = wintypes.UINT
user32.DestroyIcon.argtypes = [wintypes.HICON]
user32.DestroyIcon.restype = wintypes.BOOL
user32.GetIconInfo.argtypes = [wintypes.HICON, ctypes.c_void_p]
user32.GetIconInfo.restype = wintypes.BOOL

gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
gdi32.CreateCompatibleDC.restype = wintypes.HDC
gdi32.DeleteDC.argtypes = [wintypes.HDC]
gdi32.DeleteDC.restype = wintypes.BOOL
gdi32.GetObjectW.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p]
gdi32.GetObjectW.restype = ctypes.c_int
gdi32.GetDIBits.argtypes = [
    wintypes.HDC, wintypes.HBITMAP, wintypes.UINT, wintypes.UINT,
    ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT,
]
gdi32.GetDIBits.restype = ctypes.c_int
gdi32.DeleteObject.argtypes = [wintypes.HANDLE]
gdi32.DeleteObject.restype = wintypes.BOOL


class ICONINFO(ctypes.Structure):
    _fields_ = [
        ("fIcon", wintypes.BOOL),
        ("xHotspot", wintypes.DWORD),
        ("yHotspot", wintypes.DWORD),
        ("hbmMask", wintypes.HBITMAP),
        ("hbmColor", wintypes.HBITMAP),
    ]


class BITMAP(ctypes.Structure):
    _fields_ = [
        ("bmType", wintypes.LONG),
        ("bmWidth", wintypes.LONG),
        ("bmHeight", wintypes.LONG),
        ("bmWidthBytes", wintypes.LONG),
        ("bmPlanes", wintypes.WORD),
        ("bmBitsPixel", wintypes.WORD),
        ("bmBits", ctypes.c_void_p),
    ]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD),
        ("biWidth", wintypes.LONG),
        ("biHeight", wintypes.LONG),
        ("biPlanes", wintypes.WORD),
        ("biBitCount", wintypes.WORD),
        ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD),
        ("biXPelsPerMeter", wintypes.LONG),
        ("biYPelsPerMeter", wintypes.LONG),
        ("biClrUsed", wintypes.DWORD),
        ("biClrImportant", wintypes.DWORD),
    ]


def extract_icon(path, size=SIZE):
    """从 exe/dll/ico 里挖出指定尺寸图标，返回 RGBA PIL Image（失败返回 None）。"""
    phicon = wintypes.HICON()
    pid = wintypes.UINT()
    n = user32.PrivateExtractIconsW(path, 0, size, size, ctypes.byref(phicon),
                                    ctypes.byref(pid), 1, 0)
    if n == 0 or not phicon.value:
        return None
    try:
        ii = ICONINFO()
        if not user32.GetIconInfo(phicon, ctypes.byref(ii)):
            return None
        try:
            bm = BITMAP()
            if not gdi32.GetObjectW(ii.hbmColor, ctypes.sizeof(bm), ctypes.byref(bm)):
                return None
            w, h = bm.bmWidth, bm.bmHeight

            hdc = gdi32.CreateCompatibleDC(None)
            if not hdc:
                return None
            try:
                bih = BITMAPINFOHEADER()
                bih.biSize = ctypes.sizeof(BITMAPINFOHEADER)
                bih.biWidth = w
                bih.biHeight = -h          # 负高度 = top-down
                bih.biPlanes = 1
                bih.biBitCount = 32
                bih.biCompression = 0      # BI_RGB
                buf = ctypes.create_string_buffer(w * h * 4)
                got = gdi32.GetDIBits(hdc, ii.hbmColor, 0, h, buf,
                                      ctypes.byref(bih), 0)
                if got == 0:
                    return None
                # 内存里是 BGRA
                img = Image.frombytes("RGBA", (w, h), buf.raw, "raw", "BGRA")
                return img
            finally:
                gdi32.DeleteDC(hdc)
        finally:
            if ii.hbmColor:
                gdi32.DeleteObject(ii.hbmColor)
            if ii.hbmMask:
                gdi32.DeleteObject(ii.hbmMask)
    finally:
        user32.DestroyIcon(phicon)


def diff(a, b):
    """返回 (平均绝对差, 最大差, 差异像素数, 总像素数)。"""
    if a.size != b.size:
        b = b.resize(a.size)
    pa, pb = a.convert("RGBA").load(), b.convert("RGBA").load()
    w, h = a.size
    tot = 0
    mx = 0
    cnt = 0
    for y in range(h):
        for x in range(w):
            d = 0
            for c in range(4):
                v = abs(pa[x, y][c] - pb[x, y][c])
                d = v if v > d else d
            tot += d
            mx = d if d > mx else mx
            if d > 8:
                cnt += 1
    n = w * h
    return tot / n, mx, cnt, n


def main():
    args = sys.argv[1:]
    if not args:
        args = [
            ROOT + "/packaging/dist/Release/SysML模型解析与校验系统.exe",
            ROOT + "/packaging/dist/SysMLModelChecker-Setup-1.0.0-cn.exe",
        ]

    ref_png = Image.open(TARGET_PNG).convert("RGBA")
    if ref_png.size != (SIZE, SIZE):
        ref_png = ref_png.resize((SIZE, SIZE), Image.LANCZOS)
    ico = Image.open(TARGET_ICO)
    print("参考源: app-256.png %s | app.ico 尺寸档 %s"
          % (ref_png.size, sorted(ico.info.get("sizes", []))))
    print("=" * 78)

    for p in args:
        name = p.replace("\\", "/").split("/")[-1]
        img = extract_icon(p)
        if img is None:
            print("[X] %s\n    没能挖出图标" % name)
            continue
        avg, mx, cnt, n = diff(ref_png, img)
        flag = "OK" if avg < 0.5 and cnt == 0 else "!!"
        print("[%s] %s" % (flag, name))
        print("     icon %dx%d  平均差 %.4f/255  最大差 %d  差异像素 %d/%d"
              % (img.size[0], img.size[1], avg, mx, cnt, n))
        img.save(ROOT + "/packaging/_icon_check_%s.png"
                 % ("release" if "Setup" not in name else "setup"))


if __name__ == "__main__":
    main()
