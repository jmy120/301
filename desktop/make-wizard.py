# -*- coding: utf-8 -*-
"""
生成 Inno Setup 安装向导左侧的大图 wizard.bmp（164x314，24 位 BMP）。

为什么要脚本化：这张图里的图标必须和 app.ico 是同一版。
上一版是临时手画的，结果 2026-10-08 重做 app.ico 之后，
安装向导里还挂着旧图标，两头对不上。所以这里直接 import make-icon 的
draw_icon()，图标永远跟着 app.ico 走。

改版式就改这个脚本再跑：python make-wizard.py
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from importlib import import_module

ic = import_module("make-icon")          # 复用同一套图标绘制，禁止另画一份

OUT = os.path.join(HERE, "wizard.bmp")

W, H = 164, 314
BG_TOP = (0x2E, 0x3A, 0x4A)              # 深蓝灰·上
BG_BOT = (0x1B, 0x23, 0x2E)              # 深蓝灰·下
ACCENT = (0x4F, 0x9B, 0xF7)              # 与 app.ico 底色同色相的蓝
TITLE = (0xFF, 0xFF, 0xFF)
SUBTLE = (0x9F, 0xB0, 0xC4)              # 副标题 / 版本号

YAHEI_BD = r"C:\Windows\Fonts\msyhbd.ttc"
YAHEI = r"C:\Windows\Fonts\msyh.ttc"


def font(path, size):
    return ImageFont.truetype(path, size)


def bg_layer():
    """竖向渐变，再叠一层很淡的斜向高光，避免大块死色。"""
    img = Image.new("RGB", (W, H))
    px = img.load()
    for y in range(H):
        t = y / (H - 1)
        base = tuple(round(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
        for x in range(W):
            k = (x / (W - 1)) * 0.16 + (1 - t) * 0.10   # 左上略亮
            px[x, y] = tuple(min(255, round(base[i] + (0xD8 - base[i]) * k * 0.22)) for i in range(3))
    return img


def center(draw, y, text, fnt, fill):
    """按文字实际包围盒居中，避免不同字号下基线漂移。"""
    box = draw.textbbox((0, 0), text, font=fnt)
    x = (W - (box[2] - box[0])) / 2 - box[0]
    draw.text((x, y), text, font=fnt, fill=fill)
    return box[3] - box[1]


def main():
    img = bg_layer()

    # ── 图标：跟随 app.ico 的主视觉，256 档直接缩，保证边缘平滑 ──
    icon = ic.draw_icon(256)
    IS = 78
    icon = icon.resize((IS, IS), Image.LANCZOS)
    img.paste(icon, ((W - IS) // 2, 44), icon)

    d = ImageDraw.Draw(img)

    f_title = font(YAHEI_BD, 25)
    f_sub = font(YAHEI, 14)
    f_ver = font(YAHEI, 11)

    y = 146
    y += center(d, y, "SysML", f_title, TITLE) + 12
    y += center(d, y, "模型解析与", f_sub, SUBTLE) + 3
    y += center(d, y, "校验系统", f_sub, SUBTLE) + 16

    # 分隔短横，用图标同色相的蓝
    d.rounded_rectangle([(W - 40) // 2, y, (W + 40) // 2, y + 3], radius=2, fill=ACCENT)
    y += 3 + 14

    center(d, y, "v1.0.0", f_ver, SUBTLE)

    img.save(OUT, format="BMP")
    print("written:", OUT, os.path.getsize(OUT), "bytes", img.size)


if __name__ == "__main__":
    main()
