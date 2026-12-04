# -*- coding: utf-8 -*-
"""
生成 SysML 模型解析与校验系统的应用图标 app.ico。

设计（2026-10-08 第三版，参考了 GitHub 上的同类开源项目）
────────────────────────────────────────────────────────────
先看了两个真实参考：
  * **Gaphor**（UML/SysML 建模工具，github.com/gaphor/gaphor）
    —— 符号是"几个带标题栏的类框 + 粗箭头连起来"。
  * **drawio**（jgraph/drawio）
    —— 深色圆角方 + 白色剪影，**一个节点在上、两个节点在下、两条线相连**。
两条可复用的规律：
  1. 建模工具图标公认的符号是**连通的小方块**，不是别的花样；
  2. drawio 证明**小尺寸下只剩一个高对比剪影**才立得住 —— 标题栏、分隔线这类
     细节缩到 16px 会糊成噪点，所以**不要**画（前两版就栽在这上面：
     一个瘦长白块 + 一条细到看不见的分隔线，读起来像"文档"而不是"块"）。

本版构图：
  * 底：圆角方，45° 渐变，亮蓝 → 深蓝（延续前端 --accent 那一族色相，
    但比旧版更亮 —— 旧版接近黑，在深色任务栏上"像没点亮"）。
  * 符号：三块白色圆角块，上 1 下 2，两条连线相接（drawio 的拓扑）。
  * **右下那一块是绿的，且里面是一枚白色对勾** —— 校验的含义做进图里，
    而不是另外贴一枚角标（角标会和方块抢位置，前两版就是被那颗角标压歪的）。
  * 白块加柔和投影，整组"浮"在底上，不至于是色块拼贴。

输出 16/24/32/48/64/128/256 七档。高分屏要 256 那一档缩，否则边缘发虚。

改设计就改这个脚本再跑一遍：python make-icon.py
**不要手改 app.ico** —— 它同时被三处引用（csproj 的 ApplicationIcon、
EmbeddedResource、installer.iss 的 SetupIconFile），手改必然不一致。
安装向导大图 wizard.bmp 由 make-wizard.py 生成，**它 import 本模块复用同一套绘制**，
所以改完这里要记得把 make-wizard.py 也跑一遍。
"""
import os
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "app.ico")

# ── 配色 ──────────────────────────────────────────────────────────────
BG_TOP = (0x4A, 0x9B, 0xF5)      # 底色渐变·上左
BG_BOT = (0x0F, 0x46, 0xA8)      # 底色渐变·下右
BLOCK = (0xFF, 0xFF, 0xFF)       # 模型元素（白块）
OK_GREEN = (0x22, 0xC5, 0x5E)    # 校验通过的绿

# ── 设计栅格：所有坐标都按 100x100 写，再乘 u 缩放 ──────────────────
G = 100.0

# 三块的尺寸与位置（x, y 为左上角）
BW, BH, BR = 30.0, 24.0, 6.2
TOP_BLOCK = (35.0, 12.5)
BL_BLOCK = (13.0, 61.0)
BR_BLOCK = (57.0, 61.0)
LINK_W = 5.2                      # 连线粗细


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def diagonal_gradient(size):
    """45° 斜向渐变。逐像素算很慢，所以先在固定的小画布上算好再放大 ——
    渐变本身是低频的，放大不会丢东西。"""
    n = 256
    small = Image.new("RGB", (n, n))
    px = small.load()
    for j in range(n):
        for i in range(n):
            px[i, j] = lerp(BG_TOP, BG_BOT, (i + j) / (2.0 * n - 2))
    return small.resize((size, size), Image.BILINEAR)


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def line(draw, pts, width, fill):
    """折线 + 两端圆头。PIL 的 line 只做尖角连接、端点是方的，
    连线/对勾这种要"圆润"的图形必须自己补圆。"""
    draw.line(pts, fill=fill, width=int(round(width)), joint="curve")
    r = width / 2.0
    for (x, y) in (pts[0], pts[-1]):
        draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def draw_icon(size):
    """在 size×size 上画图标。内部按 4 倍超采样，最后 LANCZOS 缩回去，
    这样圆角、斜线、对勾的端点都有正确的抗锯齿。"""
    S = size * 4
    u = S / G

    # ── 1. 底：圆角方 + 斜向渐变 + 左上高光 + 一圈内描边 ──
    bg = diagonal_gradient(S).convert("RGBA")

    gloss = Image.new("L", (S, S), 0)
    gd = ImageDraw.Draw(gloss)
    for i in range(int(S * 0.52)):
        gd.line([(0, i), (S, i)], fill=int(42 * (1 - i / (S * 0.52)) ** 1.5))
    bg = Image.composite(Image.new("RGBA", (S, S), (255, 255, 255, 255)), bg, gloss)

    ring = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(ring).rounded_rectangle(
        [0, 0, S - 1, S - 1], radius=int(23 * u), outline=(255, 255, 255, 40),
        width=max(1, int(1.2 * u)))
    bg = Image.alpha_composite(bg, ring)

    # ── 2. 图形层：三块 + 两条连线，单独画再合成，方便做投影 ──
    fg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(fg)

    tx, ty = TOP_BLOCK[0] * u, TOP_BLOCK[1] * u
    lx, ly = BL_BLOCK[0] * u, BL_BLOCK[1] * u
    rx, ry = BR_BLOCK[0] * u, BR_BLOCK[1] * u
    w, h, r = BW * u, BH * u, int(BR * u)

    # 连线画在下层：从上面那块的下边中点，斜向左下 / 右下两块的上边中点。
    # 先画线再压方块，线头就被方块盖住，不会"穿孔"。
    line(d, [(tx + w / 2, ty + h), (lx + w / 2, ly)], LINK_W * u, BLOCK)
    line(d, [(tx + w / 2, ty + h), (rx + w / 2, ry)], LINK_W * u, BLOCK)

    # 白块 + 右下"已验证"的绿块
    d.rounded_rectangle([tx, ty, tx + w, ty + h], radius=r, fill=BLOCK)
    d.rounded_rectangle([lx, ly, lx + w, ly + h], radius=r, fill=BLOCK)
    d.rounded_rectangle([rx, ry, rx + w, ry + h], radius=r, fill=OK_GREEN)

    # 绿块里的白对勾。尺寸按块高定，保证在小尺寸下也占得住。
    cx, cy = rx + w / 2, ry + h / 2 + 0.4 * u
    s = BH * 0.80 * u
    line(d, [(cx - s * 0.52, cy + s * 0.02),
             (cx - s * 0.16, cy + s * 0.38),
             (cx + s * 0.56, cy - s * 0.44)], LINK_W * 1.08 * u, BLOCK)

    # ── 3. 投影：图形剪影模糊后往右下压一点，整组因此"浮"起来 ──
    alpha = fg.split()[3].point(lambda v: int(v * 0.42))
    alpha = alpha.filter(ImageFilter.GaussianBlur(radius=6.5 * u))
    dropped = Image.new("L", (S, S), 0)
    dropped.paste(alpha, (0, int(3.0 * u)))
    shadow = Image.new("RGBA", (S, S), (0x0A, 0x1E, 0x3C, 0))
    shadow.putalpha(dropped)

    img = Image.alpha_composite(bg, shadow)
    img = Image.alpha_composite(img, fg)

    # ── 4. 切圆角（透明区域在任务栏缩略图里会变黑角，必须切） ──
    img.putalpha(rounded_mask(S, int(23 * u)))
    return img.resize((size, size), Image.LANCZOS)


def main():
    sizes = [16, 24, 32, 48, 64, 128, 256]
    frames = [draw_icon(s) for s in sizes]
    frames[-1].save(OUT, format="ICO", sizes=[(s, s) for s in sizes])
    frames[-1].save(os.path.join(HERE, "app-256.png"))

    # 小尺寸对照图：16/24/32/48 并排放大 6 倍，肉眼确认"缩到任务栏大小还认得出"
    sheet = Image.new("RGBA", ((16 + 24 + 32 + 48 + 3 * 8) * 6, 48 * 6), (0xF2, 0xF4, 0xF7, 255))
    x = 0
    for s in (16, 24, 32, 48):
        f = draw_icon(s).resize((s * 6, s * 6), Image.NEAREST)
        sheet.alpha_composite(f, (x, (48 * 6 - s * 6) // 2))
        x += s * 6 + 48
    sheet.convert("RGB").save(os.path.join(HERE, "_icon_sizes.png"))

    for s, f in zip(sizes, frames):
        print(f"  {s:>3}px  {len(f.tobytes())} bytes")
    print("written:", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
